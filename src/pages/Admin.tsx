import { useState, type FormEvent } from 'react';
import { Gauge, Users, Layers, Wallet, CreditCard, Plug2, ScrollText, Inbox, HeartPulse, LifeBuoy, Lock, Download, RefreshCw, Check, X } from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { PageHead, StatCard, DemoBadge, Field, Toggle } from '../components/ui';
import { PLANS } from '../lib/plans';
import { config } from '../lib/supabase';
import { useStore } from '../lib/store';

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[680px]">
          <thead><tr className="border-b" style={{ borderColor: 'var(--line2)' }}>{head.map(h => <th key={h} className="px-5 py-3.5">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i} className="border-b last:border-0 hover:bg-gold/5 transition" style={{ borderColor: 'var(--line2)' }}>
              {r.map((c, j) => <td key={j} className={`px-5 py-3.5 ${j === 0 ? 'font-medium' : 'muted'}`}>{c}</td>)}
            </tr>))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
const axis = { fontSize: 11, fill: '#A7A29A' };
const tip = { background: '#111318', border: '1px solid rgba(201,169,97,.35)', borderRadius: 12, color: '#F7F5F0' };

export function AdminOverview() {
  const { posts, tasks } = useStore();
  const data = [
    { d: 'Mon', users: 12, jobs: 40 }, { d: 'Tue', users: 18, jobs: 52 }, { d: 'Wed', users: 15, jobs: 47 },
    { d: 'Thu', users: 24, jobs: 71 }, { d: 'Fri', users: 29, jobs: 84 }, { d: 'Sat', users: 21, jobs: 63 }, { d: 'Sun', users: 26, jobs: 78 },
  ];
  return (
    <div>
      <PageHead eyebrow="Administration" title="Platform overview" sub="Operational health across workspaces, subscriptions, AI usage and integrations. All figures are demo data.">
        <DemoBadge />
        <span className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-emerald-300 pulse-dot" /> Demo environment</span>
      </PageHead>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        <StatCard label="Total users" value="1,248" sub="+4.2% this month (demo)" icon={<Users size={20} />} />
        <StatCard label="Active workspaces" value="312" sub="Across all plans (demo)" icon={<Layers size={20} />} />
        <StatCard label="AI tasks today" value={String(84 + tasks.length)} sub={`${posts.filter(p => p.status === 'failed').length} failed demo jobs`} icon={<Gauge size={20} />} />
        <StatCard label="MRR" value="TBD" sub="Launch pricing pending" icon={<Wallet size={20} />} />
      </div>
      <div className="grid xl:grid-cols-[1.6fr_1fr] gap-5 items-start">
        <div className="panel p-6">
          <h3 className="font-display text-2xl font-bold mb-1">Activity & jobs</h3>
          <p className="text-xs muted mb-4">New users and automation jobs per day (demo)</p>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
                <XAxis dataKey="d" tick={axis} tickLine={false} axisLine={false} />
                <YAxis tick={axis} tickLine={false} axisLine={false} width={36} />
                <Tooltip contentStyle={tip} />
                <Area type="monotone" dataKey="jobs" name="Jobs" stroke="#C9A961" fill="rgba(201,169,97,.18)" strokeWidth={2.5} />
                <Area type="monotone" dataKey="users" name="New users" stroke="#8FA8D8" fill="rgba(16,29,54,.5)" strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="panel p-6">
          <h3 className="font-display text-2xl font-bold mb-4">System status</h3>
          <ul className="space-y-3.5 text-sm">
            {[['Web application', 'Operational'], ['Database (planned Supabase)', 'Not configured'], ['Meta Graph API', 'Awaiting app credentials'], ['AI provider', 'Awaiting server key'], ['Media storage (R2 planned)', 'Not configured']].map(([s, v]) => (
              <li key={s} className="flex items-center gap-3"><span className={`w-2.5 h-2.5 rounded-full shrink-0 ${v === 'Operational' ? 'bg-emerald-300' : 'bg-gold'}`} /><span className="flex-1">{s}</span><span className={v === 'Operational' ? 'text-emerald-300 font-semibold text-xs' : 'text-gold font-semibold text-xs'}>{v}</span></li>
            ))}
          </ul>
          <p className="text-xs muted mt-5 leading-relaxed">Roles enforced server-side in production: Super Admin, Admin, User, Workspace Owner, Workspace Member. Ordinary users never reach this area.</p>
        </div>
      </div>
    </div>
  );
}

