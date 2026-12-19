// PROMORA ai-render — server-side MP4/WebM rendering via the dedicated
// FFmpeg renderer service (server/render-service). Clip bytes are fetched
// from private workspace storage, rendered by the service, then the output
// container is sniffed and its probe metadata validated before storage.
// A WebM result is NEVER renamed to MP4 (or vice versa): container mismatch
// fails the job and refunds any credits.
import * as core from '../_shared/core.mjs';
import { canUseWorkspaceAi } from '../_shared/workspace-role.mjs';
import { validateRenderSettings } from '../_shared/render-input.mjs';
import {
  CONTAINER_EXT, CONTAINER_TYPE, isUuid, isWorkspaceStorageKey, resolutionHeight, sniffMedia, validateRenderBody,
} from '../_shared/validate.mjs';

const PROVIDER = 'ffmpeg_renderer';

function rendererConfig() {
  core.requireEnv(['RENDER_SERVICE_URL', 'RENDER_SHARED_SECRET'], 'Render service');
  return { base: core.env('RENDER_SERVICE_URL')!.replace(/\/$/, ''), secret: core.env('RENDER_SHARED_SECRET')! };
}

async function rendererFetch(cfg: any, path: string, init: RequestInit = {}) {
  return fetch(`${cfg.base}${path}`, {
    ...init,
    headers: { 'X-Render-Secret': cfg.secret, ...(init.headers || {}) },
  });
}

