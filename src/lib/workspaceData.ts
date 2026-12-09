import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Tables } from './database.types.ts';
import type { WorkspaceRole } from './workspaceContext.ts';
import type { BrandProfileValues } from './brandProfileMapping.ts';
import { toBrandProfilePayload } from './brandProfileMapping.ts';
import { supabase } from './supabase.ts';
import { canDeleteWorkspaceContent, canEditScheduledWorkspaceContent, canManageBrandProfile, canManageClientAssignments, canManageSocialAccounts, canManageWorkspaceSettings, canManageWorkspaceContent, canReadBrandProfile, canReadOperationalWorkspaceData, canSubmitContentReview, requireWorkspaceScope } from './workspaceDataPolicy.ts';

type Client = SupabaseClient<Database>;
type BrandProfileRow = Tables<'brand_profiles'>;
export type ContentItemRow = Tables<'content_items'>;
type AiTaskRow = Tables<'ai_tasks'>;
type MediaAssetRow = Tables<'media_assets'>;
type SocialAccountRow = Tables<'social_accounts'>;
export type SocialAccountSummary = Pick<SocialAccountRow, 'id' | 'workspace_id' | 'platform' | 'external_account_id' | 'display_name' | 'token_expires_at' | 'publishing_mode' | 'status' | 'created_at'>;
export type NotificationRow = Tables<'notifications'>;

export interface SocialMetricSnapshot {
  id: string;
  workspace_id: string;
  social_account_id: string;
  content_item_id: string | null;
  provider: 'facebook' | 'instagram';
  provider_object_type: 'account' | 'post';
  provider_object_id: string;
  metric_key: string;
  metric_value: number;
  observed_at: string;
  period_start: string | null;
  period_end: string | null;
  fetched_at: string;
  source_api: string;
}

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
): Promise<SocialAccountSummary[]> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canReadOperationalWorkspaceData(role)) return [];
  const { data, error } = await getClient(client).from('social_accounts')
    .select('id, workspace_id, platform, external_account_id, display_name, token_expires_at, publishing_mode, status, created_at')
    .eq('workspace_id', scope).order('created_at', { ascending: false });
  return assertRows(data, error);
}


/** Provider-backed analytics observations; browser access is read-only and RLS-scoped. */
export async function listSocialMetricSnapshots(
  workspaceId: string,
  role: WorkspaceRole,
  sinceIso: string,
  client?: SupabaseClient | null,
): Promise<SocialMetricSnapshot[]> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canReadOperationalWorkspaceData(role)) return [];
  if (!Number.isFinite(Date.parse(sinceIso))) throw new Error('INVALID_ANALYTICS_RANGE');

  // The generated database.types.ts intentionally remains a snapshot of the
  // currently inspected Staging schema; this new table is introduced by a
  // pending migration and is typed locally until Staging is reconciled.
  const analyticsClient = getClient(client) as unknown as SupabaseClient;
  const { data, error } = await analyticsClient.from('social_metric_snapshots')
    .select('id, workspace_id, social_account_id, content_item_id, provider, provider_object_type, provider_object_id, metric_key, metric_value, observed_at, period_start, period_end, fetched_at, source_api')
    .eq('workspace_id', scope)
    .gte('observed_at', sinceIso)
    .order('observed_at', { ascending: true });
  if (error) throw new Error('SOCIAL_ANALYTICS_READ_FAILED');
  return (data ?? []) as unknown as SocialMetricSnapshot[];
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

/** Rename only the explicitly selected workspace; database RLS is authoritative. */
export async function updateWorkspaceName(
  workspaceId: string,
  role: WorkspaceRole,
  name: string,
  client?: SupabaseClient | null,
): Promise<{ id: string; name: string }> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canManageWorkspaceSettings(role)) throw new Error('WORKSPACE_SETTINGS_FORBIDDEN');
  const normalizedName = name.trim();
  if (!normalizedName || normalizedName.length > 120) throw new Error('WORKSPACE_NAME_INVALID');
  const { data, error } = await getClient(client).from('workspaces')
    .update({ name: normalizedName }).eq('id', scope).select('id, name').single();
  if (error || !data) throw new Error('WORKSPACE_NAME_UPDATE_FAILED');
  return data;
}

