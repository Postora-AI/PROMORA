import type { Post, Platform } from './store';
import type { Tables } from './database.types';

export type WorkspaceContentItem = Tables<'content_items'>;

function localDateTime(value: string): { date: string; time: string } {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { date: '', time: '18:00' };
  const pad = (part: number) => String(part).padStart(2, '0');
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

export function workspaceContentToPost(item: WorkspaceContentItem): Post {
  const stamp = localDateTime(item.scheduled_at ?? item.created_at);
  const platform: Platform = item.platform === 'facebook'
    ? 'Facebook'
    : item.platform === 'instagram' ? 'Instagram' : 'Both';
  const status: Post['status'] = item.status === 'pending_approval'
    ? 'pending-approval'
    : item.status === 'publishing' ? 'scheduled'
      : item.status as Post['status'];
  return {
    id: item.id,
    title: item.title ?? 'Untitled content',
    caption: item.caption ?? '',
    hashtags: item.hashtags ?? '',
    platform,
    date: stamp.date,
    time: stamp.time,
    status,
    type: item.content_type === 'video' ? 'Video' : item.content_type === 'reel' ? 'Reel' : 'Post',
    mode: item.publishing_mode === 'approval_required' ? 'Approval required' : 'Automatic',
    media: item.media_asset_id ? 'Workspace media asset' : undefined,
  };
}

export function localScheduleToIso(date: string, time: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    throw new Error('INVALID_SCHEDULE_DATE_TIME');
  }
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hours > 23 || minutes > 59) throw new Error('INVALID_SCHEDULE_DATE_TIME');
  const parsed = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (Number.isNaN(parsed.getTime()) || parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day || parsed.getHours() !== hours || parsed.getMinutes() !== minutes) throw new Error('INVALID_SCHEDULE_DATE_TIME');
  return parsed.toISOString();
}

export function toDatabasePlatform(platform: Platform): string {
  return platform === 'Facebook' ? 'facebook' : platform === 'Instagram' ? 'instagram' : 'both';
}

export function toDatabaseContentType(type: Post['type']): string {
  return type.toLowerCase();
}

export function toDatabaseStatus(status: Post['status']): string {
  return status === 'pending-approval' ? 'pending_approval' : status;
}
