import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { Building2, Bell, CreditCard, Settings as SettingsIcon, LifeBuoy, User, Check, Send, AlertTriangle, ShieldCheck, LogOut, ChevronDown, ArrowRight, Upload } from 'lucide-react';
import { PageHead, DemoBadge, Field, Modal, Toggle, EmptyState } from '../components/ui';
import { PLANS, priceLabel } from '../lib/plans';
import { useStore, type Brand } from '../lib/store';

export function BrandProfile() {
  const { brand, setBrand, toast, log, workspaceId } = useStore();
  const { configured, user } = useAuth();
  const [form, setForm] = useState<Brand>(brand);
  const [logoName, setLogoName] = useState('');
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [canManageProfile, setCanManageProfile] = useState(false);
  useEffect(() => {
    let active = true;
    const loadProfile = async () => {
      if (!configured || !supabase || !user || !workspaceId) {
        setCanManageProfile(false);
        setLoadingProfile(false);
        return;
      }
      setLoadingProfile(true);
      const { data: membership, error: membershipError } = await supabase
        .from('workspace_members')
        .select('role')
        .eq('workspace_id', workspaceId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (!active) return;
      if (membershipError || !membership) {
        setCanManageProfile(false);
        setLoadingProfile(false);
        toast('Workspace membership could not be verified. Brand profile remains read-only.', 'err');
        return;
      }
      const canManage = ['workspace_owner', 'workspace_admin'].includes(membership.role);
      setCanManageProfile(canManage);
      const { data, error } = await supabase
        .from('brand_profiles')
        .select('business_name,website,industry,description,target_audience,location,preferred_language,brand_tone,brand_colors,products_services,marketing_objectives,content_preferences')
        .eq('workspace_id', workspaceId)
        .maybeSingle();
      if (!active) return;
      if (error) {
        toast('Brand profile could not be loaded from this workspace.', 'err');
      } else if (data) {
        const savedBrand: Brand = {
          name: data.business_name ?? '',
          website: data.website ?? '',
          industry: data.industry ?? 'Other',
          description: data.description ?? '',
          audience: data.target_audience ?? '',
          location: data.location ?? '',
          language: data.preferred_language ?? 'English',
          tone: data.brand_tone ?? 'Luxury & warm',
          colors: data.brand_colors ?? '#C9A961, #08090C',
          products: data.products_services ?? '',
          objectives: data.marketing_objectives ?? '',
          preferences: data.content_preferences ?? '',
        };
        setForm(savedBrand);
        setBrand(savedBrand);
      }
      setLoadingProfile(false);
    };
    void loadProfile();
    return () => { active = false; };
  }, [configured, user?.id, workspaceId, toast]);
  const set = (k: keyof Brand) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm(current => ({ ...current, [k]: e.target.value }));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (configured && supabase && user && workspaceId) {
      if (!canManageProfile) {
        toast('Only Workspace Owners and Admins can change brand settings.', 'err');
        return;
      }
      setSavingProfile(true);
      const { error } = await supabase.from('brand_profiles').upsert({
        workspace_id: workspaceId,
        business_name: form.name.trim(),
        website: form.website.trim() || null,
        industry: form.industry,
        description: form.description,
        target_audience: form.audience,
        location: form.location,
        preferred_language: form.language,
        brand_tone: form.tone,
        brand_colors: form.colors,
        products_services: form.products,
        marketing_objectives: form.objectives,
        content_preferences: form.preferences,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'workspace_id' });
      setSavingProfile(false);
      if (error) {
        toast('Brand profile was not saved. Check workspace permissions and database access.', 'err');
        return;
      }
      setBrand(form);
      toast('Brand profile saved to this workspace.');
      log(`Workspace brand profile updated: ${form.name}`);
      return;
    }
    setBrand(form);
    toast('Brand profile saved locally in demo mode.');
    log(`Demo brand profile updated: ${form.name}`);
  };
  const tones = ['Luxury & warm', 'Friendly & casual', 'Bold & energetic', 'Minimal & elegant', 'Playful & youthful', 'Professional & trustworthy'];
  const industries = ['Restaurant & Hospitality', 'Retail & E-commerce', 'Beauty & Wellness', 'Health & Clinics', 'Education & Coaching', 'Real Estate', 'Professional Services', 'Other'];
  return (
    <div>
      <PageHead eyebrow="Workspace" title="Brand profile" sub={configured ? "Brand knowledge is stored in the active workspace. Owners and Admins can edit it; Members have read-only access." : "This is your local demo brand profile. Connect a Supabase workspace to save it across sessions and team members."} />
      <form onSubmit={save} className="grid xl:grid-cols-[1.6fr_1fr] gap-5 items-start">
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
          <button className="btn-gold px-6 py-3 text-sm" disabled={loadingProfile || savingProfile || (configured && !canManageProfile)}>{loadingProfile ? 'Loading workspace…' : savingProfile ? 'Saving…' : configured && !canManageProfile ? 'Owner/Admin access required' : 'Save Brand Profile'}</button>
        </div>
        <div className="space-y-5">
          <div className="panel-gold p-6">
            <h3 className="font-display text-2xl font-bold mb-3">Brand colours</h3>
            <input className="input" value={form.colors} onChange={set('colors')} aria-label="Brand colours" />
            <div className="flex gap-2 mt-3">
              {form.colors.split(',').map((c, i) => { const v = c.trim(); return v.startsWith('#') ? <span key={i} className="w-10 h-10 rounded-xl border border-white/15" style={{ background: v }} title={v} /> : null; })}
              {['#C9A961', '#08090C', '#521D2A', '#101D36', '#F7F5F0'].map(c => <button type="button" key={c} aria-label={`Add colour ${c}`} className="w-10 h-10 rounded-xl border border-white/15 transition-opacity hover:opacity-80" style={{ background: c }} onClick={() => setForm({ ...form, colors: [...form.colors.split(',').map(x => x.trim()).filter(Boolean), c].join(', ') })} />)}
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
            <p className="text-gold text-sm mt-2.5">“{form.tone}” voice · {form.language}</p>
          </div>
        </div>
      </form>
    </div>
  );
}

