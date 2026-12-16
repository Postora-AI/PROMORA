import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { PenSquare, Image as ImageIcon, Video, Sparkles, Save, CalendarDays, Check, Upload, RefreshCw, Download, Play, Pause, Wand2, Facebook, Instagram, Clock3, AlertTriangle } from 'lucide-react';
import { PageHead, StatusBadge, DemoBadge, Field, Modal, EmptyState } from '../components/ui';
import { useStore, uid, addDays, generateCaption, hashtagsFor, cap, type Platform, type Post } from '../lib/store';
import { useAuth } from '../lib/auth';
import { useWorkspace } from '../lib/WorkspaceProvider';
import { supabase, config } from '../lib/supabase';

const PLATFORM_CHIPS: Platform[] = ['Facebook', 'Instagram', 'Both'];

async function persistGeneratedMedia(kind: 'image' | 'video', base64: string, mimeType: string, workspaceId: string) {
  if (!supabase) throw new Error('storage_not_configured');
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
  const blob = new Blob([bytes], { type: mimeType });
  const { data: upload, error: requestError } = await supabase.functions.invoke('media-storage', {
    body: { action: 'create_upload', workspace_id: workspaceId, kind, content_type: mimeType, size_bytes: blob.size },
  });
  if (requestError || typeof upload?.media_id !== 'string' || typeof upload?.storage_key !== 'string' || typeof upload?.token !== 'string' || typeof upload?.bucket !== 'string') {
    throw new Error(typeof upload?.error === 'string' ? upload.error : 'media_upload_url_failed');
  }
  const { error: uploadError } = await supabase.storage.from(upload.bucket).uploadToSignedUrl(
    upload.storage_key, upload.token, blob, { contentType: mimeType, upsert: false },
  );
  if (uploadError) throw new Error('media_binary_upload_failed');
  const { data: completed, error: completeError } = await supabase.functions.invoke('media-storage', {
    body: { action: 'complete_upload', workspace_id: workspaceId, media_id: upload.media_id },
  });
  if (completeError || completed?.validation_status !== 'validated') {
    throw new Error(typeof completed?.error === 'string' ? completed.error : 'media_validation_failed');
  }
  return upload.media_id as string;
}


function PlatformChips({ value, onChange }: { value: Platform; onChange: (p: Platform) => void }) {
  return <div className="flex gap-2 flex-wrap">{PLATFORM_CHIPS.map(p => <button type="button" key={p} onClick={() => onChange(p)} className={`chip ${value === p ? 'active' : ''}`}>{p === 'Both' ? 'Both platforms' : p}</button>)}</div>;
}

