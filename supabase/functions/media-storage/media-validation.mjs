const KIND_MIME = {
  image: new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]),
  video: new Set(["video/mp4", "video/quicktime"]),
  brief: new Set(["application/pdf"]),
};

export function detectMediaContentType(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const ascii = (start, end) => String.fromCharCode(...bytes.subarray(start, end));
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(1, 4) === "PNG"
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 6 && ["GIF87a", "GIF89a"].includes(ascii(0, 6))) return "image/gif";
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (bytes.length >= 12 && ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (["qt  ", "isom", "iso2", "mp41", "mp42", "avc1", "M4V "].includes(brand)) {
      return brand === "qt  " ? "video/quicktime" : "video/mp4";
    }
  }
  if (bytes.length >= 5 && ascii(0, 5) === "%PDF-") return "application/pdf";
  return null;
}

export function isMediaContentTypeAllowed(kind, detected, expected) {
  return typeof detected === "string" && detected === expected && Boolean(KIND_MIME[kind]?.has(detected));
}

/** Ensure a media record can only address its own workspace-scoped object key. */
export function isWorkspaceMediaKey(storageKey, workspaceId, mediaId) {
  if (typeof storageKey !== "string" || typeof workspaceId !== "string" || typeof mediaId !== "string") return false;
  if (storageKey.length > 512) return false;
  return storageKey.startsWith(`${workspaceId}/${mediaId}/`)
    && storageKey.length > workspaceId.length + mediaId.length + 2;
}
