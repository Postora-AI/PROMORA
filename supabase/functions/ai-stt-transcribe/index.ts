// PROMORA ai-stt-transcribe — genuine server-side speech-to-text.
// Accepts a multipart audio/video upload, validates type + magic bytes +
// size, calls the configured Whisper-compatible STT provider with
// server-held credentials, and returns sentence-level cues with real
// timestamps plus SRT/VTT. Unconfigured provider => clear 503, and never
// any fabricated captions.
import * as core from '../_shared/core.mjs';
import { canUseWorkspaceAi } from '../_shared/workspace-role.mjs';
import { cuesToSRT, cuesToVTT, segmentsToCues } from '../_shared/subtitles.mjs';
import { MAX_AUDIO_BYTES, isUuid, sniffMedia } from '../_shared/validate.mjs';

const PROVIDER = 'stt';
const AUDIO_CONTAINERS = new Set(['mp3', 'wav', 'ogg', 'mp4', 'webm']);

function providerConfig() {
  core.requireEnv(['STT_PROVIDER_BASE_URL', 'STT_PROVIDER_API_KEY', 'STT_PROVIDER_MODEL'], 'Speech-to-text provider');
  return {
    base: core.env('STT_PROVIDER_BASE_URL')!.replace(/\/$/, ''),
    key: core.env('STT_PROVIDER_API_KEY')!,
    model: core.env('STT_PROVIDER_MODEL')!,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: core.corsHeaders });
  if (req.method !== 'POST') return core.json({ code: 'method_not_allowed', message: 'POST only.' }, 405);