export function ContentStudio() {
  const { brand, posts, setPosts, toast, log, media } = useStore();
  const { configured, user } = useAuth();
  const { status: workspaceStatus, workspaces, activeWorkspace, activeWorkspaceId: workspaceId, selectWorkspace } = useWorkspace();
  const [topic, setTopic] = useState('Our new seasonal menu is here');
  const [platform, setPlatform] = useState<Platform>('Both');
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState('');
  const [mode, setMode] = useState<Post['mode']>('Automatic');
  const [date, setDate] = useState(addDays(2)); const [time, setTime] = useState('18:00');
  const [attach, setAttach] = useState('');
  const [busy, setBusy] = useState(false);
  const [privacyAcknowledged, setPrivacyAcknowledged] = useState(false);
  const [persistedPosts, setPersistedPosts] = useState<Post[]>([]);
  const [loadingPersistedPosts, setLoadingPersistedPosts] = useState(false);

  useEffect(() => {
    let active = true;
    setPersistedPosts([]);
    if (!supabase || !workspaceId) return () => { active = false; };
    setLoadingPersistedPosts(true);
    void (async () => {
      try {
        const { data, error } = await supabase!.from('content_items')
          .select('id,title,caption,hashtags,platform,content_type,status,scheduled_at,publishing_mode')
          .eq('workspace_id', workspaceId)
          .order('created_at', { ascending: false })
          .limit(100);
        if (error) throw error;
        const rows = (data ?? []) as Array<{
          id: string; title: string | null; caption: string | null; hashtags: string | null;
          platform: string; content_type: string; status: string; scheduled_at: string | null;
          publishing_mode: string;
        }>;
        const mapped: Post[] = rows.map(row => {
          const at = row.scheduled_at ? new Date(row.scheduled_at) : new Date();
          const date = [at.getFullYear(), String(at.getMonth() + 1).padStart(2, '0'), String(at.getDate()).padStart(2, '0')].join('-');
          const time = [String(at.getHours()).padStart(2, '0'), String(at.getMinutes()).padStart(2, '0')].join(':');
          const platform: Platform = row.platform === 'facebook' ? 'Facebook' : row.platform === 'instagram' ? 'Instagram' : 'Both';
          const status = row.status === 'pending_approval' || (row.status === 'draft' && row.publishing_mode === 'approval_required') ? 'pending-approval' : row.status;
          return {
            id: row.id, title: row.title || 'Untitled post', caption: row.caption || '', hashtags: row.hashtags || '',
            platform, date, time, status: status as Post['status'],
            type: row.content_type === 'video' ? 'Video' : row.content_type === 'reel' ? 'Reel' : 'Post',
            mode: row.publishing_mode === 'approval_required' ? 'Approval required' : 'Automatic',
            media: 'Workspace content',
          };
        });
        if (active) setPersistedPosts(mapped);
      } catch {
        if (active) toast('Could not load saved workspace content.', 'err');
      } finally {
        if (active) setLoadingPersistedPosts(false);
      }
    })();
    return () => { active = false; };
  }, [workspaceId]);

  const generate = async (e: FormEvent) => {
    e.preventDefault();
    if (topic.trim().length < 4) { toast('Add a topic first — e.g. “Weekend special” or “New menu launch”.', 'err'); return; }
    if (!configured || !user || !supabase || !workspaceId || !config.aiGenerationEnabled || !privacyAcknowledged) {
      toast('Live Gemini generation is unavailable: sign in to a workspace and ensure Preview AI is enabled.', 'err');
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('ai-generate', {
        body: {
          workspace_id: workspaceId,
          request_id: crypto.randomUUID(),
          privacy_acknowledged: privacyAcknowledged,
          prompt: [
            'Create a ready-to-publish social media caption and hashtags.',
            'Return exactly two sections: CAPTION: followed by the caption, then HASHTAGS: followed by 5-10 relevant hashtags.',
            'Do not invent prices, discounts, addresses, opening hours, testimonials, awards, or business facts.',
            'Write naturally in the brand language and tone.',
            'Brand: ' + brand.name + '. Industry: ' + brand.industry + '. Brand voice: ' + brand.tone + '.',
            'Audience: ' + brand.audience + '. Products/services: ' + brand.products + '. Location: ' + brand.location + '.',
            'Business description: ' + brand.description + '. Language: ' + brand.language + '. Objectives: ' + brand.objectives + '.',
            'Platform: ' + platform + '. Topic: ' + topic.trim() + '.',
          ].join('\n'),
        },
      });
      if (error || !data || typeof data.text !== 'string') {
        const message = (data as { error?: string } | null)?.error || error?.message || 'AI generation failed';
        throw new Error(message);
      }
      const generated = data.text as string;
      const captionPart = generated.match(/CAPTION:\s*([\s\S]*?)(?=HASHTAGS:|$)/i)?.[1]?.trim();
      const hashtagPart = generated.match(/HASHTAGS:\s*([\s\S]*)$/i)?.[1]?.trim();
      if (!captionPart || !hashtagPart || !/#\w+/.test(hashtagPart)) {
        throw new Error('Gemini returned an invalid caption/hashtag format. Please generate again.');
      }
      setCaption(captionPart);
      setTags(hashtagPart);
      toast('Live Gemini caption and hashtags generated successfully.');
      log('Gemini content generated for ' + platform);
    } catch (error) {
      toast('Gemini generation failed: ' + (error instanceof Error ? error.message : 'unknown error') + '. No local template was substituted.', 'err');
    } finally {
      setBusy(false);
    }
  };
  const save = async (status: Post['status']) => {
    const postId = crypto.randomUUID();
    const requiresApproval = status === 'scheduled' && mode === 'Approval required';
    const post: Post = {
      id: postId, title: cap(topic.trim()) || 'Untitled post', caption, hashtags: tags, platform,
      date, time, status: requiresApproval ? 'pending-approval' : status,
      type: 'Post', mode, media: attach || 'Image brief',
    };
    if (configured && (!supabase || !workspaceId)) {
      toast('Select an accessible workspace before saving content.', 'err');
      return;
    }
    if (supabase && workspaceId) {
      const scheduledAt = status === 'scheduled' ? new Date(`${date}T${time}:00`).toISOString() : null;
      const { error } = await supabase.from('content_items').insert({
        id: postId,
        workspace_id: workspaceId,
        title: post.title,
        caption: post.caption,
        hashtags: post.hashtags,
        platform: platform.toLowerCase(),
        content_type: 'post',
        status: requiresApproval ? 'draft' : status,
        scheduled_at: scheduledAt,
        publishing_mode: mode === 'Approval required' ? 'approval_required' : 'automatic',
      });
      if (error) {
        toast('Could not save this item to the active workspace. No local copy was created.', 'err');
        return;
      }
      setPersistedPosts(prev => [post, ...prev.filter(item => item.id !== post.id)]);
    } else {
      setPosts(prev => [post, ...prev.filter(item => item.id !== post.id)]);
    }
    toast(status === 'draft' ? 'Saved to the active workspace.' : mode === 'Approval required' ? 'Saved to the workspace approval queue.' : 'Scheduled in the workspace. Publishing activates once accounts are connected.');
    log(`${status === 'draft' ? 'Draft saved' : 'Post queued'}: ${post.title}`);
  };

  const approveAndSchedule = async (post: Post) => {
    const isPersisted = persistedPosts.some(item => item.id === post.id);
    if (isPersisted && supabase && workspaceId) {
      const { error } = await supabase.from('content_items')
        .update({ status: 'scheduled', publishing_mode: 'automatic' })
        .eq('id', post.id)
        .eq('workspace_id', workspaceId);
      if (error) { toast('Could not update the saved workspace item.', 'err'); return; }
      setPersistedPosts(items => items.map(item => item.id === post.id ? { ...item, status: 'scheduled', mode: 'Automatic' } : item));
    }
    if (!configured) {
      setPosts(prev => prev.map(item => item.id === post.id ? { ...item, status: 'scheduled', mode: 'Automatic' } : item));
    }
    toast('Approved and scheduled in the active workspace.');
  };

  const studioPosts = configured ? persistedPosts : posts;
  const drafts = studioPosts.filter(p => p.status === 'draft');
  const previewFor = (p: Platform) => p === platform || platform === 'Both';

  return (
    <div>
      <PageHead eyebrow="Content Studio" title="Write once. Publish everywhere." sub={`Brand voice: ${brand.tone} · ${brand.name}. Generate original captions and hashtags with Gemini through the authenticated Staging AI service.`}><DemoBadge /></PageHead>
      <div className="grid xl:grid-cols-[1fr_1.15fr] gap-5 items-start">
        <div className="space-y-5">
          <form className="panel-gold p-6 space-y-4" onSubmit={generate}>
            <h3 className="font-display text-2xl font-bold flex items-center gap-2"><PenSquare size={19} className="text-brand" /> AI post generator</h3>
            {configured && workspaces.length > 1 && <Field label="Active workspace"><select className="input" value={workspaceId ?? ''} onChange={e => selectWorkspace(e.target.value)}><option value="">Select a workspace</option>{workspaces.map(w => <option key={w.id} value={w.id}>{w.name} · {w.role.replace('workspace_', '')}</option>)}</select></Field>}
            {configured && workspaceStatus === 'loading' && <p className="text-xs muted">Loading workspace access…</p>}
            {configured && workspaceStatus === 'error' && <p className="text-xs text-rose-300">Workspace access could not be verified. Live generation is unavailable.</p>}
            {configured && workspaceStatus === 'no-workspace' && <p className="text-xs text-rose-300">No workspace membership found. Live generation is unavailable.</p>}
            {configured && activeWorkspace && workspaces.length === 1 && <p className="text-xs muted">Workspace: {activeWorkspace.name}</p>}
            <Field label="Topic / idea"><input className="input" value={topic} onChange={e => setTopic(e.target.value)} placeholder="e.g. Weekend special — two-for-one desserts" /></Field>
            <Field label="Platforms"><PlatformChips value={platform} onChange={setPlatform} /></Field>
            <Field label="Publishing mode">
              <div className="grid grid-cols-2 gap-2">
                {(['Automatic', 'Approval required'] as const).map(m => (
                  <button type="button" key={m} onClick={() => setMode(m)} className={`py-2.5 rounded-xl text-sm font-semibold border ${mode === m ? 'gold-grad text-white border-transparent' : 'btn-ghost'}`}>{m === 'Automatic' ? 'Fully Automatic' : 'Approval Required'}</button>
                ))}
              </div>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date"><input type="date" className="input" value={date} onChange={e => setDate(e.target.value)} /></Field>
              <Field label="Time"><input type="time" className="input" value={time} onChange={e => setTime(e.target.value)} /></Field>
            </div>
            <Field label="Attach media" hint="Choose from your media library or add an image brief in the Image Studio.">
              <select className="input" value={attach} onChange={e => setAttach(e.target.value)}>
                <option value="">No attachment — image brief only</option>
                {(configured ? [] : media).map((m, i) => <option key={i} value={`Library media ${i + 1}`}>Library media {i + 1}</option>)}
                <option>Product photography brief</option><option>Luxury advertising brief</option><option>Food photography brief</option>
              </select>
            </Field>
            <label className="flex items-start gap-2.5 text-xs muted leading-relaxed"><input type="checkbox" className="mt-0.5" checked={privacyAcknowledged} onChange={e => setPrivacyAcknowledged(e.target.checked)} required /><span>I understand my campaign prompt and brand details will be sent to Google Gemini Free Tier, where submitted content may be used to improve Google products. I will not include sensitive personal data, passwords, or confidential client information. <a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noreferrer" className="underline">Google Gemini API terms</a>.</span></label>
            <button disabled={busy || !privacyAcknowledged} className="btn-gold w-full py-3.5 text-sm disabled:opacity-60 flex items-center justify-center gap-2">{busy ? <><RefreshCw size={16} className="animate-spin" /> Writing…</> : <><Sparkles size={16} /> Generate Caption & Hashtags</>}</button>
          </form>

          <div className="panel p-6 space-y-4">
            <Field label="Caption (editable)"><textarea className="input min-h-[130px]" value={caption} onChange={e => setCaption(e.target.value)} /></Field>
            <Field label="Hashtags (editable)"><textarea className="input" value={tags} onChange={e => setTags(e.target.value)} /></Field>
            <div className="flex flex-wrap gap-2">
              <button className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2" onClick={() => save('draft')}><Save size={15} /> Save as Draft</button>
              <button className="btn-gold px-4 py-2.5 text-sm inline-flex items-center gap-2" onClick={() => save('scheduled')}><CalendarDays size={15} /> {mode === 'Approval required' ? 'Send for Approval' : 'Schedule Post'}</button>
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
                  <div className="px-4 py-3 flex items-center gap-2.5"><span className="w-9 h-9 rounded-full gold-grad text-white font-display font-bold flex items-center justify-center">{brand.name.charAt(0)}</span><div><p className="text-sm font-semibold leading-none">{brand.name.toLowerCase().replace(/[\\s\\S]/g, '')}</p><p className="text-[.68rem] muted mt-1">Original audio · {time}</p></div><Instagram size={16} className="ml-auto text-pink-300" /></div>
                  <div className="mx-4 mb-3 rounded-xl aspect-square gold-grad flex items-center justify-center text-white/70 font-display text-lg px-4 text-center" style={{ background: 'linear-gradient(150deg,#521D2A,#141416 60%,#08090C)' }}><span className="text-brand">{attach || 'Your media preview'}</span></div>
                  <p className="px-4 text-sm leading-relaxed whitespace-pre-line"><b>{brand.name.toLowerCase().replace(/[\\s\\S]/g, '')}</b> {caption}</p>
                  <p className="px-4 pb-4 pt-2 text-sm text-[#FF8FA3]">{tags}</p>
                </div>
              )}
              {!previewFor('Facebook') && !previewFor('Instagram') && <p className="muted text-sm">Select a platform to preview.</p>}
            </div>
          </div>

          <div className="panel overflow-hidden">
            <h3 className="font-display text-2xl font-bold px-6 pt-6 pb-3">Drafts & approval queue</h3>
            {loadingPersistedPosts
              ? <p className="px-6 pb-6 muted text-sm">Loading saved workspace drafts…</p>
              : drafts.length === 0 && studioPosts.filter(p => p.status === 'pending-approval').length === 0
              ? <p className="px-6 pb-6 muted text-sm">No drafts yet. Generate a caption above and save it as a draft.</p>
              : studioPosts.filter(p => ['draft', 'pending-approval'].includes(p.status)).map(p => (
                <div key={p.id} className="flex flex-wrap items-center gap-3 px-6 py-3.5 border-t" style={{ borderColor: 'var(--line2)' }}>
                  <div className="flex-1 min-w-[160px]"><p className="text-sm font-semibold">{p.title}</p><p className="text-xs muted mt-0.5">{p.date} · {p.platform} · {p.mode}</p></div>
                  <StatusBadge status={p.status} />
                  <button className="btn-gold px-3 py-2 text-xs" onClick={() => { void approveAndSchedule(p); }}>Approve & Schedule</button>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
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

interface SessionImage { name: string; url?: string; storageKey?: string }
interface EditableMediaAsset { id: string }

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Could not read the source image.'));
    r.readAsDataURL(blob);
  });
}

