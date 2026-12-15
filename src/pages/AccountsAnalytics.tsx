import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { Facebook, Instagram, ShieldCheck, KeyRound, Unplug, Settings2, Download, TrendingUp, Hash, Sparkles, Clock3, Users, Swords } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { PageHead, StatCard, DemoBadge, Field, Modal, Toggle } from '../components/ui';
import { useStore, hashtagsFor, BEST_TIMES } from '../lib/store';

const FUTURE = ['YouTube', 'TikTok', 'LinkedIn', 'Pinterest'];

export function SocialAccounts() {
  const { toast, log, workspaceId } = useStore();
  const { session, configured } = useAuth();
  const [platform, setPlatform] = useState<'Facebook' | 'Instagram' | null>(null);
  const [modes, setModes] = useState({ Facebook: 'Automatic', Instagram: 'Automatic' } as Record<'Facebook' | 'Instagram', string>);
  const [metaSession, setMetaSession] = useState('');
  const [candidates, setCandidates] = useState<Array<{ candidate_id: string; platform: string; display_name: string; external_account_id: string }>>([]);
  const [connecting, setConnecting] = useState(false);
  const [selecting, setSelecting] = useState('');
  const [connectedAccounts, setConnectedAccounts] = useState<Array<{ id: string; platform: string; display_name: string; status: string }>>([]);
  const [disconnecting, setDisconnecting] = useState('');

  const connectClick = (p: 'Facebook' | 'Instagram') => setPlatform(p);
  // The server handles Meta's callback, code exchange and token storage.
  // The browser receives only an opaque, short-lived session identifier.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('meta_oauth');
    const sessionId = params.get('meta_session');
    if (!status && !sessionId) return;
    window.history.replaceState({}, '', window.location.pathname);
    if (status === 'select_account' && sessionId) {
      setMetaSession(sessionId);
      if (!supabase) { toast('Supabase is not configured. No account was connected.', 'err'); return; }
      void supabase.functions.invoke('meta-oauth', { body: { action: 'candidates', session_id: sessionId } }).then(({ data, error }) => {
        if (error || !Array.isArray(data?.candidates)) { toast('Could not load authorised Meta accounts. Please restart connection.', 'err'); return; }
        setCandidates(data.candidates);
        toast('Meta authorisation received. Choose the account to connect.', 'info');
      });
    } else {
      const messages: Record<string, string> = {
        denied: 'Meta authorisation was cancelled.',
        not_configured: 'Meta server credentials are not configured yet.',
        invalid_state: 'Meta security state was invalid or expired. Please restart.',
        no_accounts: 'No Instagram account or Facebook Page was shared with this PROMORA connection. Check the assets selected in your Meta login configuration.',
        provider_error: 'Meta could not complete account discovery. Please check app permissions.',
      };
      toast(messages[status || ''] || 'Meta connection could not be completed.', 'err');
    }
  }, [toast]);

  useEffect(() => {
    let active = true;
    const loadConnected = async () => {
      if (!supabase || !configured || !workspaceId || !session?.user.id) {
        setConnectedAccounts([]);
        return;
      }
      const { data, error } = await supabase.from('social_accounts')
        .select('id,platform,display_name,status')
        .eq('workspace_id', workspaceId);
      if (!active) return;
      if (error) { setConnectedAccounts([]); return; }
      setConnectedAccounts((data || []) as Array<{ id: string; platform: string; display_name: string; status: string }>);
    };
    void loadConnected();
    return () => { active = false; };
  }, [configured, workspaceId, session?.user.id]);

  const attemptOAuth = async () => {
    if (!supabase || !configured || !session?.access_token || !workspaceId || !platform) {
      toast('Sign in and select an active workspace before connecting Meta.', 'err'); return;
    }
    setConnecting(true);
    try {
      const { data, error } = await supabase.functions.invoke('meta-oauth', {
        body: { action: 'start', workspace_id: workspaceId, platform: platform.toLowerCase() },
      });
      if (error || typeof data?.authorization_url !== 'string') {
        toast(data?.error === 'instagram_unified_login_not_configured'
          ? 'Instagram Unified Login Configuration ID is missing from the server settings. No connection was made.'
          : data?.error === 'meta_oauth_not_configured'
            ? 'Meta server credentials are not configured. No connection was made.'
            : 'Could not start secure Meta connection. No account was connected.', 'err');
        return;
      }
      window.location.assign(data.authorization_url);
    } catch {
      toast('Meta connection could not be started. No account was connected.', 'err');
    } finally {
      setConnecting(false);
    }
  };

  const disconnectMetaAccount = async (accountId: string, displayName: string) => {
    if (!supabase) return;
    setDisconnecting(accountId);
    try {
      const { data, error } = await supabase.functions.invoke('meta-oauth', {
        body: { action: 'disconnect', social_account_id: accountId },
      });
      if (error || !data?.disconnected) { toast('Could not remove the social connection. No local changes were confirmed.', 'err'); return; }
      setConnectedAccounts(current => current.filter(item => item.id !== accountId));
      toast(`${displayName} disconnected from PROMORA. Meta app access may remain until revoked in Facebook settings.`, 'info');
      log(`Removed PROMORA connection: ${displayName}`);
    } catch {
      toast('Disconnect failed. Please retry.', 'err');
    } finally { setDisconnecting(''); }
  };

  const chooseMetaAccount = async (candidateId: string) => {
    if (!supabase || !metaSession) return;
    setSelecting(candidateId);
    try {
      const { data, error } = await supabase.functions.invoke('meta-oauth', {
        body: { action: 'select', session_id: metaSession, candidate_id: candidateId },
      });
      if (error || !data?.connected) { toast('Account could not be saved securely. Please retry Meta connection.', 'err'); return; }
      setCandidates(current => current.filter(item => item.candidate_id !== candidateId));
      setConnectedAccounts(current => [...current.filter(item => item.id !== data.account.id), { id: data.account.id, platform: data.account.platform, display_name: data.account.display_name, status: 'connected' }]);
      if (!candidates.some(item => item.candidate_id !== candidateId)) setMetaSession('');
      toast(`${data.account.display_name} connected successfully.`);
      log(`Connected ${data.account.platform} account: ${data.account.display_name}`);
    } catch {
      toast('Account connection failed. No success was recorded.', 'err');
    } finally { setSelecting(''); }
  };

  const cards = [
    { name: 'Facebook' as const, icon: <Facebook size={24} />, title: 'Facebook Pages', desc: 'Publish posts and videos to the Pages you authorise. PROMORA selects only Pages you pick — never your personal password.', perms: ['pages_show_list', 'pages_manage_posts', 'publish_video'] },
    { name: 'Instagram' as const, icon: <Instagram size={24} />, title: 'Instagram Professional Accounts', desc: 'Connect a Professional (Business/Creator) account shared with your Meta business portfolio to publish feed posts and Reels using Instagram Unified Login.', perms: ['instagram_basic', 'instagram_content_publish'] },
  ];

  return (
    <div>
      <PageHead eyebrow="Integrations" title="Social accounts" sub="Official Meta OAuth and Graph APIs only. Nothing shows as “connected” until you authorise it — PROMORA never requests or stores your social passwords." />
      <div className="grid md:grid-cols-2 gap-5 mb-5">
        {cards.map(c => (
          <div key={c.name} className="panel-gold p-7">
            <div className="flex items-start justify-between gap-3 mb-4">
              <span className="w-13 h-13 min-w-[52px] min-h-[52px] rounded-xl border border-gold/30 bg-gold/10 text-gold flex items-center justify-center">{c.icon}</span>
              {connectedAccounts.some(a => a.platform === c.name.toLowerCase() && a.status === 'expired')
                ? <span className="inline-flex items-center gap-1.5 text-[.68rem] font-bold tracking-widest uppercase px-2.5 py-1.5 rounded-full border border-amber-400/30 text-amber-300"><span className="w-1.5 h-1.5 rounded-full bg-amber-400" /> Reconnect required</span>
                : connectedAccounts.some(a => a.platform === c.name.toLowerCase() && a.status === 'connected')
                  ? <span className="inline-flex items-center gap-1.5 text-[.68rem] font-bold tracking-widest uppercase px-2.5 py-1.5 rounded-full border border-emerald-400/30 text-emerald-300"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> Connected</span>
                  : <span className="inline-flex items-center gap-1.5 text-[.68rem] font-bold tracking-widest uppercase px-2.5 py-1.5 rounded-full border border-white/15 muted"><span className="w-1.5 h-1.5 rounded-full bg-zinc-400" /> Not connected</span>}
            </div>
            <h3 className="font-display text-2xl font-bold mb-2">{c.title}</h3>
            <p className="muted text-sm leading-relaxed mb-4">{c.desc}</p>
            <p className="text-xs muted mb-4">Minimum permissions: {c.perms.map(p => <code key={p} className="text-gold/90">{p} </code>)}</p>
            <div className="flex flex-wrap gap-2">
              <button className="btn-gold px-5 py-2.5 text-sm inline-flex items-center gap-2" onClick={() => connectClick(c.name)}><KeyRound size={15} /> Connect {c.name}</button>

            </div>
            {connectedAccounts.filter(a => a.platform === c.name.toLowerCase() && a.status !== 'revoked').length > 0 && (
              <div className="mt-4 space-y-2">
                {connectedAccounts.filter(a => a.platform === c.name.toLowerCase() && a.status !== 'revoked').map(account => (
                  <div key={account.id} className="flex items-center justify-between gap-3 rounded-lg px-3 py-2" style={{ background: 'var(--bg2)' }}>
                    <div className="min-w-0">
                      <span className="block text-sm font-medium truncate">{account.display_name}</span>
                      {account.status === 'expired'
                        ? <span className="text-xs text-amber-300">Token expired — publishing paused until you reconnect.</span>
                        : account.status !== 'connected' && <span className="text-xs text-red-300">Connection needs attention.</span>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {account.status === 'expired' && <button className="btn-gold px-3 py-1.5 text-xs" onClick={() => connectClick(c.name)}>Reconnect</button>}
                      <button className="btn-ghost px-3 py-1.5 text-xs inline-flex items-center gap-1.5" disabled={!!disconnecting} onClick={() => void disconnectMetaAccount(account.id, account.display_name)}>
                        <Unplug size={13} /> {disconnecting === account.id ? 'Removing…' : 'Disconnect'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-6 pt-5 border-t" style={{ borderColor: 'var(--line2)' }}>
              <label className="flex items-center justify-between gap-3 text-sm"><span className="font-semibold">Publishing mode<span className="block text-xs muted font-normal mt-0.5">Applies per account once connected</span></span>
                <select className="input !w-auto !py-2 text-xs font-bold" value={modes[c.name]} onChange={e => { setModes({ ...modes, [c.name]: e.target.value }); toast(`${c.name} publishing mode: ${e.target.value}.`); log(`${c.name} mode set to ${e.target.value}`); }} aria-label={`${c.name} publishing mode`}>
                  <option>Automatic</option><option>Approval required</option>
                </select></label>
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
              <button className="text-gold text-xs font-bold mt-3" onClick={() => toast(`${f} integration is on the roadmap. Facebook & Instagram come first.`)}>Notify me</button>
            </div>
          ))}
        </div>
      </div>

      <div className="panel p-7 flex gap-4">
        <ShieldCheck size={26} className="text-gold shrink-0 mt-0.5" />
        <div className="text-sm muted leading-relaxed space-y-2">
          <p><b style={{ color: 'var(--text)' }}>Production security requirements:</b> Meta OAuth now uses server-side authorization-code exchange, encrypted token storage and Owner/Admin checks. A live connection still depends on configured Supabase secrets, Meta app setup and approved permissions. Automatic publishing, token refresh and provider-side permission revocation are not enabled; Disconnect removes the local PROMORA token and account link.</p>
        </div>
      </div>

      <Modal open={!!platform} onClose={() => setPlatform(null)} title={`Connect ${platform || ''}`}>
        <div className="space-y-4 text-sm">
          <p className="muted leading-relaxed">You’ll be redirected to Meta to sign in and choose exactly which {platform === 'Facebook' ? 'Pages' : 'Instagram Professional accounts shared with your business portfolio'} PROMORA may manage. Instagram permissions are controlled by the saved Unified Login configuration; Facebook uses the listed Page permissions.</p>
          <ol className="space-y-2 muted leading-relaxed list-decimal pl-5">
            <li>Configure Meta App ID, App Secret, Graph API version, callback URL, Preview return URL and encryption key as Supabase Edge Function secrets. For Instagram, also set META_INSTAGRAM_LOGIN_CONFIG_ID.</li>
            <li>Register the exact Supabase Edge Function callback URL in the Meta developer dashboard and request approval for the permissions required by your use case.</li>
            <li>After Meta authorises access, choose an authorised Page or assigned Instagram Professional account. Instagram Unified Login does not require a Facebook Page link. The server encrypts the selected token before saving it.</li>
          </ol>
          <div className="flex gap-2 pt-1">
            <button className="btn-gold flex-1 py-3 text-sm inline-flex items-center justify-center gap-2" onClick={() => void attemptOAuth()} disabled={connecting}><KeyRound size={15} /> {connecting ? 'Starting…' : 'Continue with Meta'}</button>
            <button className="btn-ghost px-5 text-sm" onClick={() => setPlatform(null)}>Cancel</button>
          </div>
          <p className="text-xs muted flex items-center gap-1.5"><Settings2 size={13} className="text-gold" /> Meta OAuth uses a server-side flow. Live connection still requires the Meta app, approved permissions and server secrets to be configured.</p>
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
                <Tooltip contentStyle={{ background: '#111318', border: '1px solid rgba(201,169,97,.35)', borderRadius: 12, color: '#F7F5F0' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="reach" name="Reach" stroke="#C9A961" strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="engagement" name="Engagement" stroke="#8FA8D8" strokeWidth={2.5} dot={false} />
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
                <Tooltip contentStyle={{ background: '#111318', border: '1px solid rgba(201,169,97,.35)', borderRadius: 12, color: '#F7F5F0' }} />
                <Bar dataKey="reach" name="Reach" fill="#C9A961" radius={[8, 8, 0, 0]} />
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
                <tr key={p.id} className="border-b last:border-0 hover:bg-gold/5 transition" style={{ borderColor: 'var(--line2)' }}>
                  <td className="px-6 py-4 font-medium">{p.title}</td><td className="px-6 py-4 muted">{p.platform}</td><td className="px-6 py-4 muted">{p.type}</td>
                  <td className="px-6 py-4">{p.reach?.toLocaleString()}</td><td className="px-6 py-4">{p.engagement?.toLocaleString()}</td>
                  <td className="px-6 py-4 text-gold font-semibold">{p.reach ? ((p.engagement || 0) / p.reach * 100).toFixed(1) + '%' : '—'}</td>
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
          <h3 className="font-display text-2xl font-bold flex items-center gap-2"><Hash size={19} className="text-gold" /> Hashtag generator</h3>
          <Field label="Topic or keyword"><input className="input" value={topic} onChange={e => setTopic(e.target.value)} /></Field>
          <button className="btn-gold w-full py-3 text-sm inline-flex items-center justify-center gap-2" onClick={() => { setTags(hashtagsFor(topic, brand)); toast('Hashtags refreshed for your topic.'); }}><Sparkles size={15} /> Generate Hashtags</button>
          <div className="rounded-xl p-4 text-sm leading-relaxed" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
            <p className="text-sky-300">{tags}</p>
            <button className="text-gold font-bold text-xs mt-3" onClick={() => { navigator.clipboard?.writeText(tags); toast('Hashtags copied to clipboard.'); }}>Copy hashtags</button>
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
            <span className={`font-display text-3xl font-bold ${score >= 80 ? 'text-emerald-300' : score >= 55 ? 'text-gold' : 'text-red-300'}`}>{score}<span className="text-base muted font-sans">/100</span></span>
          </div>
          <div className="h-2.5 rounded-full bg-white/10 overflow-hidden" role="progressbar" aria-valuenow={score} aria-valuemin={0} aria-valuemax={100} aria-label="Caption SEO score"><div className="h-full gold-grad transition-all" style={{ width: `${score}%` }} /></div>
          <Field label="Caption to optimise"><textarea className="input min-h-[110px]" value={caption} onChange={e => setCaption(e.target.value)} /></Field>
          <ul className="space-y-2 text-sm">
            {checks.map(([label, ok]) => <li key={label as string} className="flex gap-2.5"><span className={`w-5 h-5 rounded-full flex items-center justify-center text-[.65rem] font-bold shrink-0 ${ok ? 'gold-grad text-obsidian' : 'border border-white/20 muted'}`}>{ok ? '✓' : '·'}</span><span className={ok ? '' : 'muted'}>{label}</span></li>)}
          </ul>
          <button className="btn-ghost w-full py-2.5 text-sm" onClick={() => { setCaption(c => c + `\n\n${tags}`); toast('Hashtags appended to caption.'); log('Optimised caption with hashtags'); }}>Append hashtags & re-score</button>
        </div>
      </div>

      <div className="grid xl:grid-cols-2 gap-5 items-start">
        <div className="panel p-6">
          <h3 className="font-display text-2xl font-bold mb-1 flex items-center gap-2"><Clock3 size={19} className="text-gold" /> Best posting times</h3>
          <p className="text-xs muted mb-4">Recommended local hour by weekday (demo insights)</p>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bestData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#A7A29A' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#A7A29A' }} tickLine={false} axisLine={false} width={40} domain={[0, 24]} tickFormatter={(v: number) => `${v}:00`} />
                <Tooltip contentStyle={{ background: '#111318', border: '1px solid rgba(201,169,97,.35)', borderRadius: 12, color: '#F7F5F0' }} formatter={(v: number) => [`${v}:00`, 'Best hour']} />
                <Bar dataKey="hour" name="Best hour" fill="#C9A961" radius={[8, 8, 0, 0]} />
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
                <div key={l} className="rounded-xl py-4 px-2" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}><p className="font-display text-xl font-bold text-gold">{v}</p><p className="text-[.65rem] tracking-widest uppercase muted font-bold mt-1">{l}</p></div>
              ))}
            </div>
            <p className="text-xs muted mt-3 leading-relaxed">Real audience demographics require connected accounts with insights permissions.</p>
          </div>
          <div className="panel p-6">
            <h3 className="font-display text-2xl font-bold mb-3 flex items-center gap-2"><Swords size={18} className="text-gold" /> Competitor research</h3>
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
