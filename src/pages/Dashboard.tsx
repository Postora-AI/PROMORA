import { Link } from 'react-router-dom';
import { Send, Clock3, PenSquare, Share2, Zap, ArrowRight, Sparkles, CalendarDays, AlertTriangle, RefreshCw, Check, X, Pencil, Trash2, Eye } from 'lucide-react';
import { useState } from 'react';
import { PageHead, StatCard, StatusBadge, DemoBadge, EmptyState, Modal, Field } from '../components/ui';
import { useStore, fmtDate, type Post } from '../lib/store';
import { useWorkspaceContentItems } from '../lib/useWorkspaceContentItems';
import { workspaceContentToPost } from '../lib/workspaceContentMapping';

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
  const workspace = useWorkspaceContentItems();
  const visiblePosts = workspace.configured ? workspace.items.map(workspaceContentToPost) : posts;
  const published = visiblePosts.filter(p => p.status === 'published');
  const scheduled = visiblePosts.filter(p => p.status === 'scheduled' || p.status === 'pending-approval');
  const pct = Math.min(100, Math.round((creditsUsed / creditsTotal) * 100));
  const upcoming = [...visiblePosts].filter(p => p.status === 'scheduled' || p.status === 'pending-approval').sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 4);
  return (
    <div>
      <PageHead eyebrow={`Workspace · ${brand.name}`} title="Your workspace at a glance." sub={workspace.configured ? "Workspace-backed content. Publishing metrics require connected social accounts." : "Everything below is clearly-labelled demo data until your accounts and backend services are connected."}>
        <Link to="/app/agent" className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2"><Sparkles size={16} /> Plan a campaign</Link>
        <Link to="/app/calendar" className="btn-ghost px-5 py-3 text-sm inline-flex items-center gap-2"><CalendarDays size={16} /> Calendar</Link>
      </PageHead>

      <section className="panel p-5 sm:p-6 mb-6 space-y-4" aria-labelledby="start-here-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="eyebrow mb-1">New to PROMORA?</p>
            <h3 id="start-here-title" className="font-display text-2xl font-bold">Start here — your first 6 steps</h3>
            <p className="text-sm muted mt-1">Follow this order. You do not need to use every tool at once.</p>
          </div>
          <Link to="/app/help" className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2">Full usage guide <ArrowRight size={15} /></Link>
        </div>
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {[
            ['/app/brand', '1. Set up your brand', 'Add your business name, audience, tone and products.'],
            ['/app/accounts', '2. Connect social accounts', 'Connect Facebook or Instagram before expecting publishing.'],
            ['/app/content', '3. Create a post', 'Write captions, prepare content and save drafts.'],
            ['/app/image', '4. Create or edit images', 'Open Image Studio; live AI generation may remain disabled.'],
            ['/app/video', '5. Edit a video', 'Upload footage, add music, preview and export from your device.'],
            ['/app/calendar', '6. Review your calendar', 'Check dates and drafts before any publishing action.'],
          ].map(([to, title, description]) => (
            <Link key={to} to={to} className="rounded-xl border p-4 hover:border-brand/50 transition" style={{ borderColor: 'var(--line2)', background: 'var(--bg2)' }}>
              <p className="font-semibold text-sm">{title}</p>
              <p className="text-xs muted mt-1.5 leading-relaxed">{description}</p>
              <span className="inline-flex items-center gap-1 text-xs text-brand font-semibold mt-3">Open <ArrowRight size={13} /></span>
            </Link>
          ))}
        </div>
        <p className="text-xs muted">Important: a saved draft or campaign plan is not the same as a published post. PROMORA will not publish automatically unless a verified social publishing connection is enabled.</p>
      </section>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <StatCard label="Connected accounts" value="0" sub="Connect Facebook & Instagram" icon={<Share2 size={20} />} />
        <StatCard label="Published posts" value={String(published.length)} sub={workspace.configured ? "Workspace records" : "Demo period"} icon={<Send size={20} />} />
        <StatCard label="Scheduled posts" value={String(scheduled.length)} sub={`${visiblePosts.filter(p => p.status === 'pending-approval').length} awaiting approval`} icon={<Clock3 size={20} />} />
        <StatCard label="Content generated" value={String(visiblePosts.length + tasks.filter(task => !task.id.startsWith('local-')).length * 12)} sub="Posts, videos & captions" icon={<PenSquare size={20} />} />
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
          <h3 className="font-display text-2xl font-bold mb-4">What each studio does</h3>
          <ul className="space-y-3.5 text-sm">
            <li className="flex gap-3"><PenSquare size={17} className="text-brand shrink-0 mt-0.5" /><span><b>Content Studio</b><span className="muted"> — write captions, prepare posts and save drafts.</span></span></li>
            <li className="flex gap-3"><Sparkles size={17} className="text-brand shrink-0 mt-0.5" /><span><b>Image Studio</b><span className="muted"> — AI image generation is currently disabled until a genuinely quota-free provider is verified.</span></span></li>
            <li className="flex gap-3"><Clock3 size={17} className="text-brand shrink-0 mt-0.5" /><span><b>Video Studio</b><span className="muted"> — upload footage, add music, trim clips and export on this computer.</span></span></li>
            <li className="flex gap-3"><Sparkles size={17} className="text-brand shrink-0 mt-0.5" /><span><b>Campaign Planner</b><span className="muted"> — save a local schedule; live AI generation is not enabled.</span></span></li>
          </ul>
          <div className="flex flex-wrap gap-3 mt-4">
            <Link to="/app/content" className="text-brand text-sm font-semibold inline-flex items-center gap-1">Content Studio <ArrowRight size={14} /></Link>
            <Link to="/app/video" className="text-brand text-sm font-semibold inline-flex items-center gap-1">Video Studio <ArrowRight size={14} /></Link>
            <Link to="/app/agent" className="text-brand text-sm font-semibold inline-flex items-center gap-1">Campaign Planner <ArrowRight size={14} /></Link>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-5">
        <div className="panel lg:col-span-2 overflow-hidden">
          <div className="flex items-center justify-between px-5 pt-5 pb-3"><h3 className="font-display text-2xl font-bold">Upcoming schedule</h3><Link to="/app/scheduled" className="text-brand text-sm font-semibold inline-flex items-center gap-1">View all <ArrowRight size={14} /></Link></div>
          {workspace.configured && workspace.loading ? <p className="px-5 pb-6 muted text-sm">Loading workspace schedule…</p> : upcoming.length ? upcoming.map(p => <PostRow key={p.id} p={p} />) : <p className="px-5 pb-6 muted text-sm">Nothing scheduled yet. Brief your agent or create a post.</p>}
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
  const workspace = useWorkspaceContentItems();
  const visiblePosts = workspace.configured ? workspace.items.map(workspaceContentToPost) : posts;
  const list = visiblePosts.filter(post => ['scheduled', 'pending-approval', 'failed'].includes(post.status));
  return (
    <div>
      <PageHead eyebrow="Publishing" title="Scheduled posts" sub={workspace.configured ? "Workspace schedule and approval queue. This page does not trigger publishing." : "Everything queued, awaiting approval, or needing attention. Demo data until accounts are connected."}>
        <Link to="/app/calendar" className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2"><CalendarDays size={16} /> Open Calendar</Link>
      </PageHead>
      {workspace.configured && workspace.loading ? <div className="panel p-6 muted text-sm">Loading workspace schedule…</div>
        : workspace.error ? <div role="alert" className="panel p-6 text-sm text-red-400">{workspace.error}</div>
        : <div className="panel overflow-hidden">
          {list.length === 0 && <div className="p-6"><EmptyState icon={<Clock3 size={24} />} title="Nothing scheduled" body="Scheduled workspace content will appear here." action={<Link to="/app/content" className="btn-gold px-5 py-2.5 text-sm">Create content</Link>} /></div>}
          {list.map(post => <PostRow key={post.id} p={post} actions={workspace.configured
            ? <span className="text-xs muted">Workspace record · manage schedule in Calendar</span>
            : <span className="flex gap-1.5 flex-wrap">
              {post.status === 'pending-approval' && <button className="btn-ghost px-3 py-2 text-xs" onClick={() => { setPosts(rows => rows.map(row => row.id === post.id ? { ...row, status: 'scheduled' } : row)); toast('Demo post approved.'); log('Demo approval recorded'); }}>Approve demo</button>}
              {post.status === 'failed' && <button className="btn-ghost px-3 py-2 text-xs" onClick={() => { setPosts(rows => rows.map(row => row.id === post.id ? { ...row, status: 'scheduled' } : row)); toast('Demo retry queued.'); }}>Retry demo</button>}
            </span>} />)}
        </div>}
    </div>
  );
}

