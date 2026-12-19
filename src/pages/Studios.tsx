import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PenSquare, Image as ImageIcon, Sparkles, Save, CalendarDays, Check, Upload, RefreshCw, Download, Wand2, AlertTriangle, Facebook, Instagram } from 'lucide-react';
import { PageHead, StatusBadge, DemoBadge, Field, Modal, EmptyState } from '../components/ui';
import { useStore, uid, addDays, generateCaption, hashtagsFor, cap, type Platform, type Post } from '../lib/store';
import { useAuth } from '../lib/auth';
import { supabase, config } from '../lib/supabase';
import { useWorkspace } from '../lib/WorkspaceProvider';
import { assignContentToClient, createWorkspaceContent, updateWorkspaceDraft, listClientContentAssignments, listContentItems, listContentReviews, listMediaAssets, submitContentReview, type ClientContentAssignmentRow, type ContentReviewRow } from '../lib/workspaceData';
import { ASPECT_RATIOS, isLegacyWorkspaceMediaKey, validateMediaFile } from '../lib/media';
import { signedMediaUrl } from '../lib/mediaEngine';
import { generateWorkspaceImage, signedWorkspaceMediaUrl, uploadWorkspaceImage } from '../lib/aiImageMedia';
import { canEditWorkspaceDraft, canUseImageStudio } from '../lib/workspaceDataPolicy';
import { inspectImageRuntime } from '../lib/imageRuntime';

const PLATFORM_CHIPS: Platform[] = ['Facebook', 'Instagram', 'Both'];

function PlatformChips({ value, onChange, disabled = false }: { value: Platform; onChange: (p: Platform) => void; disabled?: boolean }) {
  return <div className="flex gap-2 flex-wrap">{PLATFORM_CHIPS.map(p => <button type="button" key={p} disabled={disabled} onClick={() => onChange(p)} className={`chip ${value === p ? 'active' : ''}`}>{p === 'Both' ? 'Both platforms' : p}</button>)}</div>;
}

