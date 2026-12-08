import { useMemo, useState, type DragEvent, type FormEvent } from 'react';
import { useWorkspaceContentItems } from '../lib/useWorkspaceContentItems';
import { workspaceContentToPost, localScheduleToIso, toDatabasePlatform, toDatabaseContentType } from '../lib/workspaceContentMapping';
import { createScheduledWorkspaceContent, updateWorkspaceContentSchedule, deleteWorkspaceContent } from '../lib/workspaceData';
import { canEditScheduledWorkspaceContent } from '../lib/workspaceDataPolicy';
import { ChevronLeft, ChevronRight, Plus, Trash2, Pencil, Clock3, Sparkles } from 'lucide-react';
import { PageHead, StatusBadge, Field, Modal, Toggle } from '../components/ui';
import { useStore, uid, iso, addDays, fmtDate, generateCaption, hashtagsFor, type Platform, type Post } from '../lib/store';

type View = 'Month' | 'Week' | 'Day';

export default function CalendarPage() {
  const { posts, setPosts, brand, toast, log } = useStore();
  const workspace = useWorkspaceContentItems();
  const workspacePosts = useMemo(() => workspace.items.filter(item => item.scheduled_at !== null).map(workspaceContentToPost), [workspace.items]);
  const canWriteWorkspace = Boolean(workspace.configured && workspace.workspaceStatus === 'ready' && workspace.activeWorkspaceId && workspace.workspaceRole && workspace.workspaceRole !== 'workspace_client');
  const canDeleteWorkspace = workspace.workspaceRole === 'workspace_owner' || workspace.workspaceRole === 'workspace_admin';
  const visiblePosts = workspace.configured ? workspacePosts : posts;
  const canEditWorkspaceCalendarItem = (id: string) => {
    const source = workspace.items.find(item => item.id === id);
    return Boolean(source && canEditScheduledWorkspaceContent(source.status));
  };
  const [view, setView] = useState<View>('Month');
  const [filter, setFilter] = useState<'All' | Platform>('All');
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [selDate, setSelDate] = useState(iso(new Date()));
  const [compose, setCompose] = useState(false);
  const [editPost, setEditPost] = useState<Post | null>(null);
  const [form, setForm] = useState({ title: '', platform: 'Both' as Platform, time: '18:00', type: 'Post' as Post['type'] });
  const [auto, setAuto] = useState({ dailyPosts: 1, dailyVideos: 2, tz: 'Asia/Dhaka (UTC+06:00)', bestTimes: true, weekdaysOnly: false });
  const [dragId, setDragId] = useState<string | null>(null);

  const filtered = visiblePosts.filter(p => filter === 'All' || p.platform === filter || p.platform === 'Both');
  const byDate = useMemo(() => {
    const m = new Map<string, Post[]>();
    filtered.forEach(p => { const a = m.get(p.date) || []; a.push(p); m.set(p.date, a); });
    return m;
  }, [filtered]);

  const move = (dir: number) => {
    const d = new Date(cursor);
    if (view === 'Month') d.setMonth(d.getMonth() + dir);
    else if (view === 'Week') d.setDate(d.getDate() + dir * 7);
    else d.setDate(d.getDate() + dir);
    setCursor(d);
  };
  const title = view === 'Month'
    ? cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
    : view === 'Week' ? `Week of ${fmtDate(iso(cursor))}` : fmtDate(iso(cursor));

  const onDrop = async (e: DragEvent, date: string) => {
    e.preventDefault();
    const id = dragId || e.dataTransfer.getData('text/plain');
    if (!id) return;
    const post = visiblePosts.find(x => x.id === id);
    if (!post) return;
    if (workspace.configured) {
      if (!canWriteWorkspace || !workspace.activeWorkspaceId || !workspace.workspaceRole) { toast('Your workspace role is read-only for scheduling.', 'err'); return; }
      try {
        await updateWorkspaceContentSchedule(workspace.activeWorkspaceId, workspace.workspaceRole, id, {
          title: post.title, caption: post.caption, hashtags: post.hashtags,
          platform: toDatabasePlatform(post.platform), contentType: toDatabaseContentType(post.type) as 'post' | 'video' | 'reel',
          publishingMode: post.mode === 'Approval required' ? 'approval_required' : 'automatic',
          scheduledAt: localScheduleToIso(date, post.time),
        });
        await workspace.refresh();
        toast(`Moved “${post.title}” to ${fmtDate(date)}.`);
      } catch (cause) { toast(cause instanceof Error ? cause.message : 'Could not reschedule content.', 'err'); }
    } else {
      setPosts(prev => prev.map(p => p.id === id ? { ...p, date } : p));
      toast(`Moved “${post.title}” to ${fmtDate(date)}.`);
    }
    log(`Rescheduled “${post.title}” to ${date} (calendar)`);
    setDragId(null);
  };

  const submitCompose = async (e: FormEvent) => {
    e.preventDefault();
    if (workspace.configured) {
      if (!canWriteWorkspace || !workspace.activeWorkspaceId || !workspace.workspaceRole) { toast('A writable workspace membership is required.', 'err'); return; }
      const caption = editPost?.caption ?? generateCaption(form.title, brand, form.platform);
      const hashtags = editPost?.hashtags ?? hashtagsFor(form.title, brand);
      const publishingMode: 'automatic' | 'approval_required' = editPost?.mode === 'Approval required' ? 'approval_required' : 'automatic';
      try {
        const input = {
          title: form.title || 'Untitled post', caption, hashtags,
          platform: toDatabasePlatform(form.platform),
          contentType: toDatabaseContentType(form.type) as 'post' | 'video' | 'reel',
          publishingMode,
          scheduledAt: localScheduleToIso(selDate, form.time),
        };
        if (editPost) {
          await updateWorkspaceContentSchedule(workspace.activeWorkspaceId, workspace.workspaceRole, editPost.id, input);
          toast('Workspace content schedule updated.');
        } else {
          await createScheduledWorkspaceContent(workspace.activeWorkspaceId, workspace.workspaceRole, input);
          toast(`Saved to workspace schedule for ${fmtDate(selDate)} at ${form.time}. No post was published.`);
        }
        await workspace.refresh();
      } catch (cause) { toast(cause instanceof Error ? cause.message : 'Could not save workspace schedule.', 'err'); return; }
    } else if (editPost) {
      setPosts(prev => prev.map(p => p.id === editPost.id ? { ...p, ...form, date: selDate } : p));
      toast('Post updated.');
    } else {
      const post: Post = {
        id: uid(), title: form.title || 'Untitled post', caption: generateCaption(form.title, brand, form.platform),
        hashtags: hashtagsFor(form.title, brand), platform: form.platform, date: selDate, time: form.time,
        status: 'scheduled', type: form.type, mode: 'Automatic', media: 'Image brief',
      };
      setPosts(prev => [post, ...prev]); toast(`Scheduled for ${fmtDate(selDate)} at ${form.time}.`);
    }
    setCompose(false); setEditPost(null); setForm({ title: '', platform: 'Both', time: '18:00', type: 'Post' });
  };

  const openCompose = (date: string, p?: Post) => {
    if (workspace.configured && !canWriteWorkspace) return;
    if (workspace.configured && p) {
      if (!canEditWorkspaceCalendarItem(p.id)) {
        toast('This workspace item is not editable in Calendar.', 'err');
        return;
      }
    }
    setSelDate(date);
    if (p) { setEditPost(p); setForm({ title: p.title, platform: p.platform, time: p.time, type: p.type }); }
    else { setEditPost(null); setForm({ title: '', platform: 'Both', time: '18:00', type: 'Post' }); }
    setCompose(true);
  };

  const monthDays = useMemo(() => {
    const y = cursor.getFullYear(), m = cursor.getMonth();
    const first = new Date(y, m, 1); const startDay = (first.getDay() + 6) % 7; // Monday start
    const days: (Date | null)[] = [];
    for (let i = 0; i < startDay; i++) days.push(null);
    for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++) days.push(new Date(y, m, d));
    return days;
  }, [cursor]);

  const weekDays = useMemo(() => {
    const d = new Date(cursor); const day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day);
    return Array.from({ length: 7 }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() + i); return x; });
  }, [cursor]);

  const dayCell = (date: Date, compact = false) => {
    const key = iso(date); const items = byDate.get(key) || [];
    const isToday = key === iso(new Date());
    return (
      <div key={key}
        onDragOver={e => { if (!workspace.configured || canWriteWorkspace) e.preventDefault(); }} onDrop={e => { if (!workspace.configured || canWriteWorkspace) void onDrop(e, key); }}
        className={`min-h-[104px] p-2 rounded-xl border transition ${isToday ? 'border-brand/60 bg-brand/5' : ''}`}
        style={{ borderColor: isToday ? undefined : 'var(--line2)', background: 'var(--bg2)' }}>
        <div className="flex items-center justify-between mb-1.5 px-0.5">
          <span className={`text-xs font-bold ${isToday ? 'text-brand' : 'muted'}`}>{date.getDate()} {compact && <span className="hidden sm:inline font-medium">{date.toLocaleDateString('en-GB', { weekday: 'short' })}</span>}</span>
          {(!workspace.configured || canWriteWorkspace) && <button aria-label={`Schedule on ${fmtDate(key)}`} className="text-brand transition-opacity hover:opacity-80" onClick={() => openCompose(key)}><Plus size={15} /></button>}
        </div>
        <div className="space-y-1">
          {items.slice(0, compact ? 4 : 2).map(p => (
            <button key={p.id} draggable={(!workspace.configured || (canWriteWorkspace && canEditWorkspaceCalendarItem(p.id))) && p.status !== 'published'} disabled={workspace.configured && (!canWriteWorkspace || !canEditWorkspaceCalendarItem(p.id))} onDragStart={e => { if ((workspace.configured && (!canWriteWorkspace || !canEditWorkspaceCalendarItem(p.id))) || p.status === 'published') return; setDragId(p.id); e.dataTransfer.setData('text/plain', p.id); }}
              onClick={() => openCompose(p.date, p)}
              className="w-full text-left rounded-lg px-2 py-1.5 text-[.68rem] leading-tight font-semibold cursor-grab active:cursor-grabbing hover:ring-1 ring-gold/50 transition"
              style={{ background: p.status === 'failed' ? 'rgba(82,29,42,.75)' : p.status === 'pending-approval' ? 'rgba(255,23,56,.45)' : 'rgba(120,10,28,.78)', color: '#F7F5F0' }}
              title={`${p.title} — drag to reschedule`}>
              <span className="block truncate">{p.title}</span>
              <span className="opacity-70 font-medium">{p.time} · {p.platform}</span>
            </button>
          ))}
          {!compact && items.length > 2 && <p className="text-[.65rem] muted px-1">+{items.length - 2} more — open the day</p>}
        </div>
      </div>
    );
  };

  const dayPosts = byDate.get(selDate) || [];

  return (
    <div>
      <PageHead eyebrow="Content Calendar" title="Plan the month at a glance." sub={workspace.configured ? "Workspace content and schedule. Changes are saved to the selected workspace; publishing is not triggered." : "Demo calendar. Schedule previews stay in this browser until a workspace is connected."}>
        <span className="flex gap-2 flex-wrap">
          {(['All', 'Facebook', 'Instagram'] as const).map(f => <button key={f} onClick={() => setFilter(f)} className={`chip ${filter === f ? 'active' : ''}`}>{f}</button>)}
        </span>
      </PageHead>

      {workspace.configured && (workspace.loading ? <p className="panel p-3 mb-4 text-sm muted">Loading selected workspace content…</p> : workspace.error ? <p role="alert" className="panel p-3 mb-4 text-sm text-red-400">{workspace.error}</p> : workspace.workspaceStatus !== 'ready' ? <p className="panel p-3 mb-4 text-sm muted">A verified workspace membership is required to view calendar content.</p> : null)}
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <div className="flex gap-1.5" role="tablist" aria-label="Calendar view">
          {(['Month', 'Week', 'Day'] as View[]).map(v => <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`chip ${view === v ? 'active' : ''}`}>{v}</button>)}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <button className="btn-ghost p-2.5" aria-label="Previous period" onClick={() => move(-1)}><ChevronLeft size={17} /></button>
          <h2 className="font-display text-2xl font-bold min-w-[190px] text-center">{title}</h2>
          <button className="btn-ghost p-2.5" aria-label="Next period" onClick={() => move(1)}><ChevronRight size={17} /></button>
          <button className="btn-ghost px-3.5 py-2.5 text-xs" onClick={() => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)); setSelDate(iso(d)); }}>Today</button>
        </div>
      </div>

      <div className="grid xl:grid-cols-[1.7fr_1fr] gap-5 items-start">
        <div className="panel p-4 sm:p-5">
          {view === 'Month' && (
            <>
              <div className="grid grid-cols-7 gap-1.5 mb-1.5 text-center text-[.65rem] font-bold tracking-widest uppercase muted">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <span key={d}>{d}</span>)}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {monthDays.map((d, i) => d ? dayCell(d) : <div key={'x' + i} className="min-h-[104px] rounded-xl opacity-30" style={{ background: 'var(--bg2)', border: '1px dashed var(--line2)' }} />)}
              </div>
            </>
          )}
          {view === 'Week' && <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">{weekDays.map(d => dayCell(d, true))}</div>}
          {view === 'Day' && (
            <div>
              <div className="grid sm:grid-cols-2 gap-1.5 max-w-xl">{dayCell(cursor)}</div>
              <p className="text-xs muted mt-3 flex items-center gap-1.5"><Clock3 size={13} className="text-brand" /> Recommended today: 12:30 &amp; 18:00–19:15 (demo insights).</p>
            </div>
          )}
          <div className="flex flex-wrap gap-4 mt-4 text-xs muted">
            <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded" style={{ background: 'rgba(120,10,28,.9)' }} /> Scheduled</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded" style={{ background: 'rgba(255,23,56,.5)' }} /> Pending approval</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded" style={{ background: 'rgba(82,29,42,.9)' }} /> Failed</span>
            <span className="ml-auto hidden sm:block">Tip: drag any post to another day.</span>
          </div>
        </div>

        <div className="space-y-5">
          <div className="panel p-6">
            <h3 className="font-display text-2xl font-bold mb-1">{fmtDate(selDate)}</h3>
            <p className="text-xs muted mb-4">{dayPosts.length} item(s) this day{workspace.configured ? " · workspace database" : " · local demo"}</p>
            {dayPosts.length === 0 ? <p className="muted text-sm">Nothing scheduled. <button className="text-brand font-semibold" onClick={() => openCompose(selDate)}>Add a post</button>.</p>
              : dayPosts.map(p => (
                <div key={p.id} className="flex items-start gap-3 py-3 border-b last:border-0" style={{ borderColor: 'var(--line2)' }}>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{p.title}</p>
                    <p className="text-xs muted mt-0.5">{p.time} · {p.platform} · {p.type}</p>
                    <div className="mt-1.5"><StatusBadge status={p.status} /></div>
                  </div>
                  {(!workspace.configured || (canWriteWorkspace && canEditWorkspaceCalendarItem(p.id))) && <button aria-label={`Edit ${p.title}`} className="btn-ghost p-2" onClick={() => openCompose(p.date, p)}><Pencil size={14} /></button>}
                  {(!workspace.configured || canDeleteWorkspace) && <button aria-label={`Delete ${p.title}`} className="btn-danger p-2" onClick={async () => {
                    if (workspace.configured && workspace.activeWorkspaceId && workspace.workspaceRole) {
                      try { await deleteWorkspaceContent(workspace.activeWorkspaceId, workspace.workspaceRole, p.id); await workspace.refresh(); toast('Content deleted from workspace.'); }
                      catch (cause) { toast(cause instanceof Error ? cause.message : 'Could not delete content.', 'err'); }
                    } else { setPosts(prev => prev.filter(x => x.id !== p.id)); toast('Post deleted from calendar.'); }
                  }}><Trash2 size={14} /></button>}
                </div>
              ))}
            {(!workspace.configured || canWriteWorkspace) && <button className="btn-gold w-full py-2.5 text-sm mt-4 inline-flex items-center justify-center gap-2" onClick={() => openCompose(selDate)}><Plus size={15} /> Schedule on this day</button>}
          </div>

          <form className="panel-gold p-6 space-y-4" onSubmit={e => { e.preventDefault(); toast('Automation preferences are currently a local preview; workspace automation settings are not connected yet.', 'info'); log('Updated local automation preview preferences'); }}>
            <h3 className="font-display text-2xl font-bold flex items-center gap-2"><Sparkles size={18} className="text-brand" /> Automation preferences</h3>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Posts / day"><input type="number" min={0} max={5} className="input" value={auto.dailyPosts} onChange={e => setAuto({ ...auto, dailyPosts: Number(e.target.value) })} /></Field>
              <Field label="Videos / day"><input type="number" min={0} max={5} className="input" value={auto.dailyVideos} onChange={e => setAuto({ ...auto, dailyVideos: Number(e.target.value) })} /></Field>
            </div>
            <Field label="Publishing time zone">
              <select className="input" value={auto.tz} onChange={e => setAuto({ ...auto, tz: e.target.value })}>
                <option>Asia/Dhaka (UTC+06:00)</option><option>Asia/Kolkata (UTC+05:30)</option><option>Europe/London (UTC+00:00)</option><option>America/New_York (UTC−05:00)</option><option>UTC</option>
              </select>
            </Field>
            <Field label="Content categories"><input className="input" defaultValue="Menu, offers, behind-the-scenes, seasonal" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Campaign start"><input type="date" className="input" defaultValue={selDate} /></Field>
              <Field label="Campaign end"><input type="date" className="input" defaultValue={addDays(30)} /></Field>
            </div>
            <label className="flex items-center justify-between gap-3 text-sm"><span>Use recommended best times<span className="block text-xs muted mt-0.5">12:30 &amp; 18:00–19:15 today</span></span><Toggle on={auto.bestTimes} onChange={v => setAuto({ ...auto, bestTimes: v })} label="Use recommended best times" /></label>
            <label className="flex items-center justify-between gap-3 text-sm"><span>Weekdays only</span><Toggle on={auto.weekdaysOnly} onChange={v => setAuto({ ...auto, weekdaysOnly: v })} label="Weekdays only" /></label>
            <button className="btn-gold w-full py-3 text-sm">Save Preferences</button>
          </form>
        </div>
      </div>

      <Modal open={compose} onClose={() => setCompose(false)} title={editPost ? 'Edit scheduled post' : `Schedule — ${fmtDate(selDate)}`}>
        <form className="space-y-4" onSubmit={e => { void submitCompose(e); }}>
          <Field label="Post title"><input className="input" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Weekend special announcement" required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Platform"><select className="input" value={form.platform} onChange={e => setForm({ ...form, platform: e.target.value as Platform })}><option>Facebook</option><option>Instagram</option><option>Both</option></select></Field>
            <Field label="Format"><select className="input" value={form.type} onChange={e => setForm({ ...form, type: e.target.value as Post['type'] })}><option>Post</option><option>Video</option><option>Reel</option></select></Field>
          </div>
          <Field label="Time" hint="Recommended: 12:30 or 18:00–19:15."><input type="time" className="input" value={form.time} onChange={e => setForm({ ...form, time: e.target.value })} required /></Field>
          {!editPost && <p className="text-xs muted">A caption and hashtags are drafted automatically from your brand voice — refine them in the Content Studio.</p>}
          <div className="flex gap-2">
            <button className="btn-gold flex-1 py-3 text-sm">{editPost ? 'Save Changes' : 'Schedule Post'}</button>
            {editPost && (!workspace.configured || canDeleteWorkspace) && <button type="button" className="btn-danger px-4 text-sm" onClick={async () => {
              if (workspace.configured && workspace.activeWorkspaceId && workspace.workspaceRole) {
                try {
                  await deleteWorkspaceContent(workspace.activeWorkspaceId, workspace.workspaceRole, editPost.id);
                  await workspace.refresh();
                  toast('Content deleted from workspace.');
                } catch (cause) {
                  toast(cause instanceof Error ? cause.message : 'Could not delete content.', 'err');
                  return;
                }
              } else {
                setPosts(prev => prev.filter(x => x.id !== editPost.id));
                toast('Post deleted.');
              }
              setCompose(false); setEditPost(null);
            }}>Delete</button>}
          </div>
        </form>
      </Modal>
    </div>
  );
}