export function PublishedPosts() {
  const { posts } = useStore();
  const workspace = useWorkspaceContentItems();
  const visiblePosts = workspace.configured ? workspace.items.map(workspaceContentToPost) : posts;
  const [filter, setFilter] = useState<'All' | 'Facebook' | 'Instagram'>('All');
  const list = visiblePosts.filter(post => post.status === 'published' && (filter === 'All' || post.platform === filter || post.platform === 'Both'));
  return (
    <div>
      <PageHead eyebrow="Publishing" title="Published posts" sub={workspace.configured ? "Published content records from this workspace. Reach and engagement require verified platform analytics." : "Demo history. Real entries appear here after publishing through connected accounts."}>
        <span className="flex gap-2">{(['All', 'Facebook', 'Instagram'] as const).map(value => <button key={value} onClick={() => setFilter(value)} className={`chip ${filter === value ? 'active' : ''}`}>{value}</button>)}</span>
      </PageHead>
      {workspace.configured && workspace.loading ? <div className="panel p-6 muted text-sm">Loading workspace publishing history…</div>
        : workspace.error ? <div role="alert" className="panel p-6 text-sm text-red-400">{workspace.error}</div>
        : <div className="panel overflow-hidden">
          {list.length === 0 ? <div className="p-6"><EmptyState icon={<Send size={24} />} title="No published posts yet" body="Published workspace records will appear here after a verified publishing integration updates their status." action={<Link to="/app/accounts" className="btn-gold px-5 py-2.5 text-sm">Connect Accounts</Link>} /></div>
            : list.map(post => <PostRow key={post.id} p={post} actions={<span className="text-xs muted flex items-center gap-1.5"><Eye size={14} /> {workspace.configured ? 'Platform metrics unavailable' : `${post.reach?.toLocaleString() ?? 0} reach`}</span>} />)}
        </div>}
    </div>
  );
}


