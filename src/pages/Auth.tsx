import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail, User, Loader2, AlertTriangle, ArrowRight, ShieldCheck, CheckCircle2, Chrome } from 'lucide-react';
import { Logo } from '../components/ui';
import { supabaseAuth, supabaseConfigured, config } from '../lib/supabase';
import { useStore } from '../lib/store';

function AuthShell({ title, sub, children, foot }: { title: string; sub: string; children: ReactNode; foot: ReactNode }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-[1.05fr_1fr]" style={{ background: 'var(--bg)' }}>
      <aside className="hidden lg:flex flex-col justify-between p-12 relative overflow-hidden" style={{ background: 'linear-gradient(160deg,#08090C,#101D36 60%,#521D2A)' }}>
        <div className="absolute inset-0 pattern opacity-25" aria-hidden />
        <Link to="/" className="relative"><Logo /></Link>
        <div className="relative">
          <h2 className="font-display text-5xl font-bold leading-tight text-white">Your Social Media.<br /><span className="gold-text italic">Your AI. Your Growth.</span></h2>
          <p className="text-white/60 mt-5 max-w-md leading-relaxed">Brief your AI agent once — it plans, creates, schedules and publishes a month of content for Facebook and Instagram.</p>
          <ul className="mt-8 space-y-3 text-sm text-white/80">
            {['Autonomous AI Agent workspace', 'Content, image & video studios', 'Automatic or approval-first publishing'].map(s => (
              <li key={s} className="flex gap-3"><CheckCircle2 size={17} className="text-gold shrink-0 mt-0.5" />{s}</li>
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
  return (
    <div role="alert" className="rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3.5 text-sm mb-5 flex gap-3">
      <AlertTriangle size={18} className="text-gold shrink-0 mt-0.5" />
      <div>
        <p className="font-semibold">Authentication backend not configured</p>
        <p className="muted text-[.82rem] mt-1 leading-relaxed">Set <code className="text-gold">VITE_SUPABASE_URL</code> and <code className="text-gold">VITE_SUPABASE_ANON_KEY</code> to enable real accounts. Until then, explore the clearly-labelled demo workspace instead — no fake sign-in.</p>
        <Link to="/app" className="inline-flex items-center gap-1.5 text-gold font-bold text-sm mt-2.5">Open demo workspace <ArrowRight size={14} /></Link>
      </div>
    </div>
  );
}

function PasswordField({ value, onChange, placeholder = '••••••••', autoComplete }: { value: string; onChange: (v: string) => void; placeholder?: string; autoComplete?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 muted" />
      <input type={show ? 'text' : 'password'} className="input !pl-10 !pr-11" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} aria-label="Password" />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 muted hover:text-gold">{show ? <EyeOff size={17} /> : <Eye size={17} />}</button>
    </div>
  );
}

const emailOk = (e: string) => /^\S+@\S+\.\S+$/.test(e);

function useAuthFlow() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();
  const { toast } = useStore();
  const run = async (fn: () => Promise<void>, successMsg: string, goTo?: string) => {
    setError(''); setNotice('');
    if (!supabaseConfigured) { setError('BACKEND'); return; }
    setBusy(true);
    try { await fn(); toast(successMsg); if (goTo) navigate(goTo); }
    catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.'); }
    finally { setBusy(false); }
  };
  const google = () => {
    if (!supabaseConfigured) { setError('BACKEND'); return; }
    const redirect = encodeURIComponent(config.siteUrl + '/app');
    window.location.href = `${(import.meta.env.VITE_SUPABASE_URL as string).replace(/\/$/, '')}/auth/v1/authorize?provider=google&redirect_to=${redirect}`;
  };
  return { busy, error, notice, setError, setNotice, run, google, toast };
}

function GoogleBtn({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="btn-ghost w-full py-3 text-sm flex items-center justify-center gap-2.5">
      <Chrome size={17} className="text-gold" /> Continue with Google
    </button>
  );
}
function ErrBox({ error }: { error: string }) {
  if (!error) return null;
  if (error === 'BACKEND') return <BackendNotice />;
  return <p role="alert" className="text-sm text-red-200 bg-burgundy/50 border border-red-300/30 rounded-xl px-4 py-3 mb-5">{error}</p>;
}
const Divider = () => <div className="flex items-center gap-3 my-5" aria-hidden><span className="flex-1 h-px bg-white/10" /><span className="text-xs muted font-bold tracking-widest">OR</span><span className="flex-1 h-px bg-white/10" /></div>;

export function Login() {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const a = useAuthFlow();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!emailOk(email)) return a.setError('Please enter a valid email address.');
    if (pw.length < 6) return a.setError('Password must be at least 6 characters.');
    a.run(async () => { await supabaseAuth('token?grant_type=password', { email, password: pw }); }, 'Welcome back to PROMORA.', '/app');
  };
  return (
    <AuthShell title="Welcome back" sub="Log in to your workspace and let your AI agent get back to work." foot={<>New to PROMORA? <Link to="/signup" className="text-gold font-bold">Create an account</Link></>}>
      <ErrBox error={a.error} />
      <GoogleBtn onClick={a.google} /><Divider />
      <form onSubmit={submit} noValidate className="space-y-4">
        <label className="block"><span className="label">Email</span>
          <span className="relative block"><Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 muted" /><input type="email" className="input !pl-10" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@business.com" autoComplete="email" /></span></label>
        <label className="block"><span className="label">Password</span><PasswordField value={pw} onChange={setPw} autoComplete="current-password" /></label>
        <div className="flex justify-end"><Link to="/forgot-password" className="text-sm text-gold font-semibold">Forgot password?</Link></div>
        <button disabled={a.busy} className="btn-gold w-full py-3.5 text-sm flex items-center justify-center gap-2 disabled:opacity-60">{a.busy && <Loader2 size={17} className="animate-spin" />} Log In</button>
      </form>
      <p className="flex items-center justify-center gap-2 text-xs muted mt-5"><ShieldCheck size={14} className="text-gold" /> Secured by Supabase Authentication when configured.</p>
    </AuthShell>
  );
}