// Fail closed until a server renderer with no infrastructure or per-render cost is verified.
const FREE_SERVER_RENDERER_VERIFIED = false;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: core.corsHeaders });
  if (req.method !== 'POST') return core.json({ code: 'method_not_allowed', message: 'POST only.' }, 405);
  if (!FREE_SERVER_RENDERER_VERIFIED) return core.json({ code: 'free_server_renderer_not_verified', message: 'Server rendering is disabled in free-only mode. Use Browser Export or local HyperFrames.' }, 503);
  try {
    // This endpoint still depends on the legacy generation_jobs table and
    // core storage helpers that target the absent Staging "media" bucket.
    // Keep it unavailable unless a separately reviewed compatibility rollout
    // explicitly opts in. The flag is false/unset by default.
    if (core.env('PROMORA_LEGACY_AI_RENDER_ENABLED') !== 'true') {
      throw new core.HttpError(503, 'feature_disabled', 'Legacy server rendering is disabled until its Staging storage and request-ledger compatibility migration is verified.');
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') throw new core.HttpError(400, 'bad_request', 'JSON body is required.');
    const { workspace_id: workspaceId, client_request_id: clientRequestId } = body;
    if (!isUuid(workspaceId)) throw new core.HttpError(400, 'bad_request', 'workspace_id (uuid) is required.');
    if (typeof clientRequestId !== 'string' || !clientRequestId.trim()) {
      throw new core.HttpError(400, 'bad_request', 'client_request_id is required for idempotent rendering.');
    }
    const validated = validateRenderBody(body);
    if (!validated.ok) throw new core.HttpError(400, 'bad_request', validated.error);
    const { format, resolution } = validated.value;
    const renderInput = validateRenderSettings(body.settings || {}, body.captions || []);
    if (!renderInput.ok) throw new core.HttpError(400, 'bad_request', renderInput.error);
    const { settings, captions } = renderInput.value;
    const clips = Array.isArray(body.clips) ? body.clips : [];

    const { client, user } = await core.requireUser(req);
    await core.assertWorkspaceMember(client, workspaceId);
    // Enforce the role at the Edge Function boundary. UI-only restrictions
    // are not authorization; workspace_client and unknown roles must fail closed.
    const { data: membership, error: membershipError } = await client
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (membershipError || !membership || !canUseWorkspaceAi(membership.role)) {
      throw new core.HttpError(403, 'workspace_ai_permission_denied', 'This workspace role cannot use server rendering.');
    }
    const service = core.serviceClient();

    let job = await core.findJob(service, workspaceId, clientRequestId);
    if (job && job.status === 'succeeded' && job.result_asset_id) {
      const asset = await core.getAssetRow(service, workspaceId, job.result_asset_id).catch(() => null);
      return core.json(core.publicJob(job, { storage_key: asset?.storage_key ?? null, resumed: true }));
    }
    if (job && job.status === 'failed') {
      // Retry a transiently failed refund before returning the terminal job.
      job = await core.refundJobOnce(service, job, 'render failed; retrying pending refund');
      return core.json(core.publicJob(job, { resumed: true }), 200);
    }

    const cfg = rendererConfig();
    const creditCost = core.intEnv('RENDER_CREDITS', 0);
    if (!job) {
      job = await core.createJob(service, {
        workspace_id: workspaceId, user_id: user.id, kind: 'render',
        client_request_id: clientRequestId, status: 'queued', provider: PROVIDER,
        credits_charged: 0, result_meta: { format, resolution, clip_count: clips.length },
      });
    }

    try {
      if (creditCost > 0 && job.credits_charged === 0) {
        await core.spendCredits(service, workspaceId, creditCost, clientRequestId, `server render (${format} ${resolution})`);
        job = await core.updateJob(service, job.id, { credits_charged: creditCost, status: 'running', attempts: (job.attempts || 0) + 1 });
      } else if (job.status === 'queued') {
        job = await core.updateJob(service, job.id, { status: 'running', attempts: (job.attempts || 0) + 1 });
      }

      let rendererJobId: string | null = job.provider_job_id;
      if (!rendererJobId) {
        const form = new FormData();
        const clipSpecs: any[] = [];
        for (let i = 0; i < clips.length; i++) {
          const c = clips[i];
          let storageKey: string | null = null;
          if (c.asset_id) {
            if (!isUuid(c.asset_id)) throw new core.HttpError(400, 'bad_request', `clips[${i}].asset_id must be a uuid.`);
            const row = await core.getAssetRow(service, workspaceId, c.asset_id);
            storageKey = row.storage_key;
          } else if (isWorkspaceStorageKey(c.storage_key, workspaceId)) {
            storageKey = c.storage_key;
          }
          if (!storageKey) throw new core.HttpError(400, 'bad_request', `clips[${i}] must reference a workspace asset_id or workspace storage_key.`);
          const bytes = await core.downloadAssetBytes(service, workspaceId, storageKey);
          const sniffed = sniffMedia(bytes);
          if (sniffed !== 'mp4' && sniffed !== 'webm') {
            throw new core.HttpError(400, 'bad_request', `clips[${i}] is not a valid MP4/WebM (sniffed: ${sniffed}).`);
          }
          form.append(`clip${i}`, new Blob([bytes], { type: CONTAINER_TYPE[sniffed] }), `clip${i}.${CONTAINER_EXT[sniffed]}`);
          clipSpecs.push({
            file: `clip${i}`, trim_start: Number(c.trim_start ?? c.trimStart ?? 0) || 0,
            trim_end: c.trim_end != null ? Number(c.trim_end) : (c.trimEnd != null ? Number(c.trimEnd) : null),
          });
        }
        // Optional background music from workspace storage.
        let musicKey: string | null = null;
        if (body.music_asset_id && isUuid(body.music_asset_id)) {
          musicKey = (await core.getAssetRow(service, workspaceId, body.music_asset_id)).storage_key;
        } else if (isWorkspaceStorageKey(body.music_storage_key, workspaceId)) {
          musicKey = body.music_storage_key;
        }
        if (musicKey) {
          const mBytes = await core.downloadAssetBytes(service, workspaceId, musicKey);
          form.append('music', new Blob([mBytes], { type: 'application/octet-stream' }), 'music.bin');
        }
        const spec = { format, resolution, clips: clipSpecs, settings, captions };
        form.append('spec', JSON.stringify(spec));
        const res = await rendererFetch(cfg, '/render', { method: 'POST', body: form });
        const text = await res.text();
        if (!res.ok) throw new core.HttpError(502, 'renderer_error', `Render service rejected the job (${res.status}): ${text.slice(0, 300)}`);
        let created: any = null;
        try { created = JSON.parse(text); } catch { throw new core.HttpError(502, 'renderer_error', 'Render service returned non-JSON.'); }
        rendererJobId = created.job_id ? String(created.job_id) : null;
        if (!rendererJobId) throw new core.HttpError(502, 'renderer_error', 'Render service returned no job_id.');
        job = await core.updateJob(service, job.id, { provider_job_id: rendererJobId });
      }

      let statusJson: any = null;
      for (let i = 0; i < 12; i++) {
        const res = await rendererFetch(cfg, `/jobs/${encodeURIComponent(rendererJobId!) }`);
        if (!res.ok) throw new core.HttpError(502, 'renderer_error', `Render status lookup failed (${res.status}).`);
        statusJson = await res.json().catch(() => null);
        if (!statusJson) throw new core.HttpError(502, 'renderer_error', 'Render service returned non-JSON status.');
        if (statusJson.status === 'succeeded' || statusJson.status === 'failed') break;
        await core.sleep(4000);
      }
      if (!statusJson || statusJson.status === 'queued' || statusJson.status === 'running') {
        job = await core.updateJob(service, job.id, { status: 'running', provider_job_id: rendererJobId });
        return core.json(core.publicJob(job, { progress: statusJson?.progress ?? null, message: 'Render still running; re-invoke with the same client_request_id to resume.' }), 202);
      }
      if (statusJson.status === 'failed') {
        throw new core.HttpError(502, 'render_failed', String(statusJson.error || 'Renderer failed.'));
      }

      const probe = statusJson.probe || {};
      const fileRes = await rendererFetch(cfg, `/jobs/${encodeURIComponent(rendererJobId!)}/file`);
      if (!fileRes.ok) throw new core.HttpError(502, 'renderer_error', `Could not download rendered file (${fileRes.status}).`);
      const bytes = new Uint8Array(await fileRes.arrayBuffer());
      const sniffed = sniffMedia(bytes);
      if (sniffed !== format) {
        throw new core.HttpError(502, 'render_output_invalid', `Rendered container (${sniffed}) does not match requested format (${format}). Refusing to mislabel.`);
      }
      const expectedHeight = resolutionHeight(resolution)!;
      if (probe.height && Number(probe.height) !== expectedHeight) {
        throw new core.HttpError(502, 'render_output_invalid', `Rendered height ${probe.height} does not match requested ${resolution}.`);
      }
      if (format === 'mp4' && probe.video_codec && probe.video_codec !== 'h264') {
        throw new core.HttpError(502, 'render_output_invalid', `MP4 output must be H.264 (probe: ${probe.video_codec}).`);
      }
      if (format === 'webm' && probe.video_codec && probe.video_codec !== 'vp9' && probe.video_codec !== 'vp8') {
        throw new core.HttpError(502, 'render_output_invalid', `WebM output must be VP8/VP9 (probe: ${probe.video_codec}).`);
      }

      const stored = await core.storeAsset(service, {
        workspaceId, kind: 'video', bytes,
        ext: CONTAINER_EXT[sniffed], contentType: CONTAINER_TYPE[sniffed],
        prompt: String(settings.title || 'server render'), provider: PROVIDER,
        meta: { render: true, format, resolution, probe, bytes: bytes.length },
      });
      job = await core.updateJob(service, job.id, {
        status: 'succeeded', result_asset_id: stored.id, error_detail: null,
        result_meta: { ...(job.result_meta || {}), probe, bytes: bytes.length },
      });
      return core.json(core.publicJob(job, { storage_key: stored.storageKey, probe }));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const failed = await core.updateJob(service, job.id, { status: 'failed', error_detail: message.slice(0, 1000) }).catch(() => job);
      await core.refundJobOnce(service, failed, `render failed (${format})`).catch(() => undefined);
      if (err instanceof core.HttpError) throw err;
      throw new core.HttpError(502, 'render_failed', message);
    }
  } catch (err) {
    if (err instanceof core.HttpError) return core.json({ code: err.code, message: err.message }, err.status);
    return core.json({ code: 'internal_error', message: String(err instanceof Error ? err.message : err) }, 500);
  }
});
