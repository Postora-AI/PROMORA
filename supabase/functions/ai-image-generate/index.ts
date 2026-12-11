// Text-to-image generation through Google's Gemini image model. API credentials stay in Edge Function secrets.
import * as core from '../_shared/core.mjs';
import { CONTAINER_EXT, CONTAINER_TYPE, MAX_IMAGE_BYTES, isUuid, sniffMedia, validateImageGenerationBody } from '../_shared/validate.mjs';
import { geminiImageRequest, parseGeminiImageResponse, providerErrorMessage } from '../_shared/image-provider.mjs';

const PROVIDER = 'gemini';
const MIME_TO_CONTAINER = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/webp': 'webp' };

function providerConfig() {
  core.requireEnv(['GEMINI_API_KEY', 'GEMINI_IMAGE_MODEL'], 'Gemini image generation');
  const model = core.env('GEMINI_IMAGE_MODEL')!;
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(model)) throw new core.HttpError(503, 'provider_not_configured', 'GEMINI_IMAGE_MODEL is invalid.');
  return { key: core.env('GEMINI_API_KEY')!, model };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: core.corsHeaders });
  if (req.method !== 'POST') return core.json({ code: 'method_not_allowed', message: 'POST only.' }, 405);
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') throw new core.HttpError(400, 'bad_request', 'JSON body is required.');
    const { workspace_id: workspaceId, client_request_id: clientRequestId } = body;
    if (!isUuid(workspaceId)) throw new core.HttpError(400, 'bad_request', 'workspace_id (uuid) is required.');
    if (typeof clientRequestId !== 'string' || clientRequestId.trim().length < 8 || clientRequestId.length > 120) {
      throw new core.HttpError(400, 'bad_request', 'client_request_id must contain 8–120 characters.');
    }
    const validated = validateImageGenerationBody(body);
    if (!validated.ok) throw new core.HttpError(400, 'bad_request', validated.error);
    const { prompt, aspectRatio, style } = validated.value;
    const { client, user } = await core.requireUser(req);
    await core.assertWorkspaceMember(client, workspaceId);
    const service = core.serviceClient();
    let job = await core.findJob(service, workspaceId, clientRequestId);
    if (job && job.status === 'succeeded' && job.result_asset_id) {
      const asset = await core.getAssetRow(service, workspaceId, job.result_asset_id).catch(() => null);
      return core.json(core.publicJob(job, { storage_key: asset?.storage_key ?? null, resumed: true }));
    }
    if (job && job.status === 'failed') {
      job = await core.refundJobOnce(service, job, 'image generation failed; retrying pending refund');
      return core.json(core.publicJob(job, { resumed: true }));
    }

    // Fail closed before creating a job or spending credits if deployment config is incomplete.
    const cfg = providerConfig();
    const creditCost = core.intEnv('IMAGE_GENERATION_CREDITS', 10);
    if (!job) job = await core.createJob(service, {
      workspace_id: workspaceId, user_id: user.id, kind: 'image_generate',
      client_request_id: clientRequestId, status: 'queued', provider: PROVIDER,
      credits_charged: 0, result_meta: { aspect_ratio: aspectRatio, style },
    });

    let creditSpendSucceeded = false;
    try {
      if (creditCost > 0 && job.credits_charged === 0) {
        await core.spendCredits(service, workspaceId, creditCost, clientRequestId, `Gemini image generation (${aspectRatio})`);
        creditSpendSucceeded = true;
        job = await core.updateJob(service, job.id, { credits_charged: creditCost, status: 'running', attempts: (job.attempts || 0) + 1 });
      } else if (job.status === 'queued') {
        job = await core.updateJob(service, job.id, { status: 'running', attempts: (job.attempts || 0) + 1 });
      }
      const finalPrompt = style ? `${prompt}\n\nVisual style: ${style}.` : prompt;
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key },
        body: JSON.stringify(geminiImageRequest({ prompt: finalPrompt, aspectRatio })),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok) throw new core.HttpError(502, 'provider_error', `Gemini image request failed (${response.status}): ${providerErrorMessage(json)}`);
      const output = parseGeminiImageResponse(json);
      if (!output) throw new core.HttpError(502, 'provider_output_invalid', `Gemini returned no image: ${providerErrorMessage(json)}`);
      const bytes = Uint8Array.from(atob(output.data), c => c.charCodeAt(0));
      if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw new core.HttpError(502, 'provider_output_invalid', `Generated image size is invalid (${bytes.length} bytes).`);
      const container = MIME_TO_CONTAINER[output.mimeType as keyof typeof MIME_TO_CONTAINER];
      if (!container || sniffMedia(bytes) !== container) throw new core.HttpError(502, 'provider_output_invalid', 'Gemini image bytes do not match the declared image type.');
      const stored = await core.storeAsset(service, {
        workspaceId, kind: 'image', bytes, ext: CONTAINER_EXT[container], contentType: CONTAINER_TYPE[container],
        prompt: finalPrompt, provider: PROVIDER,
        meta: { aspect_ratio: aspectRatio, style, bytes: bytes.length, model: cfg.model },
      });
      job = await core.updateJob(service, job.id, {
        status: 'succeeded', result_asset_id: stored.id, error_detail: null,
        result_meta: { ...(job.result_meta || {}), bytes: bytes.length, model: cfg.model },
      });
      return core.json(core.publicJob(job, { storage_key: stored.storageKey }));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const failed = await core.updateJob(service, job.id, { status: 'failed', error_detail: message.slice(0, 1000) }).catch(() => job);
      if (failed.credits_charged > 0) await core.refundJobOnce(service, failed, 'Gemini image generation failed').catch(() => undefined);
      else if (creditSpendSucceeded && creditCost > 0) {
        // Covers a successful spend whose following job-row update failed; the RPC key is idempotent.
        await core.refundCredits(service, workspaceId, creditCost, clientRequestId, 'Gemini image generation failed').catch(() => undefined);
        await core.updateJob(service, job.id, { credits_refunded: true }).catch(() => undefined);
      }
      if (error instanceof core.HttpError) throw error;
      throw new core.HttpError(502, 'generation_failed', message);
    }
  } catch (error) {
    if (error instanceof core.HttpError) return core.json({ code: error.code, message: error.message }, error.status);
    return core.json({ code: 'internal_error', message: String(error instanceof Error ? error.message : error) }, 500);
  }
});