export function DraftPosts() {
  const { posts } = useStore();
  const workspace = useWorkspaceContentItems();
  const visiblePosts = workspace.configured ? workspace.items.map(workspaceContentToPost) : posts;
  const list = visiblePosts.filter(post => post.status === 'draft');
  return (
    <div>
      <PageHead eyebrow="Content library" title="Drafts" sub={workspace.configured ? "Draft content saved in the selected workspace." : "Local demo drafts. Connect a workspace to store drafts in the shared database."}>
        <Link to="/app/content" className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2"><PenSquare size={16} /> Open Content Studio</Link>
      </PageHead>
      {workspace.configured && workspace.loading ? <div className="panel p-6 muted text-sm">Loading workspace drafts…</div>
        : workspace.error ? <div role="alert" className="panel p-6 text-sm text-red-400">{workspace.error}</div>
        : <div className="panel overflow-hidden">
          {list.length ? list.map(post => <PostRow key={post.id} p={post} actions={<Link to={workspace.configured && workspace.workspaceRole === 'workspace_client' ? "/app/content" : workspace.configured ? `/app/content?draft=${encodeURIComponent(post.id)}` : "/app/content"} className="text-brand text-xs font-semibold">{workspace.configured && workspace.workspaceRole === 'workspace_client' ? 'View only' : workspace.configured ? 'Edit draft' : 'Open Content Studio'}</Link>} />)
            : <div className="p-6"><EmptyState icon={<PenSquare size={24} />} title="No drafts yet" body="Save a draft in Content Studio to see it here." action={<Link to="/app/content" className="btn-gold px-5 py-2.5 text-sm">Create a draft</Link>} /></div>}
        </div>}
    </div>
  );
}
