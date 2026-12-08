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