export function Signup() {
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [agree, setAgree] = useState(false);
  const a = useAuthFlow();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return a.setError('Please enter your full name.');
    if (!emailOk(email)) return a.setError('Please enter a valid email address.');
    if (pw.length < 8) return a.setError('Password must be at least 8 characters.');
    if (!agree) return a.setError('Please accept the Terms of Service to continue.');
    a.run(async () => {
      const data = await supabaseAuth('signup', { email, password: pw, data: { full_name: name } });
      if (data?.access_token) window.location.href = '/app';
      else a.setNotice('Account created. Please check your inbox to verify your email, then log in.');
    }, 'Account created.');
  };
  return (
    <AuthShell title="Create your workspace" sub="Start free — basic AI content workspace, calendar and scheduling included. No card required." foot={<>Already have an account? <Link to="/login" className="text-gold font-bold">Log in</Link></>}>
      <ErrBox error={a.error} />
      {a.notice && <p role="status" className="text-sm text-emerald-200 bg-emerald-500/10 border border-emerald-400/30 rounded-xl px-4 py-3 mb-5 flex gap-2"><CheckCircle2 size={17} className="shrink-0" />{a.notice}</p>}
      <GoogleBtn onClick={a.google} /><Divider />
      <form onSubmit={submit} noValidate className="space-y-4">
        <label className="block"><span className="label">Full name</span>
          <span className="relative block"><User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 muted" /><input className="input !pl-10" value={name} onChange={e => setName(e.target.value)} placeholder="Your name" autoComplete="name" /></span></label>
        <label className="block"><span className="label">Work email</span>
          <span className="relative block"><Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 muted" /><input type="email" className="input !pl-10" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@business.com" autoComplete="email" /></span></label>
        <label className="block"><span className="label">Password</span><PasswordField value={pw} onChange={setPw} autoComplete="new-password" /><span className="block text-xs muted mt-1.5">At least 8 characters. Use a unique password.</span></label>
        <label className="flex gap-3 text-sm muted leading-relaxed cursor-pointer"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} className="mt-0.5 accent-[#D6B56D] w-4 h-4 shrink-0" />I agree to the <Link to="/terms" className="text-gold font-semibold">Terms of Service</Link> and <Link to="/privacy" className="text-gold font-semibold">Privacy Policy</Link>.</label>
        <button disabled={a.busy} className="btn-gold w-full py-3.5 text-sm flex items-center justify-center gap-2 disabled:opacity-60">{a.busy && <Loader2 size={17} className="animate-spin" />} Create Free Account</button>
      </form>
    </AuthShell>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState(''); const a = useAuthFlow();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!emailOk(email)) return a.setError('Please enter a valid email address.');
    a.run(async () => { await supabaseAuth('recover', { email }); a.setNotice('If an account exists for that email, a reset link is on its way.'); }, 'Reset email sent.');
  };
  return (
    <AuthShell title="Forgot password?" sub="Enter your account email and we’ll send you a secure reset link." foot={<Link to="/login" className="text-gold font-bold">← Back to log in</Link>}>
      <ErrBox error={a.error} />
      {a.notice && <p role="status" className="text-sm text-emerald-200 bg-emerald-500/10 border border-emerald-400/30 rounded-xl px-4 py-3 mb-5 flex gap-2"><CheckCircle2 size={17} className="shrink-0" />{a.notice}</p>}
      <form onSubmit={submit} noValidate className="space-y-4">
        <label className="block"><span className="label">Email</span>
          <span className="relative block"><Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 muted" /><input type="email" className="input !pl-10" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@business.com" autoComplete="email" /></span></label>
        <button disabled={a.busy} className="btn-gold w-full py-3.5 text-sm flex items-center justify-center gap-2 disabled:opacity-60">{a.busy && <Loader2 size={17} className="animate-spin" />} Send Reset Link</button>
      </form>
    </AuthShell>
  );
}

