export const BACKUP_VERSION = 1;
export const BACKUP_KEYS = ['posts', 'tasks', 'notifs', 'brand', 'media', 'activity', 'theme'] as const;
export type BackupKey = typeof BACKUP_KEYS[number];
export type BackupData = Partial<Record<BackupKey, unknown>>;
export interface BackupBundle { app: 'PROMORA'; version: 1; exportedAt: string; data: BackupData }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export function createBackup(read: (key: string) => string | null, now = new Date()): BackupBundle {
  const data: BackupData = {};
  for (const key of BACKUP_KEYS) {
    const raw = read(`promora:${key}`);
    if (raw === null) continue;
    try { data[key] = JSON.parse(raw); } catch { /* ignore corrupt local entry, preserve remaining backup */ }
  }
  return { app: 'PROMORA', version: BACKUP_VERSION, exportedAt: now.toISOString(), data };
}

export function parseBackup(input: unknown): BackupData {
  if (!isRecord(input) || input.app !== 'PROMORA' || input.version !== BACKUP_VERSION || !isRecord(input.data)) {
    throw new Error('This is not a supported PROMORA backup file.');
  }
  const data: BackupData = {};
  for (const [key, value] of Object.entries(input.data)) {
    if (!(BACKUP_KEYS as readonly string[]).includes(key)) continue;
    if (key === 'posts' || key === 'tasks' || key === 'notifs' || key === 'media' || key === 'activity') {
      if (!Array.isArray(value)) throw new Error(`Invalid ${key} data in backup.`);
    } else if (key === 'brand' && !isRecord(value)) {
      throw new Error('Invalid brand data in backup.');
    } else if (key === 'theme' && value !== 'dark' && value !== 'light') {
      throw new Error('Invalid theme data in backup.');
    }
    data[key as BackupKey] = value;
  }
  if (!Object.keys(data).length) throw new Error('The backup contains no PROMORA workspace data.');
  return data;
}

export function postsToCsv(posts: unknown): string {
  if (!Array.isArray(posts)) throw new Error('Post data is not available.');
  const columns = ['id', 'title', 'caption', 'hashtags', 'platform', 'date', 'time', 'status', 'type', 'mode'];
  const cell = (value: unknown) => { const raw = String(value ?? ''); const safe = /^[\s\u0000-\u001f]*[=+@-]/.test(raw) ? "'" + raw : raw; return `"${safe.replace(/"/g, '""')}"`; };
  return [columns.map(cell).join(','), ...posts.map(post => {
    const row = isRecord(post) ? post : {};
    return columns.map(column => cell(row[column])).join(',');
  })].join('\r\n');
}
