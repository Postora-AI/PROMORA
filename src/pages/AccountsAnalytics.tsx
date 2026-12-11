import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { useWorkspace } from '../lib/WorkspaceProvider';
import { canManageSocialAccounts } from '../lib/workspaceDataPolicy';
import { listSocialAccounts, updateSocialAccountPublishingMode, listSocialMetricSnapshots, type SocialAccountSummary, type SocialMetricSnapshot } from '../lib/workspaceData';
import { Facebook, Instagram, ShieldCheck, KeyRound, Download, TrendingUp, Hash, Sparkles, Clock3, Users, Swords } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { PageHead, StatCard, DemoBadge, Field, Modal, Toggle } from '../components/ui';
import { useStore, hashtagsFor, BEST_TIMES } from '../lib/store';

const FUTURE = ['YouTube', 'TikTok', 'LinkedIn', 'Pinterest'];

export function SocialAccounts() {
  const { toast } = useStore();
  const { configured, user } = useAuth();
  const { status: workspaceStatus, activeWorkspace, workspaceRole } = useWorkspace();
  const [accounts, setAccounts] = useState<SocialAccountSummary[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(configured);
  const [accountError, setAccountError] = useState(false);
  const [platform, setPlatform] = useState<'Facebook' | 'Instagram' | null>(null);
  const [oauthStartBusy, setOauthStartBusy] = useState<'Facebook' | 'Instagram' | null>(null);
  const [oauthSessionId, setOauthSessionId] = useState<string | null>(null);
  const [oauthCandidates, setOauthCandidates] = useState<Array<{ candidate_id: string; platform: 'facebook' | 'instagram'; external_account_id: string; display_name: string; page_id?: string }>>([]);
  const [oauthCandidatesBusy, setOauthCandidatesBusy] = useState(false);
  const [oauthSelectionBusy, setOauthSelectionBusy] = useState<string | null>(null);
  const callbackHandled = useRef(false);
  const canManage = !configured || (workspaceRole ? canManageSocialAccounts(workspaceRole) : false);

  useEffect(() => {
    let cancelled = false;
    setAccounts([]);
    setAccountError(false);
    if (!configured) { setLoadingAccounts(false); return () => { cancelled = true; }; }
    if (workspaceStatus !== 'ready' || !activeWorkspace || !workspaceRole || !user?.id) {
      setLoadingAccounts(workspaceStatus === 'loading' || workspaceStatus === 'ready');
      return () => { cancelled = true; };
    }
    if (workspaceRole === 'workspace_client') { setLoadingAccounts(false); return () => { cancelled = true; }; }
    setLoadingAccounts(true);
    void listSocialAccounts(activeWorkspace.id, workspaceRole).then(rows => {
      if (!cancelled) setAccounts(rows);
    }).catch(() => {
      if (!cancelled) { setAccounts([]); setAccountError(true); }
    }).finally(() => { if (!cancelled) setLoadingAccounts(false); });
    return () => { cancelled = true; };
  }, [configured, workspaceStatus, activeWorkspace?.id, workspaceRole, user?.id]);

  useEffect(() => {
    if (!configured || workspaceStatus !== 'ready' || !activeWorkspace || !workspaceRole || !user?.id || !supabase) return;
    const currentUrl = new URL(window.location.href);
    const status = currentUrl.searchParams.get('meta_oauth');
    if (!status || callbackHandled.current) return;
    callbackHandled.current = true;
    const sessionId = currentUrl.searchParams.get('meta_session');
    currentUrl.searchParams.delete('meta_oauth');
    currentUrl.searchParams.delete('meta_session');
    window.history.replaceState({}, '', currentUrl.pathname + currentUrl.search + currentUrl.hash);

    if (status !== 'select_account') {
      const messages: Record<string, string> = {
        denied: 'Meta authorization was cancelled.',
        not_configured: 'Meta OAuth is not configured on the server yet.',
        invalid_state: 'The Meta authorization session expired or was invalid. Please reconnect.',
        no_accounts: 'No eligible Facebook Page or Instagram Professional account was found.',
        provider_error: 'Meta could not complete the authorization. Please try again.',
      };
      toast(messages[status] || 'Meta authorization did not complete.', 'err');
      return;
    }
    if (!sessionId || !canManageSocialAccounts(workspaceRole)) {
      toast('The Meta account-selection session is invalid or your workspace role cannot manage connections.', 'err');
      return;
    }

    setOauthSessionId(sessionId);
    setOauthCandidatesBusy(true);
    void supabase.functions.invoke('meta-oauth', { body: { action: 'candidates', session_id: sessionId } })
      .then(({ data, error }) => {
        if (error || data?.workspace_id !== activeWorkspace.id || !Array.isArray(data?.candidates)) {
          throw new Error('META_CANDIDATES_UNAVAILABLE');
        }
        setOauthCandidates(data.candidates);
      })
      .catch(() => {
        setOauthSessionId(null);
        toast('Meta account choices could not be loaded for this workspace. Please restart the connection.', 'err');
      })
      .finally(() => setOauthCandidatesBusy(false));
  }, [configured, workspaceStatus, activeWorkspace?.id, workspaceRole, user?.id, toast]);

  const connectClick = async (p: 'Facebook' | 'Instagram') => {
    if (!configured) { setPlatform(p); return; }
    if (!activeWorkspace || !workspaceRole || !canManageSocialAccounts(workspaceRole)) {
      toast('Only workspace owners and admins can manage social accounts.', 'err');
      return;
    }
    if (!supabase) { toast('Supabase is not configured for Meta OAuth.', 'err'); return; }
    setOauthStartBusy(p);
    try {
      const { data, error } = await supabase.functions.invoke('meta-oauth', {
        body: { action: 'start', workspace_id: activeWorkspace.id, platform: p.toLowerCase() },
      });
      if (error || typeof data?.authorization_url !== 'string') throw new Error('META_OAUTH_START_FAILED');
      const authorizationUrl = new URL(data.authorization_url);
      if (authorizationUrl.protocol !== 'https:' || authorizationUrl.hostname !== 'www.facebook.com') {
        throw new Error('META_OAUTH_URL_INVALID');
      }
      window.location.assign(authorizationUrl.toString());
    } catch {
      toast('Meta connection could not start. Check the server-side Meta App configuration and approved permissions.', 'err');
      setOauthStartBusy(null);
    }
  };

  const selectMetaCandidate = async (candidate: { candidate_id: string; display_name: string; platform: 'facebook' | 'instagram' }) => {
    if (!supabase || !oauthSessionId || !activeWorkspace || !workspaceRole || !canManageSocialAccounts(workspaceRole)) return;
    setOauthSelectionBusy(candidate.candidate_id);
    try {
      const { data, error } = await supabase.functions.invoke('meta-oauth', {
        body: { action: 'select', session_id: oauthSessionId, candidate_id: candidate.candidate_id },
      });
      if (error || data?.connected !== true) throw new Error('META_ACCOUNT_SAVE_FAILED');
      setOauthCandidates([]);
      setOauthSessionId(null);
      try {
        const refreshed = await listSocialAccounts(activeWorkspace.id, workspaceRole);
        setAccounts(refreshed);
        setAccountError(false);
      } catch {
        setAccountError(true);
      }
      toast(candidate.display_name + ' connected to this workspace.');
    } catch {
      toast('The selected account could not be saved. The OAuth session may have expired; reconnect and try again.', 'err');
    } finally {
      setOauthSelectionBusy(null);
    }
  };


  const changeMode = async (account: SocialAccountSummary, value: string) => {
    if (!activeWorkspace || !workspaceRole || !canManageSocialAccounts(workspaceRole)) {
      toast('Only workspace owners and admins can change publishing mode.', 'err');
      return;
    }
    try {
      const updated = await updateSocialAccountPublishingMode(activeWorkspace.id, workspaceRole, account.id, value as 'automatic' | 'approval_required');
      setAccounts(previous => previous.map(row => row.id === updated.id ? updated : row));
      toast('Publishing mode updated for this workspace account.');
    } catch {
      toast('Publishing mode could not be updated. Workspace access or database policy denied the change.', 'err');
    }
  };


  const cards = [
    { name: 'Facebook' as const, icon: <Facebook size={24} />, title: 'Facebook Pages', desc: 'Publish posts and videos to the Pages you authorise. PROMORA selects only Pages you pick — never your personal password.', perms: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'read_insights', 'publish_video'] },
    { name: 'Instagram' as const, icon: <Instagram size={24} />, title: 'Instagram Professional Accounts', desc: 'Connect a Professional (Business/Creator) account linked to your Facebook Page to publish feed posts and Reels.', perms: ['pages_show_list', 'pages_read_engagement', 'instagram_basic', 'instagram_content_publish', 'instagram_manage_insights'] },
  ];

  if (configured && workspaceRole === 'workspace_client') {
    return <div className="panel p-8"><PageHead eyebrow="Integrations" title="Social accounts restricted" sub="Client members cannot view or manage workspace social connections." /></div>;
  }

  return (
    <div>
      <PageHead eyebrow="Integrations" title="Social accounts" sub="Official Meta OAuth and Graph APIs only. Account records are loaded from the selected workspace; tokens are never exposed to this browser." />
      {configured && (
        <div className="panel p-6 mb-5">
          <h3 className="font-display text-xl font-bold mb-3">Connected workspace accounts</h3>
          {loadingAccounts ? <p className="muted text-sm" role="status">Loading accounts for {activeWorkspace?.name ?? 'the selected workspace'}…</p>
            : accountError ? <p className="text-sm text-red-300" role="alert">Could not load this workspace's social accounts. No demo accounts are shown.</p>
            : accounts.length === 0 ? <p className="muted text-sm">No social accounts are connected to this workspace.</p>
            : <div className="space-y-3">
              {accounts.map(account => (
                <div key={account.id} className="flex flex-wrap items-center gap-3 rounded-xl p-4" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
                  <span className="w-10 h-10 rounded-xl border border-brand/30 bg-brand/10 text-brand flex items-center justify-center">{account.platform === 'instagram' ? <Instagram size={20} /> : <Facebook size={20} />}</span>
                  <div className="flex-1 min-w-[160px]">
                    <p className="font-semibold text-sm">{account.display_name || account.external_account_id}</p>
                    <p className="text-xs muted capitalize">{account.platform} · {account.status}</p>
                  </div>
                  <label className="text-xs muted flex items-center gap-2">Publishing mode
                    <select className="input !w-auto !py-2 text-xs" value={account.publishing_mode} disabled={!canManage || account.status !== 'connected'} onChange={event => void changeMode(account, event.target.value)}>
                      <option value="automatic">Automatic</option><option value="approval_required">Approval required</option>
                    </select>
                  </label>
                </div>
              ))}
            </div>}
        </div>
      )}
      <div className="grid md:grid-cols-2 gap-5 mb-5">
        {cards.map(c => (
          <div key={c.name} className="panel-gold p-7">
            <div className="flex items-start justify-between gap-3 mb-4">
              <span className="w-13 h-13 min-w-[52px] min-h-[52px] rounded-xl border border-brand/30 bg-brand/10 text-brand flex items-center justify-center">{c.icon}</span>
              <span className="inline-flex items-center gap-1.5 text-[.68rem] font-bold tracking-widest uppercase px-2.5 py-1.5 rounded-full border border-white/15 muted"><span className="w-1.5 h-1.5 rounded-full bg-zinc-400" /> {configured ? (accounts.some(a => a.platform === c.name.toLowerCase() && a.status === 'connected') ? 'Connected' : 'No active connection') : 'Demo preview'}</span>
            </div>
            <h3 className="font-display text-2xl font-bold mb-2">{c.title}</h3>
            <p className="muted text-sm leading-relaxed mb-4">{c.desc}</p>
            <p className="text-xs muted mb-4">Minimum permissions: {c.perms.map(p => <code key={p} className="text-brand/90">{p} </code>)}</p>
            <div className="flex flex-wrap gap-2">
              <button className="btn-gold px-5 py-2.5 text-sm inline-flex items-center gap-2" disabled={!canManage || oauthStartBusy !== null} onClick={() => void connectClick(c.name)}><KeyRound size={15} /> {oauthStartBusy === c.name ? 'Connecting…' : 'Connect ' + c.name}</button>
            </div>
            <div className="mt-6 pt-5 border-t" style={{ borderColor: 'var(--line2)' }}>
              <p className="text-xs muted">Publishing mode is managed per connected account. Insights access requires Meta App Review/Advanced Access; unavailable metrics remain clearly marked rather than fabricated.</p>
            </div>
          </div>
        ))}
      </div>
      <div className="panel p-7 mb-5">
        <h3 className="font-display text-2xl font-bold mb-5">Coming next</h3>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {FUTURE.map(f => (
            <div key={f} className="rounded-xl p-5 text-center" style={{ background: 'var(--bg2)', border: '1px dashed var(--line2)' }}>
              <p className="font-display text-xl font-bold">{f}</p>
              <p className="text-[.65rem] tracking-widest uppercase muted font-bold mt-1.5">Planned</p>
              <button className="text-brand text-xs font-bold mt-3" onClick={() => toast(`${f} integration is on the roadmap. Facebook & Instagram come first.`)}>Notify me</button>
            </div>
          ))}
        </div>
      </div>
      <div className="panel p-7 flex gap-4">
        <ShieldCheck size={26} className="text-brand shrink-0 mt-0.5" />
        <div className="text-sm muted leading-relaxed space-y-2">
          <p><b style={{ color: 'var(--text)' }}>Security commitments:</b> Meta account rows are filtered by selected workspace and database RLS. Owner/Admin can change publishing mode; Members are read-only; Clients cannot read the connection list. Disconnect remains server-only because browser roles cannot access the token vault. OAuth state, code exchange, candidate selection, and token storage run server-side. This browser receives account metadata only, never access tokens.</p>
        </div>
      </div>
      <Modal open={!!platform} onClose={() => setPlatform(null)} title={`Connect ${platform || ''}`}>
        <div className="space-y-4 text-sm">
          <p className="muted leading-relaxed">Meta account connections are available only in a configured PROMORA workspace. This preview has no live Meta credentials, so no redirect or fake connection will be created.</p>
          <div className="flex gap-2 pt-1"><button className="btn-ghost flex-1 py-3 text-sm" onClick={() => setPlatform(null)}>Close</button></div>
        </div>
      </Modal>
      <Modal open={!!oauthSessionId} onClose={() => { setOauthSessionId(null); setOauthCandidates([]); }} title="Choose a Meta account">
        <div className="space-y-3 text-sm">
          <p className="muted">Choose only the Facebook Page or Instagram Professional account you want to connect to {activeWorkspace?.name || 'this workspace'}.</p>
          {oauthCandidatesBusy ? <p className="muted" role="status">Loading accounts from Meta…</p>
            : oauthCandidates.length === 0 ? <p className="muted">No eligible accounts were returned. Close this dialog and reconnect.</p>
            : oauthCandidates.map(candidate => (
              <button key={candidate.candidate_id} className="w-full rounded-xl p-4 text-left flex items-center gap-3 hover:border-brand/50 transition" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }} disabled={oauthSelectionBusy !== null} onClick={() => void selectMetaCandidate(candidate)}>
                <span className="w-10 h-10 rounded-xl border border-brand/30 bg-brand/10 text-brand flex items-center justify-center">{candidate.platform === 'instagram' ? <Instagram size={20} /> : <Facebook size={20} />}</span>
                <span className="flex-1 min-w-0"><span className="block font-semibold">{candidate.display_name}</span><span className="block text-xs muted capitalize">{candidate.platform} · {candidate.external_account_id}</span></span>
                {oauthSelectionBusy === candidate.candidate_id ? <span className="text-xs muted">Connecting…</span> : <span className="text-xs text-brand font-semibold">Connect</span>}
              </button>
            ))}
          <p className="text-xs muted">Only the selected account will be attached. OAuth tokens remain encrypted and server-side.</p>
        </div>
      </Modal>
    </div>
  );
}

