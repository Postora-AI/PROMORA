import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
}

const bucketName = 'workspace-media';
const bucketOptions = {
  public: false,
  fileSizeLimit: 52_428_800,
  allowedMimeTypes: [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/quicktime',
    'application/pdf',
  ],
};

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: existing, error: lookupError } = await admin.storage.getBucket(bucketName);

if (existing) {
  const sameMimeTypes =
    Array.isArray(existing.allowed_mime_types) &&
    [...existing.allowed_mime_types].sort().join(',') ===
      [...bucketOptions.allowedMimeTypes].sort().join(',');
  if (
    existing.public !== false ||
    existing.file_size_limit !== bucketOptions.fileSizeLimit ||
    !sameMimeTypes
  ) {
    throw new Error(
      'workspace-media already exists with unexpected settings; refusing to change it automatically',
    );
  }
  process.stdout.write('workspace-media exists and matches the required private configuration\n');
} else {
  const isNotFound = lookupError?.status === 404 || lookupError?.statusCode === '404';
  if (!isNotFound) {
    throw new Error('Could not safely verify whether workspace-media exists');
  }
  const { error: createError } = await admin.storage.createBucket(bucketName, bucketOptions);
  if (createError) throw createError;
  process.stdout.write('Created private workspace-media bucket with bounded MIME/size settings\n');
}
