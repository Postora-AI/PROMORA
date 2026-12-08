import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from './auth';
import { supabase } from './supabase';

export type Platform = 'Facebook' | 'Instagram' | 'Both';
export type PostStatus = 'draft' | 'scheduled' | 'pending-approval' | 'published' | 'failed';
export interface Post {
  id: string; title: string; caption: string; hashtags: string; platform: Platform;
  date: string; time: string; status: PostStatus; type: 'Post' | 'Video' | 'Reel';
  mode: 'Automatic' | 'Approval required'; reach?: number; engagement?: number; media?: string;
}
export interface AgentTask {
  id: string; actorId?: string; instruction: string; start: string; end: string; dailyPosts: number; dailyVideos: number;
  platforms: Platform; mode: 'Automatic' | 'Approval required'; status: 'Planning' | 'Running' | 'Paused' | 'Completed' | 'Needs attention' | 'Failed';
  progress: number; createdAt: string; creditsUsed: number;
}
export interface Notif { id: string; title: string; body: string; kind: string; read: boolean; time: string }
export interface Brand {
  name: string; website: string; industry: string; description: string; audience: string; location: string;
  language: string; tone: string; colors: string; products: string; objectives: string; preferences: string;
}
export interface Toast { id: number; msg: string; kind: 'ok' | 'err' | 'info' }

