import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { PenSquare, Image as ImageIcon, Sparkles, Save, CalendarDays, Check, Upload, RefreshCw, Download, Wand2, AlertTriangle, Facebook, Instagram } from 'lucide-react';
import { PageHead, StatusBadge, DemoBadge, Field, Modal, EmptyState } from '../components/ui';
import { useStore, uid, addDays, generateCaption, hashtagsFor, cap, type Platform, type Post } from '../lib/store';
import { useAuth } from '../lib/auth';
import { supabase, config } from '../lib/supabase';
import { ASPECT_RATIOS, validateMediaFile } from '../lib/media';
import { serverMediaReady, editImageRemote, recordMediaAsset, uploadMediaObject } from '../lib/mediaEngine';

const PLATFORM_CHIPS: Platform[] = ['Facebook', 'Instagram', 'Both'];

function PlatformChips({ value, onChange }: { value: Platform; onChange: (p: Platform) => void }) {
  return <div className="flex gap-2 flex-wrap">{PLATFORM_CHIPS.map(p => <button type="button" key={p} onClick={() => onChange(p)} className={`chip ${value === p ? 'active' : ''}`}>{p === 'Both' ? 'Both platforms' : p}</button>)}</div>;
}

export function ContentStudio() {
  const { brand, posts, setPosts, toast, log, media } = useStore();
  const { configured, user } = useAuth();
  const [workspaceId, setWorkspaceId] = useState('');
  const [topic, setTopic] = useState('Our new seasonal menu is here');
  const [platform, setPlatform] = useState<Platform>('Both');
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState('');
  const [mode, setMode] = useState<Post['mode']>('Automatic');
  const [date, setDate] = useState(addDays(2)); const [time, setTime] = useState('18:00');
  const [attach, setAttach] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!configured || !user || !supabase) { setWorkspaceId(''); return; }
    let active = true;
    void supabase.from('workspace_members').select('workspace_id').eq('user_id', user.id).limit(2)
      .then(({ data, error }) => {
        if (!active) return;
        setWorkspaceId(!error && data?.length === 1 ? String(data[0].workspace_id) : '');
      });
    return () => { active = false; };
  }, [configured, user?.id]);

  const generate = async (e: FormEvent) => {
    e.preventDefault();
    if (topic.trim().length < 4) { toast('Add a topic first — e.g. “Weekend special” or “New menu launch”.', 'err'); return; }
    if (!configured || !user || !supabase || !workspaceId || !config.aiGenerationEnabled) {
      toast('Live Gemini generation is unavailable: sign in to a workspace and ensure Preview AI is enabled.', 'err');
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('ai-generate', {
        body: {
          workspace_id: workspaceId,
          request_id: crypto.randomUUID(),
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
  const save = (status: Post['status']) => {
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
      <PageHead eyebrow="Content Studio" title="Write once. Publish everywhere." sub={`Brand voice: ${brand.tone} · ${brand.name}. Generate original captions and hashtags with Gemini through the authenticated Staging AI service.`}><DemoBadge /></PageHead>
      <div className="grid xl:grid-cols-[1fr_1.15fr] gap-5 items-start">
        <div className="space-y-5">
          <form className="panel-gold p-6 space-y-4" onSubmit={generate}>
            <h3 className="font-display text-2xl font-bold flex items-center gap-2"><PenSquare size={19} className="text-brand" /> AI post generator</h3>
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
                {media.map((m, i) => <option key={i} value={`Library media ${i + 1}`}>Library media {i + 1}</option>)}
                <option>Product photography brief</option><option>Luxury advertising brief</option><option>Food photography brief</option>
              </select>
            </Field>
            <button disabled={busy} className="btn-gold w-full py-3.5 text-sm disabled:opacity-60 flex items-center justify-center gap-2">{busy ? <><RefreshCw size={16} className="animate-spin" /> Writing…</> : <><Sparkles size={16} /> Generate Caption & Hashtags</>}</button>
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
  const { user } = useAuth();
  const [prompt, setPrompt] = useState(`Signature dish on a dark slate plate, ${brand.name}, cinematic`);
  const [style, setStyle] = useState(IMAGE_STYLES[1].name);
  const [ratio, setRatio] = useState('4:5');
  const [showSetup, setShowSetup] = useState(false);
  const [seed, setSeed] = useState(1);
  const [images, setImages] = useState<SessionImage[]>(() => media.map(m => ({ name: m })));
  const [selected, setSelected] = useState('');
  const [editInstruction, setEditInstruction] = useState('');
  const [editing, setEditing] = useState(false);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const sel = IMAGE_STYLES.find(s => s.name === style) || IMAGE_STYLES[0];
  const enhanced = useMemo(() => `${prompt.trim() || 'Premium marketing visual'} — ${sel.hint}, ${ratio} composition, ultra-detailed, brand palette of obsidian black and royal gold.`, [prompt, sel, ratio]);
  const selectedImage = images.find(i => i.name === selected);

  useEffect(() => {
    if (!supabase || !user) { setWorkspaceId(null); return; }
    let live = true;
    supabase.from('workspace_members').select('workspace_id').eq('user_id', user.id).limit(1).maybeSingle()
      .then(({ data, error }) => { if (live) setWorkspaceId(error ? null : (data?.workspace_id as string) || null); });
    return () => { live = false; };
  }, [user]);

  const attachToPost = () => {
    setPosts(prev => [{
      id: uid(), title: `Image post — ${prompt.slice(0, 36) || 'Untitled'}`, caption: generateCaption(prompt, brand, 'Both'), hashtags: hashtagsFor(prompt, brand),
      platform: 'Both', date: addDays(1), time: '18:00', status: 'draft', type: 'Post', mode: 'Automatic', media: selectedImage?.name || `${style} · ${ratio}`,
    }, ...prev]);
    toast('Image brief attached to a new draft post. Find it in Content Studio drafts.');
    log(`Image attached to post: ${style}`);
  };

  const onUpload = async (f: File) => {
    const v = validateMediaFile(f, 'image');
    if (!v.ok) { toast(v.error as string, 'err'); return; }
    const url = URL.createObjectURL(f);
    let storageKey: string | undefined;
    if (supabase && workspaceId) {
      try {
        storageKey = (await uploadMediaObject(f, workspaceId, 'images', f.name, f.type)) ?? undefined;
        await recordMediaAsset(workspaceId, 'image', storageKey ?? null, `Uploaded image: ${f.name}`);
      } catch (e) {
        toast(`Image kept on this device only — private storage upload failed: ${e instanceof Error ? e.message : 'unknown error'}`, 'err');
      }
    }
    setImages(prev => [{ name: f.name, url, storageKey }, ...prev]);
    setMedia(m => [f.name, ...m]);
    setSelected(f.name);
    toast(`“${f.name}” added to your workspace library${storageKey ? ' (private storage)' : ''}.`);
    log(`Uploaded image: ${f.name}`);
  };

  const saveBrief = () => {
    setImages(prev => [{ name: enhanced }, ...prev]);
    setMedia(m => [enhanced, ...m]);
    toast('Brief saved to your media library.');
    log('Image brief saved to library');
  };

  const aiEdit = async () => {
    const src = selectedImage;
    if (!src?.url) { toast('Pick an uploaded image as the edit source first — text briefs have no pixels to edit.', 'err'); return; }
    if (editInstruction.trim().length < 3) { toast('Describe the edit first — e.g. “warmer light, darker background”.', 'err'); return; }
    if (!serverMediaReady) { setShowSetup(true); return; }
    setEditing(true);
    try {
      const dataUrl = src.url.startsWith('data:') ? src.url : await blobToDataUrl(await (await fetch(src.url)).blob());
      const out = await editImageRemote(dataUrl, editInstruction.trim(), ratio, undefined, { workspaceId });
      const name = `Edit of ${src.name} — ${editInstruction.trim().slice(0, 40)}`;
      setImages(prev => [{ name, url: out }, ...prev]);
      setMedia(m => [name, ...m]);
      setSelected(name);
      if (supabase && workspaceId && out.startsWith('data:')) {
        try {
          const blob = await (await fetch(out)).blob();
          const key = await uploadMediaObject(blob, workspaceId, 'images', `edit-${Date.now()}.png`, 'image/png');
          await recordMediaAsset(workspaceId, 'image', key, `AI edit: ${editInstruction.trim()}`);
        } catch { /* edit still shown; storage copy is best-effort */ }
      }
      toast('AI edit created as a new image — your source image is unchanged.');
      log('AI image edit created');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'AI edit failed. Your source image was not changed.', 'err');
    } finally {
      setEditing(false);
    }
  };

  return (
    <div>
      <PageHead eyebrow="AI Image Studio" title="Visuals worthy of your brand." sub="Prompt, style and format your marketing imagery in all ten production ratios. Uploads are validated and stored privately per workspace; AI generation/editing runs through your configured server endpoint — until then, briefs and your library work fully." />
      <div className="grid xl:grid-cols-[1fr_1.1fr] gap-5 items-start">
        <div className="panel-gold p-6 space-y-4">
          <h3 className="font-display text-2xl font-bold flex items-center gap-2"><ImageIcon size={19} className="text-brand" /> Text-to-image</h3>
          <div className="rounded-xl border border-brand/30 bg-brand/10 px-4 py-3.5 text-sm flex gap-3" role="note">
            <AlertTriangle size={18} className="text-brand shrink-0 mt-0.5" />
            <p className="leading-relaxed">Image provider not connected. <button className="text-brand font-bold underline underline-offset-2" onClick={() => setShowSetup(true)}>View setup steps</button> — prompts, all 10 aspect ratios, uploads, editing sources and your library work now; rendered images arrive with the API.</p>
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
            <button className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2" onClick={() => { setShowSetup(true); }}><Wand2 size={16} /> Generate Image</button>
            <button className="btn-ghost px-4 py-3 text-sm inline-flex items-center gap-2" onClick={() => { setSeed(s => s + 1); toast('Prompt variation created — same brief, fresh composition seed.'); }}><RefreshCw size={15} /> Regenerate Brief</button>
            <button className="btn-ghost px-4 py-3 text-sm inline-flex items-center gap-2" onClick={attachToPost}><Check size={15} /> Attach to Post Draft</button>
          </div>
          <button className="btn-ghost w-full py-3 text-sm inline-flex items-center justify-center gap-2" onClick={saveBrief}>
            <Save size={15} /> Save Brief to Media Library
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
                  <p className="text-white/45 text-[.68rem] mt-2">Style preview — rendered image appears here once your image provider is connected.</p>
                </div>
              </div>
            )}
            <div className="flex gap-2 mt-4 flex-wrap">
              <label className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2 cursor-pointer">
                <Upload size={15} /> Upload to Library
                <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void onUpload(f); e.target.value = ''; }} />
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
              {!serverMediaReady && ' AI editing Edge Function is not deployed/configured yet.'}
            </p>
            <Field label="Edit instruction">
              <input className="input" value={editInstruction} onChange={e => setEditInstruction(e.target.value)} placeholder="e.g. Warmer golden light, darker background, more negative space" />
            </Field>
            <button className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2" disabled={editing} onClick={() => void aiEdit()}>
              <Sparkles size={15} /> {editing ? 'Editing…' : 'AI Edit Selected Image'}
            </button>
          </div>

          <div className="panel p-6">
            <h3 className="font-display text-2xl font-bold mb-4">Workspace media library</h3>
            {images.length === 0
              ? <p className="muted text-sm">Nothing saved yet. Save a brief or upload an image above.</p>
              : <ul className="space-y-2.5">{images.map((m, i) => (
                <li key={`${m.name}-${i}`}>
                  <button type="button" onClick={() => setSelected(m.name)} className={`w-full flex items-center gap-3 rounded-xl px-4 py-3 text-sm text-left border transition ${selected === m.name ? 'border-brand/50 bg-brand/10' : ''}`}
                    style={selected === m.name ? undefined : { background: 'var(--bg2)', borderColor: 'var(--line2)' }}>
                    <ImageIcon size={16} className="text-brand shrink-0" />
                    <span className="flex-1 line-clamp-1">{m.name}</span>
                    <span className="text-[.65rem] font-bold tracking-widest uppercase shrink-0" style={{ color: 'var(--muted)' }}>{m.url ? 'Image' : 'Brief'}</span>
                  </button>
                </li>))}</ul>}
            <p className="text-xs muted mt-3">Click any item to preview it and use it as the AI-edit source. Uploads are size/MIME-validated and, with a backend connected, stored in your workspace’s private storage — external image URLs are never fetched.</p>
          </div>
        </div>
      </div>
      <Modal open={showSetup} onClose={() => setShowSetup(false)} title="Connect an image provider">
        <div className="space-y-3 text-sm muted leading-relaxed">
          <p>To render and edit real images, PROMORA needs a server-side image API (keys never in browser code):</p>
          <ol className="list-decimal pl-5 space-y-2">
            <li>Deploy the <code className="text-brand">ai-image-edit</code> Edge Function (<code className="text-brand">supabase functions deploy ai-image-edit</code>) — it validates the source asset against your workspace, charges credits server-side, and stores results as new private assets. Sources are never overwritten and external image URLs are rejected.</li>
            <li>Store provider credentials only as Edge Function secrets (<code className="text-brand">IMAGE_PROVIDER_BASE_URL / IMAGE_PROVIDER_API_KEY / IMAGE_PROVIDER_MODEL</code>) — never with a <code className="text-brand">VITE_</code> prefix.</li>
            <li>Apply migrations 001–004 so job tracking, credits and the private <code className="text-brand">media</code> bucket policies are in place. See <code className="text-brand">docs/MEDIA_INFRASTRUCTURE.md</code>.</li>
          </ol>
          <p>Until then, briefs you save here are production-ready and attach to posts as image briefs.</p>
          <button className="btn-gold w-full py-3 text-sm mt-2" onClick={() => setShowSetup(false)}>Got it</button>
        </div>
      </Modal>
    </div>
  );
}

