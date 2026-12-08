import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, Film, Wand2, Loader2, Trash2 } from 'lucide-react';
import { PageHead, Field } from '../components/ui';
import { useStore } from '../lib/store';
import { supabase, config } from '../lib/supabase';
import { buildSubtitleCues, clearExportFrameIfUnavailable, getMissingClipSlots, reorderClipSlots, shouldDrawExportFrame } from '../lib/video-editor-timeline';

type Clip = { id: string; slot: number; mediaId: string; url: string; prompt: string; caption: string; captionStartSeconds: number; captionEndSeconds: number };
type FilterName = 'none' | 'warm' | 'mono' | 'vivid' | 'soft';
const FILTERS: Record<FilterName, string> = {
  none: 'none', warm: 'sepia(.22) saturate(1.25)', mono: 'grayscale(1)', vivid: 'saturate(1.45) contrast(1.08)', soft: 'brightness(1.08) saturate(.85)',
};

export default function VideoEditor() {
  const { workspaceId, brand, toast, log } = useStore();
  const [topic, setTopic] = useState('A cinematic brand story with a strong opening, product showcase and closing call to action');
  const [totalSeconds, setTotalSeconds] = useState<60 | 75 | 90>(60);
  const [resolution, setResolution] = useState<'240p' | '480p' | '720p' | '1080p'>('720p');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9'>('9:16');
  const [clips, setClips] = useState<Clip[]>([]);
  const [active, setActive] = useState(0);
  const [filter, setFilter] = useState<FilterName>('none');
  const [captionStyle, setCaptionStyle] = useState<'clean' | 'bold' | 'boxed'>('boxed');
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportQuality, setExportQuality] = useState<'720p' | '1080p'>('720p');
  const previewRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<MediaElementAudioSourceNode | null>(null);

  useEffect(() => () => {
    const audioContext = audioContextRef.current;
    if (audioContext && audioContext.state !== 'closed') void audioContext.close();
  }, []);

  const clipCount = totalSeconds / 15;
  const selected = clips[active];
  const completedSeconds = clips.length * 15;
  const filterCss = FILTERS[filter];

  const updateSelected = (patch: Partial<Clip>) => {
    setClips(items => items.map((clip, index) => index === active ? { ...clip, ...patch } : clip));
  };

  const removeSelectedClip = () => {
    if (!selected || busy || exporting) return;
    const removedIndex = active;
    setClips(items => items.filter((_, index) => index !== removedIndex));
    setActive(Math.max(0, Math.min(removedIndex, clips.length - 2)));
    toast('Selected clip removed from this edit. Generate again to fill the missing 15 seconds.');
  };

  const moveSelectedClip = (direction: -1 | 1) => {
    const target = active + direction;
    if (target < 0 || target >= clips.length || busy || exporting) return;
    setClips(items => reorderClipSlots(items, active, target));
    setActive(target);
  };

  const generateLongVideo = async () => {
    if (!config.aiGenerationEnabled || !supabase || !workspaceId) {
      toast('Live AI generation requires a signed-in workspace and the Preview AI setting.', 'err');
      return;
    }
    if (topic.trim().length < 8) { toast('Describe the long video in at least 8 characters.', 'err'); return; }
    setBusy(true);
    try {
      // Preserve each clip's timeline slot. If a middle clip was removed,
      // regenerate the first missing slot instead of appending at the end.
      const workingClips = [...clips];
      const missingSlots = new Set(getMissingClipSlots(workingClips, clipCount));
      for (let index = 0; index < clipCount; index += 1) {
        if (!missingSlots.has(index)) continue;
        const prompt = [
          'Create one 15-second cinematic marketing video clip. This is clip ' + (index + 1) + ' of ' + clipCount + ' in one ' + totalSeconds + '-second campaign.',
          'Maintain visual continuity, consistent brand palette and subject identity across clips.',
          'Clip role: ' + (index === 0 ? 'opening hook' : index === clipCount - 1 ? 'closing payoff and call to action' : 'middle story beat ' + index) + '.',
          'Do not render subtitles, text, logos, watermarks, prices or unsupported factual claims.',
          'Brand: ' + brand.name + '; industry: ' + brand.industry + '; tone: ' + brand.tone + '.',
          'Campaign brief: ' + topic.trim(),
        ].join('\n');
        const { data, error } = await supabase.functions.invoke('ai-video-generate', {
          body: { workspace_id: workspaceId, request_id: crypto.randomUUID(), prompt, aspect_ratio: aspectRatio, duration_seconds: 15, resolution },
        });
        if (error || data?.mime_type !== 'video/mp4' || typeof data?.media_id !== 'string' || typeof data?.signed_url !== 'string' || data?.persistence !== 'supabase_storage') {
          const reason = typeof data?.error === 'string' ? data.error : 'video_generation_or_storage_failed';
          throw new Error('Clip ' + (index + 1) + ': ' + reason);
        }
        const clip: Clip = { id: crypto.randomUUID(), slot: index, mediaId: data.media_id, url: data.signed_url, prompt, caption: '', captionStartSeconds: 0, captionEndSeconds: 15 };
        workingClips.push(clip);
        workingClips.sort((a, b) => a.slot - b.slot);
        setClips([...workingClips]);
        setActive(workingClips.findIndex(item => item.id === clip.id));
      }
      toast(totalSeconds + '-second video assembled as ' + clipCount + ' stored clips. Nothing was published.');
      log('Generated ' + clipCount + ' long-video clips at ' + resolution);
    } catch (error) {
      toast(error instanceof Error ? error.message + '. Completed clips were kept; run again to continue.' : 'Long-video generation stopped. Completed clips were kept.', 'err');
    } finally { setBusy(false); }
  };

  const draftCaptions = async () => {
    if (!selected || !config.aiGenerationEnabled || !supabase || !workspaceId) {
      toast('Select a generated clip and enable workspace AI to draft captions.', 'err');
      return;
    }
    try {
      const { data, error } = await supabase.functions.invoke('ai-generate', {
        body: { workspace_id: workspaceId, request_id: crypto.randomUUID(), prompt: 'Write concise, readable on-screen subtitle lines for this marketing video scene. Return only the caption text, no quotation marks or commentary. Do not invent facts. Scene brief: ' + selected.prompt },
      });
      if (error || typeof data?.text !== 'string' || !data.text.trim()) throw new Error('caption_draft_failed');
      updateSelected({ caption: data.text.trim() });
      toast('Caption draft created from the scene brief. Please review timing and wording.');
    } catch {
      toast('Caption draft failed. No placeholder text was inserted.', 'err');
    }
  };

  const exportEditedVideo = async () => {
    const video = previewRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !clips.length) return;
    if (clips.length !== clipCount) {
      toast('Fill every 15-second clip slot before exporting the complete video.', 'err');
      return;
    }
    if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
      toast('This browser does not support video export. Try a current desktop Chrome or Edge browser.', 'err');
      return;
    }
    setExporting(true);
    let canvasStream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    let animationFrame = 0;
    let isExportPlaybackActive = false;
    let audioDestination: MediaStreamAudioDestinationNode | null = null;
    try {
      const portrait = aspectRatio === '9:16';
      const width = exportQuality === '1080p' ? (portrait ? 1080 : 1920) : (portrait ? 720 : 1280);
      const height = exportQuality === '1080p' ? (portrait ? 1920 : 1080) : (portrait ? 1280 : 720);
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('canvas_unavailable');
      canvasStream = canvas.captureStream(30);
      // A media element can be wrapped by createMediaElementSource only once.
      // Reuse the node/context across exports instead of throwing on the second export.
      const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      const audioContext = audioContextRef.current ?? (AudioContextClass ? new AudioContextClass() : null);
      if (audioContext && !audioContextRef.current) audioContextRef.current = audioContext;
      if (audioContext) {
        const source = audioSourceRef.current ?? audioContext.createMediaElementSource(video);
        if (!audioSourceRef.current) {
          audioSourceRef.current = source;
          source.connect(audioContext.destination);
        }
        audioDestination = audioContext.createMediaStreamDestination();
        source.connect(audioDestination);
        await audioContext.resume();
        audioDestination.stream.getAudioTracks().forEach(track => canvasStream?.addTrack(track));
      }
      recorder = new MediaRecorder(canvasStream, { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus' : 'video/webm' });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      const stopped = new Promise<void>(resolve => { recorder!.onstop = () => resolve(); });
      let exportClipIndex = 0;
      const draw = () => {
        // Do not record the previous clip's last frame while the next source loads.
        if (shouldDrawExportFrame(isExportPlaybackActive, video.readyState)) {
          context.filter = filterCss;
          context.drawImage(video, 0, 0, width, height);
          context.filter = 'none';
          const exportClip = clips[exportClipIndex];
          const caption = exportClip?.caption ?? '';
          const captionIsActive = Boolean(exportClip && video.currentTime >= exportClip.captionStartSeconds && video.currentTime <= exportClip.captionEndSeconds);
          if (caption && captionIsActive) {
            const fontSize = Math.round(width * .045);
            context.font = (captionStyle === 'bold' ? '800 ' : '600 ') + fontSize + 'px Arial';
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            const words = caption.split(/\s+/);
            const lines: string[] = [];
            let line = '';
            for (const word of words) {
              const next = line ? line + ' ' + word : word;
              if (context.measureText(next).width > width * .82 && line) { lines.push(line); line = word; } else line = next;
            }
            if (line) lines.push(line);
            const lineHeight = fontSize * 1.25;
            const y = height * .78;
            if (captionStyle === 'boxed') {
              context.fillStyle = 'rgba(0,0,0,.62)';
              context.fillRect(width * .07, y - (lines.length * lineHeight) / 2 - fontSize * .35, width * .86, lines.length * lineHeight + fontSize * .7);
            }
            context.fillStyle = '#fff';
            context.shadowColor = captionStyle === 'clean' ? 'rgba(0,0,0,.9)' : 'transparent';
            context.shadowBlur = captionStyle === 'clean' ? fontSize * .35 : 0;
            lines.forEach((text, index) => context.fillText(text, width / 2, y + (index - (lines.length - 1) / 2) * lineHeight, width * .82));
            context.shadowBlur = 0;
          }
        } else {
          clearExportFrameIfUnavailable(context, isExportPlaybackActive, video.readyState, width, height);
        }
      };
      const drawLoop = () => { draw(); animationFrame = requestAnimationFrame(drawLoop); };
      recorder.start(250);
      drawLoop();
      for (let index = 0; index < clips.length; index += 1) {
        isExportPlaybackActive = false;
        exportClipIndex = index;
        // Register media listeners before load()/play() so cached clips cannot
        // dispatch metadata or ended events before the exporter is listening.
        const metadataReady = new Promise<void>((resolve, reject) => {
          const cleanup = () => {
            video.removeEventListener('loadedmetadata', onLoaded);
            video.removeEventListener('error', onError);
          };
          const onLoaded = () => { cleanup(); resolve(); };
          const onError = () => { cleanup(); reject(new Error('clip_load_failed')); };
          video.addEventListener('loadedmetadata', onLoaded, { once: true });
          video.addEventListener('error', onError, { once: true });
        });
        video.src = clips[index].url;
        video.load();
        await metadataReady;
        let cleanupPlaybackListeners = () => {};
        const playbackEnded = new Promise<void>((resolve, reject) => {
          const cleanup = () => {
            video.removeEventListener('ended', onEnded);
            video.removeEventListener('error', onError);
            cleanupPlaybackListeners = () => {};
          };
          const onEnded = () => { cleanup(); resolve(); };
          const onError = () => { cleanup(); reject(new Error('clip_playback_failed')); };
          cleanupPlaybackListeners = cleanup;
          video.addEventListener('ended', onEnded, { once: true });
          video.addEventListener('error', onError, { once: true });
        });
        try {
          await video.play();
          isExportPlaybackActive = true;
        } catch (error) {
          cleanupPlaybackListeners();
          throw error;
        }
        await playbackEnded;
        isExportPlaybackActive = false;
      }
      cancelAnimationFrame(animationFrame);
      recorder.stop();
      await stopped;
      const blob = new Blob(chunks, { type: recorder.mimeType || 'video/webm' });
      if (!blob.size) throw new Error('empty_export');
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'promora-edited-video.webm';
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Edited video exported as WebM with source audio when available. MP4 export still requires a server-side muxing pipeline.');
    } catch (error) {
      toast(error instanceof Error ? 'Export failed: ' + error.message : 'Video export failed.', 'err');
    } finally {
      isExportPlaybackActive = false;
      cancelAnimationFrame(animationFrame);
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      canvasStream?.getTracks().forEach(track => track.stop());
      if (audioDestination && audioSourceRef.current) audioSourceRef.current.disconnect(audioDestination);
      // Export temporarily drives the preview element through every clip.
      // Restore the clip selected in the editor so the preview matches the timeline again.
      const selectedPreviewUrl = clips[active]?.url;
      if (selectedPreviewUrl && video.src !== selectedPreviewUrl) {
        video.src = selectedPreviewUrl;
        video.load();
      }
      setExporting(false);
    }
  };

  const exportSubtitles = () => {
    const formatSrtTime = (seconds: number) => {
      const milliseconds = Math.max(0, Math.round(seconds * 1000));
      const hours = Math.floor(milliseconds / 3_600_000);
      const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
      const wholeSeconds = Math.floor((milliseconds % 60_000) / 1000);
      const remainder = milliseconds % 1000;
      return [hours, minutes, wholeSeconds].map(value => String(value).padStart(2, '0')).join(':') + ',' + String(remainder).padStart(3, '0');
    };
    const cues = buildSubtitleCues(clips);
    if (!cues.length) { toast('Add at least one caption before exporting subtitles.', 'err'); return; }
    const srt = cues.map((cue, index) => (index + 1) + '\r\n' + formatSrtTime(cue.start) + ' --> ' + formatSrtTime(cue.end) + '\r\n' + cue.text.replace(/\r?\n/g, ' ') + '\r\n').join('\r\n');
    const url = URL.createObjectURL(new Blob([srt], { type: 'text/plain;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'promora-subtitles.srt';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(cues.length + ' subtitle cues exported as SRT.');
  };
  const progress = useMemo(() => Math.min(100, Math.round(clips.length / clipCount * 100)), [clips.length, clipCount]);

  return (
    <div>
      <PageHead eyebrow="Long Video & Editor" title="Build a 60–90 second story." sub="Generate connected 15-second clips in portrait or landscape, edit on-screen captions and apply visual filters before exporting a browser-rendered WebM." />
      <div className="mb-5"><Link to="/app/video" className="btn-ghost inline-flex items-center gap-2 px-4 py-2 text-sm"><ArrowLeft size={15} /> Back to Video Studio</Link></div>
      <div className="grid xl:grid-cols-[.9fr_1.1fr] gap-5 items-start">
        <section className="panel-gold p-6 space-y-4">
          <h2 className="font-display text-2xl font-bold flex items-center gap-2"><Film size={20} className="text-gold" /> Long-video builder</h2>
          <Field label="Campaign brief"><textarea className="input min-h-[100px]" value={topic} onChange={event => setTopic(event.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Total duration"><select className="input" disabled={busy || clips.length > 0} value={totalSeconds} onChange={event => setTotalSeconds(Number(event.target.value) as 60 | 75 | 90)}><option value={60}>60 seconds · 4 clips</option><option value={75}>75 seconds · 5 clips</option><option value={90}>90 seconds · 6 clips</option></select></Field>
            <Field label="Clip quality"><select className="input" disabled={busy || clips.length > 0} value={resolution} onChange={event => setResolution(event.target.value as typeof resolution)}><option value="240p" disabled>240p · transcoding required</option><option value="480p" disabled>480p · transcoding required</option><option value="720p">720p</option><option value="1080p">1080p</option></select></Field>
            <Field label="Aspect ratio"><select className="input" value={aspectRatio} disabled={busy || clips.length > 0} onChange={event => setAspectRatio(event.target.value as typeof aspectRatio)}><option value="9:16">9:16 · Portrait / Shorts</option><option value="16:9">16:9 · Landscape</option></select></Field>
          </div>
          <div className="rounded-xl p-3 text-sm" style={{ background: 'var(--bg2)' }}>
            <p className="font-semibold">{clipCount} clips × 15 seconds = {totalSeconds} seconds</p>
            <p className="muted text-xs mt-1">240p and 480p are temporarily unavailable until server-side transcoding is added; the provider natively supports 720p and 1080p here.</p>
            <p className="muted text-xs mt-1">Each clip is generated and charged independently using the existing workspace credit rules. Failed clips do not erase completed clips.</p>
          </div>
          <button disabled={busy || clips.length >= clipCount} onClick={generateLongVideo} className="btn-gold w-full py-3.5 flex justify-center items-center gap-2 disabled:opacity-50">
            {busy ? <><Loader2 size={16} className="animate-spin" /> Generating clip {clips.length + 1} of {clipCount}…</> : <><Wand2 size={16} /> {clips.length ? 'Continue generation' : 'Generate long video'}</>}
          </button>
          <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--bg2)' }}><div className="h-full gold-grad" style={{ width: progress + '%' }} /></div>
          <p className="text-xs muted">{clips.length} / {clipCount} clips ready · {completedSeconds} / {totalSeconds} seconds</p>
        </section>

        <section className="panel p-6 space-y-4">
          <div className="flex items-center justify-between gap-3"><h2 className="font-display text-2xl font-bold">Clip timeline</h2><span className="text-xs muted">{clips.length} assets</span></div>
          {clips.length === 0 ? <p className="muted text-sm">Your generated clips will appear here in sequence.</p> : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {clips.map((clip, index) => <button key={clip.id} onClick={() => setActive(index)} className={'rounded-xl border p-3 text-left ' + (active === index ? 'border-gold bg-gold/10' : '')} style={{ borderColor: active === index ? 'var(--gold)' : 'var(--line2)' }}><span className="block text-xs text-gold font-bold">CLIP {clip.slot + 1}</span><span className="block text-xs muted mt-1">15 seconds · {clip.mediaId.slice(0, 8)}</span></button>)}
            </div>
          )}
          {selected && <div className="space-y-3">
            <video ref={previewRef} src={selected.url} controls playsInline crossOrigin="anonymous" className="w-full max-h-[420px] rounded-xl bg-black" style={{ filter: filterCss }} />
            <Field label="Caption overlay"><textarea className="input min-h-[80px]" value={selected.caption} onChange={event => updateSelected({ caption: event.target.value })} placeholder="Write or draft on-screen captions for this clip…" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Caption starts (seconds)"><input className="input" type="number" min="0" max="14.9" step="0.1" value={selected.captionStartSeconds} onChange={event => { const start = Math.max(0, Math.min(14.9, Number(event.target.value) || 0)); updateSelected({ captionStartSeconds: start, captionEndSeconds: Math.max(selected.captionEndSeconds, start + 0.1) }); }} /></Field>
              <Field label="Caption ends (seconds)"><input className="input" type="number" min="0.1" max="15" step="0.1" value={selected.captionEndSeconds} onChange={event => updateSelected({ captionEndSeconds: Math.max(selected.captionStartSeconds + 0.1, Math.min(15, Number(event.target.value) || 15)) })} /></Field>
            </div>
            <p className="muted text-xs">Caption is rendered only during this time window of the selected 15-second clip. AI drafts still need manual timing.</p>
            <div className="flex flex-wrap gap-2"><button className="btn-ghost px-3 py-2 text-xs" disabled={busy || exporting || active === 0} onClick={() => moveSelectedClip(-1)}>Move earlier</button><button className="btn-ghost px-3 py-2 text-xs" disabled={busy || exporting || active >= clips.length - 1} onClick={() => moveSelectedClip(1)}>Move later</button><button className="btn-ghost px-3 py-2 text-xs" disabled={busy || exporting} onClick={removeSelectedClip}>Remove clip</button><button className="btn-ghost px-3 py-2 text-xs" onClick={draftCaptions}><Wand2 size={13} className="inline mr-1" /> Draft caption with AI</button><button className="btn-ghost px-3 py-2 text-xs" onClick={() => updateSelected({ caption: '' })}><Trash2 size={13} className="inline mr-1" /> Clear caption</button></div>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Visual filter"><select className="input" value={filter} onChange={event => setFilter(event.target.value as FilterName)}><option value="none">Original</option><option value="warm">Warm</option><option value="mono">Black & white</option><option value="vivid">Vivid</option><option value="soft">Soft light</option></select></Field>
              <Field label="Caption style"><select className="input" value={captionStyle} onChange={event => setCaptionStyle(event.target.value as typeof captionStyle)}><option value="boxed">Boxed</option><option value="bold">Bold</option><option value="clean">Clean shadow</option></select></Field>
            </div>
            <div className="grid sm:grid-cols-2 gap-3"><Field label="Export resolution"><select className="input" value={exportQuality} onChange={event => setExportQuality(event.target.value as typeof exportQuality)}><option value="720p">720p</option><option value="1080p">1080p</option></select></Field><button disabled={exporting || clips.length !== clipCount} className="btn-gold self-end py-3 flex justify-center items-center gap-2 disabled:opacity-50" onClick={exportEditedVideo}>{exporting ? 'Rendering…' : <><Download size={15} /> Export edited video</>}</button></div>
            <button disabled={!clips.some(clip => clip.caption.trim())} className="btn-ghost w-full py-3 flex justify-center items-center gap-2 disabled:opacity-50" onClick={exportSubtitles}><Download size={15} /> Export subtitles (.srt)</button>
          </div>}
          <canvas ref={canvasRef} className="hidden" />
          <p className="text-xs muted">Export requires all clips. Browser export includes source audio when the browser can decode it, plus caption overlays and filters. MP4 muxing and speech-to-text caption timing remain separate follow-up work.</p>
        </section>
      </div>
    </div>
  );
}