// Fail closed until a genuinely unlimited, quota-free provider is verified.
const QUOTA_FREE_PROVIDER_VERIFIED = false;
  if (!QUOTA_FREE_PROVIDER_VERIFIED) return core.json({ code: 'no_quota_free_provider_verified', message: 'Speech-to-text is disabled in free-only mode.' }, 503);

  try {
    // Authenticate before parsing or buffering an uploaded media body.
    const { client, user } = await core.requireUser(req);
    if (core.env('PROMORA_LEGACY_AI_STT_ENABLED') !== 'true') {
      throw new core.HttpError(503, 'feature_disabled', 'Legacy speech-to-text is disabled until a verified $0 provider path is approved.');
    }
    const contentLength = Number(req.headers.get('content-length'));
    if (Number.isFinite(contentLength) && contentLength > MAX_AUDIO_BYTES + 1024 * 1024) {
      throw new core.HttpError(413, 'upload_too_large', 'Audio upload exceeds the request size limit.');
    }
    const contentType = req.headers.get('content-type') || '';
    if (!contentType.includes('multipart/form-data')) {
      throw new core.HttpError(400, 'bad_request', 'multipart/form-data with an "audio" file field is required.');
    }
    const form = await req.formData().catch(() => null);
    if (!form) throw new core.HttpError(400, 'bad_request', 'Could not parse the upload.');
    const workspaceId = String(form.get('workspace_id') || '');
    const clientRequestId = String(form.get('client_request_id') || '');
    if (!isUuid(workspaceId)) throw new core.HttpError(400, 'bad_request', 'workspace_id (uuid) field is required.');
    if (!clientRequestId.trim()) throw new core.HttpError(400, 'bad_request', 'client_request_id field is required.');
    await core.assertWorkspaceMember(client, workspaceId);
    const { data: membership, error: membershipError } = await client
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (membershipError || !membership || !canUseWorkspaceAi(membership.role)) {
      throw new core.HttpError(403, 'workspace_ai_permission_denied', 'This workspace role cannot use speech-to-text.');
    }
    const file = form.get('audio') || form.get('file');
    if (!(file instanceof File)) throw new core.HttpError(400, 'bad_request', 'An "audio" file upload is required.');
    if (file.size === 0 || file.size > MAX_AUDIO_BYTES) {
      throw new core.HttpError(400, 'bad_request', `Audio size is invalid (${file.size} bytes; max ${MAX_AUDIO_BYTES}).`);
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const sniffed = sniffMedia(bytes);
    if (!AUDIO_CONTAINERS.has(sniffed)) {
      throw new core.HttpError(400, 'bad_request', `Unsupported audio/video container (sniffed: ${sniffed}). Use MP3, WAV, OGG, MP4 or WebM.`);
    }

    const service = core.serviceClient();

    let job = await core.findJob(service, workspaceId, clientRequestId);
    if (job && job.status === 'succeeded') {
      const meta = (job.result_meta || {}) as any;
      return core.json(core.publicJob(job, { cues: meta.cues || [], srt: meta.srt || '', vtt: meta.vtt || '', resumed: true }));
    }
    if (job && job.status === 'failed') {
      // Retry a transiently failed refund before returning the terminal job.
      job = await core.refundJobOnce(service, job, 'transcription failed; retrying pending refund');
      return core.json(core.publicJob(job, { resumed: true }), 200);
    }

    const cfg = providerConfig();
    const rate = core.intEnv('STT_CREDITS_PER_MINUTE', 0);
    if (!job) {
      job = await core.createJob(service, {
        workspace_id: workspaceId, user_id: user.id, kind: 'stt',
        client_request_id: clientRequestId, status: 'queued', provider: PROVIDER,
        credits_charged: 0, result_meta: { container: sniffed, bytes: bytes.length, filename: file.name },
      });
    }

    let debitCommittedThisAttempt = 0;
    try {
      const form2 = new FormData();
      const safeName = (file.name || '').split(/[\\/]/).pop()?.replace(/[^a-zA-Z0-9._-]/g, '_') || `audio.${sniffed}`;
      form2.append('file', new Blob([bytes], { type: file.type || 'audio/mpeg' }), safeName);
      form2.append('model', cfg.model);
      form2.append('response_format', 'verbose_json');
      form2.append('timestamp_granularities[]', 'segment');
      const res = await fetch(`${cfg.base}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.key}` },
        body: form2,
      });
      const text = await res.text();
      if (!res.ok) throw new core.HttpError(502, 'provider_error', `Speech-to-text provider failed (${res.status}): ${text.slice(0, 300)}`);
      let json: any = null;
      try { json = JSON.parse(text); } catch { throw new core.HttpError(502, 'provider_output_invalid', 'STT provider returned non-JSON output.'); }

      const segments = Array.isArray(json.segments) ? json.segments : [];
      const cues = segmentsToCues(segments);
      const durationSec = Number(json.duration);
      if (rate > 0 && job.credits_charged === 0) {
        const minutes = Number.isFinite(durationSec) && durationSec > 0 ? Math.ceil(durationSec / 60) : 1;
        const cost = minutes * rate;
        await core.spendCredits(service, workspaceId, cost, clientRequestId, `speech-to-text (${minutes} min)`);
        // Track the committed debit before linking it to the job so a failed
        // job update cannot silently strand a charge without a refund.
        debitCommittedThisAttempt = cost;
        job = await core.updateJob(service, job.id, { credits_charged: cost });
      }
      const srt = cuesToSRT(cues);
      const vtt = cuesToVTT(cues);
      job = await core.updateJob(service, job.id, {
        status: 'succeeded', error_detail: null,
        result_meta: { cues, srt, vtt, duration_sec: Number.isFinite(durationSec) ? durationSec : null, container: sniffed },
      });
      return core.json(core.publicJob(job, { cues, srt, vtt }));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const failed = await core.updateJob(service, job.id, { status: 'failed', error_detail: message.slice(0, 1000) }).catch(() => job);
      if (debitCommittedThisAttempt > 0 && failed.credits_charged !== debitCommittedThisAttempt) {
        const linkedForRefund = await core.updateJob(service, job.id, {
          credits_charged: debitCommittedThisAttempt,
          status: 'failed',
          error_detail: message.slice(0, 1000),
        }).catch(() => null);
        if (linkedForRefund) {
          await core.refundJobOnce(service, linkedForRefund, 'speech-to-text failed after debit').catch(() => {
            throw new core.HttpError(503, 'credit_refund_pending', 'Transcription failed and its credit refund is pending retry.');
          });
        } else {
          await core.refundCredits(
            service, workspaceId, debitCommittedThisAttempt, clientRequestId,
            'Speech-to-text failed before debit could be linked to job',
          ).catch(async () => {
            const recoveryJob = await core.updateJob(service, job.id, {
              credits_charged: debitCommittedThisAttempt,
              status: 'failed',
              error_detail: message.slice(0, 1000),
            }).catch(() => null);
            if (recoveryJob) {
              await core.refundJobOnce(service, recoveryJob, 'speech-to-text failed; retrying unlinked debit refund').catch(() => {
                throw new core.HttpError(503, 'credit_refund_pending', 'Transcription failed and its credit refund requires reconciliation.');
              });
              return;
            }
            throw new core.HttpError(503, 'credit_refund_pending', 'Transcription failed and its credit refund requires reconciliation.');
          });
        }
      } else {
        await core.refundJobOnce(service, failed, 'speech-to-text failed').catch(() => {
          throw new core.HttpError(503, 'credit_refund_pending', 'Transcription failed and its credit refund is pending retry.');
        });
      }
      if (err instanceof core.HttpError) throw err;
      throw new core.HttpError(502, 'transcription_failed', message);
    }
  } catch (err) {
    if (err instanceof core.HttpError) return core.json({ code: err.code, message: err.message }, err.status);
    return core.json({ code: 'internal_error', message: String(err instanceof Error ? err.message : err) }, 500);
  }
});
