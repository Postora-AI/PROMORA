import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail, User, Loader2, AlertTriangle, ArrowRight, ShieldCheck, CheckCircle2, Chrome, Apple } from 'lucide-react';
import { Logo } from '../components/ui';
import { useAuth } from '../lib/auth';
import { sanitizeNextPath } from '../lib/pure';
import { useStore } from '../lib/store';

function AuthShell({ title, sub, children, foot }: { title: string; sub: string; children: ReactNode; foot: ReactNode }) {
  return (
    <div className="auth-cinematic min-h-screen grid lg:grid-cols-[1.05fr_1fr]" style={{ background: 'var(--bg)' }}>
      <aside className="auth-cinematic-aside hidden lg:flex flex-col justify-between p-12 relative overflow-hidden border-r" style={{ background: '#0B0B0C', borderColor: 'rgba(255,255,255,.07)' }}>
        <Link to="/" className="relative"><Logo /></Link>
        <div className="relative">
          <h2 className="font-display text-4xl font-bold leading-tight text-white">Your Social Media.<br /><span className="gold-text">Your AI. Your Growth.</span></h2>
          <p className="text-white/60 mt-5 max-w-md leading-relaxed">Brief your AI agent once — it plans, creates, schedules and publishes a month of content for Facebook and Instagram.</p>
          <ul className="mt-8 space-y-3 text-sm text-white/80">
            {['Autonomous AI Agent workspace', 'Content, image & video studios', 'Automatic or approval-first publishing'].map(s => (
              <li key={s} className="flex gap-3"><CheckCircle2 size={17} className="text-brand shrink-0 mt-0.5" />{s}</li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/40 tracking-[.25em] uppercase font-bold">Intelligence · Automation · Growth</p>
      </aside>
      <main className="flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md fade-up">
          <Link to="/" className="lg:hidden flex justify-center mb-8"><Logo /></Link>
          <p className="eyebrow mb-2">PROMORA Account</p>
          <h1 className="font-display text-4xl font-bold mb-2">{title}</h1>
          <p className="muted text-sm mb-7 leading-relaxed">{sub}</p>
          {children}
          <div className="mt-6 text-center text-sm muted">{foot}</div>
        </div>
      </main>
    </div>
  );
}

function BackendNotice() {
  const { demoEnabled } = useAuth();
  return (
    <div role="alert" className="rounded-xl border border-brand/40 bg-brand/10 px-4 py-3.5 text-sm mb-5 flex gap-3">
      <AlertTriangle size={18} className="text-brand shrink-0 mt-0.5" />
      <div>
        <p className="font-semibold">Authentication backend not configured</p>
        <p className="muted text-[.82rem] mt-1 leading-relaxed">Set <code className="text-brand">VITE_SUPABASE_URL</code> and <code className="text-brand">VITE_SUPABASE_ANON_KEY</code> to enable real accounts. Until then{demoEnabled ? ', explore the clearly-labelled demo workspace instead — no fake sign-in' : ''}.</p>
        {demoEnabled && <Link to="/app" className="inline-flex items-center gap-1.5 text-brand font-bold text-sm mt-2.5">Open demo workspace <ArrowRight size={14} /></Link>}
      </div>
    </div>
  );
}

function ErrBox({ error }: { error: string }) {
  if (!error) return null;
  if (error === 'BACKEND_NOT_CONFIGURED') return <BackendNotice />;
  return <p role="alert" className="text-sm text-red-200 bg-burgundy/50 border border-red-300/30 rounded-xl px-4 py-3 mb-5">{error}</p>;
}
function NoticeBox({ notice }: { notice: string }) {
  if (!notice) return null;
  return <p role="status" className="text-sm text-emerald-200 bg-emerald-500/10 border border-emerald-400/30 rounded-xl px-4 py-3 mb-5 flex gap-2"><CheckCircle2 size={17} className="shrink-0" />{notice}</p>;
}
const Divider = () => <div className="flex items-center gap-3 my-5" aria-hidden><span className="flex-1 h-px bg-white/10" /><span className="text-xs muted font-bold tracking-widest">CONTINUE WITH EMAIL</span><span className="flex-1 h-px bg-white/10" /></div>;

function PasswordField({ value, onChange, placeholder = '••••••••', autoComplete }: { value: string; onChange: (v: string) => void; placeholder?: string; autoComplete?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 muted" />
      <input type={show ? 'text' : 'password'} className="input !pl-10 !pr-11" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} aria-label="Password" />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 muted hover:text-brand">{show ? <EyeOff size={17} /> : <Eye size={17} />}</button>
    </div>
  );
}

const emailOk = (e: string) => /^\S+@\S+\.\S+$/.test(e);

const EMAIL_RATE_LIMIT_MESSAGE = 'Supabase email sending limit has been reached. Do not keep retrying signup or resend. Wait for the quota window to reset. The built-in email service has a low project-wide hourly quota; reliable delivery requires custom SMTP.';
const isEmailRateLimitError = (error: string) => {
  const normalized = error.toLowerCase();
  return normalized.includes('rate limit') || normalized.includes('over_email_send_rate_limit');
};

function useFormState() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  return { busy, setBusy, error, setError, notice, setNotice };
}

export function Login() {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const f = useFormState();
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = sanitizeNextPath(params.get('next'));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (f.busy) return;
    if (!emailOk(email)) return f.setError('Please enter a valid email address.');
    if (pw.length < 6) return f.setError('Password must be at least 6 characters.');
    f.setError(''); f.setBusy(true);
    const { error } = await auth.signIn(email, pw);
    f.setBusy(false);
    if (error) return f.setError(error);
    navigate(next, { replace: true });
  };
  const google = async () => { if (f.busy) return; f.setError(''); f.setBusy(true); const { error } = await auth.signInWithGoogle(next); f.setBusy(false); if (error) f.setError(error); };
  const apple = async () => { if (f.busy) return; f.setError(''); f.setBusy(true); const { error } = await auth.signInWithApple(next); f.setBusy(false); if (error) f.setError(error); };
  return (
    <AuthShell title="Welcome back" sub="Log in to your workspace and let your AI agent get back to work." foot={<>New to PROMORA? <Link to="/signup" className="text-brand font-bold">Create an account</Link></>}>
      <ErrBox error={f.error} />
      <div className="grid gap-3"><button type="button" disabled={f.busy} onClick={google} className="btn-ghost w-full py-3 text-sm flex items-center justify-center gap-2 disabled:opacity-60"><Chrome size={17} /> Continue with Google</button><button type="button" disabled={f.busy} onClick={apple} className="btn-ghost w-full py-3 text-sm flex items-center justify-center gap-2 disabled:opacity-60"><Apple size={17} /> Continue with Apple</button></div>
      <Divider />
      <form onSubmit={submit} noValidate className="space-y-4">
        <label className="block"><span className="label">Email</span>
          <span className="relative block"><Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 muted" /><input type="email" className="input !pl-10" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@business.com" autoComplete="email" /></span></label>
        <label className="block"><span className="label">Password</span><PasswordField value={pw} onChange={(v) => setPw(v)} autoComplete="current-password" /></label>
        <div className="flex justify-end"><Link to="/forgot-password" className="text-sm text-brand font-semibold">Forgot password?</Link></div>
        <button disabled={f.busy} className="btn-gold w-full py-3.5 text-sm flex items-center justify-center gap-2 disabled:opacity-60">{f.busy && <Loader2 size={17} className="animate-spin" />} Log In</button>
      </form>
      <p className="flex items-center justify-center gap-2 text-xs muted mt-5"><ShieldCheck size={14} className="text-brand" /> Sessions are issued and refreshed by Supabase Auth.</p>
    </AuthShell>
  );
}