export function AdminUsers() {
  const { toast } = useStore();
  const [rows, setRows] = useState([
    ['demo@promora.example', 'Demo User', 'Workspace Owner', 'Free (demo)', 'Active'],
    ['owner@bistro.example', 'Bistro Owner', 'Workspace Owner', 'Professional', 'Active'],
    ['member@studio.example', 'Studio Member', 'Workspace Member', 'Starter', 'Invited'],
    ['admin@promora.example', 'Platform Admin', 'Admin', '—', 'Active'],
  ]);
  const cycle = (i: number) => setRows(prev => prev.map((r, j) => j === i ? [...r.slice(0, 4), r[4] === 'Active' ? 'Suspended' : 'Active'] : r));
  return (
    <div>
      <PageHead eyebrow="Administration" title="User management" sub="Accounts, roles and access — demo records. Real management runs against Supabase Auth with server-side role checks." />
      <div className="panel overflow-hidden mb-5">
        <div className="overflow-x-auto"><table className="w-full text-sm min-w-[720px]">
          <thead><tr className="border-b" style={{ borderColor: 'var(--line2)' }}>{['Email', 'Name', 'Role', 'Plan', 'Status', 'Action'].map(h => <th key={h} className="px-5 py-3.5">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i} className="border-b last:border-0" style={{ borderColor: 'var(--line2)' }}>
              <td className="px-5 py-3.5 font-medium">{r[0]}</td><td className="px-5 py-3.5 muted">{r[1]}</td><td className="px-5 py-3.5 muted">{r[2]}</td><td className="px-5 py-3.5 muted">{r[3]}</td>
              <td className="px-5 py-3.5"><span className={`text-[.7rem] font-bold px-2.5 py-1 rounded-full border ${r[4] === 'Active' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30' : 'bg-white/5 text-zinc-300 border-white/15'}`}>{r[4]}</span></td>
              <td className="px-5 py-3.5"><button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => { cycle(i); toast(`User ${r[4] === 'Active' ? 'suspended' : 'reactivated'} (demo).`); }}>{r[4] === 'Active' ? 'Suspend' : 'Reactivate'}</button></td>
            </tr>))}
          </tbody>
        </table></div>
      </div>
      <p className="text-xs muted">Role-based access control: Super Admin · Admin · User · Workspace Owner · Workspace Member. Admin routes are never exposed to ordinary users.</p>
    </div>
  );
}

export function AdminWorkspaces() {
  return (
    <div>
      <PageHead eyebrow="Administration" title="Workspaces" sub="Tenant-isolated workspaces with Row Level Security. Demo records below." />
      <Table head={['Workspace', 'Owner', 'Plan', 'Members', 'Connected accounts', 'Status']} rows={[
        ['Demo Bistro', 'demo@promora.example', 'Free (demo)', '1', '0', 'Active'],
        ['Golden Table Restaurant', 'owner@bistro.example', 'Professional', '3', '2', 'Active'],
        ['Atelier Studio', 'hello@atelier.example', 'Business', '8', '5', 'Active'],
        ['City Café', 'team@citycafe.example', 'Starter', '2', '1', 'Trial'],
      ]} />
    </div>
  );
}

