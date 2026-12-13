import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { PenSquare, Image as ImageIcon, Video, Film, Sparkles, Save, CalendarDays, Check, Upload, RefreshCw, Download, Play, Pause, Wand2, Facebook, Instagram, Clock3, AlertTriangle } from 'lucide-react';
import { PageHead, StatusBadge, DemoBadge, Field, Modal, EmptyState } from '../components/ui';
import { useStore, uid, addDays, generateCaption, hashtagsFor, cap, type Platform, type Post } from '../lib/store';
import { supabase, config } from '../lib/supabase';
import { uploadWorkspaceImage } from '../lib/aiImageMedia';

const PLATFORM_CHIPS: Platform[] = ['Facebook', 'Instagram', 'Both'];

function PlatformChips({ value, onChange }: { value: Platform; onChange: (p: Platform) => void }) {
  return <div className="flex gap-2 flex-wrap">{PLATFORM_CHIPS.map(p => <button type="button" key={p} onClick={() => onChange(p)} className={`chip ${value === p ? 'active' : ''}`}>{p === 'Both' ? 'Both platforms' : p}</button>)}</div>;
}

export function ContentStudio() {
  const { brand, posts, setPosts, toast, log, media, workspaceId } = useStore();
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
    if (!config.aiGenerationEnabled || !supabase || !workspaceId) {
      toast('Live AI is not enabled for this Preview workspace yet. Configure the Preview AI flag, Supabase workspace and Gemini secret first.', 'info');
      return;
    }
    setBusy(true);
    void (async () => {
      try {
        const { data, error } = await supabase!.functions.invoke('ai-generate', {
          body: {
            workspace_id: workspaceId,
            request_id: crypto.randomUUID(),
            prompt: [
              'Create a ready-to-publish social media post for the selected platform(s).',
              'Return exactly two sections: CAPTION: followed by the caption, then HASHTAGS: followed by 5-10 relevant hashtags.',
              'Do not invent prices, discounts, addresses, product claims or business facts.',
              `Brand: ${brand.name}. Industry: ${brand.industry}. Brand voice: ${brand.tone}.`,
              `Audience: ${brand.audience}. Products: ${brand.products}. Location: ${brand.location}.`,
              `Platform: ${platform}. Topic: ${topic.trim()}.`,
            ].join('\n'),
          },
        });
        if (error || !data || typeof data.text !== 'string') throw new Error('AI generation failed');
        const generated = data.text as string;
        const captionPart = generated.match(/CAPTION:\s*([\s\S]*?)(?=HASHTAGS:|$)/i)?.[1]?.trim();
        const hashtagPart = generated.match(/HASHTAGS:\s*([\s\S]*)$/i)?.[1]?.trim();
        if (!captionPart) throw new Error('AI returned an invalid content format');
        setCaption(captionPart);
        setTags(hashtagPart || hashtagsFor(topic, brand));
        toast('AI caption and hashtags generated successfully.');
        log(`AI content generated for ${platform}`);
      } catch {
        toast('AI generation failed. No demo content was substituted; check provider setup and available credits.', 'err');
      } finally {
        setBusy(false);
      }
    })();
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
      <PageHead eyebrow="Content Studio" title="Write once. Publish everywhere." sub={`Brand voice: ${brand.tone} · ${brand.name}. Live Gemini generation is available only when the Preview AI integration is enabled and configured.`} />
      <div className="grid xl:grid-cols-[1fr_1.15fr] gap-5 items-start">
        <div className="space-y-5">
          <form className="panel-gold p-6 space-y-4" onSubmit={generate}>
            <h3 className="font-display text-2xl font-bold flex items-center gap-2"><PenSquare size={19} className="text-gold" /> AI post generator</h3>
            <Field label="Topic / idea"><input className="input" value={topic} onChange={e => setTopic(e.target.value)} placeholder="e.g. Weekend special — two-for-one desserts" /></Field>
            <Field label="Platforms"><PlatformChips value={platform} onChange={setPlatform} /></Field>
            <Field label="Publishing mode">
              <div className="grid grid-cols-2 gap-2">
                {(['Automatic', 'Approval required'] as const).map(m => (
                  <button type="button" key={m} onClick={() => setMode(m)} className={`py-2.5 rounded-xl text-sm font-semibold border ${mode === m ? 'gold-grad text-obsidian border-transparent' : 'btn-ghost'}`}>{m === 'Automatic' ? 'Fully Automatic' : 'Approval Required'}</button>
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
                  <div className="px-4 py-3 flex items-center gap-2.5"><span className="w-9 h-9 rounded-full gold-grad text-obsidian font-display font-bold flex items-center justify-center">{brand.name.charAt(0)}</span><div><p className="text-sm font-semibold leading-none">{brand.name}</p><p className="text-[.68rem] muted mt-1">Sponsored · {time}</p></div><Facebook size={16} className="ml-auto text-sky-300" /></div>
                  <div className="mx-4 mb-3 rounded-xl h-28 gold-grad flex items-center justify-center text-obsidian/70 font-display text-lg px-4 text-center">{attach || 'Your media preview'}</div>
                  <p className="px-4 text-sm leading-relaxed whitespace-pre-line">{caption}</p>
                  <p className="px-4 pb-4 pt-2 text-sm text-sky-300">{tags}</p>
                </div>
              )}
              {previewFor('Instagram') && (
                <div className="rounded-xl overflow-hidden border" style={{ borderColor: 'var(--line2)', background: 'var(--bg2)' }}>
                  <div className="px-4 py-3 flex items-center gap-2.5"><span className="w-9 h-9 rounded-full gold-grad text-obsidian font-display font-bold flex items-center justify-center">{brand.name.charAt(0)}</span><div><p className="text-sm font-semibold leading-none">{brand.name.toLowerCase().replace(/\s/g, '')}</p><p className="text-[.68rem] muted mt-1">Original audio · {time}</p></div><Instagram size={16} className="ml-auto text-pink-300" /></div>
                  <div className="mx-4 mb-3 rounded-xl aspect-square gold-grad flex items-center justify-center text-obsidian/70 font-display text-lg px-4 text-center" style={{ background: 'linear-gradient(150deg,#521D2A,#101D36 60%,#08090C)' }}><span className="text-gold">{attach || 'Your media preview'}</span></div>
                  <p className="px-4 text-sm leading-relaxed whitespace-pre-line"><b>{brand.name.toLowerCase().replace(/\s/g, '')}</b> {caption}</p>
                  <p className="px-4 pb-4 pt-2 text-sm text-sky-300">{tags}</p>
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
  { name: 'Luxury advertising', grad: 'linear-gradient(150deg,#C9A961,#521D2A)', hint: 'cinematic light, obsidian backdrop, gold rim lighting' },
  { name: 'Food photography', grad: 'linear-gradient(150deg,#8A4B2A,#521D2A)', hint: 'overhead styling, steam, rich texture, natural light' },
  { name: 'Product photography', grad: 'linear-gradient(150deg,#101D36,#08090C)', hint: 'studio product shot, soft shadows, premium reflections' },
  { name: 'Minimalist design', grad: 'linear-gradient(150deg,#F7F5F0,#C9A961)', hint: 'clean composition, generous negative space, ivory tones' },
  { name: 'Business promotion', grad: 'linear-gradient(150deg,#101D36,#C9A961)', hint: 'confident corporate composition, navy and gold palette' },
  { name: 'Lifestyle marketing', grad: 'linear-gradient(150deg,#521D2A,#101D36)', hint: 'warm lifestyle scene, authentic moments, golden hour' },
  { name: 'Seasonal campaigns', grad: 'linear-gradient(150deg,#521D2A,#C9A961)', hint: 'seasonal props, festive warmth, premium styling' },
];

export function ImageStudio() {
  const { toast, log, media, setMedia, brand, setPosts, workspaceId } = useStore();
  const [prompt, setPrompt] = useState(`Signature dish on a dark slate plate, ${brand.name}, cinematic`);
  const [style, setStyle] = useState(IMAGE_STYLES[1].name);
  const [ratio, setRatio] = useState('4:5');
  const [showSetup, setShowSetup] = useState(false);
  const [seed, setSeed] = useState(1);
  const [generating, setGenerating] = useState(false);
  const [generatedImage, setGeneratedImage] = useState('');
  const [generatedMediaId, setGeneratedMediaId] = useState<string | null>(null);
  const [uploadedMediaId, setUploadedMediaId] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [editPrompt, setEditPrompt] = useState('Improve lighting, refine details and keep the main subject unchanged.');
  const sel = IMAGE_STYLES.find(s => s.name === style) || IMAGE_STYLES[0];
  const enhanced = useMemo(() => `${prompt.trim() || 'Premium marketing visual'} — ${sel.hint}, ${ratio} composition, ultra-detailed, brand palette of obsidian black and royal gold.`, [prompt, sel, ratio]);

  const generateImage = (sourceMediaId?: string) => {
    if (!config.aiGenerationEnabled || !supabase || !workspaceId) {
      setShowSetup(true);
      return;
    }
    const requestPrompt = sourceMediaId ? editPrompt.trim() : enhanced;
    if (requestPrompt.length < 8) { toast(sourceMediaId ? 'Describe the image edit in at least 8 characters.' : 'Describe the image in at least 8 characters.', 'err'); return; }
    setGenerating(true);
    void (async () => {
      try {
        const { data, error } = await supabase!.functions.invoke('ai-image-generate', {
          body: {
            workspace_id: workspaceId,
            request_id: crypto.randomUUID(),
            prompt: requestPrompt,
            aspect_ratio: ratio,
            ...(sourceMediaId ? { source_media_id: sourceMediaId } : {}),
          },
        });
        if (error || typeof data?.image_data !== 'string' || typeof data?.mime_type !== 'string'
          || typeof data?.media_id !== 'string' || typeof data?.signed_url !== 'string'
          || data?.persistence !== 'supabase_storage') {
          const reason = typeof data?.error === 'string' ? data.error : 'image_generation_or_storage_failed';
          throw new Error(reason);
        }
        setGeneratedImage('data:' + data.mime_type + ';base64,' + data.image_data);
        setGeneratedMediaId(data.media_id);
        setMedia(items => [`Saved image · ${data.media_id.slice(0, 8)}`, ...items]);
        toast('AI image generated and saved to private Workspace Storage.');
        log('AI image generated with Gemini');
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'image_generation_failed';
        toast(reason.includes('insufficient_credits') ? 'Not enough AI credits to generate this image.' : 'Image generation failed. Check Gemini setup and Preview deployment.', 'err');
      } finally { setGenerating(false); }
    })();
  };

  const uploadSourceImage = (file: File) => {
    if (!supabase || !workspaceId) { toast('Workspace access is not ready. Sign in and select a workspace first.', 'err'); return; }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size < 128 || file.size > 6_000_000) {
      toast('Choose a PNG, JPEG or WebP image up to 6 MB.', 'err');
      return;
    }
    setUploadingImage(true);
    void (async () => {
      try {
        const uploaded = await uploadWorkspaceImage(file, workspaceId);
        setUploadedMediaId(uploaded.mediaId);
        setMedia(items => [`Uploaded image · ${file.name}`, ...items]);
        toast('Your image was uploaded and validated in private Workspace Storage.');
        log(`Uploaded image for AI editing: ${file.name}`);
      } catch {
        toast('Image upload or server-side validation failed. The file was not added to your library.', 'err');
      } finally { setUploadingImage(false); }
    })();
  };

  const downloadImage = () => {
    if (!generatedImage) return;
    const link = document.createElement('a');
    link.href = generatedImage;
    link.download = 'promora-ai-image.png';
    link.click();
  };

  const attachToPost = () => {
    setPosts(prev => [{
      id: uid(), title: `Image post — ${prompt.slice(0, 36) || 'Untitled'}`, caption: generateCaption(prompt, brand, 'Both'), hashtags: hashtagsFor(prompt, brand),
      platform: 'Both', date: addDays(1), time: '18:00', status: 'draft', type: 'Post', mode: 'Automatic', media: `${style} · ${ratio}`,
    }, ...prev]);
    toast('Image brief attached to a new draft post. Find it in Content Studio drafts.');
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
            <div className="flex gap-2 flex-wrap">{['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'].map(r => <button type="button" key={r} onClick={() => setRatio(r)} className={`chip ${ratio === r ? 'active' : ''}`}>{r}</button>)}</div>
          </Field>
          <div className="flex flex-wrap gap-2">
            <button disabled={generating} className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2 disabled:opacity-60" onClick={() => generateImage()}><Wand2 size={16} /> {generating ? "Generating…" : "Generate Image"}</button>
            {generatedImage && <button className="btn-ghost px-4 py-3 text-sm inline-flex items-center gap-2" onClick={downloadImage}><Download size={15} /> Download Image</button>}
            {(generatedMediaId || uploadedMediaId) && <div className="w-full space-y-2"><Field label="Edit image"><textarea className="input min-h-[72px]" value={editPrompt} onChange={e => setEditPrompt(e.target.value)} /></Field>{generatedMediaId && <button disabled={generating || !editPrompt.trim()} className="btn-ghost w-full py-3 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60" onClick={() => generateImage(generatedMediaId)}><Wand2 size={15} /> {generating ? 'Editing…' : 'Edit Generated Image'}</button>}{uploadedMediaId && <button disabled={generating || !editPrompt.trim()} className="btn-ghost w-full py-3 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60" onClick={() => generateImage(uploadedMediaId)}><Wand2 size={15} /> {generating ? 'Editing…' : 'Edit Uploaded Image'}</button>}</div>}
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
              <div className="rounded-xl flex items-center justify-center text-center px-6 transition-all" style={{ background: sel.grad, aspectRatio: ratio.replace(':', '/') }}>
                <div>
                  <p className="font-display text-xl sm:text-2xl text-white/95 max-w-md leading-snug">“{prompt.trim() || 'Your image prompt'}”</p>
                  <p className="text-white/60 text-xs mt-3 tracking-widest uppercase font-bold">{brand.name} · {style}</p>
                  <p className="text-white/45 text-[.68rem] mt-2">Prompt style preview — generate to render the actual image.</p>
                </div>
              </div>
            )}
            <div className="flex gap-2 mt-4 flex-wrap">
              <label className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2 cursor-pointer">
                <Upload size={15} /> {uploadingImage ? 'Uploading…' : 'Upload to Library'}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={uploadingImage} onChange={e => { const f = e.target.files?.[0]; if (f) uploadSourceImage(f); e.currentTarget.value = ''; }} />
              </label>
              <Link to="/app/content" className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2"><PenSquare size={15} /> Open in Content Studio</Link>
            </div>
          </div>
          <div className="panel p-6">
            <h3 className="font-display text-2xl font-bold mb-4">Media library</h3>
            {media.length === 0
              ? <p className="muted text-sm">Nothing saved yet. Save a brief or upload an image above.</p>
              : <ul className="space-y-2.5">{media.map((m, i) => <li key={i} className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}><ImageIcon size={16} className="text-gold shrink-0" /><span className="flex-1 line-clamp-1">{m}</span><button className="text-gold font-semibold text-xs shrink-0" onClick={attachToPost}>Attach to post</button></li>)}</ul>}
          </div>
        </div>
      </div>
      <Modal open={showSetup} onClose={() => setShowSetup(false)} title="Connect an image provider">
        <div className="space-y-3 text-sm muted leading-relaxed">
          <p>To render real images, PROMORA needs the Gemini API key stored only in Supabase Edge Function secrets:</p>
          <ol className="list-decimal pl-5 space-y-2">
            <li>Store <code className="text-gold">GEMINI_API_KEY</code> in Supabase Edge Function secrets.</li>
            <li>Set the Preview Pages environment variable <code className="text-gold">VITE_ENABLE_AI_GENERATION=true</code> and redeploy Preview.</li>
            <li>The image endpoint debits 20 workspace credits, validates the generated image and stores it in private Workspace Storage. A signed preview URL is returned after persistence.</li>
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
  const { brand, toast, log, setPosts, workspaceId } = useStore();
  const [topic, setTopic] = useState('Inside our kitchen — from prep to plate in 15 seconds');
  const [goal, setGoal] = useState('Bookings & visits');
  const [ideas, setIdeas] = useState<string[]>([]);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [playing, setPlaying] = useState(false);
  const [sceneIdx, setSceneIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [renderedVideo, setRenderedVideo] = useState('');
  const [renderedMediaId, setRenderedMediaId] = useState<string | null>(null);
  const [durationSeconds, setDurationSeconds] = useState<10 | 15>(15);
  const [resolution, setResolution] = useState<'240p' | '480p' | '720p' | '1080p'>('720p');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9'>('9:16');

  const invokeTextAI = async (prompt: string) => {
    if (!config.aiGenerationEnabled || !supabase || !workspaceId) {
      toast('Live Gemini AI is not enabled for this Preview workspace. Configure the Preview AI flag, workspace and Gemini secret.', 'info');
      return null;
    }
    const { data, error } = await supabase.functions.invoke('ai-generate', {
      body: { workspace_id: workspaceId, request_id: crypto.randomUUID(), prompt },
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
          'Each concept should be a concise, production-ready hook and story idea for a 10–15 second social video in the selected ' + aspectRatio + ' aspect ratio.',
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
          'Create a ' + durationSeconds + '-second social video script for aspect ratio ' + aspectRatio + ' as strict JSON only.',
          'Return an array of exactly four objects with keys: time, visual, voiceover, subtitle.',
          'Use four scene time ranges covering exactly ' + durationSeconds + ' seconds in order.',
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
    if (!config.aiGenerationEnabled || !supabase || !workspaceId) {
      toast('Live Gemini generation is not enabled for this Preview workspace.', 'info');
      return;
    }
    if (!scenes.length) { toast('Generate a video script before rendering.', 'err'); return; }
    setRenderedVideo('');
    setRenderedMediaId(null);
    setRendering(true);
    void (async () => {
      try {
        const prompt = [
          'Create a cinematic ' + durationSeconds + '-second social marketing video in ' + aspectRatio + ' aspect ratio from this approved storyboard.',
          'Use coherent motion, professional lighting and a polished brand-safe visual style.',
          'Do not render captions, text, logos, prices or claims; those can be overlaid later.',
          'Brand: ' + brand.name + '; industry: ' + brand.industry + '; visual voice: ' + brand.tone + '.',
          'Topic: ' + topic.trim() + '.',
          scenes.map((scene, index) => 'Scene ' + (index + 1) + ': ' + scene.visual + '. Voiceover intent: ' + scene.vo).join('\n'),
        ].join('\n');
        const { data, error } = await supabase!.functions.invoke('ai-video-generate', {
          body: { workspace_id: workspaceId, request_id: crypto.randomUUID(), prompt, aspect_ratio: aspectRatio, duration_seconds: durationSeconds, resolution },
        });
        if (error || data?.mime_type !== 'video/mp4'
          || typeof data?.media_id !== 'string' || typeof data?.signed_url !== 'string'
          || data?.persistence !== 'supabase_storage') {
          const reason = typeof data?.error === 'string' ? data.error : 'video_generation_or_storage_failed';
          throw new Error(reason);
        }
        setRenderedVideo(data.signed_url);
        setRenderedMediaId(data.media_id);
        toast(`AI video rendered and saved to private Workspace Storage (${data.media_id.slice(0, 8)}).`);
        log('AI video generated with Gemini');
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'video_generation_failed';
        toast(reason.includes('insufficient_credits') ? 'Not enough workspace AI credits. Video credits scale with the selected clip duration and quality.' : 'Video rendering failed. Provider access may be unavailable; any debited credits are refunded on failure.', 'err');
      } finally { setRendering(false); }
    })();
  };

  const downloadVideo = () => {
    if (!renderedVideo) return;
    const link = document.createElement('a');
    link.href = renderedVideo;
    link.download = 'promora-ai-video.mp4';
    link.click();
  };


  const exportScript = () => {
    const text = `${brand.name} — Video Script\nTopic: ${topic}\nGoal: ${goal}\nFormat: ${aspectRatio} social video\n\n` + scenes.map((s, i) => `Scene ${i + 1} (${s.time})\nVisual: ${s.visual}\nVoiceover: ${s.vo}\nSubtitle: ${s.subtitle}`).join('\n\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a'); a.href = url; a.download = 'promora-video-script.txt'; a.click(); URL.revokeObjectURL(url);
    toast('Script exported as a text file.');
  };
  const saveAsPost = () => {
    const title = `Video — ${topic.slice(0, 40)}`;
    const caption = generateCaption(topic, brand, 'Both');
    const hashtags = hashtagsFor(topic, brand);
    const date = addDays(2);
    const time = '19:15';
    void (async () => {
      let id = uid();
      if (supabase && workspaceId) {
        const { data, error } = await supabase.from('content_items').insert({
          workspace_id: workspaceId, title, caption, hashtags, platform: 'both', content_type: 'video',
          status: 'draft', scheduled_at: new Date(`${date}T${time}:00`).toISOString(),
          publishing_mode: 'approval_required', media_asset_id: renderedMediaId,
        }).select('id').single();
        if (error || !data?.id) { toast('Video draft could not be saved to the workspace.', 'err'); return; }
        id = data.id;
      }
      setPosts(prev => [{ id, title, caption, hashtags, platform: 'Both', date, time, status: 'draft', type: 'Reel', mode: 'Approval required', media: renderedMediaId ? 'AI video asset' : 'Video brief' }, ...prev]);
      toast(renderedMediaId ? 'AI video and Reel draft saved to the workspace.' : 'Video brief saved as a Reel draft.');
      log('Video draft saved');
    })();
  };

  return (
    <div>
      <PageHead eyebrow="Video Studio" title="Short-form video, planned to publish." sub="Create 10–15 second AI video clips at 720p or 1080p. 240p and 480p will unlock when reliable server-side transcoding is available." />
      <div className="mb-5"><Link to="/app/video-editor" className="btn-ghost inline-flex items-center gap-2 px-4 py-2 text-sm"><Film size={15} /> Open Long Video Editor · 60–90 sec</Link></div>
      <div className="grid xl:grid-cols-[1fr_1.1fr] gap-5 items-start">
        <div className="space-y-5">
          <div className="panel-gold p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold flex items-center gap-2"><Video size={19} className="text-gold" /> AI video idea generator</h3>
            <Field label="Topic"><input className="input" value={topic} onChange={e => setTopic(e.target.value)} /></Field>
            <div className="grid sm:grid-cols-3 gap-3"><Field label="Clip duration"><select className="input" value={durationSeconds} onChange={e => setDurationSeconds(Number(e.target.value) as 10 | 15)}><option value={10}>10 seconds</option><option value={15}>15 seconds</option></select></Field><Field label="Video quality"><select className="input" value={resolution} onChange={e => setResolution(e.target.value as typeof resolution)}><option value="240p" disabled>240p · transcoding required</option><option value="480p" disabled>480p · transcoding required</option><option value="720p">720p</option><option value="1080p">1080p</option></select></Field><Field label="Aspect ratio"><select className="input" value={aspectRatio} disabled={busy || rendering} onChange={e => { const next = e.target.value as typeof aspectRatio; setAspectRatio(next); setIdeas([]); setScenes([]); setSceneIdx(0); setRenderedVideo(''); setRenderedMediaId(null); setPlaying(false); }}><option value="9:16">9:16 · Portrait / Shorts</option><option value="16:9">16:9 · Landscape</option></select></Field></div>
            <Field label="Goal">
              <select className="input" value={goal} onChange={e => setGoal(e.target.value)}><option>Bookings & visits</option><option>Product sales</option><option>Followers & reach</option><option>Event RSVPs</option></select>
            </Field>
            <button disabled={busy} className="btn-gold w-full py-3.5 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60" onClick={makeIdeas}><Sparkles size={16} /> {busy ? "Generating…" : "Generate AI Ideas"}</button>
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
                <span className="flex gap-2"><button className="btn-ghost px-3 py-2 text-xs inline-flex items-center gap-1.5" onClick={exportScript}><Download size={13} /> Export .txt</button><button disabled={rendering} className="btn-gold px-3 py-2 text-xs disabled:opacity-60" onClick={renderVideo}>{rendering ? "Rendering…" : "Render Video"}</button><button className="btn-ghost px-3 py-2 text-xs" onClick={saveAsPost}>Save as Reel Draft</button></span></div>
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
          <div className="flex items-center justify-between mb-4"><h3 className="font-display text-2xl font-bold">{aspectRatio} preview</h3><span className="text-xs muted">{aspectRatio === '9:16' ? 'Reel / Shorts' : 'Landscape / YouTube'}</span></div>
          {renderedVideo && <div className="space-y-2 mb-4"><video src={renderedVideo} controls playsInline className="w-full rounded-xl bg-black" /><button className="btn-ghost w-full py-2.5 text-sm inline-flex items-center justify-center gap-2" onClick={downloadVideo}><Download size={15} /> Download MP4</button><p className="text-xs muted text-center">Generated video is saved to private Workspace Storage after server-side file validation.</p></div>}
          <div className="mx-auto max-w-[320px] rounded-[28px] overflow-hidden border relative" style={{ borderColor: 'var(--line)', maxWidth: aspectRatio === '9:16' ? 320 : 560, aspectRatio: aspectRatio.replace(':', '/'), background: 'linear-gradient(170deg,#521D2A,#101D36 55%,#08090C)' }}>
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
                <p className="text-white/55 text-xs mt-2 leading-relaxed">Generate ideas and script a scene to preview it. Final rendering connects to your video provider.</p>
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
          <p className="text-xs muted text-center mt-4 leading-relaxed">Storyboard preview is for planning. Render Video creates the selected 10–15 second MP4 at the selected quality and saves it to private Workspace Storage; save it as a Reel draft to add it to your Calendar.</p>
        </div>
      </div>
    </div>
  );
}