/** Change a connected account's publishing mode within the selected workspace. */
export async function updateSocialAccountPublishingMode(
  workspaceId: string,
  role: WorkspaceRole,
  socialAccountId: string,
  mode: 'automatic' | 'approval_required',
  client?: SupabaseClient | null,
): Promise<SocialAccountSummary> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canManageSocialAccounts(role)) throw new Error('SOCIAL_ACCOUNT_WRITE_FORBIDDEN');
  if (!socialAccountId || !['automatic', 'approval_required'].includes(mode)) throw new Error('SOCIAL_ACCOUNT_SETTINGS_INVALID');
  const { data, error } = await getClient(client).from('social_accounts')
    .update({ publishing_mode: mode }).eq('workspace_id', scope).eq('id', socialAccountId)
    .select('id, workspace_id, platform, external_account_id, display_name, token_expires_at, publishing_mode, status, created_at').single();
  if (error || !data) throw new Error('SOCIAL_ACCOUNT_UPDATE_FAILED');
  return data;
}

/** Mark one notification read, scoped by workspace, authenticated user, and row ID. */
export async function markWorkspaceNotificationRead(
  workspaceId: string,
  userId: string,
  notificationId: string,
  client?: SupabaseClient | null,
): Promise<void> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!userId) throw new Error('AUTHENTICATED_USER_REQUIRED');
  if (!notificationId) throw new Error('NOTIFICATION_TARGET_REQUIRED');
  const { data, error } = await getClient(client).from('notifications')
    .update({ is_read: true }).eq('workspace_id', scope).eq('user_id', userId)
    .eq('id', notificationId).select('id').single();
  if (error || !data) throw new Error('NOTIFICATION_UPDATE_FAILED');
}

/** Mark all of the current user's notifications in this workspace as read. */
export async function markAllWorkspaceNotificationsRead(
  workspaceId: string,
  userId: string,
  client?: SupabaseClient | null,
): Promise<number> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!userId) throw new Error('AUTHENTICATED_USER_REQUIRED');
  const { data, error } = await getClient(client).from('notifications')
    .update({ is_read: true }).eq('workspace_id', scope).eq('user_id', userId)
    .eq('is_read', false).select('id');
  if (error) throw new Error('NOTIFICATION_UPDATE_FAILED');
  return data?.length ?? 0;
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


export type ClientContentAssignmentRow = Tables<'client_content_assignments'>;
export type ContentReviewRow = Tables<'content_reviews'>;

/**
 * List explicit assignments. Client-role callers are restricted to their own
 * assignment rows before RLS is applied; workspace admins can inspect all rows.
 */
export async function listClientContentAssignments(
  workspaceId: string,
  role: WorkspaceRole,
  userId: string,
  client?: SupabaseClient | null,
): Promise<ClientContentAssignmentRow[]> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!userId) throw new Error('AUTHENTICATED_USER_REQUIRED');
  if (role === 'workspace_member') return [];
  let query = getClient(client).from('client_content_assignments')
    .select('*').eq('workspace_id', scope);
  if (role === 'workspace_client') query = query.eq('client_user_id', userId);
  const { data, error } = await query.order('created_at', { ascending: false });
  return assertRows(data, error);
}

/** Client users see only their own review history; RLS is still authoritative. */
export async function listContentReviews(
  workspaceId: string,
  role: WorkspaceRole,
  userId: string,
  client?: SupabaseClient | null,
): Promise<ContentReviewRow[]> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!userId) throw new Error('AUTHENTICATED_USER_REQUIRED');
  let query = getClient(client).from('content_reviews')
    .select('*').eq('workspace_id', scope);
  if (role === 'workspace_client') query = query.eq('client_user_id', userId);
  const { data, error } = await query.order('created_at', { ascending: false });
  return assertRows(data, error);
}

export interface CreateWorkspaceContentInput {
  title: string;
  caption: string;
  hashtags: string;
  platform: string;
  publishingMode: string;
  contentType?: 'post' | 'video' | 'reel';
}

