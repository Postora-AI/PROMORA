export function createDropboxHandler(core, fetchProvider = fetch) {
const reply = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...core.corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Pragma': 'no-cache' },
});

return async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: core.corsHeaders });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed.' }, 405);
  try {
    // Never accept a user ID from the request. Authenticate before accessing Vault.
    const { user } = await core.requireUser(req);
    core.requireEnv(['DROPBOX_APP_KEY', 'DROPBOX_APP_SECRET', 'DROPBOX_REDIRECT_URI'], 'Dropbox');
    const appKey = core.env('DROPBOX_APP_KEY');
    const secret = core.env('DROPBOX_APP_SECRET');
    const redirect = core.env('DROPBOX_REDIRECT_URI');
    const service = core.serviceClient();
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') return reply({ error: 'Invalid request.' }, 400);
    if (body.action === 'disconnect') {
      const { error } = await service.rpc('delete_dropbox_refresh_token', { p_user_id: user.id });
      if (error) throw new Error('Vault delete failed');
      return reply({ connected: false });
    }
    if (body.action !== 'exchange' && body.action !== 'status') return reply({ error: 'Invalid action.' }, 400);
    let params;
    if (body.action === 'exchange') {
      if (typeof body.code !== 'string' || body.code.length < 1 || body.code.length > 4096 || typeof body.verifier !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(body.verifier)) return reply({ error: 'Invalid authorization response. Please reconnect.' }, 400);
      params = new URLSearchParams({ grant_type: 'authorization_code', code: body.code, code_verifier: body.verifier, redirect_uri: redirect, client_id: appKey, client_secret: secret });
    } else {
      const { data, error } = await service.rpc('get_dropbox_refresh_token', { p_user_id: user.id });
      if (error) throw new Error('Vault lookup failed');
      const token = data?.[0]?.refresh_token;
      if (!token) return reply({ connected: false });
      params = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: token, client_id: appKey, client_secret: secret });
    }
    const response = await fetchProvider('https://api.dropboxapi.com/oauth2/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: params, signal: AbortSignal.timeout(12000),
    });
    const tokens = await response.json().catch(() => ({}));
    if (!response.ok || typeof tokens.access_token !== 'string') {
      if (body.action === 'status' && tokens.error === 'invalid_grant') return reply({ connected: false, reconnect_required: true });
      return reply({ error: 'Dropbox authorization failed. Please reconnect or check server configuration.' }, 502);
    }
    if (body.action === 'exchange') {
      if (typeof tokens.refresh_token !== 'string') return reply({ error: 'Dropbox did not issue an offline token. Please reconnect.' }, 502);
      const { error } = await service.rpc('save_dropbox_refresh_token', { p_user_id: user.id, p_refresh_token: tokens.refresh_token });
      if (error) throw new Error('Vault save failed');
    }
    return reply({ connected: true, access_token: tokens.access_token, expires_in: tokens.expires_in });
  } catch (error) {
    if (error instanceof core.HttpError) return reply({ error: error.message }, error.status);
    // Do not log provider responses, codes, secrets, or tokens.
    return reply({ error: 'Dropbox service is unavailable. Check backend configuration and reconnect.' }, 503);
  }
};
}
