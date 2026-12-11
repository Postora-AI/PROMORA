// PROMORA ai-image-edit — real image-to-image editing, server-side.
// Source must be an existing workspace media asset (validated against the
// DB + workspace ownership) or a base64 upload that is first stored as a
// new source asset. Arbitrary external image URLs are never accepted.
// The original asset is never modified; the edited result is a new asset.
import * as core from '../_shared/core.mjs';
import {
  CONTAINER_EXT, CONTAINER_TYPE, MAX_IMAGE_BYTES, aspectToPixels, validateImageBody,
  isSafeProviderUrl, isUuid, parseImageProviderResponse, sniffMedia,
} from '../_shared/validate.mjs';
import { geminiImageRequest, parseGeminiImageResponse, providerErrorMessage } from '../_shared/image-provider.mjs';

function providerConfig() {
  const geminiKey = core.env('GEMINI_API_KEY');
  const geminiModel = core.env('GEMINI_IMAGE_MODEL');
  if (geminiKey || geminiModel) {
    core.requireEnv(['GEMINI_API_KEY', 'GEMINI_IMAGE_MODEL'], 'Gemini image editing');
    if (!/^[a-zA-Z0-9._-]{1,100}$/.test(geminiModel!)) throw new core.HttpError(503, 'provider_not_configured', 'GEMINI_IMAGE_MODEL is invalid.');
    return { provider: 'gemini', key: geminiKey!, model: geminiModel! };
  }
  core.requireEnv(['IMAGE_PROVIDER_BASE_URL', 'IMAGE_PROVIDER_API_KEY', 'IMAGE_PROVIDER_MODEL'], 'Image editing provider');
  return { provider: 'image_edit', base: core.env('IMAGE_PROVIDER_BASE_URL')!.replace(/\/$/, ''), key: core.env('IMAGE_PROVIDER_API_KEY')!, model: core.env('IMAGE_PROVIDER_MODEL')! };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

function decodeDataUrl(dataUrl: string): Uint8Array {
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/s);
  if (!m) throw new core.HttpError(400, 'bad_request', 'image_data_url must be a base64 PNG, JPEG, or WebP data URL.');
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(m[2].replace(/\s/g, '')), (c) => c.charCodeAt(0)); }
  catch { throw new core.HttpError(400, 'bad_request', 'image_data_url has invalid base64 encoding.'); }
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) {
    throw new core.HttpError(400, 'bad_request', `Source image size is invalid (${bytes.length} bytes; max ${MAX_IMAGE_BYTES}).`);
  }
  const sniffed = sniffMedia(bytes);
  if (!['png', 'jpeg', 'webp'].includes(sniffed)) {
    throw new core.HttpError(400, 'bad_request', `Source image is not a valid PNG/JPEG/WebP (sniffed: ${sniffed}).`);
  }
  return bytes;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: core.corsHeaders });
  if (req.method !== 'POST') return core.json({ code: 'method_not_allowed', message: 'POST only.' }, 405);
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') throw new core.HttpError(400, 'bad_request', 'JSON body is required.');
    // Never trust arbitrary external image URLs as edit sources.
    if (body.image_url || body.source_url || body.url) {
      throw new core.HttpError(400, 'external_urls_rejected', 'External image URLs are not accepted as edit sources. Select an existing workspace asset or upload the image.');
    }
    const { workspace_id: workspaceId, client_request_id: clientRequestId } = body;
    if (!isUuid(workspaceId)) throw new core.HttpError(400, 'bad_request', 'workspace_id (uuid) is required.');
    if (typeof clientRequestId !== 'string' || clientRequestId.trim().length < 8 || clientRequestId.length > 120) {
      throw new core.HttpError(400, 'bad_request', 'client_request_id must contain 8–120 characters.');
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
        client_request_id: clientRequestId, status: 'queued', provider: cfg.provider,
        credits_charged: 0, result_meta: { aspect_ratio: aspectRatio },
      });
    }

    let creditSpendSucceeded = false;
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
      if (!['png', 'jpeg', 'webp'].includes(sourceSniff)) {
        throw new core.HttpError(400, 'invalid_source', `Source image is not a valid PNG/JPEG (sniffed: ${sourceSniff}).`);
      }

      if (creditCost > 0 && job.credits_charged === 0) {
        await core.spendCredits(service, workspaceId, creditCost, clientRequestId, `AI image edit (${aspectRatio})`);
        creditSpendSucceeded = true;
        job = await core.updateJob(service, job.id, { credits_charged: creditCost, status: 'running', attempts: (job.attempts || 0) + 1 });
      } else if (job.status === 'queued') {
        job = await core.updateJob(service, job.id, { status: 'running', attempts: (job.attempts || 0) + 1 });
      }

      const size = aspectToPixels(aspectRatio, 1024)!;
      let outBytes: Uint8Array;
      if (cfg.provider === 'gemini') {
        const sourceData = bytesToBase64(sourceBytes);
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key },
          body: JSON.stringify(geminiImageRequest({ prompt: instruction, aspectRatio, source: { mimeType: CONTAINER_TYPE[sourceSniff], data: sourceData } })),
        });
        const json: any = await res.json().catch(() => null);
        if (!res.ok) throw new core.HttpError(502, 'provider_error', `Gemini image edit failed (${res.status}): ${providerErrorMessage(json)}`);
        const output = parseGeminiImageResponse(json);
        if (!output) throw new core.HttpError(502, 'provider_output_invalid', `Gemini returned no edited image: ${providerErrorMessage(json)}`);
        outBytes = Uint8Array.from(atob(output.data), (c) => c.charCodeAt(0));
      } else {
        if (sourceSniff === 'webp') throw new core.HttpError(400, 'unsupported_source', 'The configured image edit provider accepts PNG/JPEG only. Configure Gemini to edit WebP uploads.');
        const form = new FormData();
        form.append('model', cfg.model);
        form.append('prompt', instruction);
        form.append('size', `${size.width}x${size.height}`);
        form.append('image', new Blob([sourceBytes], { type: CONTAINER_TYPE[sourceSniff] }), `source.${CONTAINER_EXT[sourceSniff]}`);
        const res = await fetch(`${cfg.base}/images/edits`, { method: 'POST', headers: { Authorization: `Bearer ${cfg.key}` }, body: form });
        const text = await res.text();
        if (!res.ok) throw new core.HttpError(502, 'provider_error', `Image provider request failed (${res.status}): ${text.slice(0, 300)}`);
        let json: any = null;
        try { json = JSON.parse(text); } catch { throw new core.HttpError(502, 'provider_output_invalid', 'Image provider returned non-JSON output.'); }
        const parsed = parseImageProviderResponse(json);
        if (!parsed) throw new core.HttpError(502, 'provider_output_invalid', 'Image provider returned no image data.');
        if ('b64' in parsed) outBytes = Uint8Array.from(atob(parsed.b64), (c) => c.charCodeAt(0));
        else {
          if (!isSafeProviderUrl(parsed.url)) throw new core.HttpError(502, 'provider_output_invalid', 'Image provider returned an unsafe result URL.');
          const dl = await fetch(parsed.url);
          if (!dl.ok) throw new core.HttpError(502, 'provider_download_failed', `Could not download edited image (${dl.status}).`);
          outBytes = new Uint8Array(await dl.arrayBuffer());
        }
      }
      if (outBytes.length === 0 || outBytes.length > MAX_IMAGE_BYTES) {
        throw new core.HttpError(502, 'provider_output_invalid', `Edited image size is invalid (${outBytes.length} bytes).`);
      }
      const outSniff = sniffMedia(outBytes);
      if (!['png', 'jpeg', 'webp'].includes(outSniff)) {
        // Never pass the source back as if it were an edited result.
        throw new core.HttpError(502, 'provider_output_invalid', `Edited output is not a valid PNG/JPEG (sniffed: ${outSniff}).`);
      }

      const stored = await core.storeAsset(service, {
        workspaceId, kind: 'image', bytes: outBytes,
        ext: CONTAINER_EXT[outSniff], contentType: CONTAINER_TYPE[outSniff],
        prompt: instruction, provider: cfg.provider, sourceAssetId: resolvedSourceId,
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
      if (failed.credits_charged > 0) await core.refundJobOnce(service, failed, 'AI image edit failed').catch(() => undefined);
      else if (creditSpendSucceeded && creditCost > 0) {
        await core.refundCredits(service, workspaceId, creditCost, clientRequestId, 'AI image edit failed').catch(() => undefined);
        await core.updateJob(service, job.id, { credits_refunded: true }).catch(() => undefined);
      }
      if (err instanceof core.HttpError) throw err;
      throw new core.HttpError(502, 'generation_failed', message);
    }
  } catch (err) {
    if (err instanceof core.HttpError) return core.json({ code: err.code, message: err.message }, err.status);
    return core.json({ code: 'internal_error', message: String(err instanceof Error ? err.message : err) }, 500);
  }
});
