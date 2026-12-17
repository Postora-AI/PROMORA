import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Captions, ChevronLeft, ChevronRight, Download, FileText, Film, Mic, Music,
  Check, Pause, Play, Plus, RefreshCw, Save, Scissors, Server, Sparkles, Trash2, Upload, Video, Volume2, VolumeX, Wand2, X,
} from 'lucide-react';
import { DemoBadge, Field, Modal, PageHead, StatusBadge } from '../components/ui';
import { useStore, uid, addDays, generateCaption, hashtagsFor } from '../lib/store';
import { useAuth } from '../lib/auth';
import { useWorkspace } from '../lib/WorkspaceProvider';
import { supabase, config } from '../lib/supabase';
import { getWorkspaceStorageKey, getWorkspaceStoreMountKey, resolveWorkspaceStorageNamespace } from '../lib/workspaceStorage';
import { createWorkspaceContent } from '../lib/workspaceData';
import { canUseVideoStudio } from '../lib/workspaceDataPolicy';
import { signedWorkspaceMediaUrl } from '../lib/aiImageMedia';
import type { WorkspaceRole } from '../lib/workspaceContext';
import {
  ASPECT_RATIOS, CAPTION_FONTS, FILTER_PRESETS, OVERLAY_POSITIONS, PROJECT_DURATIONS, TRANSITIONS,
  addClip, captionAtTime, clampTrim, createProject, deleteClip, effectiveClipDuration, idempotencyKey, plannedDuration, shiftCuesAfterDelete, shiftCuesForTrim,
  reorderClips, runSequentialGeneration, validateMediaFile, captionsToSRT, captionsToVTT,
  buildFilter, type CaptionCue, type EditorSettings, type VideoClip, type VideoProject,
} from '../lib/media';
import {
  serverMediaReady, renderExportServer,
  createBrowserTranscriber, generateClipRemote, mp4RecordingSupported, probeAudio, probeImage, probeVideo,
  recordMediaAsset, renderExport, signedMediaUrl, speechRecognitionSupported,
  transcribeWithServer, uploadMediaObject, type ExportResult,
} from '../lib/mediaEngine';


