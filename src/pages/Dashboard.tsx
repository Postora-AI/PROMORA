import { Link } from 'react-router-dom';
import { Send, Clock3, PenSquare, Share2, Zap, ArrowRight, Sparkles, CalendarDays, FolderInput, AlertTriangle, RefreshCw, Check, X, Pencil, Trash2, Eye } from 'lucide-react';
import { useState } from 'react';
import { PageHead, StatCard, StatusBadge, DemoBadge, EmptyState, Modal, Field } from '../components/ui';
import { useStore, fmtDate, type Post } from '../lib/store';

function PostRow({ p, actions }: { p: Post; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-5 py-4 border-b last:border-0" style={{ borderColor: 'var(--line2)' }}>
      <span className="w-11 h-11 rounded-lg border border-brand/30 bg-brand/10 text-brand font-display font-bold flex items-center justify-center shrink-0 text-lg">{p.title.charAt(0)}</span>
      <div className="flex-1 min-w-[180px]">
        <p className="font-semibold text-sm">{p.title}</p>
        <p className="text-xs muted mt-0.5 line-clamp-1">{p.caption}</p>
        <p className="text-xs muted mt-1">{fmtDate(p.date)} · {p.time} · {p.platform} · {p.type}{p.reach ? ` · Reach ${p.reach.toLocaleString()}` : ''}</p>
      </div>
      <StatusBadge status={p.status} />
      {actions}
    </div>
  );
}