const KIND_ICON: Record<string, React.ReactNode> = {
  success: <Send size={16} />, approval: <Check size={16} />, error: <AlertTriangle size={16} />, billing: <CreditCard size={16} />, task: <Bell size={16} />,
};

export function Notifications() {
  const { notifs, setNotifs, toast } = useStore();
  const [prefs, setPrefs] = useState({ scheduled: true, published: true, failed: true, approvals: true, tasks: true, billing: true, credits: true, connections: true });
  const markAll = () => { setNotifs(prev => prev.map(n => ({ ...n, read: true }))); toast('All notifications marked as read.'); };
  const toggle = (k: keyof typeof prefs) => (v: boolean) => { setPrefs(p => ({ ...p, [k]: v })); toast('Notification preference saved.'); };
  return (
    <div>
      <PageHead eyebrow="Workspace" title="Notifications" sub="Publishing, approvals, agent tasks, billing and connection health — all in one centre.">
        <button className="btn-ghost px-4 py-2.5 text-sm" onClick={markAll}>Mark all read</button>
      </PageHead>
      <div className="grid xl:grid-cols-[1.5fr_1fr] gap-5 items-start">
        <div className="panel overflow-hidden">
          {notifs.length === 0
            ? <div className="p-6"><EmptyState icon={<Bell size={24} />} title="All quiet" body="New publishing results, approvals and agent updates will appear here." /></div>
            : notifs.map(n => (
              <div key={n.id} className={`flex gap-4 px-6 py-4.5 py-4 border-b last:border-0 ${n.read ? 'opacity-70' : ''}`} style={{ borderColor: 'var(--line2)', background: n.read ? 'transparent' : 'rgba(201,169,97,.05)' }}>
                <span className="w-10 h-10 rounded-lg border border-gold/30 bg-gold/10 text-gold flex items-center justify-center shrink-0">{KIND_ICON[n.kind] || <Bell size={16} />}</span>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm flex items-center gap-2">{n.title}{!n.read && <span className="w-2 h-2 rounded-full bg-gold pulse-dot" />}</p>
                  <p className="muted text-sm mt-1 leading-relaxed">{n.body}</p>
                  <p className="text-xs muted mt-1.5">{n.time} · {n.kind}</p>
                </div>
                {!n.read && <button className="text-gold text-xs font-bold shrink-0" onClick={() => setNotifs(prev => prev.map(x => x.id === n.id ? { ...x, read: true } : x))}>Mark read</button>}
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
          <p className="text-xs muted mt-5 leading-relaxed">Email delivery of these events activates with your mail service; in-app notifications work in demo mode.</p>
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
            {p.popular && <span className="self-start text-[.65rem] font-bold tracking-widest uppercase px-2.5 py-1 rounded-full gold-grad text-obsidian mb-3">Most popular</span>}
            <h3 className="font-display text-2xl font-bold">{p.name}</h3>
            <p className="font-display text-3xl font-bold mt-3">{priceLabel(p, yearly)}<span className="text-sm muted font-sans font-medium">{p.id === 'free' ? '' : yearly ? ' /yr' : ' /mo'}</span></p>
            <ul className="space-y-2 mt-5 text-sm flex-1">
              {p.features.map(f => <li key={f} className="flex gap-2.5"><Check size={15} className="text-gold shrink-0 mt-0.5" /><span>{f}</span></li>)}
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

type WorkspaceRole = 'workspace_owner' | 'workspace_admin' | 'workspace_member' | 'workspace_client';
type WorkspaceOption = { id: string; name: string; role: WorkspaceRole };
type WorkspaceMember = { workspace_id: string; user_id: string; role: WorkspaceRole; created_at: string };

const ROLE_LABEL: Record<WorkspaceRole, string> = {
  workspace_owner: 'Owner',
  workspace_admin: 'Admin',
  workspace_member: 'Member',
  workspace_client: 'Client',
};

export function Settings() {
  const { brand, toast, resetDemo, theme, toggleTheme, workspaceId, setWorkspaceId } = useStore();
  const { configured, signOut, user } = useAuth();
  const navigate = useNavigate();
  const [wsName, setWsName] = useState(brand.name);
  const [defMode, setDefMode] = useState('Automatic'); const [tz, setTz] = useState('Asia/Dhaka (UTC+06:00)');
  const [confirmReset, setConfirmReset] = useState(false);
  const [twoFa, setTwoFa] = useState(false);
  const [workspaces, setWorkspaces] = useState<WorkspaceOption[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState('');
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [teamMembers, setTeamMembers] = useState<WorkspaceMember[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamError, setTeamError] = useState('');
  const [teamReload, setTeamReload] = useState(0);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>('workspace_member');
  const [teamBusy, setTeamBusy] = useState('');

  useEffect(() => {
    let active = true;
    const loadWorkspaces = async () => {
      if (!configured || !supabase || !user) {
        setWorkspaces([]); setTeamMembers([]); setTeamError('');
        setTeamLoading(false);
        return;
      }
      setTeamLoading(true); setTeamError('');
      const { data: memberships, error: memberError } = await supabase
        .from('workspace_members')
        .select('workspace_id, role')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true });
      if (!active) return;
      if (memberError) {
        setTeamError(memberError.message); setTeamLoading(false); return;
      }
      const ids = [...new Set((memberships ?? []).map(row => row.workspace_id as string))];
      if (!ids.length) {
        setWorkspaces([]); setTeamMembers([]); setActiveWorkspaceId(''); setWorkspaceId(''); setTeamLoading(false); return;
      }
      const { data: rows, error: workspaceError } = await supabase
        .from('workspaces').select('id, name').in('id', ids);
      if (!active) return;
      if (workspaceError) {
        setTeamError(workspaceError.message); setTeamLoading(false); return;
      }
      const next = (rows ?? []).map(row => {
        const membership = memberships?.find(item => item.workspace_id === row.id);
        return { id: row.id as string, name: row.name as string, role: membership?.role as WorkspaceRole };
      }).filter(row => Boolean(row.role));
      setWorkspaces(next);
      let savedWorkspaceId = '';
      try { savedWorkspaceId = localStorage.getItem('promora:active-workspace:' + user.id) ?? ''; } catch { /* storage unavailable */ }
      const selected = savedWorkspaceId && next.some(row => row.id === savedWorkspaceId)
        ? savedWorkspaceId
        : next[0]?.id ?? '';
      setActiveWorkspaceId(selected);
      setWorkspaceId(selected);
      setTeamLoading(false);
    };
    void loadWorkspaces();
    return () => { active = false; };
  }, [configured, user?.id, teamReload]);

  useEffect(() => {
    let active = true;
    const loadMembers = async () => {
      if (!configured || !supabase || !activeWorkspaceId) { setTeamMembers([]); return; }
      setTeamLoading(true);
      const { data, error } = await supabase
        .from('workspace_members')
        .select('workspace_id, user_id, role, created_at')
        .eq('workspace_id', activeWorkspaceId)
        .order('created_at', { ascending: true });
      if (!active) return;
      if (error) setTeamError(error.message);
      else { setTeamError(''); setTeamMembers((data ?? []) as WorkspaceMember[]); }
      setTeamLoading(false);
    };
    void loadMembers();
    return () => { active = false; };
  }, [configured, activeWorkspaceId, teamReload]);

  useEffect(() => {
    if (workspaceId && workspaces.some(row => row.id === workspaceId) && activeWorkspaceId !== workspaceId) {
      setActiveWorkspaceId(workspaceId);
    }
  }, [workspaceId, workspaces, activeWorkspaceId]);

  const currentWorkspace = workspaces.find(row => row.id === activeWorkspaceId);
  const currentRole = currentWorkspace?.role;
  const canRenameWorkspace = currentRole === 'workspace_owner';

  useEffect(() => {
    if (currentWorkspace) setWsName(currentWorkspace.name);
  }, [currentWorkspace?.id, currentWorkspace?.name]);

  const saveWorkspaceSettings = async (event: FormEvent) => {
    event.preventDefault();
    if (!configured || !supabase || !activeWorkspaceId) {
      toast('Connect a real workspace before saving settings.', 'info');
      return;
    }
    if (!canRenameWorkspace) {
      toast('Only the Workspace Owner can rename this workspace.', 'err');
      return;
    }
    const name = wsName.trim();
    if (name.length < 2 || name.length > 80) {
      toast('Workspace name must be between 2 and 80 characters.', 'err');
      return;
    }
    setTeamBusy('workspace-settings');
    const { data, error } = await supabase.from('workspaces')
      .update({ name }).eq('id', activeWorkspaceId).select('id, name').maybeSingle();
    setTeamBusy('');
    if (error || !data) {
      toast(error?.message || 'Workspace update was not authorized or no row was updated.', 'err');
      return;
    }
    setWorkspaces(current => current.map(row => row.id === data.id ? { ...row, name: data.name } : row));
    setWsName(data.name);
    toast('Workspace name saved to the database.');
  };
  const createWorkspace = async (event: FormEvent) => {
    event.preventDefault();
    if (!configured || !supabase || !user) {
      toast('Sign in with a configured Supabase account before creating a workspace.', 'err');
      return;
    }
    const name = newWorkspaceName.trim();
    if (name.length < 2 || name.length > 80) {
      toast('Workspace name must be between 2 and 80 characters.', 'err');
      return;
    }
    setTeamBusy('create-workspace');
    const { data, error } = await supabase.from('workspaces')
      .insert({ name, owner_id: user.id })
      .select('id, name')
      .single();
    setTeamBusy('');
    if (error || !data) {
      toast(error?.message || 'Workspace could not be created.', 'err');
      return;
    }
    setNewWorkspaceName('');
    setActiveWorkspaceId(data.id);
    setWorkspaceId(data.id);
    setWorkspaces(current => [{ id: data.id, name: data.name, role: 'workspace_owner' }, ...current.filter(row => row.id !== data.id)]);
    setTeamReload(value => value + 1);
    toast('Workspace created. Your account is the Owner.');
  };

  const isOwner = currentRole === 'workspace_owner';
  const canManageTeam = isOwner || currentRole === 'workspace_admin';
  const assignableRoles: WorkspaceRole[] = isOwner
    ? ['workspace_owner', 'workspace_admin', 'workspace_member', 'workspace_client']
    : ['workspace_member', 'workspace_client'];

  const changeMemberRole = async (member: WorkspaceMember, role: WorkspaceRole) => {
    if (!supabase || !activeWorkspaceId) return;
    setTeamBusy(member.user_id);
    const { error } = await supabase.from('workspace_members')
      .update({ role }).eq('workspace_id', activeWorkspaceId).eq('user_id', member.user_id);
    setTeamBusy('');
    if (error) toast(error.message, 'err');
    else { toast('Workspace role updated.'); setTeamReload(value => value + 1); }
  };

  const removeMember = async (member: WorkspaceMember) => {
    if (!supabase || !activeWorkspaceId) return;
    if (!window.confirm('Remove this person from the workspace?')) return;
    setTeamBusy(member.user_id);
    const { error } = await supabase.from('workspace_members')
      .delete().eq('workspace_id', activeWorkspaceId).eq('user_id', member.user_id);
    setTeamBusy('');
    if (error) toast(error.message, 'err');
    else { toast('Workspace membership removed.'); setTeamReload(value => value + 1); }
  };

  const inviteMember = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !activeWorkspaceId || !inviteEmail.trim()) return;
    setTeamBusy('invite');
    const { data, error } = await supabase.functions.invoke('workspace-invite', {
      body: { workspace_id: activeWorkspaceId, email: inviteEmail.trim(), role: inviteRole },
    });
    setTeamBusy('');
    if (error || data?.error) {
      toast(data?.message || data?.error || error?.message || 'Invitation failed.', 'err');
      return;
    }
    setInviteEmail('');
    toast('Invitation sent and workspace role assigned.');
    setTeamReload(value => value + 1);
  };

  return (
    <div>
      <PageHead eyebrow="Workspace" title="Settings" sub="Workspace defaults, publishing behaviour and account safety." />
      <div className="grid xl:grid-cols-2 gap-5 items-start">
        <div className="space-y-5">
          <form className="panel p-7 space-y-4" onSubmit={saveWorkspaceSettings}>
            <h3 className="font-display text-2xl font-bold flex items-center gap-2"><SettingsIcon size={19} className="text-gold" /> Workspace</h3>
            <Field label="Workspace name" hint={canRenameWorkspace ? 'Saved to the database; Owner permission is required.' : 'Only the Workspace Owner can rename this workspace.'}><input className="input" value={wsName} maxLength={80} disabled={!canRenameWorkspace || !configured || teamBusy === 'workspace-settings'} onChange={e => setWsName(e.target.value)} /></Field>
            <Field label="Default publishing mode" hint="Per-account and per-campaign modes can override this.">
              <select className="input" value={defMode} onChange={e => setDefMode(e.target.value)}><option>Automatic</option><option>Approval required</option></select>
            </Field>
            <Field label="Time zone" hint="Preview preference only — backend persistence is not implemented yet."><select className="input" value={tz} onChange={e => setTz(e.target.value)}><option>Asia/Dhaka (UTC+06:00)</option><option>Asia/Kolkata (UTC+05:30)</option><option>Europe/London (UTC+00:00)</option><option>America/New_York (UTC−05:00)</option><option>UTC</option></select></Field>
            <p className="text-xs muted">Default publishing mode and time zone are currently preview-only preferences. Only the workspace name is saved to Supabase.</p>
            <label className="flex items-center justify-between gap-3 text-sm"><span>Appearance<span className="block text-xs muted mt-0.5">Current: {theme === 'dark' ? 'Obsidian (dark)' : 'Ivory (light)'}</span></span><Toggle on={theme === 'dark'} onChange={toggleTheme} label="Dark theme" /></label>
            <button className="btn-gold px-6 py-3 text-sm" disabled={!canRenameWorkspace || !configured || teamBusy === 'workspace-settings'}>{teamBusy === 'workspace-settings' ? 'Saving…' : 'Save workspace name'}</button>
          </form>
          <div className="panel p-7">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div><h3 className="font-display text-2xl font-bold">Team & roles</h3><p className="text-xs muted mt-1">Database-backed workspace membership and access controls</p></div>
              {currentRole && <span className="text-xs font-bold px-3 py-1.5 rounded-full border border-gold/40 text-gold">{ROLE_LABEL[currentRole]}</span>}
            </div>
            {!configured || !supabase ? (
              <p className="text-sm muted leading-relaxed">Connect Supabase Auth to load real workspace members. Demo users and sample roles are not presented as real memberships.</p>
            ) : teamLoading && !workspaces.length ? (
              <p className="text-sm muted">Loading workspace memberships…</p>
            ) : teamError ? (
              <p className="text-sm text-red-300">{teamError}</p>
            ) : !workspaces.length ? (
              <form onSubmit={createWorkspace} className="rounded-xl p-4 space-y-3" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
                <h4 className="font-semibold text-sm">Create your first workspace</h4>
                <p className="text-xs muted">Your signed-in account becomes the Workspace Owner. The database creates the owner membership automatically.</p>
                <Field label="Workspace name"><input className="input" value={newWorkspaceName} onChange={e => setNewWorkspaceName(e.target.value)} minLength={2} maxLength={80} placeholder="e.g. My Agency" required /></Field>
                <button className="btn-gold px-4 py-2.5 text-sm" disabled={teamBusy === 'create-workspace'}>{teamBusy === 'create-workspace' ? 'Creating…' : 'Create Workspace'}</button>
              </form>
            ) : (
              <>
                {workspaces.length > 1 && <Field label="Active workspace"><select className="input" value={activeWorkspaceId} onChange={e => { setActiveWorkspaceId(e.target.value); setWorkspaceId(e.target.value); }}>{workspaces.map(row => <option key={row.id} value={row.id}>{row.name} · {ROLE_LABEL[row.role]}</option>)}</select></Field>}
                {currentWorkspace && <p className="text-sm muted mb-3">{currentWorkspace.name} · {teamMembers.length} visible member{teamMembers.length === 1 ? '' : 's'}</p>}
                <div className="space-y-2">
                  {teamMembers.map(member => {
                    const self = member.user_id === user?.id;
                    const canEditThisMember = canManageTeam && (isOwner || ['workspace_member', 'workspace_client'].includes(member.role));
                    return (
                      <div key={member.user_id} className="flex flex-wrap items-center gap-3 rounded-xl px-3 py-3" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
                        <span className="w-9 h-9 rounded-full gold-grad text-obsidian font-display font-bold flex items-center justify-center shrink-0">{self ? 'Y' : member.user_id.slice(0, 1).toUpperCase()}</span>
                        <span className="flex-1 min-w-[110px]"><b className="text-sm">{self ? 'You' : `Member ${member.user_id.slice(0, 8)}`}</b><span className="block text-xs muted">{ROLE_LABEL[member.role] ?? member.role}</span></span>
                        {canEditThisMember ? (
                          <select aria-label={`Role for ${member.user_id}`} className="input !w-auto min-w-[125px] !py-2 text-xs" value={member.role} disabled={teamBusy === member.user_id} onChange={e => void changeMemberRole(member, e.target.value as WorkspaceRole)}>
                            {assignableRoles.map(role => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
                          </select>
                        ) : <span className="text-xs muted">{self ? 'Current account' : 'Protected role'}</span>}
                        {canEditThisMember && !self && <button className="btn-ghost px-3 py-2 text-xs text-red-300" disabled={teamBusy === member.user_id} onClick={() => void removeMember(member)}>Remove</button>}
                      </div>
                    );
                  })}
                  {!teamMembers.length && !teamLoading && <p className="text-sm muted">No visible team members.</p>}
                </div>
                {canManageTeam && (
                  <form onSubmit={inviteMember} className="mt-5 pt-5 border-t space-y-3" style={{ borderColor: 'var(--line2)' }}>
                    <h4 className="font-semibold text-sm">Invite by email</h4>
                    <Field label="Email address"><input className="input" type="email" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} placeholder="teammate@company.com" required /></Field>
                    <Field label="Workspace role"><select className="input" value={inviteRole} onChange={e => setInviteRole(e.target.value as WorkspaceRole)}>{assignableRoles.map(role => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}</select></Field>
                    <button className="btn-gold px-4 py-2.5 text-sm" disabled={teamBusy === 'invite'}>{teamBusy === 'invite' ? 'Sending invitation…' : 'Send invitation'}</button>
                    <p className="text-xs muted">Owner can assign all four roles. Admin can invite Members and Clients only. Database RLS checks these permissions again.</p>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
        <div className="space-y-5">
          <div className="panel p-7">
            <h3 className="font-display text-2xl font-bold mb-4 flex items-center gap-2"><ShieldCheck size={19} className="text-gold" /> Security</h3>
            <label className="flex items-center justify-between gap-3 text-sm mb-4"><span>Two-factor authentication<span className="block text-xs muted mt-0.5">Recommended for Workspace Owners</span></span><Toggle on={twoFa} onChange={v => { setTwoFa(v); toast(v ? '2FA setup starts with your authenticator app once real auth is connected.' : '2FA turned off (demo).'); }} label="Two-factor authentication" /></label>
            <div className="space-y-2.5 text-sm muted">
              <p className="flex gap-2.5"><Check size={16} className="text-gold shrink-0 mt-0.5" /> Passwords hashed by Supabase Auth — never stored by PROMORA.</p>
              <p className="flex gap-2.5"><Check size={16} className="text-gold shrink-0 mt-0.5" /> Social tokens encrypted server-side; this browser never holds them.</p>
              <p className="flex gap-2.5"><Check size={16} className="text-gold shrink-0 mt-0.5" /> Row Level Security isolates every workspace’s data.</p>
            </div>
            <button className="btn-danger px-4 py-2.5 text-sm mt-5 inline-flex items-center gap-2" onClick={async () => { if (configured) { const { error } = await signOut(); if (error) toast(`Signed out locally, but server revocation failed: ${error}`, 'err'); else toast('Signed out everywhere — refresh token revoked.'); navigate('/login'); } else toast('Demo mode: no real session exists to sign out of.', 'info'); }}><LogOut size={15} /> Log out everywhere</button>
            <Link to="/admin" className="block text-sm text-gold font-semibold mt-4">Platform administration (restricted) →</Link>
          </div>
          <div className="panel p-7 border !border-red-300/25">
            <h3 className="font-display text-2xl font-bold mb-2 text-red-200">Danger zone</h3>
            <p className="muted text-sm leading-relaxed mb-4">Reset all locally stored demo data (posts, tasks, notifications) back to the sample workspace. In production this area holds workspace deletion with confirmation.</p>
            {confirmReset ? (
              <div className="flex gap-2 flex-wrap"><button className="btn-danger px-4 py-2.5 text-sm" onClick={resetDemo}>Yes, reset demo data</button><button className="btn-ghost px-4 py-2.5 text-sm" onClick={() => setConfirmReset(false)}>Cancel</button></div>
            ) : <button className="btn-danger px-4 py-2.5 text-sm" onClick={() => setConfirmReset(true)}>Reset demo data…</button>}
          </div>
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
            <span className="w-16 h-16 rounded-xl border border-gold/30 bg-gold/10 text-gold font-display text-3xl font-bold flex items-center justify-center shrink-0">{name.charAt(0) || 'P'}</span>
            <div><p className="font-display text-2xl font-bold">{name}</p><p className="text-sm muted">Workspace Owner · Demo account</p></div>
          </div>
          <Field label="Full name"><input className="input" value={name} onChange={e => setName(e.target.value)} /></Field>
          <Field label="Email"><input type="email" className="input" value={email} onChange={e => setEmail(e.target.value)} /></Field>
          <Field label="Role"><input className="input !cursor-not-allowed opacity-70" value="Workspace Owner" readOnly aria-readonly /></Field>
          <button className="btn-gold px-6 py-3 text-sm">Save Profile</button>
          <button type="button" className="btn-ghost px-5 py-3 text-sm ml-2" onClick={() => toast('Verification status: demo account — email verification applies to real accounts.', 'info')}>Email verification status</button>
        </form>
        <form className="panel-gold p-7 space-y-4" onSubmit={async e => { e.preventDefault(); if (!configured) { toast('Password change requires the auth backend — configure Supabase to enable it.', 'info'); return; } if (pw2.length < 8) { toast('New password must be at least 8 characters.', 'err'); return; } const { error: reauthError } = await signIn(email, pw); if (reauthError) { toast('Current password is incorrect.', 'err'); return; } const { error } = await updatePassword(pw2); if (error) { toast(error, 'err'); return; } toast('Password updated successfully.'); setPw(''); setPw2(''); }}>
          <h3 className="font-display text-2xl font-bold flex items-center gap-2"><ShieldCheck size={19} className="text-gold" /> Change password</h3>
          <Field label="Current password"><input type="password" className="input" value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" /></Field>
          <Field label="New password" hint="At least 8 characters."><input type="password" className="input" value={pw2} onChange={e => setPw2(e.target.value)} autoComplete="new-password" /></Field>
          <button className="btn-gold px-6 py-3 text-sm">Update Password</button>
          <p className="text-xs muted">Forgot it? <Link to="/forgot-password" className="text-gold font-semibold">Reset via email</Link> — secure logout is available from Settings.</p>
        </form>
      </div>
    </div>
  );
}

const HELP_FAQS: [string, string][] = [
  ['How do I brief the AI Agent?', 'Open AI Agent, describe your campaign in plain language (dates, daily posts/videos, topics, platforms), choose Fully Automatic or Approval Required, and create the task. The agent drafts your calendar.'],
  ['Why do my accounts show “Not connected”?', 'Because they aren’t — connections require Meta OAuth authorisation with a configured Meta app. We never fake a connected state. See Social Accounts for setup steps.'],
  ['Automatic vs. Approval Required?', 'Automatic publishes on schedule. Approval Required queues every item for your one-tap approval, edit or rejection. Set it per account or per campaign.'],
  ['Where do failed publishes go?', 'Scheduled Posts surfaces failures with a retry action, and Notifications alerts you immediately.'],
  ['What’s demo and what’s live?', 'This foundation build runs in labelled demo mode until Supabase, Meta and AI provider credentials are configured. Demo data is stored only in your browser.'],
];

export function HelpCenter() {
  const { toast } = useStore();
  const [open, setOpen] = useState(0);
  const [msg, setMsg] = useState('');
  return (
    <div>
      <PageHead eyebrow="Support" title="Help centre" sub="Guides, answers and a direct line to the PROMORA team." />
      <div className="grid sm:grid-cols-3 gap-4 mb-6">
        {[
          ['Getting started', 'Workspace, brand profile and first agent brief.', '/app/brand'],
          ['Connect Facebook & Instagram', 'Meta OAuth steps and permissions, explained.', '/app/accounts'],
          ['Publishing modes', 'Automatic vs. approval-first, per account.', '/app/scheduled'],
        ].map(([t, d, to]) => (
          <Link key={t} to={to} className="panel p-6 block transition-colors">
            <h3 className="font-display text-xl font-bold mb-1.5">{t}</h3><p className="muted text-sm">{d}</p>
            <span className="inline-flex items-center gap-1.5 text-gold text-sm font-semibold mt-3">Open guide <ArrowRight size={14} /></span>
          </Link>
        ))}
      </div>
      <div className="grid xl:grid-cols-[1.5fr_1fr] gap-5 items-start">
        <div className="space-y-3">
          {HELP_FAQS.map(([q, a], i) => (
            <div key={q} className="panel overflow-hidden">
              <button className="w-full flex items-center justify-between gap-4 px-6 py-4.5 py-4 text-left font-semibold text-[.95rem]" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>{q}<ChevronDown size={17} className={`text-gold shrink-0 transition-transform ${open === i ? 'rotate-180' : ''}`} /></button>
              {open === i && <p className="px-6 pb-5 muted text-sm leading-relaxed fade-up">{a}</p>}
            </div>
          ))}
        </div>
        <form className="panel-gold p-6 space-y-4" onSubmit={e => { e.preventDefault(); if (msg.trim().length < 10) { toast('Please write a little more detail (10+ characters).', 'err'); return; } toast('Message ready — connect a mail service to deliver support requests in production.'); setMsg(''); }}>
          <h3 className="font-display text-2xl font-bold flex items-center gap-2"><LifeBuoy size={19} className="text-gold" /> Contact support</h3>
          <Field label="How can we help?"><textarea className="input min-h-[120px]" value={msg} onChange={e => setMsg(e.target.value)} placeholder="Describe your question…" /></Field>
          <button className="btn-gold w-full py-3 text-sm inline-flex items-center justify-center gap-2"><Send size={15} /> Send to Support</button>
          <p className="text-xs muted">Business plan members receive priority support.</p>
        </form>
      </div>
    </div>
  );
}

export { User as _UserIcon, Building2 as _BuildingIcon, Bell as _BellIcon, CreditCard as _CreditIcon, Settings as _SettingsIcon, LifeBuoy as _HelpIcon };