export const uid = () => Math.random().toString(36).slice(2, 9);
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
export const fmtDate = (s: string) => new Date(s + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const seedPosts: Post[] = [
  { id: 'p1', title: 'Signature dish showcase', caption: 'Crafted fresh every morning, finished with intention. Taste the craft behind every plate.', hashtags: '#Foodie #SignatureDish #FreshDaily', platform: 'Both', date: addDays(0), time: '12:30', status: 'scheduled', type: 'Post', mode: 'Automatic', media: 'Food photography' },
  { id: 'p2', title: 'Weekend special announcement', caption: 'This weekend only — a limited special, prepared in small batches. Reserve your table before it is gone.', hashtags: '#WeekendSpecial #LimitedTime #Dining', platform: 'Facebook', date: addDays(1), time: '18:00', status: 'scheduled', type: 'Post', mode: 'Automatic', media: 'Product photo' },
  { id: 'p3', title: 'Chef story — short video', caption: 'Thirty seconds inside our kitchen. This is where flavour begins.', hashtags: '#BehindTheScenes #ChefLife #ShortVideo', platform: 'Instagram', date: addDays(2), time: '19:15', status: 'pending-approval', type: 'Reel', mode: 'Approval required', media: 'Video asset' },
  { id: 'p4', title: 'Morning ritual', caption: 'Slow mornings, bold flavours. Start your day the PROMORA way.', hashtags: '#MorningVibes #DailyRitual', platform: 'Both', date: addDays(-1), time: '09:00', status: 'published', type: 'Post', mode: 'Automatic', reach: 4820, engagement: 312, media: 'Lifestyle' },
  { id: 'p5', title: 'Seasonal menu reveal', caption: 'A new season deserves a new menu. Discover what our kitchen has been preparing.', hashtags: '#NewMenu #Seasonal #ComingSoon', platform: 'Instagram', date: addDays(-3), time: '13:00', status: 'published', type: 'Post', mode: 'Automatic', reach: 6340, engagement: 489, media: 'Luxury advertising' },
  { id: 'p6', title: 'Customer favourite — testimonial quote', caption: '“The best meal of our year.” — thank you for making us part of your story.', hashtags: '#CustomerLove #ThankYou', platform: 'Facebook', date: addDays(3), time: '17:30', status: 'draft', type: 'Post', mode: 'Automatic', media: 'Minimalist design' },
  { id: 'p7', title: 'Behind the counter — reel idea', caption: 'From prep to plate in fifteen seconds.', hashtags: '#Reel #KitchenDiaries', platform: 'Instagram', date: addDays(4), time: '20:00', status: 'draft', type: 'Reel', mode: 'Approval required', media: 'Video asset' },
  { id: 'p8', title: 'Failed publish example', caption: 'Demo entry showing how a failed publish is surfaced for retry.', hashtags: '#Demo', platform: 'Facebook', date: addDays(-2), time: '11:00', status: 'failed', type: 'Post', mode: 'Automatic', media: 'Product photo' },
];

const seedTasks: AgentTask[] = [
  { id: 't1', instruction: 'Create one image post and two short videos every day about my restaurant, its food, promotions, and special offers. Publish on Facebook and Instagram at the best available times.', start: addDays(1), end: addDays(30), dailyPosts: 1, dailyVideos: 2, platforms: 'Both', mode: 'Automatic', status: 'Running', progress: 34, createdAt: addDays(-2), creditsUsed: 128 },
  { id: 't2', instruction: 'Weekly menu highlights and weekend offers for our café, calm luxury tone.', start: addDays(7), end: addDays(35), dailyPosts: 1, dailyVideos: 0, platforms: 'Instagram', mode: 'Approval required', status: 'Planning', progress: 8, createdAt: addDays(-1), creditsUsed: 12 },
];

const seedNotifs: Notif[] = [
  { id: 'n1', title: 'Post published successfully', body: '“Morning ritual” was published to Facebook and Instagram. (Demo data)', kind: 'success', read: false, time: '2h ago' },
  { id: 'n2', title: 'Approval requested', body: 'AI prepared “Chef story — short video”. Review it in the approval queue.', kind: 'approval', read: false, time: '4h ago' },
  { id: 'n3', title: 'Publishing failed', body: 'One demo post failed to publish and can be retried from Scheduled Posts.', kind: 'error', read: true, time: '1d ago' },
  { id: 'n4', title: 'AI credits update', body: 'You have used 140 of 1,000 demo credits this cycle.', kind: 'billing', read: true, time: '2d ago' },
];

export const defaultBrand: Brand = {
  name: 'Demo Bistro', website: '', industry: 'Restaurant & Hospitality', description: 'A premium dining experience built around fresh, seasonal ingredients.',
  audience: 'Food lovers aged 25–45 in our city', location: 'Dhaka, Bangladesh', language: 'English', tone: 'Luxury & warm',
  colors: '#C9A961, #08090C', products: 'Signature dishes, weekend specials, seasonal menus', objectives: 'Grow reservations and repeat visits', preferences: 'One post + short videos daily, evenings preferred',
};

function load<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem('promora:' + key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}
function save(key: string, v: unknown) { try { localStorage.setItem('promora:' + key, JSON.stringify(v)); } catch { /* private mode */ } }

interface Ctx {
  posts: Post[]; setPosts: (f: (p: Post[]) => Post[]) => void;
  tasks: AgentTask[]; setTasks: (f: (t: AgentTask[]) => AgentTask[]) => void;
  notifs: Notif[]; setNotifs: (f: (n: Notif[]) => Notif[]) => void;
  brand: Brand; setBrand: (b: Brand) => void;
  toasts: Toast[]; toast: (msg: string, kind?: Toast['kind']) => void;
  theme: string; toggleTheme: () => void;
  creditsUsed: number; creditsTotal: number;
  workspaceId: string; setWorkspaceId: (id: string) => void;
  media: string[]; setMedia: (f: (m: string[]) => string[]) => void;
  activity: string[]; log: (s: string) => void;
  resetDemo: () => void;
}
const StoreCtx = createContext<Ctx>(null as unknown as Ctx);
export const useStore = () => useContext(StoreCtx);

export function StoreProvider({ children }: { children: ReactNode }) {
  const { configured, user } = useAuth();
  const [workspaceId, setWorkspaceIdState] = useState('');
  const [posts, setPostsState] = useState<Post[]>(() => load('posts', seedPosts));
  const [tasks, setTasksState] = useState<AgentTask[]>(() => load('tasks', seedTasks));
  const [notifs, setNotifsState] = useState<Notif[]>(() => load('notifs', seedNotifs));
  const [brand, setBrandState] = useState<Brand>(() => load('brand', defaultBrand));
  const [media, setMediaState] = useState<string[]>(() => load('media', []));
  const [activity, setActivity] = useState<string[]>(() => load('activity', ['AI Agent planned December campaign (demo)', 'Post “Morning ritual” published (demo)', 'Approval requested for reel (demo)']));
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [theme, setTheme] = useState(() => load('theme', 'dark'));

  // Share the selected database workspace with every protected page.
  useEffect(() => {
    let active = true;
    const loadWorkspace = async () => {
      if (!configured || !supabase || !user) {
        setWorkspaceIdState('');
        return;
      }
      const { data: memberships, error } = await supabase
        .from('workspace_members')
        .select('workspace_id, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true });
      if (!active) return;
      if (error || !memberships?.length) {
        setWorkspaceIdState('');
        return;
      }
      const ids = [...new Set(memberships.map(row => row.workspace_id as string))];
      const { data: workspaces, error: workspaceError } = await supabase
        .from('workspaces')
        .select('id')
        .in('id', ids);
      if (!active) return;
      if (workspaceError || !workspaces?.length) {
        setWorkspaceIdState('');
        return;
      }
      const available = new Set(workspaces.map(row => row.id as string));
      let saved = '';
      try { saved = localStorage.getItem('promora:active-workspace:' + user.id) ?? ''; } catch { /* storage unavailable */ }
      setWorkspaceIdState(saved && available.has(saved) ? saved : workspaces[0].id);
    };
    void loadWorkspace();
    return () => { active = false; };
  }, [configured, user?.id]);

  useEffect(() => { document.documentElement.classList.toggle('light', theme === 'light'); save('theme', theme); }, [theme]);
  useEffect(() => save('posts', posts), [posts]);
  useEffect(() => save('tasks', tasks), [tasks]);
  useEffect(() => save('notifs', notifs), [notifs]);
  useEffect(() => save('brand', brand), [brand]);
  useEffect(() => save('media', media), [media]);

  const toast = (msg: string, kind: Toast['kind'] = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3800);
  };
  const log = (s: string) => setActivity(a => [s, ...a].slice(0, 30));
  const value: Ctx = useMemo(() => ({
    posts, tasks, notifs, brand, media, activity, toasts, theme,
    setPosts: f => setPostsState(f), setTasks: f => setTasksState(f), setNotifs: f => setNotifsState(f),
    setBrand: b => { setBrandState(b); save('brand', b); }, setMedia: f => setMediaState(f),
    toast, log, toggleTheme: () => setTheme(t => t === 'dark' ? 'light' : 'dark'),
    creditsUsed: 140 + tasks.reduce((a, t) => a + t.creditsUsed, 0), creditsTotal: 1000,
    workspaceId,
    setWorkspaceId: id => {
      setWorkspaceIdState(id);
      if (user?.id) {
        try {
          if (id) localStorage.setItem('promora:active-workspace:' + user.id, id);
          else localStorage.removeItem('promora:active-workspace:' + user.id);
        } catch { /* storage unavailable */ }
      }
    },
    resetDemo: () => { localStorage.removeItem('promora:posts'); localStorage.removeItem('promora:tasks'); localStorage.removeItem('promora:notifs'); window.location.reload(); },
  }), [posts, tasks, notifs, brand, media, activity, toasts, theme, workspaceId, user?.id]);

  return (
    <StoreCtx.Provider value={value}>
      {children}
      <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2 max-w-[90vw]" aria-live="polite">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-3 rounded-xl text-sm font-semibold shadow-lg fade-up ${t.kind === 'err' ? 'bg-[#521D2A] text-white border border-red-300/30' : t.kind === 'info' ? 'bg-[#101D36] text-white border border-gold/30' : 'bg-[#17130A] text-[#E3C98C] border border-gold/40'}`}>{t.msg}</div>
        ))}
      </div>
    </StoreCtx.Provider>
  );
}