export function AdminLogin() {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const f = useFormState();
  const auth = useAuth();
  const navigate = useNavigate();
  const google = async () => { if (f.busy) return; f.setError(''); f.setBusy(true); const { error } = await auth.signInWithGoogle('/admin'); f.setBusy(false); if (error) f.setError(error); };
  const apple = async () => { if (f.busy) return; f.setError(''); f.setBusy(true); const { error } = await auth.signInWithApple('/admin'); f.setBusy(false); if (error) f.setError(error); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (f.busy) return;
    if (!emailOk(email)) return f.setError('Please enter a valid email address.');
    if (pw.length < 6) return f.setError('Password must be at least 6 characters.');
    f.setError(''); f.setBusy(true);
    const { error } = await auth.signIn(email, pw);
    f.setBusy(false);
    if (error) return f.setError(error);
    navigate('/admin', { replace: true });
  };
  return (
    <AuthShell title="Administrator access" sub="Sign in with your authorised PROMORA platform administrator account." foot={<>Client account? <Link to="/login" className="text-brand font-bold">Client login</Link></>}>
      <ErrBox error={f.error} />
      <div className="grid gap-3">
        <button type="button" disabled={f.busy} onClick={google} className="btn-ghost w-full py-3 text-sm flex items-center justify-center gap-2 disabled:opacity-60"><Chrome size={17} /> Continue with Google</button>
        <button type="button" disabled={f.busy} onClick={apple} className="btn-ghost w-full py-3 text-sm flex items-center justify-center gap-2 disabled:opacity-60"><Apple size={17} /> Continue with Apple</button>
      </div>
      <Divider />
      <form onSubmit={submit} noValidate className="space-y-4">
        <label className="block"><span className="label">Administrator email</span>
          <span className="relative block"><Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 muted" /><input type="email" className="input !pl-10" value={email} onChange={e => setEmail(e.target.value)} placeholder="admin@yourcompany.com" autoComplete="username" /></span></label>
        <label className="block"><span className="label">Password</span><PasswordField value={pw} onChange={setPw} autoComplete="current-password" /></label>
        <div className="flex justify-end"><Link to="/forgot-password" className="text-sm text-brand font-semibold">Forgot password?</Link></div>
        <button disabled={f.busy} className="btn-gold w-full py-3.5 text-sm flex items-center justify-center gap-2 disabled:opacity-60">{f.busy && <Loader2 size={17} className="animate-spin" />} Verify &amp; Open Admin</button>
      </form>
      <p className="flex items-center justify-center gap-2 text-xs muted mt-5"><ShieldCheck size={14} className="text-brand" /> Admin access is checked against the protected platform role.</p>
    </AuthShell>
  );
}