export function ResetPassword() {
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const a = useAuthFlow();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (pw.length < 8) return a.setError('New password must be at least 8 characters.');
    if (pw !== pw2) return a.setError('Passwords do not match.');
    a.run(async () => { await supabaseAuth('user', { password: pw }, 'PUT'); }, 'Password updated. Please log in.', '/login');
  };
  return (
    <AuthShell title="Reset password" sub="Choose a new password for your PROMORA account. This link must have arrived by email." foot={<Link to="/login" className="text-gold font-bold">← Back to log in</Link>}>
      <ErrBox error={a.error} />
      <form onSubmit={submit} noValidate className="space-y-4">
        <label className="block"><span className="label">New password</span><PasswordField value={pw} onChange={setPw} autoComplete="new-password" /></label>
        <label className="block"><span className="label">Confirm new password</span><PasswordField value={pw2} onChange={setPw2} autoComplete="new-password" /></label>
        <button disabled={a.busy} className="btn-gold w-full py-3.5 text-sm flex items-center justify-center gap-2 disabled:opacity-60">{a.busy && <Loader2 size={17} className="animate-spin" />} Update Password</button>
      </form>
    </AuthShell>
  );
}

export function VerifyEmail() {
  const a = useAuthFlow();
  return (
    <AuthShell title="Verify your email" sub="We sent a confirmation link to your inbox. Verify to activate your workspace — the link expires for your security." foot={<Link to="/login" className="text-gold font-bold">Go to log in</Link>}>
      <ErrBox error={a.error} />
      <div className="panel p-6 text-center mb-5">
        <span className="mx-auto w-14 h-14 rounded-2xl gold-grad text-obsidian flex items-center justify-center mb-4"><Mail size={24} /></span>
        <p className="muted text-sm leading-relaxed">Check your inbox (and spam folder) for the PROMORA verification email, then return here to log in.</p>
      </div>
      <button className="btn-gold w-full py-3.5 text-sm" onClick={() => { if (!supabaseConfigured) a.setError('BACKEND'); else a.toast('A new verification email would be sent by the auth service. Configure your mail provider to deliver it.'); }}>Resend verification email</button>
    </AuthShell>
  );
}
