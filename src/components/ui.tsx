import { Link } from 'react-router-dom';
import { X, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';

export function Logo({ size = 40, withWord = true }: { size?: number; withWord?: boolean }) {
  return (
    <span className="inline-flex items-center gap-3 shrink-0">
      <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="PROMORA logo" className="shrink-0">
        <defs>
          <linearGradient id="lg-p" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#F1DCA8" /><stop offset=".5" stopColor="#D6B56D" /><stop offset="1" stopColor="#9A7B3F" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="15" fill="#08090C" stroke="rgba(214,181,109,.45)" />
        <path d="M22 50V14h13.5c7.7 0 13 4.6 13 11.4 0 6.7-5.3 11.1-13 11.1H29V50h-7zm7-19.6h6.2c3.6 0 6-1.9 6-5 0-3.2-2.4-5.2-6-5.2H29v10.2z" fill="url(#lg-p)" />
        <g stroke="#D6B56D" strokeWidth="1.1" opacity=".85">
          <path d="M48 14 42 24M48 14h-8" fill="none" />
        </g>
        <circle cx="48" cy="14" r="3" fill="url(#lg-p)" /><circle cx="42" cy="24" r="2" fill="#D6B56D" /><circle cx="16" cy="50" r="2.4" fill="#521D2A" />
      </svg>
      {withWord && (
        <span className="leading-none">
          <span className="block font-display text-[1.35rem] font-bold tracking-[.18em]" style={{ color: 'var(--text)' }}>PROMORA</span>
          <span className="block text-[.55rem] tracking-[.32em] font-bold text-gold mt-1">INTELLIGENCE · AUTOMATION · GROWTH</span>
        </span>
      )}
    </span>
  );
}

export function DemoBadge() {
  return <span className="inline-flex items-center gap-1 text-[.65rem] font-bold tracking-widest uppercase px-2.5 py-1 rounded-full border border-gold/40 text-gold bg-gold/10"><Sparkles size={11} /> Demo data</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    published: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    scheduled: 'bg-[#101D36] text-sky-200 border-sky-400/30',
    draft: 'bg-white/5 text-zinc-300 border-white/15',
    'pending-approval': 'bg-gold/15 text-gold border-gold/40',
    failed: 'bg-[#521D2A]/60 text-red-200 border-red-300/30',
    Running: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    Paused: 'bg-white/5 text-zinc-300 border-white/15',
    Planning: 'bg-gold/15 text-gold border-gold/40',
    Completed: 'bg-[#101D36] text-sky-200 border-sky-400/30',
    'Needs attention': 'bg-[#521D2A]/60 text-red-200 border-red-300/30',
  };
  const label = status === 'pending-approval' ? 'Pending approval' : status;
  return <span className={`inline-flex px-2.5 py-1 rounded-full text-[.7rem] font-bold border capitalize ${map[status] || map.draft}`}>{label}</span>;
}

export function PageHead({ eyebrow, title, sub, children }: { eyebrow: string; title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-7 fade-up">
      <div className="max-w-2xl">
        <p className="eyebrow mb-2">{eyebrow}</p>
        <h1 className="font-display text-4xl md:text-5xl font-bold leading-tight">{title}</h1>
        {sub && <p className="muted mt-3 text-[.98rem] leading-relaxed">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="Close dialog" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative panel w-full sm:max-w-lg max-h-[92vh] overflow-y-auto p-6 fade-up rounded-b-none sm:rounded-b-[20px]">
        <div className="flex items-start justify-between gap-4 mb-4">
          <h3 className="font-display text-2xl font-bold">{title}</h3>
          <button onClick={onClose} aria-label="Close" className="btn-ghost p-2 !rounded-lg shrink-0"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="panel p-10 text-center">
      <div className="mx-auto w-14 h-14 rounded-2xl gold-grad flex items-center justify-center text-obsidian mb-4">{icon}</div>
      <h3 className="font-display text-2xl font-bold mb-2">{title}</h3>
      <p className="muted max-w-md mx-auto text-sm leading-relaxed">{body}</p>
      {action && <div className="mt-5 flex justify-center gap-2 flex-wrap">{action}</div>}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block"><span className="label">{label}</span>{children}{hint && <span className="block text-xs muted mt-1.5">{hint}</span>}</label>;
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={`w-12 h-7 rounded-full p-1 transition shrink-0 ${on ? 'gold-grad' : 'bg-white/10 border border-white/15'}`}>
      <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
    </button>
  );
}

export function GoldLink({ to, children, className = '' }: { to: string; children: ReactNode; className?: string }) {
  return <Link to={to} className={`btn-gold inline-flex items-center justify-center gap-2 px-6 py-3 text-sm ${className}`}>{children}</Link>;
}
export function GhostLink({ to, children, className = '' }: { to: string; children: ReactNode; className?: string }) {
  return <Link to={to} className={`btn-ghost inline-flex items-center justify-center gap-2 px-6 py-3 text-sm ${className}`}>{children}</Link>;
}

export function StatCard({ label, value, sub, icon }: { label: string; value: string; sub?: string; icon: ReactNode }) {
  return (
    <div className="panel-gold p-5 hover:-translate-y-0.5 transition-transform">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[.72rem] font-bold tracking-widest uppercase muted">{label}</p>
          <p className="font-display text-4xl font-bold mt-2">{value}</p>
          {sub && <p className="text-xs muted mt-1.5">{sub}</p>}
        </div>
        <span className="w-11 h-11 rounded-xl bg-gold/12 border border-gold/25 text-gold flex items-center justify-center shrink-0">{icon}</span>
      </div>
    </div>
  );
}