export function Signup() {
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [agree, setAgree] = useState(false);
  const f = useFormState();
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = sanitizeNextPath(params.get('next'));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (f.busy) return;
    if (name.trim().length < 2) return f.setError('Please enter your full name.');
    if (!emailOk(email)) return f.setError('Please enter a valid email address.');
    if (pw.length < 8) return f.setError('Password must be at least 8 characters.');
    if (!agree) return f.setError('Please accept the Terms of Service to continue.');
    f.setError(''); f.setBusy(true);
    const { error, needsEmailConfirm } = await auth.signUp(name.trim(), email, pw);
    f.setBusy(false);
    if (error) return f.setError(isEmailRateLimitError(error) ? EMAIL_RATE_LIMIT_MESSAGE : error);
    if (needsEmailConfirm) { navigate('/verify-email', { replace: true, state: { email } }); return; }
    navigate(next, { replace: true });
  };
  const google = async () => { if (f.busy) return; f.setError(''); f.setBusy(true); const { error } = await auth.signInWithGoogle(next); f.setBusy(false); if (error) f.setError(error); };
  const apple = async () => { if (f.busy) return; f.setError(''); f.setBusy(true); const { error } = await auth.signInWithApple(next); f.setBusy(false); if (error) f.setError(error); };
  return (
    <AuthShell title="Create your workspace" sub="Start free — basic AI content workspace, calendar and scheduling included. No card required." foot={<>Already have an account? <Link to="/login" className="text-brand font-bold">Log in</Link></>}>
      <ErrBox error={f.error} /><NoticeBox notice={f.notice} />
      <div className="grid gap-3"><button type="button" disabled={f.busy} onClick={google} className="btn-ghost w-full py-3 text-sm flex items-center justify-center gap-2 disabled:opacity-60"><Chrome size={17} /> Continue with Google</button><button type="button" disabled={f.busy} onClick={apple} className="btn-ghost w-full py-3 text-sm flex items-center justify-center gap-2 disabled:opacity-60"><Apple size={17} /> Continue with Apple</button></div>
      <Divider />
      <form onSubmit={submit} noValidate className="space-y-4">
        <label className="block"><span className="label">Full name</span>
          <span className="relative block"><User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 muted" /><input className="input !pl-10" value={name} onChange={e => setName(e.target.value)} placeholder="Your name" autoComplete="name" /></span></label>
        <label className="block"><span className="label">Work email</span>
          <span className="relative block"><Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 muted" /><input type="email" className="input !pl-10" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@business.com" autoComplete="email" /></span></label>
        <label className="block"><span className="label">Password</span><PasswordField value={pw} onChange={setPw} autoComplete="new-password" /><span className="block text-xs muted mt-1.5">At least 8 characters. Use a unique password.</span></label>
        <label className="flex gap-3 text-sm muted leading-relaxed cursor-pointer"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} className="mt-0.5 accent-[#FF1738] w-4 h-4 shrink-0" />I agree to the <Link to="/terms" className="text-brand font-semibold">Terms of Service</Link> and <Link to="/privacy" className="text-brand font-semibold">Privacy Policy</Link>.</label>
        <button disabled={f.busy} className="btn-gold w-full py-3.5 text-sm flex items-center justify-center gap-2 disabled:opacity-60">{f.busy && <Loader2 size={17} className="animate-spin" />} Create Free Account</button>
      </form>
    </AuthShell>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState(''); const f = useFormState();
  const auth = useAuth();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (f.busy) return;
    if (!emailOk(email)) return f.setError('Please enter a valid email address.');
    f.setError(''); f.setBusy(true);
    const { error } = await auth.sendPasswordReset(email);
    f.setBusy(false);
    if (error) return f.setError(error);
    f.setNotice('If an account exists for that email, a reset link is on its way.');
  };
  return (
    <AuthShell title="Forgot password?" sub="Enter your account email and we’ll send you a secure reset link." foot={<Link to="/login" className="text-brand font-bold">← Back to log in</Link>}>
      <ErrBox error={f.error} /><NoticeBox notice={f.notice} />
      <form onSubmit={submit} noValidate className="space-y-4">
        <label className="block"><span className="label">Email</span>
          <span className="relative block"><Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 muted" /><input type="email" className="input !pl-10" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@business.com" autoComplete="email" /></span></label>
        <button disabled={f.busy} className="btn-gold w-full py-3.5 text-sm flex items-center justify-center gap-2 disabled:opacity-60">{f.busy && <Loader2 size={17} className="animate-spin" />} Send Reset Link</button>
      </form>
    </AuthShell>
  );
}