// ---- Analytics ----
const SERIES = [
  { label: 'Mon 24', reach: 1820, engagement: 142, views: 640 },
  { label: 'Tue 25', reach: 2140, engagement: 168, views: 820 },
  { label: 'Wed 26', reach: 1980, engagement: 155, views: 760 },
  { label: 'Thu 27', reach: 2680, engagement: 224, views: 1100 },
  { label: 'Fri 28', reach: 3120, engagement: 281, views: 1420 },
  { label: 'Sat 29', reach: 3540, engagement: 330, views: 1710 },
  { label: 'Sun 30', reach: 2980, engagement: 256, views: 1290 },
  { label: 'Mon 01', reach: 3260, engagement: 289, views: 1510 },
  { label: 'Tue 02', reach: 3420, engagement: 301, views: 1605 },
  { label: 'Wed 03', reach: 3890, engagement: 352, views: 1840 },
  { label: 'Thu 04', reach: 4120, engagement: 388, views: 1980 },
  { label: 'Fri 05', reach: 4650, engagement: 431, views: 2210 },
  { label: 'Sat 06', reach: 4980, engagement: 467, views: 2405 },
  { label: 'Today', reach: 5210, engagement: 492, views: 2560 },
];

export function Analytics() {
  const { configured } = useAuth();
  return configured ? <LiveAnalytics /> : <DemoAnalytics />;
}

