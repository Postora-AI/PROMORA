// PROMORA ai-image-edit — real image-to-image editing, server-side.
// Source must be an existing workspace media asset (validated against the
// DB + workspace ownership) or a base64 upload that is first stored as a
// new source asset. Arbitrary external image URLs are never accepted.
// The original asset is never modified; the edited result is a new asset.
import * as core from '../_shared/core.mjs';
import { canUseWorkspaceAi } from '../_shared/workspace-role.mjs';
import {
  CONTAINER_EXT, CONTAINER_TYPE, MAX_IMAGE_BYTES, aspectToPixels, validateImageBody,
  isSafeProviderUrl, isUuid, parseImageProviderResponse, sniffMedia,
} from '../_shared/validate.mjs';

const PROVIDER = 'image_edit';

function providerConfig() {
  core.requireEnv(['IMAGE_PROVIDER_BASE_URL', 'IMAGE_PROVIDER_API_KEY', 'IMAGE_PROVIDER_MODEL'], 'Image editing provider');
  return {
    base: core.env('IMAGE_PROVIDER_BASE_URL')!.replace(/\/$/, ''),
    key: core.env('IMAGE_PROVIDER_API_KEY')!,
    model: core.env('IMAGE_PROVIDER_MODEL')!,
  };
}

function decodeDataUrl(dataUrl: string): Uint8Array {
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg));base64,(.+)$/s);
  if (!m) throw new core.HttpError(400, 'bad_request', 'image_data_url must be a base64 PNG or JPEG data URL.');
  const bytes = Uint8Array.from(atob(m[2].replace(/\s/g, '')), (c) => c.charCodeAt(0));
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) {
    throw new core.HttpError(400, 'bad_request', `Source image size is invalid (${bytes.length} bytes; max ${MAX_IMAGE_BYTES}).`);
  }
  const sniffed = sniffMedia(bytes);
  if (sniffed !== 'png' && sniffed !== 'jpeg') {
    throw new core.HttpError(400, 'bad_request', `Source image is not a valid PNG/JPEG (sniffed: ${sniffed}).`);
  }
  return bytes;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: core.corsHeaders });
  if (req.method !== 'POST') return core.json({ code: 'method_not_allowed', message: 'POST only.' }, 405);
