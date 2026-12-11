import { Link } from 'react-router-dom';
import { X, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';

export function Logo({ size = 40, withWord = true, variant = 'gold' }: { size?: number; withWord?: boolean; variant?: 'gold' | 'red' }) {
  const accent = variant === 'red' ? '#FF1738' : '#FF1738';
  return (
    <span className="inline-flex items-center gap-3 shrink-0">
      <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="PROMORA logo" className="shrink-0">
        <rect width="64" height="64" rx="14" fill="#0B0B0C" stroke={variant === 'red' ? 'rgba(255,23,56,.55)' : 'rgba(255,23,56,.4)'} strokeWidth="1.5" />
        <path d="M22 50V14h13.5c7.7 0 13 4.6 13 11.4 0 6.7-5.3 11.1-13 11.1H29V50h-7zm7-19.6h6.2c3.6 0 6-1.9 6-5 0-3.2-2.4-5.2-6-5.2H29v10.2z" fill={accent} />
        <path d="M48 14 42.5 23" stroke={accent} strokeWidth="1.4" />
        <circle cx="48" cy="14" r="2.8" fill={accent} /><circle cx="42.5" cy="23" r="1.8" fill={accent} />
      </svg>
      {withWord && (
        <span className="leading-none">
          <span className="block font-display text-lg font-bold tracking-[.14em]" style={{ color: variant === 'red' ? '#FFFFFF' : 'var(--text)' }}>PROMORA</span>
          <span className="block whitespace-normal xl:whitespace-nowrap text-[.55rem] tracking-[.3em] font-semibold mt-1" style={{ color: variant === 'red' ? '#A6A0A4' : 'var(--muted)' }}>INTELLIGENCE · AUTOMATION · GROWTH</span>
        </span>
      )}
    </span>
  );
}

export function DemoBadge() {
  return <span className="inline-flex items-center gap-1 text-[.65rem] font-bold tracking-widest uppercase px-2.5 py-1 rounded-full border border-brand/40 text-brand bg-brand/10"><Sparkles size={11} /> Demo data</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    published: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    scheduled: 'bg-[#1A0A10] text-[#FF8FA3] border-brand/30',
    draft: 'bg-white/5 text-zinc-300 border-white/15',
    'pending-approval': 'bg-brand/15 text-brand border-brand/40',
    failed: 'bg-[#521D2A]/60 text-red-200 border-red-300/30',
    Running: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    Paused: 'bg-white/5 text-zinc-300 border-white/15',
    Planning: 'bg-brand/15 text-brand border-brand/40',
    Completed: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    'Needs attention': 'bg-[#521D2A]/60 text-red-200 border-red-300/30',
    ready: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    running: 'bg-brand/15 text-brand border-brand/40',
    pending: 'bg-white/5 text-zinc-300 border-white/15',
  };
  const label = status === 'pending-approval' ? 'Pending approval' : status;
  return <span className={`inline-flex px-2.5 py-1 rounded-full text-[.7rem] font-bold border capitalize ${map[status] || map.draft}`}>{label}</span>;
}

/** Premium loading placeholder (shimmering dark-glass blocks). */
export function Skeleton({ lines = 3, className = '' }: { lines?: number; className?: string }) {
  return (
    <div className={`space-y-3 ${className}`} aria-hidden="true">
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="skeleton h-4" style={{ width: `${100 - i * 18}%` }} />
      ))}
    </div>
  );
}

export function PageHead({ eyebrow, title, sub, children }: { eyebrow: string; title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-7 fade-up">
      <div className="max-w-2xl">
        <p className="eyebrow mb-2">{eyebrow}</p>
        <h1 className="font-display text-3xl md:text-4xl font-bold leading-tight">{title}</h1>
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
      <div className="relative panel w-full sm:max-w-lg max-h-[92vh] overflow-y-auto p-6 modal-pop rounded-b-none sm:rounded-b-[12px]">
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
      <div className="mx-auto w-14 h-14 rounded-xl gold-grad flex items-center justify-center text-white mb-4">{icon}</div>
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
    <div className="panel-gold p-5 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[.72rem] font-bold tracking-widest uppercase muted">{label}</p>
          <p className="font-display text-3xl font-bold mt-2">{value}</p>
          {sub && <p className="text-xs muted mt-1.5">{sub}</p>}
        </div>
        <span className="w-11 h-11 rounded-xl bg-brand/12 border border-brand/25 text-brand flex items-center justify-center shrink-0">{icon}</span>
      </div>
    </div>
  );
}