export function AdminSubscriptions() {
  const { toast } = useStore();
  return (
    <div>
      <PageHead eyebrow="Administration" title="Subscriptions" sub="Plan state is driven by verified payment webhooks in production — never by client-side claims. Demo records below.">
        <button className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2" onClick={() => toast('Export runs server-side with admin authorisation.')}><Download size={15} /> Export</button>
      </PageHead>
      <Table head={['Workspace', 'Plan', 'Status', 'Renews', 'Seats', 'AI credits']} rows={[
        ['Demo Bistro', 'Free (demo)', 'Active', '—', '1', '50 / mo'],
        ['Golden Table Restaurant', 'Professional', 'Active', 'Launch pricing TBD', '3', '2,500 / mo'],
        ['Atelier Studio', 'Business', 'Active', 'Launch pricing TBD', '8', '10,000 / mo'],
        ['City Café', 'Starter', 'Past due (demo)', '—', '2', '500 / mo'],
      ]} />
      <p className="text-xs muted mt-4">Payments are not active until a gateway is connected; subscription states above are illustrative.</p>
    </div>
  );
}

export function AdminPlans() {
  const { toast, log } = useStore();
  const [vals, setVals] = useState({
    starterM: config.prices.starter.monthly, starterY: config.prices.starter.yearly,
    proM: config.prices.pro.monthly, proY: config.prices.pro.yearly,
    bizM: config.prices.business.monthly, bizY: config.prices.business.yearly,
    creditsFree: '50', creditsStarter: '500', creditsPro: '2500', creditsBiz: '10000',
  });
  const set = (k: keyof typeof vals) => (e: React.ChangeEvent<HTMLInputElement>) => setVals({ ...vals, [k]: e.target.value });
  const save = (e: FormEvent) => { e.preventDefault(); try { localStorage.setItem('promora:admin-plan-overrides', JSON.stringify(vals)); } catch { /* ignore */ } toast('Plan & credit configuration saved (demo override). Production values live in the database, applied server-side.'); log('Admin updated plan configuration (demo)'); };
  return (
    <div>
      <PageHead eyebrow="Administration" title="Plans & AI credits" sub="Configure launch pricing and credit allowances. Values apply at the server tier in production; this demo stores overrides locally." />
      <form onSubmit={save} className="grid md:grid-cols-2 xl:grid-cols-4 gap-5 items-start">
        {PLANS.map(p => (
          <div key={p.id} className="panel p-6 space-y-3.5">
            <h3 className="font-display text-2xl font-bold flex items-center gap-2"><CreditCard size={18} className="text-gold" /> {p.name}</h3>
            {p.id !== 'free' && <>
              <Field label="Monthly price (TBD until launch)"><input className="input" value={vals[`${p.id === 'starter' ? 'starter' : p.id === 'pro' ? 'pro' : 'biz'}M` as keyof typeof vals]} onChange={set(`${p.id === 'starter' ? 'starter' : p.id === 'pro' ? 'pro' : 'biz'}M` as keyof typeof vals)} placeholder="TBD" /></Field>
              <Field label="Yearly price"><input className="input" value={vals[`${p.id === 'starter' ? 'starter' : p.id === 'pro' ? 'pro' : 'biz'}Y` as keyof typeof vals]} onChange={set(`${p.id === 'starter' ? 'starter' : p.id === 'pro' ? 'pro' : 'biz'}Y` as keyof typeof vals)} placeholder="TBD" /></Field>
            </>}
            <Field label="AI credits / month"><input className="input" type="number" value={vals[p.id === 'free' ? 'creditsFree' : p.id === 'starter' ? 'creditsStarter' : p.id === 'pro' ? 'creditsPro' : 'creditsBiz']} onChange={set(p.id === 'free' ? 'creditsFree' : p.id === 'starter' ? 'creditsStarter' : p.id === 'pro' ? 'creditsPro' : 'creditsBiz')} /></Field>
            <p className="text-xs muted">{p.workspaces} workspace(s) · up to {p.accounts} social account(s)</p>
          </div>
        ))}
        <div className="md:col-span-2 xl:col-span-4 flex flex-wrap gap-3">
          <button className="btn-gold px-6 py-3 text-sm">Save Configuration</button>
          <span className="text-xs muted self-center">Never hardcode prices in frontend code — these values belong in the database / server config.</span>
        </div>
      </form>
    </div>
  );
}

