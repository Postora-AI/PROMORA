// PROMORA ai-video-generate — real provider video generation, server-side.
// Credits are charged before generation (spend_credits, idempotent per
// client_request_id) and refunded exactly once on failure. Provider output
// is downloaded, container-sniffed and stored in private Supabase Storage
// before any success is reported. Re-invoking with the same
// client_request_id resumes polling of the same provider job.
import * as core from '../_shared/core.mjs';
import {
  CONTAINER_EXT, CONTAINER_TYPE, MAX_VIDEO_BYTES, isSafeProviderUrl, isUuid,
  parseVideoProviderResponse, resolutionHeight, sniffMedia, validateDuration, validateResolution,
} from '../_shared/validate.mjs';

const PROVIDER = 'video'; // provider label stored on jobs/assets

function providerConfig() {
  core.requireEnv(['VIDEO_PROVIDER_BASE_URL', 'VIDEO_PROVIDER_API_KEY', 'VIDEO_PROVIDER_MODEL'], 'Video generation provider');
  return {
    base: core.env('VIDEO_PROVIDER_BASE_URL')!.replace(/\/$/, ''),
    key: core.env('VIDEO_PROVIDER_API_KEY')!,
    model: core.env('VIDEO_PROVIDER_MODEL')!,
    resolutions: (core.env('VIDEO_PROVIDER_RESOLUTIONS') || '480p,720p,1080p').split(',').map((s) => s.trim()).filter(Boolean),
  };
}

