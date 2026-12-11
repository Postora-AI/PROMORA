export interface DropboxFileEntry {
  id: string;
  name: string;
  path_lower: string;
  path_display: string;
  size: number;
  client_modified?: string;
  server_modified?: string;
}
interface DropboxListResponse { entries: Array<DropboxFileEntry & { '.tag'?: string }>; has_more: boolean; cursor: string }
import { supabase } from './supabase';
const OAUTH_STORAGE_KEY = 'promora.dropbox.oauth.pending';
const EXPORT_FOLDER = '/PROMORA Exports';
const MAX_LISTED_FILES = 10000;
export function getDropboxAppKey(): string { return (import.meta.env.VITE_DROPBOX_APP_KEY as string | undefined)?.trim() ?? ''; }
export function getDropboxRedirectUri(): string { return window.location.origin + window.location.pathname; }
function base64Url(bytes: Uint8Array): string {
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
type AccountGuard = () => boolean;
const requireCurrent = (isCurrent: AccountGuard) => { if (!isCurrent()) throw new Error('Account changed.'); };
async function callDropboxConnection(action: string, ownerKey: string, isCurrent: AccountGuard, extra: Record<string, string> = {}): Promise<Record<string, unknown>> {
  if (!supabase) throw new Error('Supabase is not configured.');
  requireCurrent(isCurrent);
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  requireCurrent(isCurrent);
  const session = sessionData.session;
  if (sessionError || !session || session.user.id !== ownerKey) throw new Error('Account changed. Please reconnect.');
  // Pin this request to the verified user's access token, not a later global session.
  const { data, error } = await supabase.functions.invoke('dropbox-connection', { headers: { Authorization: `Bearer ${session.access_token}` }, body: { action, ...extra } });
  requireCurrent(isCurrent);
  if (error) throw new Error('Dropbox service unavailable. Check configuration or reconnect.');
  if (!data || typeof data !== 'object') throw new Error('Invalid Dropbox service response.');
  if (data.error) throw new Error(String(data.error));
  return data as Record<string, unknown>;
}
export async function beginDropboxOAuth(appKey: string, ownerKey: string, isCurrent: AccountGuard): Promise<void> {
  if (!appKey || !supabase) throw new Error('Dropbox or Supabase is not configured.');
  const { data } = await supabase.auth.getUser();
  requireCurrent(isCurrent);
  if (!data.user || data.user.id !== ownerKey) throw new Error('Sign in before connecting Dropbox.');
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(64)));
  const state = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  requireCurrent(isCurrent);
  sessionStorage.setItem(OAUTH_STORAGE_KEY, JSON.stringify({ verifier, state, userId: data.user.id, createdAt: Date.now() }));
  const params = new URLSearchParams({ client_id: appKey, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', token_access_type: 'offline', redirect_uri: getDropboxRedirectUri(), state });
  window.location.assign('https://www.dropbox.com/oauth2/authorize?' + params);
}
export async function completeDropboxOAuth(ownerKey: string, isCurrent: AccountGuard): Promise<string | null> {
  requireCurrent(isCurrent);
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const error = params.get('error');
  if (!code && !error) return null;
  window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
  const raw = sessionStorage.getItem(OAUTH_STORAGE_KEY);
  sessionStorage.removeItem(OAUTH_STORAGE_KEY);
  if (error) throw new Error('Dropbox authorization was not completed.');
  let pending: { verifier?: string; state?: string; userId?: string; createdAt?: number } = {};
  try { pending = raw ? JSON.parse(raw) : {}; } catch { /* fail closed */ }
  const { data } = await supabase!.auth.getUser();
  requireCurrent(isCurrent);
  if (data.user?.id !== ownerKey || !pending.verifier || !pending.state || pending.state !== params.get('state') || pending.userId !== data.user?.id || !pending.createdAt || Date.now() - pending.createdAt > 600000) throw new Error('Dropbox sign-in could not be verified. Please reconnect.');
  const result = await callDropboxConnection('exchange', ownerKey, isCurrent, { code: code!, verifier: pending.verifier });
  if (typeof result.access_token !== 'string') throw new Error('Dropbox connection failed. Please reconnect.');
  return result.access_token;
}
async function dropboxJson<T>(token: string, endpoint: string, args: Record<string, unknown>, body?: Record<string, unknown>): Promise<T> {
  const response = await fetch('https://api.dropboxapi.com/2/' + endpoint, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? args),
  });
  const payload = await response.json().catch(() => ({})) as T & { error_summary?: string };
  if (!response.ok) throw new Error(payload.error_summary || 'Dropbox request failed (' + response.status + ').');
  return payload;
}
export async function listDropboxFiles(token: string): Promise<DropboxFileEntry[]> {
  const first = await dropboxJson<DropboxListResponse>(token, 'files/list_folder', {}, {
    path: '', recursive: true, include_deleted: false, include_non_downloadable_files: false, limit: 200,
  });
  const entries = [...(first.entries ?? [])];
  let cursor = first.cursor;
  let hasMore = first.has_more;
  while (hasMore) {
    const next = await dropboxJson<DropboxListResponse>(token, 'files/list_folder/continue', {}, { cursor });
    entries.push(...(next.entries ?? []));
    cursor = next.cursor;
    hasMore = next.has_more;
    if (entries.length > MAX_LISTED_FILES) {
      throw new Error('Dropbox folder contains more than 10,000 entries. Narrow the folder and try again.');
    }
  }
  return entries.filter(entry => entry['.tag'] === 'file');
}
export async function downloadDropboxFile(token: string, path: string): Promise<Blob> {
  const response = await fetch('https://content.dropboxapi.com/2/files/download', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Dropbox-API-Arg': JSON.stringify({ path }) },
  });
  if (!response.ok) throw new Error((await response.text().catch(() => '')) || 'Could not download this file from Dropbox.');
  const declared = Number(response.headers.get('content-length'));
  if (declared > 100 * 1024 * 1024) throw new Error('Dropbox file exceeds the 100 MB limit.');
  return response.blob();
}
export async function uploadDropboxFile(token: string, name: string, blob: Blob): Promise<string> {
  try {
    await dropboxJson(token, 'files/create_folder_v2', {}, { path: EXPORT_FOLDER, autorename: false });
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('conflict')) throw error;
  }
  const normalizedName = name.split('/').join('_').split(String.fromCharCode(92)).join('_').split(String.fromCharCode(0)).join('_');
  const allDots = normalizedName.length > 0 && normalizedName.split('').every((character: string) => character === '.');
  const safeName = allDots ? 'file' : normalizedName.slice(0, 180) || 'export.bin';
  const response = await fetch('https://content.dropboxapi.com/2/files/upload', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token, 'Content-Type': 'application/octet-stream',
      'Dropbox-API-Arg': JSON.stringify({ path: EXPORT_FOLDER + '/' + safeName, mode: 'add', autorename: true, mute: false, strict_conflict: false }),
    },
    body: blob,
  });
  const payload = await response.json().catch(() => ({})) as { path_display?: string; error_summary?: string };
  if (!response.ok || !payload.path_display) throw new Error(payload.error_summary || 'Dropbox upload failed (' + response.status + ').');
  return payload.path_display;
}

export interface DropboxConnectionStatus { connected: boolean; accessToken?: string; reconnectRequired?: boolean }
export async function restoreDropboxConnection(_appKey: string, ownerKey: string, isCurrent: AccountGuard): Promise<DropboxConnectionStatus> {
  const data = await callDropboxConnection('status', ownerKey, isCurrent);
  if (data.connected === true && typeof data.access_token === 'string') return { connected: true, accessToken: data.access_token };
  return { connected: false, reconnectRequired: data.reconnect_required === true };
}
export async function disconnectDropboxConnection(_appKey: string, ownerKey: string, isCurrent: AccountGuard): Promise<void> {
  const data = await callDropboxConnection('disconnect', ownerKey, isCurrent);
  if (data.connected !== false) throw new Error('Dropbox could not be disconnected.');
}
