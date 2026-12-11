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

function authErrorMessage(error: string) {
  const message = error.toLowerCase();
  if (message.includes('email rate limit exceeded') || (message.includes('rate limit') && message.includes('email')) || message.includes('too many requests')) {
    return 'Supabase is temporarily limiting verification emails. Please wait before retrying. If this continues, configure a custom SMTP provider and review the Supabase Auth email limits.';
  }
  return error;
}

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
    if (!emailOk(email)) return f.setError('Please enter a valid email address.');
    if (pw.length < 6) return f.setError('Password must be at least 6 characters.');
    f.setError(''); f.setBusy(true);
    const { error } = await auth.signIn(email, pw);
    f.setBusy(false);
    if (error) return f.setError(error);
    navigate(next, { replace: true });
  };
  const google = async () => { const { error } = await auth.signInWithGoogle(next); if (error) f.setError(error); };
  const apple = async () => { const { error } = await auth.signInWithApple(next); if (error) f.setError(error); };
  return (
    <AuthShell title="Welcome back" sub="Log in to your workspace and let your AI agent get back to work." foot={<>New to PROMORA? <Link to="/signup" className="text-brand font-bold">Create an account</Link></>}>
      <ErrBox error={f.error} />
      <div className="grid gap-3"><button type="button" onClick={google} className="btn-ghost w-full py-3 text-sm flex items-center justify-center gap-2"><Chrome size={17} /> Continue with Google</button><button type="button" onClick={apple} className="btn-ghost w-full py-3 text-sm flex items-center justify-center gap-2"><Apple size={17} /> Continue with Apple</button></div>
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
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!emailOk(email)) return f.setError('Please enter a valid email address.');
    if (pw.length < 6) return f.setError('Password must be at least 6 characters.');
    f.setError(''); f.setBusy(true);
    const { error } = await auth.signIn(email, pw);
    f.setBusy(false);
    if (error) return f.setError(error);
    navigate('/admin', { replace: true });
  };
  return (
    <AuthShell title="Administrator access" sub="Sign in with your authorised PROMORA platform administrator account." foot={<>Need an Admin account? <Link to="/admin/create-account" className="text-brand font-bold">Create Account</Link><br />Client account? <Link to="/login" className="text-brand font-bold">Client login</Link></>}>
      <ErrBox error={f.error} />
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
    if (name.trim().length < 2) return f.setError('Please enter your full name.');
    if (!emailOk(email)) return f.setError('Please enter a valid email address.');
    if (pw.length < 8) return f.setError('Password must be at least 8 characters.');
    if (!agree) return f.setError('Please accept the Terms of Service to continue.');
    f.setError(''); f.setBusy(true);
    const { error, needsEmailConfirm } = await auth.signUp(name.trim(), email, pw);
    f.setBusy(false);
    if (error) return f.setError(authErrorMessage(error));
    if (needsEmailConfirm) { navigate(`/verify-email?sentAt=${Date.now()}`, { replace: true, state: { email } }); return; }
    navigate(next, { replace: true });
  };
  const google = async () => { const { error } = await auth.signInWithGoogle(next); if (error) f.setError(error); };
  const apple = async () => { const { error } = await auth.signInWithApple(next); if (error) f.setError(error); };
  return (
    <AuthShell title="Create your workspace" sub="Start free — basic AI content workspace, calendar and scheduling included. No card required." foot={<>Already have an account? <Link to="/login" className="text-brand font-bold">Log in</Link></>}>
      <ErrBox error={f.error} /><NoticeBox notice={f.notice} />
      <div className="grid gap-3"><button type="button" onClick={google} className="btn-ghost w-full py-3 text-sm flex items-center justify-center gap-2"><Chrome size={17} /> Continue with Google</button><button type="button" onClick={apple} className="btn-ghost w-full py-3 text-sm flex items-center justify-center gap-2"><Apple size={17} /> Continue with Apple</button></div>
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

export function AdminSignup() {
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [invite, setInvite] = useState('');
  const f = useFormState(); const auth = useAuth(); const navigate = useNavigate();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return f.setError('Please enter your full name.');
    if (!emailOk(email)) return f.setError('Please enter a valid email address.');
    if (pw.length < 8) return f.setError('Password must be at least 8 characters.');
    if (!/^[a-f0-9]{64}$/i.test(invite.trim())) return f.setError('Enter a valid one-time invitation from a PROMORA platform administrator.');
    f.setError(''); f.setBusy(true);
    const { error, needsEmailConfirm } = await auth.signUp(name.trim(), email, pw, invite.trim());
    f.setBusy(false);
    if (error) return f.setError(authErrorMessage(error));
    if (needsEmailConfirm) navigate(`/verify-email?admin=1&sentAt=${Date.now()}`, { replace: true, state: { email } });
    else navigate('/admin/login?invited=1', { replace: true });
  };
  return (
    <AuthShell title="Create an Admin account" sub="Create an account using the email-bound, one-time invitation issued by an existing platform administrator." foot={<>Already invited? <Link to="/admin/login" className="text-brand font-bold">Log in to Admin</Link></>}>
      <ErrBox error={f.error} />
      <div className="panel p-4 mb-5 text-sm muted">Admin access is never granted by public registration. Your invite is validated server-side and only applied after email verification.</div>
      <form onSubmit={submit} noValidate className="space-y-4">
        <label className="block"><span className="label">Name</span><input className="input" value={name} onChange={e => setName(e.target.value)} autoComplete="name" /></label>
        <label className="block"><span className="label">Email</span><input type="email" className="input" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></label>
        <label className="block"><span className="label">Password</span><PasswordField value={pw} onChange={setPw} autoComplete="new-password" /><span className="block text-xs muted mt-1.5">At least 8 characters.</span></label>
        <label className="block"><span className="label">One-time Admin invitation</span><input className="input font-mono" value={invite} onChange={e => setInvite(e.target.value)} autoComplete="off" /></label>
        <button disabled={f.busy} className="btn-gold w-full py-3.5 text-sm flex items-center justify-center gap-2 disabled:opacity-60">{f.busy && <Loader2 size={17} className="animate-spin" />} Create Admin Account</button>
      </form>
    </AuthShell>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState(''); const f = useFormState();
  const auth = useAuth();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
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
  const [params, setParams] = useSearchParams();
  const sentAt = Number(params.get('sentAt'));
  const location = useLocation();
  const [email, setEmail] = useState(typeof location.state?.email === 'string' ? location.state.email : '');
  const [cooldown, setCooldown] = useState(() => Number.isFinite(sentAt) && sentAt > 0 ? Math.max(0, Math.ceil((sentAt + 60_000 - Date.now()) / 1000)) : 0);
  const f = useFormState();
  const auth = useAuth();
  const navigate = useNavigate();
  const adminVerification = params.get('admin') === '1';
  useEffect(() => {
    if (adminVerification && auth.session && !auth.loading && !auth.roleLoading && auth.role === 'admin') {
      navigate('/admin', { replace: true });
    }
  }, [adminVerification, auth.session, auth.loading, auth.roleLoading, auth.role, navigate]);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);
  const resend = async () => {
    if (cooldown > 0 || f.busy) return;
    if (!emailOk(email)) return f.setError('Enter the email you signed up with, then resend.');
    f.setError(''); f.setBusy(true);
    const { error } = await auth.resendVerification(email);
    f.setBusy(false);
    const nextSentAt = Date.now();
    setCooldown(60);
    setParams(current => { const next = new URLSearchParams(current); next.delete('email'); next.set('sentAt', String(nextSentAt)); return next; }, { replace: true });
    if (error) return f.setError(authErrorMessage(error));
    f.setNotice('A new verification email has been requested. Check your inbox (and spam folder).');
  };
  return (
    <AuthShell title="Verify your email" sub={adminVerification ? 'Verify the address that received your one-time Admin invitation. The server validates and consumes the invitation only after verification.' : 'We sent a confirmation link to your inbox. Verify to activate your workspace — the link expires for your security.'} foot={<Link to={adminVerification ? '/admin/login' : '/login'} className="text-brand font-bold">Go to {adminVerification ? 'Admin ' : ''}log in</Link>}>
      <ErrBox error={f.error} /><NoticeBox notice={f.notice} />
      <div className="panel p-6 text-center mb-5">
        <span className="mx-auto w-12 h-12 rounded-xl border border-brand/30 bg-brand/10 text-brand flex items-center justify-center mb-4"><Mail size={24} /></span>
        <p className="muted text-sm leading-relaxed">Check your inbox for the PROMORA verification email. {adminVerification ? 'Your invitation is email-bound, single-use, expires in 24 hours, and only grants the Admin role after the database verifies your address.' : 'After verification, return here to log in.'}</p>
      </div>
      <label className="block mb-4"><span className="label">Email to re-verify</span>
        <span className="relative block"><Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 muted" /><input type="email" className="input !pl-10" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@business.com" /></span></label>
      <button disabled={f.busy || cooldown > 0} className="btn-gold w-full py-3.5 text-sm flex items-center justify-center gap-2 disabled:opacity-60" onClick={resend}>{f.busy ? <Loader2 size={17} className="animate-spin" /> : null} {cooldown > 0 ? `Resend available in ${cooldown}s` : "Resend verification email"}</button>
    </AuthShell>
  );
}