async function providerFetch(cfg: any, path: string, init: RequestInit = {}) {
  const res = await fetch(`${cfg.base}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* non-JSON provider error body */ }
  if (!res.ok) {
    throw new core.HttpError(502, 'provider_error', `Video provider request failed (${res.status}): ${text.slice(0, 300)}`);
  }
  return json;
}

async function downloadValidated(url: string): Promise<{ bytes: Uint8Array; container: string }> {
  if (!isSafeProviderUrl(url)) throw new core.HttpError(502, 'provider_output_invalid', 'Provider returned an unsafe result URL.');
  const res = await fetch(url);
  if (!res.ok) throw new core.HttpError(502, 'provider_download_failed', `Could not download generated video (${res.status}).`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_VIDEO_BYTES) {
    throw new core.HttpError(502, 'provider_output_invalid', `Generated video size is invalid (${bytes.length} bytes).`);
  }
  const container = sniffMedia(bytes);
  if (container !== 'mp4' && container !== 'webm') {
    throw new core.HttpError(502, 'provider_output_invalid', `Provider output is not a valid MP4/WebM video (sniffed: ${container}).`);
  }
  return { bytes, container };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: core.corsHeaders });
  if (req.method !== 'POST') return core.json({ code: 'method_not_allowed', message: 'POST only.' }, 405);
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') throw new core.HttpError(400, 'bad_request', 'JSON body is required.');
    const { workspace_id: workspaceId, client_request_id: clientRequestId } = body;
    if (!isUuid(workspaceId)) throw new core.HttpError(400, 'bad_request', 'workspace_id (uuid) is required.');
    if (typeof clientRequestId !== 'string' || clientRequestId.trim() === '') {
      throw new core.HttpError(400, 'bad_request', 'client_request_id is required for idempotent generation.');
    }
    const prompt = String(body.prompt || '').trim();
    if (!prompt) throw new core.HttpError(400, 'bad_request', 'prompt is required.');
    const duration = validateDuration(body.duration_sec ?? body.durationSeconds ?? 15);
    if (!duration) throw new core.HttpError(400, 'bad_request', 'duration_sec must be 10 or 15.');
    const aspectRatio = String(body.aspect_ratio || body.aspectRatio || '9:16');
    if (!/^\d+:\d+$/.test(aspectRatio)) throw new core.HttpError(400, 'bad_request', 'aspect_ratio must look like "9:16".');

    const { client, user } = await core.requireUser(req);
    await core.assertWorkspaceMember(client, workspaceId);
    const service = core.serviceClient();

    // Idempotent resume: same client_request_id always resolves to one job.
    let job = await core.findJob(service, workspaceId, clientRequestId);
    if (job && job.status === 'succeeded' && job.result_asset_id) {
      const asset = await core.getAssetRow(service, workspaceId, job.result_asset_id).catch(() => null);
      return core.json(core.publicJob(job, { storage_key: asset?.storage_key ?? null, resumed: true }));
    }
    if (job && job.status === 'failed') {
      // Retry a transiently failed refund before returning the terminal job.
      job = await core.refundJobOnce(service, job, 'video generation failed; retrying pending refund');
      return core.json(core.publicJob(job, { resumed: true }), 200);
    }

    const cfg = providerConfig();
    const resolution = validateResolution(String(body.resolution || '720p'), cfg.resolutions);
    if (!resolution) {
      throw new core.HttpError(400, 'unsupported_resolution',
        `Resolution "${body.resolution}" is not supported by the configured provider (supports: ${cfg.resolutions.join(', ')}).`);
    }
    const creditCost = core.intEnv('VIDEO_CLIP_CREDITS', 25);

    if (!job) {
      job = await core.createJob(service, {
        workspace_id: workspaceId, user_id: user.id, kind: 'video_clip',
        client_request_id: clientRequestId, status: 'queued', provider: PROVIDER,
        credits_charged: 0, result_meta: { duration_sec: duration, aspect_ratio: aspectRatio, resolution },
      });
    }

    try {
      // Charge BEFORE generation (idempotent: replay applies once).
      if (creditCost > 0 && job.credits_charged === 0) {
        await core.spendCredits(service, workspaceId, creditCost, clientRequestId, `video clip generation (${aspectRatio}, ${duration}s)`);
        job = await core.updateJob(service, job.id, { credits_charged: creditCost, status: 'running', attempts: (job.attempts || 0) + 1 });
      } else if (job.status === 'queued') {
        job = await core.updateJob(service, job.id, { status: 'running', attempts: (job.attempts || 0) + 1 });
      }

      let parsed = { state: 'unknown' } as any;
      if (!job.provider_job_id) {
        const created = await providerFetch(cfg, '/videos/generations', {
          method: 'POST',
          body: JSON.stringify({
            model: cfg.model, prompt, duration, aspect_ratio: aspectRatio, resolution,
            idempotency_key: clientRequestId,
          }),
        });
        parsed = parseVideoProviderResponse(created);
        if (parsed.state === 'pending' && parsed.providerJobId) {
          job = await core.updateJob(service, job.id, { provider_job_id: parsed.providerJobId });
        }
      } else {
        parsed = { state: 'pending', providerJobId: job.provider_job_id };
      }

      // Bounded polling; re-invocation with the same key resumes here.
      for (let i = 0; i < 12 && parsed.state === 'pending'; i++) {
        await core.sleep(4000);
        if (!parsed.providerJobId) break;
        const polled = await providerFetch(cfg, `/videos/generations/${encodeURIComponent(parsed.providerJobId)}`);
        parsed = parseVideoProviderResponse(polled);
      }

      if (parsed.state === 'pending') {
        job = await core.updateJob(service, job.id, { status: 'running', provider_job_id: parsed.providerJobId || job.provider_job_id });
        return core.json(core.publicJob(job, { message: 'Generation still running at the provider; re-invoke with the same client_request_id to resume.' }), 202);
      }
      if (parsed.state !== 'succeeded' || !parsed.url) {
        throw new core.HttpError(502, 'provider_failed', parsed.error || 'Video provider returned no usable video URL.');
      }

      const { bytes, container } = await downloadValidated(parsed.url);
      const stored = await core.storeAsset(service, {
        workspaceId, kind: 'video', bytes,
        ext: CONTAINER_EXT[container], contentType: CONTAINER_TYPE[container],
        prompt, provider: PROVIDER,
        meta: { duration_sec: duration, aspect_ratio: aspectRatio, resolution, height: resolutionHeight(resolution), container, bytes: bytes.length },
      });
      job = await core.updateJob(service, job.id, {
        status: 'succeeded', result_asset_id: stored.id, error_detail: null,
        result_meta: { ...(job.result_meta || {}), container, bytes: bytes.length },
      });
      return core.json(core.publicJob(job, { storage_key: stored.storageKey, url: parsed.url }));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const failed = await core.updateJob(service, job.id, { status: 'failed', error_detail: message.slice(0, 1000) }).catch(() => job);
      await core.refundJobOnce(service, failed, `video generation failed (${aspectRatio})`).catch(() => undefined);
      if (err instanceof core.HttpError) throw err;
      throw new core.HttpError(502, 'generation_failed', message);
    }
  } catch (err) {
    if (err instanceof core.HttpError) return core.json({ code: err.code, message: err.message }, err.status);
    return core.json({ code: 'internal_error', message: String(err instanceof Error ? err.message : err) }, 500);
  }
});
