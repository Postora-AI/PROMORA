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
  signUp: (name: string, email: string, password: string, adminInviteToken?: string) => Promise<{ error: string | null; needsEmailConfirm: boolean }>;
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  // React Router's declarative useNavigate identity can change with location.
  // Keep the latest callback in a ref so route changes do not tear down and
  // recreate the global Supabase auth subscription.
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
        queueMicrotask(() => {
          if (active && mounted.current) navigateRef.current('/reset-password', { replace: true });
        });
      }
      if (sess?.user) {
        const userId = sess.user.id;
        // Supabase warns against awaiting Supabase calls inside this callback;
        // defer the profile read until after its auth lock is released.
        queueMicrotask(() => { if (active && mounted.current) void loadRole(userId); });
      } else {
        roleSeqRef.current++; // invalidate any in-flight role request
        currentUserRef.current = null;
        setRole(null); setRoleLoading(false);
      }
    });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, [loadRole]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED' };
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error ? error.message : null };
  }, []);

  const signUp = useCallback(async (name: string, email: string, password: string, adminInviteToken?: string) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED', needsEmailConfirm: false };
    if (adminInviteToken) {
      const { data: validInvite, error: inviteError } = await supabase.rpc('validate_platform_admin_invite', { p_email: email.trim(), p_token: adminInviteToken });
      if (inviteError) return { error: inviteError.message, needsEmailConfirm: false };
      if (!validInvite) return { error: 'This Admin invitation is invalid, expired, already used, or issued to a different email.', needsEmailConfirm: false };
    }
    const metadata: Record<string, string> = { full_name: name };
    if (adminInviteToken) metadata.promora_admin_invite = adminInviteToken;
    const verifyPath = adminInviteToken ? '/verify-email?admin=1' : '/verify-email';
    const { data, error } = await supabase.auth.signUp({
      email, password,
      options: { data: metadata, emailRedirectTo: `${config.siteUrl}${verifyPath}` },
    });
    if (error) return { error: error.message, needsEmailConfirm: false };
    // No session returned => email confirmation required before first login.
    return { error: null, needsEmailConfirm: !data.session };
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
    const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${config.siteUrl}/verify-email` } });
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

  const signInWithApple = useCallback(async (next?: string | null) => {
    if (!supabase) return { error: 'BACKEND_NOT_CONFIGURED' };
    const dest = sanitizeNextPath(next, '/app');
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'apple',
      options: { redirectTo: `${config.siteUrl}${dest}` },
    });
    return { error: error ? error.message : null };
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
