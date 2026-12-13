import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Bot, Sparkles } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { sanitizeNextPath } from '../lib/pure';

export default function Welcome() {
  const { user, completeWelcome } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = sanitizeNextPath(params.get('next'));
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState('');
  const name = useMemo(() => {
    const metadata = user?.user_metadata ?? {};
    const fullName = typeof metadata.full_name === 'string' ? metadata.full_name.trim() : '';
    const displayName = typeof metadata.name === 'string' ? metadata.name.trim() : '';
    return fullName || displayName || user?.email?.split('@')[0] || 'there';
  }, [user]);

  const proceed = async () => {
    if (saving || leaving) return;
    setSaving(true);
    const result = await completeWelcome();
    setSaving(false);
    if (result.error) {
      setError('Could not save your welcome status. Please try again.');
      return;
    }
    setLeaving(true);
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350;
    window.setTimeout(() => navigate(next, { replace: true }), delay);
  };

  return (
    <main className={`relative isolate flex min-h-screen items-center justify-center overflow-hidden px-5 py-12 text-center text-white ${leaving ? 'welcome-exit' : ''}`} style={{ background: 'radial-gradient(ellipse at 50% 38%, rgba(255,23,56,.2), transparent 48%), #050506' }}>
      <section className="relative z-10 w-full max-w-2xl">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#FF1738]/35 bg-[#FF1738]/10 px-4 py-2 text-xs font-bold tracking-[.2em] text-[#FF8296]"><Sparkles size={14} /> YOUR AI ASSISTANT</div>
        <div className="relative mx-auto mt-8 flex h-52 w-52 items-center justify-center rounded-full border border-[#FF1738]/25 bg-[#FF1738]/[.07] shadow-[0_0_90px_rgba(255,23,56,.16)] sm:h-60 sm:w-60">
          <div className="absolute inset-5 rounded-full border border-white/10" />
          <Bot size={112} strokeWidth={1.15} className="text-[#FF6B84] drop-shadow-[0_0_22px_rgba(255,23,56,.45)]" />
        </div>
        <p className="mt-7 text-sm font-semibold tracking-[.16em] text-[#FF6B84]">MEET YOUR AI COMPANION</p>
        <h1 className="mt-3 text-4xl font-bold sm:text-6xl">Hello, <span className="text-[#FF6B84]">{name}!</span></h1>
        <h2 className="mt-3 text-2xl font-semibold sm:text-3xl">Welcome to PROMORA AI</h2>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-white/65 sm:text-base">Your workspace is ready. Create content, organize campaigns, and keep your social media work in one place. Let’s get started.</p>
        {error && <p role="alert" className="mt-4 text-sm text-red-300">{error}</p>}
        <button type="button" onClick={() => { void proceed(); }} disabled={saving || leaving} aria-busy={saving || leaving} className="mx-auto mt-8 inline-flex min-h-14 w-full max-w-sm items-center justify-center gap-3 rounded-xl bg-[#FF1738] px-8 py-4 text-sm font-bold tracking-wide text-white shadow-[0_10px_35px_rgba(255,23,56,.22)] transition hover:bg-[#d90f2e] disabled:cursor-wait disabled:opacity-70">
          {saving ? 'Saving…' : leaving ? 'Opening dashboard…' : 'Continue to Dashboard'} <ArrowRight size={18} />
        </button>
        <p className="mt-5 text-xs tracking-wider text-white/35">YOUR IDEAS. OUR INTELLIGENCE. LIMITLESS GROWTH.</p>
      </section>
      <style>{'@keyframes welcomeExit { to { opacity: 0; transform: translateY(-8px) } } .welcome-exit { animation: welcomeExit .35s ease forwards } @media(prefers-reduced-motion:reduce){.welcome-exit{animation:none!important}}'}</style>
    </main>
  );
}
