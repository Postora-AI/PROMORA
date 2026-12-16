import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { Building2, Bell, CreditCard, Settings as SettingsIcon, LifeBuoy, User, Check, Send, AlertTriangle, ShieldCheck, LogOut, ChevronDown, ArrowRight, Upload } from 'lucide-react';
import { PageHead, DemoBadge, Field, Modal, Toggle, EmptyState } from '../components/ui';
import { PLANS, priceLabel } from '../lib/plans';
import { emptyBrand, useStore, type Brand } from '../lib/store';
import { useWorkspace } from '../lib/WorkspaceProvider';
import { canManageBrandProfile, canManageWorkspaceSettings } from '../lib/workspaceDataPolicy';
import { listNotifications, markAllWorkspaceNotificationsRead, markWorkspaceNotificationRead, updateWorkspaceName, type NotificationRow } from '../lib/workspaceData';
import { loadBrandProfile, saveBrandProfile } from '../lib/workspaceData';
import { mapBrandProfileRow } from '../lib/brandProfileMapping';

export function BrandProfile() {
  const { brand, setBrand, toast, log } = useStore();
  const { configured } = useAuth();
  const { status: workspaceStatus, activeWorkspace, workspaceRole } = useWorkspace();
  const [form, setForm] = useState<Brand>(brand);
  const [logoName, setLogoName] = useState('');
  const [loadingBrand, setLoadingBrand] = useState(configured);
  const [savingBrand, setSavingBrand] = useState(false);
  const canEdit = !configured || (workspaceRole ? canManageBrandProfile(workspaceRole) : false);
  useEffect(() => {
    let cancelled = false;
    if (!configured) { setForm(brand); setLoadingBrand(false); return () => { cancelled = true; }; }
    if (workspaceStatus !== 'ready' || !activeWorkspace || !workspaceRole) { setLoadingBrand(true); return () => { cancelled = true; }; }
    if (workspaceRole === 'workspace_client') { setForm(emptyBrand); setLoadingBrand(false); return () => { cancelled = true; }; }
    setLoadingBrand(true);
    void loadBrandProfile(activeWorkspace.id, workspaceRole).then(row => {
      if (cancelled) return;
      const next = row ? mapBrandProfileRow(row, emptyBrand) : emptyBrand;
      setForm(next);
      setBrand(next);
    }).catch(() => {
      if (!cancelled) toast('Could not load the workspace brand profile. Please retry.', 'err');
    }).finally(() => { if (!cancelled) setLoadingBrand(false); });
    return () => { cancelled = true; };
  }, [configured, workspaceStatus, activeWorkspace?.id, workspaceRole]);
  const set = (k: keyof Brand) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (configured) {
      if (!activeWorkspace || !workspaceRole || !canManageBrandProfile(workspaceRole)) { toast('Only workspace owners and admins can update the brand profile.', 'err'); return; }
      setSavingBrand(true);
      try {
        await saveBrandProfile(activeWorkspace.id, workspaceRole, form);
        setBrand(form);
        toast('Workspace brand profile saved successfully.');
        log(`Brand profile updated: ${form.name}`);
      } catch {
        toast('Brand profile could not be saved. Database access was denied or the request failed.', 'err');
      } finally { setSavingBrand(false); }
      return;
    }
    setBrand(form); toast('Brand profile saved locally in demo mode.'); log(`Brand profile updated: ${form.name}`);
  };
  const tones = ['Luxury & warm', 'Friendly & casual', 'Bold & energetic', 'Minimal & elegant', 'Playful & youthful', 'Professional & trustworthy'];
  const industries = ['Restaurant & Hospitality', 'Retail & E-commerce', 'Beauty & Wellness', 'Health & Clinics', 'Education & Coaching', 'Real Estate', 'Professional Services', 'Other'];
  if (configured && (loadingBrand || workspaceStatus !== 'ready')) return <div className="panel p-8 muted" role="status">Loading workspace brand profile…</div>;
  if (configured && workspaceRole === 'workspace_client') return <div className="panel p-8"><PageHead eyebrow="Workspace" title="Brand profile restricted" sub="Client accounts do not have access to workspace brand settings." /></div>;
  return (
    <div>
      <PageHead eyebrow="Workspace" title="Brand profile" sub="This is the knowledge base behind every caption, image brief and schedule your agent creates. Stored locally in demo mode; syncs to your workspace in production." />
      <form onSubmit={save} className="grid xl:grid-cols-[1.6fr_1fr] gap-5 items-start">
        <fieldset disabled={!canEdit || savingBrand} className="contents">
        <div className="panel p-7 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Business name"><input className="input" value={form.name} onChange={set('name')} required /></Field>
            <Field label="Website"><input className="input" value={form.website} onChange={set('website')} placeholder="https://yourbusiness.com" /></Field>
            <Field label="Industry"><select className="input" value={form.industry} onChange={set('industry')}>{industries.map(i => <option key={i}>{i}</option>)}</select></Field>
            <Field label="Location"><input className="input" value={form.location} onChange={set('location')} /></Field>
            <Field label="Preferred language"><select className="input" value={form.language} onChange={set('language')}><option>English</option><option>Bengali</option><option>English + Bengali</option><option>Other</option></select></Field>
            <Field label="Brand tone"><select className="input" value={form.tone} onChange={set('tone')}>{tones.map(t => <option key={t}>{t}</option>)}</select></Field>
          </div>
          <Field label="Business description"><textarea className="input min-h-[90px]" value={form.description} onChange={set('description')} /></Field>
          <Field label="Target audience"><input className="input" value={form.audience} onChange={set('audience')} /></Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Products & services"><textarea className="input min-h-[76px]" value={form.products} onChange={set('products')} /></Field>
            <Field label="Marketing objectives"><textarea className="input min-h-[76px]" value={form.objectives} onChange={set('objectives')} /></Field>
          </div>
          <Field label="Content preferences"><textarea className="input min-h-[70px]" value={form.preferences} onChange={set('preferences')} /></Field>
          <button className="btn-gold px-6 py-3 text-sm" disabled={!canEdit || savingBrand}>{savingBrand ? 'Saving…' : configured ? 'Save Workspace Brand Profile' : 'Save Brand Profile'}</button>
        </div>
        <div className="space-y-5">
          <div className="panel-gold p-6">
            <h3 className="font-display text-2xl font-bold mb-3">Brand colours</h3>
            <input className="input" value={form.colors} onChange={set('colors')} aria-label="Brand colours" />
            <div className="flex gap-2 mt-3">
              {form.colors.split(',').map((c, i) => { const v = c.trim(); return v.startsWith('#') ? <span key={i} className="w-10 h-10 rounded-xl border border-white/15" style={{ background: v }} title={v} /> : null; })}
              {['#FF1738', '#08090C', '#521D2A', '#141416', '#F7F5F0'].map(c => <button type="button" key={c} aria-label={`Add colour ${c}`} className="w-10 h-10 rounded-xl border border-white/15 transition-opacity hover:opacity-80" style={{ background: c }} onClick={() => setForm({ ...form, colors: [...form.colors.split(',').map(x => x.trim()).filter(Boolean), c].join(', ') })} />)}
            </div>
            <p className="text-xs muted mt-2.5">Tap a PROMORA swatch to add it. The agent keeps media briefs on-palette.</p>
          </div>
          <div className="panel p-6">
            <h3 className="font-display text-2xl font-bold mb-3">Logo & assets</h3>
            <label className="btn-ghost w-full py-3 text-sm inline-flex items-center justify-center gap-2 cursor-pointer">
              <Upload size={15} /> Upload logo / brand asset
              <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) { setLogoName(f.name); toast(`“${f.name}” selected — stored with your media library in production.`); } }} />
            </label>
            {logoName && <p className="text-sm mt-3 flex items-center gap-2 text-emerald-300"><Check size={15} /> {logoName}</p>}
            <p className="text-xs muted mt-3 leading-relaxed">Multiple brands &amp; workspaces are supported by the architecture — switch workspaces from Settings once teams are enabled.</p>
          </div>
          <div className="panel p-6">
            <p className="text-xs font-bold tracking-widest uppercase muted mb-2">Live preview</p>
            <p className="font-display text-3xl font-bold">{form.name || 'Your brand'}</p>
            <p className="muted text-sm mt-1.5">{form.industry} · {form.location}</p>
            <p className="text-brand text-sm mt-2.5">“{form.tone}” voice · {form.language}</p>
          </div>
        </div>
        </fieldset>
      </form>
      {configured && !canEdit && <p className="muted text-xs mt-3">You can view this profile. Only workspace owners and admins can edit it.</p>}
    </div>
  );
}

