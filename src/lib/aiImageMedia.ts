import { supabase } from './supabase';

export interface WorkspaceImageUpload {
  mediaId: string;
  storageKey: string;
}

export async function uploadWorkspaceImage(file: File, workspaceId: string): Promise<WorkspaceImageUpload> {
  if (!supabase) throw new Error('SUPABASE_NOT_CONFIGURED');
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

export async function signedWorkspaceMediaUrl(storageKey: string, expiresInSeconds = 3600): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.storage.from('workspace-media').createSignedUrl(storageKey, expiresInSeconds);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}
