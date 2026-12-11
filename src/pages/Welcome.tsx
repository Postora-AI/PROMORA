import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { sanitizeNextPath } from '../lib/pure';

export default function Welcome() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = sanitizeNextPath(params.get('next'), '/app');
  const name = useMemo(() => {
    const metadata = user?.user_metadata ?? {};
    const fullName = typeof metadata.full_name === 'string' ? metadata.full_name.trim() : '';
    const displayName = typeof metadata.name === 'string' ? metadata.name.trim() : '';
    return fullName || displayName || user?.email?.split('@')[0] || 'there';
  }, [user]);

  return (
    <main className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-[#050506] px-5 py-12 text-center text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_38%,rgba(200,16,46,.32),transparent_58%)]" />
      <section className="relative z-10 w-full max-w-3xl">
        <div className="mx-auto mb-7 flex h-64 max-w-xl items-center justify-center sm:h-80">
          <img src="/robot-hero.png" alt="PROMORA robot" className="h-full w-full object-contain drop-shadow-[0_18px_48px_rgba(255,23,56,.32)]" />
        </div>
        <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#FF1738]/30 bg-[#FF1738]/10 px-4 py-2 text-xs font-bold uppercase tracking-[.22em] text-[#ff7189]"><Sparkles size={14} /> Your AI growth partner</p>
        <h1 className="font-display text-4xl font-bold sm:text-6xl">Hello, <span className="text-[#FF536F]">{name}</span></h1>
        <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-white/65 sm:text-lg">Welcome to PROMORA. Your workspace is ready. Let’s create something remarkable.</p>
        <button type="button" onClick={() => navigate(next, { replace: true })} className="mt-9 inline-flex items-center justify-center gap-3 rounded-2xl bg-[#FF1738] px-8 py-4 text-base font-bold text-white shadow-[0_0_34px_rgba(255,23,56,.32)] transition hover:-translate-y-0.5 hover:bg-[#e81432] focus:outline-none focus:ring-2 focus:ring-[#ff7189] focus:ring-offset-2 focus:ring-offset-[#050506]">
          Continue to Dashboard <ArrowRight size={19} />
        </button>
        <p className="mt-5 text-xs text-white/35">PROMORA · Intelligence · Automation · Growth</p>
      </section>
    </main>
  );
}