// ---- Local content generation (template-based planning preview).
// Real AI generation happens server-side once a provider key is configured; see README.
export function generateCaption(topic: string, brand: Brand, platform: Platform) {
  const t = topic.trim() || 'our signature experience';
  const toneLine = brand.tone.toLowerCase().includes('luxury') ? 'Crafted with intention, served with pride.' : 'Made for you, every day.';
  if (platform === 'Instagram') return `${cap(t)} \n\n${toneLine} Discover ${brand.products.split(',')[0]?.trim() || 'something special'} at ${brand.name}.\n\nSave this post and share it with someone who would love it.`;
  if (platform === 'Facebook') return `${cap(t)} — now at ${brand.name}.\n\n${toneLine} ${brand.description}\n\nVisit us in ${brand.location} or message us to learn more. We would love to welcome you.`;
  return `${cap(t)} at ${brand.name}.\n\n${toneLine} ${brand.description}\n\nAvailable on Facebook and Instagram — follow along for daily updates.`;
}
export function hashtagsFor(topic: string, brand: Brand): string {
  const words = topic.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter(w => w.length > 3).slice(0, 3);
  const base = words.map(w => '#' + cap(w).replace(/\s/g, ''));
  const industry = brand.industry.split(' ')[0].replace(/[^A-Za-z]/g, '');
  const extras = ['#DailySpecial', '#MustTry', '#SupportLocal', '#FoodLovers'];
  return [...new Set([...base, '#' + industry, '#Dining', ...extras])].slice(0, 10).join(' ');
}
export function cap(s: string) { return s.charAt(0).toUpperCase() + s.slice(1); }
export const BEST_TIMES = [
  { day: 'Mon', h: 12 }, { day: 'Tue', h: 13 }, { day: 'Wed', h: 12 }, { day: 'Thu', h: 18 }, { day: 'Fri', h: 18 }, { day: 'Sat', h: 11 }, { day: 'Sun', h: 17 },
];