// Fail closed until a genuinely unlimited, quota-free provider is verified.
const QUOTA_FREE_PROVIDER_VERIFIED = false;
  if (!QUOTA_FREE_PROVIDER_VERIFIED) return core.json({ code: 'no_quota_free_provider_verified', message: 'Image editing is disabled in free-only mode.' }, 503);

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') throw new core.HttpError(400, 'bad_request', 'JSON body is required.');
    // Never trust arbitrary external image URLs as edit sources.
    if (body.image_url || body.source_url || body.url) {
      throw new core.HttpError(400, 'external_urls_rejected', 'External image URLs are not accepted as edit sources. Select an existing workspace asset or upload the image.');
    }
    const { workspace_id: workspaceId, client_request_id: clientRequestId } = body;
    if (!isUuid(workspaceId)) throw new core.HttpError(400, 'bad_request', 'workspace_id (uuid) is required.');
    if (typeof clientRequestId !== 'string' || clientRequestId.trim() === '') {
      throw new core.HttpError(400, 'bad_request', 'client_request_id is required for idempotent generation.');
    }
    const validated = validateImageBody(body);
    if (!validated.ok) throw new core.HttpError(400, 'bad_request', validated.error);
    const { instruction, aspectRatio } = validated.value;
    const sourceAssetId = body.source_asset_id || body.sourceAssetId || null;
    if (sourceAssetId !== null && !isUuid(sourceAssetId)) throw new core.HttpError(400, 'bad_request', 'source_asset_id must be a uuid.');
    if (!sourceAssetId && !body.image_data_url) {
      throw new core.HttpError(400, 'bad_request', 'Provide source_asset_id (existing workspace image) or image_data_url (base64 upload).');
    }

    const { client, user } = await core.requireUser(req);
    await core.assertWorkspaceMember(client, workspaceId);
    const { data: membership, error: membershipError } = await client
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (membershipError || !membership || !canUseWorkspaceAi(membership.role)) {
      throw new core.HttpError(403, 'workspace_ai_permission_denied', 'This workspace role cannot use AI image editing.');
    }
    if (core.env('PROMORA_LEGACY_AI_IMAGE_EDIT_ENABLED') !== 'true') {
      throw new core.HttpError(503, 'feature_disabled', 'Legacy AI image editing is disabled until a verified $0 provider path is approved.');
    }
    const service = core.serviceClient();

    let job = await core.findJob(service, workspaceId, clientRequestId);
    if (job && job.status === 'succeeded' && job.result_asset_id) {
      const asset = await core.getAssetRow(service, workspaceId, job.result_asset_id).catch(() => null);
      return core.json(core.publicJob(job, { storage_key: asset?.storage_key ?? null, resumed: true }));
    }
    if (job && job.status === 'failed') {
      // Retry a transiently failed refund before returning the terminal job.
      job = await core.refundJobOnce(service, job, 'image edit failed; retrying pending refund');
      return core.json(core.publicJob(job, { resumed: true }), 200);
    }

    const cfg = providerConfig();
    const creditCost = core.intEnv('IMAGE_EDIT_CREDITS', 10);
    if (!job) {
      job = await core.createJob(service, {
        workspace_id: workspaceId, user_id: user.id, kind: 'image_edit',
        client_request_id: clientRequestId, status: 'queued', provider: PROVIDER,
        credits_charged: 0, result_meta: { aspect_ratio: aspectRatio },
      });
    }

    let debitCommittedThisAttempt = 0;
    try {
      // Resolve + validate the source image inside this workspace.
      let sourceBytes: Uint8Array;
      let resolvedSourceId: string | null = sourceAssetId;
      if (sourceAssetId) {
        const row = await core.getAssetRow(service, workspaceId, sourceAssetId);
        if (row.kind !== 'image' || !row.storage_key) {
          throw new core.HttpError(400, 'invalid_source', 'source_asset_id does not reference a stored workspace image.');
        }
        sourceBytes = await core.downloadAssetBytes(service, workspaceId, row.storage_key);
      } else {
        sourceBytes = decodeDataUrl(String(body.image_data_url));
        const sniffed = sniffMedia(sourceBytes);
        const storedSource = await core.storeAsset(service, {
          workspaceId, kind: 'image', bytes: sourceBytes,
          ext: CONTAINER_EXT[sniffed], contentType: CONTAINER_TYPE[sniffed],
          prompt: 'edit source upload', provider: 'upload',
          meta: { role: 'edit_source', bytes: sourceBytes.length },
        });
        resolvedSourceId = storedSource.id;
      }
      const sourceSniff = sniffMedia(sourceBytes);
      if (sourceSniff !== 'png' && sourceSniff !== 'jpeg') {
        throw new core.HttpError(400, 'invalid_source', `Source image is not a valid PNG/JPEG (sniffed: ${sourceSniff}).`);
      }

      if (creditCost > 0 && job.credits_charged === 0) {
        await core.spendCredits(service, workspaceId, creditCost, clientRequestId, `AI image edit (${aspectRatio})`);
        // Track the successful ledger debit before updating the job row. If
        // that row update fails, the catch path must still refund the debit.
        debitCommittedThisAttempt = creditCost;
        job = await core.updateJob(service, job.id, { credits_charged: creditCost, status: 'running', attempts: (job.attempts || 0) + 1 });
      } else if (job.status === 'queued') {
        job = await core.updateJob(service, job.id, { status: 'running', attempts: (job.attempts || 0) + 1 });
      }

      const size = aspectToPixels(aspectRatio, 1024)!;
      const form = new FormData();
      form.append('model', cfg.model);
      form.append('prompt', instruction);
      form.append('size', `${size.width}x${size.height}`);
      form.append('image', new Blob([sourceBytes], { type: CONTAINER_TYPE[sourceSniff] }), `source.${CONTAINER_EXT[sourceSniff]}`);
      const res = await fetch(`${cfg.base}/images/edits`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.key}` },
        body: form,
      });
      const text = await res.text();
      if (!res.ok) throw new core.HttpError(502, 'provider_error', `Image provider request failed (${res.status}): ${text.slice(0, 300)}`);
      let json: any = null;
      try { json = JSON.parse(text); } catch { throw new core.HttpError(502, 'provider_output_invalid', 'Image provider returned non-JSON output.'); }
      const parsed = parseImageProviderResponse(json);
      if (!parsed) throw new core.HttpError(502, 'provider_output_invalid', 'Image provider returned no image data.');

      let outBytes: Uint8Array;
      if ('b64' in parsed) {
        outBytes = Uint8Array.from(atob(parsed.b64), (c) => c.charCodeAt(0));
      } else {
        if (!isSafeProviderUrl(parsed.url)) throw new core.HttpError(502, 'provider_output_invalid', 'Image provider returned an unsafe result URL.');
        const dl = await fetch(parsed.url);
        if (!dl.ok) throw new core.HttpError(502, 'provider_download_failed', `Could not download edited image (${dl.status}).`);
        outBytes = new Uint8Array(await dl.arrayBuffer());
      }
      if (outBytes.length === 0 || outBytes.length > MAX_IMAGE_BYTES) {
        throw new core.HttpError(502, 'provider_output_invalid', `Edited image size is invalid (${outBytes.length} bytes).`);
      }
      const outSniff = sniffMedia(outBytes);
      if (outSniff !== 'png' && outSniff !== 'jpeg') {
        // Never pass the source back as if it were an edited result.
        throw new core.HttpError(502, 'provider_output_invalid', `Edited output is not a valid PNG/JPEG (sniffed: ${outSniff}).`);
      }

      const stored = await core.storeAsset(service, {
        workspaceId, kind: 'image', bytes: outBytes,
        ext: CONTAINER_EXT[outSniff], contentType: CONTAINER_TYPE[outSniff],
        prompt: instruction, provider: PROVIDER, sourceAssetId: resolvedSourceId,
        meta: { aspect_ratio: aspectRatio, width: size.width, height: size.height, bytes: outBytes.length },
      });
      job = await core.updateJob(service, job.id, {
        status: 'succeeded', result_asset_id: stored.id, error_detail: null,
        result_meta: { ...(job.result_meta || {}), source_asset_id: resolvedSourceId, bytes: outBytes.length },
      });
      return core.json(core.publicJob(job, { storage_key: stored.storageKey, source_asset_id: resolvedSourceId }));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const failed = await core.updateJob(service, job.id, { status: 'failed', error_detail: message.slice(0, 1000) }).catch(() => job);
      if (debitCommittedThisAttempt > 0 && failed.credits_charged !== debitCommittedThisAttempt) {
        // Persist the known debit first so a transient refund failure can be
        // retried when this failed request is resumed.
        const linkedForRefund = await core.updateJob(service, job.id, {
          credits_charged: debitCommittedThisAttempt,
          status: 'failed',
          error_detail: message.slice(0, 1000),
        }).catch(() => null);
        if (linkedForRefund) {
          await core.refundJobOnce(service, linkedForRefund, 'AI image edit failed after debit').catch(() => {
            throw new core.HttpError(503, 'credit_refund_pending', 'Image edit failed and its credit refund is pending retry.');
          });
        } else {
          // If the job row itself is unavailable, make one direct idempotent
          // refund attempt. The 503 makes the unresolved state explicit.
          await core.refundCredits(
            service, workspaceId, debitCommittedThisAttempt, clientRequestId,
            'AI image edit failed before debit could be linked to job',
          ).catch(async () => {
            const recoveryJob = await core.updateJob(service, job.id, {
              credits_charged: debitCommittedThisAttempt,
              status: 'failed',
              error_detail: message.slice(0, 1000),
            }).catch(() => null);
            if (recoveryJob) {
              await core.refundJobOnce(service, recoveryJob, 'AI image edit failed; retrying unlinked debit refund').catch(() => {
                throw new core.HttpError(503, 'credit_refund_pending', 'Image edit failed and its credit refund requires reconciliation.');
              });
              return;
            }
            throw new core.HttpError(503, 'credit_refund_pending', 'Image edit failed and its credit refund requires reconciliation.');
          });
        }
      } else {
        await core.refundJobOnce(service, failed, 'AI image edit failed').catch(() => {
          throw new core.HttpError(503, 'credit_refund_pending', 'Image edit failed and its credit refund is pending retry.');
        });
      }
      if (err instanceof core.HttpError) throw err;
      throw new core.HttpError(502, 'generation_failed', message);
    }
  } catch (err) {
    if (err instanceof core.HttpError) return core.json({ code: err.code, message: err.message }, err.status);
    return core.json({ code: 'internal_error', message: String(err instanceof Error ? err.message : err) }, 500);
  }
});
