import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { PenSquare, Image as ImageIcon, Sparkles, Save, CalendarDays, Check, Upload, RefreshCw, Download, Wand2, AlertTriangle, Facebook, Instagram, Loader2, History } from 'lucide-react';
import { PageHead, StatusBadge, DemoBadge, Field, Modal, EmptyState } from '../components/ui';
import { useStore, uid, addDays, generateCaption, hashtagsFor, cap, type Platform, type Post } from '../lib/store';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { ASPECT_RATIOS, validateMediaFile } from '../lib/media';
import { serverMediaReady, editImageRemote, generateImageRemote, listWorkspaceImageAssets, recordMediaAsset, uploadMediaObject, type ImageAssetResult } from '../lib/mediaEngine';

const PLATFORM_CHIPS: Platform[] = ['Facebook', 'Instagram', 'Both'];

function PlatformChips({ value, onChange }: { value: Platform; onChange: (p: Platform) => void }) {
  return <div className="flex gap-2 flex-wrap">{PLATFORM_CHIPS.map(p => <button type="button" key={p} onClick={() => onChange(p)} className={`chip ${value === p ? 'active' : ''}`}>{p === 'Both' ? 'Both platforms' : p}</button>)}</div>;
}

export function ContentStudio() {
  const { brand, posts, setPosts, toast, log, media } = useStore();
  const [topic, setTopic] = useState('Our new seasonal menu is here');
  const [platform, setPlatform] = useState<Platform>('Both');
  const [caption, setCaption] = useState(() => generateCaption('Our new seasonal menu is here', brand, 'Both'));
  const [tags, setTags] = useState(() => hashtagsFor('Our new seasonal menu is here', brand));
  const [mode, setMode] = useState<Post['mode']>('Automatic');
  const [date, setDate] = useState(addDays(2)); const [time, setTime] = useState('18:00');
  const [attach, setAttach] = useState('');
  const [busy, setBusy] = useState(false);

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

const IMAGE_STYLES = [
  { name: 'Luxury advertising', grad: 'linear-gradient(150deg,#FF1738,#521D2A)', hint: 'cinematic crimson edge lighting, obsidian backdrop' },
  { name: 'Food photography', grad: 'linear-gradient(150deg,#8A4B2A,#521D2A)', hint: 'overhead styling, steam, rich texture, natural light' },
  { name: 'Product photography', grad: 'linear-gradient(150deg,#141416,#08090C)', hint: 'studio product shot, soft shadows, premium reflections' },
  { name: 'Minimalist design', grad: 'linear-gradient(150deg,#F7F5F0,#FF1738)', hint: 'clean composition, generous negative space, ivory tones' },
  { name: 'Business promotion', grad: 'linear-gradient(150deg,#141416,#FF1738)', hint: 'confident corporate composition, crimson and black palette' },
  { name: 'Lifestyle marketing', grad: 'linear-gradient(150deg,#521D2A,#141416)', hint: 'warm lifestyle scene, authentic moments, golden hour' },
  { name: 'Seasonal campaigns', grad: 'linear-gradient(150deg,#521D2A,#FF1738)', hint: 'seasonal props, festive warmth, premium styling' },
];

interface SessionImage extends Partial<ImageAssetResult> { name: string; url?: string; storageKey?: string; assetId?: string; localOnly?: boolean }
interface WorkspaceChoice { id: string; name: string }
const imageKey = (image: SessionImage) => image.assetId || image.storageKey || image.name;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Could not read the source image.'));
    r.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [head, encoded] = dataUrl.split(',', 2);
  const mime = head.match(/^data:(image\/(?:png|jpeg|webp));base64$/)?.[1];
  if (!mime || !encoded) throw new Error('The source image format is not supported.');
  const binary = atob(encoded);
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
  return new Blob([bytes], { type: mime });
}

