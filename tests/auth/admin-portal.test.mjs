import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const auth = read('../../src/lib/auth.tsx');
const pages = read('../../src/pages/Auth.tsx');
const app = read('../../src/App.tsx');
const migration = read('../../supabase/migrations/007_admin_invites.sql');
const priorSecurity = read('../../supabase/migrations/002_security_hardening.sql');

test('Admin Portal is separate and includes login, invitation-based account creation, and recovery', () => {
  assert.match(app, /path="\/admin\/login" element=\{<AdminLogin \/>\}/);
  assert.match(app, /path="\/admin\/create-account" element=\{<AdminSignup \/>\}/);
  assert.match(pages, /Need an Admin account\?[\s\S]*?to="\/admin\/create-account"/);
  assert.match(pages, /to="\/forgot-password"/);
  assert.match(pages, /Create an Admin account/);
  assert.match(pages, /One-time Admin invitation/);
  assert.match(pages, /auth\.signUp\(name\.trim\(\), email, pw, invite\.trim\(\)\)/);
  assert.match(pages, /adminVerification && auth\.session[\s\S]*?auth\.role === 'admin'[\s\S]*?navigate\('\/admin'/);
  assert.match(pages, /aria-label=\{show \? 'Hide password' : 'Show password'\}/);
});

test('self-signup is fixed to ordinary role and cannot supply a role field', () => {
  assert.match(priorSecurity, /nullif\(new\.raw_user_meta_data ->> 'full_name', ''\),\s*'user'\s*-- fixed default/);
  assert.match(auth, /const metadata: Record<string, string> = \{ full_name: name \}/);
  assert.doesNotMatch(auth, /metadata\.role\s*=/);
  assert.match(migration, /role text not null check \(role = 'admin'\)/);
  assert.match(migration, /from public\.profiles[\s\S]*?where id = auth\.uid\(\) and role = 'super_admin'/);
  assert.match(migration, /email = pg_catalog\.lower\(new\.email\)/);
  assert.match(migration, /used_at is null[\s\S]*?expires_at > pg_catalog\.now\(\)/);
  assert.match(migration, /new\.email_confirmed_at is null/);
  assert.match(migration, /update public\.profiles[\s\S]*?set role = 'admin'[\s\S]*?where id = new\.id and role = 'user'/);
  assert.match(migration, /revoke all on public\.platform_admin_invites from public, anon, authenticated/);
  assert.match(migration, /revoke all on function public\.create_platform_admin_invite\(text\) from public, anon/);
});

test('migration matches Staging private helper and uses hardened SECURITY DEFINER search paths', () => {
  assert.match(migration, /not private\.is_platform_admin\(\)/);
  assert.doesNotMatch(migration, /and not public\.is_platform_admin\(\)/);
  assert.match(migration, /create or replace function public\.prevent_profile_role_escalation\(\)[\s\S]*?set search_path = ''/);
  assert.match(migration, /create or replace function public\.create_platform_admin_invite\(p_email text\)[\s\S]*?set search_path = ''/);
  assert.match(migration, /extensions\.gen_random_bytes\(32\)/);
  assert.match(migration, /extensions\.digest\(/);
});

test('existing admin login uses shared Supabase Auth, with no client metadata authorization', () => {
  assert.match(pages, /export function AdminLogin\(\)/);
  assert.match(pages, /const \{ error \} = await auth\.signIn\(email, pw\)/);
  assert.match(auth, /signInWithPassword\(\{ email, password \}\)/);
  assert.match(app, /<Route element=\{<AdminGate \/>}>/);
  assert.match(read('../../src/components/layouts.tsx'), /if \(!isAdminRole\(role\)\)/);
});
