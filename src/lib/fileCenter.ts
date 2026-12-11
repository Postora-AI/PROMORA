export type ImportKind = 'spreadsheet' | 'document' | 'image' | 'video' | 'other';
export interface CenterFile {
  id: string;
  ownerKey: string;
  name: string;
  mimeType: string;
  size: number;
  kind: ImportKind;
  createdAt: string;
  textContent: string | null;
  notes: string;
}
const DB_NAME = 'promora-file-center';
const STORE = 'files';
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('Browser file storage is unavailable.'));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('ownerKey', 'ownerKey', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open local file storage.'));
  });
}
function classify(file: File): ImportKind {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (['csv', 'tsv', 'xls', 'xlsx'].includes(ext)) return 'spreadsheet';
  if (['pdf', 'doc', 'docx', 'txt', 'md', 'rtf', 'json'].includes(ext)) return 'document';
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  return 'other';
}
export function classifyImport(file: File) { return classify(file); }
export async function listCenterFiles(ownerKey: string): Promise<CenterFile[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).index('ownerKey').getAll(ownerKey);
    request.onsuccess = () => resolve((request.result as Array<CenterFile & { blob: Blob }>).map(({ blob: _blob, ...meta }) => meta).sort((a,b) => b.createdAt.localeCompare(a.createdAt)));
    request.onerror = () => reject(request.error);
  });
}
export async function saveCenterFile(ownerKey: string, file: File, textContent: string | null): Promise<CenterFile> {
  const db = await openDb();
  const record: CenterFile & { blob: Blob } = {
    id: crypto.randomUUID(), ownerKey, name: file.name, mimeType: file.type || 'application/octet-stream',
    size: file.size, kind: classify(file), createdAt: new Date().toISOString(), textContent, notes: '', blob: file,
  };
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(STORE, 'readwrite').objectStore(STORE).put(record);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  return record;
}
export async function getCenterBlob(ownerKey: string, id: string): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(id);
    request.onsuccess = () => resolve(request.result?.ownerKey === ownerKey ? request.result.blob ?? null : null);
    request.onerror = () => reject(request.error);
  });
}
export async function updateCenterFile(ownerKey: string, id: string, patch: Partial<Pick<CenterFile, 'name' | 'textContent' | 'notes'>>): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const get = store.get(id);
    get.onsuccess = () => { if (get.result?.ownerKey === ownerKey) store.put({ ...get.result, ...patch }); };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
export async function deleteCenterFile(ownerKey: string, id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const get = store.get(id);
    get.onsuccess = () => { if (get.result?.ownerKey === ownerKey) store.delete(id); };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