export function ImageStudio() {
  const { toast, log, media, setMedia, brand, setPosts } = useStore();
  const { configured } = useAuth();
  const { activeWorkspaceId: workspaceId } = useWorkspace();
  const [prompt, setPrompt] = useState(`Signature dish on a dark slate plate, ${brand.name}, cinematic`);
  const [style, setStyle] = useState(IMAGE_STYLES[1].name);
  const [ratio, setRatio] = useState('4:5');
  const [showSetup, setShowSetup] = useState(false);
  const [seed, setSeed] = useState(1);
  const [generating, setGenerating] = useState(false);
  const [generatedImage, setGeneratedImage] = useState('');
  const [privacyAcknowledged, setPrivacyAcknowledged] = useState(false);
  const [editableAssets, setEditableAssets] = useState<EditableMediaAsset[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState('');
  const [selectedSourcePreview, setSelectedSourcePreview] = useState('');
  const [editPrompt, setEditPrompt] = useState('Improve the lighting and background while preserving the main subject.');
  const [loadingAssets, setLoadingAssets] = useState(false);
  const [editingImage, setEditingImage] = useState(false);
  const [editedImage, setEditedImage] = useState('');
  const sel = IMAGE_STYLES.find(s => s.name === style) || IMAGE_STYLES[0];
  const mediaEntries = configured ? editableAssets.map((asset, index) => `Workspace image ${index + 1} · ${asset.id.slice(0, 8)}`) : media;

  useEffect(() => {
    let active = true;
    setSelectedSourcePreview('');
    if (!supabase || !workspaceId || !selectedSourceId) return () => { active = false; };
    void supabase.functions.invoke('media-storage', {
      body: { action: 'create_download', workspace_id: workspaceId, media_id: selectedSourceId },
    }).then(({ data, error }) => {
      if (active && !error && typeof data?.signed_url === 'string') setSelectedSourcePreview(data.signed_url);
    }).catch(() => {
      if (active) toast('Could not preview the selected workspace image.', 'err');
    });
    return () => { active = false; };
  }, [workspaceId, selectedSourceId]);

  useEffect(() => {
    let active = true;
    setEditableAssets([]);
    setSelectedSourceId('');
    setSelectedSourcePreview('');
    setEditedImage('');
    if (!supabase || !workspaceId) return () => { active = false; };
    setLoadingAssets(true);
    void (async () => {
      try {
        const { data, error } = await supabase!.functions.invoke('media-storage', {
          body: { action: 'list_verified_images', workspace_id: workspaceId },
        });
        if (error || !Array.isArray(data?.items)) throw new Error('verified_media_list_unavailable');
        const verifiedIds = data.items
          .filter((item: { id?: unknown }) => typeof item?.id === 'string')
          .map((item: { id: string }) => item.id);
        if (active) setEditableAssets(verifiedIds.map((id: string) => ({ id })));
      } catch {
        if (active) toast('Could not load verified workspace images for editing.', 'err');
      } finally {
        if (active) setLoadingAssets(false);
      }
    })();
    return () => { active = false; };
  }, [workspaceId]);
  const enhanced = useMemo(() => `${prompt.trim() || 'Premium marketing visual'} — ${sel.hint}, ${ratio} composition, ultra-detailed, brand palette of obsidian black and royal gold.`, [prompt, sel, ratio]);

  const generateImage = () => {
    if (!config.aiGenerationEnabled || !supabase || !workspaceId) {
      setShowSetup(true);
      return;
    }
    if (!privacyAcknowledged) { toast('Please acknowledge the Gemini Free Tier data-use notice before generation.', 'err'); return; }
    if (prompt.trim().length < 8) { toast('Describe the image in at least 8 characters.', 'err'); return; }
    setGenerating(true);
    void (async () => {
      try {
        const { data, error } = await supabase!.functions.invoke('ai-image-generate', {
          body: {
            workspace_id: workspaceId,
            request_id: crypto.randomUUID(),
            privacy_acknowledged: privacyAcknowledged,
            prompt: enhanced,
            aspect_ratio: ratio === '4:5' ? '3:4' : ratio,
          },
        });
        if (error || typeof data?.image_data !== 'string' || typeof data?.mime_type !== 'string') {
          const reason = typeof data?.error === 'string' ? data.error : 'image_generation_failed';
          throw new Error(reason);
        }
        setGeneratedImage('data:' + data.mime_type + ';base64,' + data.image_data);
        try {
          const mediaId = await persistGeneratedMedia('image', data.image_data, data.mime_type, workspaceId!);
          setMedia(items => [`Saved image · ${mediaId.slice(0, 8)}`, ...items]);
          setEditableAssets(items => [{ id: mediaId }, ...items.filter(item => item.id !== mediaId)]);
          setSelectedSourceId(mediaId);
          toast('AI image generated and saved to private Workspace Storage.');
        } catch {
          toast('Image generated, but Workspace Storage could not save it. Download a local copy.', 'err');
        }
        log('AI image generated with Gemini');
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'image_generation_failed';
        toast(reason.includes('insufficient_credits') ? 'Not enough AI credits to generate this image.' : 'Image generation failed. Check Gemini setup and Preview deployment.', 'err');
      } finally { setGenerating(false); }
    })();
  };

  const editSelectedImage = async () => {
    if (!supabase || !workspaceId) { toast('Sign in and select a workspace before editing.', 'err'); return; }
    if (!selectedSourceId) { toast('Choose a verified image from this workspace first.', 'err'); return; }
    if (!privacyAcknowledged) { toast('Please acknowledge the Gemini Free Tier data-use notice before editing.', 'err'); return; }
    if (editPrompt.trim().length < 8) { toast('Describe the edit in at least 8 characters.', 'err'); return; }
    setEditingImage(true);
    try {
      const { data, error } = await supabase.functions.invoke('ai-image-edit', {
        body: {
          workspace_id: workspaceId,
          request_id: crypto.randomUUID(),
          source_media_id: selectedSourceId,
          prompt: editPrompt.trim(),
          aspect_ratio: ratio === '4:5' ? '3:4' : ratio,
          privacy_acknowledged: privacyAcknowledged,
        },
      });
      if (error || typeof data?.signed_url !== 'string' || typeof data?.media_id !== 'string') {
        throw new Error(typeof data?.error === 'string' ? data.error : 'image_edit_failed');
      }
      setEditedImage(data.signed_url);
      setGeneratedImage(data.signed_url);
      setEditableAssets(items => [{ id: data.media_id }, ...items.filter(item => item.id !== data.media_id)]);
      setSelectedSourcePreview(data.signed_url);
      setSelectedSourceId(data.media_id);
      toast('Edited image saved to private Workspace Storage.');
      log('AI image edited and saved');
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'image_edit_failed';
      toast(reason.includes('insufficient_credits') ? 'Not enough AI credits to edit this image.' : 'Image edit failed. Check the security gates and Preview deployment.', 'err');
    } finally { setEditingImage(false); }
  };

  const downloadImage = () => {
    if (!generatedImage) return;
    const link = document.createElement('a');
    link.href = generatedImage;
    link.download = 'promora-ai-image.png';
    link.click();
  };

  const attachToPost = async () => {
    const postId = crypto.randomUUID();
    const post: Post = {
      id: postId, title: `Image post — ${prompt.slice(0, 36) || 'Untitled'}`,
      caption: generateCaption(prompt, brand, 'Both'), hashtags: hashtagsFor(prompt, brand),
      platform: 'Both', date: addDays(1), time: '18:00', status: 'draft',
      type: 'Post', mode: 'Automatic', media: `${style} · ${ratio}`,
    };
    if (configured) {
      if (!supabase || !workspaceId) { toast('Select an accessible workspace before creating a post draft.', 'err'); return; }
      const { error } = await supabase.from('content_items').insert({
        id: postId, workspace_id: workspaceId, title: post.title, caption: post.caption,
        hashtags: post.hashtags, platform: 'both', content_type: 'post', status: 'draft',
        scheduled_at: null, publishing_mode: 'automatic',
      });
      if (error) { toast('Could not save the image post draft to this workspace.', 'err'); return; }
    } else {
      setPosts(prev => [post, ...prev]);
    }
    toast('Image brief attached to a saved workspace draft. Find it in Content Studio.');
    log(`Image attached to post: ${style}`);
  };

  return (
    <div>
      <PageHead eyebrow="AI Image Studio" title="Visuals worthy of your brand." sub="Prompt, style and format your marketing imagery. Generate original images with the configured Gemini image model. Generated images are automatically saved to private Workspace Storage when the storage service is available." />
      <div className="grid xl:grid-cols-[1fr_1.1fr] gap-5 items-start">
        <div className="panel-gold p-6 space-y-4">
          <h3 className="font-display text-2xl font-bold flex items-center gap-2"><ImageIcon size={19} className="text-gold" /> Text-to-image</h3>
          <div className="rounded-xl border border-gold/30 bg-gold/10 px-4 py-3.5 text-sm flex gap-3" role="note">
            <AlertTriangle size={18} className="text-gold shrink-0 mt-0.5" />
            <p className="leading-relaxed">Gemini image generation uses 20 workspace AI credits per image. Generated output is saved to private Workspace Storage after server-side file validation.</p>
          </div>
          <Field label="Prompt"><textarea className="input min-h-[96px]" value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="Describe the image you want…" /></Field>
          <Field label="Enhanced prompt (sent to provider)"><div className="input !cursor-default text-[.82rem] leading-relaxed muted min-h-[64px]">{enhanced}</div></Field>
          <Field label="Style">
            <div className="flex flex-wrap gap-2">{IMAGE_STYLES.map(s => <button type="button" key={s.name} onClick={() => setStyle(s.name)} className={`chip ${style === s.name ? 'active' : ''}`}>{s.name}</button>)}</div>
          </Field>
          <Field label="Aspect ratio">
            <div className="flex gap-2 flex-wrap">{['1:1', '4:5', '16:9', '9:16'].map(r => <button type="button" key={r} onClick={() => setRatio(r)} className={`chip ${ratio === r ? 'active' : ''}`}>{r}</button>)}</div>
          </Field>
          <div className="rounded-xl border p-4 space-y-3" style={{ borderColor: 'var(--line2)', background: 'var(--bg2)' }}>
            <div><h4 className="font-semibold">Edit a saved image</h4><p className="text-xs muted mt-1">Only validated images already stored in this active workspace can be edited.</p></div>
            <Field label="Source image">
              <select className="input" value={selectedSourceId} onChange={e => setSelectedSourceId(e.target.value)} disabled={loadingAssets || editableAssets.length === 0}>
                <option value="">{loadingAssets ? 'Loading verified images…' : editableAssets.length ? 'Choose a workspace image' : 'No verified workspace images found'}</option>
                {editableAssets.map((asset, index) => <option key={asset.id} value={asset.id}>Workspace image {index + 1} · {asset.id.slice(0, 8)}</option>)}
              </select>
            </Field>
            {selectedSourceId && selectedSourcePreview && <img src={selectedSourcePreview} alt="Selected workspace source image" className="max-h-48 w-full rounded-lg object-contain" />}
            <Field label="Describe the edit"><textarea className="input min-h-[76px]" value={editPrompt} onChange={e => setEditPrompt(e.target.value)} placeholder="Describe how the selected image should change…" /></Field>
            <button type="button" disabled={editingImage || !privacyAcknowledged || !selectedSourceId} className="btn-ghost w-full py-3 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50" onClick={editSelectedImage}><Wand2 size={15} /> {editingImage ? 'Editing image…' : 'Edit Selected Image · 20 credits'}</button>
            {editedImage && <p className="text-xs text-emerald-300">Edited version saved. It is now available as a source image.</p>}
          </div>
          <label className="flex items-start gap-2.5 text-xs muted leading-relaxed"><input type="checkbox" className="mt-0.5" checked={privacyAcknowledged} onChange={e => setPrivacyAcknowledged(e.target.checked)} required /><span>I understand my image prompt and brand details will be sent to Google Gemini Free Tier, where submitted content may be used to improve Google products. I will not include sensitive personal data, passwords, or confidential client information. <a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noreferrer" className="underline">Google Gemini API terms</a>.</span></label>
          <div className="flex flex-wrap gap-2">
            <button disabled={generating || !privacyAcknowledged} className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2 disabled:opacity-60" onClick={generateImage}><Wand2 size={16} /> {generating ? "Generating…" : "Generate Image"}</button>
            {generatedImage && <button className="btn-ghost px-4 py-3 text-sm inline-flex items-center gap-2" onClick={downloadImage}><Download size={15} /> Download Image</button>}
            <button className="btn-ghost px-4 py-3 text-sm inline-flex items-center gap-2" onClick={() => { setSeed(s => s + 1); toast('Prompt variation created — same brief, fresh composition seed.'); }}><RefreshCw size={15} /> Regenerate Brief</button>
            <button className="btn-ghost px-4 py-3 text-sm inline-flex items-center gap-2" onClick={attachToPost}><Check size={15} /> Attach to Post Draft</button>
          </div>
          <button className="btn-ghost w-full py-3 text-sm inline-flex items-center justify-center gap-2" onClick={() => { setMedia(m => [enhanced, ...m]); toast('Brief saved to your media library.'); log('Image brief saved to library'); }}>
            <Save size={15} /> Save Brief to Media Library
          </button>
        </div>

        <div className="space-y-5">
          <div className="panel p-6">
            <div className="flex items-center justify-between mb-4"><h3 className="font-display text-2xl font-bold">Preview</h3><span className="text-xs muted">Style frame · {style} · {ratio} · v{seed}</span></div>
            {generatedImage ? <img src={generatedImage} alt="AI-generated PROMORA marketing creative" className="w-full rounded-xl object-contain" /> : (
              <div className="rounded-xl flex items-center justify-center text-center px-6 transition-all" style={{ background: sel.grad, aspectRatio: ratio === '9:16' ? '9/10' : ratio === '16:9' ? '16/8' : ratio === '1:1' ? '1/1' : '4/4.2' }}>
                <div>
                  <p className="font-display text-xl sm:text-2xl text-white/95 max-w-md leading-snug">“{prompt.trim() || 'Your image prompt'}”</p>
                  <p className="text-white/60 text-xs mt-3 tracking-widest uppercase font-bold">{brand.name} · {style}</p>
                  <p className="text-white/45 text-[.68rem] mt-2">Prompt style preview — generate to render the actual image.</p>
                </div>
              </div>
            )}
            <div className="flex gap-2 mt-4 flex-wrap">
              <label className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2 cursor-pointer">
                <Upload size={15} /> Upload to Library
                <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) { setMedia(m => [f.name, ...m]); toast(`“${f.name}” added to your media library.`); log(`Uploaded media: ${f.name}`); } }} />
              </label>
              <Link to="/app/content" className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2"><PenSquare size={15} /> Open in Content Studio</Link>
            </div>
          </div>
          <div className="panel p-6">
            <h3 className="font-display text-2xl font-bold mb-4">Media library</h3>
            {mediaEntries.length === 0
              ? <p className="muted text-sm">Nothing saved in this workspace yet. Generate an image or upload a verified workspace asset.</p>
              : <ul className="space-y-2.5">{mediaEntries.map((m, i) => <li key={i} className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}><ImageIcon size={16} className="text-gold shrink-0" /><span className="flex-1 line-clamp-1">{m}</span><button className="text-gold font-semibold text-xs shrink-0" onClick={attachToPost}>Attach to post</button></li>)}</ul>}
          </div>
        </div>
      </div>
      <Modal open={showSetup} onClose={() => setShowSetup(false)} title="Connect an image provider">
        <div className="space-y-3 text-sm muted leading-relaxed">
          <p>To render real images, PROMORA needs the Gemini API key stored only in Supabase Edge Function secrets:</p>
          <ol className="list-decimal pl-5 space-y-2">
            <li>Store <code className="text-gold">GEMINI_API_KEY</code> in Supabase Edge Function secrets.</li>
            <li>Set the Preview Pages environment variable <code className="text-gold">VITE_ENABLE_AI_GENERATION=true</code> and redeploy Preview.</li>
            <li>The image endpoint debits 20 workspace credits and returns a validated image for immediate preview/download. Persistent storage is not enabled yet.</li>
          </ol>
          <p>Until then, briefs you save here are production-ready and attach to posts as image briefs.</p>
          <button className="btn-gold w-full py-3 text-sm mt-2" onClick={() => setShowSetup(false)}>Got it</button>
        </div>
      </Modal>
    </div>
  );
}

