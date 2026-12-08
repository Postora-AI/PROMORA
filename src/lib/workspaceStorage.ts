export type WorkspaceStorageContext = {
  configured: boolean;
  demoEnabled: boolean;
  status: 'loading' | 'ready' | 'no-workspace' | 'signed-out' | 'unconfigured' | 'error';
  userId: string | null;
  workspaceId: string | null;
  role?: string | null;
};

/** Demo storage is separate from authenticated workspace storage. */
export function resolveWorkspaceStorageNamespace(context: WorkspaceStorageContext): string | null {
  if (!context.configured) return context.demoEnabled ? 'demo' : null;
  if (context.status !== 'ready' || !context.userId || !context.workspaceId || context.role === 'workspace_client') return null;
  return `user:${context.userId}:workspace:${context.workspaceId}`;
}

export function getWorkspaceStorageKey(key: string, namespace: string | null): string | null {
  if (!namespace) return null;
  return namespace === 'demo'
    ? `promora:${key}`
    : `promora:${namespace}:${key}`;
}

export function shouldUseDemoSeedData(configured: boolean, demoEnabled: boolean): boolean {
  return !configured && demoEnabled;
}

/** Force a fresh in-memory store when a locked Client/no-workspace context switches. */
export function getWorkspaceStoreMountKey(
  namespace: string | null,
  userId: string | null,
  status: WorkspaceStorageContext['status'],
  workspaceId: string | null,
  role: string | null,
): string {
  return namespace ?? `locked:${userId ?? 'anonymous'}:${status}:${workspaceId ?? 'none'}:${role ?? 'none'}`;
}
