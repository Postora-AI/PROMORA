import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dropbox = readFileSync(new URL('../../src/lib/dropbox.ts', import.meta.url), 'utf8');
const page = readFileSync(new URL('../../src/pages/ImportExportCenter.tsx', import.meta.url), 'utf8');
const env = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');

test('Dropbox OAuth uses PKCE and validates a one-time state before exchanging the code', () => {
  assert.match(dropbox, /code_challenge_method: 'S256'/);
  assert.match(dropbox, /code_verifier: expected\.verifier/);
  assert.match(dropbox, /state !== expected\.state/);
  assert.match(dropbox, /sessionStorage\.removeItem\(OAUTH_STORAGE_KEY\)/);
  assert.match(dropbox, /grant_type: 'authorization_code'/);
  assert.match(dropbox, /VITE_DROPBOX_APP_KEY/);
  assert.doesNotMatch(dropbox, /client_secret|app_secret/i);
  assert.match(env, /VITE_DROPBOX_APP_KEY=/);
});

test('Dropbox file browsing, importing and exporting use the authenticated Dropbox APIs', () => {
  assert.match(dropbox, /files\/list_folder/);
  assert.match(dropbox, /files\/download/);
  assert.match(dropbox, /files\/upload/);
  assert.match(dropbox, /PROMORA Exports/);
  assert.match(page, /Connect Dropbox/);
  assert.match(page, /importFromDropbox/);
  assert.match(page, /saveSelectedToDropbox/);
  assert.match(page, /entry\.size > 100 \* 1024 \* 1024/);
  assert.match(page, /getDropboxRedirectUri/);
});

test('Dropbox access tokens are held in component memory rather than persisted in browser storage', () => {
  assert.match(page, /const \[dropboxToken, setDropboxToken\] = useState<string \| null>\(null\)/);
  assert.doesNotMatch(page, /localStorage\.(setItem|getItem).*dropbox/i);
  assert.doesNotMatch(dropbox, /localStorage\.(setItem|getItem)/i);
});

test('Dropbox listing follows pagination and includes nested app-folder files with a safety cap', () => {
  assert.match(dropbox, /files\/list_folder\/continue/);
  assert.match(dropbox, /recursive: true/);
  assert.match(dropbox, /MAX_LISTED_FILES/);
});

test('Dropbox imports retain editable text for supported text-based file types', () => {
  assert.match(page, /const readable = \['csv',\s*'tsv',\s*'txt',\s*'md',\s*'json'\]\.includes\(ext\)/);
  assert.match(page, /saveCenterFile\(ownerKey, file, normalized\)/);
});