interface Scene { time: string; visual: string; vo: string; subtitle: string }

export function VideoStudio() {
  const { brand, toast, log, setPosts } = useStore();
  const { activeWorkspaceId: workspaceId } = useWorkspace();
  const [topic, setTopic] = useState('Inside our kitchen — from prep to plate in 15 seconds');
  const [goal, setGoal] = useState('Bookings & visits');
  const [ideas, setIdeas] = useState<string[]>([]);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [playing, setPlaying] = useState(false);
  const [sceneIdx, setSceneIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [renderedVideo, setRenderedVideo] = useState('');
  const [privacyAcknowledged, setPrivacyAcknowledged] = useState(false);
  const [localRendererToken, setLocalRendererToken] = useState('');
  const [localRendering, setLocalRendering] = useState(false);
  const [renderedLocally, setRenderedLocally] = useState(false);

  const invokeTextAI = async (prompt: string) => {
    if (!privacyAcknowledged) { toast('Please acknowledge the Gemini Free Tier data-use notice before generation.', 'err'); return null; }
    if (!config.aiGenerationEnabled || !supabase || !workspaceId) {
      toast('Live Gemini AI is not enabled for this Preview workspace. Configure the Preview AI flag, workspace and Gemini secret.', 'info');
      return null;
    }
    const { data, error } = await supabase.functions.invoke('ai-generate', {
      body: { workspace_id: workspaceId, request_id: crypto.randomUUID(), prompt, privacy_acknowledged: privacyAcknowledged },
    });
    if (error || typeof data?.text !== 'string' || !data.text.trim()) throw new Error('AI generation failed');
    return data.text as string;
  };

  const makeIdeas = () => {
    if (topic.trim().length < 5) { toast('Add a topic for your video first.', 'err'); return; }
    setBusy(true);
    void (async () => {
      try {
        const result = await invokeTextAI([
          'Act as a professional short-form social video creative director.',
          'Return exactly four distinct video concepts, one per line, with no numbering or markdown bullets.',
          'Each concept should be a concise, production-ready hook and story idea for a 15-second vertical video.',
          'Brand: ' + brand.name + '; industry: ' + brand.industry + '; voice: ' + brand.tone + '; audience: ' + brand.audience + '.',
          'Topic: ' + topic.trim() + '. Campaign goal: ' + goal + '.',
          'Do not invent prices, offers, customer testimonials, addresses or factual business claims.',
        ].join('\n'));
        if (!result) return;
        const next = result.split(/\r?\n/).map(line => line.replace(/^\s*(?:[-*]|\d+[.)])\s*/, '').trim()).filter(Boolean).slice(0, 4);
        if (next.length !== 4) throw new Error('AI returned an invalid idea list');
        setIdeas(next);
        toast('Four video concepts generated with Gemini AI.');
        log('AI video concepts generated');
      } catch {
        toast('Video idea generation failed. No demo ideas were substituted.', 'err');
      } finally { setBusy(false); }
    })();
  };

  const script = (idea: string) => {
    setBusy(true);
    void (async () => {
      try {
        const result = await invokeTextAI([
          'Create a 15-second vertical social video script as strict JSON only.',
          'Return an array of exactly four objects with keys: time, visual, voiceover, subtitle.',
          'Use time ranges 0:00–0:03, 0:03–0:08, 0:08–0:13, 0:13–0:15 in order.',
          'Every value must be a concise string. No markdown fences or commentary.',
          'Do not invent prices, discounts, testimonials, addresses or business facts.',
          'Brand: ' + brand.name + '; industry: ' + brand.industry + '; voice: ' + brand.tone + '; location: ' + brand.location + '.',
          'Topic: ' + topic.trim() + '; campaign goal: ' + goal + '; selected concept: ' + idea + '.',
        ].join('\n'));
        if (!result) return;
        const parsed: unknown = JSON.parse(result.trim());
        if (!Array.isArray(parsed) || parsed.length !== 4 || !parsed.every((item) =>
          item && typeof item === 'object' &&
          ['time', 'visual', 'voiceover', 'subtitle'].every(key => typeof (item as Record<string, unknown>)[key] === 'string')
        )) throw new Error('AI returned an invalid video script');
        const nextScenes = parsed.map((item) => {
          const scene = item as { time: string; visual: string; voiceover: string; subtitle: string };
          return { time: scene.time, visual: scene.visual, vo: scene.voiceover, subtitle: scene.subtitle };
        });
        setScenes(nextScenes);
        setSceneIdx(0);
        setPlaying(false);
        toast('Video scenes, voiceover and subtitles generated with Gemini AI. Rendering is a separate step.');
        log('AI video script generated');
      } catch {
        toast('Video script generation failed. No demo script was substituted.', 'err');
      } finally { setBusy(false); }
    })();
  };  const renderVideo = () => {
    if (!privacyAcknowledged) { toast('Please acknowledge the Gemini Free Tier data-use notice before generation.', 'err'); return; }
    if (!config.aiGenerationEnabled || !supabase || !workspaceId) {
      toast('Live Gemini generation is not enabled for this Preview workspace.', 'info');
      return;
    }
    if (!scenes.length) { toast('Generate a video script before rendering.', 'err'); return; }
    setRendering(true);
    void (async () => {
      try {
        const prompt = [
          'Create a cinematic 6-second vertical social marketing video from this approved storyboard.',
          'Use coherent motion, professional lighting and a polished brand-safe visual style.',
          'Do not render captions, text, logos, prices or claims; those can be overlaid later.',
          'Brand: ' + brand.name + '; industry: ' + brand.industry + '; visual voice: ' + brand.tone + '.',
          'Topic: ' + topic.trim() + '.',
          scenes.map((scene, index) => 'Scene ' + (index + 1) + ': ' + scene.visual + '. Voiceover intent: ' + scene.vo).join('\\n'),
        ].join('\\n');
        const { data, error } = await supabase!.functions.invoke('ai-video-generate', {
          body: { workspace_id: workspaceId, request_id: crypto.randomUUID(), prompt, aspect_ratio: '9:16', privacy_acknowledged: privacyAcknowledged },
        });
        if (error || typeof data?.video_data !== 'string' || data?.mime_type !== 'video/mp4') {
          const reason = typeof data?.error === 'string' ? data.error : 'video_generation_failed';
          throw new Error(reason);
        }
        if (renderedVideo.startsWith('blob:')) URL.revokeObjectURL(renderedVideo);
        setRenderedLocally(false);
        setRenderedVideo('data:video/mp4;base64,' + data.video_data);
        try {
          const mediaId = await persistGeneratedMedia('video', data.video_data, 'video/mp4', workspaceId!);
          toast(`AI video rendered and saved to Workspace Storage (${mediaId.slice(0, 8)}).`);
        } catch {
          toast('Video rendered, but Workspace Storage could not save it. Download a local copy.', 'err');
        }
        log('AI video generated with Gemini Omni');
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'video_generation_failed';
        toast(reason.includes('insufficient_credits') ? 'Not enough workspace AI credits. Video rendering costs 100 credits plus provider usage fees.' : 'Video rendering failed. Provider access may be unavailable; any debited credits are refunded on failure.', 'err');
      } finally { setRendering(false); }
    })();
  };

  const renderLocally = async () => {
    if (!scenes.length) { toast('Create a storyboard before local rendering.', 'err'); return; }
    if (localRendererToken.trim().length < 32) { toast('Enter the local renderer token (at least 32 characters).', 'err'); return; }
    setLocalRendering(true);
    try {
      const localRequestOptions: RequestInit & { targetAddressSpace: 'loopback' } = {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + localRendererToken.trim(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: topic.trim().slice(0, 100) || 'PROMORA video',
          aspectRatio: '9:16',
          scenes: scenes.map(scene => ({
            visual: scene.visual,
            subtitle: scene.subtitle,
            voiceover: scene.vo,
            durationSeconds: Math.min(5, Math.floor(90 / scenes.length)),
          })),
        }),
        targetAddressSpace: 'loopback',
      };
      const response = await fetch('http://127.0.0.1:4318/v1/render', localRequestOptions);
      if (!response.ok) {
        const failure = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(typeof failure.error === 'string' ? failure.error : 'local_render_failed');
      }
      const blob = await response.blob();
      if (blob.type !== 'video/mp4' || blob.size < 1024) throw new Error('invalid_render_output');
      if (renderedVideo.startsWith('blob:')) URL.revokeObjectURL(renderedVideo);
      setRenderedVideo(URL.createObjectURL(blob));
      setRenderedLocally(true);
      toast('MP4 rendered on your own device. No PROMORA AI credits or paid video API used.');
      log('HyperFrames local video render completed');
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'local_render_failed';
      toast(reason === 'Failed to fetch'
        ? 'Local renderer not reachable. Start the PROMORA HyperFrames renderer and check its allowed origin.'
        : 'Local rendering failed: ' + reason, 'err');
    } finally {
      setLocalRendering(false);
    }
  };

  const downloadVideo = () => {
    if (!renderedVideo) return;
    const link = document.createElement('a');
    link.href = renderedVideo;
    link.download = 'promora-ai-video.mp4';
    link.click();
  };


  const exportScript = () => {
    const text = `${brand.name} — Video Script\nTopic: ${topic}\nGoal: ${goal}\nFormat: 9:16 Reel / Facebook video\n\n` + scenes.map((s, i) => `Scene ${i + 1} (${s.time})\nVisual: ${s.visual}\nVoiceover: ${s.vo}\nSubtitle: ${s.subtitle}`).join('\n\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a'); a.href = url; a.download = 'promora-video-script.txt'; a.click(); URL.revokeObjectURL(url);
    toast('Script exported as a text file.');
  };
  const saveAsPost = () => {
    setPosts(prev => [{
      id: uid(), title: `Video — ${topic.slice(0, 40)}`, caption: generateCaption(topic, brand, 'Both'), hashtags: hashtagsFor(topic, brand),
      platform: 'Both', date: addDays(2), time: '19:15', status: 'draft', type: 'Reel', mode: 'Approval required', media: 'Video brief',
    }, ...prev]);
    toast('Saved as a Reel draft — review it in Content Studio or Scheduled Posts.'); log('Video draft saved');
  };

  return (
    <div>
      <PageHead eyebrow="Video Studio" title="Short-form video, planned to publish." sub="Build a storyboard, then render a text-based MP4 locally with HyperFrames. Local rendering does not require a paid AI video provider." />
      <div className="grid xl:grid-cols-[1fr_1.1fr] gap-5 items-start">
        <div className="space-y-5">
          <div className="panel-gold p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold flex items-center gap-2"><Video size={19} className="text-gold" /> AI video idea generator</h3>
            <Field label="Topic"><input className="input" value={topic} onChange={e => setTopic(e.target.value)} /></Field>
            <Field label="Goal">
              <select className="input" value={goal} onChange={e => setGoal(e.target.value)}><option>Bookings & visits</option><option>Product sales</option><option>Followers & reach</option><option>Event RSVPs</option></select>
            </Field>
            <label className="flex items-start gap-2.5 text-xs muted leading-relaxed"><input type="checkbox" className="mt-0.5" checked={privacyAcknowledged} onChange={e => setPrivacyAcknowledged(e.target.checked)} required /><span>I understand my video brief and brand details will be sent to Google Gemini Free Tier, where submitted content may be used to improve Google products. I will not include sensitive personal data, passwords, or confidential client information. <a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noreferrer" className="underline">Google Gemini API terms</a>.</span></label>
            <button disabled={busy || !privacyAcknowledged} className="btn-gold w-full py-3.5 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60" onClick={makeIdeas}><Sparkles size={16} /> {busy ? "Generating…" : "Generate AI Ideas"}</button>
            {ideas.length > 0 && (
              <div className="space-y-2.5">
                {ideas.map((idea, i) => (
                  <div key={i} className="rounded-xl px-4 py-3.5 text-sm flex items-center gap-3" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
                    <span className="flex-1 leading-relaxed">{idea}</span>
                    <button disabled={busy} className="btn-gold px-3 py-2 text-xs shrink-0 disabled:opacity-60" onClick={() => script(idea)}>{busy ? "Generating…" : "Create AI Script"}</button>
                  </div>
                ))}
              </div>
            )}
            {ideas.length === 0 && <p className="text-xs muted">Generate ideas, then “Script it” to build scenes, voiceover and subtitles.</p>}
          </div>

          {scenes.length > 0 && (
            <div className="panel p-6">
              <div className="flex items-center justify-between mb-4"><h3 className="font-display text-2xl font-bold">Script & scenes</h3>
                <span className="flex gap-2"><button className="btn-ghost px-3 py-2 text-xs inline-flex items-center gap-1.5" onClick={exportScript}><Download size={13} /> Export .txt</button><button className="btn-gold px-3 py-2 text-xs" onClick={saveAsPost}>Save as Reel Draft</button></span></div>
              <div className="space-y-2.5">
                {scenes.map((s, i) => (
                  <button key={i} onClick={() => setSceneIdx(i)} className={`w-full text-left rounded-xl px-4 py-3.5 text-sm border transition ${sceneIdx === i ? 'border-gold/50 bg-gold/10' : ''}`} style={sceneIdx === i ? undefined : { background: 'var(--bg2)', borderColor: 'var(--line2)' }}>
                    <p className="font-bold text-xs tracking-widest uppercase text-gold">Scene {i + 1} · {s.time}</p>
                    <p className="mt-1.5"><b>Visual:</b> <span className="muted">{s.visual}</span></p>
                    <p className="mt-1"><b>Voiceover:</b> <span className="muted">“{s.vo}”</span></p>
                    <p className="mt-1"><b>Subtitle:</b> <span className="muted">{s.subtitle}</span></p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="panel p-6">
          <div className="flex items-center justify-between mb-4"><h3 className="font-display text-2xl font-bold">9:16 preview</h3><span className="text-xs muted">Reel / Facebook video</span></div>
          <div className="rounded-xl p-4 mb-4 space-y-3" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
            <div>
              <h4 className="font-bold text-sm">Free local MP4 rendering</h4>
              <p className="text-xs muted mt-1">Uses HyperFrames on your own computer. It renders your storyboard as timed static text scenes without a paid AI video API or PROMORA credit charge. Uploaded footage, images, and audio are not supported yet. Your local renderer must be running.</p>
            </div>
            <Field label="Local renderer token">
              <input className="input" type="password" autoComplete="off" value={localRendererToken} onChange={event => setLocalRendererToken(event.target.value)} placeholder="Paste your local renderer token" />
            </Field>
            <button type="button" disabled={localRendering || !scenes.length} className="btn-gold w-full py-3 text-sm disabled:opacity-60" onClick={() => void renderLocally()}>
              {localRendering ? "Rendering on this device…" : "Render MP4 locally — Free"}
            </button>
            <p className="text-[11px] muted">Desktop only: Node.js, Chrome and FFmpeg must run on the same computer as this browser. The browser may ask permission to access your own computer; allow it only when you started the local renderer. Android/mobile rendering is not supported yet. Up to 90 seconds per video; speed depends on your device. The renderer token stays in this page's memory and is not saved.</p>
          </div>
          {renderedVideo && <div className="space-y-2 mb-4"><video src={renderedVideo} controls playsInline className="w-full rounded-xl bg-black" /><button className="btn-ghost w-full py-2.5 text-sm inline-flex items-center justify-center gap-2" onClick={downloadVideo}><Download size={15} /> Download MP4</button><p className="text-xs muted text-center">{renderedLocally ? 'Rendered locally with HyperFrames. The output was not uploaded to Workspace Storage.' : 'AI-generated video is saved to private Workspace Storage after server-side file validation.'}</p></div>}
          <div className="mx-auto max-w-[320px] rounded-[28px] overflow-hidden border relative" style={{ borderColor: 'var(--line)', aspectRatio: '9/16', background: 'linear-gradient(170deg,#521D2A,#101D36 55%,#08090C)' }}>
            <div className="absolute inset-0 pattern opacity-20" aria-hidden />
            <div className="relative h-full flex flex-col items-center justify-center px-6 text-center">
              {scenes.length ? <>
                <p className="text-[.65rem] tracking-[.25em] uppercase text-gold font-bold mb-3">Scene {sceneIdx + 1} · {scenes[sceneIdx].time}</p>
                <p className="font-display text-xl text-white leading-snug">{scenes[sceneIdx].visual}</p>
                <p className="mt-6 bg-black/55 text-white font-bold text-sm px-4 py-2 rounded-lg">{scenes[sceneIdx].subtitle}</p>
                <p className="mt-3 text-white/60 text-xs">“{scenes[sceneIdx].vo}”</p>
              </> : <>
                <Video size={40} className="text-gold mb-4" />
                <p className="font-display text-xl text-white">Your video preview appears here.</p>
                <p className="text-white/55 text-xs mt-2 leading-relaxed">Generate ideas and script a scene to preview it. Export a timed text-storyboard MP4 with the free local renderer.</p>
              </>}
            </div>
            <div className="absolute bottom-0 inset-x-0 p-4 flex items-center gap-3">
              <button aria-label={playing ? 'Pause preview' : 'Play preview'} className="w-11 h-11 rounded-full gold-grad text-obsidian flex items-center justify-center shrink-0" onClick={() => { if (!scenes.length) { toast('Script a video first — generate ideas and choose one.', 'info'); return; } setPlaying(!playing); }}>
                {playing ? <Pause size={18} /> : <Play size={18} className="ml-0.5" />}
              </button>
              <div className="flex-1 h-1.5 rounded-full bg-white/20 overflow-hidden"><div className="h-full gold-grad transition-all" style={{ width: scenes.length ? `${((sceneIdx + 1) / scenes.length) * 100}%` : '0%' }} /></div>
              <span className="text-white/70 text-xs font-bold">{scenes.length ? `${sceneIdx + 1}/${scenes.length}` : '0:15'}</span>
            </div>
          </div>
          {scenes.length > 0 && (
            <div className="flex justify-center gap-2 mt-4">
              <button className="btn-ghost px-4 py-2 text-xs" onClick={() => setSceneIdx(Math.max(0, sceneIdx - 1))}>Previous scene</button>
              <button className="btn-ghost px-4 py-2 text-xs" onClick={() => setSceneIdx(Math.min(scenes.length - 1, sceneIdx + 1))}>Next scene</button>
            </div>
          )}
          <p className="text-xs muted text-center mt-4 leading-relaxed">Preview is a planning storyboard. Export the script, shoot or render with your provider, then attach the finished video from your media library.</p>
        </div>
      </div>
    </div>
  );
}
