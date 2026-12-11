type RecordValue = Record<string, unknown>;

const isRecord = (value: unknown): value is RecordValue =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const stringOr = (value: unknown, fallback: string) =>
  typeof value === 'string' ? value : fallback;
const finiteOr = (value: unknown, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export function normalizeBrand<T extends object>(value: unknown, fallback: T): T {
  const source = isRecord(value) ? value : {};
  const defaults = fallback as Record<string, string>;
  return Object.fromEntries(
    Object.entries(defaults).map(([key, defaultValue]) => [key, stringOr(source[key], defaultValue)]),
  ) as T;
}

export function normalizeAgentTasks<T extends object>(value: unknown, fallback: T[]): T[] {
  if (!Array.isArray(value)) return fallback;
  const template = (fallback[0] ?? {}) as T & RecordValue;
  const statuses = new Set(['Planning', 'Running', 'Paused', 'Completed', 'Needs attention']);
  const platforms = new Set(['Facebook', 'Instagram', 'Both']);
  const modes = new Set(['Automatic', 'Approval required']);
  return value.filter(isRecord).map((raw, index) => ({
    ...template,
    ...raw,
    id: stringOr(raw.id, `recovered-task-${index + 1}`),
    instruction: stringOr(raw.instruction, 'Recovered campaign task'),
    start: stringOr(raw.start, stringOr(template.start, '')),
    end: stringOr(raw.end, stringOr(template.end, '')),
    dailyPosts: finiteOr(raw.dailyPosts, 0, 0, 5),
    dailyVideos: finiteOr(raw.dailyVideos, 0, 0, 5),
    platforms: platforms.has(String(raw.platforms)) ? raw.platforms : 'Both',
    mode: modes.has(String(raw.mode)) ? raw.mode : 'Approval required',
    status: statuses.has(String(raw.status)) ? raw.status : 'Needs attention',
    progress: finiteOr(raw.progress, 0, 0, 100),
    createdAt: stringOr(raw.createdAt, new Date(0).toISOString()),
    creditsUsed: finiteOr(raw.creditsUsed, 0),
  })) as T[];
}

export function normalizeNotifications<T extends object>(value: unknown, fallback: T[]): T[] {
  if (!Array.isArray(value)) return fallback;
  return value.filter(isRecord).map((raw, index) => ({
    ...raw,
    id: stringOr(raw.id, `recovered-notification-${index + 1}`),
    title: stringOr(raw.title, 'Notification'),
    body: stringOr(raw.body, ''),
    kind: stringOr(raw.kind, 'info'),
    read: typeof raw.read === 'boolean' ? raw.read : false,
    time: stringOr(raw.time, 'Recently'),
  })) as T[];
}
