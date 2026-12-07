import { useState, type FormEvent } from 'react';
import { ShieldCheck, Search, Plus, Minus, Infinity as InfinityIcon, Save, RefreshCw } from 'lucide-react';
import { PageHead, Field } from '../components/ui';
import { supabase } from '../lib/supabase';
import { useStore } from '../lib/store';

const FEATURES = [
  ['ai_content', 'AI Content Studio'],
  ['ai_image', 'AI Image Generation'],
  ['ai_video', 'AI Video Generation'],
  ['social_publishing', 'Social Publishing'],
  ['advanced_analytics', 'Advanced Analytics'],
  ['ai_agent', 'AI Agent Automation'],
  ['seo_tools', 'SEO & Hashtag Tools'],
  ['team_collaboration', 'Team Collaboration'],
] as const;

type Summary = { credit_balance: number; unlimited_credits: boolean; feature_overrides: Record<string, boolean> };

export function AdminEntitlements() {
  const { toast, log } = useStore();
  const [workspaceId, setWorkspaceId] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [selectedUser, setSelectedUser] = useState<{ user_id: string; email: string; full_name: string | null; primary_workspace_id: string | null } | null>(null);
  const [userUnlimited, setUserUnlimited] = useState(false);
  const [userCreditDelta, setUserCreditDelta] = useState('100');
  const [userCreditBalance, setUserCreditBalance] = useState<number | null>(null);
  const [userFeatures, setUserFeatures] = useState<Record<string, boolean>>({});
  const [delta, setDelta] = useState('1000');
  const [reason, setReason] = useState('Admin credit adjustment');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [unlimited, setUnlimited] = useState(false);
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  const findUser = async () => {
    if (!supabase || !userEmail.trim()) { toast('Enter the user email address.', 'err'); return; }
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('admin_find_user_by_email', { p_email: userEmail.trim() });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) throw new Error('No user found with that email.');
      setSelectedUser(row);
      if (row.primary_workspace_id) setWorkspaceId(row.primary_workspace_id);
      const { data: ent, error: entError } = await supabase.from('user_entitlements').select('unlimited_credits,feature_overrides').eq('user_id', row.user_id).maybeSingle();
      if (entError) throw entError;
      setUserUnlimited(Boolean(ent?.unlimited_credits));
      setUserFeatures(ent?.feature_overrides ?? {});
      if (row.primary_workspace_id) {
        const { data: balance, error: balanceError } = await supabase.rpc('admin_get_user_credit_balance', { p_user_id: row.user_id, p_workspace_id: row.primary_workspace_id });
        if (balanceError) throw balanceError;
        setUserCreditBalance(Number(balance ?? 0));
      } else setUserCreditBalance(null);
      toast('User found. Individual feature overrides loaded.');
    } catch (e) {
      setSelectedUser(null);
      toast(e instanceof Error ? e.message : 'User lookup failed.', 'err');
    } finally { setBusy(false); }
  };

  const adjustUserCredits = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !selectedUser?.primary_workspace_id) return;
    const amount = Number(userCreditDelta);
    if (!Number.isSafeInteger(amount) || amount === 0) { toast('Enter a non-zero whole number of credits.', 'err'); return; }
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('admin_adjust_user_credits', {
        p_user_id: selectedUser.user_id, p_workspace_id: selectedUser.primary_workspace_id,
        p_delta: amount, p_reason: 'Admin individual credit adjustment',
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      setUserCreditBalance(Number(row.new_balance));
      toast(`User credit balance updated to ${Number(row.new_balance).toLocaleString()}.`);
      log(`Admin adjusted individual user credits by ${amount} for ${selectedUser.user_id}.`);
    } catch (e) { toast(e instanceof Error ? e.message : 'Individual credit adjustment failed.', 'err'); }
    finally { setBusy(false); }
  };

  const saveUserEntitlements = async () => {
    if (!supabase || !selectedUser) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('admin_set_user_entitlements', {
        p_user_id: selectedUser.user_id, p_unlimited_credits: userUnlimited, p_feature_overrides: userFeatures,
      });
      if (error) throw error;
      toast('Individual user entitlements saved.');
      log(`Admin updated individual entitlements for ${selectedUser.user_id}.`);
    } catch (e) { toast(e instanceof Error ? e.message : 'User entitlement update failed.', 'err'); }
    finally { setBusy(false); }
  };

  const load = async () => {
    if (!supabase || !workspaceId.trim()) { toast('Enter a workspace UUID and ensure Supabase is configured.', 'err'); return; }
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('admin_get_workspace_entitlement_summary', { p_workspace_id: workspaceId.trim() });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) throw new Error('Workspace not found.');
      const next = row as Summary;
      setSummary(next);
      setUnlimited(next.unlimited_credits);
      setFeatures(next.feature_overrides ?? {});
      toast('Workspace entitlements loaded.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not load workspace entitlements.', 'err');
      setSummary(null);
    } finally { setBusy(false); }
  };

  const adjust = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !summary) return;
    const amount = Number(delta);
    if (!Number.isSafeInteger(amount) || amount === 0) { toast('Enter a non-zero whole number of credits.', 'err'); return; }
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('admin_adjust_workspace_credits', {
        p_workspace_id: workspaceId.trim(), p_delta: amount, p_reason: reason.trim() || 'admin_adjustment',
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      setSummary({ ...summary, credit_balance: Number(row.new_balance) });
      toast(`Credit balance updated to ${row.new_balance.toLocaleString()}.`);
      log(`Admin adjusted workspace credits by ${amount} for ${workspaceId.trim()}.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Credit adjustment failed.', 'err');
    } finally { setBusy(false); }
  };

  const saveEntitlements = async () => {
    if (!supabase || !summary) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('admin_set_workspace_entitlements', {
        p_workspace_id: workspaceId.trim(),
        p_unlimited_credits: unlimited,
        p_feature_overrides: features,
      });
      if (error) throw error;
      setSummary({ ...summary, unlimited_credits: unlimited, feature_overrides: features });
      toast('Unlimited credits and feature overrides saved.');
      log(`Admin updated feature entitlements for workspace ${workspaceId.trim()}.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Entitlement update failed.', 'err');
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <PageHead eyebrow="Platform controls" title="Credits & feature access" sub="Override plan limits for any workspace. Changes are checked by protected database functions; no browser-side admin claims are trusted.">
        <span className="inline-flex items-center gap-2 text-xs text-emerald-300"><ShieldCheck size={15} /> Server-authorised</span>
      </PageHead>

      <section className="panel p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="font-display text-xl font-bold">Find an individual user</h2>
          <p className="text-xs muted mt-1">Search by exact email. Individual overrides take priority over workspace overrides.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1"><Field label="User email"><input className="input" type="email" value={userEmail} onChange={e => setUserEmail(e.target.value)} placeholder="user@example.com" /></Field></div>
          <button type="button" className="btn-gold px-5 py-3 text-sm self-end inline-flex items-center gap-2" disabled={busy} onClick={findUser}><Search size={16} /> Find user</button>
        </div>
        {selectedUser && <>
          <div className="rounded-xl border p-3 text-sm" style={{ borderColor: 'var(--line2)' }}>
            <div className="font-semibold">{selectedUser.full_name || selectedUser.email}</div>
            <div className="text-xs muted">{selectedUser.email}</div>
            <div className="text-xs muted mt-1">User ID: {selectedUser.user_id}</div>
            {selectedUser.primary_workspace_id && <div className="text-xs muted">Primary workspace: {selectedUser.primary_workspace_id}</div>}
          </div>
          <label className="flex items-center gap-3 rounded-xl border p-4" style={{ borderColor: 'var(--line2)' }}>
            <input type="checkbox" checked={userUnlimited} onChange={e => setUserUnlimited(e.target.checked)} className="w-4 h-4 accent-emerald-400" />
            <span className="text-sm font-semibold">Unlimited AI credits for this user</span>
          </label>
          {selectedUser.primary_workspace_id && <form onSubmit={adjustUserCredits} className="rounded-xl border p-4 space-y-3" style={{ borderColor: 'var(--line2)' }}>
            <div className="text-sm font-semibold">Individual credit balance: {(userCreditBalance ?? 0).toLocaleString()}</div>
            <p className="text-xs muted">Positive value adds credits; negative value deducts credits from this user’s personal ledger.</p>
            <div className="flex flex-wrap gap-2">
              <input className="input flex-1 min-w-28" type="number" step="1" value={userCreditDelta} onChange={e => setUserCreditDelta(e.target.value)} aria-label="Individual credit adjustment" />
              <button className="btn-gold px-4 py-2 text-sm" disabled={busy}>Apply user credits</button>
            </div>
          </form>}

          <div className="grid sm:grid-cols-2 gap-3">
            {FEATURES.map(([key, label]) => <div key={key} className="flex flex-wrap items-center gap-2 p-3 rounded-xl border" style={{ borderColor: 'var(--line2)' }}>
              <span className="text-sm flex-1 min-w-32">{label}</span>
              <button type="button" className={`text-xs px-3 py-2 rounded-lg border ${userFeatures[key] === true ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setUserFeatures(prev => ({ ...prev, [key]: true }))}>Grant</button>
              <button type="button" className={`text-xs px-3 py-2 rounded-lg border ${userFeatures[key] === false ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setUserFeatures(prev => ({ ...prev, [key]: false }))}>Block</button>
              <button type="button" className="text-xs text-gold underline" onClick={() => setUserFeatures(prev => { const next = { ...prev }; delete next[key]; return next; })}>Plan default</button>
            </div>)}
          </div>
          <button type="button" className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2" disabled={busy} onClick={saveUserEntitlements}><Save size={16} /> Save user overrides</button>
        </>}
      </section>

      <section className="panel p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="font-display text-xl font-bold">Select workspace</h2>
          <p className="text-xs muted mt-1">Use the workspace UUID. A user’s personal workspace can be managed here; team workspaces share their credit balance.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1"><Field label="Workspace UUID"><input className="input" value={workspaceId} onChange={e => setWorkspaceId(e.target.value)} placeholder="00000000-0000-0000-0000-000000000000" /></Field></div>
          <button type="button" className="btn-gold px-5 py-3 text-sm self-end inline-flex items-center gap-2" disabled={busy} onClick={load}><Search size={16} /> Load workspace</button>
        </div>
      </section>

      {summary && <>
        <section className="grid sm:grid-cols-3 gap-4">
          <div className="panel p-5"><p className="text-xs muted">Current credit balance</p><p className="font-display text-3xl font-bold mt-2">{summary.credit_balance.toLocaleString()}</p></div>
          <div className="panel p-5"><p className="text-xs muted">Credit mode</p><p className="font-display text-2xl font-bold mt-2">{unlimited ? 'Unlimited' : 'Metered'}</p></div>
          <div className="panel p-5"><p className="text-xs muted">Feature overrides</p><p className="font-display text-3xl font-bold mt-2">{Object.keys(features).length}</p></div>
        </section>

        <form onSubmit={adjust} className="panel p-5 sm:p-6 space-y-4">
          <div><h2 className="font-display text-xl font-bold">Add or remove credits</h2><p className="text-xs muted mt-1">Use a positive number to add credits and a negative number to deduct credits. The balance cannot be reduced below zero.</p></div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Credit adjustment"><input className="input" type="number" step="1" value={delta} onChange={e => setDelta(e.target.value)} /></Field>
            <Field label="Reason / audit note"><input className="input" value={reason} onChange={e => setReason(e.target.value)} maxLength={100} /></Field>
          </div>
          <div className="flex flex-wrap gap-3">
            <button className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2" disabled={busy}><Plus size={16} /> Apply adjustment</button>
            <button type="button" className="btn-ghost px-5 py-3 text-sm inline-flex items-center gap-2" disabled={busy} onClick={() => setDelta('-100')}><Minus size={16} /> Set -100</button>
          </div>
        </form>

        <section className="panel p-5 sm:p-6 space-y-5">
          <div><h2 className="font-display text-xl font-bold">Plan limit overrides</h2><p className="text-xs muted mt-1">These settings override the workspace’s normal subscription allowances.</p></div>
          <label className="flex items-center gap-3 rounded-xl border p-4 cursor-pointer" style={{ borderColor: 'var(--line2)' }}>
            <input type="checkbox" checked={unlimited} onChange={e => setUnlimited(e.target.checked)} className="w-4 h-4 accent-emerald-400" />
            <span className="flex-1"><span className="font-semibold flex items-center gap-2"><InfinityIcon size={17} /> Unlimited AI credits</span><span className="block text-xs muted mt-1">AI usage is recorded, but credit balance will not decrease while enabled.</span></span>
          </label>
          <div>
            <h3 className="font-semibold mb-3">Individual feature access</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              {FEATURES.map(([key, label]) => (
                <div key={key} className="flex flex-wrap items-center gap-2 p-3 rounded-xl border" style={{ borderColor: 'var(--line2)' }}>
                  <span className="text-sm flex-1 min-w-32">{label}</span>
                  <button type="button" aria-pressed={features[key] === true} className={`text-xs px-3 py-2 rounded-lg border ${features[key] === true ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setFeatures(prev => ({ ...prev, [key]: true }))}>Grant</button>
                  <button type="button" aria-pressed={features[key] === false} className={`text-xs px-3 py-2 rounded-lg border ${features[key] === false ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setFeatures(prev => ({ ...prev, [key]: false }))}>Block</button>
                  <button type="button" className="text-xs text-gold underline" onClick={() => setFeatures(prev => { const next = { ...prev }; delete next[key]; return next; })}>Plan default</button>
                </div>
              ))}
            </div>
            <p className="text-xs muted mt-3">Grant or block a feature explicitly, or use Reset to inherit the subscription plan default.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2" disabled={busy} onClick={saveEntitlements}><Save size={16} /> Save overrides</button>
            <button type="button" className="btn-ghost px-5 py-3 text-sm inline-flex items-center gap-2" disabled={busy} onClick={load}><RefreshCw size={15} /> Reload</button>
          </div>
        </section>
      </>}
    </div>
  );
}
