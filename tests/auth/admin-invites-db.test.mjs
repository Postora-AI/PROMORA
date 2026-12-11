import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = new PGlite({ extensions: { pgcrypto } });
const migration = readFileSync(new URL('../../supabase/migrations/007_admin_invites.sql', import.meta.url), 'utf8');
const SUPER = '10000000-0000-0000-0000-000000000001';
const ADMIN = '10000000-0000-0000-0000-000000000002';
const ORDINARY = '10000000-0000-0000-0000-000000000003';
const WRONG_EMAIL = '10000000-0000-0000-0000-000000000004';

await db.exec(`
  create role anon;
  create role authenticated;
  create schema auth;
  create schema private;
  create schema extensions;
  create extension pgcrypto with schema extensions;
  create table auth.users (id uuid primary key, email text not null, email_confirmed_at timestamptz, raw_user_meta_data jsonb not null default '{}'::jsonb);
  create table public.profiles (id uuid primary key references auth.users(id), email text, role text not null default 'user');
  create function auth.uid() returns uuid language sql stable set search_path='' as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
  -- Match the live Staging schema: the platform-admin predicate is private,
  -- not public. This deliberately catches search-path/schema regressions.
  create function private.is_platform_admin() returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.profiles where id=auth.uid() and role in ('admin','super_admin')) $$;
  create function public.prevent_profile_role_escalation() returns trigger language plpgsql security definer set search_path='' as $$ begin if new.role is distinct from old.role and not private.is_platform_admin() then raise exception 'role changes require a platform administrator'; end if; return new; end $$;
  create trigger profiles_prevent_role_escalation before update on public.profiles for each row execute function public.prevent_profile_role_escalation();
  insert into auth.users(id,email,email_confirmed_at) values ('${SUPER}','owner@example.test',now());
  insert into public.profiles(id,email,role) values ('${SUPER}','owner@example.test','super_admin');
  create function public.handle_new_user() returns trigger language plpgsql security definer set search_path='' as $$ begin insert into public.profiles(id,email,role) values(new.id,new.email,'user') on conflict(id) do nothing; return new; end $$;
  create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
`);
await db.exec(migration);

async function createInvite(email) {
  await db.exec(`select set_config('app.user_id','${SUPER}',false)`);
  const { rows } = await db.query('select public.create_platform_admin_invite($1) as token', [email]);
  return rows[0].token;
}
async function register(id, email, token, confirmed = false) {
  const confirmedAt = confirmed ? new Date().toISOString() : null;
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values ($1,$2,$3,$4::jsonb)', [id,email,confirmedAt,JSON.stringify({promora_admin_invite:token})]);
}
async function verify(id) {
  return db.query('update auth.users set email_confirmed_at=now() where id=$1', [id]);
}

await test('valid invitation is email-bound, unused, and grants Admin only upon email verification', async () => {
  const token = await createInvite('new-admin@example.test');
  assert.equal((await db.query('select public.validate_platform_admin_invite($1,$2) as valid', ['new-admin@example.test', token])).rows[0].valid, true);
  await register(ADMIN, 'new-admin@example.test', token);
  assert.equal((await db.query('select role from public.profiles where id=$1', [ADMIN])).rows[0].role, 'user');
  await verify(ADMIN);
  assert.equal((await db.query('select role from public.profiles where id=$1', [ADMIN])).rows[0].role, 'admin');
  assert.equal((await db.query('select public.validate_platform_admin_invite($1,$2) as valid', ['new-admin@example.test', token])).rows[0].valid, false);
});

test('unverified, wrong-email, and replayed invite attempts never grant Admin', async () => {
  const token = await createInvite('target@example.test');
  await register(ORDINARY, 'target@example.test', token);
  assert.equal((await db.query('select role from public.profiles where id=$1', [ORDINARY])).rows[0].role, 'user');
  const wrong = await createInvite('target@example.test');
  await register(WRONG_EMAIL, 'attacker@example.test', wrong);
  await verify(WRONG_EMAIL);
  assert.equal((await db.query('select role from public.profiles where id=$1', [WRONG_EMAIL])).rows[0].role, 'user');
  // Once this address verifies and consumes its invite, another identity cannot replay it.
  await verify(ORDINARY);
  const replayId = '10000000-0000-0000-0000-000000000005';
  await register(replayId, 'target@example.test', token);
  await verify(replayId);
  assert.equal((await db.query('select role from public.profiles where id=$1', [replayId])).rows[0].role, 'user');
});

test('an already-verified auth identity is processed after the default-user profile trigger', async () => {
  const id = '10000000-0000-0000-0000-000000000006';
  const token = await createInvite('verified-on-create@example.test');
  await register(id, 'verified-on-create@example.test', token, true);
  assert.equal((await db.query('select role from public.profiles where id=$1', [id])).rows[0].role, 'admin');
});

test('expired invitations are rejected and cannot be consumed', async () => {
  const token = await createInvite('expired@example.test');
  await db.query("update public.platform_admin_invites set expires_at = now() - interval '1 second' where email = 'expired@example.test'");
  assert.equal((await db.query('select public.validate_platform_admin_invite($1,$2) as valid', ['expired@example.test', token])).rows[0].valid, false);
  const id = '10000000-0000-0000-0000-000000000007';
  await register(id, 'expired@example.test', token);
  await verify(id);
  assert.equal((await db.query('select role from public.profiles where id=$1', [id])).rows[0].role, 'user');
});

test('ordinary authenticated profile role escalation remains blocked after migration', async () => {
  await db.exec(`select set_config('app.user_id','${WRONG_EMAIL}',false)`);
  await assert.rejects(db.query("update public.profiles set role='admin' where id=$1", [WRONG_EMAIL]), /role changes require a platform administrator/);
  await assert.rejects(db.query("update public.profiles set role='super_admin' where id=$1", [WRONG_EMAIL]), /role changes require a platform administrator/);
});

test('non-Super Admin cannot issue a privileged invite', async () => {
  await db.exec(`select set_config('app.user_id','${ADMIN}',false)`);
  await assert.rejects(db.query('select public.create_platform_admin_invite($1)', ['x@example.test']), /Super Admin required/);
});

test('cleanup disposable database', async () => { await db.close(); assert.ok(true); });
