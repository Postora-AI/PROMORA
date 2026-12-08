import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Tables } from './database.types';
import type { WorkspaceRole } from './workspaceContext';
import type { BrandProfileValues } from './brandProfileMapping';
import { toBrandProfilePayload } from './brandProfileMapping';
import { supabase } from './supabase';
import { canManageBrandProfile, canReadBrandProfile, canReadOperationalWorkspaceData, requireWorkspaceScope } from './workspaceDataPolicy';

type Client = SupabaseClient<Database>;
type BrandProfileRow = Tables<'brand_profiles'>;
type ContentItemRow = Tables<'content_items'>;
type AiTaskRow = Tables<'ai_tasks'>;
type MediaAssetRow = Tables<'media_assets'>;
type SocialAccountRow = Tables<'social_accounts'>;
type NotificationRow = Tables<'notifications'>;

function getClient(client: SupabaseClient | null = supabase): Client {
  if (!client) throw new Error('SUPABASE_NOT_CONFIGURED');
  // Keep the generated Staging schema scoped to this adapter until legacy
  // platform-admin UI tables/RPCs are reconciled against the live schema.
  return client as unknown as Client;
}

function assertRows<T>(data: T[] | null, error: { message: string } | null): T[] {
  if (error) throw new Error('WORKSPACE_DATA_READ_FAILED');
  return data ?? [];
}

/** Every query includes an explicit workspace_id filter; RLS remains authoritative. */
export async function loadBrandProfile(
  workspaceId: string,
  role: WorkspaceRole,
  client?: SupabaseClient | null,
): Promise<BrandProfileRow | null> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canReadBrandProfile(role)) return null;
  const { data, error } = await getClient(client).from('brand_profiles')
    .select('*').eq('workspace_id', scope).maybeSingle();
  if (error) throw new Error('BRAND_PROFILE_READ_FAILED');
  return data;
}

export async function listContentItems(
  workspaceId: string,
  _role: WorkspaceRole,
  client?: Client | null,
): Promise<ContentItemRow[]> {
  const scope = requireWorkspaceScope(workspaceId);
  const { data, error } = await getClient(client).from('content_items')
    .select('*').eq('workspace_id', scope).order('created_at', { ascending: false });
  return assertRows(data, error);
}

export async function listAiTasks(
  workspaceId: string,
  role: WorkspaceRole,
  client?: Client | null,
): Promise<AiTaskRow[]> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canReadOperationalWorkspaceData(role)) return [];
  const { data, error } = await getClient(client).from('ai_tasks')
    .select('*').eq('workspace_id', scope).order('created_at', { ascending: false });
  return assertRows(data, error);
}

export async function listMediaAssets(
  workspaceId: string,
  role: WorkspaceRole,
  client?: Client | null,
): Promise<MediaAssetRow[]> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canReadOperationalWorkspaceData(role)) return [];
  const { data, error } = await getClient(client).from('media_assets')
    .select('*').eq('workspace_id', scope).order('created_at', { ascending: false });
  return assertRows(data, error);
}

export async function listSocialAccounts(
  workspaceId: string,
  role: WorkspaceRole,
  client?: Client | null,
): Promise<SocialAccountRow[]> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canReadOperationalWorkspaceData(role)) return [];
  const { data, error } = await getClient(client).from('social_accounts')
    .select('*').eq('workspace_id', scope).order('created_at', { ascending: false });
  return assertRows(data, error);
}

export async function listNotifications(
  workspaceId: string,
  userId: string,
  _role: WorkspaceRole,
  client?: Client | null,
): Promise<NotificationRow[]> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!userId) throw new Error('AUTHENTICATED_USER_REQUIRED');
  const { data, error } = await getClient(client).from('notifications')
    .select('*').eq('workspace_id', scope).eq('user_id', userId)
    .order('created_at', { ascending: false });
  return assertRows(data, error);
}

/** Persist the selected workspace's brand profile; RLS remains authoritative. */
export async function saveBrandProfile(
  workspaceId: string,
  role: WorkspaceRole,
  brand: BrandProfileValues,
  client?: SupabaseClient | null,
): Promise<BrandProfileRow> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canManageBrandProfile(role)) throw new Error('BRAND_PROFILE_WRITE_FORBIDDEN');
  const { data, error } = await getClient(client).from('brand_profiles')
    .upsert(toBrandProfilePayload(scope, brand), { onConflict: 'workspace_id' })
    .select('*')
    .single();
  if (error || !data) throw new Error('BRAND_PROFILE_WRITE_FAILED');
  return data;
}
