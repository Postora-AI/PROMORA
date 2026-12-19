import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Bot, Send, Trash2, Pencil, Sparkles, Zap, ChevronRight } from 'lucide-react';
import { PageHead, StatusBadge, DemoBadge, Field, Modal } from '../components/ui';
import { useAuth } from '../lib/auth';
import { supabase, config } from '../lib/supabase';
import { useStore, addDays, iso, type AgentTask, type Platform } from '../lib/store';
import { useWorkspace } from '../lib/WorkspaceProvider';

type AgentTaskRow = { id: string; actor_id: string | null; instruction: string; start_date: string | null; end_date: string | null; daily_posts: number | null; daily_videos: number | null; platforms: string | null; publishing_mode: string | null; status: string | null; progress: number | null; created_at: string; credits_used: number | null };

const PIPELINE = ['Validate campaign brief', 'Generate campaign strategy', 'Create captions & hashtags', 'Save calendar drafts', 'Complete campaign planning'];

export default function Agent() {
  const { tasks, setTasks, brand, toast, log, creditsUsed, creditsTotal, notifs } = useStore();
  const { activeWorkspaceId: workspaceId, workspaceRole } = useWorkspace();
  const { configured, user } = useAuth();
  const [instruction, setInstruction] = useState('From December 1 to December 30, create one image post and two short videos every day about my restaurant, its food, promotions, and special offers. Publish the content on Facebook and Instagram at the best available times.');
  const [start, setStart] = useState(addDays(1)); const [end, setEnd] = useState(addDays(20));
  const [dailyPosts, setDailyPosts] = useState(1); const [dailyVideos, setDailyVideos] = useState(2);
  const [platforms, setPlatforms] = useState<Platform>('Both');
  const [mode, setMode] = useState<AgentTask['mode']>('Automatic');
  const [chat, setChat] = useState<{ from: 'user' | 'agent'; text: string }[]>([
    { from: 'agent', text: `Hello — I’m your PROMORA agent. I’ve reviewed ${brand.name}’s brand profile (${brand.industry}, ${brand.tone.toLowerCase()} tone). Tell me what to create, or use the task builder and I’ll draft a full plan.` },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [editTask, setEditTask] = useState<AgentTask | null>(null);
  const [editText, setEditText] = useState('');
  const [busy, setBusy] = useState(false);
  const [privacyAcknowledged, setPrivacyAcknowledged] = useState(false);
  const [chatBusy, setChatBusy] = useState(false);
  const [canManageTasks, setCanManageTasks] = useState(false);
  const taskRequestId = useRef<string | null>(null);
  const chatRequestId = useRef<string | null>(null);

  useEffect(() => {
    if (!configured || !user || !workspaceId || !supabase) { setCanManageTasks(false); return; }
    let active = true;
    setCanManageTasks(workspaceRole === 'workspace_owner' || workspaceRole === 'workspace_admin');
    void supabase.from('ai_tasks').select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: false }).limit(50)
      .then(({ data, error }) => {
        if (!active || error || !data) return;
        setTasks(() => (data as AgentTaskRow[]).map((row) => ({
          id: row.id, actorId: row.actor_id ?? undefined, instruction: row.instruction, start: row.start_date ?? addDays(0), end: row.end_date ?? addDays(0),
          dailyPosts: row.daily_posts ?? 0, dailyVideos: row.daily_videos ?? 0,
          platforms: row.platforms === 'facebook' ? 'Facebook' : row.platforms === 'instagram' ? 'Instagram' : 'Both',
          mode: row.publishing_mode === 'approval_required' ? 'Approval required' : 'Automatic',
          status: row.status === 'completed' ? 'Completed' : row.status === 'failed' ? 'Needs attention' : row.status === 'paused' ? 'Paused' : row.status === 'needs_attention' ? 'Needs attention' : row.status === 'running' ? 'Running' : 'Planning',
          progress: row.progress ?? 0, createdAt: row.created_at, creditsUsed: row.credits_used ?? 0,
        })));
      });
    return () => { active = false; };
  }, [configured, user?.id, workspaceId, workspaceRole, setTasks]);

  const createTask = async (instr: string) => {
    if (instr.trim().length < 12) { toast('Please describe your campaign in a little more detail.', 'err'); return; }
    if (end < start) { toast('End date must be after the start date.', 'err'); return; }
    if (!privacyAcknowledged) { toast('Please review and acknowledge the Gemini Free Tier data-use notice.', 'err'); return; }
    if (!configured || !user || !workspaceId || !supabase || !config.aiGenerationEnabled) {
      toast('Live AI Agent requires a signed-in workspace and enabled server-side AI.', 'err');
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('ai-agent', {
        body: {
          workspace_id: workspaceId, request_id: taskRequestId.current ?? (taskRequestId.current = crypto.randomUUID()), instruction: instr.trim(),
          start_date: start, end_date: end, daily_posts: dailyPosts, daily_videos: dailyVideos,
          platforms: platforms.toLowerCase(), publishing_mode: mode === 'Approval required' ? 'approval_required' : 'automatic',
          time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          privacy_acknowledged: privacyAcknowledged,
          brand: { name: brand.name, industry: brand.industry, tone: brand.tone, audience: brand.audience, location: brand.location, products: brand.products, description: brand.description, language: brand.language, objectives: brand.objectives },
        },
      });
      let message = (data as { error?: string } | null)?.error ?? error?.message ?? '';
      if (error && error.context && typeof (error.context as Response).clone === 'function') {
        try { message = ((await (error.context as Response).clone().json()) as { error?: string }).error ?? message; } catch { /* keep SDK message */ }
      }
      if (error || !data?.task_id) {
        if (error?.context instanceof Response && message !== 'request_in_progress') taskRequestId.current = null;
        toast('AI Agent could not create the campaign: ' + (message || 'unknown_error') + (message === 'request_in_progress' ? '. Wait briefly, then retry the same request.' : ''), 'err');
        setChat(items => [...items, { from: 'agent', text: 'The live campaign could not be created. No local preview was substituted for a real task.' }]);
        return;
      }
      taskRequestId.current = null;
      const task: AgentTask = {
        id: data.task_id, actorId: user.id, instruction: instr.trim(), start, end, dailyPosts, dailyVideos, platforms, mode,
        status: 'Completed', progress: 100, createdAt: iso(new Date()), creditsUsed: 20,
      };
      setTasks(prev => [task, ...prev.filter(item => item.id !== task.id)]);
      const result = data as { items_created?: number; credits_balance?: number; summary?: string };
      toast('AI campaign plan saved. ' + (result.items_created ?? 0) + ' drafts created; nothing was published.');
      log('Live AI Agent campaign planned: ' + task.id);
      setChat(items => [...items, { from: 'agent', text: (result.summary ?? 'Campaign plan generated.') + '\n\n' + (result.items_created ?? 0) + ' content drafts saved to the workspace. 20 credits used. No social posts were published.' }]);
    } catch {
      toast('AI Agent connection was interrupted. Retry the same request; the request ID is retained to prevent a duplicate charge.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const retryTask = async (task: AgentTask) => {
    if (!privacyAcknowledged) {
      toast('Please acknowledge the Gemini Free Tier data-use notice before retrying.', 'err');
      return;
    }
    if (!config.aiGenerationEnabled || !configured || !user || !workspaceId || !supabase) {
      toast('Gemini is not enabled for this Preview or workspace.', 'err');
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('ai-agent', {
        body: {
          workspace_id: workspaceId,
          request_id: crypto.randomUUID(),
          instruction: task.instruction,
          start_date: task.start,
          end_date: task.end,
          daily_posts: task.dailyPosts,
          daily_videos: task.dailyVideos,
          platforms: task.platforms.toLowerCase(),
          publishing_mode: task.mode === 'Approval required' ? 'approval_required' : 'automatic',
          time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          privacy_acknowledged: true,
          brand: { name: brand.name, industry: brand.industry, tone: brand.tone, audience: brand.audience, location: brand.location, products: brand.products, description: brand.description, language: brand.language, objectives: brand.objectives },
        },
      });
      let errorCode = (data as { error?: string } | null)?.error ?? error?.message ?? 'unknown_error';
      if (error && error.context instanceof Response) {
        try { errorCode = ((await error.context.clone().json()) as { error?: string }).error ?? errorCode; } catch { /* retain SDK error */ }
      }
      if (error || !data?.task_id) {
        toast('Campaign retry failed: ' + errorCode + '. Check the task history and credit refund status before retrying again.', 'err');
        return;
      }
      const retried: AgentTask = {
        ...task, id: data.task_id, actorId: user.id, status: 'Completed', progress: 100,
        createdAt: iso(new Date()), creditsUsed: 20,
      };
      setTasks(prev => [retried, ...prev.filter(item => item.id !== retried.id)]);
      const result = data as { items_created?: number; summary?: string };
      setChat(items => [...items, { from: 'agent', text: (result.summary ?? 'Campaign retry completed.') + '\\n\\n' + (result.items_created ?? 0) + ' new workspace drafts saved. 20 credits used. Nothing was published.' }]);
      toast('Campaign retry completed. New drafts were saved; nothing was published.');
      log('AI Agent campaign retry completed: ' + retried.id);
    } catch {
      toast('Campaign retry connection interrupted. Check task history before submitting another attempt.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const sendChat = async (e: FormEvent) => {
    e.preventDefault();
    const msg = chatInput.trim();
    if (!msg || chatBusy) return;
    setChat(items => [...items, { from: 'user', text: msg }]);
    setChatInput('');
    setInstruction(msg);

    if (!privacyAcknowledged) {
      setChat(items => [...items, { from: 'agent', text: 'Before sending your brief to Google Gemini, please review and accept the data-use notice in the campaign builder. No information has been sent.' }]);
      return;
    }
    if (!config.aiGenerationEnabled || !configured || !user || !workspaceId || !supabase) {
      setChat(items => [...items, { from: 'agent', text: 'Gemini is not enabled for this Preview or no signed-in workspace is selected. Your message is loaded into the campaign builder; no AI request or credit charge was made.' }]);
      return;
    }

    setChatBusy(true);
    const prompt = [
      'Business: ' + brand.name,
      'Industry: ' + brand.industry,
      'Brand tone: ' + brand.tone,
      'Audience: ' + brand.audience,
      'Location: ' + brand.location,
      'Products/services: ' + brand.products,
      'Business description: ' + brand.description,
      'Preferred language: ' + brand.language,
      'Marketing objectives: ' + brand.objectives,
      'User request: ' + msg,
      'Create original, practical social media content. Do not invent prices, offers, opening hours, testimonials, awards, or business facts. Mark missing business facts for confirmation.',
    ].join('\\n');
    const requestId = chatRequestId.current ?? (chatRequestId.current = crypto.randomUUID());
    try {
      const { data, error } = await supabase.functions.invoke('ai-generate', {
        body: { workspace_id: workspaceId, request_id: requestId, prompt, privacy_acknowledged: true },
      });
      let errorCode = (data as { error?: string } | null)?.error ?? error?.message ?? 'unknown_error';
      if (error && error.context instanceof Response) {
        try {
          const details = await error.context.clone().json() as { error?: string };
          errorCode = details.error ?? errorCode;
        } catch { /* retain the SDK error */ }
      }
      if (error || !data?.text) {
        if (error?.context instanceof Response && errorCode !== 'request_in_progress') chatRequestId.current = null;
        const messages: Record<string, string> = {
          ai_generation_disabled: 'Gemini generation is disabled by the server safety switch.',
          ai_provider_not_configured: 'Gemini server credentials are not configured.',
          feature_not_enabled: 'AI Agent access is not enabled for this workspace.',
          insufficient_credits: 'This workspace does not have enough AI credits.',
          generation_failed_credit_refunded: 'Gemini generation failed. The 5-credit debit was refunded; you can try again.',
          generation_failed_refund_pending: 'Gemini generation failed and the refund is pending recovery. Do not retry until the balance is checked.',
          request_in_progress: 'This request is still processing. Wait briefly and send the same request again; it will not create a second debit.',
          request_failed_use_new_id: 'The previous attempt failed. Send the request again to start a fresh attempt.',
        };
        setChat(items => [...items, { from: 'agent', text: (messages[errorCode] ?? 'Gemini could not complete this request (' + errorCode + '). No local template was substituted.') }]);
        toast('Gemini generation did not complete.', 'err');
      } else {
        chatRequestId.current = null;
        const result = data as { text: string; model?: string; credits_balance?: number; replayed?: boolean };
        const footer = '\\n\\n— ' + (result.replayed ? 'Recovered previous result · ' : 'Generated by ') + (result.model ?? 'Gemini') + ' · 5 credits used · ' + (result.credits_balance ?? 'balance unavailable') + ' credits remaining.';
        setChat(items => [...items, { from: 'agent', text: result.text + footer }]);
        toast(result.replayed ? 'Recovered your previous Gemini response.' : 'Gemini response generated successfully.');
        log('Gemini text generated for workspace ' + workspaceId.slice(0, 8) + '.');
      }
    } catch {
      setChat(items => [...items, { from: 'agent', text: 'The connection was interrupted. Send the same message again to recover the result without creating a duplicate credit debit.' }]);
      toast('Gemini connection interrupted. Safe retry is available.', 'err');
    } finally {
      setChatBusy(false);
    }
  };

  const del = async (t: AgentTask) => {
    if (!supabase || !workspaceId) return;
    const { error } = await supabase.from('ai_tasks').delete().eq('id', t.id).eq('workspace_id', workspaceId);
    if (error) { toast('Task could not be deleted. Workspace Admin permission may be required.', 'err'); return; }
    setTasks(prev => prev.filter(x => x.id !== t.id));
    toast('AI task deleted. Previously generated content drafts remain in the workspace.');
    log('Deleted AI Agent task ' + t.id);
  };

  return (
    <div>
      <PageHead eyebrow="AI Agent" title="Brief it once. It does the month." sub="When explicitly enabled and configured, Gemini creates a saved campaign plan and workspace drafts. Autonomous execution, scheduling and publishing are separate release steps.">
        {!(config.aiGenerationEnabled && configured && user && workspaceId) && <DemoBadge />}
      </PageHead>

      <div className="grid xl:grid-cols-[1.25fr_1fr] gap-5 items-start mb-6">
        {/* CHAT */}
        <div className="panel overflow-hidden flex flex-col">
          <div className="flex items-center gap-3 px-5 py-4 border-b" style={{ borderColor: 'var(--line2)' }}>
            <span className="w-11 h-11 rounded-xl border border-gold/30 bg-gold/10 text-gold flex items-center justify-center"><Bot size={20} /></span>
            <div><p className="font-semibold">PROMORA Agent</p><p className="text-xs muted flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-emerald-300 pulse-dot" /> {config.aiGenerationEnabled && configured && user && workspaceId ? 'Gemini enabled · 5 credits/chat · 20 credits/campaign' : 'Local planning preview'}</p></div>
            <span className="ml-auto text-xs muted hidden sm:block">{notifs.filter(n => !n.read).length} unread</span>
          </div>
          <div className="p-5 space-y-3.5 max-h-[380px] overflow-y-auto" aria-live="polite">
            {chat.map((m, i) => (
              <div key={i} className={`flex ${m.from === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] px-4 py-3 rounded-xl text-sm leading-relaxed fade-up ${m.from === 'user' ? 'gold-grad text-obsidian font-medium rounded-br-md' : 'rounded-bl-md'}`} style={m.from === 'agent' ? { background: 'var(--bg2)', border: '1px solid var(--line2)' } : undefined}>{m.text}</div>
              </div>
            ))}
          </div>
          <form onSubmit={sendChat} className="border-t p-4 flex gap-2" style={{ borderColor: 'var(--line2)' }}>
            <input className="input flex-1" value={chatInput} onChange={e => setChatInput(e.target.value)} placeholder="Message your agent… e.g. “Write a launch caption for our new menu”" aria-label="Message your agent" disabled={chatBusy} />
            <button disabled={chatBusy || !chatInput.trim()} className="btn-gold px-4 flex items-center gap-2 text-sm shrink-0 disabled:opacity-60"><Send size={16} /><span className="hidden sm:inline">{chatBusy ? 'Generating…' : 'Send'}</span></button>
          </form>
          <div className="px-4 pb-4 flex flex-wrap gap-2">
            {['Daily food posts & offers in December', 'Weekend specials with short videos', 'Launch our new seasonal menu'].map(s => (
              <button key={s} className="chip" onClick={() => { setChatInput(s); }}>{s}</button>
            ))}
          </div>
        </div>

        {/* TASK BUILDER */}
        <form className="panel-gold p-6 space-y-4" onSubmit={e => { e.preventDefault(); createTask(instruction); }}>
          <h3 className="font-display text-2xl font-bold flex items-center gap-2"><Sparkles size={19} className="text-gold" /> Task builder</h3>
          <Field label="Your instruction"><textarea className="input min-h-[96px]" value={instruction} onChange={e => setInstruction(e.target.value)} required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start date"><input type="date" className="input" value={start} onChange={e => setStart(e.target.value)} required /></Field>
            <Field label="End date"><input type="date" className="input" value={end} onChange={e => setEnd(e.target.value)} required /></Field>
            <Field label="Posts / day"><input type="number" min={0} max={5} className="input" value={dailyPosts} onChange={e => setDailyPosts(Number(e.target.value))} /></Field>
            <Field label="Videos / day"><input type="number" min={0} max={5} className="input" value={dailyVideos} onChange={e => setDailyVideos(Number(e.target.value))} /></Field>
          </div>
          <Field label="Platforms"><select className="input" value={platforms} onChange={e => setPlatforms(e.target.value as Platform)}><option>Facebook</option><option>Instagram</option><option>Both</option></select></Field>
          <Field label="Publishing mode" hint="Automatic keeps generated items as drafts with an automatic-publishing preference; the live publishing worker is not enabled yet. Approval Required places items in the review queue.">
            <div className="grid grid-cols-2 gap-2">
              {(['Automatic', 'Approval required'] as const).map(m => (
                <button type="button" key={m} onClick={() => setMode(m)} className={`py-2.5 rounded-xl text-sm font-semibold border transition ${mode === m ? 'gold-grad text-obsidian border-transparent' : 'btn-ghost'}`}>{m === 'Automatic' ? 'Fully Automatic' : 'Approval Required'}</button>
              ))}
            </div>
          </Field>
          <label className="flex items-start gap-2.5 text-xs muted leading-relaxed">
            <input type="checkbox" className="mt-0.5" checked={privacyAcknowledged} onChange={e => setPrivacyAcknowledged(e.target.checked)} required />
            <span>I understand my campaign brief and brand profile will be sent to Google Gemini Free Tier, where submitted content may be used to improve Google products. I will not include sensitive personal data, passwords, or confidential client information. <a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noreferrer" className="underline">Google Gemini API terms</a>.</span>
          </label>
          <button disabled={busy || !privacyAcknowledged} className="btn-gold w-full py-3.5 text-sm disabled:opacity-60">{busy ? 'Agent is planning…' : 'Create Task & Build Calendar'}</button>
          <p className="text-xs muted flex gap-2"><Zap size={14} className="text-gold shrink-0 mt-0.5" /> Creates a real campaign plan and saves generated drafts to your workspace. No social posts are published automatically.</p>
        </form>
      </div>

      {/* WORKFLOW */}
      <div className="panel p-6 mb-6 overflow-x-auto">
        <h3 className="font-display text-2xl font-bold mb-4">Campaign workflow stages</h3>
        <div className="flex gap-2 min-w-[760px]">
          {PIPELINE.map((s, i) => (
            <div key={s} className="flex-1 flex items-center gap-2">
              <div className="flex-1 text-center rounded-xl px-2 py-3" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
                <p className="text-gold font-display font-bold">{String(i + 1).padStart(2, '0')}</p>
                <p className="text-[.68rem] font-semibold leading-tight mt-1">{s}</p>
              </div>
              {i < PIPELINE.length - 1 && <ChevronRight size={14} className="text-gold shrink-0" />}
            </div>
          ))}
        </div>
      </div>

      {/* TASKS */}
      <div className="grid lg:grid-cols-[1.6fr_1fr] gap-5 items-start">
        <div className="space-y-4">
          <h3 className="font-display text-3xl font-bold">Your tasks</h3>
          {tasks.length === 0 && <div className="panel p-8 text-center muted text-sm">No agent tasks yet. Brief the agent above to create your first campaign.</div>}
          {tasks.map(t => (
            <article key={t.id} className="panel p-6">
              <div className="flex flex-wrap items-start gap-3 mb-3">
                <div className="flex-1 min-w-[220px]">
                  <p className="text-sm leading-relaxed">{t.instruction}</p>
                  <p className="text-xs muted mt-2">{t.start} → {t.end} · {t.dailyPosts} post(s) + {t.dailyVideos} video(s) daily · {t.platforms} · {t.mode} · {t.creditsUsed} credits</p>
                </div>
                <StatusBadge status={t.status} />
              </div>
              <div className="h-2.5 rounded-full bg-white/10 overflow-hidden mb-2" role="progressbar" aria-valuenow={t.progress} aria-valuemin={0} aria-valuemax={100} aria-label="Task progress">
                <div className="h-full gold-grad transition-all" style={{ width: `${t.progress}%` }} />
              </div>
              <p className="text-xs muted mb-4">{t.progress}% complete · Planning step {Math.min(PIPELINE.length, Math.max(1, Math.ceil(t.progress / 20)))} of {PIPELINE.length}: {PIPELINE[Math.min(PIPELINE.length - 1, Math.max(0, Math.ceil(t.progress / 20) - 1))]}</p>
              <div className="flex flex-wrap gap-2">
                <p className="text-xs muted w-full">Campaign plan and drafts are persisted. Autonomous task execution, video asset rendering and publishing are not yet connected to this task.</p>
                {t.actorId === user?.id && t.status === 'Needs attention' && <button disabled={busy} className="btn-ghost px-3.5 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60" onClick={() => retryTask(t)}>Retry campaign · 20 credits</button>}
                {t.actorId === user?.id && <button className="btn-ghost px-3.5 py-2 text-xs inline-flex items-center gap-1.5" onClick={() => { setEditTask(t); setEditText(t.instruction); }}><Pencil size={13} /> Edit draft instructions</button>}
                {canManageTasks && <button className="btn-danger px-3.5 py-2 text-xs inline-flex items-center gap-1.5" onClick={() => del(t)}><Trash2 size={13} /> Delete</button>}
              </div>
            </article>
          ))}
        </div>
        <div className="space-y-5">
          <div className="panel p-6">
            <h3 className="font-display text-2xl font-bold mb-3">Usage</h3>
            <p className="text-sm muted">Agent &amp; studio credits used</p>
            <p className="font-display text-3xl font-bold mt-1">{creditsUsed.toLocaleString()}<span className="text-lg muted font-sans"> / {creditsTotal.toLocaleString()}</span></p>
            <div className="h-2.5 rounded-full bg-white/10 mt-3 overflow-hidden"><div className="h-full gold-grad" style={{ width: `${Math.min(100, creditsUsed / creditsTotal * 100)}%` }} /></div>
          </div>
          <div className="panel p-6">
            <h3 className="font-display text-2xl font-bold mb-4">Automation history</h3>
            <ul className="space-y-3">
              {tasks.flatMap(t => [
                `${t.status} — ${t.instruction.slice(0, 48)}…`,
                `Planned ${t.dailyPosts + t.dailyVideos}/day · ${t.platforms} · ${t.mode}`,
              ]).slice(0, 7).map((s, i) => <li key={i} className="flex gap-2.5 text-sm muted"><Bot size={15} className="text-gold shrink-0 mt-0.5" /><span className="leading-relaxed">{s}</span></li>)}
            </ul>
          </div>
        </div>
      </div>

      <Modal open={!!editTask} onClose={() => setEditTask(null)} title="Edit task instructions">
        <form className="space-y-4" onSubmit={async e => { e.preventDefault(); if (!editTask || !supabase || !workspaceId) return; const { error } = await supabase.from('ai_tasks').update({ instruction: editText.trim(), updated_at: new Date().toISOString() }).eq('id', editTask.id).eq('workspace_id', workspaceId); if (error) { toast('Task instructions could not be saved. Check task ownership or workspace permissions.', 'err'); return; } setTasks(prev => prev.map(x => x.id === editTask.id ? { ...x, instruction: editText.trim() } : x)); toast('Task instructions saved. Existing generated drafts are unchanged.'); setEditTask(null); }}>
          <Field label="Instruction"><textarea className="input min-h-[110px]" value={editText} onChange={e => setEditText(e.target.value)} required /></Field>
          <button className="btn-gold w-full py-3 text-sm">Save Instructions</button>
        </form>
      </Modal>
    </div>
  );
}
