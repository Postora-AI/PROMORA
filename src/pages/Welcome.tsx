import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { sanitizeNextPath } from '../lib/pure';

const WELCOME_KEY = 'promora:welcome-seen:';
const welcomeSeenInMemory = new Set<string>();
export function hasSeenWelcome(userId: string): boolean {
  if (welcomeSeenInMemory.has(userId)) return true;
  for (const storageName of ['localStorage', 'sessionStorage'] as const) {
    try {
      const seen = window[storageName].getItem(WELCOME_KEY + userId) === 'true';
      if (seen) welcomeSeenInMemory.add(userId);
      if (seen) return true;
    } catch { /* Access to this storage may be blocked; try the next one. */ }
  }
  return false;
}
export function markWelcomeSeen(userId: string): void {
  welcomeSeenInMemory.add(userId);
  for (const storageName of ['localStorage', 'sessionStorage'] as const) {
    try { window[storageName].setItem(WELCOME_KEY + userId, 'true'); return; } catch { /* Access to this storage may be blocked; try the next one. */ }
  }
}
export default function Welcome() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = sanitizeNextPath(params.get('next'), '/app');
  const [leaving, setLeaving] = useState(false);
  const name = useMemo(() => {
    const meta = user?.user_metadata ?? {};
    const full = typeof meta.full_name === 'string' ? meta.full_name.trim() : '';
    const display = typeof meta.name === 'string' ? meta.name.trim() : '';
    return full || display || user?.email?.split('@')[0] || 'there';
  }, [user]);
  const proceed = () => {
    if (leaving) return;
    if (user?.id) markWelcomeSeen(user.id);
    setLeaving(true);
    window.setTimeout(() => navigate(next, { replace: true }), 420);
  };
  return (
    <main className={`welcome-screen relative isolate flex min-h-screen items-center justify-center overflow-hidden px-5 py-12 text-center text-white ${leaving ? 'welcome-screen--exit' : ''}`} style={{ background: 'radial-gradient(ellipse at 50% 38%, rgba(125,12,34,.32), transparent 48%), #050506' }}>
      <section className="welcome-content relative z-10 w-full max-w-3xl fade-up">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#FF1738]/35 bg-[#FF1738]/10 px-4 py-2 text-xs font-bold tracking-[.2em] text-[#FF8296]"><Sparkles size={14} /> YOUR AI ASSISTANT</div>
        <div className="relative mx-auto mt-5 h-[260px] w-full max-w-[440px] sm:h-[330px]">
          <div className="absolute left-1/2 top-2/3 h-36 w-64 -translate-x-1/2 rounded-full bg-red-600/20 blur-3xl" />
          <img src="/robot-hero.png" alt="PROMORA, your friendly AI assistant robot" className="relative z-10 h-full w-full object-contain drop-shadow-[0_18px_38px_rgba(255,23,56,.24)]" style={{ animation: 'promoraWelcomeFloat 4.8s ease-in-out infinite' }} />
        </div>
        <p className="mt-2 text-sm font-semibold tracking-[.16em] text-[#FF6B84]">MEET YOUR AI COMPANION</p>
        <h1 className="mt-3 font-display text-4xl font-bold sm:text-6xl">Hello, <span className="lp-grad-text">{name}!</span></h1>
        <h2 className="mt-3 font-display text-2xl font-semibold sm:text-3xl">Welcome to PROMORA AI</h2>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-white/65 sm:text-base">I’m PROMORA, your personal AI assistant. I’m excited to have you here. Let’s create amazing content, simplify your workflow, and grow together.</p>
        <button type="button" onClick={proceed} disabled={leaving} aria-busy={leaving} className="lp-btn-red mx-auto mt-8 inline-flex min-h-14 w-full max-w-sm items-center justify-center gap-3 px-8 py-4 text-sm tracking-wide disabled:cursor-wait disabled:opacity-80">{leaving ? 'Opening PROMORA…' : 'Continue to PROMORA'} <ArrowRight size={18} /></button>
        <p className="mt-5 text-xs tracking-wider text-white/35">YOUR IDEAS. OUR INTELLIGENCE. LIMITLESS GROWTH.</p>
      </section>
      <style>{'@keyframes promoraWelcomeFloat { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-9px) } } @media (prefers-reduced-motion: reduce) { img[alt*=PROMORA] { animation: none !important } }'}</style>
    </main>
  );
}