export function AdminUsage() {
  const data = [120, 165, 140, 210, 260, 230, 295, 310, 275, 340, 365, 320, 390, 410].map((v, i) => ({ d: `Day ${i + 1}`, credits: v * 3, tasks: v }));
  return (
    <div>
      <PageHead eyebrow="Administration" title="Usage monitoring" sub="AI credit burn and automation volume across workspaces (demo)." />
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        <StatCard label="Credits today" value="1,230" sub="Demo" icon={<Gauge size={20} />} />
        <StatCard label="Credits this month" value="18,440" sub="Demo" icon={<CreditCard size={20} />} />
        <StatCard label="Agent tasks" value="412" sub="This month (demo)" icon={<ScrollText size={20} />} />
        <StatCard label="Avg / workspace" value="59" sub="Credits (demo)" icon={<Layers size={20} />} />
      </div>
      <div className="panel p-6">
        <h3 className="font-display text-2xl font-bold mb-4">Daily credit usage</h3>
        <div className="h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
              <XAxis dataKey="d" tick={axis} tickLine={false} axisLine={false} />
              <YAxis tick={axis} tickLine={false} axisLine={false} width={44} />
              <Tooltip contentStyle={tip} />
              <Area type="monotone" dataKey="credits" name="Credits" stroke="#C9A961" fill="rgba(201,169,97,.18)" strokeWidth={2.5} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

export function AdminIntegrations() {
  const { toast } = useStore();
  const rows: [string, string, string][] = [
    ['Meta Graph API — Facebook', 'Not configured', 'Awaiting META_APP_ID / secret (server)'],
    ['Meta Graph API — Instagram', 'Not configured', 'Same Meta app; needs Professional account test'],
    ['Supabase Auth & Database', 'Not configured', 'Set VITE_SUPABASE_URL + ANON_KEY to enable'],
    ['AI provider (Gemini or other)', 'Not configured', 'Server-side key only — never in frontend'],
    ['Image generation provider', 'Not configured', 'Server-side key; media to Cloudflare R2'],
    ['Video generation provider', 'Planned', 'Scripting works now; rendering later'],
    ['Payment gateway', 'Not configured', 'Checkout disabled until verified webhooks exist'],
  ];
  return (
    <div>
      <PageHead eyebrow="Administration" title="Integration monitoring" sub="Every external connection, honestly reported. “Not configured” is a state, never disguised as success." />
      <div className="panel overflow-hidden">
        {rows.map(([name, status, note]) => (
          <div key={name} className="flex flex-wrap items-center gap-3 px-6 py-4.5 py-4 border-b last:border-0" style={{ borderColor: 'var(--line2)' }}>
            <Plug2 size={18} className="text-gold shrink-0" />
            <div className="flex-1 min-w-[200px]"><p className="font-semibold text-sm">{name}</p><p className="text-xs muted mt-0.5">{note}</p></div>
            <span className={`text-[.7rem] font-bold px-2.5 py-1 rounded-full border ${status === 'Operational' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30' : 'bg-gold/10 text-gold border-gold/35'}`}>{status}</span>
            <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => toast('See README → “Connecting real services” for step-by-step setup.')}>Setup guide</button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminLogs() {
  return (
    <div>
      <PageHead eyebrow="Administration" title="Automation logs" sub="Agent runs, publishing jobs and retries (demo feed)." />
      <Table head={['Time', 'Workspace', 'Job', 'Result', 'Credits']} rows={[
        ['09:14', 'Demo Bistro', 'Publish “Morning ritual” → FB + IG', 'Success (demo)', '0'],
        ['09:02', 'Demo Bistro', 'Agent plan — December campaign', 'Running', '12'],
        ['08:47', 'Golden Table', 'Generate 6 captions + hashtags', 'Success (demo)', '30'],
        ['08:31', 'City Café', 'Publish reel → Instagram', 'Failed — retry queued', '8'],
        ['08:15', 'Atelier Studio', 'Image brief × 4', 'Success (demo)', '40'],
      ]} />
    </div>
  );
}

export function AdminFailed() {
  const { toast, posts } = useStore();
  const [retried, setRetried] = useState<string[]>([]);
  const failed = posts.filter(p => p.status === 'failed');
  return (
    <div>
      <PageHead eyebrow="Administration" title="Failed jobs" sub="Publishing and automation failures awaiting retry or investigation (demo)." />
      {failed.length === 0 && retried.length === 0 && <div className="panel p-8 text-center muted text-sm">No failed jobs in the demo workspace right now.</div>}
      <div className="space-y-3">
        {failed.map(p => (
          <div key={p.id} className="panel p-5 flex flex-wrap items-center gap-3">
            <span className="w-11 h-11 rounded-xl bg-burgundy/60 border border-red-300/25 text-red-200 flex items-center justify-center shrink-0"><Inbox size={19} /></span>
            <div className="flex-1 min-w-[200px]"><p className="font-semibold text-sm">{p.title}</p><p className="text-xs muted mt-0.5">Publish to {p.platform} · {p.date} {p.time} · error: demo_platform_error</p></div>
            {retried.includes(p.id)
              ? <span className="text-emerald-300 text-sm font-bold inline-flex items-center gap-1.5"><Check size={15} /> Retry queued</span>
              : <button className="btn-gold px-4 py-2.5 text-sm inline-flex items-center gap-2" onClick={() => { setRetried(r => [...r, p.id]); toast('Retry queued (demo). Real retries call the publishing job with backoff.'); }}><RefreshCw size={14} /> Retry job</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminHealth() {
  const checks: [string, string, string][] = [
    ['Frontend build', 'Operational', 'Vite + React production build'],
    ['API service layer', 'Ready', 'Supabase REST/Auth client; server jobs planned on Cloudflare Workers'],
    ['Database', 'Not configured', 'Run supabase/migrations/001_initial_schema.sql after creating a project'],
    ['Cron scheduler', 'Planned', 'Cloudflare Cron Triggers drive scheduled publishing'],
    ['Media storage', 'Planned', 'Cloudflare R2 for uploaded/generated media'],
    ['Error boundary', 'Operational', 'Route-level boundary in the app shell'],
  ];
  return (
    <div>
      <PageHead eyebrow="Administration" title="System health" sub="Service readiness across the PROMORA stack." />
      <div className="grid md:grid-cols-2 gap-4">
        {checks.map(([name, status, note]) => (
          <div key={name} className="panel p-6 flex gap-4">
            <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${status === 'Operational' || status === 'Ready' ? 'gold-grad text-obsidian' : 'border border-gold/40 text-gold'}`}><HeartPulse size={19} /></span>
            <div><p className="font-semibold">{name}</p><p className="text-sm text-gold font-semibold mt-0.5">{status}</p><p className="text-xs muted mt-1 leading-relaxed">{note}</p></div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminSupport() {
  const { toast } = useStore();
  const [tickets, setTickets] = useState([
    { id: 'SUP-1042', subject: 'Cannot connect Instagram Professional account', from: 'owner@bistro.example', status: 'Open' },
    { id: 'SUP-1041', subject: 'Question about AI credits on Professional', from: 'hello@atelier.example', status: 'In progress' },
    { id: 'SUP-1038', subject: 'Approval queue timing out (demo)', from: 'demo@promora.example', status: 'Resolved' },
  ]);
  const next = (s: string) => s === 'Open' ? 'In progress' : s === 'In progress' ? 'Resolved' : 'Open';
  return (
    <div>
      <PageHead eyebrow="Administration" title="Support management" sub="Customer conversations (demo queue). Advance a ticket’s status to see the workflow." />
      <div className="space-y-3">
        {tickets.map((t, i) => (
          <div key={t.id} className="panel p-5 flex flex-wrap items-center gap-3">
            <span className="w-11 h-11 rounded-lg border border-gold/30 bg-gold/10 text-gold flex items-center justify-center shrink-0"><LifeBuoy size={19} /></span>
            <div className="flex-1 min-w-[220px]"><p className="font-semibold text-sm">{t.subject}</p><p className="text-xs muted mt-0.5">{t.id} · {t.from}</p></div>
            <span className={`text-[.7rem] font-bold px-2.5 py-1 rounded-full border ${t.status === 'Resolved' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30' : t.status === 'Open' ? 'bg-burgundy/50 text-red-200 border-red-300/30' : 'bg-gold/15 text-gold border-gold/40'}`}>{t.status}</span>
            <button className="btn-ghost px-3.5 py-2 text-xs" onClick={() => { setTickets(prev => prev.map((x, j) => j === i ? { ...x, status: next(x.status) } : x)); toast(`Ticket ${t.id} → ${next(t.status)} (demo).`); }}>Move to {next(t.status)}</button>
            <button className="btn-ghost px-3.5 py-2 text-xs" onClick={() => toast('Reply composer connects to your support inbox / helpdesk in production.')}>Reply</button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminAudit() {
  return (
    <div>
      <PageHead eyebrow="Administration" title="Audit logs" sub="Security-relevant actions across the platform (demo feed). Production entries are append-only and server-written." />
      <Table head={['Time', 'Actor', 'Role', 'Action', 'Target']} rows={[
        ['10:02', 'demo@promora.example', 'Workspace Owner', 'Updated brand profile', 'Demo Bistro'],
        ['09:58', 'agent (system)', 'System', 'Created publishing job', 'Post p3'],
        ['09:41', 'admin@promora.example', 'Admin', 'Viewed usage monitoring', 'Platform'],
        ['09:12', 'owner@bistro.example', 'Workspace Owner', 'Set publishing mode → Approval required', 'Instagram account'],
        ['08:55', 'system', 'System', 'Credit threshold alert (80%)', 'City Café'],
      ]} />
    </div>
  );
}

export function AdminSecurity() {
  const { toast } = useStore();
  const [s, setS] = useState({ rls: true, rateLimit: true, csrf: true, audit: true, force2fa: false, strictTokens: true });
  const row = (k: keyof typeof s, label: string, desc: string) => (
    <label key={k} className="flex items-center justify-between gap-4 py-4 border-b last:border-0" style={{ borderColor: 'var(--line2)' }}>
      <span><span className="font-semibold text-sm flex items-center gap-2"><Lock size={14} className="text-gold" />{label}</span><span className="block text-xs muted mt-1 leading-relaxed">{desc}</span></span>
      <Toggle on={s[k]} onChange={v => { setS({ ...s, [k]: v }); toast(`${label} ${v ? 'enabled' : 'disabled'} (demo setting).`); }} label={label} />
    </label>
  );
  return (
    <div>
      <PageHead eyebrow="Administration" title="Security settings" sub="Platform-wide protections. Production enforcement is server-side; these switches mirror the intended policy set." />
      <div className="grid xl:grid-cols-[1.5fr_1fr] gap-5 items-start">
        <div className="panel px-7 py-2">
          {row('rls', 'PostgreSQL Row Level Security', 'Tenant isolation: every table scoped by workspace membership.')}
          {row('rateLimit', 'Rate limiting', 'Auth, generation and publishing endpoints throttled per user/workspace.')}
          {row('csrf', 'CSRF protection', 'SameSite cookies + token checks on state-changing server routes.')}
          {row('audit', 'Append-only audit logs', 'Security actions recorded server-side; no client-side tampering.')}
          {row('force2fa', 'Require 2FA for admins', 'Mandatory second factor for Super Admin / Admin roles.')}
          {row('strictTokens', 'Strict token handling', 'Encrypted token storage, refresh rotation, revocation on disconnect.')}
        </div>
        <div className="panel-gold p-6 text-sm muted leading-relaxed space-y-3">
          <p><b style={{ color: 'var(--text)' }}>Non-negotiables:</b></p>
          <p>· No secrets in frontend code — ever.</p>
          <p>· Server-side authorisation on every query (RLS + IDOR guards).</p>
          <p>· OAuth callbacks validated; state/nonce checked.</p>
          <p>· Minimum necessary Meta permissions; tokens revoked on disconnect.</p>
          <p>· Admin area unreachable without a verified server role.</p>
        </div>
      </div>
    </div>
  );
}

export { X as _XIcon };
