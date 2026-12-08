// Shared Edge Function core (Deno runtime): auth, workspace membership,
// credit spend/refund, generation-job ledger, private storage assets.
// Secrets come only from the Edge Function environment (never VITE_*).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { isWorkspaceStorageKey } from './validate.mjs';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function env(name) {
  const v = Deno.env.get(name);
  return v && v.trim() !== '' ? v.trim() : null;
}

export function requireEnv(names, what) {
  const missing = names.filter((n) => !env(n));
  if (missing.length > 0) {
    throw new HttpError(503, 'provider_not_configured',
      `${what} is not configured on the server (missing ${missing.join(', ')}). No credits were charged and no output was faked.`);
  }
}

function supabaseUrl() {
  const url = env('SUPABASE_URL');
  if (!url) throw new HttpError(503, 'supabase_not_configured', 'SUPABASE_URL is not set on the server.');
  return url;
}

export function serviceClient() {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!key) throw new HttpError(503, 'supabase_not_configured', 'SUPABASE_SERVICE_ROLE_KEY is not set on the server.');
  return createClient(supabaseUrl(), key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function userClient(req) {
  const anon = env('SUPABASE_ANON_KEY');
  if (!anon) throw new HttpError(503, 'supabase_not_configured', 'SUPABASE_ANON_KEY is not set on the server.');
  const auth = req.headers.get('Authorization') || '';
  return createClient(supabaseUrl(), anon, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireUser(req) {
  const client = userClient(req);
  const { data, error } = await client.auth.getUser();
  if (error || !data?.user) throw new HttpError(401, 'unauthorized', 'A valid signed-in session is required.');
  return { client, user: data.user };
}

/** RLS-backed membership assert: the row is visible only to members/owners. */
export async function assertWorkspaceMember(client, workspaceId) {
  const { data, error } = await client.rpc('is_workspace_member', { ws: workspaceId });
  if (error) throw new HttpError(500, 'membership_check_failed', `Membership check failed: ${error.message}`);
  if (data !== true) throw new HttpError(403, 'not_workspace_member', 'You are not a member of this workspace.');
}

// ------------------------------------------------------------- job ledger --
export async function findJob(service, workspaceId, clientRequestId) {
  const { data, error } = await service
    .from('generation_jobs')
    .select('*')
    .eq('workspace_id', workspaceId)
    .eq('client_request_id', clientRequestId)
    .maybeSingle();
  if (error) throw new HttpError(500, 'job_lookup_failed', `Job lookup failed: ${error.message}`);
  return data;
}

export async function createJob(service, fields) {
  const { data, error } = await service.from('generation_jobs').insert(fields).select('*').single();
  if (error) throw new HttpError(500, 'job_create_failed', `Could not create generation job: ${error.message}`);
  return data;
}

export async function updateJob(service, jobId, patch) {
  const { data, error } = await service
    .from('generation_jobs')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', jobId)
    .select('*')
    .single();
  if (error) throw new HttpError(500, 'job_update_failed', `Could not update generation job: ${error.message}`);
  return data;
}

// ----------------------------------------------------------------- credits --
export async function spendCredits(service, workspaceId, amount, idempotencyKey, reason) {
  const { data, error } = await service.rpc('spend_credits', {
    p_workspace_id: workspaceId, p_amount: amount, p_reason: reason, p_idempotency_key: idempotencyKey,
  });
  if (error) throw new HttpError(402, 'credit_charge_failed', `Credit charge failed: ${error.message}. Generation was not started.`);
  return data;
}

export async function refundCredits(service, workspaceId, amount, jobClientRequestId, reason) {
  const { data, error } = await service.rpc('refund_credits', {
    p_workspace_id: workspaceId, p_amount: amount, p_reason: reason,
    p_idempotency_key: `${jobClientRequestId}:refund`,
  });
  if (error) throw new HttpError(500, 'credit_refund_failed', `Credit refund failed: ${error.message}`);
  return data;
}

/** Refund exactly once per job (guarded by credits_refunded flag + RPC idempotency). */
export async function refundJobOnce(service, job, reason) {
  if (!job || job.credits_charged <= 0 || job.credits_refunded) return job;
  await refundCredits(service, job.workspace_id, job.credits_charged, job.client_request_id, reason);
  return updateJob(service, job.id, { credits_refunded: true });
}

// ----------------------------------------------------------------- storage --
export async function storeAsset(service, { workspaceId, kind, bytes, ext, contentType, prompt = null, provider = null, sourceAssetId = null, meta = {} }) {
  const id = crypto.randomUUID();
  const folder = kind === 'video' ? 'video' : 'image';
  const storageKey = `${workspaceId}/${folder}/${id}.${ext}`;
  const { error: upErr } = await service.storage.from('media').upload(storageKey, bytes, { contentType, upsert: false });
  if (upErr) throw new HttpError(500, 'storage_upload_failed', `Private storage upload failed: ${upErr.message}`);
  const { data, error } = await service.from('media_assets').insert({
    workspace_id: workspaceId, kind, storage_key: storageKey, prompt,
    provider, source_asset_id: sourceAssetId, meta,
  }).select('id, storage_key').single();
  if (error) throw new HttpError(500, 'asset_record_failed', `Could not record media asset: ${error.message}`);
  return { id: data.id, storageKey: data.storage_key };
}

export async function downloadAssetBytes(service, workspaceId, storageKey) {
  if (!isWorkspaceStorageKey(storageKey, workspaceId)) {
    throw new HttpError(404, 'asset_not_found', 'Stored media not found in this workspace.');
  }
  const { data, error } = await service.storage.from('media').download(storageKey);
  if (error || !data) throw new HttpError(404, 'asset_not_found', `Stored media not found: ${storageKey}`);
  return new Uint8Array(await data.arrayBuffer());
}

export async function getAssetRow(service, workspaceId, assetId) {
  const { data, error } = await service
    .from('media_assets')
    .select('id, workspace_id, kind, storage_key, provider, source_asset_id')
    .eq('id', assetId)
    .maybeSingle();
  if (error) throw new HttpError(500, 'asset_lookup_failed', `Asset lookup failed: ${error.message}`);
  if (!data || data.workspace_id !== workspaceId
    || (data.storage_key && !isWorkspaceStorageKey(data.storage_key, workspaceId))) {
    throw new HttpError(404, 'asset_not_found', 'Source media asset not found in this workspace.');
  }
  return data;
}

export function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

export function intEnv(name, fallback) {
  const v = env(name);
  const n = v ? Number.parseInt(v, 10) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** Serialize a job row into the public API shape returned to the editor. */
export function publicJob(job, extra = {}) {
  return {
    job_id: job?.id ?? null,
    client_request_id: job?.client_request_id ?? null,
    kind: job?.kind ?? null,
    status: job?.status ?? null,
    provider: job?.provider ?? null,
    result_asset_id: job?.result_asset_id ?? null,
    credits_charged: job?.credits_charged ?? 0,
    credits_refunded: job?.credits_refunded ?? false,
    error: job?.error_detail ?? null,
    ...extra,
  };
}