/** Persist a draft in the selected workspace; Clients cannot create content. */
export async function createWorkspaceContent(
  workspaceId: string,
  role: WorkspaceRole,
  input: CreateWorkspaceContentInput,
  client?: SupabaseClient | null,
): Promise<ContentItemRow> {
  const scope = requireWorkspaceScope(workspaceId);
  if (role === 'workspace_client') throw new Error('CONTENT_CREATE_FORBIDDEN');
  if (!input.title.trim() || !input.caption.trim()) throw new Error('CONTENT_FIELDS_REQUIRED');
  const { data, error } = await getClient(client).from('content_items')
    .insert({
      workspace_id: scope,
      title: input.title.trim().slice(0, 180),
      caption: input.caption.trim(),
      hashtags: input.hashtags.trim() || null,
      platform: input.platform,
      content_type: input.contentType ?? 'post',
      publishing_mode: input.publishingMode,
      status: 'draft',
    })
    .select('*').single();
  if (error || !data) throw new Error('CONTENT_CREATE_FAILED');
  return data;
}


export interface ScheduleWorkspaceContentInput {
  title: string;
  caption: string;
  hashtags: string;
  platform: string;
  contentType: 'post' | 'video' | 'reel';
  publishingMode: 'automatic' | 'approval_required';
  scheduledAt: string;
}

/** Update an existing unscheduled draft without changing its row identity or status. */
export async function updateWorkspaceDraft(
  workspaceId: string,
  role: WorkspaceRole,
  contentItemId: string,
  input: CreateWorkspaceContentInput,
  client?: SupabaseClient | null,
): Promise<ContentItemRow> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canManageWorkspaceContent(role)) throw new Error('CONTENT_WRITE_FORBIDDEN');
  if (!contentItemId) throw new Error('CONTENT_DRAFT_TARGET_REQUIRED');
  if (!input.title.trim() || !input.caption.trim()) throw new Error('CONTENT_FIELDS_REQUIRED');
  const { data, error } = await getClient(client).from('content_items').update({
    title: input.title.trim().slice(0, 180),
    caption: input.caption.trim(),
    hashtags: input.hashtags.trim() || null,
    platform: input.platform,
    publishing_mode: input.publishingMode,
  }).eq('workspace_id', scope).eq('id', contentItemId)
    .eq('status', 'draft').is('scheduled_at', null).select('*').single();
  if (error || !data) throw new Error('CONTENT_DRAFT_UPDATE_FAILED');
  return data;
}

/** Create a scheduled workspace item. This records a schedule only; it never publishes. */
export async function createScheduledWorkspaceContent(
  workspaceId: string,
  role: WorkspaceRole,
  input: ScheduleWorkspaceContentInput,
  client?: SupabaseClient | null,
): Promise<ContentItemRow> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canManageWorkspaceContent(role)) throw new Error('CONTENT_WRITE_FORBIDDEN');
  if (!input.title.trim() || !input.scheduledAt || Number.isNaN(Date.parse(input.scheduledAt))) throw new Error('CONTENT_SCHEDULE_FIELDS_REQUIRED');
  const status = input.publishingMode === 'approval_required' ? 'pending_approval' : 'scheduled';
  const { data, error } = await getClient(client).from('content_items').insert({
    workspace_id: scope, title: input.title.trim().slice(0, 180),
    caption: input.caption.trim() || null, hashtags: input.hashtags.trim() || null,
    platform: input.platform, content_type: input.contentType,
    publishing_mode: input.publishingMode, scheduled_at: input.scheduledAt, status,
  }).select('*').single();
  if (error || !data) throw new Error('CONTENT_SCHEDULE_CREATE_FAILED');
  return data;
}

/** Update content metadata and its scheduled time within the active workspace. */
export async function updateWorkspaceContentSchedule(
  workspaceId: string,
  role: WorkspaceRole,
  contentItemId: string,
  input: ScheduleWorkspaceContentInput,
  client?: SupabaseClient | null,
): Promise<ContentItemRow> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canManageWorkspaceContent(role)) throw new Error('CONTENT_WRITE_FORBIDDEN');
  if (!contentItemId || !input.title.trim() || !input.scheduledAt || Number.isNaN(Date.parse(input.scheduledAt))) throw new Error('CONTENT_SCHEDULE_FIELDS_REQUIRED');
  const status = input.publishingMode === 'approval_required' ? 'pending_approval' : 'scheduled';
  const { data, error } = await getClient(client).from('content_items').update({
    title: input.title.trim().slice(0, 180), caption: input.caption.trim() || null,
    hashtags: input.hashtags.trim() || null, platform: input.platform,
    content_type: input.contentType, publishing_mode: input.publishingMode,
    scheduled_at: input.scheduledAt, status,
  }).eq('workspace_id', scope).eq('id', contentItemId)
    .in('status', ['scheduled', 'pending_approval', 'failed']).select('*').single();
  if (error || !data) throw new Error('CONTENT_SCHEDULE_UPDATE_FAILED');
  return data;
}

