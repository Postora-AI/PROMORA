// Never derive filesystem paths or extensions from multipart filenames.
export function safeUploadFilename(fieldName) {
  if (fieldName === 'music') return 'music.bin';
  if (typeof fieldName === 'string' && /^clip(?:[0-9]|1[01])$/.test(fieldName)) return `${fieldName}.bin`;
  return null;
}