export function ImageStudio() {
  const { toast, log, media, setMedia, brand, setPosts } = useStore();
  const { user } = useAuth();
  const [prompt, setPrompt] = useState(`Signature dish on a dark slate plate, ${brand.name}, cinematic`);
  const [style, setStyle] = useState(IMAGE_STYLES[1].name);
  const [ratio, setRatio] = useState('4:5');
  const [showSetup, setShowSetup] = useState(false);
  const [images, setImages] = useState<SessionImage[]>(() => media.map(name => ({ name })));
  const [selected, setSelected] = useState('');
  const [editInstruction, setEditInstruction] = useState('');
  const [generating, setGenerating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [workspaceChoices, setWorkspaceChoices] = useState<WorkspaceChoice[]>([]);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState('');
  const sel = IMAGE_STYLES.find(s => s.name === style) || IMAGE_STYLES[0];
  const enhanced = useMemo(() => `${prompt.trim()} — ${sel.hint}, ${ratio} composition, detailed professional marketing image, restrained obsidian and crimson brand accents.`, [prompt, sel, ratio]);
  const selectedImage = images.find(i => imageKey(i) === selected) || null;

  useEffect(() => {
    let live = true;
    if (!supabase || !user) { setWorkspaceChoices([]); setWorkspaceId(null); return; }
    void (async () => {
      const { data: membership, error } = await supabase.from('workspace_members').select('workspace_id').eq('user_id', user.id);
      if (!live) return;
      if (error || !membership?.length) { setWorkspaceChoices([]); setWorkspaceId(null); return; }
      const ids = [...new Set(membership.map(m => m.workspace_id as string))];
      const { data: workspaces } = await supabase.from('workspaces').select('id,name').in('id', ids);
      if (!live) return;
      const choices = (workspaces || []).map(w => ({ id: w.id as string, name: (w.name as string) || 'Workspace' }));
      setWorkspaceChoices(choices);
      setWorkspaceId(current => choices.some(w => w.id === current) ? current : choices[0]?.id || null);
    })();
    return () => { live = false; };
  }, [user]);

  useEffect(() => {
    let live = true;
    if (!workspaceId) return;
    setHistoryError('');
    void listWorkspaceImageAssets(workspaceId).then(rows => {
      if (!live) return;
      const saved: SessionImage[] = rows.map(row => ({ ...row, name: row.prompt?.slice(0, 100) || 'Workspace image' }));
      setImages(previous => {
        const local = previous.filter(item => !item.assetId && !item.storageKey);
        return [...saved, ...local];
      });
      if (!selected && saved[0]) setSelected(imageKey(saved[0]));
    }).catch(error => { if (live) setHistoryError(error instanceof Error ? error.message : 'Could not load image history.'); });
    return () => { live = false; };
  }, [workspaceId]);

  const insertAsset = (result: ImageAssetResult, name: string) => {
    const item: SessionImage = { ...result, name };
    setImages(prev => [item, ...prev.filter(i => imageKey(i) !== imageKey(item))]);
    setSelected(imageKey(item));
    setMedia(prev => [name, ...prev]);
    return item;
  };

  const attachToPost = () => {
    setPosts(prev => [{
      id: uid(), title: `Image post — ${prompt.slice(0, 36) || 'Untitled'}`, caption: generateCaption(prompt, brand, 'Both'), hashtags: hashtagsFor(prompt, brand),
      platform: 'Both', date: addDays(1), time: '18:00', status: 'draft', type: 'Post', mode: 'Automatic', media: selectedImage?.name || `${style} · ${ratio}`,
    }, ...prev]);
    toast('Image brief attached to a new draft post.'); log(`Image attached to post: ${style}`);
  };

  const generate = async () => {
    if (prompt.trim().length < 3) { toast('Describe the image you want first.', 'err'); return; }
    if (!workspaceId) { toast('Sign in to a workspace to generate and save images. Demo mode cannot run real AI.', 'err'); return; }
    setGenerating(true);
    try {
      const result = await generateImageRemote(enhanced, style, ratio, workspaceId);
      insertAsset(result, prompt.trim().slice(0, 100));
      toast('Image generated by Gemini and saved to this workspace.'); log('Gemini image generated and saved');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Image generation failed. No image was created.';
      toast(message, 'err');
    } finally { setGenerating(false); }
  };

  const onUpload = async (file: File) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { toast('Upload a PNG, JPG/JPEG, or WebP image.', 'err'); return; }
    const validation = validateMediaFile(file, 'image');
    if (!validation.ok) { toast(validation.error || 'Image is not valid.', 'err'); return; }
    const localUrl = URL.createObjectURL(file);
    let uploadedStorageKey: string | null = null;
    setUploading(true);
    try {
      let item: SessionImage = { name: file.name, url: localUrl, localOnly: true };
      if (supabase && workspaceId) {
        const storageKey = await uploadMediaObject(file, workspaceId, 'images', file.name, file.type);
        if (!storageKey) throw new Error('Private storage is unavailable. The upload was not added as a workspace asset.');
        uploadedStorageKey = storageKey;
        const assetId = await recordMediaAsset(workspaceId, 'image', storageKey, `Uploaded image: ${file.name}`, { provider: 'upload', meta: { mime_type: file.type, bytes: file.size } });
        if (!assetId) throw new Error('Could not record the uploaded image in the workspace library.');
        item = { name: file.name, url: localUrl, storageKey, assetId, localOnly: false };
      }
      setImages(prev => [item, ...prev]); setSelected(imageKey(item));
      if (workspaceId && !item.assetId) toast('Preview loaded locally, but workspace storage is unavailable; it cannot be edited until storage is connected.', 'err');
      else toast(`“${file.name}” is ready to edit${item.assetId ? ' and saved privately to this workspace' : ' in this browser preview'}.`);
      log(`Image uploaded: ${file.name}`);
    } catch (error) {
      URL.revokeObjectURL(localUrl);
      if (uploadedStorageKey && supabase) await supabase.storage.from('media').remove([uploadedStorageKey]).catch(() => undefined);
      toast(error instanceof Error ? error.message : 'Image upload failed.', 'err');
    } finally { setUploading(false); }
  };

  const aiEdit = async () => {
    if (!selectedImage?.url) { toast('Choose or upload an image to edit.', 'err'); return; }
    if (editInstruction.trim().length < 3) { toast('Describe the edit first — for example, “replace the background with a dark studio”.', 'err'); return; }
    if (!workspaceId) { toast('Sign in to a workspace to use real image editing.', 'err'); return; }
    setEditing(true);
    try {
      const imageDataUrl = selectedImage.assetId ? null : await blobToDataUrl(await (await fetch(selectedImage.url)).blob());
      const result = await editImageRemote(editInstruction.trim(), ratio, workspaceId, {
        assetId: selectedImage.assetId || null, imageDataUrl,
      });
      insertAsset(result, `Edit: ${editInstruction.trim().slice(0, 80)}`);
      toast('Edited image saved as a new private version. The source remains unchanged.');
      log('Gemini image edit saved as a new version');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Image editing failed. The source was not changed.';
      toast(message, 'err');
    } finally { setEditing(false); }
  };

  const downloadImage = async (image: SessionImage) => {
    if (!image.url) return;
    try {
      const blob = await (await fetch(image.url)).blob();
      const url = URL.createObjectURL(blob); const a = document.createElement('a');
      const extension = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/jpeg' ? 'jpg' : 'png';
      a.href = url; a.download = `${image.name.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 70) || 'promora-image'}.${extension}`;
      a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch { toast('Could not download this image. Refresh its signed workspace link and try again.', 'err'); }
  };

  const saveBrief = () => {
    setImages(prev => [{ name: enhanced }, ...prev]); setMedia(prev => [enhanced, ...prev]);
    toast('Brief saved to the local media list; it is not an image file.'); log('Image brief saved');
  };

  return <div>
    <PageHead eyebrow="AI Image Studio" title="Visuals worthy of your brand." sub="Generate new images or edit any uploaded or generated version. Image processing and private asset storage run on the server." />
    <div className="grid xl:grid-cols-[1fr_1.1fr] gap-5 items-start">
      <div className="panel-gold p-6 space-y-4">
        <h3 className="font-display text-2xl font-bold flex items-center gap-2"><ImageIcon size={19} className="text-brand" /> Generate a new image</h3>
        {!serverMediaReady && <div className="rounded-xl border border-brand/30 bg-brand/10 px-4 py-3.5 text-sm" role="status"><AlertTriangle size={17} className="inline text-brand mr-2" /> Backend is not connected. Real generation stays disabled; no placeholder image will be shown.</div>}
        {workspaceChoices.length > 1 && <Field label="Workspace"><select className="input" value={workspaceId || ''} onChange={event => { setWorkspaceId(event.target.value); setImages([]); setSelected(''); }}><option value="">Choose workspace</option>{workspaceChoices.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></Field>}
        <Field label="Prompt"><textarea className="input min-h-[96px]" value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="Describe the image you want…" maxLength={2000} /></Field>
        <Field label="Provider prompt preview"><div className="input !cursor-default text-[.82rem] leading-relaxed muted min-h-[64px]">{enhanced}</div></Field>
        <Field label="Style"><div className="flex flex-wrap gap-2">{IMAGE_STYLES.map(s => <button type="button" key={s.name} onClick={() => setStyle(s.name)} className={`chip ${style === s.name ? 'active' : ''}`}>{s.name}</button>)}</div></Field>
        <Field label="Aspect ratio"><div className="flex gap-2 flex-wrap">{ASPECT_RATIOS.map(r => <button type="button" key={r.label} onClick={() => setRatio(r.label)} className={`chip ${ratio === r.label ? 'active' : ''}`}>{r.label}</button>)}</div></Field>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={generating || editing || !serverMediaReady || !workspaceId} className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2 disabled:opacity-50" onClick={() => void generate()}>{generating ? <><Loader2 size={16} className="animate-spin" /> Generating…</> : <><Wand2 size={16} /> Generate Image</>}</button>
          <button type="button" className="btn-ghost px-4 py-3 text-sm inline-flex items-center gap-2" onClick={attachToPost}><Check size={15} /> Attach to Post Draft</button>
        </div>
        <button type="button" className="btn-ghost w-full py-3 text-sm inline-flex items-center justify-center gap-2" onClick={saveBrief}><Save size={15} /> Save Text Brief</button>
      </div>

      <div className="space-y-5">
        <section className="panel p-5 sm:p-6" aria-labelledby="image-preview-heading">
          <div className="flex items-center justify-between gap-3 mb-4"><h3 id="image-preview-heading" className="font-display text-2xl font-bold">Image preview</h3>{selectedImage && <span className="text-xs muted truncate">{selectedImage.name}</span>}</div>
          {selectedImage?.url ? <img src={selectedImage.url} alt={selectedImage.name} className="w-full rounded-xl object-contain bg-black/30" style={{ aspectRatio: ratio.replace(':', '/'), maxHeight: 520 }} /> : <div className="rounded-xl border border-dashed min-h-64 flex flex-col items-center justify-center text-center p-6" style={{ borderColor: 'var(--line2)', background: 'var(--bg2)' }}><ImageIcon size={30} className="text-brand mb-3" /><p className="font-semibold">Your image will appear here</p><p className="muted text-sm mt-1">Generate an image or upload a PNG, JPG, or WebP to begin editing.</p></div>}
          <div className="flex gap-2 mt-4 flex-wrap">
            <label className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2 cursor-pointer"><Upload size={15} /> {uploading ? 'Uploading…' : 'Upload Image'}<input type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" className="sr-only" disabled={uploading} onChange={e => { const file = e.target.files?.[0]; if (file) void onUpload(file); e.target.value = ''; }} /></label>
            {selectedImage?.url && <button type="button" onClick={() => void downloadImage(selectedImage)} className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2"><Download size={15} /> Download</button>}
            <Link to="/app/content" className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2"><PenSquare size={15} /> Open in Content Studio</Link>
          </div>
        </section>

        <section className="panel p-5 sm:p-6 space-y-3" aria-labelledby="edit-image-heading">
          <h3 id="edit-image-heading" className="font-display text-2xl font-bold flex items-center gap-2"><Wand2 size={19} className="text-brand" /> Edit Image</h3>
          <p className="text-sm muted leading-relaxed">Selected source: <b className="text-white">{selectedImage?.name || 'none'}</b>. Each successful edit is saved as a separate workspace image version.</p>
          <Field label="Editing instruction"><textarea className="input min-h-[82px]" value={editInstruction} onChange={e => setEditInstruction(e.target.value)} placeholder="Change the background to a night garden, warm the lighting, remove the cup, or adjust the product color…" maxLength={1000} /></Field>
          <button type="button" disabled={editing || generating || !serverMediaReady || !workspaceId || !selectedImage?.url} className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2 disabled:opacity-50" onClick={() => void aiEdit()}>{editing ? <><Loader2 size={16} className="animate-spin" /> Editing…</> : <><Sparkles size={15} /> Edit Image</>}</button>
        </section>

        <section className="panel p-5 sm:p-6" aria-labelledby="image-history-heading">
          <h3 id="image-history-heading" className="font-display text-2xl font-bold mb-4 flex items-center gap-2"><History size={19} className="text-brand" /> Image versions & history</h3>
          {historyError && <p role="alert" className="text-sm text-red-300 mb-3">{historyError}</p>}
          {!images.length ? <p className="muted text-sm">No saved images yet. Generated images and successful edits are stored here.</p> : <ul className="space-y-2.5">{images.map((image, index) => <li key={`${imageKey(image)}-${index}`}><button type="button" onClick={() => setSelected(imageKey(image))} className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-left border transition ${selected === imageKey(image) ? 'border-brand/50 bg-brand/10' : ''}`} style={selected === imageKey(image) ? undefined : { background: 'var(--bg2)', borderColor: 'var(--line2)' }}>
            {image.url ? <img src={image.url} alt="" className="w-12 h-12 rounded-lg object-cover shrink-0" /> : <span className="w-12 h-12 rounded-lg border border-brand/20 flex items-center justify-center text-brand shrink-0"><ImageIcon size={18} /></span>}
            <span className="flex-1 min-w-0"><span className="block line-clamp-1">{image.name}</span><span className="block text-xs muted mt-1">{image.sourceAssetId ? 'Edited version' : image.assetId ? 'Original / generated' : 'Text brief or local upload'}{image.createdAt ? ` · ${new Date(image.createdAt).toLocaleString()}` : ''}</span></span>
          </button></li>)}</ul>}
          <p className="text-xs muted mt-3">Select any version to preview it, download it, or use it as the source for another edit.</p>
        </section>
      </div>
    </div>
    <Modal open={showSetup} onClose={() => setShowSetup(false)} title="Gemini image provider setup"><div className="space-y-3 text-sm muted leading-relaxed">
      <p>Image calls run in authenticated Supabase Edge Functions. The API key is never sent to the browser.</p>
      <ol className="list-decimal pl-5 space-y-2"><li>Apply migrations <code className="text-brand">001–006</code> to staging and deploy <code className="text-brand">ai-image-generate</code> and <code className="text-brand">ai-image-edit</code>.</li><li>Set Edge Function secrets: <code className="text-brand">GEMINI_API_KEY</code>, <code className="text-brand">GEMINI_IMAGE_MODEL</code> (a Gemini model supporting image output), plus Supabase server secrets.</li><li>Configure private <code className="text-brand">media</code> Storage policies and set optional <code className="text-brand">IMAGE_GENERATION_CREDITS</code> / <code className="text-brand">IMAGE_EDIT_CREDITS</code>.</li></ol>
      <p>No image is shown as generated unless Gemini returns valid image bytes and the server saves a workspace-owned asset. Failed provider calls are refunded idempotently.</p><button type="button" className="btn-gold w-full py-3 text-sm mt-2" onClick={() => setShowSetup(false)}>Understood</button>
    </div></Modal>
  </div>;
}