export function ResetPassword() {
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  const f = useFormState();
  const auth = useAuth();
  const navigate = useNavigate();
  const { toast } = useStore();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (f.busy) return;
    if (pw.length < 8) return f.setError('New password must be at least 8 characters.');
    if (pw !== pw2) return f.setError('Passwords do not match.');
    f.setError(''); f.setBusy(true);
    const { error } = await auth.updatePassword(pw);
    f.setBusy(false);
    if (error) return f.setError(error);
    toast('Password updated. Please log in with your new password.');
    navigate('/login', { replace: true });
  };
  return (
    <AuthShell title="Reset password" sub="Choose a new password for your PROMORA account. This page requires a valid recovery link from your email." foot={<Link to="/login" className="text-brand font-bold">← Back to log in</Link>}>
      <ErrBox error={f.error} />
      {auth.configured && !auth.loading && !auth.session && (
        <p role="alert" className="text-sm text-red-200 bg-burgundy/50 border border-red-300/30 rounded-xl px-4 py-3 mb-5">
          This reset link is invalid or has expired. <Link to="/forgot-password" className="text-brand font-bold">Request a new one</Link>.
        </p>
      )}
      <form onSubmit={submit} noValidate className="space-y-4">
        <label className="block"><span className="label">New password</span><PasswordField value={pw} onChange={setPw} autoComplete="new-password" /></label>
        <label className="block"><span className="label">Confirm new password</span><PasswordField value={pw2} onChange={setPw2} autoComplete="new-password" /></label>
        <button disabled={f.busy || (auth.configured && !auth.session)} className="btn-gold w-full py-3.5 text-sm flex items-center justify-center gap-2 disabled:opacity-60">{f.busy && <Loader2 size={17} className="animate-spin" />} Update Password</button>
      </form>
    </AuthShell>
  );
}