/** Only Owner/Admin may delete; the database RLS policy remains authoritative. */
export async function deleteWorkspaceContent(
  workspaceId: string,
  role: WorkspaceRole,
  contentItemId: string,
  client?: SupabaseClient | null,
): Promise<void> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canDeleteWorkspaceContent(role)) throw new Error('CONTENT_DELETE_FORBIDDEN');
  if (!contentItemId) throw new Error('CONTENT_DELETE_TARGET_REQUIRED');
  const { error } = await getClient(client).from('content_items').delete()
    .eq('workspace_id', scope).eq('id', contentItemId);
  if (error) throw new Error('CONTENT_DELETE_FAILED');
}

/** Only Owner/Admin can assign a content item to a Client member. */
export async function assignContentToClient(
  workspaceId: string,
  role: WorkspaceRole,
  contentItemId: string,
  clientUserId: string,
  assignedByUserId: string,
  client?: SupabaseClient | null,
): Promise<ClientContentAssignmentRow> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canManageClientAssignments(role)) throw new Error('CONTENT_ASSIGNMENT_FORBIDDEN');
  if (!contentItemId || !clientUserId || !assignedByUserId) throw new Error('CONTENT_ASSIGNMENT_TARGET_REQUIRED');
  const { data, error } = await getClient(client).from('client_content_assignments')
    .insert({ workspace_id: scope, content_item_id: contentItemId, client_user_id: clientUserId, assigned_by: assignedByUserId })
    .select('*').single();
  if (error || !data) throw new Error('CONTENT_ASSIGNMENT_WRITE_FAILED');
  return data;
}

/** Assignment removal is limited to Owner/Admin and scoped by all identifiers. */
export async function unassignContentFromClient(
  workspaceId: string,
  role: WorkspaceRole,
  contentItemId: string,
  clientUserId: string,
  client?: SupabaseClient | null,
): Promise<void> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canManageClientAssignments(role)) throw new Error('CONTENT_ASSIGNMENT_FORBIDDEN');
  if (!contentItemId || !clientUserId) throw new Error('CONTENT_ASSIGNMENT_TARGET_REQUIRED');
  const { error } = await getClient(client).from('client_content_assignments')
    .delete().eq('workspace_id', scope).eq('content_item_id', contentItemId)
    .eq('client_user_id', clientUserId);
  if (error) throw new Error('CONTENT_ASSIGNMENT_DELETE_FAILED');
}

/**
 * Clients can submit append-only review decisions for content assigned to them.
 * A review does not change content_items.status and never triggers publishing.
 */
export async function submitContentReview(
  workspaceId: string,
  role: WorkspaceRole,
  userId: string,
  contentItemId: string,
  decision: 'approved' | 'changes_requested',
  feedback: string | null,
  client?: SupabaseClient | null,
): Promise<ContentReviewRow> {
  const scope = requireWorkspaceScope(workspaceId);
  if (!canSubmitContentReview(role)) throw new Error('CONTENT_REVIEW_FORBIDDEN');
  if (!userId) throw new Error('AUTHENTICATED_USER_REQUIRED');
  if (!contentItemId) throw new Error('CONTENT_REVIEW_TARGET_REQUIRED');
  const normalizedFeedback = feedback?.trim() || null;
  if (normalizedFeedback && normalizedFeedback.length > 5000) throw new Error('CONTENT_REVIEW_FEEDBACK_TOO_LONG');
  const { data, error } = await getClient(client).from('content_reviews')
    .insert({ workspace_id: scope, content_item_id: contentItemId, client_user_id: userId, decision, feedback: normalizedFeedback })
    .select('*').single();
  if (error || !data) throw new Error('CONTENT_REVIEW_WRITE_FAILED');
  return data;
}
