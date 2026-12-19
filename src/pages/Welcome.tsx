import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { sanitizeNextPath } from '../lib/pure';

export default function Welcome() {
  const { user, completeWelcome } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = sanitizeNextPath(params.get('next'), '/app');
  const metadata = user?.user_metadata ?? {};
  const initialName = useMemo(() => {
    const full = typeof metadata.full_name === 'string' ? metadata.full_name.trim() : '';
    const display = typeof metadata.name === 'string' ? metadata.name.trim() : '';
    return full || display || user?.email?.split('@')[0] || '';
  }, [metadata.full_name, metadata.name, user?.email]);
  const [fullName, setFullName] = useState(initialName);
  const [companyName, setCompanyName] = useState(typeof metadata.company_name === 'string' ? metadata.company_name : '');
  const [industry, setIndustry] = useState(typeof metadata.industry === 'string' ? metadata.industry : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [leaving, setLeaving] = useState(false);

  const proceed = async () => {
    if (saving || leaving) return;
    setSaving(true);
    setError('');
    const result = await completeWelcome({ fullName, companyName, industry });
    setSaving(false);
    if (result.error) { setError(result.error); return; }
    if (user?.id) {
      try { window.localStorage.setItem(`promora:welcome-seen:${user.id}`, 'true'); } catch { /* Auth metadata remains authoritative. */ }
    }
    setLeaving(true);
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 420;
    window.setTimeout(() => navigate(next, { replace: true }), delay);
  };

  return (
    <main className={`welcome-screen relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-[#050506] px-5 py-10 text-center text-white ${leaving ? 'welcome-screen--exit' : ''}`}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_38%,rgba(200,16,46,.32),transparent_58%)]" />
      <section className="welcome-content relative z-10 w-full max-w-3xl">
        <div className="mx-auto mb-3 flex h-44 max-w-sm items-center justify-center sm:h-56">
          <img src="/robot-hero.png" alt="PROMORA robot" className="h-full w-full object-contain drop-shadow-[0_18px_48px_rgba(255,23,56,.32)]" />
        </div>
        <p className="mb-2 inline-flex items-center gap-2 rounded-full border border-[#FF1738]/30 bg-[#FF1738]/10 px-4 py-2 text-xs font-bold uppercase tracking-[.22em] text-[#ff7189]"><Sparkles size={14} /> Your AI growth partner</p>
        <h1 className="font-display text-4xl font-bold sm:text-5xl">Hello, <span className="text-[#FF536F]">{initialName || 'there'}!</span></h1>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-white/65 sm:text-base">Welcome to PROMORA. Let’s set up the basics of your profile. You can complete or change these details later.</p>
        <div className="mx-auto mt-6 grid max-w-xl gap-3 text-left sm:grid-cols-2">
          <label className="text-sm text-white/75 sm:col-span-2">Your name
            <input value={fullName} onChange={e => setFullName(e.target.value)} autoComplete="name" className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-white outline-none focus:border-[#FF536F]" placeholder="Your name" />
          </label>
          <label className="text-sm text-white/75">Company / brand (optional)
            <input value={companyName} onChange={e => setCompanyName(e.target.value)} autoComplete="organization" className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-white outline-none focus:border-[#FF536F]" placeholder="Company name" />
          </label>
          <label className="text-sm text-white/75">Industry (optional)
            <select value={industry} onChange={e => setIndustry(e.target.value)} className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#111114] px-4 py-3 text-white outline-none focus:border-[#FF536F]">
              <option value="">Choose later</option><option>Agency</option><option>Creator</option><option>E-commerce</option><option>Education</option><option>Healthcare</option><option>Professional services</option><option>Other</option>
            </select>
          </label>
        </div>
        {error && <p role="alert" className="mt-4 text-sm text-red-300">{error}</p>}
        <button type="button" onClick={proceed} disabled={saving || leaving} aria-busy={saving || leaving} className="mx-auto mt-6 inline-flex min-h-14 w-full max-w-xl items-center justify-center gap-3 rounded-xl bg-[#FF1738] px-8 py-4 text-sm font-bold text-white shadow-[0_0_34px_rgba(255,23,56,.25)] disabled:cursor-wait disabled:opacity-70">
          {saving ? 'Saving profile…' : leaving ? 'Opening dashboard…' : 'Continue to Dashboard'} <ArrowRight size={18} />
        </button>
        <p className="mt-4 text-xs text-white/35">PROMORA · Intelligence · Automation · Growth</p>
      </section>
    </main>
  );
}