export function VerifyEmail() {
  const location = useLocation();
  const [email, setEmail] = useState(() => typeof location.state?.email === 'string' ? location.state.email : ''); const f = useFormState();
  const [cooldown, setCooldown] = useState(0);
  const auth = useAuth();
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);
  const resend = async () => {
    if (f.busy || cooldown > 0) return;
    if (!emailOk(email)) return f.setError('Enter the email you signed up with, then resend.');
    f.setError(''); f.setBusy(true); setCooldown(60);
    const { error } = await auth.resendVerification(email);
    f.setBusy(false);
    if (error) {
      if (isEmailRateLimitError(error)) return f.setError(EMAIL_RATE_LIMIT_MESSAGE);
      return f.setError(error);
    }
    f.setNotice('A verification email request was accepted. Check your inbox and spam folder. If it does not arrive, the Supabase email sending quota may be exhausted.');
  };
  return (
    <AuthShell title="Verify your email" sub="We sent a confirmation link to your inbox. Verify to activate your workspace — the link expires for your security." foot={<Link to="/login" className="text-brand font-bold">Go to log in</Link>}>
      <ErrBox error={f.error} /><NoticeBox notice={f.notice} />
      <div className="panel p-6 text-center mb-5">
        <span className="mx-auto w-12 h-12 rounded-xl border border-brand/30 bg-brand/10 text-brand flex items-center justify-center mb-4"><Mail size={24} /></span>
        <p className="muted text-sm leading-relaxed">Check your inbox for the PROMORA verification email, then return here to log in.</p>
      </div>
      <label className="block mb-4"><span className="label">Email to re-verify</span>
        <span className="relative block"><Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 muted" /><input type="email" className="input !pl-10" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@business.com" /></span></label>
      <button disabled={f.busy || cooldown > 0} className="btn-gold w-full py-3.5 text-sm flex items-center justify-center gap-2 disabled:opacity-60" onClick={resend}>{f.busy ? <Loader2 size={17} className="animate-spin" /> : null}{cooldown > 0 ? "Wait " + cooldown + "s before retrying" : "Resend verification email"}</button>
    </AuthShell>
  );
}


// Handles the return from Supabase's email confirmation endpoint.
// The Supabase client processes the one-time auth tokens from the URL;
// this page gives the user a clear outcome instead of a blank redirect.
export function AuthCallback() {
  const auth = useAuth();
  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);
  const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
  // Supabase implicit-flow callbacks can return both successful sessions and
  // failure details in the URL fragment. Check both URL sections.
  const providerError = queryParams.get('error_description') || queryParams.get('error')
    || hashParams.get('error_description') || hashParams.get('error');
  const callbackType = queryParams.get('type') || hashParams.get('type');
  // A pre-existing verified session is not proof that this URL completed signup.
  // Require the signup callback marker, Supabase's confirmed timestamp, and no error.
  const hasSignupCallback = callbackType === 'signup';
  const emailVerified = hasSignupCallback && Boolean(auth.session?.user.email_confirmed_at) && !providerError;

  return (
    <AuthShell title={auth.loading ? 'Verifying your email' : emailVerified ? 'Email verified' : 'Verification needs attention'}
      sub={auth.loading ? 'Please wait while PROMORA securely confirms your email address.' : emailVerified ? 'Your email address is confirmed and your account is ready.' : 'We could not confirm this email address from the verification link. The link may have expired, already been used, or returned an error.'}
      foot={<Link to={emailVerified ? '/app' : '/login'} className="text-brand font-bold">{emailVerified ? 'Continue to PROMORA' : 'Return to log in'}</Link>}>
      {auth.loading ? <div className="panel p-6 text-center text-sm muted">Checking confirmation status…</div> : emailVerified ?
        <div className="panel p-6 text-center"><CheckCircle2 size={30} className="mx-auto text-emerald-400 mb-3" /><p className="font-semibold">Your email is verified.</p><p className="muted text-sm mt-2">You can now continue to your workspace.</p><Link to="/app" className="btn-gold inline-flex justify-center mt-5 px-6 py-3">Continue</Link></div> :
        <div className="panel p-6"><ErrBox error={providerError || (auth.session ? 'A session exists, but this URL did not contain a successful signup-confirmation result.' : 'The confirmation link could not establish a verified session. Please log in or request a fresh verification email.')} /><Link to="/verify-email" className="text-brand font-bold">Resend verification email</Link></div>}
    </AuthShell>
  );
}
