import { supabase } from './supabase';

export interface WorkspaceImageUpload {
  mediaId: string;
  storageKey: string;
}

export async function uploadWorkspaceImage(file: File, workspaceId: string): Promise<WorkspaceImageUpload> {
  if (!supabase) throw new Error('SUPABASE_NOT_CONFIGURED');
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size < 128 || file.size > 6_000_000) {
    throw new Error('Only PNG, JPEG or WebP source images up to 6 MB are supported.');
  }
  const { data: created, error: createError } = await supabase.functions.invoke('media-storage', {
    body: {
      workspace_id: workspaceId,
      action: 'create_upload',
      kind: 'image',
      content_type: file.type,
      size_bytes: file.size,
    },
  });
  if (createError || typeof created?.media_id !== 'string' || typeof created?.storage_key !== 'string' || typeof created?.token !== 'string') {
    throw new Error(typeof created?.error === 'string' ? created.error : createError?.message || 'MEDIA_UPLOAD_URL_UNAVAILABLE');
  }

  const { error: uploadError } = await supabase.storage.from('workspace-media').uploadToSignedUrl(
    created.storage_key,
    created.token,
    file,
    { contentType: file.type, upsert: false },
  );
  if (uploadError) throw new Error(uploadError.message || 'MEDIA_UPLOAD_FAILED');

  const { data: completed, error: completeError } = await supabase.functions.invoke('media-storage', {
    body: { workspace_id: workspaceId, action: 'complete_upload', media_id: created.media_id },
  });
  if (completeError || completed?.validation_status !== 'validated') {
    throw new Error(typeof completed?.error === 'string' ? completed.error : completeError?.message || 'MEDIA_VALIDATION_FAILED');
  }

  return { mediaId: created.media_id, storageKey: created.storage_key };
}

export interface WorkspaceImageGeneration {
  mediaId: string;
  storageKey: string;
  signedUrl: string;
  mimeType: string;
  creditsBalance: number | null;
}

export async function generateWorkspaceImage(
  workspaceId: string,
  prompt: string,
  aspectRatio: string,
  sourceMediaId?: string,
): Promise<WorkspaceImageGeneration> {
  if (!supabase) throw new Error('SUPABASE_NOT_CONFIGURED');
  const { data, error } = await supabase.functions.invoke('ai-image-generate', {
    body: {
      workspace_id: workspaceId,
      request_id: crypto.randomUUID(),
      prompt,
      aspect_ratio: aspectRatio,
      ...(sourceMediaId ? { source_media_id: sourceMediaId } : {}),
    },
  });
  if (error || typeof data?.media_id !== 'string' || typeof data?.storage_key !== 'string' || typeof data?.signed_url !== 'string') {
    throw new Error(typeof data?.error === 'string' ? data.error : error?.message || 'AI_IMAGE_GENERATION_FAILED');
  }
  return {
    mediaId: data.media_id,
    storageKey: data.storage_key,
    signedUrl: data.signed_url,
    mimeType: typeof data.mime_type === 'string' ? data.mime_type : 'image/png',
    creditsBalance: typeof data.credits_balance === 'number' ? data.credits_balance : null,
  };
}

export async function signedWorkspaceMediaUrl(mediaId: string, workspaceId: string): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.functions.invoke('media-storage', {
    body: { workspace_id: workspaceId, action: 'create_download', media_id: mediaId },
  });
  if (error || typeof data?.signed_url !== 'string') return null;
  return data.signed_url;
}
