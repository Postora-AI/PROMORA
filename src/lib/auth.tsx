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
import { isAdminRole, sanitizeNextPath, shouldApplyRoleResponse, shouldApplyRestoredSession, signOutSafely } from './pure';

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
  signOut: () => Promise<{ error: string | null }>;
  sendPasswordReset: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (password: string) => Promise<{ error: string | null }>;
  resendVerification: (email: string) => Promise<{ error: string | null }>;
  signInWithGoogle: (next?: string | null) => Promise<{ error: string | null }>;
  signInWithApple: (next?: string | null) => Promise<{ error: string | null }>;
}

const Ctx = createContext<AuthCtx | null>(null);
export const useAuth = () => useContext(Ctx) as AuthCtx;

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');
const authErrorMessage = (e: unknown) => {
  const message = errMsg(e);
  if (e && typeof e === 'object' && 'code' in e && typeof e.code === 'string') {
    if (e.code === 'email_not_confirmed') return 'Please verify your email address before logging in. Check your inbox for the confirmation link.';
    return `${e.code}: ${message}`;
  }
  return message;
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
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
    if (!supabase) { setLoading(false); return; }
    let active = true;
    // Session-restoration race guard: capture the auth-event sequence now.
    // If any onAuthStateChange event arrives while getSession() is in flight,
    // that event is newer and wins — the delayed snapshot must be discarded
    // so it can never resurrect a signed-out or previous-account session.
    const restoreSeq = authSeqRef.current;
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!active || !mounted.current) return;
        if (!shouldApplyRestoredSession(restoreSeq, authSeqRef.current)) return; // stale — an event already won
        setSession(data.session);
        if (data.session?.user) void loadRole(data.session.user.id);
      } catch {
        // getSession rejected (network/storage failure): treat as signed out,
        // never leave the app stuck in a loading state.
        if (active && mounted.current && shouldApplyRestoredSession(restoreSeq, authSeqRef.current)) setSession(null);
      } finally {
        if (active && mounted.current && shouldApplyRestoredSession(restoreSeq, authSeqRef.current)) setLoading(false);
      }
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((event, sess) => {
      if (!active || !mounted.current) return;
      authSeqRef.current++;
      setSession(sess);
      setLoading(false);
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecovery(true);
        navigate('/reset-password', { replace: true });
      }
      if (sess?.user) void loadRole(sess.user.id);
      else {
        roleSeqRef.current++; // invalidate any in-flight role request
        currentUserRef.current = null;
        setRole(null); setRoleLoading(false);
      }
    });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, [loadRole, navigate]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED' };
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return { error: error ? authErrorMessage(error) : null };
    } catch (e) {
      return { error: authErrorMessage(e) };
    }
  }, []);

  const signUp = useCallback(async (name: string, email: string, password: string) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED', needsEmailConfirm: false };
    try {
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: { data: { full_name: name }, emailRedirectTo: `${config.siteUrl}/auth/callback` },
      });
      if (error) return { error: authErrorMessage(error), needsEmailConfirm: false };
      // No session returned => email confirmation required before first login.
      return { error: null, needsEmailConfirm: !data.session };
    } catch (e) {
      return { error: authErrorMessage(e), needsEmailConfirm: false };
    }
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
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${config.siteUrl}/reset-password`,
      });
      return { error: error ? authErrorMessage(error) : null };
    } catch (e) {
      return { error: authErrorMessage(e) };
    }
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED' };
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (!error) setIsRecovery(false);
      return { error: error ? authErrorMessage(error) : null };
    } catch (e) {
      return { error: authErrorMessage(e) };
    }
  }, []);

  const resendVerification = useCallback(async (email: string) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED' };
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${config.siteUrl}/auth/callback` } });
      return { error: error ? authErrorMessage(error) : null };
    } catch (e) {
      return { error: authErrorMessage(e) };
    }
  }, []);

  const signInWithGoogle = useCallback(async (next?: string | null) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED' };
    const dest = sanitizeNextPath(next, '/app');
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${config.siteUrl}${dest}` },
      });
      return { error: error ? authErrorMessage(error) : null };
    } catch (e) {
      return { error: authErrorMessage(e) };
    }
  }, []);

  const signInWithApple = useCallback(async (next?: string | null) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED' };
    const dest = sanitizeNextPath(next, '/app');
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'apple',
        options: { redirectTo: `${config.siteUrl}${dest}` },
      });
      return { error: error ? authErrorMessage(error) : null };
    } catch (e) {
      return { error: authErrorMessage(e) };
    }
  }, []);

  const value: AuthCtx = useMemo(() => ({
    configured: supabaseConfigured,
    demoEnabled: config.demoEnabled,
    loading, session, user: session?.user ?? null,
    role, roleLoading, isAdmin: isAdminRole(role), isRecovery,
    signIn, signUp, signOut, sendPasswordReset, updatePassword, resendVerification, signInWithGoogle, signInWithApple,
  }), [loading, session, role, roleLoading, isRecovery, signIn, signUp, signOut, sendPasswordReset, updatePassword, resendVerification, signInWithGoogle, signInWithApple]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
