const encoder = new TextEncoder();
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let value = n;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[n] = value >>> 0;
  }
  return table;
})();
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function write16(view: DataView, offset: number, value: number) { view.setUint16(offset, value, true); }
function write32(view: DataView, offset: number, value: number) { view.setUint32(offset, value >>> 0, true); }
function archiveName(name: string, index: number): string {
  const segments = name.replace(/\\/g, '/').split('/');
  if (segments.some(segment => segment === '..')) throw new Error('Unsafe ZIP archive path.');
  const safe = segments.filter(segment => segment && segment !== '.').map(segment => segment.replace(/[:*?\"<>|]/g, '_'));
  return safe.join('/') || `file-${index + 1}`;
}
function dosDate(date: Date) {
  const year = Math.max(1980, date.getFullYear());
  return { time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate() };
}
export interface ZipEntry { name: string; blob: Blob; }
export async function createZipArchive(entries: ZipEntry[]): Promise<Blob> {
  if (!entries.length) throw new Error('There are no files to export.');
  const declaredBytes = entries.reduce((sum, entry) => sum + entry.blob.size, 0);
  if (declaredBytes > 100 * 1024 * 1024) throw new Error('Bulk ZIP export is limited to 100 MB per batch.');
  const usedNames = new Set<string>();
  const files = await Promise.all(entries.map(async (entry, index) => {
    const safeName = archiveName(entry.name, index);
    if (usedNames.has(safeName.toLowerCase())) throw new Error('Duplicate ZIP filename: ' + safeName);
    usedNames.add(safeName.toLowerCase());
    const name = encoder.encode(safeName);
    const data = new Uint8Array(await entry.blob.arrayBuffer());
    if (data.byteLength > 0xffffffff || name.byteLength > 0xffff) throw new Error('A file is too large for this ZIP export.');
    return { name, data, crc: crc32(data), stamp: dosDate(new Date()) };
  }));
  const totalBytes = files.reduce((sum, file) => sum + file.data.byteLength, 0);
  if (totalBytes > 100 * 1024 * 1024) throw new Error('Bulk ZIP export is limited to 100 MB per batch.');
  let offset = 0;
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  for (const file of files) {
    const local = new Uint8Array(30 + file.name.length);
    const localView = new DataView(local.buffer);
    write32(localView, 0, 0x04034b50); write16(localView, 4, 20); write16(localView, 6, 0x0800);
    write16(localView, 8, 0); write16(localView, 10, file.stamp.time); write16(localView, 12, file.stamp.date);
    write32(localView, 14, file.crc); write32(localView, 18, file.data.length); write32(localView, 22, file.data.length);
    write16(localView, 26, file.name.length); write16(localView, 28, 0); local.set(file.name, 30);
    localParts.push(local, file.data);
    const central = new Uint8Array(46 + file.name.length);
    const centralView = new DataView(central.buffer);
    write32(centralView, 0, 0x02014b50); write16(centralView, 4, 20); write16(centralView, 6, 20);
    write16(centralView, 8, 0x0800); write16(centralView, 10, 0); write16(centralView, 12, file.stamp.time);
    write16(centralView, 14, file.stamp.date); write32(centralView, 16, file.crc);
    write32(centralView, 20, file.data.length); write32(centralView, 24, file.data.length);
    write16(centralView, 28, file.name.length); write16(centralView, 30, 0); write16(centralView, 32, 0);
    write16(centralView, 34, 0); write16(centralView, 36, 0); write32(centralView, 38, 0);
    write32(centralView, 42, offset); central.set(file.name, 46); centralParts.push(central);
    offset += local.length + file.data.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  if (files.length > 0xffff || offset + centralSize > 0xffffffff) throw new Error('This batch exceeds the supported ZIP archive size.');
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  write32(endView, 0, 0x06054b50); write16(endView, 4, 0); write16(endView, 6, 0);
  write16(endView, 8, files.length); write16(endView, 10, files.length);
  write32(endView, 12, centralSize); write32(endView, 16, offset); write16(endView, 20, 0);
  const parts = [...localParts, ...centralParts, end];
  const buffers = parts.map(part => {
    const buffer = new ArrayBuffer(part.byteLength);
    new Uint8Array(buffer).set(part);
    return buffer;
  });
  return new Blob(buffers, { type: 'application/zip' });
}