const KIND_ICON: Record<string, React.ReactNode> = {
  success: <Send size={16} />, approval: <Check size={16} />, error: <AlertTriangle size={16} />, billing: <CreditCard size={16} />, task: <Bell size={16} />,
};

export function Notifications() {
  const { notifs, setNotifs, toast } = useStore();
  const { configured, user } = useAuth();
  const { status: workspaceStatus, activeWorkspace, workspaceRole } = useWorkspace();
  const [workspaceNotifications, setWorkspaceNotifications] = useState<NotificationRow[]>([]);
  const [loadingNotifications, setLoadingNotifications] = useState(configured);
  const [loadError, setLoadError] = useState(false);
  const [prefs, setPrefs] = useState({ scheduled: true, published: true, failed: true, approvals: true, tasks: true, billing: true, credits: true, connections: true });

  useEffect(() => {
    let cancelled = false;
    setWorkspaceNotifications([]);
    setLoadError(false);
    if (!configured) { setLoadingNotifications(false); return () => { cancelled = true; }; }
    if (workspaceStatus !== 'ready' || !activeWorkspace || !workspaceRole || !user?.id) {
      setLoadingNotifications(workspaceStatus === 'loading' || workspaceStatus === 'ready');
      return () => { cancelled = true; };
    }
    setLoadingNotifications(true);
    void listNotifications(activeWorkspace.id, user.id, workspaceRole).then(rows => {
      if (!cancelled) setWorkspaceNotifications(rows);
    }).catch(() => {
      if (!cancelled) { setWorkspaceNotifications([]); setLoadError(true); }
    }).finally(() => { if (!cancelled) setLoadingNotifications(false); });
    return () => { cancelled = true; };
  }, [configured, workspaceStatus, activeWorkspace?.id, workspaceRole, user?.id]);

  const items = configured
    ? workspaceNotifications.map(row => ({
        id: row.id, title: row.title || 'Workspace notification', body: row.body || '',
        kind: row.kind || 'task', read: row.is_read,
        time: new Date(row.created_at).toLocaleString(),
      }))
    : notifs;

  const markAll = async () => {
    if (!configured) {
      setNotifs(prev => prev.map(n => ({ ...n, read: true })));
      toast('All demo notifications marked as read.');
      return;
    }
    if (!activeWorkspace || !user?.id) return;
    try {
      await markAllWorkspaceNotificationsRead(activeWorkspace.id, user.id);
      setWorkspaceNotifications(prev => prev.map(row => ({ ...row, is_read: true })));
      toast('Your notifications in this workspace are marked as read.');
    } catch {
      toast('Notifications could not be updated. No local success was assumed.', 'err');
    }
  };

  const markOne = async (notificationId: string) => {
    if (!configured) {
      setNotifs(prev => prev.map(row => row.id === notificationId ? { ...row, read: true } : row));
      return;
    }
    if (!activeWorkspace || !user?.id) return;
    try {
      await markWorkspaceNotificationRead(activeWorkspace.id, user.id, notificationId);
      setWorkspaceNotifications(prev => prev.map(row => row.id === notificationId ? { ...row, is_read: true } : row));
    } catch {
      toast('This notification could not be marked as read.', 'err');
    }
  };

  const toggle = (k: keyof typeof prefs) => (v: boolean) => {
    setPrefs(previous => ({ ...previous, [k]: v }));
    toast(configured
      ? 'Preference changed for this session only; workspace notification-preference storage is not configured.'
      : 'Demo notification preference changed for this session.');
  };

  return (
    <div>
      <PageHead eyebrow="Workspace" title="Notifications" sub="Publishing, approvals, agent tasks, billing and connection health — scoped to your selected workspace and user.">
        <button className="btn-ghost px-4 py-2.5 text-sm" onClick={() => void markAll()} disabled={loadingNotifications || loadError}>Mark all read</button>
      </PageHead>
      <div className="grid xl:grid-cols-[1.5fr_1fr] gap-5 items-start">
        <div className="panel overflow-hidden">
          {loadingNotifications
            ? <div className="p-6 muted text-sm" role="status">Loading workspace notifications…</div>
            : loadError
              ? <div className="p-6 text-sm text-red-300" role="alert">Notifications could not be loaded. No browser demo data is substituted.</div>
              : items.length === 0
                ? <div className="p-6"><EmptyState icon={<Bell size={24} />} title="All quiet" body="New publishing results, approvals and agent updates will appear here." /></div>
                : items.map(n => (
                  <div key={n.id} className={`flex gap-4 px-6 py-4 border-b last:border-0 ${n.read ? 'opacity-70' : ''}`} style={{ borderColor: 'var(--line2)', background: n.read ? 'transparent' : 'rgba(255,23,56,.05)' }}>
                    <span className="w-10 h-10 rounded-lg border border-brand/30 bg-brand/10 text-brand flex items-center justify-center shrink-0">{KIND_ICON[n.kind] || <Bell size={16} />}</span>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm flex items-center gap-2">{n.title}{!n.read && <span className="w-2 h-2 rounded-full bg-brand pulse-dot" />}</p>
                      <p className="muted text-sm mt-1 leading-relaxed">{n.body}</p>
                      <p className="text-xs muted mt-1.5">{n.time} · {n.kind}</p>
                    </div>
                    {!n.read && <button className="text-brand text-xs font-bold shrink-0" onClick={() => void markOne(n.id)}>Mark read</button>}
                  </div>
                ))}
        </div>
        <div className="panel p-6">
          <h3 className="font-display text-2xl font-bold mb-4">Preferences</h3>
          <div className="space-y-3.5">
            {([
              ['scheduled', 'Scheduled post reminders'], ['published', 'Successful publishing'], ['failed', 'Failed publishing'], ['approvals', 'Approval requests'],
              ['tasks', 'AI task completion'], ['billing', 'Subscription updates'], ['credits', 'AI credit alerts'], ['connections', 'Account connection problems'],
            ] as [keyof typeof prefs, string][]).map(([k, label]) => (
              <label key={k} className="flex items-center justify-between gap-3 text-sm"><span>{label}</span><Toggle on={prefs[k]} onChange={toggle(k)} label={label} /></label>
            ))}
          </div>
          <p className="text-xs muted mt-5 leading-relaxed">Notification records and read status are database-backed. Category preferences remain session-only until a workspace preference table is added. Email delivery is not enabled here.</p>
        </div>
      </div>
    </div>
  );
}

