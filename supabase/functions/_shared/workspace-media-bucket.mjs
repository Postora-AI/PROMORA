const BUCKET = "workspace-media";
const MAX_FILE_BYTES = 52_428_800;
const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/quicktime",
  "application/pdf",
];

function isNotFound(error) {
  return error?.status === 404 || error?.statusCode === "404";
}

export async function ensurePrivateWorkspaceMediaBucket(storage) {
  const options = {
    public: false,
    fileSizeLimit: MAX_FILE_BYTES,
    allowedMimeTypes: ALLOWED_MIME_TYPES,
  };

  const { data: existing, error: lookupError } = await storage.getBucket(BUCKET);
  if (!existing) {
    if (!isNotFound(lookupError)) return false;
    const { error: createError } = await storage.createBucket(BUCKET, options);
    if (createError) {
      // A concurrent request may have created the bucket. Verify its final
      // configuration rather than treating every create conflict as success.
      const { data: afterCreate } = await storage.getBucket(BUCKET);
      if (!afterCreate) return false;
    }
  }

  const { data: verified, error: verifyError } = await storage.getBucket(BUCKET);
  if (verifyError || !verified || verified.public !== false
    || verified.file_size_limit !== MAX_FILE_BYTES
    || !Array.isArray(verified.allowed_mime_types)
    || [...verified.allowed_mime_types].sort().join(",") !== [...ALLOWED_MIME_TYPES].sort().join(",")) {
    return false;
  }
  return true;
}
