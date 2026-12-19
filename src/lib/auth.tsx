// Authentication context built on the official @supabase/supabase-js client.
// - Sessions persist + auto-refresh (handled by supabase-js).
// - Role is loaded from the `profiles` table (server-controlled by RLS/trigger),
//   NEVER from user-editable auth metadata.
// - When Supabase is unconfigured, `configured` is false and the app runs in
//   labelled demo mode — no fake session is ever fabricated.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Session, User } from '@supabase/supabase-js';
import { supabase, supabaseConfigured, config } from './supabase';
import { isAdminRole, sanitizeNextPath, shouldApplyRoleResponse, shouldApplyRestoredSession, signOutSafely, isDefinitelyInvalidRestoredUser } from './pure';

interface AuthCtx {
  configured: boolean;
  demoEnabled: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  role: string | null;
  roleLoading: boolean;
  isAdmin: boolean;
  isRecovery: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (name: string, email: string, password: string) => Promise<{ error: string | null; needsEmailConfirm: boolean }>;
  completeWelcome: (profile: { fullName: string; companyName?: string; industry?: string }) => Promise<{ error: string | null }>;
  signOut: () => Promise<{ error: string | null }>;
  sendPasswordReset: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (password: string) => Promise<{ error: string | null }>;
  resendVerification: (email: string) => Promise<{ error: string | null }>;
  signInWithGoogle: (next?: string | null) => Promise<{ error: string | null }>;
}