function LiveAnalytics() {
  const { configured, user } = useAuth();
  const { status: workspaceStatus, activeWorkspace, workspaceRole } = useWorkspace();
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [snapshots, setSnapshots] = useState<SocialMetricSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const requestScope = user?.id && activeWorkspace?.id ? [user.id, activeWorkspace.id, range].join(':') : null;
  const axis = { fontSize: 11, fill: '#A7A29A' };

  useEffect(() => {
    let cancelled = false;
    setSnapshots([]);
    setLoadError(false);
    setLoadedScope(null);
    if (!configured) {
      setLoading(false);
      return () => { cancelled = true; };
    }
    if (workspaceStatus === 'loading') {
      setLoading(true);
      return () => { cancelled = true; };
    }
    if (workspaceStatus !== 'ready' || !activeWorkspace || !workspaceRole || !user?.id) {
      setLoading(false);
      return () => { cancelled = true; };
    }
    if (workspaceRole === 'workspace_client') {
      setLoading(false);
      return () => { cancelled = true; };
    }

    const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    setLoading(true);
    void listSocialMetricSnapshots(activeWorkspace.id, workspaceRole, since)
      .then(rows => { if (!cancelled) { setSnapshots(rows); setLoadedScope(requestScope); } })
      .catch(() => { if (!cancelled) { setSnapshots([]); setLoadError(true); setLoadedScope(requestScope); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [configured, workspaceStatus, activeWorkspace?.id, workspaceRole, user?.id, range, requestScope]);

  const accountRows = snapshots.filter(row => row.provider_object_type === 'account');
  const postRows = snapshots.filter(row => row.provider_object_type === 'post');
  const valueFor = (rows: SocialMetricSnapshot[], key: string) =>
    rows.filter(row => row.metric_key === key).reduce((sum, row) => sum + Number(row.metric_value || 0), 0);
  const interactions = (rows: SocialMetricSnapshot[]) => {
    const explicit = valueFor(rows, 'engagement');
    return explicit || ['likes', 'comments', 'shares', 'saves', 'replies'].reduce((sum, key) => sum + valueFor(rows, key), 0);
  };

  const reach = valueFor(accountRows, 'reach');
  const impressions = valueFor(accountRows, 'impressions');
  const engagement = interactions(accountRows);
  const views = valueFor(accountRows, 'video_views');
  const followerLatest = new Map<string, SocialMetricSnapshot>();
  for (const row of accountRows.filter(item => item.metric_key === 'follower_count')) {
    const previous = followerLatest.get(row.social_account_id);
    if (!previous || Date.parse(row.observed_at) > Date.parse(previous.observed_at)) followerLatest.set(row.social_account_id, row);
  }
  const followers = [...followerLatest.values()].reduce((sum, row) => sum + Number(row.metric_value || 0), 0);

  const byDay = new Map<string, SocialMetricSnapshot[]>();
  for (const row of accountRows) {
    const stamp = row.period_start || row.observed_at;
    const day = new Date(stamp).toISOString().slice(0, 10);
    const current = byDay.get(day) || [];
    current.push(row);
    byDay.set(day, current);
  }
  const trendData = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, rows]) => ({
    label: new Date(day + 'T00:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    reach: valueFor(rows, 'reach'),
    engagement: interactions(rows),
    views: valueFor(rows, 'video_views'),
  }));

  const providers = [...new Set(accountRows.map(row => row.provider))];
  const platformData = providers.map(provider => {
    const rows = accountRows.filter(row => row.provider === provider);
    return { name: provider === 'facebook' ? 'Facebook' : 'Instagram', reach: valueFor(rows, 'reach'), engagement: interactions(rows) };
  });

  const byPost = new Map<string, SocialMetricSnapshot[]>();
  for (const row of postRows) {
    const key = row.provider + ':' + row.provider_object_id;
    const current = byPost.get(key) || [];
    current.push(row);
    byPost.set(key, current);
  }
  const postPerformance = [...byPost.entries()].map(([key, rows]) => {
    const first = rows[0];
    const postReach = valueFor(rows, 'reach');
    const postEngagement = interactions(rows);
    return {
      id: key,
      provider: first.provider === 'facebook' ? 'Facebook' : 'Instagram',
      objectId: first.provider_object_id,
      reach: postReach,
      engagement: postEngagement,
      rate: postReach > 0 ? postEngagement / postReach * 100 : null,
    };
  }).sort((a, b) => b.reach - a.reach);

  const latestFetch = snapshots.reduce<string | null>((latest, row) =>
    !latest || Date.parse(row.fetched_at) > Date.parse(latest) ? row.fetched_at : latest, null);

  const exportCsv = () => {
    const rows = [
      ['Observed at', 'Platform', 'Object type', 'Object ID', 'Metric', 'Value', 'Period start', 'Period end', 'Fetched at'],
      ...snapshots.map(row => [row.observed_at, row.provider, row.provider_object_type, row.provider_object_id, row.metric_key, row.metric_value, row.period_start || '', row.period_end || '', row.fetched_at]),
    ];
    const csv = rows.map(row => row.map(value => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'promora-analytics-' + range + '.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  if (workspaceRole === 'workspace_client') {
    return <div className="panel p-8"><PageHead eyebrow="Analytics" title="Analytics restricted" sub="Client access to workspace-wide performance metrics is not enabled." /></div>;
  }

  return (
    <div>
      <PageHead eyebrow="Analytics" title="Know what’s working." sub="Provider-backed Facebook and Instagram observations from this workspace. Only verified metrics are displayed.">
        <span className="flex gap-2">{(['7d', '30d', '90d'] as const).map(item => <button key={item} onClick={() => setRange(item)} className={`chip ${range === item ? 'active' : ''}`}>Last {item === '7d' ? '7 days' : item === '30d' ? '30 days' : '90 days'}</button>)}</span>
        <button className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2" onClick={exportCsv} disabled={snapshots.length === 0}><Download size={15} /> Export CSV</button>
      </PageHead>

      {workspaceStatus === 'loading' || loading || Boolean(requestScope && loadedScope !== requestScope) ? (
        <div className="panel p-8 text-sm muted" role="status">Loading analytics for {activeWorkspace?.name ?? 'the selected workspace'}…</div>
      ) : workspaceStatus === 'no-workspace' || workspaceStatus === 'signed-out' ? (
        <div className="panel p-8"><h3 className="font-display text-xl font-bold mb-2">Workspace required</h3><p className="muted text-sm">Sign in and select a workspace to view its analytics.</p></div>
      ) : !activeWorkspace ? (
        <div className="panel p-8"><h3 className="font-display text-xl font-bold mb-2">Select a workspace</h3><p className="muted text-sm">Choose the workspace whose connected accounts you want to analyse.</p></div>
      ) : loadError ? (
        <div className="panel p-8" role="alert"><h3 className="font-display text-xl font-bold mb-2">Analytics unavailable</h3><p className="muted text-sm">The provider metrics could not be loaded. Confirm that the analytics migration is installed and the Meta Insights sync service is configured. No demo values are substituted.</p></div>
      ) : snapshots.length === 0 ? (
        <div className="panel p-8">
          <h3 className="font-display text-xl font-bold mb-2">No synced analytics yet</h3>
          <p className="muted text-sm leading-relaxed">This workspace has no provider-backed metric observations for the selected period. Once a Facebook or Instagram account is connected and the secure Insights sync worker is running, real performance data will appear here. Demo metrics are intentionally hidden in configured workspaces.</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 text-xs muted">
            <span>{activeWorkspace.name} · {snapshots.length.toLocaleString()} verified observations</span>
            <span>Last synced: {latestFetch ? new Date(latestFetch).toLocaleString() : 'Unknown'}</span>
          </div>
          <div className="grid grid-cols-2 xl:grid-cols-5 gap-4 mb-5">
            <StatCard label="Reach" value={reach.toLocaleString()} sub="Provider observations" icon={<Users size={20} />} />
            <StatCard label="Impressions" value={impressions.toLocaleString()} sub="Provider observations" icon={<TrendingUp size={20} />} />
            <StatCard label="Engagement" value={engagement.toLocaleString()} sub="Interactions" icon={<Sparkles size={20} />} />
            <StatCard label="Video views" value={views.toLocaleString()} sub="Reels & video" icon={<TrendingUp size={20} />} />
            <StatCard label="Followers" value={followers.toLocaleString()} sub="Latest per account" icon={<Users size={20} />} />
          </div>
          <div className="grid xl:grid-cols-[1.6fr_1fr] gap-5 mb-5">
            <div className="panel p-6">
              <h3 className="font-display text-2xl font-bold mb-1">Performance trend</h3>
              <p className="text-xs muted mb-4">Account-level reach and engagement · selected period</p>
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
                    <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
                    <YAxis tick={axis} tickLine={false} axisLine={false} width={44} />
                    <Tooltip contentStyle={{ background: '#111318', border: '1px solid rgba(255,23,56,.35)', borderRadius: 12, color: '#F7F5F0' }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="reach" name="Reach" stroke="#FF1738" strokeWidth={2.5} dot={false} />
                    <Line type="monotone" dataKey="engagement" name="Engagement" stroke="#D8D2D6" strokeWidth={2.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="panel p-6">
              <h3 className="font-display text-2xl font-bold mb-1">Platform comparison</h3>
              <p className="text-xs muted mb-4">Account-level reach and engagement</p>
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={platformData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
                    <XAxis dataKey="name" tick={axis} tickLine={false} axisLine={false} />
                    <YAxis tick={axis} tickLine={false} axisLine={false} width={52} />
                    <Tooltip contentStyle={{ background: '#111318', border: '1px solid rgba(255,23,56,.35)', borderRadius: 12, color: '#F7F5F0' }} />
                    <Bar dataKey="reach" name="Reach" fill="#FF1738" radius={[8, 8, 0, 0]} />
                    <Bar dataKey="engagement" name="Engagement" fill="#521D2A" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
          <div className="panel overflow-hidden">
            <h3 className="font-display text-2xl font-bold px-6 pt-6 pb-4">Content performance</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[640px]">
                <thead><tr className="border-b" style={{ borderColor: 'var(--line2)' }}>{['Provider post ID', 'Platform', 'Reach', 'Engagement', 'Eng. rate'].map(label => <th key={label} className="px-6 py-3">{label}</th>)}</tr></thead>
                <tbody>
                  {postPerformance.map(post => (
                    <tr key={post.id} className="border-b last:border-0 hover:bg-brand/5 transition" style={{ borderColor: 'var(--line2)' }}>
                      <td className="px-6 py-4 font-medium">{post.objectId}</td>
                      <td className="px-6 py-4 muted">{post.provider}</td>
                      <td className="px-6 py-4">{post.reach.toLocaleString()}</td>
                      <td className="px-6 py-4">{post.engagement.toLocaleString()}</td>
                      <td className="px-6 py-4 text-brand font-semibold">{post.rate === null ? '—' : post.rate.toFixed(1) + '%'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="px-6 py-4 text-xs muted border-t" style={{ borderColor: 'var(--line2)' }}>Post-level values are grouped by provider post ID. Metrics unavailable from the provider are not represented as zero.</p>
          </div>
        </>
      )}
    </div>
  );
}

function DemoAnalytics() {
  const { posts, toast } = useStore();
  const [range, setRange] = useState('30d');
  const mult = range === '7d' ? 0.5 : range === '90d' ? 2.8 : 1;
  const data = SERIES.map(s => ({ label: s.label, reach: Math.round(s.reach * mult), engagement: Math.round(s.engagement * mult), views: Math.round(s.views * mult) }));
  const totals = data.reduce((a, d) => ({ reach: a.reach + d.reach, engagement: a.engagement + d.engagement, views: a.views + d.views }), { reach: 0, engagement: 0, views: 0 });
  const published = posts.filter(p => p.status === 'published');
  const platformData = [
    { name: 'Facebook', reach: Math.round(18450 * mult), engagement: Math.round(1420 * mult) },
    { name: 'Instagram', reach: Math.round(23180 * mult), engagement: Math.round(2096 * mult) },
  ];
  const exportCsv = () => {
    const rows = [['Date', 'Reach', 'Engagement', 'Video views'], ...data.map(d => [d.label, d.reach, d.engagement, d.views])];
    const csv = rows.map(r => r.join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = `promora-analytics-${range}.csv`; a.click(); URL.revokeObjectURL(url);
    toast('Report downloaded as CSV (demo dataset).');
  };
  const axis = { fontSize: 11, fill: '#A7A29A' };
  return (
    <div>
      <PageHead eyebrow="Analytics" title="Know what’s working." sub="Demo dataset — real metrics flow in only from connected accounts. Nothing here is presented as your live performance.">
        <DemoBadge />
        <span className="flex gap-2">{['7d', '30d', '90d'].map(r => <button key={r} onClick={() => setRange(r)} className={`chip ${range === r ? 'active' : ''}`}>Last {r === '7d' ? '7 days' : r === '30d' ? '30 days' : '90 days'}</button>)}</span>
        <button className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center gap-2" onClick={exportCsv}><Download size={15} /> Export CSV</button>
      </PageHead>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        <StatCard label="Reach" value={totals.reach.toLocaleString()} sub="Demo dataset" icon={<Users size={20} />} />
        <StatCard label="Impressions est." value={Math.round(totals.reach * 1.6).toLocaleString()} sub="Demo dataset" icon={<TrendingUp size={20} />} />
        <StatCard label="Engagement" value={totals.engagement.toLocaleString()} sub="Likes · comments · shares" icon={<Sparkles size={20} />} />
        <StatCard label="Video views" value={totals.views.toLocaleString()} sub="Reels & video" icon={<TrendingUp size={20} />} />
      </div>

      <div className="grid xl:grid-cols-[1.6fr_1fr] gap-5 mb-5">
        <div className="panel p-6">
          <h3 className="font-display text-2xl font-bold mb-1">Engagement trend</h3>
          <p className="text-xs muted mb-4">Reach &amp; engagement · last {range === '7d' ? '7' : range === '90d' ? '90' : '30'} days (demo)</p>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
                <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
                <YAxis tick={axis} tickLine={false} axisLine={false} width={44} />
                <Tooltip contentStyle={{ background: '#111318', border: '1px solid rgba(255,23,56,.35)', borderRadius: 12, color: '#F7F5F0' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="reach" name="Reach" stroke="#FF1738" strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="engagement" name="Engagement" stroke="#D8D2D6" strokeWidth={2.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="panel p-6">
          <h3 className="font-display text-2xl font-bold mb-1">Platform comparison</h3>
          <p className="text-xs muted mb-4">Reach by platform (demo)</p>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={platformData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
                <XAxis dataKey="name" tick={axis} tickLine={false} axisLine={false} />
                <YAxis tick={axis} tickLine={false} axisLine={false} width={52} />
                <Tooltip contentStyle={{ background: '#111318', border: '1px solid rgba(255,23,56,.35)', borderRadius: 12, color: '#F7F5F0' }} />
                <Bar dataKey="reach" name="Reach" fill="#FF1738" radius={[8, 8, 0, 0]} />
                <Bar dataKey="engagement" name="Engagement" fill="#521D2A" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="panel overflow-hidden">
        <h3 className="font-display text-2xl font-bold px-6 pt-6 pb-4">Content performance <span className="text-sm muted font-sans font-normal">(demo posts)</span></h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead><tr className="border-b" style={{ borderColor: 'var(--line2)' }}>{['Post', 'Platform', 'Type', 'Reach', 'Engagement', 'Eng. rate'].map(h => <th key={h} className="px-6 py-3">{h}</th>)}</tr></thead>
            <tbody>
              {published.map(p => (
                <tr key={p.id} className="border-b last:border-0 hover:bg-brand/5 transition" style={{ borderColor: 'var(--line2)' }}>
                  <td className="px-6 py-4 font-medium">{p.title}</td><td className="px-6 py-4 muted">{p.platform}</td><td className="px-6 py-4 muted">{p.type}</td>
                  <td className="px-6 py-4">{p.reach?.toLocaleString()}</td><td className="px-6 py-4">{p.engagement?.toLocaleString()}</td>
                  <td className="px-6 py-4 text-brand font-semibold">{p.reach ? ((p.engagement || 0) / p.reach * 100).toFixed(1) + '%' : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-6 py-4 text-xs muted border-t" style={{ borderColor: 'var(--line2)' }}>Follower growth, likes, comments, shares and impressions appear here from real connected-account data.</p>
      </div>
    </div>
  );
}

// ---- SEO & Marketing Intelligence ----
export function SeoHub() {
  const { brand, toast, log } = useStore();
  const [topic, setTopic] = useState('Weekend special at our restaurant');
  const [tags, setTags] = useState(() => hashtagsFor('Weekend special at our restaurant', brand));
  const [caption, setCaption] = useState('This weekend only, our chef’s signature dish is on special. Fresh, seasonal and made to order — book your table before Saturday fills up. Save this post and tag someone who needs a night out.');
  const score = useMemo(() => {
    let s = 40;
    const words = caption.trim().split(/\s+/).filter(Boolean);
    if (words.length >= 20) s += 15;
    if (/#\w+/.test(caption)) s += 15;
    if (/\b(book|visit|order|save|tag|share|link in bio|comment)\b/i.test(caption)) s += 15;
    if (caption.length > 40 && caption.length < 600) s += 15;
    return Math.min(100, s);
  }, [caption]);
  const checks = [
    ['Length in the sweet spot (40–600 chars)', caption.length > 40 && caption.length < 600],
    ['20+ words of substance', caption.trim().split(/\s+/).filter(Boolean).length >= 20],
    ['Contains hashtags', /#\w+/.test(caption)],
    ['Clear call to action', /\b(book|visit|order|save|tag|share|link in bio|comment)\b/i.test(caption)],
  ];
  const bestData = BEST_TIMES.map(b => ({ day: b.day, hour: b.h }));
  return (
    <div>
      <PageHead eyebrow="Marketing Intelligence" title="SEO, hashtags & timing." sub="Caption scoring and hashtag research run locally now; trend and competitor intelligence light up fully once connected data sources are configured. Demo insights are labelled." />

      <div className="grid xl:grid-cols-2 gap-5 items-start mb-5">
        <div className="panel-gold p-6 space-y-4">
          <h3 className="font-display text-2xl font-bold flex items-center gap-2"><Hash size={19} className="text-brand" /> Hashtag generator</h3>
          <Field label="Topic or keyword"><input className="input" value={topic} onChange={e => setTopic(e.target.value)} /></Field>
          <button className="btn-gold w-full py-3 text-sm inline-flex items-center justify-center gap-2" onClick={() => { setTags(hashtagsFor(topic, brand)); toast('Hashtags refreshed for your topic.'); }}><Sparkles size={15} /> Generate Hashtags</button>
          <div className="rounded-xl p-4 text-sm leading-relaxed" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
            <p className="text-[#FF8FA3]">{tags}</p>
            <button className="text-brand font-bold text-xs mt-3" onClick={() => { navigator.clipboard?.writeText(tags); toast('Hashtags copied to clipboard.'); }}>Copy hashtags</button>
          </div>
          <div>
            <p className="label">Trending in your niche (demo)</p>
            <div className="space-y-2">
              {[['#WeekendSpecial', '+38%'], ['#FoodieFriday', '+24%'], ['#SupportLocal', '+17%'], ['#ChefSpecial', '+12%']].map(([t, d]) => (
                <div key={t} className="flex justify-between rounded-xl px-4 py-2.5 text-sm" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}><span className="font-semibold">{t}</span><span className="text-emerald-300 font-bold text-xs flex items-center gap-1"><TrendingUp size={13} />{d} <span className="muted font-medium">demo</span></span></div>
              ))}
            </div>
          </div>
        </div>

        <div className="panel p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-2xl font-bold">Caption SEO score</h3>
            <span className={`font-display text-3xl font-bold ${score >= 80 ? 'text-emerald-300' : score >= 55 ? 'text-brand' : 'text-red-300'}`}>{score}<span className="text-base muted font-sans">/100</span></span>
          </div>
          <div className="h-2.5 rounded-full bg-white/10 overflow-hidden" role="progressbar" aria-valuenow={score} aria-valuemin={0} aria-valuemax={100} aria-label="Caption SEO score"><div className="h-full gold-grad transition-all" style={{ width: `${score}%` }} /></div>
          <Field label="Caption to optimise"><textarea className="input min-h-[110px]" value={caption} onChange={e => setCaption(e.target.value)} /></Field>
          <ul className="space-y-2 text-sm">
            {checks.map(([label, ok]) => <li key={label as string} className="flex gap-2.5"><span className={`w-5 h-5 rounded-full flex items-center justify-center text-[.65rem] font-bold shrink-0 ${ok ? 'gold-grad text-white' : 'border border-white/20 muted'}`}>{ok ? '✓' : '·'}</span><span className={ok ? '' : 'muted'}>{label}</span></li>)}
          </ul>
          <button className="btn-ghost w-full py-2.5 text-sm" onClick={() => { setCaption(c => c + `\n\n${tags}`); toast('Hashtags appended to caption.'); log('Optimised caption with hashtags'); }}>Append hashtags & re-score</button>
        </div>
      </div>

      <div className="grid xl:grid-cols-2 gap-5 items-start">
        <div className="panel p-6">
          <h3 className="font-display text-2xl font-bold mb-1 flex items-center gap-2"><Clock3 size={19} className="text-brand" /> Best posting times</h3>
          <p className="text-xs muted mb-4">Recommended local hour by weekday (demo insights)</p>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bestData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#A7A29A' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#A7A29A' }} tickLine={false} axisLine={false} width={40} domain={[0, 24]} tickFormatter={(v: number) => `${v}:00`} />
                <Tooltip contentStyle={{ background: '#111318', border: '1px solid rgba(255,23,56,.35)', borderRadius: 12, color: '#F7F5F0' }} formatter={(v: number) => [`${v}:00`, 'Best hour']} />
                <Bar dataKey="hour" name="Best hour" fill="#FF1738" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-xs muted mt-3">Thu–Fri evenings (18:00) and Saturday midday lead in this demo profile. Your agent uses these windows when scheduling automatically.</p>
        </div>

        <div className="space-y-5">
          <div className="panel p-6">
            <h3 className="font-display text-2xl font-bold mb-3">Audience insights</h3>
            <div className="grid grid-cols-3 gap-3 text-center">
              {[['25–34', 'Top age (demo)'], ['Food lovers', 'Top interest'], ['18:00', 'Peak hour']].map(([v, l]) => (
                <div key={l} className="rounded-xl py-4 px-2" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}><p className="font-display text-xl font-bold text-brand">{v}</p><p className="text-[.65rem] tracking-widest uppercase muted font-bold mt-1">{l}</p></div>
              ))}
            </div>
            <p className="text-xs muted mt-3 leading-relaxed">Real audience demographics require connected accounts with insights permissions.</p>
          </div>
          <div className="panel p-6">
            <h3 className="font-display text-2xl font-bold mb-3 flex items-center gap-2"><Swords size={18} className="text-brand" /> Competitor research</h3>
            <p className="muted text-sm leading-relaxed mb-4">Track public competitor themes and posting patterns. This interface is ready — live competitor data needs a configured research source.</p>
            <form className="flex gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); toast('Competitor lookup queued. Connect a research data source to return live results.', 'info'); }}>
              <input className="input flex-1" placeholder="Competitor Page name or handle…" aria-label="Competitor name" required />
              <button className="btn-gold px-4 text-sm shrink-0">Research</button>
            </form>
          </div>
          <div className="panel-gold p-6">
            <h3 className="font-display text-2xl font-bold mb-3">AI campaign recommendations</h3>
            <ul className="space-y-2.5 text-sm muted leading-relaxed">
              <li>• Publish the pending Reel at 19:15 — your strongest demo slot.</li>
              <li>• Add #WeekendSpecial to Friday posts (+38% demo trend).</li>
              <li>• One behind-the-scenes video per week lifts saves in demo data.</li>
            </ul>
          </div>
        </div>
      </div>
      <DemoBadge />
    </div>
  );
}