function fmt(t: number): string {
  const s = Math.max(0, Math.floor(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function loadInitialProject(storageKey: string | null): VideoProject {
  try {
    const raw = storageKey ? localStorage.getItem(storageKey) : null;
    if (raw) {
      const p = JSON.parse(raw) as VideoProject;
      if (p && Array.isArray(p.clips) && p.clips.length) {
        // Blob URLs never survive a reload — flag those clips honestly.
        p.clips = p.clips.map(c => (c.srcUrl?.startsWith('blob:') && !c.storageKey)
          ? { ...c, srcUrl: undefined, status: 'pending' as const, error: 'Local file was not restored after reload (browser security) — re-upload this clip.' }
          : c);
        return p;
      }
    }
  } catch { /* fall through to a fresh project */ }
  return createProject('My long video', 60, '9:16');
}

interface Scene { time: string; visual: string; vo: string; subtitle: string }

// Fail closed: no provider has been verified as genuinely quota-free and unlimited for launch.
const QUOTA_FREE_VIDEO_PROVIDER_VERIFIED = false;
// Remote FFmpeg rendering is hidden until a genuinely no-cost server is verified.
const FREE_SERVER_RENDERER_VERIFIED = false;
const FREE_SERVER_STT_PROVIDER_VERIFIED = false;

export function VideoStudio() {
  const { user, configured, demoEnabled } = useAuth();
  const workspace = useWorkspace();
  const namespace = resolveWorkspaceStorageNamespace({
    configured, demoEnabled, status: workspace.status, userId: user?.id ?? null,
    workspaceId: workspace.activeWorkspaceId, role: workspace.workspaceRole,
  });
  const storageKey = getWorkspaceStorageKey('video-project:v1', namespace);
  const mountKey = getWorkspaceStoreMountKey(namespace, user?.id ?? null, workspace.status, workspace.activeWorkspaceId, workspace.workspaceRole);

  if (configured && workspace.workspaceRole && !canUseVideoStudio(workspace.workspaceRole)) {
    return <section className="panel p-8 max-w-2xl"><p className="eyebrow mb-2">Client access</p><h2 className="font-display text-2xl font-bold mb-3">Video Studio is not available in review-only mode</h2><p className="muted text-sm leading-relaxed">Video projects are currently saved in a private browser workspace, not as shared review records. To protect workspace data, Client members cannot open or edit this local project editor. Review assigned content in Content Studio instead.</p></section>;
  }

  return <VideoStudioEditor key={mountKey} storageKey={storageKey} workspaceId={workspace.activeWorkspaceId} workspaceRole={workspace.workspaceRole} configured={configured} />;
}

function VideoStudioEditor({ storageKey, workspaceId, workspaceRole, configured }: { storageKey: string | null; workspaceId: string | null; workspaceRole: WorkspaceRole | null; configured: boolean }) {
  const { brand, toast, log, setPosts } = useStore();
  const { demoEnabled } = useAuth();
  const [project, setProject] = useState<VideoProject>(() => loadInitialProject(storageKey));
  const [selectedId, setSelectedId] = useState<string>(() => project.clips[0]?.id ?? '');
  const [savedAt, setSavedAt] = useState<string>('');

  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const playheadRef = useRef(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const musicRef = useRef<HTMLAudioElement>(null);
  const [musicUrl, setMusicUrl] = useState<string | undefined>(undefined);
  const [musicName, setMusicName] = useState('');
  const [localRendererToken, setLocalRendererToken] = useState('');
  const [loopbackPermission, setLoopbackPermission] = useState<'checking' | 'granted' | 'prompt' | 'denied' | 'unsupported'>('checking');
  const [hyperframesBusy, setHyperframesBusy] = useState(false);
  const [hyperframesUrl, setHyperframesUrl] = useState('');

  const [generating, setGenerating] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [confirm, setConfirm] = useState<{ title: string; body: string; action: () => void } | null>(null);

  const [interim, setInterim] = useState('');
  const [liveCaptions, setLiveCaptions] = useState(false);
  const transcriberRef = useRef<{ start: () => void; stop: () => void } | null>(null);
  const [capturing, setCapturing] = useState(false);
  const captureRecRef = useRef<MediaRecorder | null>(null);

  const [exportFmt, setExportFmt] = useState<'webm' | 'mp4'>('webm');
  const [exportH, setExportH] = useState<720 | 1080>(720);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportLabel, setExportLabel] = useState('');
  const [exportError, setExportError] = useState('');
  const [exportResult, setExportResult] = useState<(ExportResult & { url: string; storageKey: string | null }) | null>(null);
  const exportCtrlRef = useRef<AbortController | null>(null);
  const [mp4Ok] = useState(() => mp4RecordingSupported());
  const [srOk] = useState(() => speechRecognitionSupported());

  // planner (preserved from the original storyboard studio)
  const [topic, setTopic] = useState('Inside our kitchen — from prep to plate');
  const [goal, setGoal] = useState('Bookings & visits');
  const [ideas, setIdeas] = useState<string[]>([]);
  const [scenes, setScenes] = useState<Scene[]>([]);

  const clips = project.clips;
  const totalPlanned = plannedDuration(clips);
  const readyCount = clips.filter(c => c.status === 'ready' && c.srcUrl).length;
  const offsets = useMemo(() => {
    const m: number[] = []; let a = 0;
    for (const c of clips) { m.push(a); a += effectiveClipDuration(c); }
    return m;
  }, [clips]);
  const totalRef = useRef(totalPlanned);
  totalRef.current = totalPlanned;

  const activeIdx = useMemo(() => {
    let idx = 0;
    clips.forEach((_, i) => { if (playhead >= offsets[i]) idx = i; });
    return idx;
  }, [playhead, offsets, clips]);
  const activeClip = clips[activeIdx] as VideoClip | undefined;
  const selectedClip = clips.find(c => c.id === selectedId) || clips[0];
  const activeCaption = captionAtTime(project.captions, playhead);
  const settings = project.settings;

  // ---- restore storage-backed clips after reload ----
  useEffect(() => {
    if (!supabase || !workspaceId) return;
    let live = true;
    (async () => {
      const needs = project.clips.filter(c => c.storageKey && (!c.srcUrl || c.srcUrl.startsWith('blob:')));
      if (!needs.length) return;
      const updates = new Map<string, string>();
      for (const c of needs) {
        const storageKey = c.storageKey as string;
        const mediaId = storageKey.split('/')[1];
        const isWorkspaceMedia = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(mediaId || '');
        const url = isWorkspaceMedia
          ? await signedWorkspaceMediaUrl(mediaId ?? '', workspaceId)
          : await signedMediaUrl(storageKey);
        if (url) updates.set(c.id, url);
      }
      if (live && updates.size) {
        setProject(p => ({ ...p, clips: p.clips.map(c => updates.has(c.id) ? { ...c, srcUrl: updates.get(c.id) } : c) }));
      }
    })();
    return () => { live = false; };
    // run once on mount
  }, [workspaceId]);

  // ---- autosave (local draft; blob media flagged on next load) ----
  useEffect(() => {
    const t = setTimeout(() => {
      if (!storageKey) return;
      try {
        localStorage.setItem(storageKey, JSON.stringify({ ...project, updatedAt: new Date().toISOString() }));
        setSavedAt(new Date().toLocaleTimeString());
      } catch { /* storage full/unavailable — non-fatal */ }
    }, 600);
    return () => clearTimeout(t);
  }, [project, storageKey]);

  const updSettings = (patch: Partial<EditorSettings>) =>
    setProject(p => ({ ...p, settings: { ...p.settings, ...patch } }));
  const updClip = (id: string, patch: Partial<VideoClip>) =>
    setProject(p => ({ ...p, clips: p.clips.map(c => (c.id === id ? { ...c, ...patch } : c)) }));

  // ---- playback clock ----
  useEffect(() => { playheadRef.current = playhead; }, [playhead]);
  useEffect(() => {
    if (!playing) return;
    let raf = 0; let last = performance.now();
    const tick = (ts: number) => {
      const dt = (ts - last) / 1000; last = ts;
      const next = playheadRef.current + dt;
      if (next >= totalRef.current) { playheadRef.current = totalRef.current; setPlayhead(totalRef.current); setPlaying(false); return; }
      playheadRef.current = next; setPlayhead(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // ---- keep the active video or still image synced to the preview ----
  useEffect(() => {
    const v = videoRef.current;
    const img = imageRef.current;
    if (activeClip?.status === 'ready' && activeClip.srcUrl && activeClip.mediaType === 'image') {
      if (v) v.pause();
      if (img && (img.dataset.clipId !== activeClip.id || img.dataset.srcUrl !== activeClip.srcUrl)) {
        img.dataset.clipId = activeClip.id;
        img.dataset.srcUrl = activeClip.srcUrl;
        img.src = activeClip.srcUrl;
      }
      return;
    }
    if (img) { img.removeAttribute('src'); img.dataset.clipId = ''; img.dataset.srcUrl = ''; }
    if (!v || !activeClip) return;
    if (activeClip.status === 'ready' && activeClip.srcUrl) {
      if (v.dataset.clipId !== activeClip.id) { v.dataset.clipId = activeClip.id; v.src = activeClip.srcUrl; v.load(); }
      const target = activeClip.trimStart + Math.max(0, playhead - (offsets[activeIdx] ?? 0));
      if (Math.abs(v.currentTime - target) > 0.4) { try { v.currentTime = target; } catch { /* not ready yet */ } }
      if (playing) v.play().catch(() => undefined); else v.pause();
    } else v.pause();
  }, [activeIdx, activeClip, offsets, playhead, playing]);

  useEffect(() => {
    const v = videoRef.current; if (!v) return;
    v.muted = settings.originalMuted || !settings.preserveOriginalAudio;
    v.volume = Math.max(0, Math.min(1, settings.originalVolume));
  }, [settings.originalMuted, settings.originalVolume, settings.preserveOriginalAudio]);

  useEffect(() => {
    const a = musicRef.current; if (!a) return;
    a.volume = settings.musicMuted ? 0 : Math.max(0, Math.min(1, settings.musicVolume));
    if (playing && musicUrl) a.play().catch(() => undefined); else a.pause();
  }, [playing, musicUrl, settings.musicVolume, settings.musicMuted]);

  useEffect(() => () => { transcriberRef.current?.stop(); exportCtrlRef.current?.abort(); }, []);

  const togglePlay = () => {
    if (playheadRef.current >= totalRef.current - 0.05) { playheadRef.current = 0; setPlayhead(0); }
    setPlaying(p => !p);
  };
  const seek = (t: number) => { playheadRef.current = t; setPlayhead(t); };

  // ---- video and still-image clip upload ----
  const onClipFile = async (clipId: string, file: File) => {
    const mediaType = file.type.startsWith('image/') ? 'image' : 'video';
    const validation = validateMediaFile(file, mediaType);
    if (!validation.ok) { toast(validation.error as string, 'err'); return; }
    const url = URL.createObjectURL(file);
    try {
      const duration = mediaType === 'image' ? 5 : (await probeVideo(url)).duration;
      if (!duration || duration < 0.2) throw new Error('This video has no readable duration or uses an unsupported codec.');
      if (mediaType === 'image') await probeImage(url);
      updClip(clipId, { srcUrl: url, mediaType, sourceDuration: Math.round(duration * 100) / 100, trimStart: 0, trimEnd: Math.round(duration * 100) / 100, status: 'ready', error: undefined });
      log(`${mediaType === 'image' ? 'Image' : 'Video'} clip attached locally: ${file.name}`);
      if (supabase && workspaceId) {
        try {
          const storageKey = (await uploadMediaObject(file, workspaceId, 'clips', file.name, file.type)) ?? undefined;
          if (storageKey) {
            await recordMediaAsset(workspaceId, mediaType, storageKey, `Uploaded ${mediaType} clip: ${file.name}`);
            updClip(clipId, { storageKey });
            toast(`“${file.name}” is ready and backed up to your workspace.`);
          } else {
            toast(`“${file.name}” is ready on this device. Workspace backup is not configured.`, 'info');
          }
        } catch (backupError) {
          toast(`“${file.name}” is ready for editing on this device, but workspace backup failed: ${backupError instanceof Error ? backupError.message : 'storage unavailable'}. Export before closing this tab.`, 'err');
        }
      } else {
        toast(`“${file.name}” attached and ready (${duration.toFixed(1)}s). It stays on this device until export.`, 'ok');
      }
    } catch (e) {
      URL.revokeObjectURL(url);
      toast(e instanceof Error ? e.message : 'Could not load this video file.', 'err');
    }
  };

  // ---- sequential generation ----
  const generateAll = async () => {
    if (!workspaceId) { setShowSetup(true); return; }
    if (!config.aiVideoGenerationEnabled || !QUOTA_FREE_VIDEO_PROVIDER_VERIFIED) { toast('AI video generation is disabled in free-only mode. Upload your own clips or use the local storyboard renderer.'); return; }
    setGenerating(true);
    const res = await runSequentialGeneration(clips, async (clip) => {
      const r = await generateClipRemote(clip, workspaceId, { aspectRatio: project.aspectRatio });
      return { ...clip, srcUrl: r.url, storageKey: r.storageKey ?? clip.storageKey };
    }, (next) => setProject(p => ({ ...p, clips: next })));
    setGenerating(false);
    if (res.failedId) {
      const failed = res.clips.find(c => c.id === res.failedId);
      toast(`Generation stopped at ${failed?.label ?? 'a clip'}: ${failed?.error ?? 'unknown error'} Completed clips are preserved — fix the issue and press Resume.`, 'err');
    } else {
      toast(res.completed ? `Generated ${res.completed} clip(s) sequentially — all ready.` : 'All clips were already ready.');
      log('Long video clips generated');
    }
  };

  const regenClip = async (clip: VideoClip) => {
    if (!workspaceId) { setShowSetup(true); return; }
    if (!config.aiVideoGenerationEnabled) { setShowSetup(true); return; }
    setGenerating(true);
    // Fresh idempotency key: regeneration must never resolve to the cached
    // previous generation (e.g. after the prompt was edited).
    const target: VideoClip = { ...clip, status: 'pending', srcUrl: undefined, storageKey: undefined, error: undefined, idempotencyKey: idempotencyKey('clip') };
    const res = await runSequentialGeneration([target], async (c) => {
      const r = await generateClipRemote(c, workspaceId, { aspectRatio: project.aspectRatio });
      return { ...c, srcUrl: r.url, storageKey: r.storageKey ?? c.storageKey };
    });
    setProject(p => ({ ...p, clips: p.clips.map(x => (x.id === clip.id ? (res.clips[0] as VideoClip) : x)) }));
    setGenerating(false);
    if (res.failedId) toast(`Regeneration failed: ${res.clips[0]?.error ?? 'unknown error'}`, 'err');
    else toast(`${clip.label} regenerated.`);
  };

  // ---- planner ----
  const makeIdeas = () => {
    if (topic.trim().length < 5) { toast('Add a topic for your video first.', 'err'); return; }
    setIdeas([
      `Hook-first tour: “${topic}” in 15 seconds, trending audio, on-screen captions.`,
      `Behind-the-scenes story: meet the maker, show one craft detail, end with a call to visit.`,
      `Offer spotlight: ${goal.toLowerCase()} angle — problem, product moment, clear next step.`,
      `Customer POV: first-person walkthrough with ambient sound and a closing brand frame.`,
    ]);
    toast('Four short-form ideas generated (local preview). Pick one to script it.', 'info');
  };
  const script = (idea: string) => {
    setScenes([
      { time: '0:00–0:03', visual: `Opening shot based on this brief: ${topic}`, vo: `Discover ${brand.name}.`, subtitle: brand.name.toUpperCase() },
      { time: '0:03–0:08', visual: `Show an authentic detail that supports: ${topic}`, vo: 'Take a closer look at the details.', subtitle: 'A CLOSER LOOK' },
      { time: '0:08–0:13', visual: `Show the real product, service or experience described by: ${idea.split(':')[0]}`, vo: 'See what makes this worth exploring.', subtitle: 'EXPLORE THE DETAILS' },
      { time: '0:13–0:15', visual: `Brand end-card for ${brand.name}`, vo: `Learn more about ${brand.name}.`, subtitle: 'LEARN MORE' },
    ]);
    toast('Storyboard template created locally. Review every scene and replace placeholders with verified brand details.');
  };
  const applyScenesToPrompts = () => {
    if (!scenes.length) return;
    setProject(p => ({
      ...p,
      clips: p.clips.map((c, i) => {
        const s = scenes[i % scenes.length];
        return { ...c, prompt: c.prompt.trim() ? c.prompt : `${s.visual}. Voiceover: “${s.vo}” On-screen text: ${s.subtitle}` };
      }),
    }));
    toast('Scenes written into clip prompts (existing prompts kept).');
  };

  // ---- captions: live browser STT ----
  const toggleLiveCaptions = () => {
    if (liveCaptions) {
      transcriberRef.current?.stop(); transcriberRef.current = null;
      setLiveCaptions(false); setInterim('');
      toast('Live captioning stopped — captured cues were kept. Review timings below.');
      return;
    }
    if (!srOk) { toast('Browser speech recognition is not available in this browser. Use Chrome/Edge, configure the server STT endpoint, or edit captions manually.', 'err'); return; }
    try {
      const t = createBrowserTranscriber(
        () => playheadRef.current,
        (cue) => setProject(p => ({ ...p, captions: [...p.captions, cue].sort((a, b) => a.start - b.start) })),
        (text) => setInterim(text),
        (msg) => { toast(msg, 'err'); setLiveCaptions(false); },
      );
      transcriberRef.current = t;
      t.start();
      setLiveCaptions(true);
      if (playheadRef.current >= totalRef.current - 0.05) seek(0);
      setPlaying(true);
      toast('Live captioning on — your microphone hears the playing preview. Play the video and speak/let it play clearly.', 'info');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Speech recognition could not start.', 'err');
    }
  };

  // ---- captions: server STT via tab-audio capture ----
  const startCapture = async () => {
    if (!workspaceId) { toast('Server speech-to-text needs a verified workspace. Use live browser captions or manual captions in local mode.', 'info'); return; }
    if (!serverMediaReady || !FREE_SERVER_STT_PROVIDER_VERIFIED) { toast('Server speech-to-text is disabled in free-only mode. Use live browser captioning or manual captions.', 'info'); return; }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: false });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach(tr => tr.stop());
        setCapturing(false);
        try {
          const cues = await transcribeWithServer(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }), workspaceId);
          setProject(p => ({ ...p, captions: [...p.captions, ...cues].sort((a, b) => a.start - b.start) }));
          toast(`Server transcription complete — ${cues.length} real caption cue(s) added. Review and correct them below.`);
          log('Auto captions created via server STT');
        } catch (e) { toast(e instanceof Error ? e.message : 'Transcription failed.', 'err'); }
      };
      captureRecRef.current = rec;
      rec.start(500);
      setCapturing(true);
      seek(0); setPlaying(true);
      toast('Capturing this tab’s audio — choose the tab playing the preview, then press Stop capture when it ends.', 'info');
    } catch {
      toast('Audio capture was cancelled or is unavailable in this browser.', 'err');
    }
  };
  const stopCapture = () => { try { captureRecRef.current?.stop(); } catch { /* noop */ } setPlaying(false); };

  const addCueAtPlayhead = () => {
    const cue: CaptionCue = { id: uid(), start: Math.round(playhead * 10) / 10, end: Math.round((playhead + 2) * 10) / 10, text: 'New caption — edit me' };
    setProject(p => ({ ...p, captions: [...p.captions, cue].sort((a, b) => a.start - b.start) }));
  };
  const updCue = (id: string, patch: Partial<CaptionCue>) =>
    setProject(p => ({ ...p, captions: p.captions.map(c => (c.id === id ? { ...c, ...patch } : c)).sort((a, b) => a.start - b.start) }));

  const downloadText = (content: string, name: string) => {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  // Read the browser's Loopback Network Access permission without prompting.
  // The actual connection remains behind the explicit Render button user gesture.
  useEffect(() => {
    let active = true;
    let permissionStatus: PermissionStatus | undefined;
    const syncPermission = () => {
      if (active && permissionStatus) setLoopbackPermission(permissionStatus.state);
    };
    const checkPermission = async () => {
      if (!navigator.permissions?.query) {
        setLoopbackPermission('unsupported');
        return;
      }
      try {
        permissionStatus = await navigator.permissions.query({ name: 'loopback-network' } as unknown as PermissionDescriptor);
        if (!active) return;
        setLoopbackPermission(permissionStatus.state);
        permissionStatus.addEventListener('change', syncPermission);
      } catch {
        if (active) setLoopbackPermission('prompt');
      }
    };
    void checkPermission();
    return () => {
      active = false;
      permissionStatus?.removeEventListener('change', syncPermission);
    };
  }, []);

  // Optional local storyboard renderer. It creates prompt/title cards only;
  // uploaded footage and music continue through the browser export pipeline.
  const renderWithHyperFrames = async () => {
    if (localRendererToken.trim().length < 32) {
      toast('Enter the local renderer token from the HyperFrames setup guide (32+ characters).', 'err');
      return;
    }
    const totalSeconds = Math.min(90, project.totalDuration);
    const sceneCount = Math.ceil(totalSeconds / 12);
    const scenes = Array.from({ length: sceneCount }, (_, index) => {
      const source = clips[Math.min(Math.max(0, clips.length - 1), Math.floor(index * Math.max(1, clips.length) / sceneCount))];
      const durationSeconds = Math.min(12, totalSeconds - index * 12);
      const visual = (source?.prompt?.trim() || source?.label || project.title || 'PROMORA campaign scene').slice(0, 280);
      const subtitle = (source?.label || `Scene ${index + 1}`).slice(0, 280);
      return { visual, subtitle, voiceover: '', durationSeconds };
    });
    setHyperframesBusy(true);
    try {
      const options: RequestInit & { targetAddressSpace: 'loopback' } = {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + localRendererToken.trim(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: project.title.slice(0, 100) || 'PROMORA storyboard', aspectRatio: project.aspectRatio === '16:9' || project.aspectRatio === '1:1' ? project.aspectRatio : '9:16', scenes }),
        targetAddressSpace: 'loopback',
      };
      const response = await fetch('http://127.0.0.1:4318/v1/render', options);
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error || 'local_render_failed');
      }
      const blob = await response.blob();
      if (blob.type !== 'video/mp4' || blob.size < 1024) throw new Error('Renderer returned an invalid MP4.');
      if (hyperframesUrl.startsWith('blob:')) URL.revokeObjectURL(hyperframesUrl);
      setHyperframesUrl(URL.createObjectURL(blob));
      toast('HyperFrames storyboard MP4 rendered locally. Uploaded footage/music are not included in this storyboard export.');
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'local_render_failed';
      toast(reason === 'Failed to fetch'
        ? 'Local renderer is not running or browser loopback permission was blocked. Follow the setup guide, then try again.'
        : 'HyperFrames render failed: ' + reason, 'err');
    } finally {
      setHyperframesBusy(false);
    }
  };

  useEffect(() => () => {
    if (hyperframesUrl.startsWith('blob:')) URL.revokeObjectURL(hyperframesUrl);
  }, [hyperframesUrl]);

  // ---- export ----
  const doExport = async () => {
    setExportBusy(true); setExportError(''); setExportResult(null);
    setExportProgress(0); setExportLabel('Starting render…');
    const ctrl = new AbortController();
    exportCtrlRef.current = ctrl;
    try {
      const res = await renderExport({
        project, format: exportFmt, heightPx: exportH, musicUrl, signal: ctrl.signal,
        onProgress: (f, l) => { setExportProgress(f); setExportLabel(l); },
      });
      let storageKey: string | null = null;
      if (supabase && workspaceId) {
        try {
          storageKey = await uploadMediaObject(res.blob, workspaceId, 'exports', `${project.title.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 40) || 'export'}-${Date.now()}.${exportFmt}`, res.mimeType);
          await recordMediaAsset(workspaceId, 'video', storageKey, `Export: ${project.title}`);
        } catch (e) {
          toast(`Export rendered, but private storage upload failed: ${e instanceof Error ? e.message : 'unknown error'} Download still works below.`, 'err');
        }
      }
      setExportResult({ ...res, url: URL.createObjectURL(res.blob), storageKey });
      toast('Export complete and validated — download below.');
      log(`Video exported (${exportFmt} ${exportH}p)`);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setExportBusy(false);
    }
  };

  // ---- server-side FFmpeg export (MP4/WebM, probe-validated) ----
  const [serverExportBusy, setServerExportBusy] = useState(false);
  const [serverResult, setServerResult] = useState<{ url: string; storageKey: string; probe: Record<string, unknown> | null } | null>(null);
  const doServerExport = async () => {
    setExportError('');
    if (!FREE_SERVER_RENDERER_VERIFIED) {
      setExportError('Server rendering is disabled in free-only mode until a no-cost renderer is verified. Use Browser Export.');
      return;
    }
    if (!supabase || !workspaceId) {
      setExportError('Server rendering is disabled in free-only mode until a no-cost renderer is verified. Use Browser Export to render on this computer.');
      return;
    }
    const clips = project.clips
      .filter(c => c.storageKey)
      .map(c => ({ storageKey: c.storageKey as string, trimStart: c.trimStart, trimEnd: c.trimEnd }));
    if (!clips.length) {
      setExportError('Server render needs clips saved in private workspace storage first — upload clips or generate them so they have storage keys.');
      return;
    }
    setServerExportBusy(true);
    setServerResult(null);
    try {
      let musicStorageKey: string | null = null;
      if (musicUrl) {
        try {
          const blob = await (await fetch(musicUrl)).blob();
          musicStorageKey = await uploadMediaObject(blob, workspaceId, 'music', 'background-music', blob.type);
          if (!musicStorageKey) throw new Error('Music could not be saved to workspace storage.');
        } catch (musicError) {
          throw new Error('Background music could not be prepared for server export: ' + (musicError instanceof Error ? musicError.message : 'storage unavailable') + '. Use Browser Export to include music from this device.');
        }
      }
      const ctrl = new AbortController();
      exportCtrlRef.current = ctrl;
      const res = await renderExportServer({
        workspaceId, format: exportFmt, resolution: `${exportH}p` as '720p' | '1080p',
        clips, settings: project.settings, captions: project.captions, musicStorageKey,
        onProgress: (f) => { setExportProgress(f); setExportLabel('Server rendering (FFmpeg)…'); },
      }, ctrl.signal);
      setServerResult(res);
      toast(`Server ${exportFmt.toUpperCase()} render complete and probe-validated.`);
      log(`Server-rendered export (${exportFmt} ${exportH}p)`);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : 'Server render failed.');
    } finally {
      setServerExportBusy(false);
    }
  };

  // ---- project ops ----
  const changeDuration = (d: number) => {
    if (d === project.totalDuration) return;
    const hasContent = clips.some(c => c.status === 'ready' || c.prompt.trim());
    const apply = () => {
      const fresh = createProject(project.title, d, project.aspectRatio);
      fresh.settings = project.settings; fresh.captions = project.captions;
      setProject(fresh); setSelectedId(fresh.clips[0]?.id ?? ''); seek(0); setPlaying(false);
      toast(`New ${d}s timeline created (${fresh.clips.length} × 15s clips). Captions and style were kept.`);
    };
    if (hasContent) {
      setConfirm({ title: 'Change project duration?', body: `This rebuilds the timeline as ${d} seconds (${d / 15} clips). Current clips and uploads will be discarded. Captions and editor style are kept.`, action: apply });
    } else apply();
  };

  const removeClip = (clip: VideoClip) => {
    if (clips.length <= 1) { toast('A project needs at least one clip.', 'err'); return; }
    setConfirm({
      title: `Delete ${clip.label}?`,
      body: 'This clip will be removed from the timeline. The source file in storage is not deleted.',
      action: () => {
        const idx = clips.findIndex(c => c.id === clip.id);
        const rStart = offsets[idx] ?? 0;
        const rEnd = rStart + effectiveClipDuration(clip);
        setProject(p => ({
          ...p,
          clips: deleteClip(p.clips, clip.id),
          captions: shiftCuesAfterDelete(p.captions, rStart, rEnd),
        }));
        if (selectedId === clip.id) setSelectedId(clips.find(c => c.id !== clip.id)?.id ?? '');
        toast(`${clip.label} deleted.`);
      },
    });
  };

  const exportScript = () => {
    const text = `${brand.name} — Video Script\nTopic: ${topic}\nGoal: ${goal}\nFormat: ${project.aspectRatio} · ${project.totalDuration}s · ${clips.length} clips\n\n` +
      clips.map((c, i) => `Clip ${i + 1} (${fmt(effectiveClipDuration(c))})\nPrompt: ${c.prompt || '(none)'}`).join('\n\n') +
      (scenes.length ? `\n\nStoryboard:\n` + scenes.map((s, i) => `Scene ${i + 1} (${s.time})\nVisual: ${s.visual}\nVoiceover: ${s.vo}\nSubtitle: ${s.subtitle}`).join('\n\n') : '');
    downloadText(text, 'promora-video-script.txt');
    toast('Script exported as a text file.');
  };

  const saveAsPost = async () => {
    const title = `Video — ${project.title.slice(0, 40)}`;
    const caption = generateCaption(project.title, brand, 'Both');
    const hashtags = hashtagsFor(project.title, brand);
    if (configured) {
      if (!workspaceId || !workspaceRole) { toast('A verified workspace is required to save this Reel draft.', 'err'); return; }
      try {
        await createWorkspaceContent(workspaceId, workspaceRole, {
          title, caption, hashtags, platform: 'Both', publishingMode: 'approval_required', contentType: 'reel',
        });
        toast('Reel draft saved to the selected workspace. Review it in Drafts or Content Studio.');
      } catch (cause) {
        toast(cause instanceof Error ? cause.message : 'Could not save the workspace Reel draft.', 'err');
        return;
      }
    } else {
      setPosts(prev => [{
        id: uid(), title, caption, hashtags,
        platform: 'Both', date: addDays(2), time: '19:15', status: 'draft', type: 'Reel', mode: 'Approval required', media: 'Long video project',
      }, ...prev]);
      toast('Reel draft saved in local demo mode.');
    }
    log('Video draft saved');
  };

  const overlayAlign = (pos: string): React.CSSProperties => {
    const base: React.CSSProperties = { position: 'absolute', inset: 0, display: 'flex', padding: '6%' };
    if (pos.startsWith('top')) base.alignItems = 'flex-start';
    else if (pos.startsWith('center')) base.alignItems = 'center';
    else base.alignItems = 'flex-end';
    if (pos.includes('left')) { base.justifyContent = 'flex-start'; base.textAlign = 'left'; }
    else if (pos.includes('right')) { base.justifyContent = 'flex-end'; base.textAlign = 'right'; }
    else base.justifyContent = 'center';
    return base;
  };

  const st = settings.captionStyle;
  const srAvailable = srOk;

  return (
    <div>
      <PageHead
        eyebrow="Long Video Editor"
        title="60–90 second videos, clip by clip."
        sub={`Build ${project.totalDuration}s films from sequential 15-second clips. Upload your own footage or generate with server-side AI when explicitly enabled, then trim, caption, score and export WebM/MP4.${configured ? ' Project settings are saved in this browser, isolated to your signed-in user and selected workspace; uploaded media can be stored privately.' : ' Running in local demo mode — projects save on this device.'}`}
      >{!configured && demoEnabled ? <DemoBadge /> : undefined}</PageHead>

      <div className="panel p-4 sm:p-5 mb-5 space-y-2">
        <h3 className="font-bold text-base">Quick start — make your first video</h3>
        <ol className="list-decimal pl-5 space-y-1.5 text-sm muted">
          <li>Choose 60, 75 or 90 seconds and your video size above.</li>
          <li>In each clip card, select <b>Upload footage</b> to add a video or still image. Images become five-second clips by default; adjust their duration with the trim controls.</li>
          <li>Scroll to <a href="#video-audio-track" className="underline text-brand">Audio</a> and choose <b>Add background music</b>. Use the audio player there to check it.</li>
          <li>Go to <a href="#video-export" className="underline text-brand">Export video</a>, choose WebM for the first test, then press Browser Export and download the result.</li>
        </ol>
        <p className="text-xs muted">Your uploaded footage and music are processed in this browser. If workspace backup fails, the clip can still be edited and exported before you close or reload this tab.</p>
      </div>
      {/* project bar */}
      <div className="panel-gold p-5 mb-5">
        <div className="grid md:grid-cols-[1.4fr_repeat(3,1fr)] gap-4">
          <Field label="Project title">
            <input className="input" value={project.title} onChange={e => setProject(p => ({ ...p, title: e.target.value }))} />
          </Field>
          <Field label="Total duration">
            <div className="flex gap-2 flex-wrap">
              {PROJECT_DURATIONS.map(d => (
                <button type="button" key={d} onClick={() => changeDuration(d)} className={`chip ${project.totalDuration === d ? 'active' : ''}`}>{d}s</button>
              ))}
            </div>
          </Field>
          <Field label="Aspect ratio">
            <select className="input" value={project.aspectRatio} onChange={e => setProject(p => ({ ...p, aspectRatio: e.target.value }))}>
              {ASPECT_RATIOS.map(r => <option key={r.label} value={r.label}>{r.label}</option>)}
            </select>
          </Field>
          <Field label="Transition between clips">
            <select className="input" value={settings.transition} onChange={e => updSettings({ transition: e.target.value as EditorSettings['transition'] })}>
              {TRANSITIONS.map(t => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}
            </select>
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-4">
          {config.aiVideoGenerationEnabled && QUOTA_FREE_VIDEO_PROVIDER_VERIFIED && (
            <button className="btn-gold px-4 py-2.5 text-sm inline-flex items-center gap-2" disabled={generating} onClick={generateAll}>
              <Sparkles size={15} /> {readyCount === clips.length ? 'Regenerate missing' : readyCount > 0 ? 'Resume generation' : 'Generate clips sequentially'}
            </button>
          )}
          <button className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2" onClick={exportScript}><FileText size={15} /> Export script</button>
          <button className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2" disabled={configured && (!workspaceId || !workspaceRole)} onClick={() => void saveAsPost()}><Save size={15} /> {configured ? 'Save workspace Reel draft' : 'Save as Reel draft'}</button>
          <span className="text-xs muted ml-auto">
            {readyCount}/{clips.length} clips ready · {fmt(totalPlanned)} planned{savedAt ? ` · saved locally ${savedAt}` : ''}
          </span>
        </div>
        {(!config.aiVideoGenerationEnabled || !QUOTA_FREE_VIDEO_PROVIDER_VERIFIED) && (
          <p className="text-xs muted mt-3 flex items-center gap-2">
            <AlertTriangle size={14} className="text-brand shrink-0" />
            AI clip generation is hidden in free-only mode because available providers are quota-limited or may incur costs. Upload your own clips or use the local storyboard renderer instead.
          </p>
        )}
      </div>

      <div className="grid xl:grid-cols-[1.15fr_1fr] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          {/* preview */}
          <div className="panel p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl font-bold">Preview</h3>
              <span className="text-xs muted">{project.aspectRatio} · {activeClip ? `${activeClip.label} · ${fmt(playhead)} / ${fmt(totalPlanned)}` : ''}</span>
            </div>
            <div className="mx-auto w-full max-w-[420px] rounded-2xl overflow-hidden border relative bg-black" style={{ borderColor: 'var(--line)', aspectRatio: project.aspectRatio.replace(':', '/') }}>
              {activeClip?.status === 'ready' && activeClip.srcUrl ? (
                activeClip.mediaType === 'image'
                  ? <img ref={imageRef} alt={`${activeClip.label} preview`} className="absolute inset-0 w-full h-full object-cover" style={{ filter: buildFilter(settings) || undefined }} />
                  : <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" playsInline style={{ filter: buildFilter(settings) || undefined }} />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center" style={{ background: 'linear-gradient(170deg,#521D2A,#141416 55%,#08090C)' }}>
                  <Film size={36} className="text-brand mb-3" />
                  <p className="text-white font-semibold text-sm">{activeClip ? `${activeClip.label} has no footage yet` : 'No clips yet'}</p>
                  <p className="text-white/60 text-xs mt-1.5 leading-relaxed">Upload a video to this clip or generate it, then press play. The timeline keeps moving so you can review timing and captions.</p>
                  <video ref={videoRef} className="hidden" playsInline />
                </div>
              )}
              {settings.overlay.text.trim() && (
                <div style={overlayAlign(settings.overlay.position)}>
                  <span style={{ color: settings.overlay.color, fontSize: Math.max(11, settings.overlay.fontSize * 0.55), fontWeight: 700, opacity: settings.overlay.opacity, textShadow: '0 2px 10px rgba(0,0,0,.7)' }}>{settings.overlay.text}</span>
                </div>
              )}
              {(activeCaption || interim) && (
                <div className="absolute inset-x-0 flex justify-center pointer-events-none" style={{
                  bottom: st.position === 'bottom' ? '7%' : undefined,
                  top: st.position === 'top' ? '7%' : undefined,
                  ...(st.position === 'center' ? { top: '50%', transform: 'translateY(-50%)' } : {}),
                }}>
                  <span style={{
                    fontFamily: `"${st.fontFamily}", Arial, sans-serif`, fontSize: Math.max(11, st.fontSize * 0.55), fontWeight: 700,
                    color: st.color, background: st.background ? st.backgroundColor : 'transparent',
                    padding: st.background ? '4px 10px' : undefined, borderRadius: 8, maxWidth: '88%', textAlign: 'center',
                  }}>{interim || activeCaption?.text}</span>
                </div>
              )}
              <audio ref={musicRef} loop src={musicUrl} className="hidden" />
            </div>
            <div className="flex items-center gap-3 mt-4">
              <button aria-label={playing ? 'Pause preview' : 'Play preview'} className="w-11 h-11 rounded-full gold-grad text-white flex items-center justify-center shrink-0" onClick={togglePlay}>
                {playing ? <Pause size={18} /> : <Play size={18} className="ml-0.5" />}
              </button>
              <input type="range" min={0} max={Math.max(0.1, totalPlanned)} step={0.1} value={playhead} onChange={e => seek(Number(e.target.value))} className="flex-1 accent-[#FF1738]" aria-label="Seek timeline" />
              <span className="text-xs muted font-bold shrink-0">{fmt(playhead)} / {fmt(totalPlanned)}</span>
            </div>
            <p className="text-xs muted mt-3 leading-relaxed">Preview plays clips in order with trims applied. Filters, overlay text and captions above are exactly what export renders.</p>
          </div>

          {/* timeline */}
          <div className="panel p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl font-bold flex items-center gap-2"><Scissors size={19} className="text-brand" /> Timeline</h3>
              <span className="text-xs muted">{clips.length} × 15s segments · {settings.transition} transitions</span>
              <button className="btn-ghost px-3 py-1.5 text-xs inline-flex items-center gap-1.5" onClick={() => {
                setProject(p => ({ ...p, clips: addClip(p.clips) }));
                toast('New 15-second segment added — generate it or upload footage.');
              }}><Plus size={14} /> Add 15s segment</button>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-2 max-w-full">
              {clips.map((c, i) => (
                <div key={c.id} onClick={() => { setSelectedId(c.id); seek(offsets[i] ?? 0); }}
                  className={`shrink-0 w-[168px] rounded-xl border p-3 cursor-pointer transition ${selectedClip?.id === c.id ? 'border-brand/60 bg-brand/10' : ''}`}
                  style={selectedClip?.id === c.id ? undefined : { background: 'var(--bg2)', borderColor: 'var(--line2)' }}>
                  <div className="rounded-lg overflow-hidden bg-black mb-2.5 flex items-center justify-center" style={{ aspectRatio: '16/9' }}>
                    {c.status === 'ready' && c.srcUrl
                      ? c.mediaType === 'image'
                        ? <img src={c.srcUrl} alt={`${c.label} thumbnail`} className="w-full h-full object-cover" />
                        : <video src={c.srcUrl} muted playsInline preload="metadata" className="w-full h-full object-cover" />
                      : <span className="text-xs muted font-bold">{c.status === 'generating' ? 'Generating…' : c.status === 'failed' ? 'Failed' : 'Empty'}</span>}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-sm">{c.label}</p>
                    <StatusBadge status={c.status === 'ready' ? 'ready' : c.status === 'failed' ? 'failed' : c.status === 'generating' ? 'running' : 'pending'} />
                  </div>
                  <p className="text-xs muted mt-1">{fmt(effectiveClipDuration(c))} · trim {c.trimStart.toFixed(1)}–{c.trimEnd.toFixed(1)}s</p>
                  {c.error && <p className="text-[.7rem] text-red-400 mt-1 line-clamp-2">{c.error}</p>}
                  <div className="flex items-center gap-1 mt-2.5" onClick={e => e.stopPropagation()}>
                    <button className="btn-ghost p-1.5" aria-label={`Move ${c.label} left`} disabled={i === 0} onClick={() => setProject(p => ({ ...p, clips: reorderClips(p.clips, i, i - 1) }))}><ChevronLeft size={15} /></button>
                    <button className="btn-ghost p-1.5" aria-label={`Move ${c.label} right`} disabled={i === clips.length - 1} onClick={() => setProject(p => ({ ...p, clips: reorderClips(p.clips, i, i + 1) }))}><ChevronRight size={15} /></button>
                    <label className="btn-ghost p-1.5 cursor-pointer" aria-label={`Upload video or image to ${c.label}`} title="Upload / replace footage">
                      <Upload size={15} />
                      <input type="file" accept="video/*,image/png,image/jpeg,image/webp" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void onClipFile(c.id, f); e.target.value = ''; }} />
                    </label>
                    <button className="btn-ghost p-1.5" aria-label={`Regenerate ${c.label}`} title="Regenerate this clip" onClick={() => void regenClip(c)}><RefreshCw size={15} /></button>
                    <button className="btn-ghost p-1.5 text-red-400" aria-label={`Delete ${c.label}`} title="Delete clip" onClick={() => removeClip(c)}><Trash2 size={15} /></button>
                  </div>
                </div>
              ))}
            </div>

            {selectedClip && (
              <div className="rounded-xl p-4 mt-4 space-y-3" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
                <div className="flex items-center justify-between">
                  <p className="font-bold text-sm">{selectedClip.label} — prompt & trim</p>
                  <span className="text-xs muted">{fmt(effectiveClipDuration(selectedClip))} of {fmt(selectedClip.sourceDuration)} source</span>
                </div>
                <Field label="Generation prompt (used when generating this clip)">
                  <textarea className="input min-h-[64px]" value={selectedClip.prompt} onChange={e => updClip(selectedClip.id, { prompt: e.target.value })} placeholder="Describe this 15-second segment…" />
                </Field>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label={`Trim start · ${selectedClip.trimStart.toFixed(1)}s`}>
                    <input type="range" min={0} max={Math.max(0, selectedClip.sourceDuration - 0.1)} step={0.1} value={selectedClip.trimStart} className="w-full accent-[#FF1738]"
                      onChange={e => {
                        const t = clampTrim(selectedClip.sourceDuration, Number(e.target.value), selectedClip.trimEnd);
                        const idx = clips.findIndex(c => c.id === selectedClip.id);
                        const cStart = offsets[idx] ?? 0;
                        const cEnd = cStart + effectiveClipDuration(selectedClip);
                        const delta = t.trimStart - selectedClip.trimStart;
                        setProject(p => ({
                          ...p,
                          clips: p.clips.map(c => (c.id === selectedClip.id ? { ...c, ...t } : c)),
                          captions: shiftCuesForTrim(p.captions, cStart, cEnd, delta),
                        }));
                      }} />
                  </Field>
                  <Field label={`Trim end · ${selectedClip.trimEnd.toFixed(1)}s`}>
                    <input type="range" min={0.1} max={selectedClip.sourceDuration} step={0.1} value={selectedClip.trimEnd} className="w-full accent-[#FF1738]"
                      onChange={e => { const t = clampTrim(selectedClip.sourceDuration, selectedClip.trimStart, Number(e.target.value)); updClip(selectedClip.id, t); }} />
                  </Field>
                </div>
                <label className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2 cursor-pointer w-fit">
                  <Upload size={15} /> Upload video or image to {selectedClip.label}
                  <input type="file" accept="video/*,image/png,image/jpeg,image/webp" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void onClipFile(selectedClip.id, f); e.target.value = ''; }} />
                </label>
              </div>
            )}
          </div>

          {/* planner */}
          <div className="panel p-6">
            <h3 className="font-display text-2xl font-bold flex items-center gap-2 mb-4"><Wand2 size={19} className="text-brand" /> Idea & script planner</h3>
            <div className="grid sm:grid-cols-[1.4fr_1fr] gap-4">
              <Field label="Topic"><input className="input" value={topic} onChange={e => setTopic(e.target.value)} /></Field>
              <Field label="Goal">
                <select className="input" value={goal} onChange={e => setGoal(e.target.value)}>
                  <option>Bookings & visits</option><option>Product sales</option><option>Followers & reach</option><option>Event RSVPs</option>
                </select>
              </Field>
            </div>
            <button className="btn-gold px-4 py-2.5 text-sm inline-flex items-center gap-2 mt-3" onClick={makeIdeas}><Sparkles size={15} /> Generate ideas</button>
            {ideas.length > 0 && (
              <div className="space-y-2.5 mt-4">
                {ideas.map((idea, i) => (
                  <div key={i} className="rounded-xl px-4 py-3 text-sm flex items-center gap-3" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
                    <span className="flex-1 leading-relaxed">{idea}</span>
                    <button className="btn-gold px-3 py-1.5 text-xs shrink-0" onClick={() => script(idea)}>Script it</button>
                  </div>
                ))}
              </div>
            )}
            {scenes.length > 0 && (
              <div className="mt-4 space-y-2">
                {scenes.map((s, i) => (
                  <p key={i} className="text-sm rounded-xl px-4 py-2.5" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
                    <b className="text-brand text-xs tracking-widest uppercase">Scene {i + 1} · {s.time}</b><br />
                    <span className="muted">{s.visual} — “{s.vo}”</span>
                  </p>
                ))}
                <button className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2" onClick={applyScenesToPrompts}><Video size={15} /> Send scenes to clip prompts</button>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-5 min-w-0">
          {/* filters + overlay */}
          <div className="panel-gold p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold">Filters & text overlay</h3>
            <Field label="Filter preset">
              <select className="input" value={settings.filterPreset} onChange={e => updSettings({ filterPreset: e.target.value })}>
                {Object.keys(FILTER_PRESETS).map(k => <option key={k} value={k}>{k}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label={`Brightness ${settings.brightness.toFixed(2)}`}>
                <input type="range" min={0.5} max={1.5} step={0.05} value={settings.brightness} className="w-full accent-[#FF1738]" onChange={e => updSettings({ brightness: Number(e.target.value) })} />
              </Field>
              <Field label={`Contrast ${settings.contrast.toFixed(2)}`}>
                <input type="range" min={0.5} max={1.5} step={0.05} value={settings.contrast} className="w-full accent-[#FF1738]" onChange={e => updSettings({ contrast: Number(e.target.value) })} />
              </Field>
              <Field label={`Saturation ${settings.saturation.toFixed(2)}`}>
                <input type="range" min={0.5} max={1.5} step={0.05} value={settings.saturation} className="w-full accent-[#FF1738]" onChange={e => updSettings({ saturation: Number(e.target.value) })} />
              </Field>
            </div>
            <Field label="Overlay text (burned into export)">
              <input className="input" value={settings.overlay.text} onChange={e => updSettings({ overlay: { ...settings.overlay, text: e.target.value } })} placeholder="e.g. NEW MENU — WEEKEND ONLY" />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Position">
                <select className="input" value={settings.overlay.position} onChange={e => updSettings({ overlay: { ...settings.overlay, position: e.target.value } })}>
                  {OVERLAY_POSITIONS.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </Field>
              <Field label={`Size ${settings.overlay.fontSize}px`}>
                <input type="range" min={14} max={64} step={1} value={settings.overlay.fontSize} className="w-full accent-[#FF1738]" onChange={e => updSettings({ overlay: { ...settings.overlay, fontSize: Number(e.target.value) } })} />
              </Field>
              <Field label="Color"><input type="color" value={settings.overlay.color} className="input !p-1 h-[42px]" onChange={e => updSettings({ overlay: { ...settings.overlay, color: e.target.value } })} /></Field>
            </div>
            <Field label={`Opacity ${Math.round(settings.overlay.opacity * 100)}%`}>
              <input type="range" min={0} max={1} step={0.05} value={settings.overlay.opacity} className="w-full accent-[#FF1738]" onChange={e => updSettings({ overlay: { ...settings.overlay, opacity: Number(e.target.value) } })} />
            </Field>
          </div>

          {/* audio */}
          <div className="panel p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold flex items-center gap-2"><Music size={19} className="text-brand" /> Audio</h3>
            <label className="flex items-center gap-3 text-sm cursor-pointer">
              <input type="checkbox" checked={settings.preserveOriginalAudio} onChange={e => updSettings({ preserveOriginalAudio: e.target.checked })} className="accent-[#FF1738] w-4 h-4" />
              Preserve original clip audio in preview & export
            </label>
            <div className="grid grid-cols-2 gap-4">
              <Field label={`Original volume ${Math.round(settings.originalVolume * 100)}%`}>
                <div className="flex items-center gap-2">
                  <button type="button" className="btn-ghost p-2" aria-label="Mute original audio" onClick={() => updSettings({ originalMuted: !settings.originalMuted })}>
                    {settings.originalMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                  </button>
                  <input type="range" min={0} max={1} step={0.05} value={settings.originalVolume} className="flex-1 accent-[#FF1738]" disabled={settings.originalMuted} onChange={e => updSettings({ originalVolume: Number(e.target.value) })} />
                </div>
              </Field>
              <Field label={`Music volume ${Math.round(settings.musicVolume * 100)}%`}>
                <div className="flex items-center gap-2">
                  <button type="button" className="btn-ghost p-2" aria-label="Mute music" onClick={() => updSettings({ musicMuted: !settings.musicMuted })}>
                    {settings.musicMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                  </button>
                  <input type="range" min={0} max={1} step={0.05} value={settings.musicVolume} className="flex-1 accent-[#FF1738]" disabled={settings.musicMuted} onChange={e => updSettings({ musicVolume: Number(e.target.value) })} />
                </div>
              </Field>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <label className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2 cursor-pointer">
                <Upload size={15} /> {musicName ? `Music: ${musicName}` : 'Add background music'}
                <input type="file" accept="audio/*" className="hidden" onChange={async e => {
                  const f = e.target.files?.[0]; e.target.value = '';
                  if (!f) return;
                  const v = validateMediaFile(f, 'audio');
                  if (!v.ok) { toast(v.error as string, 'err'); return; }
                  const url = URL.createObjectURL(f);
                  try {
                    const audio = await probeAudio(url);
                    if (!audio.duration || audio.duration < 0.1) throw new Error('Audio file has no readable duration.');
                    if (musicUrl?.startsWith('blob:')) URL.revokeObjectURL(musicUrl);
                    setMusicUrl(url); setMusicName(f.name);
                    toast(`Background music “${f.name}” loaded (${audio.duration.toFixed(1)}s) and will loop under your video.`);
                  } catch (error) {
                    URL.revokeObjectURL(url);
                    toast(error instanceof Error ? error.message : 'Could not read this audio file.', 'err');
                  }
                }} />
              </label>
              {musicUrl && <button className="btn-ghost px-3 py-2.5 text-sm inline-flex items-center gap-1.5" onClick={() => { if (musicUrl.startsWith('blob:')) URL.revokeObjectURL(musicUrl); setMusicUrl(undefined); setMusicName(''); }}><X size={14} /> Remove</button>}
            </div>
            {musicUrl && <audio controls preload="metadata" src={musicUrl} className="w-full" />}
            <p className="text-xs muted">Music is previewed here and mixed into Browser Export. It stays on this device; Server Export requires a separate private-storage backup.</p>
          </div>

          {/* captions */}
          <div className="panel p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold flex items-center gap-2"><Captions size={19} className="text-brand" /> Auto captions</h3>
            <p className="text-sm muted leading-relaxed">
              Real transcription of the spoken audio — never invented from your prompt.
              {!srAvailable && ' No speech-to-text is available in this browser. Server transcription is disabled in free-only mode; edit cues manually below.'}
            </p>
            <div className="flex flex-wrap gap-2">
              {serverMediaReady && FREE_SERVER_STT_PROVIDER_VERIFIED ? (
                capturing
                  ? <button className="btn-gold px-4 py-2.5 text-sm inline-flex items-center gap-2" onClick={stopCapture}><Pause size={15} /> Stop capture & transcribe</button>
                  : <button className="btn-gold px-4 py-2.5 text-sm inline-flex items-center gap-2" onClick={() => void startCapture()}><Mic size={15} /> Transcribe with server STT</button>
              ) : (
                <button className={`px-4 py-2.5 text-sm inline-flex items-center gap-2 ${liveCaptions ? 'btn-gold' : 'btn-ghost'}`} onClick={toggleLiveCaptions} disabled={!srAvailable}>
                  <Mic size={15} /> {liveCaptions ? 'Stop live captioning' : 'Live browser captioning (mic)'}
                </button>
              )}
              <button className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2" onClick={addCueAtPlayhead}><Plus size={15} /> Cue at playhead</button>
            </div>
            {interim && <p className="text-sm rounded-xl px-4 py-3" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}><span className="text-brand font-bold text-xs tracking-widest uppercase">Hearing… </span>{interim}</p>}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Caption font">
                <select className="input" value={st.fontFamily} onChange={e => updSettings({ captionStyle: { ...st, fontFamily: e.target.value } })}>
                  {CAPTION_FONTS.map(f => <option key={f} value={f}>{f}</option>)}
                </select>
              </Field>
              <Field label="Position">
                <select className="input" value={st.position} onChange={e => updSettings({ captionStyle: { ...st, position: e.target.value as typeof st.position } })}>
                  <option value="top">Top</option><option value="center">Center</option><option value="bottom">Bottom</option>
                </select>
              </Field>
              <Field label={`Size ${st.fontSize}px`}>
                <input type="range" min={14} max={44} step={1} value={st.fontSize} className="w-full accent-[#FF1738]" onChange={e => updSettings({ captionStyle: { ...st, fontSize: Number(e.target.value) } })} />
              </Field>
              <Field label="Text color"><input type="color" value={st.color} className="input !p-1 h-[42px]" onChange={e => updSettings({ captionStyle: { ...st, color: e.target.value } })} /></Field>
            </div>
            <label className="flex items-center gap-3 text-sm cursor-pointer">
              <input type="checkbox" checked={st.background} onChange={e => updSettings({ captionStyle: { ...st, background: e.target.checked } })} className="accent-[#FF1738] w-4 h-4" />
              Caption background box
              {st.background && <input type="color" value={st.backgroundColor} className="input !p-1 h-[34px] w-16 ml-1" onChange={e => updSettings({ captionStyle: { ...st, backgroundColor: e.target.value } })} aria-label="Caption background color" />}
            </label>
            <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
              {project.captions.length === 0 && <p className="text-sm muted">No captions yet. Transcribe speech or add a cue at the playhead — then correct text and timings here.</p>}
              {project.captions.map(cue => (
                <div key={cue.id} className="rounded-xl px-3 py-2.5 flex items-center gap-2" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
                  <input type="number" step={0.1} min={0} value={cue.start} aria-label="Cue start seconds" className="input !w-[76px] !px-2 text-xs shrink-0"
                    onChange={e => updCue(cue.id, { start: Math.max(0, Number(e.target.value) || 0) })} />
                  <input type="number" step={0.1} min={0} value={cue.end} aria-label="Cue end seconds" className="input !w-[76px] !px-2 text-xs shrink-0"
                    onChange={e => updCue(cue.id, { end: Math.max(0, Number(e.target.value) || 0) })} />
                  <input className="input flex-1 !px-2.5 text-sm" value={cue.text} aria-label="Cue text" onChange={e => updCue(cue.id, { text: e.target.value })} />
                  <button className="text-red-400 shrink-0 p-1" aria-label="Delete cue" onClick={() => setProject(p => ({ ...p, captions: p.captions.filter(c => c.id !== cue.id) }))}><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
            {project.captions.some(c => c.end <= c.start) && <p className="text-xs text-red-400">Some cues end before they start — fix their timings before export.</p>}
            <div className="flex gap-2 flex-wrap">
              <button className="btn-ghost px-3.5 py-2 text-sm inline-flex items-center gap-1.5" disabled={!project.captions.length} onClick={() => downloadText(captionsToSRT(project.captions), 'captions.srt')}><Download size={14} /> SRT</button>
              <button className="btn-ghost px-3.5 py-2 text-sm inline-flex items-center gap-1.5" disabled={!project.captions.length} onClick={() => downloadText(captionsToVTT(project.captions), 'captions.vtt')}><Download size={14} /> VTT</button>
            </div>
          </div>

          {/* export */}
          <div className="panel-gold p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold flex items-center gap-2"><Download size={19} className="text-brand" /> Export video</h3>
            <div className="rounded-xl p-4 space-y-3" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
              <div className="flex items-center gap-2"><Film size={17} className="text-brand" /><p className="font-bold text-sm">Optional HyperFrames — free local storyboard render</p></div>
              <p className="text-xs muted">Creates an MP4 from clip prompts and scene titles only. It does not include uploaded footage or music. Use Browser Export below for your actual timeline, clips and audio.</p>
              <Field label="Local renderer token"><input className="input" type="password" autoComplete="off" value={localRendererToken} onChange={e => setLocalRendererToken(e.target.value)} placeholder="Paste your 32+ character local token" /></Field>
              {loopbackPermission === 'checking' && <p className="text-[11px] muted">Checking browser Loopback Network Access permission…</p>}
              {loopbackPermission === 'granted' && <p className="text-[11px] text-emerald-400">Browser loopback permission is allowed for this site.</p>}
              {loopbackPermission === 'prompt' && <p className="text-[11px] muted">The browser may ask for Loopback Network Access when you click Render. Allow it only for this PROMORA site and your local renderer.</p>}
              {loopbackPermission === 'denied' && <p className="text-[11px] text-amber-400">Loopback access is blocked. Open this site's browser permissions, set “Loopback network” to Allow, reload PROMORA, then try again.</p>}
              {loopbackPermission === 'unsupported' && <p className="text-[11px] muted">This browser does not expose Loopback permission status. Clicking Render will attempt the connection and show an error if access is unavailable.</p>}
              <button type="button" className="btn-ghost w-full py-2.5 text-sm" disabled={hyperframesBusy} onClick={() => void renderWithHyperFrames()}>{hyperframesBusy ? 'Rendering storyboard…' : 'Render storyboard with HyperFrames'}</button>
              <p className="text-[11px] muted">Desktop only. Start the local companion on this same computer. It requires Node.js 22.19+, FFmpeg/FFprobe and the pinned HyperFrames package. Use the exact Preview origin as the allowed origin; allow browser loopback access only after you start the renderer.</p>
              <a href="https://github.com/Postora-AI/PROMORA/blob/feature/preview-ux-media-agent-fixes/tools/hyperframes-local-renderer/README.md" target="_blank" rel="noreferrer" className="inline-flex text-xs text-brand underline">Open step-by-step local setup guide</a>
              {hyperframesUrl && <div className="space-y-2"><video controls playsInline src={hyperframesUrl} className="w-full rounded-lg bg-black" /><a href={hyperframesUrl} download="promora-hyperframes-storyboard.mp4" className="btn-ghost block text-center px-4 py-2.5 text-sm">Download HyperFrames MP4</a></div>}
            </div>
            {/* Standard export stays browser-based; no local token or companion is required. */}
            
            <div className="grid grid-cols-2 gap-3">
              <Field label="Format">
                <select className="input" value={exportFmt} onChange={e => setExportFmt(e.target.value as 'webm' | 'mp4')}>
                  <option value="webm">WebM (in-browser)</option>
                  <option value="mp4" disabled={!mp4Ok}>MP4{mp4Ok ? '' : ' — unavailable in this browser'}</option>
                </select>
              </Field>
              <Field label="Resolution">
                <select className="input" value={exportH} onChange={e => setExportH(Number(e.target.value) as 720 | 1080)}>
                  <option value={720}>720p</option><option value={1080}>1080p</option>
                </select>
              </Field>
            </div>
            <p className="text-xs muted leading-relaxed">
              Renders the full timeline — trims, {settings.transition} transitions, filters, overlay text, captions and mixed audio — and validates size, duration and container before offering download.
              {exportFmt === 'mp4' && !mp4Ok ? ' This browser cannot encode MP4; export will explain and stop rather than mislabel a WebM file.' : ''}
            </p>
            {exportBusy || serverExportBusy ? (
              <div className="space-y-2.5">
                <div className="h-2.5 rounded-full overflow-hidden" style={{ background: 'var(--bg2)' }}>
                  <div className="h-full gold-grad transition-all" style={{ width: `${Math.round(exportProgress * 100)}%` }} />
                </div>
                <div className="flex items-center justify-between">
                  <p className="text-sm muted">{exportLabel} ({Math.round(exportProgress * 100)}%)</p>
                  <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => exportCtrlRef.current?.abort()}>Cancel</button>
                </div>
              </div>
            ) : (
              <button className="btn-gold w-full py-3.5 text-sm inline-flex items-center justify-center gap-2" disabled={readyCount === 0} onClick={() => void doExport()}>
                <Download size={16} /> Export {exportFmt.toUpperCase()} · {exportH}p
              </button>
            )}
            {!FREE_SERVER_RENDERER_VERIFIED && <p className="text-xs muted">Server Export is disabled in free-only mode until a no-cost renderer is verified. Browser Export runs on your computer and supports your uploaded clips and local background music.</p>}
            {serverMediaReady && FREE_SERVER_RENDERER_VERIFIED && (
              <button className="btn-ghost w-full py-3 text-sm inline-flex items-center justify-center gap-2" disabled={serverExportBusy || readyCount === 0} onClick={() => void doServerExport()}>
                <Server size={16} /> {serverExportBusy ? 'Server rendering (FFmpeg)…' : `Export ${exportFmt.toUpperCase()} · ${exportH}p on server`}
              </button>
            )}
            {serverResult && (
              <div className="rounded-xl p-4 space-y-1.5" style={{ background: 'var(--bg2)', border: '1px solid var(--line)' }}>
                <p className="font-bold flex items-center gap-2"><Check size={15} className="text-brand" /> Server render ready — {String(serverResult.probe?.video_codec || '')} · {String(serverResult.probe?.width || '')}×{String(serverResult.probe?.height || '')} · {Number(serverResult.probe?.duration || 0).toFixed(1)}s</p>
                <p className="text-xs muted">Rendered by FFmpeg and probe-validated ({exportFmt === 'mp4' ? 'H.264 MP4' : 'VP9 WebM'}). Saved to private workspace storage.</p>
                <a href={serverResult.url} download={`${project.title.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 40) || 'promora-video'}.${exportFmt}`} className="btn-gold px-4 py-2.5 text-sm inline-flex items-center gap-2 mt-1">
                  <Download size={15} /> Download server {exportFmt.toUpperCase()}
                </a>
              </div>
            )}
            {readyCount === 0 && <p className="text-xs text-red-400">Add footage to at least one clip before exporting.</p>}
            {exportError && (
              <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm flex gap-2.5" role="alert">
                <AlertTriangle size={17} className="text-red-400 shrink-0 mt-0.5" /><span>{exportError}</span>
              </div>
            )}
            {exportResult && (
              <div className="rounded-xl px-4 py-3.5 text-sm space-y-2" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
                <p className="font-bold flex items-center gap-2"><Check size={15} className="text-brand" /> Export ready — {exportResult.format.toUpperCase()} · {(exportResult.blob.size / 1024 / 1024).toFixed(1)} MB · {exportResult.durationSec.toFixed(1)}s</p>
                {exportResult.validation.notes.map((n, i) => <p key={i} className="text-xs muted">{n}</p>)}
                {exportResult.storageKey && <p className="text-xs muted">Saved to private workspace storage (authenticated download).</p>}
                <a href={exportResult.url} download={`${project.title.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 40) || 'promora-video'}.${exportFmt}`} className="btn-gold px-4 py-2.5 text-sm inline-flex items-center gap-2 mt-1">
                  <Download size={15} /> Download {exportFmt.toUpperCase()}
                </a>
              </div>
            )}
          </div>
        </div>
      </div>

      <Modal open={showSetup} onClose={() => setShowSetup(false)} title="Connect the video generation provider">
        <div className="space-y-3 text-sm muted leading-relaxed">
          <p>Sequential clip generation runs on a server you control (your provider key never enters browser code). To enable it:</p>
          <ol className="list-decimal pl-5 space-y-1.5">
            <li>Apply migrations 001–007 followed by 20261213190000_ai_backend_foundation_compatibility.sql. Deploy ai-video-generate and media-storage with JWT verification enabled. The endpoint uses the shared credit ledger, idempotent refunds, media inspection and private workspace-media signed URLs.</li>
            <li>The current Gemini Omni video model has no free-tier generation quota. Keep PROMORA_AI_VIDEO_GENERATION_ENABLED and VITE_ENABLE_AI_VIDEO_GENERATION false; do not enable this endpoint under the $0-only policy. Never expose a provider key with a VITE_ prefix.</li>
            <li>For server MP4/WebM export, also deploy <code className="text-brand">server/render-service</code> and set <code className="text-brand">RENDER_SERVICE_URL</code> + <code className="text-brand">RENDER_SHARED_SECRET</code>, then deploy <code className="text-brand">ai-render</code>. See <code className="text-brand">docs/MEDIA_INFRASTRUCTURE.md</code>.</li>
          </ol>
          <p>Until then, upload your own footage to any clip — trimming, captions, audio and export all work for real.</p>
          <button className="btn-gold w-full py-3 text-sm mt-2" onClick={() => setShowSetup(false)}>Got it</button>
        </div>
      </Modal>

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ''}>
        <div className="space-y-4 text-sm muted leading-relaxed">
          <p>{confirm?.body}</p>
          <div className="flex gap-2">
            <button className="btn-ghost flex-1 py-3 text-sm" onClick={() => setConfirm(null)}>Cancel</button>
            <button className="btn-gold flex-1 py-3 text-sm" onClick={() => { confirm?.action(); setConfirm(null); }}>Confirm</button>
          </div>
        </div>
      </Modal>

      {generating && <p className="sr-only" aria-live="polite">Generating clips sequentially…</p>}
    </div>
  );
}