const Ctx = createContext<AuthCtx | null>(null);
export const useAuth = () => useContext(Ctx) as AuthCtx;

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  // BrowserRouter's navigate function can change identity on every location change.
  // Keep the latest function without making the Supabase auth subscription restart
  // on every internal navigation (which re-runs INITIAL_SESSION verification).
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(supabaseConfigured);
  const [role, setRole] = useState<string | null>(null);
  const [roleLoading, setRoleLoading] = useState(false);
  const [isRecovery, setIsRecovery] = useState(false);
  const mounted = useRef(true);
  const roleSeqRef = useRef(0);
  const authSeqRef = useRef(0); // increments on every onAuthStateChange event
  const currentUserRef = useRef<string | null>(null);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  // Load the authoritative role from profiles (RLS: users can read their own row).
  // Race-safe: each request gets a sequence number and the previous user's role
  // is cleared immediately, so a delayed response for account A can never
  // overwrite account B's role after an account switch.
  const loadRole = useCallback(async (userId: string) => {
    if (!supabase) return;
    const seq = ++roleSeqRef.current;
    currentUserRef.current = userId;
    setRole(null);
    setRoleLoading(true);
    try {
      // Idempotently repair/create the signed-in user's default workspace.
      // Failure is non-fatal to authentication; the server-side trigger covers new signups.
      await supabase.rpc('ensure_default_workspace');
      const { data, error } = await supabase.from('profiles').select('role').eq('id', userId).maybeSingle();
      if (!mounted.current) return;
      if (!shouldApplyRoleResponse(seq, roleSeqRef.current, userId, currentUserRef.current)) return; // stale — ignore
      setRole(error || !data ? null : (data.role as string));
    } catch {
      if (mounted.current && shouldApplyRoleResponse(seq, roleSeqRef.current, userId, currentUserRef.current)) setRole(null);
    } finally {
      if (mounted.current && seq === roleSeqRef.current) setRoleLoading(false);
    }
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) { setLoading(false); return; }
    let active = true;

    // A cached browser session is only a local snapshot, not proof that the
    // account still exists. Verify restored sessions against the Auth server
    // before granting access to protected routes.
    const verifyRestoredSession = async (candidate: Session, sequence: number) => {
      try {
        const { data, error } = await client.auth.getUser();
        if (!active || !mounted.current || !shouldApplyRestoredSession(sequence, authSeqRef.current)) return;
        const definitelyInvalid = isDefinitelyInvalidRestoredUser({
          errorStatus: error?.status ?? null,
          errorCode: error?.code ?? null,
          returnedUserId: data.user?.id ?? null,
          expectedUserId: candidate.user.id,
        });
        if (definitelyInvalid) {
          // Clear this browser's cached refresh/access tokens. Do not use
          // global scope: other devices are not part of this browser restore.
          await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
          if (active && mounted.current && shouldApplyRestoredSession(sequence, authSeqRef.current)) {
            setSession(null);
            roleSeqRef.current++;
            currentUserRef.current = null;
            setRole(null);
            setRoleLoading(false);
          }
          return;
        }
        // A transient network/server error must not silently destroy a valid
        // user's persistent session; keep the snapshot and let Auth retry.
        setSession(candidate);
        void loadRole(candidate.user.id);
      } catch {
        if (active && mounted.current && shouldApplyRestoredSession(sequence, authSeqRef.current)) {
          setSession(candidate);
          void loadRole(candidate.user.id);
        }
      } finally {
        if (active && mounted.current && shouldApplyRestoredSession(sequence, authSeqRef.current)) setLoading(false);
      }
    };

    // Fallback restoration path. Auth's INITIAL_SESSION event normally wins;
    // the sequence guard prevents this slower snapshot from overriding it.
    const restoreSeq = authSeqRef.current;
    void (async () => {
      try {
        const { data } = await client.auth.getSession();
        if (!active || !mounted.current || !shouldApplyRestoredSession(restoreSeq, authSeqRef.current)) return;
        if (data.session?.user) await verifyRestoredSession(data.session, restoreSeq);
        else setSession(null);
      } catch {
        if (active && mounted.current && shouldApplyRestoredSession(restoreSeq, authSeqRef.current)) setSession(null);
      } finally {
        if (active && mounted.current && shouldApplyRestoredSession(restoreSeq, authSeqRef.current)) setLoading(false);
      }
    })();

    const { data: sub } = client.auth.onAuthStateChange((event, sess) => {
      if (!active || !mounted.current) return;
      authSeqRef.current++;
      const eventSeq = authSeqRef.current;
      if (event === 'INITIAL_SESSION' && sess?.user) {
        setLoading(true);
        // Let onAuthStateChange return before making another Auth request;
        // awaiting Auth APIs inside this callback can deadlock the auth lock.
        queueMicrotask(() => { void verifyRestoredSession(sess, eventSeq); });
        return;
      }
      setSession(sess);
      setLoading(false);
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecovery(true);
        navigateRef.current('/reset-password', { replace: true });
      }
      if (sess?.user) void loadRole(sess.user.id);
      else {
        roleSeqRef.current++;
        currentUserRef.current = null;
        setRole(null); setRoleLoading(false);
      }
    });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, [loadRole]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED' };
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    // Apply the returned session immediately. Do not wait for the auth event:
    // React route guards may otherwise redirect back to Login before the
    // asynchronous onAuthStateChange notification updates context.
    if (!error && data.session) {
      setSession(data.session);
      setLoading(false);
      void loadRole(data.session.user.id);
    }
    return { error: error ? error.message : null };
  }, [loadRole]);

  const signUp = useCallback(async (name: string, email: string, password: string) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED', needsEmailConfirm: false };
    const { data, error } = await supabase.auth.signUp({
      email, password,
      options: { data: { full_name: name, promora_welcome_completed: false }, emailRedirectTo: `${config.siteUrl}/login?firstSignup=1` },
    });
    if (error) return { error: error.message, needsEmailConfirm: false };
    // A signup with confirmation disabled may return a live session. Publish it
    // synchronously to the auth context before the caller opens /welcome.
    if (data.session) {
      setSession(data.session);
      setLoading(false);
      void loadRole(data.session.user.id);
    }
    // No session returned => email confirmation required before first login.
    return { error: null, needsEmailConfirm: !data.session };
  }, [loadRole]);

  const completeWelcome = useCallback(async (profile: { fullName: string; companyName?: string; industry?: string }) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED' };
    const fullName = profile.fullName.trim();
    if (fullName.length < 2) return { error: 'Please enter your name.' };
    const { error } = await supabase.auth.updateUser({ data: {
      full_name: fullName,
      ...(profile.companyName?.trim() ? { company_name: profile.companyName.trim() } : {}),
      ...(profile.industry?.trim() ? { industry: profile.industry.trim() } : {}),
      promora_welcome_completed: true,
    } });
    if (error) return { error: error.message };
    const { error: workspaceError } = await supabase.rpc('ensure_default_workspace');
    if (workspaceError) {
      // Keep the first-signup flow retryable if the workspace bootstrap migration
      // has not reached this Preview/Staging database yet.
      await supabase.auth.updateUser({ data: { promora_welcome_completed: false } });
      return { error: workspaceError.message };
    }
    return { error: null };
  }, []);

  const signOut = useCallback(async (): Promise<{ error: string | null }> => {
    // Local state is ALWAYS cleared (finally), even if the remote revocation
    // call fails (e.g. network down). The revocation error is returned so the
    // UI can report it honestly instead of claiming a clean server sign-out.
    let result: { error: string | null } = { error: null };
    try {
      const client = supabase;
      if (client) result = await signOutSafely(() => client.auth.signOut());
    } finally {
      roleSeqRef.current++;
      authSeqRef.current++;
      currentUserRef.current = null;
      setSession(null); setRole(null); setRoleLoading(false); setIsRecovery(false);
    }
    return result;
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED' };
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${config.siteUrl}/reset-password`,
    });
    return { error: error ? error.message : null };
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED' };
    const { error } = await supabase.auth.updateUser({ password });
    if (!error) setIsRecovery(false);
    return { error: error ? error.message : null };
  }, []);

  const resendVerification = useCallback(async (email: string) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED' };
    const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${config.siteUrl}/login?firstSignup=1` } });
    return { error: error ? error.message : null };
  }, []);

  const signInWithGoogle = useCallback(async (next?: string | null) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED' };
    const dest = sanitizeNextPath(next, '/app');
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${config.siteUrl}${dest}` },
    });
    return { error: error ? error.message : null };
  }, []);

  const value: AuthCtx = useMemo(() => ({
    configured: supabaseConfigured,
    demoEnabled: config.demoEnabled,
    loading, session, user: session?.user ?? null,
    role, roleLoading, isAdmin: isAdminRole(role), isRecovery,
    signIn, signUp, completeWelcome, signOut, sendPasswordReset, updatePassword, resendVerification, signInWithGoogle,
  }), [loading, session, role, roleLoading, isRecovery, signIn, signUp, completeWelcome, signOut, sendPasswordReset, updatePassword, resendVerification, signInWithGoogle]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