export function Overview() {
  const { posts, tasks, creditsUsed, creditsTotal, activity, brand } = useStore();
  const published = posts.filter(p => p.status === 'published');
  const scheduled = posts.filter(p => p.status === 'scheduled' || p.status === 'pending-approval');
  const pct = Math.min(100, Math.round((creditsUsed / creditsTotal) * 100));
  const upcoming = [...posts].filter(p => p.status === 'scheduled' || p.status === 'pending-approval').sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 4);
  return (
    <div>
      <PageHead eyebrow={`Workspace · ${brand.name}`} title="Good day. Your agent is on duty." sub="Everything below is clearly-labelled demo data until your accounts and backend services are connected.">
        <Link to="/app/agent" className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2"><Sparkles size={16} /> Brief AI Agent</Link>
        <Link to="/app/calendar" className="btn-ghost px-5 py-3 text-sm inline-flex items-center gap-2"><CalendarDays size={16} /> Calendar</Link>
        <Link to="/app/import-export" className="btn-ghost px-5 py-3 text-sm inline-flex items-center gap-2"><FolderInput size={16} /> Import & Export</Link>
      </PageHead>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <StatCard label="Connected accounts" value="0" sub="Connect Facebook & Instagram" icon={<Share2 size={20} />} />
        <StatCard label="Published posts" value={String(published.length)} sub="Demo period" icon={<Send size={20} />} />
        <StatCard label="Scheduled posts" value={String(scheduled.length)} sub={`${posts.filter(p => p.status === 'pending-approval').length} awaiting approval`} icon={<Clock3 size={20} />} />
        <StatCard label="Content generated" value={String(posts.length + tasks.length * 12)} sub="Posts, videos & captions" icon={<PenSquare size={20} />} />
      </div>

      <div className="grid lg:grid-cols-3 gap-5 mb-6">
        <div className="panel-gold p-6 lg:col-span-1">
          <div className="flex items-center justify-between mb-4"><h3 className="font-display text-2xl font-bold">AI credits</h3><DemoBadge /></div>
          <p className="font-display text-3xl font-bold">{creditsUsed.toLocaleString()} <span className="text-lg muted font-sans font-medium">/ {creditsTotal.toLocaleString()}</span></p>
          <div className="h-2.5 rounded-full bg-white/10 mt-4 overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="AI credit usage">
            <div className="h-full gold-grad rounded-full transition-all" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-xs muted mt-2.5">{pct}% of this cycle’s demo allowance used.</p>
          <Link to="/app/subscription" className="inline-flex items-center gap-1.5 text-brand text-sm font-semibold mt-4">View subscription <ArrowRight size={14} /></Link>
        </div>
        <div className="panel p-6 lg:col-span-2">
          <h3 className="font-display text-2xl font-bold mb-4">AI recommendations</h3>
          <ul className="space-y-3.5 text-sm">
            {[
              ['Best time today: 18:00–19:00', 'Your audience engages most in the early evening. Two posts are already queued there.'],
              ['Add one short video this week', 'Reels-style content is your strongest demo format — the agent has a draft ready for approval.'],
              ['Connect Instagram to unlock publishing', 'Your accounts show as not connected until Meta OAuth is authorised.'],
            ].map(([t, d]) => (
              <li key={t} className="flex gap-3"><Sparkles size={17} className="text-brand shrink-0 mt-0.5" /><span><b>{t}.</b> <span className="muted">{d}</span></span></li>
            ))}
          </ul>
          <Link to="/app/seo" className="inline-flex items-center gap-1.5 text-brand text-sm font-semibold mt-4">Open marketing intelligence <ArrowRight size={14} /></Link>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-5">
        <div className="panel lg:col-span-2 overflow-hidden">
          <div className="flex items-center justify-between px-5 pt-5 pb-3"><h3 className="font-display text-2xl font-bold">Upcoming schedule</h3><Link to="/app/scheduled" className="text-brand text-sm font-semibold inline-flex items-center gap-1">View all <ArrowRight size={14} /></Link></div>
          {upcoming.length ? upcoming.map(p => <PostRow key={p.id} p={p} />) : <p className="px-5 pb-6 muted text-sm">Nothing scheduled yet. Brief your agent or create a post.</p>}
        </div>
        <div className="panel p-6">
          <h3 className="font-display text-2xl font-bold mb-4">Recent activity</h3>
          <ul className="space-y-3.5">
            {activity.slice(0, 6).map((a, i) => (
              <li key={i} className="flex gap-3 text-sm"><span className="w-2 h-2 rounded-full bg-brand mt-2 shrink-0" /><span className="muted leading-relaxed">{a}</span></li>
            ))}
          </ul>
          <div className="mt-6 rounded-xl p-4 border border-dashed border-brand/40 bg-brand/5">
            <p className="text-sm font-semibold flex items-center gap-2"><Zap size={15} className="text-brand" /> Engagement overview (demo)</p>
            <p className="text-xs muted mt-1.5 leading-relaxed">Demo posts reached {published.reduce((s, p) => s + (p.reach || 0), 0).toLocaleString()} accounts with {published.reduce((s, p) => s + (p.engagement || 0), 0).toLocaleString()} engagements. Real numbers appear once accounts are connected.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ScheduledPosts() {
  const { posts, setPosts, toast, log } = useStore();
  const [edit, setEdit] = useState<Post | null>(null);
  const [form, setForm] = useState({ title: '', date: '', time: '', platform: 'Both' as Post['platform'] });
  const list = posts.filter(p => ['scheduled', 'pending-approval', 'failed'].includes(p.status));
  const act = (p: Post, status: Post['status'], msg: string) => {
    setPosts(prev => prev.map(x => x.id === p.id ? { ...x, status } : x));
    toast(msg); log(`${msg} — “${p.title}”`);
  };
  const openEdit = (p: Post) => { setEdit(p); setForm({ title: p.title, date: p.date, time: p.time, platform: p.platform }); };
  return (
    <div>
      <PageHead eyebrow="Publishing" title="Scheduled posts" sub="Everything queued, awaiting approval, or needing attention. Demo data — real publishing runs via Meta APIs once connected.">
        <Link to="/app/content" className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2"><PenSquare size={16} /> New Post</Link>
      </PageHead>
      <div className="panel overflow-hidden">
        {list.length === 0 && <div className="p-6"><EmptyState icon={<Clock3 size={24} />} title="Nothing scheduled" body="Brief your AI Agent or create content in the Content Studio and it will appear here." action={<Link to="/app/agent" className="btn-gold px-5 py-2.5 text-sm">Brief AI Agent</Link>} /></div>}
        {list.map(p => (
          <PostRow key={p.id} p={p} actions={
            <span className="flex gap-1.5 flex-wrap">
              {p.status === 'pending-approval' && <>
                <button className="btn-gold px-3 py-2 text-xs inline-flex items-center gap-1" onClick={() => act(p, 'scheduled', 'Approved and scheduled.')}><Check size={13} /> Approve</button>
                <button className="btn-danger px-3 py-2 text-xs inline-flex items-center gap-1" onClick={() => act(p, 'draft', 'Rejected — moved back to drafts.')}><X size={13} /> Reject</button>
              </>}
              {p.status === 'failed' && <button className="btn-ghost px-3 py-2 text-xs inline-flex items-center gap-1" onClick={() => act(p, 'scheduled', 'Retry queued. (Demo — publishing requires connected accounts.)')}><RefreshCw size={13} /> Retry</button>}
              <button className="btn-ghost px-3 py-2 text-xs inline-flex items-center gap-1" onClick={() => openEdit(p)} aria-label={`Reschedule ${p.title}`}><Pencil size={13} /> Edit</button>
              <button className="btn-danger px-3 py-2 text-xs inline-flex items-center gap-1" onClick={() => act(p, 'draft', 'Moved back to drafts.')} aria-label={`Unschedule ${p.title}`}><Trash2 size={13} /> Remove</button>
            </span>
          } />
        ))}
      </div>
      {list.some(p => p.status === 'failed') && (
        <p role="alert" className="mt-4 flex gap-2.5 text-sm rounded-xl border border-red-300/30 bg-burgundy/40 px-4 py-3.5 text-red-100"><AlertTriangle size={17} className="shrink-0 mt-0.5" /> Some demo posts failed to publish. In production, failures surface here with the platform error and a one-tap retry.</p>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Reschedule post">
        <form className="space-y-4" onSubmit={e => {
          e.preventDefault(); if (!edit) return;
          setPosts(prev => prev.map(x => x.id === edit.id ? { ...x, ...form } : x));
          toast('Post rescheduled.'); log(`Rescheduled “${form.title}”`); setEdit(null);
        }}>
          <Field label="Title"><input className="input" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date"><input type="date" className="input" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} required /></Field>
            <Field label="Time"><input type="time" className="input" value={form.time} onChange={e => setForm({ ...form, time: e.target.value })} required /></Field>
          </div>
          <Field label="Platform"><select className="input" value={form.platform} onChange={e => setForm({ ...form, platform: e.target.value as Post['platform'] })}><option>Facebook</option><option>Instagram</option><option>Both</option></select></Field>
          <button className="btn-gold w-full py-3 text-sm">Save Schedule</button>
        </form>
      </Modal>
    </div>
  );
}

export function PublishedPosts() {
  const { posts } = useStore();
  const [filter, setFilter] = useState<'All' | 'Facebook' | 'Instagram'>('All');
  const list = posts.filter(p => p.status === 'published' && (filter === 'All' || p.platform === filter || p.platform === 'Both'));
  return (
    <div>
      <PageHead eyebrow="Publishing" title="Published posts" sub="Demo history. Real entries appear here after publishing through connected Facebook and Instagram accounts.">
        <span className="flex gap-2">{(['All', 'Facebook', 'Instagram'] as const).map(f => <button key={f} onClick={() => setFilter(f)} className={`chip ${filter === f ? 'active' : ''}`}>{f}</button>)}</span>
      </PageHead>
      <div className="panel overflow-hidden">
        {list.length === 0
          ? <div className="p-6"><EmptyState icon={<Send size={24} />} title="No published posts yet" body="Published demo posts will appear here. Connect your accounts to start publishing for real." action={<Link to="/app/accounts" className="btn-gold px-5 py-2.5 text-sm">Connect Accounts</Link>} /></div>
          : list.map(p => <PostRow key={p.id} p={p} actions={<span className="text-xs muted flex items-center gap-1.5"><Eye size={14} /> {p.reach?.toLocaleString()} reach</span>} />)}
      </div>
    </div>
  );
}
