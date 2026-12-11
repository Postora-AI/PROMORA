import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const migration = readFileSync(
  new URL('../../supabase/migrations/007_workspace_auto_provisioning.sql', import.meta.url),
  'utf8',
);

async function createDatabase() {
  const db = new PGlite();
  await db.exec(`
    create schema auth;
    create schema private;
    create role anon nologin;
    create role authenticated nologin;
    create role supabase_auth_admin nologin;
    create table auth.users (
      id uuid primary key,
      email text,
      raw_user_meta_data jsonb not null default '{}'::jsonb
    );
    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      full_name text,
      email text,
      role text not null default 'user'
    );
    create table public.workspaces (
      id uuid primary key default gen_random_uuid(),
      name text not null,
      owner_id uuid not null references auth.users(id) on delete cascade,
      plan text not null default 'free'
    );
    create table public.workspace_members (
      workspace_id uuid not null references public.workspaces(id) on delete cascade,
      user_id uuid not null references auth.users(id) on delete cascade,
      role text not null default 'workspace_member',
      primary key (workspace_id, user_id)
    );
    create or replace function private.ensure_workspace_owner_membership()
    returns trigger language plpgsql security definer set search_path = ''
    as $$
    begin
      insert into public.workspace_members(workspace_id, user_id, role)
      values (new.id, new.owner_id, 'workspace_owner')
      on conflict (workspace_id, user_id) do nothing;
      return new;
    end;
    $$;
    create trigger workspaces_create_owner_membership
      after insert on public.workspaces
      for each row execute function private.ensure_workspace_owner_membership();
  `);
  return db;
}

test('new Auth signup creates profile, Free workspace and Owner membership', async () => {
  const db = await createDatabase();
  await db.exec(migration);
  const userId = '11111111-1111-4111-8111-111111111111';
  await db.query(
    'insert into auth.users(id,email,raw_user_meta_data) values ($1,$2,$3::jsonb)',
    [userId, 'owner@example.com', JSON.stringify({
      full_name: 'Ayesha Rahman', workspace_name: 'Ayesha Studio',
      role: 'super_admin', plan: 'enterprise',
    })],
  );
  const profile = await db.query('select full_name,role from public.profiles where id=$1', [userId]);
  const workspace = await db.query('select id,name,plan from public.workspaces where owner_id=$1', [userId]);
  const membership = await db.query(
    'select role from public.workspace_members where user_id=$1 and workspace_id=$2',
    [userId, workspace.rows[0]?.id],
  );
  assert.equal(profile.rows.length, 1);
  assert.equal(profile.rows[0].full_name, 'Ayesha Rahman');
  assert.equal(profile.rows[0].role, 'user', 'client metadata cannot grant platform roles');
  assert.equal(workspace.rows.length, 1);
  assert.equal(workspace.rows[0].name, 'Ayesha Studio');
  assert.equal(workspace.rows[0].plan, 'free', 'client metadata cannot grant paid plans');
  assert.equal(membership.rows[0]?.role, 'workspace_owner');
  await db.close();
});

test('workspace label fallbacks use company, full name, then email prefix', async () => {
  const db = await createDatabase();
  await db.exec(migration);
  const cases = [
    ['22222222-2222-4222-8222-222222222222', 'company@example.com', { company_name: 'Company Space' }, 'Company Space'],
    ['33333333-3333-4333-8333-333333333333', 'name@example.com', { full_name: 'Name Space' }, 'Name Space'],
    ['44444444-4444-4444-8444-444444444444', 'email@example.com', {}, 'email Workspace'],
  ];
  for (const [id,email,metadata,expected] of cases) {
    await db.query('insert into auth.users(id,email,raw_user_meta_data) values ($1,$2,$3::jsonb)',
      [id,email,JSON.stringify(metadata)]);
    const result = await db.query('select name from public.workspaces where owner_id=$1', [id]);
    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].name, expected);
  }
  await db.close();
});

test('migration backfills existing users, preserves owned workspaces and is retry-safe', async () => {
  const db = await createDatabase();
  const existing = '55555555-5555-4555-8555-555555555555';
  const missing = '66666666-6666-4666-8666-666666666666';
  await db.query(
    'insert into auth.users(id,email,raw_user_meta_data) values ($1,$2,$3::jsonb),($4,$5,$6::jsonb)',
    [existing,'existing@example.com',JSON.stringify({full_name:'Existing User'}),
      missing,'missing@example.com',JSON.stringify({full_name:'Missing Workspace'})],
  );
  await db.query("insert into public.workspaces(name,owner_id,plan) values ('Keep My Workspace',$1,'free')", [existing]);
  await db.exec(migration);
  const preserved = await db.query('select name from public.workspaces where owner_id=$1', [existing]);
  const provisioned = await db.query('select id,name from public.workspaces where owner_id=$1', [missing]);
  const preservedMembership = await db.query('select role from public.workspace_members where user_id=$1', [existing]);
  const membership = await db.query(
    'select role from public.workspace_members where user_id=$1 and workspace_id=$2',
    [missing,provisioned.rows[0]?.id],
  );
  const profiles = await db.query('select count(*)::int as count from public.profiles');
  assert.equal(preserved.rows.length, 1);
  assert.equal(preserved.rows[0].name, 'Keep My Workspace');
  assert.equal(preservedMembership.rows[0]?.role, 'workspace_owner', 'existing workspace owner membership is repaired');
  assert.equal(provisioned.rows.length, 1);
  assert.equal(provisioned.rows[0].name, 'Missing Workspace');
  assert.equal(membership.rows[0]?.role, 'workspace_owner');
  assert.equal(profiles.rows[0].count, 2);
  await db.exec(migration);
  const retry = await db.query('select count(*)::int as count from public.workspaces where owner_id=$1', [missing]);
  assert.equal(retry.rows[0].count, 1);
  await db.close();
});