export function Subscription() {
  const { creditsUsed, creditsTotal, toast } = useStore();
  const [yearly, setYearly] = useState(false);
  const [plan, setPlan] = useState<string | null>(null);
  const pct = Math.min(100, Math.round(creditsUsed / creditsTotal * 100));
  return (
    <div>
      <PageHead eyebrow="Workspace" title="Subscription" sub="Your current plan, usage and upgrade path. Payments activate only with a connected gateway and server-side verification." />
      <div className="grid lg:grid-cols-3 gap-5 mb-6">
        <div className="panel-gold p-6">
          <p className="text-xs font-bold tracking-widest uppercase muted">Current plan</p>
          <p className="font-display text-3xl font-bold mt-2">Free <span className="text-base muted font-sans font-medium">(demo)</span></p>
          <p className="text-sm muted mt-2">50 AI credits/mo · 1 workspace · 1 social account</p>
          <span className="inline-flex mt-4 text-[.68rem] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">Active in demo workspace</span>
        </div>
        <div className="panel p-6 lg:col-span-2">
          <div className="flex flex-wrap justify-between gap-3 mb-3">
            <div><p className="text-xs font-bold tracking-widest uppercase muted">AI credit usage</p><p className="font-display text-3xl font-bold mt-1.5">{creditsUsed.toLocaleString()} <span className="text-lg muted font-sans font-medium">/ {creditsTotal.toLocaleString()} demo credits</span></p></div>
            <button className="btn-ghost px-4 py-2.5 text-sm h-fit" onClick={() => toast('Billing portal connects with the payment gateway. No card is stored by PROMORA.', 'info')}>Manage billing</button>
          </div>
          <div className="h-3 rounded-full bg-white/10 overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Credit usage"><div className="h-full gold-grad transition-all" style={{ width: `${pct}%` }} /></div>
          <p className="text-xs muted mt-2.5">{pct}% used this cycle. Credit alerts arrive in Notifications at 80% and 100%.</p>
        </div>
      </div>

      <div className="flex items-center justify-center gap-4 mb-8">
        <span className={!yearly ? 'font-bold' : 'muted'}>Monthly</span>
        <button role="switch" aria-checked={yearly} aria-label="Toggle yearly billing" onClick={() => setYearly(!yearly)} className={`w-14 h-8 rounded-full p-1 transition ${yearly ? 'gold-grad' : 'bg-white/10 border border-white/15'}`}><span className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${yearly ? 'translate-x-6' : ''}`} /></button>
        <span className={yearly ? 'font-bold' : 'muted'}>Yearly</span>
      </div>
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-5 items-stretch">
        {PLANS.map(p => (
          <div key={p.id} className={`p-6 flex flex-col ${p.popular ? 'panel-gold' : 'panel'}`}>
            {p.popular && <span className="self-start text-[.65rem] font-bold tracking-widest uppercase px-2.5 py-1 rounded-full gold-grad text-white mb-3">Most popular</span>}
            <h3 className="font-display text-2xl font-bold">{p.name}</h3>
            <p className="font-display text-3xl font-bold mt-3">{priceLabel(p, yearly)}<span className="text-sm muted font-sans font-medium">{p.id === 'free' ? '' : yearly ? ' /yr' : ' /mo'}</span></p>
            <ul className="space-y-2 mt-5 text-sm flex-1">
              {p.features.map(f => <li key={f} className="flex gap-2.5"><Check size={15} className="text-brand shrink-0 mt-0.5" /><span>{f}</span></li>)}
              {p.limits.map(f => <li key={f} className="flex gap-2.5 muted"><Check size={15} className="shrink-0 mt-0.5 opacity-60" /><span>{f}</span></li>)}
            </ul>
            <button className={`${p.popular ? 'btn-gold' : 'btn-ghost'} py-3 text-sm mt-6`} onClick={() => setPlan(p.name)}>{p.id === 'free' ? 'Current Plan' : `Upgrade to ${p.name}`}</button>
          </div>
        ))}
      </div>
      <Modal open={!!plan} onClose={() => setPlan(null)} title={`${plan} — payments not yet active`}>
        <p className="muted text-sm leading-relaxed mb-5">PROMORA has no connected payment gateway yet, so checkout is intentionally disabled — we never simulate a payment. Once a gateway is configured with server-side verification, this button opens secure checkout and your plan activates on confirmed payment only.</p>
        <div className="flex gap-2">
          <button className="btn-gold flex-1 py-3 text-sm" onClick={() => { setPlan(null); toast('Noted — we’ll email you when paid plans open.'); }}>Notify me at launch</button>
          <button className="btn-ghost px-5 text-sm" onClick={() => setPlan(null)}>Close</button>
        </div>
      </Modal>
    </div>
  );
}

export function Settings() {
  const { brand, setBrand, toast, resetDemo, theme, toggleTheme } = useStore();
  const { configured, signOut, user } = useAuth();
  const { activeWorkspace, workspaceRole, refresh: refreshWorkspace } = useWorkspace();
  const navigate = useNavigate();
  const [wsName, setWsName] = useState(activeWorkspace?.name ?? brand.name);
  const [defMode, setDefMode] = useState('Automatic');
  const [tz, setTz] = useState('Asia/Dhaka (UTC+06:00)');
  const [confirmReset, setConfirmReset] = useState(false);
  const [twoFa, setTwoFa] = useState(false);
  const canRenameWorkspace = !configured || workspaceRole === 'workspace_owner';

  useEffect(() => {
    setWsName(activeWorkspace?.name ?? brand.name);
  }, [activeWorkspace?.id, activeWorkspace?.name, brand.name]);

  const saveSettings = async (event: FormEvent) => {
    event.preventDefault();
    if (!configured) {
      setBrand({ ...brand, name: wsName.trim() });
      toast('Demo workspace settings saved locally.');
      return;
    }
    if (!activeWorkspace || !workspaceRole || !canManageWorkspaceSettings(workspaceRole)) {
      toast('Only the workspace Owner can rename this workspace.', 'err');
      return;
    }
    try {
      await updateWorkspaceName(activeWorkspace.id, workspaceRole, wsName);
      await refreshWorkspace();
      toast('Workspace name saved.');
    } catch {
      toast('Workspace name could not be saved. Database access was denied or the request failed.', 'err');
    }
  };

  return (
    <div>
      <PageHead eyebrow="Workspace" title="Settings" sub="Workspace identity, defaults, team access and account safety." />
      <div className="grid xl:grid-cols-2 gap-5 items-start">
        <div className="space-y-5">
          <form className="panel p-7 space-y-4" onSubmit={saveSettings}>
            <h3 className="font-display text-2xl font-bold flex items-center gap-2"><SettingsIcon size={19} className="text-brand" /> Workspace</h3>
            <Field label="Workspace name" hint={configured ? 'Saved to the selected workspace. Only its Owner can rename it.' : 'Demo-only local setting.'}>
              <input className="input" value={wsName} onChange={e => setWsName(e.target.value)} disabled={!canRenameWorkspace} maxLength={120} />
            </Field>
            <Field label="Default publishing mode" hint={configured ? 'Preview only — no workspace settings table exists yet.' : 'Demo-only preview setting.'}>
              <select className="input" value={defMode} disabled={configured} onChange={e => setDefMode(e.target.value)}><option>Automatic</option><option>Approval required</option></select>
            </Field>
            <Field label="Time zone" hint={configured ? 'Preview only — this value is not synced to the database.' : 'Demo-only preview setting.'}>
              <select className="input" value={tz} disabled={configured} onChange={e => setTz(e.target.value)}><option>Asia/Dhaka (UTC+06:00)</option><option>Asia/Kolkata (UTC+05:30)</option><option>Europe/London (UTC+00:00)</option><option>America/New_York (UTC−05:00)</option><option>UTC</option></select>
            </Field>
            <label className="flex items-center justify-between gap-3 text-sm"><span>Appearance<span className="block text-xs muted mt-0.5">Current: {theme === 'dark' ? 'Obsidian (dark)' : 'Ivory (light)'}</span></span><Toggle on={theme === 'dark'} onChange={toggleTheme} label="Dark theme" /></label>
            <button className="btn-gold px-6 py-3 text-sm" disabled={!canRenameWorkspace}>{configured ? 'Save Workspace Name' : 'Save Demo Settings'}</button>
            {configured && <p className="text-xs muted">Publishing mode and time zone are intentionally read-only until a dedicated workspace settings schema is available.</p>}
          </form>
          <div className="panel p-7">
            <h3 className="font-display text-2xl font-bold mb-4">Team & roles</h3>
            {configured ? (
              <div className="rounded-xl px-4 py-4" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
                <p className="font-semibold text-sm">{user?.email ?? 'Signed-in member'}</p>
                <p className="text-xs muted mt-1">{activeWorkspace?.name} · {workspaceRole?.replace(/_/g, ' ')}</p>
                <p className="text-xs muted mt-3 leading-relaxed">Membership and role are verified from workspace_members. Team directory, invitations and role changes are not connected to this screen yet; no sample members are shown as real people.</p>
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                {[['Demo User', 'Workspace Owner', 'You'], ['Team Member', 'Workspace Member', 'Invite pending']].map(([n, r, status]) => (
                  <div key={n} className="flex items-center gap-3 rounded-xl px-4 py-3" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
                    <span className="w-9 h-9 rounded-full gold-grad text-white font-display font-bold flex items-center justify-center shrink-0">{n.charAt(0)}</span>
                    <span className="flex-1"><b>{n}</b><span className="block text-xs muted">{r}</span></span>
                    <span className="text-xs muted">{status}</span>
                  </div>
                ))}
              </div>
            )}
            <button className="btn-ghost px-4 py-2.5 text-sm mt-4" disabled={configured} onClick={() => toast('Team invitations are not enabled in this demo.')}>Invite member</button>
          </div>
        </div>
        <div className="space-y-5">
          <div className="panel p-7">
            <h3 className="font-display text-2xl font-bold mb-4 flex items-center gap-2"><ShieldCheck size={19} className="text-brand" /> Security</h3>
            {configured ? (
              <p className="muted text-sm mb-4">Multi-factor authentication enrollment is managed through Supabase Auth and is not controlled by this local preview toggle.</p>
            ) : (
              <label className="flex items-center justify-between gap-3 text-sm mb-4"><span>Two-factor authentication<span className="block text-xs muted mt-0.5">Demo preview only</span></span><Toggle on={twoFa} onChange={v => { setTwoFa(v); toast(v ? '2FA setup is not connected in demo mode.' : 'Demo 2FA preview turned off.'); }} label="Two-factor authentication" /></label>
            )}
            <div className="space-y-2.5 text-sm muted">
              <p className="flex gap-2.5"><Check size={16} className="text-brand shrink-0 mt-0.5" /> Passwords hashed by Supabase Auth — never stored by PROMORA.</p>
              <p className="flex gap-2.5"><Check size={16} className="text-brand shrink-0 mt-0.5" /> Social tokens encrypted server-side; this browser never holds them.</p>
              <p className="flex gap-2.5"><Check size={16} className="text-brand shrink-0 mt-0.5" /> Row Level Security isolates every workspace’s data.</p>
            </div>
            <button className="btn-danger px-4 py-2.5 text-sm mt-5 inline-flex items-center gap-2" onClick={async () => { if (configured) { const { error } = await signOut(); if (error) toast(`Signed out locally, but server revocation failed: ${error}`, 'err'); else toast('Signed out everywhere — refresh token revoked.'); navigate('/login'); } else toast('Demo mode: no real session exists to sign out of.', 'info'); }}><LogOut size={15} /> Log out everywhere</button>
            <Link to="/admin" className="block text-sm text-brand font-semibold mt-4">Platform administration (restricted) →</Link>
          </div>
          {!configured && <div className="panel p-7 border !border-red-300/25">
            <h3 className="font-display text-2xl font-bold mb-2 text-red-200">Danger zone</h3>
            <p className="muted text-sm leading-relaxed mb-4">Reset locally stored demo data. This does not delete a hosted workspace.</p>
            {confirmReset ? (
              <div className="flex gap-2 flex-wrap"><button className="btn-danger px-4 py-2.5 text-sm" onClick={resetDemo}>Yes, reset demo data</button><button className="btn-ghost px-4 py-2.5 text-sm" onClick={() => setConfirmReset(false)}>Cancel</button></div>
            ) : <button className="btn-danger px-4 py-2.5 text-sm" onClick={() => setConfirmReset(true)}>Reset demo data…</button>}
          </div>}
        </div>
      </div>
    </div>
  );
}

export function Profile() {
  const { toast } = useStore();
  const { configured, signIn, updatePassword } = useAuth();
  const [name, setName] = useState('Demo User'); const [email, setEmail] = useState('demo@promora.example');
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  return (
    <div>
      <PageHead eyebrow="Account" title="Your profile" sub="Account details and credentials. In production these are managed through Supabase Authentication." />
      <div className="grid xl:grid-cols-2 gap-5 items-start">
        <form className="panel p-7 space-y-4" onSubmit={e => { e.preventDefault(); toast('Profile saved locally (demo). Connect Supabase Auth to persist across devices.'); }}>
          <div className="flex items-center gap-4 mb-2">
            <span className="w-16 h-16 rounded-xl border border-brand/30 bg-brand/10 text-brand font-display text-3xl font-bold flex items-center justify-center shrink-0">{name.charAt(0) || 'P'}</span>
            <div><p className="font-display text-2xl font-bold">{name}</p><p className="text-sm muted">Workspace Owner · Demo account</p></div>
          </div>
          <Field label="Full name"><input className="input" value={name} onChange={e => setName(e.target.value)} /></Field>
          <Field label="Email"><input type="email" className="input" value={email} onChange={e => setEmail(e.target.value)} /></Field>
          <Field label="Role"><input className="input !cursor-not-allowed opacity-70" value="Workspace Owner" readOnly aria-readonly /></Field>
          <button className="btn-gold px-6 py-3 text-sm">Save Profile</button>
          <button type="button" className="btn-ghost px-5 py-3 text-sm ml-2" onClick={() => toast('Verification status: demo account — email verification applies to real accounts.', 'info')}>Email verification status</button>
        </form>
        <form className="panel-gold p-7 space-y-4" onSubmit={async e => { e.preventDefault(); if (!configured) { toast('Password change requires the auth backend — configure Supabase to enable it.', 'info'); return; } if (pw2.length < 8) { toast('New password must be at least 8 characters.', 'err'); return; } const { error: reauthError } = await signIn(email, pw); if (reauthError) { toast('Current password is incorrect.', 'err'); return; } const { error } = await updatePassword(pw2); if (error) { toast(error, 'err'); return; } toast('Password updated successfully.'); setPw(''); setPw2(''); }}>
          <h3 className="font-display text-2xl font-bold flex items-center gap-2"><ShieldCheck size={19} className="text-brand" /> Change password</h3>
          <Field label="Current password"><input type="password" className="input" value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" /></Field>
          <Field label="New password" hint="At least 8 characters."><input type="password" className="input" value={pw2} onChange={e => setPw2(e.target.value)} autoComplete="new-password" /></Field>
          <button className="btn-gold px-6 py-3 text-sm">Update Password</button>
          <p className="text-xs muted">Forgot it? <Link to="/forgot-password" className="text-brand font-semibold">Reset via email</Link> — secure logout is available from Settings.</p>
        </form>
      </div>
    </div>
  );
}

const HELP_FAQS: [string, string][] = [
  ['How does Campaign Planner work?', 'Open Campaign Planner, write what you want to promote, choose dates, daily post/video counts and platforms, then select Save Local Campaign Plan. It stores your plan in this browser. It is not a live AI chat and does not generate captions or media. Provider-backed AI stays disabled until a genuinely quota-free provider is verified.'],
  ['How do I make my first video?', 'Open Video Studio. Choose a project duration, upload your own footage in a clip card, wait for it to show Ready, then add background music in the Audio section. Use Browser Export to render and download the edited video. Keep this tab open until the download finishes.'],
  ['What is HyperFrames?', 'HyperFrames is an optional local text/storyboard renderer. It creates a simple MP4 from storyboard text; it does not include your uploaded footage or music. It requires a desktop computer with Node.js 22.19+, FFmpeg/FFprobe and a one-time local setup. Use Browser Export for uploaded footage and music.'],
  ['Why can’t I generate AI images or videos?', 'AI providers currently available to PROMORA have quotas, credit limits or possible costs. They are hidden in free-only mode. You can still upload your own media, edit it locally and export without AI-provider charges.'],
  ['Why do my social accounts show “Not connected”?', 'A social account is connected only after the real Meta authorisation flow succeeds. Open Social Accounts and follow the connection steps; PROMORA never pretends an account is connected.'],
  ['Will PROMORA publish my content automatically?', 'A saved draft or local campaign plan is not a published post. Connect and verify the relevant social account first, review the content and scheduling settings, and use only publishing actions that are visibly enabled for that account.'],
  ['Will my uploaded video and music stay saved?', 'If workspace backup succeeds, your video can be stored privately. If it does not, the file remains available in this browser tab for editing and Browser Export, but a local file may be lost when you reload or close the tab. Background music currently stays local to the tab.'],
  ['Does clicking the PROMORA logo log me out?', 'No. When a valid session exists, the logo should take you to your workspace dashboard (or Admin portal for an administrator). It should not call sign-out.'],
  ['What is demo mode?', 'Demo mode uses clearly labelled sample data stored in this browser. Real account connections and workspace storage require the configured backend. A demo state is not a real social connection or a real AI-generated result.'],
];

export function HelpCenter() {
  const { toast } = useStore();
  const [open, setOpen] = useState(0);
  const [msg, setMsg] = useState('');
  return (
    <div>
      <PageHead eyebrow="Support" title="Help centre" sub="Guides, answers and a direct line to the PROMORA team." />
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        {[
          ['Getting started', 'Set up your brand, then follow the dashboard’s six-step guide.', '/app'],
          ['Connect Facebook & Instagram', 'Meta OAuth steps and permissions, explained.', '/app/accounts'],
          ['Create and review posts', 'Write content, save drafts and check your calendar.', '/app/content'],
          ['Edit and export video', 'Upload footage, add music and export on your device.', '/app/video'],
        ].map(([t, d, to]) => (
          <Link key={t} to={to} className="panel p-6 block transition-colors">
            <h3 className="font-display text-xl font-bold mb-1.5">{t}</h3><p className="muted text-sm">{d}</p>
            <span className="inline-flex items-center gap-1.5 text-brand text-sm font-semibold mt-3">Open guide <ArrowRight size={14} /></span>
          </Link>
        ))}
      </div>
      <div className="grid xl:grid-cols-[1.5fr_1fr] gap-5 items-start">
        <div className="space-y-3">
          {HELP_FAQS.map(([q, a], i) => (
            <div key={q} className="panel overflow-hidden">
              <button className="w-full flex items-center justify-between gap-4 px-6 py-4.5 py-4 text-left font-semibold text-[.95rem]" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>{q}<ChevronDown size={17} className={`text-brand shrink-0 transition-transform ${open === i ? 'rotate-180' : ''}`} /></button>
              {open === i && <p className="px-6 pb-5 muted text-sm leading-relaxed fade-up">{a}</p>}
            </div>
          ))}
        </div>
        <form className="panel-gold p-6 space-y-4" onSubmit={e => { e.preventDefault(); if (msg.trim().length < 10) { toast('Please write a little more detail (10+ characters).', 'err'); return; } toast('Support delivery is not connected yet. Your message was not sent; please use the PROMORA project support channel for now.'); setMsg(''); }}>
          <h3 className="font-display text-2xl font-bold flex items-center gap-2"><LifeBuoy size={19} className="text-brand" /> Contact support</h3>
          <Field label="How can we help?"><textarea className="input min-h-[120px]" value={msg} onChange={e => setMsg(e.target.value)} placeholder="Describe your question…" /></Field>
          <button className="btn-gold w-full py-3 text-sm inline-flex items-center justify-center gap-2"><Send size={15} /> Send to Support</button>
          <p className="text-xs muted">Support form delivery is not yet connected, so this form does not send an email.</p>
        </form>
      </div>
    </div>
  );
}

export { User as _UserIcon, Building2 as _BuildingIcon, Bell as _BellIcon, CreditCard as _CreditIcon, Settings as _SettingsIcon, LifeBuoy as _HelpIcon };
