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
interface DropboxTokenResponse { access_token: string; refresh_token?: string; token_type: string; expires_in?: number; error_description?: string; error?: string }
export interface DropboxOAuthTokens { accessToken: string; refreshToken: string }
import { supabase } from './supabase';

const OAUTH_STORAGE_KEY = 'promora.dropbox.oauth.pending';
const EXPORT_FOLDER = '/PROMORA Exports';
const MAX_LISTED_FILES = 10000;

export function getDropboxAppKey(): string {
  return (import.meta.env.VITE_DROPBOX_APP_KEY as string | undefined)?.trim() ?? '';
}
export function getDropboxRedirectUri(): string {
  return typeof window === 'undefined' ? '' : window.location.origin + window.location.pathname;
}
function base64Url(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary).split('+').join('-').split('/').join('_').replace(/=+$/g, '');
}
function cleanOAuthQuery(): void {
  window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
}
export async function beginDropboxOAuth(appKey: string): Promise<void> {
  if (!appKey) throw new Error('Dropbox App Key is not configured for this Preview.');
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(64)));
  const state = base64Url(crypto.getRandomValues(new Uint8Array(24)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = base64Url(new Uint8Array(digest));
  sessionStorage.setItem(OAUTH_STORAGE_KEY, JSON.stringify({ verifier, state }));
  const params = new URLSearchParams({
    client_id: appKey, response_type: 'code', code_challenge: challenge,
    code_challenge_method: 'S256', token_access_type: 'offline',
    redirect_uri: getDropboxRedirectUri(), state,
  });
  window.location.assign('https://www.dropbox.com/oauth2/authorize?' + params.toString());
}
export async function completeDropboxOAuth(): Promise<DropboxOAuthTokens | null> {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const oauthError = params.get('error_description') || params.get('error');
  if (oauthError) { cleanOAuthQuery(); throw new Error('Dropbox authorization was not completed: ' + oauthError); }
  if (!code) return null;
  const raw = sessionStorage.getItem(OAUTH_STORAGE_KEY);
  sessionStorage.removeItem(OAUTH_STORAGE_KEY);
  const expected = raw ? JSON.parse(raw) as { verifier?: string; state?: string } : {};
  const state = params.get('state');
  cleanOAuthQuery();
  if (!expected.verifier || !expected.state || !state || state !== expected.state) {
    throw new Error('Dropbox sign-in could not be verified. Please connect again.');
  }
  const appKey = getDropboxAppKey();
  if (!appKey) throw new Error('Dropbox App Key is not configured for this Preview.');
  const body = new URLSearchParams({
    code, grant_type: 'authorization_code', client_id: appKey,
    code_verifier: expected.verifier, redirect_uri: getDropboxRedirectUri(),
  });
  const response = await fetch('https://api.dropboxapi.com/oauth2/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
  });
  const payload = await response.json() as DropboxTokenResponse;
  if (!response.ok || !payload.access_token || !payload.refresh_token) throw new Error(payload.error_description || payload.error || 'Dropbox did not return a refresh token. Reconnect and approve offline access.');
  return { accessToken: payload.access_token, refreshToken: payload.refresh_token };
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

export interface DropboxConnectionStatus {
  connected: boolean;
  accessToken?: string;
  reconnectRequired?: boolean;
}
async function callDropboxConnection(action: 'save' | 'status' | 'disconnect', appKey: string, refreshToken?: string): Promise<Record<string, unknown>> {
  if (!supabase) throw new Error('Supabase is not configured for this Preview.');
  const { data, error } = await supabase.functions.invoke('dropbox-connection', {
    body: { action, app_key: appKey, ...(refreshToken ? { refresh_token: refreshToken } : {}) },
  });
  if (error) throw new Error(error.message || 'Dropbox connection service is unavailable.');
  if (!data || typeof data !== 'object') throw new Error('Invalid Dropbox connection response.');
  return data as Record<string, unknown>;
}
export async function persistDropboxConnection(refreshToken: string, appKey: string): Promise<string> {
  const data = await callDropboxConnection('save', appKey, refreshToken);
  if (data.connected !== true || typeof data.access_token !== 'string') {
    throw new Error(typeof data.error === 'string' ? data.error : 'Could not securely save the Dropbox connection.');
  }
  return data.access_token;
}
export async function restoreDropboxConnection(appKey: string): Promise<DropboxConnectionStatus> {
  const data = await callDropboxConnection('status', appKey);
  if (data.connected === true && typeof data.access_token === 'string') return { connected: true, accessToken: data.access_token };
  return { connected: false, reconnectRequired: data.reconnect_required === true };
}
export async function disconnectDropboxConnection(appKey: string): Promise<void> {
  const data = await callDropboxConnection('disconnect', appKey);
  if (data.connected !== false) throw new Error('Dropbox could not be disconnected on the server.');
}
