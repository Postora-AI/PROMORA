import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import { useAuth } from './auth';
import { supabase } from './supabase';
import {
  getInitialActiveWorkspaceId,
  isWorkspaceContextCurrent,
  resolveSelectedWorkspaceId,
  resolveWorkspaceSummaries,
  type WorkspaceContextStatus,
  type WorkspaceSummary,
} from './workspaceContext';

interface WorkspaceContextValue {
  status: WorkspaceContextStatus;
  error: string | null;
  workspaces: WorkspaceSummary[];
  activeWorkspace: WorkspaceSummary | null;
  activeWorkspaceId: string | null;
  workspaceRole: WorkspaceSummary['role'] | null;
  selectWorkspace: (workspaceId: string) => boolean;
  refresh: () => Promise<void>;
}

const WorkspaceCtx = createContext<WorkspaceContextValue | null>(null);

export function useWorkspace(): WorkspaceContextValue {
  const value = useContext(WorkspaceCtx);
  if (!value) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return value;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading, configured } = useAuth();
  const [status, setStatus] = useState<WorkspaceContextStatus>(configured ? 'loading' : 'unconfigured');
  const [error, setError] = useState<string | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  // Prevent even a one-render flash of the previous account's workspace data
  // while a new user's membership query is pending.
  const [resolvedForUserId, setResolvedForUserId] = useState<string | null>(null);
  const requestSequence = useRef(0);
  const currentUserId = user?.id ?? null;

  const refresh = useCallback(async () => {
    const sequence = ++requestSequence.current;
    const userId = currentUserId;

    if (!configured) {
      setWorkspaces([]);
      setActiveWorkspaceId(null);
      setResolvedForUserId(null);
      setError(null);
      setStatus('unconfigured');
      return;
    }
    if (authLoading) return;
    if (!userId || !supabase) {
      setWorkspaces([]);
      setActiveWorkspaceId(null);
      setResolvedForUserId(null);
      setError(null);
      setStatus('signed-out');
      return;
    }

    setStatus('loading');
    setError(null);
    setWorkspaces([]);
    setActiveWorkspaceId(null);
    setResolvedForUserId(null);

    try {
      // RLS intentionally permits a user to read their own membership rows.
      // Never infer workspace access from profiles.role or workspaces.owner_id.
      const { data: membershipRows, error: membershipError } = await supabase
        .from('workspace_members')
        .select('workspace_id, role')
        .eq('user_id', userId);

      if (membershipError) throw new Error('WORKSPACE_MEMBERSHIP_LOOKUP_FAILED');

      const memberships = membershipRows ?? [];
      if (memberships.length === 0) {
        if (sequence !== requestSequence.current) return;
        setStatus('no-workspace');
        setResolvedForUserId(userId);
        return;
      }

      const workspaceIds = [...new Set(memberships.map((row) => row.workspace_id))];
      const { data: workspaceRows, error: workspaceError } = await supabase
        .from('workspaces')
        .select('id, name, plan')
        .in('id', workspaceIds);

      if (workspaceError) throw new Error('WORKSPACE_METADATA_LOOKUP_FAILED');

      const resolved = resolveWorkspaceSummaries(memberships, workspaceRows ?? []);
      // A membership without readable workspace metadata is an authorization
      // or schema inconsistency. Fail closed rather than silently dropping it.
      if (resolved.length !== memberships.length) {
        throw new Error('WORKSPACE_CONTEXT_INCOMPLETE');
      }
      if (sequence !== requestSequence.current) return;

      setWorkspaces(resolved);
      setActiveWorkspaceId(getInitialActiveWorkspaceId(resolved));
      setStatus(resolved.length ? 'ready' : 'no-workspace');
      setResolvedForUserId(userId);
    } catch (cause) {
      if (sequence !== requestSequence.current) return;
      setWorkspaces([]);
      setActiveWorkspaceId(null);
      setError(cause instanceof Error ? cause.message : 'WORKSPACE_CONTEXT_FAILED');
      setStatus('error');
      setResolvedForUserId(userId);
    }
  }, [authLoading, configured, currentUserId]);

  useEffect(() => {
    void refresh();
    return () => { requestSequence.current++; };
  }, [refresh]);

  const contextMatchesUser = isWorkspaceContextCurrent(resolvedForUserId, currentUserId);
  const visibleWorkspaces = contextMatchesUser ? workspaces : [];
  const visibleStatus: WorkspaceContextStatus = contextMatchesUser ? status : 'loading';

  const selectWorkspace = useCallback((workspaceId: string) => {
    const valid = visibleWorkspaces.some((workspace) => workspace.id === workspaceId);
    if (!valid) return false;
    setActiveWorkspaceId(workspaceId);
    return true;
  }, [visibleWorkspaces]);

  const activeWorkspace = useMemo(
    () => visibleWorkspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? null,
    [visibleWorkspaces, activeWorkspaceId],
  );

  // Revalidate the selected ID whenever the membership set changes.
  useEffect(() => {
    setActiveWorkspaceId((current) => resolveSelectedWorkspaceId(current, workspaces));
  }, [workspaces]);

  const value = useMemo<WorkspaceContextValue>(() => ({
    status: visibleStatus,
    error: contextMatchesUser ? error : null,
    workspaces: visibleWorkspaces,
    activeWorkspace,
    activeWorkspaceId: activeWorkspace?.id ?? null,
    workspaceRole: activeWorkspace?.role ?? null,
    selectWorkspace,
    refresh,
  }), [visibleStatus, contextMatchesUser, error, visibleWorkspaces, activeWorkspace, selectWorkspace, refresh]);

  return <WorkspaceCtx.Provider value={value}>{children}</WorkspaceCtx.Provider>;
}
