import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from './auth';
import { useWorkspace } from './WorkspaceProvider';
import { listContentItems, type ContentItemRow } from './workspaceData';

export function useWorkspaceContentItems() {
  const { configured } = useAuth();
  const { status: workspaceStatus, activeWorkspaceId, workspaceRole } = useWorkspace();
  const [items, setItems] = useState<ContentItemRow[]>([]);
  const [loadedForWorkspaceId, setLoadedForWorkspaceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestSequence = useRef(0);

  const refresh = useCallback(async () => {
    const sequence = ++requestSequence.current;
    if (!configured) {
      setItems([]); setLoadedForWorkspaceId(null); setLoading(false); setError('');
      return;
    }
    if (workspaceStatus !== 'ready' || !activeWorkspaceId || !workspaceRole) {
      setItems([]); setLoadedForWorkspaceId(null); setLoading(false); setError('');
      return;
    }
    setLoading(true); setError('');
    try {
      const rows = await listContentItems(activeWorkspaceId, workspaceRole);
      if (sequence !== requestSequence.current) return;
      setItems(rows);
      setLoadedForWorkspaceId(activeWorkspaceId);
    } catch (cause) {
      if (sequence === requestSequence.current) {
        setItems([]); setLoadedForWorkspaceId(activeWorkspaceId);
        setError(cause instanceof Error ? cause.message : 'WORKSPACE_CONTENT_LOAD_FAILED');
      }
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, [configured, workspaceStatus, activeWorkspaceId, workspaceRole]);

  useEffect(() => {
    void refresh();
    return () => { requestSequence.current++; };
  }, [refresh]);

  const isLiveWorkspace = configured && workspaceStatus === 'ready' &&
    Boolean(activeWorkspaceId && workspaceRole && loadedForWorkspaceId === activeWorkspaceId);

  return {
    configured, workspaceStatus, activeWorkspaceId, workspaceRole,
    items: isLiveWorkspace ? items : [],
    loading: configured && (loading || (workspaceStatus === 'ready' && loadedForWorkspaceId !== activeWorkspaceId)),
    error, refresh, isLiveWorkspace,
  };
}