export function ContentStudio() {
  const { brand, posts, setPosts, toast, log, media } = useStore();
  const { configured, user } = useAuth();
  const { activeWorkspaceId, workspaceRole } = useWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();
  const draftId = searchParams.get('draft');
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [draftLoadState, setDraftLoadState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [workspaceSaveBusy, setWorkspaceSaveBusy] = useState(false);
  const [workspaceSaveError, setWorkspaceSaveError] = useState('');
  const [topic, setTopic] = useState('Our new seasonal menu is here');
  const [platform, setPlatform] = useState<Platform>('Both');
  const [caption, setCaption] = useState(() => generateCaption('Our new seasonal menu is here', brand, 'Both'));
  const [tags, setTags] = useState(() => hashtagsFor('Our new seasonal menu is here', brand));
  const [mode, setMode] = useState<Post['mode']>('Automatic');
  const [date, setDate] = useState(addDays(2)); const [time, setTime] = useState('18:00');
  const [attach, setAttach] = useState('');
  const [busy, setBusy] = useState(false);
  const editorReadOnly = configured && (!workspaceRole || !canEditWorkspaceDraft(workspaceRole));

  useEffect(() => {
    let live = true;
    if (!draftId) { setEditingDraftId(null); setDraftLoadState('idle'); return; }
    if (!configured || !activeWorkspaceId || !workspaceRole || !user?.id) {
      setDraftLoadState('error'); return;
    }
    if (!canEditWorkspaceDraft(workspaceRole)) { setDraftLoadState('error'); return; }
    setDraftLoadState('loading');
    listContentItems(activeWorkspaceId, workspaceRole).then(rows => {
      if (!live) return;
      const row = rows.find(item => item.id === draftId && item.status === 'draft' && !item.scheduled_at);
      if (!row) { setDraftLoadState('error'); return; }
      setEditingDraftId(row.id);
      setTopic(row.title ?? '');
      setCaption(row.caption ?? '');
      setTags(row.hashtags ?? '');
      setPlatform(row.platform === 'facebook' ? 'Facebook' : row.platform === 'instagram' ? 'Instagram' : 'Both');
      setMode(row.publishing_mode === 'approval_required' ? 'Approval required' : 'Automatic');
      setDraftLoadState('ready');
    }).catch(() => { if (live) setDraftLoadState('error'); });
    return () => { live = false; };
  }, [draftId, configured, activeWorkspaceId, workspaceRole, user?.id]);

  const saveWorkspaceDraft = async () => {
    if (!activeWorkspaceId || !workspaceRole || !canEditWorkspaceDraft(workspaceRole)) return;
    setWorkspaceSaveBusy(true); setWorkspaceSaveError('');
    try {
      if (editingDraftId) {
        await updateWorkspaceDraft(activeWorkspaceId, workspaceRole, editingDraftId, {
          title: cap(topic.trim()) || 'Untitled post', caption, hashtags: tags,
          platform: platform === 'Both' ? 'both' : platform.toLowerCase(),
          publishingMode: mode === 'Approval required' ? 'approval_required' : 'automatic',
        });
        toast('Workspace draft updated. The existing database record was preserved.');
      } else {
        const created = await createWorkspaceContent(activeWorkspaceId, workspaceRole, {
          title: cap(topic.trim()) || 'Untitled post', caption, hashtags: tags,
          platform: platform === 'Both' ? 'both' : platform.toLowerCase(),
          publishingMode: mode === 'Approval required' ? 'approval_required' : 'automatic',
        });
        setEditingDraftId(created.id);
        setSearchParams({ draft: created.id }, { replace: true });
        toast('Draft saved to the selected workspace.');
      }
      setDraftLoadState('ready');
    } catch (cause) {
      setWorkspaceSaveError(cause instanceof Error ? cause.message : 'CONTENT_DRAFT_SAVE_FAILED');
    } finally { setWorkspaceSaveBusy(false); }
  };

  const generate = (e: FormEvent) => {
    e.preventDefault();
    if (topic.trim().length < 4) { toast('Add a topic first — e.g. “Weekend special” or “New menu launch”.', 'err'); return; }
    setBusy(true);
    setTimeout(() => {
      setCaption(generateCaption(topic, brand, platform));
      setTags(hashtagsFor(topic, brand));
      setBusy(false); toast('Caption & hashtags generated from your brand voice (local preview).');
    }, 700);
  };
  const save = (status: Post['status']) => {
    if (configured) {
      if (!activeWorkspaceId || !workspaceRole) { toast('Workspace access is still being verified. No local fallback was saved.', 'err'); return; }
      if (status === 'draft') { void saveWorkspaceDraft(); return; }
      toast('Workspace scheduling is managed from the Calendar to avoid creating a local-only schedule.', 'err');
      return;
    }
    const post: Post = {
      id: uid(), title: cap(topic.trim()) || 'Untitled post', caption, hashtags: tags, platform,
      date, time, status: status === 'scheduled' && mode === 'Approval required' ? 'pending-approval' : status,
      type: 'Post', mode, media: attach || 'Image brief',
    };
    setPosts(prev => [post, ...prev]);
    toast(status === 'draft' ? 'Saved as draft.' : mode === 'Approval required' ? 'Sent to approval queue.' : 'Scheduled. (Publishing activates once accounts are connected.)');
    log(`${status === 'draft' ? 'Draft saved' : 'Post queued'}: ${post.title}`);
  };

  const drafts = posts.filter(p => p.status === 'draft');
  const previewFor = (p: Platform) => p === platform || platform === 'Both';

  return (
    <div>
      <PageHead eyebrow="Content Studio" title="Write once. Publish everywhere." sub={`Brand voice: ${brand.tone} · ${brand.name}. Generation below is a local planning preview — live AI runs server-side once your provider is connected.`}><DemoBadge /></PageHead>
      <div className="mb-5">
        {draftId && <div className="panel p-4 mb-3 text-sm" role="status">
          {draftLoadState === 'loading' ? 'Loading the selected workspace draft…'
            : draftLoadState === 'error' ? 'This draft is unavailable in the active workspace, is no longer an unscheduled draft, or your role cannot edit it.'
            : 'Editing an existing workspace draft. Saving updates this same record.'}
          <button type="button" className="ml-3 text-brand underline" onClick={() => { setSearchParams({}); setEditingDraftId(null); setDraftLoadState('idle'); }}>Create new draft</button>
        </div>}
        {workspaceSaveError && <p role="alert" className="text-sm text-red-400 mb-2">{workspaceSaveError}</p>}
        {configured && workspaceRole === 'workspace_client' && <p className="panel p-4 text-sm muted mb-3">Client access is review-only. Draft editing is disabled for this role.</p>}
        <WorkspaceContentWorkflow title={topic} caption={caption} hashtags={tags} platform={platform} publishingMode={mode === 'Approval required' ? 'approval_required' : 'automatic'} />
      </div>
      <div className="grid xl:grid-cols-[1fr_1.15fr] gap-5 items-start">
        <div className="space-y-5">
          <form className="panel-gold p-6 space-y-4" onSubmit={generate}>
            <h3 className="font-display text-2xl font-bold flex items-center gap-2"><PenSquare size={19} className="text-brand" /> AI post generator</h3>
            <Field label="Topic / idea"><input disabled={editorReadOnly} className="input" value={topic} onChange={e => setTopic(e.target.value)} placeholder="e.g. Weekend special — two-for-one desserts" /></Field>
            <Field label="Platforms"><PlatformChips value={platform} disabled={editorReadOnly} onChange={setPlatform} /></Field>
            <Field label="Publishing mode">
              <div className="grid grid-cols-2 gap-2">
                {(['Automatic', 'Approval required'] as const).map(m => (
                  <button type="button" key={m} disabled={editorReadOnly} onClick={() => setMode(m)} className={`py-2.5 rounded-xl text-sm font-semibold border ${mode === m ? 'gold-grad text-white border-transparent' : 'btn-ghost'}`}>{m === 'Automatic' ? 'Fully Automatic' : 'Approval Required'}</button>
                ))}
              </div>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date"><input disabled={editorReadOnly} type="date" className="input" value={date} onChange={e => setDate(e.target.value)} /></Field>
              <Field label="Time"><input disabled={editorReadOnly} type="time" className="input" value={time} onChange={e => setTime(e.target.value)} /></Field>
            </div>
            <Field label="Attach media" hint="Choose from your media library or add an image brief in the Image Studio.">
              <select disabled={editorReadOnly} className="input" value={attach} onChange={e => setAttach(e.target.value)}>
                <option value="">No attachment — image brief only</option>
                {media.map((m, i) => <option key={i} value={`Library media ${i + 1}`}>Library media {i + 1}</option>)}
                <option>Product photography brief</option><option>Luxury advertising brief</option><option>Food photography brief</option>
              </select>
            </Field>
            <button disabled={busy || editorReadOnly} className="btn-gold w-full py-3.5 text-sm disabled:opacity-60 flex items-center justify-center gap-2">{busy ? <><RefreshCw size={16} className="animate-spin" /> Writing…</> : <><Sparkles size={16} /> Generate Caption & Hashtags</>}</button>
          </form>

          <div className="panel p-6 space-y-4">
            <Field label="Caption (editable)"><textarea disabled={editorReadOnly} className="input min-h-[130px]" value={caption} onChange={e => setCaption(e.target.value)} /></Field>
            <Field label="Hashtags (editable)"><textarea disabled={editorReadOnly} className="input" value={tags} onChange={e => setTags(e.target.value)} /></Field>
            <div className="flex flex-wrap gap-2">
              <button className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2" disabled={workspaceSaveBusy || (configured && (!activeWorkspaceId || !workspaceRole || workspaceRole === 'workspace_client' || draftLoadState === 'loading' || draftLoadState === 'error'))} onClick={() => save('draft')}><Save size={15} /> {workspaceSaveBusy ? 'Saving…' : editingDraftId ? 'Update Draft' : 'Save as Draft'}</button>
              {configured
                ? activeWorkspaceId && workspaceRole
                  ? <Link to="/app/calendar" className="btn-gold px-4 py-2.5 text-sm inline-flex items-center gap-2"><CalendarDays size={15} /> Manage schedule in Calendar</Link>
                  : <button type="button" disabled className="btn-gold px-4 py-2.5 text-sm inline-flex items-center gap-2 opacity-50"><CalendarDays size={15} /> Verify workspace to schedule</button>
                : <button className="btn-gold px-4 py-2.5 text-sm inline-flex items-center gap-2" onClick={() => save('scheduled')}><CalendarDays size={15} /> {mode === 'Approval required' ? 'Send for Approval' : 'Schedule Post'}</button>}
            </div>
            <p className="text-xs muted">Saved items appear in your calendar, scheduled posts and drafts below.</p>
          </div>
        </div>

        <div className="space-y-5">
          <div className="panel p-6">
            <h3 className="font-display text-2xl font-bold mb-4">Platform preview</h3>
            <div className="grid sm:grid-cols-2 gap-4">
              {previewFor('Facebook') && (
                <div className="rounded-xl overflow-hidden border" style={{ borderColor: 'var(--line2)', background: 'var(--bg2)' }}>
                  <div className="px-4 py-3 flex items-center gap-2.5"><span className="w-9 h-9 rounded-full gold-grad text-white font-display font-bold flex items-center justify-center">{brand.name.charAt(0)}</span><div><p className="text-sm font-semibold leading-none">{brand.name}</p><p className="text-[.68rem] muted mt-1">Sponsored · {time}</p></div><Facebook size={16} className="ml-auto text-[#FF8FA3]" /></div>
                  <div className="mx-4 mb-3 rounded-xl h-28 gold-grad flex items-center justify-center text-white/70 font-display text-lg px-4 text-center">{attach || 'Your media preview'}</div>
                  <p className="px-4 text-sm leading-relaxed whitespace-pre-line">{caption}</p>
                  <p className="px-4 pb-4 pt-2 text-sm text-[#FF8FA3]">{tags}</p>
                </div>
              )}
              {previewFor('Instagram') && (
                <div className="rounded-xl overflow-hidden border" style={{ borderColor: 'var(--line2)', background: 'var(--bg2)' }}>
                  <div className="px-4 py-3 flex items-center gap-2.5"><span className="w-9 h-9 rounded-full gold-grad text-white font-display font-bold flex items-center justify-center">{brand.name.charAt(0)}</span><div><p className="text-sm font-semibold leading-none">{brand.name.toLowerCase().replace(/\s/g, '')}</p><p className="text-[.68rem] muted mt-1">Original audio · {time}</p></div><Instagram size={16} className="ml-auto text-pink-300" /></div>
                  <div className="mx-4 mb-3 rounded-xl aspect-square gold-grad flex items-center justify-center text-white/70 font-display text-lg px-4 text-center" style={{ background: 'linear-gradient(150deg,#521D2A,#141416 60%,#08090C)' }}><span className="text-brand">{attach || 'Your media preview'}</span></div>
                  <p className="px-4 text-sm leading-relaxed whitespace-pre-line"><b>{brand.name.toLowerCase().replace(/\s/g, '')}</b> {caption}</p>
                  <p className="px-4 pb-4 pt-2 text-sm text-[#FF8FA3]">{tags}</p>
                </div>
              )}
              {!previewFor('Facebook') && !previewFor('Instagram') && <p className="muted text-sm">Select a platform to preview.</p>}
            </div>
          </div>

          <div className="panel overflow-hidden">
            <h3 className="font-display text-2xl font-bold px-6 pt-6 pb-3">Drafts & approval queue</h3>
            {drafts.length === 0 && posts.filter(p => p.status === 'pending-approval').length === 0
              ? <p className="px-6 pb-6 muted text-sm">No drafts yet. Generate a caption above and save it as a draft.</p>
              : posts.filter(p => ['draft', 'pending-approval'].includes(p.status)).map(p => (
                <div key={p.id} className="flex flex-wrap items-center gap-3 px-6 py-3.5 border-t" style={{ borderColor: 'var(--line2)' }}>
                  <div className="flex-1 min-w-[160px]"><p className="text-sm font-semibold">{p.title}</p><p className="text-xs muted mt-0.5">{p.date} · {p.platform} · {p.mode}</p></div>
                  <StatusBadge status={p.status} />
                  <button className="btn-gold px-3 py-2 text-xs" onClick={() => { setPosts(prev => prev.map(x => x.id === p.id ? { ...x, status: 'scheduled' } : x)); toast('Approved and scheduled.'); }}>Approve & Schedule</button>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}


function WorkspaceContentWorkflow({ title, caption, hashtags, platform, publishingMode }: { title: string; caption: string; hashtags: string; platform: string; publishingMode: string }) {
  const { configured, user } = useAuth();
  const { status, activeWorkspaceId, activeWorkspace, workspaceRole } = useWorkspace();
  const [items, setItems] = useState<Awaited<ReturnType<typeof listContentItems>>>([]);
  const [loadedForWorkspaceId, setLoadedForWorkspaceId] = useState<string | null>(null);
  const requestSequence = useRef(0);
  const [assignments, setAssignments] = useState<ClientContentAssignmentRow[]>([]);
  const [reviews, setReviews] = useState<ContentReviewRow[]>([]);
  const [clientIds, setClientIds] = useState<string[]>([]);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const canAssign = workspaceRole === 'workspace_owner' || workspaceRole === 'workspace_admin';
  const isClient = workspaceRole === 'workspace_client';

  const refresh = async () => {
    const sequence = ++requestSequence.current;
    if (!configured || !activeWorkspaceId || !workspaceRole || !user?.id || !supabase) {
      setItems([]); setAssignments([]); setReviews([]); setClientIds([]); setLoadedForWorkspaceId(null); setLoading(false);
      return;
    }
    setLoading(true); setError('');
    try {
      const [contentRows, assignmentRows, reviewRows] = await Promise.all([
        listContentItems(activeWorkspaceId, workspaceRole),
        listClientContentAssignments(activeWorkspaceId, workspaceRole, user.id),
        listContentReviews(activeWorkspaceId, workspaceRole, user.id),
      ]);
      if (sequence !== requestSequence.current) return;
      setItems(contentRows); setAssignments(assignmentRows); setReviews(reviewRows); setLoadedForWorkspaceId(activeWorkspaceId);
      if (canAssign) {
        const { data, error: memberError } = await supabase.from('workspace_members').select('user_id')
          .eq('workspace_id', activeWorkspaceId).eq('role', 'workspace_client');
        if (memberError) throw new Error('CLIENT_MEMBER_LIST_FAILED');
        if (sequence === requestSequence.current) setClientIds((data ?? []).map(row => row.user_id));
      } else setClientIds([]);
    } catch (cause) { if (sequence === requestSequence.current) setError(cause instanceof Error ? cause.message : 'CONTENT_WORKFLOW_LOAD_FAILED'); }
    finally { if (sequence === requestSequence.current) setLoading(false); }
  };

  useEffect(() => {
    void refresh();
    return () => { requestSequence.current++; };
  }, [configured, activeWorkspaceId, workspaceRole, user?.id]);

  const assign = async (contentItemId: string) => {
    if (!activeWorkspaceId || !workspaceRole || !user?.id || !selectedClientId) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const row = await assignContentToClient(activeWorkspaceId, workspaceRole, contentItemId, selectedClientId, user.id);
      setAssignments(rows => [row, ...rows.filter(existing => !(existing.content_item_id === row.content_item_id && existing.client_user_id === row.client_user_id))]);
      setNotice('Content assigned to the selected Client.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'CONTENT_ASSIGNMENT_FAILED'); }
    finally { setSaving(false); }
  };

  const review = async (contentItemId: string, decision: 'approved' | 'changes_requested') => {
    if (!activeWorkspaceId || !workspaceRole || !user?.id) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const row = await submitContentReview(activeWorkspaceId, workspaceRole, user.id, contentItemId, decision, feedback[contentItemId] ?? null);
      setReviews(rows => [row, ...rows]);
      setNotice(decision === 'approved' ? 'Approval recorded. Publishing status was not changed.' : 'Change request recorded for the workspace team.');
      setFeedback(values => ({ ...values, [contentItemId]: '' }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'CONTENT_REVIEW_FAILED'); }
    finally { setSaving(false); }
  };

  return <section className="panel p-6 space-y-4" aria-label="Workspace content and client approvals">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="eyebrow">Workspace database</p><h3 className="font-display text-2xl font-bold">Content assignments & approvals</h3>
        <p className="text-xs muted mt-1">{activeWorkspace?.name ?? 'Workspace not selected'} · {workspaceRole?.replace(/_/g, ' ') ?? 'Access unresolved'}</p></div>
      {configured && activeWorkspaceId && workspaceRole && !isClient && <span className="text-xs muted">Use the editor below to create or update workspace drafts.</span>}
    </div>
    {!configured ? <p className="text-sm muted">Demo mode: this panel does not write to a live workspace database. Use the local preview controls above.</p>
    : status === 'loading' ? <p className="text-sm muted">Verifying workspace membership…</p>
    : !activeWorkspaceId || !workspaceRole ? <p className="text-sm muted">A verified workspace membership and selected workspace are required. No local preview data is shown as live content.</p>
    : <>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-400">{notice}</p>}
      {loading || loadedForWorkspaceId !== activeWorkspaceId ? <p className="text-sm muted">Loading workspace content…</p> : items.length === 0
        ? <p className="text-sm muted">No content is currently visible in this workspace. Client users only receive rows allowed by their explicit assignments and database RLS.</p>
        : <div className="space-y-3">{items.map(item => {
          const assigned = assignments.filter(row => row.content_item_id === item.id);
          const itemReviews = reviews.filter(row => row.content_item_id === item.id);
          return <article key={item.id} className="rounded-xl border p-4 space-y-3" style={{ borderColor: 'var(--line2)' }}>
            <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h4 className="font-semibold">{item.title || 'Untitled content'}</h4><p className="text-xs muted mt-1">{item.platform} · {item.status.replace(/_/g, ' ')} · {new Date(item.created_at).toLocaleString()}</p></div><span className="text-[.65rem] rounded-full border px-2 py-1" style={{ borderColor: 'var(--line2)' }}>{item.content_type}</span></div>
            {item.caption && <p className="text-sm whitespace-pre-wrap leading-relaxed">{item.caption}</p>}
            {item.hashtags && <p className="text-xs text-brand">{item.hashtags}</p>}
            {canAssign && <div className="flex flex-wrap gap-2 items-center">
              <select className="input text-xs min-w-[220px]" value={selectedClientId} onChange={event => setSelectedClientId(event.target.value)}><option value="">Choose a Client member…</option>{clientIds.map(id => <option key={id} value={id}>Client · {id.slice(0, 8)}</option>)}</select>
              <button type="button" className="btn-ghost px-3 py-2 text-xs" disabled={saving || !selectedClientId || clientIds.length === 0} onClick={() => void assign(item.id)}>Assign</button>
              <span className="text-xs muted">{assigned.length} client assignment(s)</span>
            </div>}
            {isClient && <div className="space-y-2">
              <textarea className="input min-h-[68px] text-sm" value={feedback[item.id] ?? ''} maxLength={5000} onChange={event => setFeedback(values => ({ ...values, [item.id]: event.target.value }))} placeholder="Optional feedback for the workspace team (max 5,000 characters)" />
              <div className="flex flex-wrap gap-2"><button type="button" disabled={saving} className="btn-gold px-3 py-2 text-xs" onClick={() => void review(item.id, 'approved')}>Approve content</button><button type="button" disabled={saving} className="btn-ghost px-3 py-2 text-xs" onClick={() => void review(item.id, 'changes_requested')}>Request changes</button></div>
            </div>}
            {itemReviews.length > 0 && <div className="border-t pt-2 space-y-1" style={{ borderColor: 'var(--line2)' }}><p className="text-xs font-semibold">Review history</p>{itemReviews.map(row => <p key={row.id} className="text-xs muted">{row.decision.replace(/_/g, ' ')} · {new Date(row.created_at).toLocaleString()}{row.feedback ? ` — ${row.feedback}` : ''}</p>)}</div>}
          </article>;
        })}</div>}
      <button type="button" className="btn-ghost px-3 py-2 text-xs" disabled={loading || saving} onClick={() => void refresh()}>Refresh workspace content</button>
    </>}
    <p className="text-[.7rem] muted">Approval records are separate from publishing. No post is automatically scheduled, published, or sent to Meta by this workflow.</p>
  </section>;
}


const IMAGE_STYLES = [
  { name: 'Luxury advertising', grad: 'linear-gradient(150deg,#FF1738,#521D2A)', hint: 'cinematic light, obsidian backdrop, gold rim lighting' },
  { name: 'Food photography', grad: 'linear-gradient(150deg,#8A4B2A,#521D2A)', hint: 'overhead styling, steam, rich texture, natural light' },
  { name: 'Product photography', grad: 'linear-gradient(150deg,#141416,#08090C)', hint: 'studio product shot, soft shadows, premium reflections' },
  { name: 'Minimalist design', grad: 'linear-gradient(150deg,#F7F5F0,#FF1738)', hint: 'clean composition, generous negative space, ivory tones' },
  { name: 'Business promotion', grad: 'linear-gradient(150deg,#141416,#FF1738)', hint: 'confident corporate composition, crimson and black palette' },
  { name: 'Lifestyle marketing', grad: 'linear-gradient(150deg,#521D2A,#141416)', hint: 'warm lifestyle scene, authentic moments, golden hour' },
  { name: 'Seasonal campaigns', grad: 'linear-gradient(150deg,#521D2A,#FF1738)', hint: 'seasonal props, festive warmth, premium styling' },
];

interface SessionImage { name: string; url?: string; storageKey?: string; mediaId?: string; availability?: 'legacy_unavailable' | 'unavailable' }

export function ImageStudio() {
  const { configured, user } = useAuth();
  const workspace = useWorkspace();
  if (configured && workspace.workspaceRole && !canUseImageStudio(workspace.workspaceRole)) {
    return <section className="panel p-8 max-w-2xl"><p className="eyebrow mb-2">Client access</p><h2 className="font-display text-2xl font-bold mb-3">Image Studio is not available in review-only mode</h2><p className="muted text-sm leading-relaxed">Image uploads and editing are workspace creation tools. Client members can review assigned content in Content Studio, but cannot create or modify media assets.</p></section>;
  }
  const scopeKey = `${user?.id ?? 'demo'}:${workspace.activeWorkspaceId ?? 'demo'}:${workspace.workspaceRole ?? 'none'}`;
  return <ImageStudioEditor key={scopeKey} workspaceId={workspace.activeWorkspaceId} workspaceRole={workspace.workspaceRole} configured={configured} />;
}

function ImageStudioEditor({ workspaceId, workspaceRole, configured }: { workspaceId: string | null; workspaceRole: import('../lib/workspaceContext').WorkspaceRole | null; configured: boolean }) {
  const { toast, log, media, setMedia, brand, setPosts } = useStore();
  const [prompt, setPrompt] = useState(`Signature dish on a dark slate plate, ${brand.name}, cinematic`);
  const [style, setStyle] = useState(IMAGE_STYLES[1].name);
  const [ratio, setRatio] = useState('4:5');
  const [showSetup, setShowSetup] = useState(false);
  const [seed, setSeed] = useState(1);
  const [images, setImages] = useState<SessionImage[]>(() => media.map(m => ({ name: m })));
  const [selected, setSelected] = useState('');
  const [editInstruction, setEditInstruction] = useState('');
  const [editing, setEditing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const sel = IMAGE_STYLES.find(s => s.name === style) || IMAGE_STYLES[0];
  const enhanced = useMemo(() => `${prompt.trim() || 'Premium marketing visual'} — ${sel.hint}, ${ratio} composition, ultra-detailed, brand palette of obsidian black and royal gold.`, [prompt, sel, ratio]);
  const selectedImage = images.find(i => i.name === selected);
  const runtimeHint = useMemo(() => inspectImageRuntime(), []);

  useEffect(() => {
    if (!configured || !workspaceId || !workspaceRole) return;
    let cancelled = false;
    void listMediaAssets(workspaceId, workspaceRole).then(async rows => {
      const assets: SessionImage[] = await Promise.all(rows.filter(row => row.kind === 'image').map(async row => {
        const isWorkspaceMedia = Boolean(row.storage_key && row.storage_key.startsWith(workspaceId + '/' + row.id + '/'));
        const isLegacyMedia = isLegacyWorkspaceMediaKey(row.storage_key, workspaceId);
        // Legacy media/<workspace>/<folder>/<filename> objects are not in the
        // current workspace-media inspection lifecycle. Do not mislabel them
        // as text briefs or bypass validation with a direct Storage URL.
        const url = isWorkspaceMedia ? await signedWorkspaceMediaUrl(row.id, workspaceId) : null;
        const availability: SessionImage['availability'] = url
          ? undefined
          : isLegacyMedia ? 'legacy_unavailable' : row.storage_key ? 'unavailable' : undefined;
        return {
          name: row.prompt || 'Workspace image ' + row.id.slice(0, 8),
          url: url ?? undefined,
          storageKey: row.storage_key ?? undefined,
          mediaId: isWorkspaceMedia ? row.id : undefined,
          availability,
        };
      }));
      if (!cancelled) {
        setImages(current => {
          const localEntries = current.filter(item => !item.storageKey);
          return [...assets, ...localEntries];
        });
      }
    }).catch(() => {
      if (!cancelled) toast('Could not load the selected workspace media library.', 'err');
    });
    return () => { cancelled = true; };
  }, [configured, workspaceId, workspaceRole]);

  const attachToPost = async () => {
    const title = `Image post — ${prompt.slice(0, 36) || 'Untitled'}`;
    const caption = generateCaption(prompt, brand, 'Both');
    const hashtags = hashtagsFor(prompt, brand);
    if (configured) {
      if (!workspaceId || !workspaceRole) { toast('A verified workspace is required to create a post draft.', 'err'); return; }
      try {
        await createWorkspaceContent(workspaceId, workspaceRole, { title, caption, hashtags, platform: 'Both', publishingMode: 'approval_required' });
        toast('Workspace post draft created. The selected image remains in the media library; linking media directly to content is not available yet.');
      } catch (cause) {
        toast(cause instanceof Error ? cause.message : 'Could not create the workspace post draft.', 'err');
        return;
      }
    } else {
      setPosts(prev => [{
        id: uid(), title, caption, hashtags,
        platform: 'Both', date: addDays(1), time: '18:00', status: 'draft', type: 'Post', mode: 'Automatic', media: selectedImage?.name || `${style} · ${ratio}`,
      }, ...prev]);
      toast('Image brief added to a local demo draft.');
    }
    log(`Image post draft created: ${style}`);
  };

  const onUpload = async (f: File) => {
    if (configured && (!workspaceId || !supabase)) { toast('A verified workspace is required to upload media.', 'err'); return; }
    const v = validateMediaFile(f, 'image');
    if (!v.ok) { toast(v.error as string, 'err'); return; }
    if (configured && workspaceId) {
      try {
        const uploaded = await uploadWorkspaceImage(f, workspaceId);
        const url = await signedWorkspaceMediaUrl(uploaded.mediaId, workspaceId);
        if (!url) throw new Error('MEDIA_DOWNLOAD_URL_UNAVAILABLE');
        setImages(prev => [{ name: f.name, url, storageKey: uploaded.storageKey, mediaId: uploaded.mediaId }, ...prev]);
        setSelected(f.name);
        toast('“' + f.name + '” uploaded and validated in private workspace storage.');
        log('Uploaded and validated workspace image: ' + f.name);
      } catch (e) {
        toast('Image upload failed; the file was not added to the workspace library: ' + (e instanceof Error ? e.message : 'unknown error'), 'err');
      }
      return;
    }
    const url = URL.createObjectURL(f);
    setImages(prev => [{ name: f.name, url }, ...prev]);
    setMedia(m => [f.name, ...m]);
    setSelected(f.name);
    toast('“' + f.name + '” is available in this browser only; no workspace upload was attempted.', 'info');
    log('Uploaded local demo image: ' + f.name);
  };

  const saveBrief = () => {
    setImages(prev => [{ name: enhanced }, ...prev]);
    setMedia(m => [enhanced, ...m]);
    toast('Brief saved to this browser’s local media library.', 'info');
    log('Image brief saved to library');
  };

  const aiEdit = async () => {
    if (!workspaceId || !configured || !supabase) { toast('Image editing requires a signed-in workspace.', 'err'); return; }
    const src = selectedImage;
    if (!src?.url) {
      toast(src?.availability === 'legacy_unavailable'
        ? 'This image uses the previous media storage format and is not accessible in the current private workspace library. Re-upload the original file using Upload to Library before editing.'
        : 'Pick an available uploaded image as the edit source first — text briefs have no pixels to edit.', 'err');
      return;
    }
    if (editInstruction.trim().length < 3) { toast('Describe the edit first — e.g. “warmer light, darker background”.', 'err'); return; }
    if (!config.aiImageGenerationEnabled) { setShowSetup(true); return; }
    setEditing(true);
    try {
      let sourceMediaId = src.mediaId;
      if (!sourceMediaId) {
        const blob = await (await fetch(src.url)).blob();
        const file = new File([blob], 'source-' + Date.now() + '.png', { type: blob.type || 'image/png' });
        sourceMediaId = (await uploadWorkspaceImage(file, workspaceId)).mediaId;
      }
      const out = await generateWorkspaceImage(workspaceId, editInstruction.trim(), ratio, sourceMediaId);
      const name = 'Edit of ' + src.name + ' — ' + editInstruction.trim().slice(0, 40);
      setImages(prev => [{ name, url: out.signedUrl, storageKey: out.storageKey, mediaId: out.mediaId }, ...prev]);
      setSelected(name);
      toast('AI edit generated and saved as a new private workspace asset; your source image is unchanged.');
      log('AI image edit created and persisted');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'AI edit failed. Your source image was not changed.', 'err');
    } finally {
      setEditing(false);
    }
  };

  const generateImage = async () => {
    if (!configured || !workspaceId || !supabase) { toast('Live image generation requires a signed-in workspace.', 'err'); return; }
    if (!config.aiImageGenerationEnabled) { setShowSetup(true); return; }
    if (prompt.trim().length < 8) { toast('Add a more detailed image prompt first.', 'err'); return; }
    setGenerating(true);
    try {
      const out = await generateWorkspaceImage(workspaceId, enhanced, ratio);
      const name = 'AI image · ' + prompt.trim().slice(0, 48);
      setImages(prev => [{ name, url: out.signedUrl, storageKey: out.storageKey, mediaId: out.mediaId }, ...prev]);
      setSelected(name);
      toast('AI image generated and saved to private workspace storage.');
      log('AI image generated and persisted');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'AI image generation failed.', 'err');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div>
      <PageHead eyebrow="AI Image Studio" title="Visuals worthy of your brand." sub="Prompt, style and format marketing imagery in all ten production ratios. With a verified workspace, validated uploads and generated outputs use private workspace-media storage. Live AI requests stay disabled until explicit opt-in and server-side free-quota verification." />
      <div className="panel p-4 mb-5 text-sm" role="status">
        <p className="font-semibold mb-1">Any-PC compatibility · {runtimeHint.tier === 'limited' ? 'Lightweight client mode' : runtimeHint.tier === 'capable' ? 'Browser client ready' : 'Compatibility not fully detectable'}</p>
        <p className="muted leading-relaxed">{runtimeHint.recommendation} PROMORA does not require an NVIDIA GPU in the browser. The actual generation engine must run on a reachable host; a low-powered PC can still use the editor, upload, history and downloads.</p>
      </div>
      <div className="grid xl:grid-cols-[1fr_1.1fr] gap-5 items-start">
        <div className="panel-gold p-6 space-y-4">
          <h3 className="font-display text-2xl font-bold flex items-center gap-2"><ImageIcon size={19} className="text-brand" /> Text-to-image</h3>
          <div className="rounded-xl border border-brand/30 bg-brand/10 px-4 py-3.5 text-sm flex gap-3" role="note">
            <AlertTriangle size={18} className="text-brand shrink-0 mt-0.5" />
            <p className="leading-relaxed">Live image generation is {config.aiImageGenerationEnabled ? 'enabled' : 'disabled'}. <button className="text-brand font-bold underline underline-offset-2" onClick={() => setShowSetup(true)}>View setup steps</button> — generation and editing use the server-side AI endpoint; no provider key is exposed in the browser.</p>
          </div>
          <Field label="Prompt"><textarea className="input min-h-[96px]" value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="Describe the image you want…" /></Field>
          <Field label="Enhanced prompt (sent to provider)"><div className="input !cursor-default text-[.82rem] leading-relaxed muted min-h-[64px]">{enhanced}</div></Field>
          <Field label="Style">
            <div className="flex flex-wrap gap-2">{IMAGE_STYLES.map(s => <button type="button" key={s.name} onClick={() => setStyle(s.name)} className={`chip ${style === s.name ? 'active' : ''}`}>{s.name}</button>)}</div>
          </Field>
          <Field label="Aspect ratio">
            <div className="flex gap-2 flex-wrap">{ASPECT_RATIOS.map(r => <button type="button" key={r.label} onClick={() => setRatio(r.label)} className={`chip ${ratio === r.label ? 'active' : ''}`}>{r.label}</button>)}</div>
          </Field>
          <div className="flex flex-wrap gap-2">
            <button disabled={generating} className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2 disabled:opacity-60" onClick={() => void generateImage()}><Wand2 size={16} /> {generating ? "Generating…" : "Generate Image"}</button>
            <button className="btn-ghost px-4 py-3 text-sm inline-flex items-center gap-2" onClick={() => { setSeed(s => s + 1); toast('Prompt variation created — same brief, fresh composition seed.'); }}><RefreshCw size={15} /> Regenerate Brief</button>
            <button className="btn-ghost px-4 py-3 text-sm inline-flex items-center gap-2" disabled={configured && (!workspaceId || !workspaceRole)} onClick={() => void attachToPost()}><Check size={15} /> {configured ? 'Create Workspace Post Draft' : 'Add to Demo Post Draft'}</button>
          </div>
          <button className="btn-ghost w-full py-3 text-sm inline-flex items-center justify-center gap-2" onClick={saveBrief}>
            <Save size={15} /> Save Brief to Local Media Library
          </button>
        </div>

        <div className="space-y-5">
          <div className="panel p-6">
            <div className="flex items-center justify-between mb-4"><h3 className="font-display text-2xl font-bold">Preview</h3><span className="text-xs muted">{selectedImage?.url ? selectedImage.name : `Style frame · ${style} · ${ratio} · v${seed}`}</span></div>
            {selectedImage?.url ? (
              <img src={selectedImage.url} alt={selectedImage.name} className="w-full rounded-xl object-cover" style={{ aspectRatio: ratio.replace(':', '/'), maxHeight: 520 }} />
            ) : (
              <div className="rounded-xl flex items-center justify-center text-center px-6 transition-all" style={{ background: sel.grad, aspectRatio: ratio.replace(':', '/'), maxHeight: 520 }}>
                <div>
                  <p className="font-display text-xl sm:text-2xl text-white/95 max-w-md leading-snug">“{prompt.trim() || 'Your image prompt'}”</p>
                  <p className="text-white/60 text-xs mt-3 tracking-widest uppercase font-bold">{brand.name} · {style}</p>
                  <p className="text-white/45 text-[.68rem] mt-2">Style preview — the generated image appears here after the server-side AI request succeeds.</p>
                </div>
              </div>
            )}
            <div className="flex gap-2 mt-4 flex-wrap">
              <label className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2 cursor-pointer">
                <Upload size={15} /> Upload to Library
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void onUpload(f); e.target.value = ''; }} />
              </label>
              {selectedImage?.url && (
                <a href={selectedImage.url} download={selectedImage.name} className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2"><Download size={15} /> Download</a>
              )}
              <Link to="/app/content" className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2"><PenSquare size={15} /> Open in Content Studio</Link>
            </div>
          </div>

          <div className="panel p-6 space-y-3">
            <h3 className="font-display text-2xl font-bold flex items-center gap-2"><Wand2 size={19} className="text-brand" /> AI edit</h3>
            <p className="text-sm muted leading-relaxed">
              Source: <b className="text-white">{selectedImage ? selectedImage.name : 'none selected'}</b>
              {selectedImage && !selectedImage.url ? ' — this library entry is a text brief without an image file. Upload the image to edit it.' : ' — the original is preserved; the edit is saved as a new image.'}
              {!config.aiImageGenerationEnabled && ' Live AI generation is disabled by the application feature flag.'}
            </p>
            <Field label="Edit instruction">
              <input className="input" value={editInstruction} onChange={e => setEditInstruction(e.target.value)} placeholder="e.g. Warmer golden light, darker background, more negative space" />
            </Field>
            <button className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2" disabled={editing} onClick={() => void aiEdit()}>
              <Sparkles size={15} /> {editing ? 'Editing…' : 'AI Edit Selected Image'}
            </button>
          </div>

          <div className="panel p-6">
            <h3 className="font-display text-2xl font-bold mb-4">{configured ? 'Image history & workspace library' : 'Local media library'}</h3>
            {images.length === 0
              ? <p className="muted text-sm">Nothing saved yet. Save a brief or upload an image above.</p>
              : <ul className="space-y-2.5">{images.map((m, i) => (
                <li key={`${m.name}-${i}`}>
                  <button type="button" onClick={() => setSelected(m.name)} className={`w-full flex items-center gap-3 rounded-xl px-4 py-3 text-sm text-left border transition ${selected === m.name ? 'border-brand/50 bg-brand/10' : ''}`}
                    style={selected === m.name ? undefined : { background: 'var(--bg2)', borderColor: 'var(--line2)' }}>
                    <ImageIcon size={16} className="text-brand shrink-0" />
                    <span className="flex-1 line-clamp-1">{m.name}</span>
                    <span className="text-[.65rem] font-bold tracking-widest uppercase shrink-0" style={{ color: 'var(--muted)' }}>{m.url ? 'Image' : m.availability === 'legacy_unavailable' ? 'Legacy · re-upload' : m.availability === 'unavailable' ? 'Unavailable' : 'Brief'}</span>
                  </button>
                </li>))}</ul>}
            <p className="text-xs muted mt-3">Every generated or edited image is saved as a separate asset, so the original and earlier outputs remain available here as image history. Select any item to preview it or use it as the next AI-edit source. Workspace uploads are size/MIME-validated and stored in private workspace-media storage — external image URLs are never fetched.</p>
          </div>
        </div>
      </div>
      <Modal open={showSetup} onClose={() => setShowSetup(false)} title="Enable server-side AI image generation">
        <div className="space-y-3 text-sm muted leading-relaxed">
          <p>Live Image Studio calls the server-side ai-image-generate Edge Function. Provider keys never enter browser code:</p>
          <ol className="list-decimal pl-5 space-y-2">
            <li>Deploy ai-image-generate and media-storage with JWT verification enabled. Image generation and editing create new validated assets in the private workspace-media bucket; source images are never overwritten.</li>
            <li>The current default Gemini image model has no free-tier generation quota. Keep PROMORA_AI_IMAGE_GENERATION_ENABLED and VITE_ENABLE_AI_IMAGE_GENERATION false; do not enable this endpoint under the $0-only policy. Never expose a provider key through VITE_.</li>
            <li>Use the compatibility adapters already present on the AI backend foundation branch. Do not apply the foundation-only 20261213190000_ai_backend_foundation_compatibility.sql migration to Hosted Staging; its pre-DDL guard intentionally rejects the observed Staging schema lineage. No database migration is required to use the current Staging adapter.</li>
          </ol>
          <p>Until the opt-in flag and server provider configuration are enabled, no AI request is sent. Local briefs remain available; validated uploads can still be stored in the workspace.</p>
          <button className="btn-gold w-full py-3 text-sm mt-2" onClick={() => setShowSetup(false)}>Got it</button>
        </div>
      </Modal>
    </div>
  );
}

