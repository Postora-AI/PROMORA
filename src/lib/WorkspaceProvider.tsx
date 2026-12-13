import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useAuth } from './auth';
import { supabase } from './supabase';
import {
  getInitialActiveWorkspaceId,
  isWorkspaceContextCurrent,
  resolveSelectedWorkspaceId,
  resolveWorkspaceSummaries,
  type WorkspaceRole,
  type WorkspaceSummary,
} from './workspaceContext.mjs';

type WorkspaceContextStatus = 'loading' | 'ready' | 'no-workspace' | 'signed-out' | 'unconfigured' | 'error';
interface WorkspaceContextValue {
  status: WorkspaceContextStatus;
  error: string | null;
  workspaces: WorkspaceSummary[];
  activeWorkspace: WorkspaceSummary | null;
  activeWorkspaceId: string | null;
  workspaceRole: WorkspaceRole | null;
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
  const [resolvedForUserId, setResolvedForUserId] = useState<string | null>(null);
  const requestSequence = useRef(0);
  const currentUserId = user?.id ?? null;

  const refresh = useCallback(async () => {
    const sequence = ++requestSequence.current;
    const userId = currentUserId;
    const db = supabase as unknown as SupabaseClient | null;

    if (!configured) {
      setWorkspaces([]); setActiveWorkspaceId(null); setResolvedForUserId(null);
      setError(null); setStatus('unconfigured'); return;
    }
    if (authLoading) return;
    if (!userId || !db) {
      setWorkspaces([]); setActiveWorkspaceId(null); setResolvedForUserId(null);
      setError(null); setStatus('signed-out'); return;
    }

    setStatus('loading'); setError(null);
    setWorkspaces([]); setActiveWorkspaceId(null); setResolvedForUserId(null);

    try {
      // RLS is authoritative: query only the current user's membership rows.
      const { data: membershipRows, error: membershipError } = await db
        .from('workspace_members').select('workspace_id, role').eq('user_id', userId);
      if (membershipError) throw new Error('WORKSPACE_MEMBERSHIP_LOOKUP_FAILED');
      const memberships = membershipRows ?? [];
      if (sequence !== requestSequence.current) return;
      if (memberships.length === 0) {
        setStatus('no-workspace'); setResolvedForUserId(userId); return;
      }

      const workspaceIds = [...new Set(memberships.map((row: { workspace_id: string }) => row.workspace_id))];
      const { data: workspaceRows, error: workspaceError } = await db
        .from('workspaces').select('id, name, plan').in('id', workspaceIds);
      if (workspaceError) throw new Error('WORKSPACE_METADATA_LOOKUP_FAILED');

      const resolved = resolveWorkspaceSummaries(memberships, workspaceRows ?? []);
      // Never silently drop an invalid role or unreadable workspace record.
      if (resolved.length !== memberships.length) throw new Error('WORKSPACE_CONTEXT_INCOMPLETE');
      if (sequence !== requestSequence.current) return;

      setWorkspaces(resolved);
      setActiveWorkspaceId(getInitialActiveWorkspaceId(resolved));
      setStatus('ready');
      setResolvedForUserId(userId);
    } catch (cause) {
      if (sequence !== requestSequence.current) return;
      setWorkspaces([]); setActiveWorkspaceId(null);
      setError(cause instanceof Error ? cause.message : 'WORKSPACE_CONTEXT_FAILED');
      setStatus('error'); setResolvedForUserId(userId);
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
    if (!visibleWorkspaces.some((workspace) => workspace.id === workspaceId)) return false;
    setActiveWorkspaceId(workspaceId);
    return true;
  }, [visibleWorkspaces]);

  const activeWorkspace = useMemo(
    () => visibleWorkspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? null,
    [visibleWorkspaces, activeWorkspaceId],
  );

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
