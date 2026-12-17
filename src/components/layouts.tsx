import { Link, NavLink, Outlet, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  Menu, X, Sun, Moon, LayoutDashboard, Bot, Share2, PenSquare, Image as ImageIcon, Video, CalendarDays,
  Clock3, Send, BarChart3, Hash, Building2, Bell, CreditCard, Settings, LifeBuoy, User,
  ShieldCheck, Users, Layers, Wallet, Gauge, Plug2, ScrollText, HeartPulse, Inbox, Lock, LogOut, ChevronRight, ChevronDown,
  Facebook, Instagram, ArrowRight, ArrowUp, Check, Music2,
} from 'lucide-react';
import { Logo } from './ui';
import { useStore } from '../lib/store';
import { useAuth } from '../lib/auth';
import { useWorkspace } from '../lib/WorkspaceProvider';
import { isAdminRole } from '../lib/pure';
import { Loader2 } from 'lucide-react';

const PUBLIC_NAV = [
  ['Home', '/'], ['Features', '/features'], ['How It Works', '/how-it-works'], ['Solutions', '/solutions'],
  ['Pricing', '/pricing'], ['About', '/about'], ['FAQ', '/faq'], ['Contact', '/contact'],
];

// Desktop header mirrors the reference labels; dropdowns link to real pages.
const DESKTOP_NAV: { label: string; to?: string; children?: [string, string][] }[] = [
  { label: 'Home', to: '/' },
  { label: 'Features', children: [['All Features', '/features'], ['How It Works', '/how-it-works']] },
  { label: 'Solutions', children: [['Solutions', '/solutions'], ['About', '/about']] },
  { label: 'Resources', children: [['FAQ', '/faq'], ['Contact', '/contact']] },
  { label: 'Pricing', to: '/pricing' },
];

export function ThemeBtn() {
  const { theme, toggleTheme } = useStore();
  return (
    <button onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} className="btn-ghost p-2.5 !rounded-full" title="Toggle theme">
      {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}

export function PublicLayout() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const { session, configured, demoEnabled } = useAuth();
  const hasWorkspace = Boolean(session) || (!configured && demoEnabled);
  const isLanding = loc.pathname === '/';
  useEffect(() => {
    if (isLanding) return; // homepage runs its own observer
    const els = [...document.querySelectorAll('[data-reveal]')];
    if (!els.length || !('IntersectionObserver' in window)) {
      els.forEach(el => el.classList.add('lp-revealed'));
      return;
    }
    const reveal = (el: Element) => {
      el.classList.add('lp-revealed');
      const t = (el as HTMLElement).style.transitionDelay;
      if (t) setTimeout(() => { (el as HTMLElement).style.transitionDelay = '0ms'; }, 1100);
    };
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => { if (e.isIntersecting) { reveal(e.target); io.unobserve(e.target); } });
    }, { threshold: 0.1, rootMargin: '0px 0px -6% 0px' });
    els.forEach(el => io.observe(el));
    const fallback = setTimeout(() => els.forEach(reveal), 3500);
    return () => { io.disconnect(); clearTimeout(fallback); };
  }, [isLanding, loc.pathname]);
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const submitNewsletter = (e: FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return;
    try { localStorage.setItem('promora:newsletter', email); } catch { /* storage unavailable */ }
    setSubscribed(true);
  };
  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg)' }}>
      <header className={`sticky top-0 z-50 border-b ${isLanding ? 'lp-chrome-header' : ''}`} style={isLanding ? { color: '#FFFFFF' } : { borderColor: 'var(--line2)', background: 'color-mix(in srgb, var(--bg) 86%, transparent)', backdropFilter: 'blur(16px)' }}>
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/product-tour" aria-label="Explore PROMORA"><Logo variant={isLanding ? 'red' : 'gold'} /></Link>
          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium" aria-label="Primary">
            {DESKTOP_NAV.map(item => item.children ? (
              <div key={item.label} className="relative group">
                <button type="button" aria-haspopup="true" className="inline-flex items-center gap-1 hover:opacity-80 transition"
                  style={{ color: item.children.some(([, to]) => loc.pathname === to) ? (isLanding ? '#FF1738' : 'var(--gold)') : 'inherit' }}>
                  {item.label} <ChevronDown size={13} className="transition-transform group-hover:rotate-180" />
                </button>
                <div className="absolute left-1/2 -translate-x-1/2 top-full pt-3 opacity-0 invisible translate-y-1 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:visible transition-all duration-150 z-50">
                  <div className="rounded-xl border p-1.5 min-w-[190px] shadow-2xl dropdown-panel" style={isLanding ? { background: 'rgba(11,8,10,.97)', borderColor: 'rgba(255,255,255,.12)' } : undefined}>
                    {item.children.map(([label, to]) => (
                      <Link key={to} to={to} className="block px-3.5 py-2.5 rounded-lg text-sm hover:bg-white/[.06] transition" style={{ color: loc.pathname === to ? (isLanding ? '#FF1738' : 'var(--gold)') : 'inherit' }}>{label}</Link>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <NavLink key={item.label} to={item.to as string} className={({ isActive }) => `navlink ${isActive ? (isLanding ? 'lp-navlink-active' : 'text-brand') : ''}`} style={{ color: 'inherit' }}>{item.label}</NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2.5">
            <ThemeBtn />
            <span className="hidden sm:block">{hasWorkspace ? <Link to="/app" className={`inline-flex px-5 py-2.5 text-sm ${isLanding ? 'lp-btn-red' : 'btn-gold'}`}>Dashboard</Link> : <Link to="/login" className={`inline-flex px-5 py-2.5 text-sm ${isLanding ? 'lp-btn-outline' : 'btn-ghost'}`}>Log in</Link>}</span>
            {!hasWorkspace && <span className="hidden sm:block"><Link to="/signup" className={`inline-flex px-5 py-2.5 text-sm ${isLanding ? 'lp-btn-red' : 'btn-gold'}`}>Start Free</Link></span>}
            <button className="lg:hidden btn-ghost p-2.5" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X size={19} /> : <Menu size={19} />}</button>
          </div>
        </div>
        {open && (
          <nav className="lg:hidden border-t px-4 py-4 flex flex-col gap-1 fade-up backdrop-blur-xl" style={isLanding ? { borderColor: 'rgba(255,255,255,.09)', background: 'rgba(11,8,10,.94)' } : { borderColor: 'var(--line2)', background: 'rgba(9,9,12,.94)' }} aria-label="Mobile">
            {PUBLIC_NAV.map(([label, to]) => (
              <Link key={to} to={to} onClick={() => setOpen(false)} className={`flex justify-between items-center px-3 py-3 rounded-xl text-[.95rem] font-medium ${loc.pathname === to ? (isLanding ? 'lp-red bg-[#FF1738]/10' : 'text-brand bg-brand/10') : ''}`}>{label}<ChevronRight size={16} className="muted" /></Link>
            ))}
            <div className="flex gap-2 mt-3">
              {hasWorkspace ? <Link to="/app" onClick={() => setOpen(false)} className="flex-1 py-3 text-sm text-center btn-gold">Dashboard</Link> : <><Link to="/login" onClick={() => setOpen(false)} className={`flex-1 py-3 text-sm text-center ${isLanding ? 'lp-btn-outline' : 'btn-ghost'}`}>Log in</Link><Link to="/signup" onClick={() => setOpen(false)} className={`flex-1 py-3 text-sm text-center ${isLanding ? 'lp-btn-red' : 'btn-gold'}`}>Start Free</Link></>}
            </div>
          </nav>
        )}
      </header>
      <main className="flex-1"><Outlet /></main>
      {isLanding ? (
      <footer className="lp-chrome-footer border-t text-white">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 py-14 grid gap-10 md:grid-cols-2 lg:grid-cols-[1.35fr_1fr_1fr_1.35fr]">
          <div>
            <Logo variant="red" />
            <p className="text-sm mt-4 max-w-xs leading-relaxed" style={{ color: '#A6A0A4' }}>Create. Automate. Grow. PROMORA is your AI-powered social media workspace for Facebook &amp; Instagram.</p>
            <div className="flex gap-2.5 mt-5">
              <Link to="/app/accounts" className="lp-social" aria-label="Connect Facebook through PROMORA"><Facebook size={16} /></Link>
              <Link to="/app/accounts" className="lp-social" aria-label="Connect Instagram through PROMORA"><Instagram size={16} /></Link>
            </div>
          </div>
          {([
            ['Product', [['Features', '/features'], ['How It Works', '/how-it-works'], ['Solutions', '/solutions'], ['Pricing', '/pricing']]],
            ['Company', [['About Us', '/about'], ['Contact', '/contact'], ['FAQ', '/faq'], ['Help Center', '/app/help']]],
          ] as [string, [string, string][]][]).map(([h, links]) => (
            <nav key={h} aria-label={h}>
              <h4 className="text-xs font-bold tracking-[.2em] uppercase mb-4">{h}</h4>
              <ul className="space-y-2.5 text-sm">
                {links.map(([l, tk]) => <li key={tk + l}><Link to={tk} className="transition hover:text-[#FF1738]" style={{ color: '#A6A0A4' }}>{l}</Link></li>)}
              </ul>
            </nav>
          ))}
          <div>
            <h4 className="text-xs font-bold tracking-[.2em] uppercase mb-4">Stay in the loop</h4>
            <p className="text-sm leading-relaxed" style={{ color: '#A6A0A4' }}>Product updates and launch news, occasionally. No spam.</p>
            {subscribed ? (
              <p className="flex items-center gap-2 mt-4 text-sm font-semibold" style={{ color: '#FF6B84' }}><span className="w-6 h-6 rounded-full bg-[#FF1738] text-white flex items-center justify-center shrink-0"><Check size={13} /></span> You&apos;re subscribed — welcome aboard.</p>
            ) : (
              <form onSubmit={submitNewsletter} className="flex gap-2 mt-4">
                <input className="lp-input flex-1 min-w-0" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email address" aria-label="Email address" />
                <button type="submit" className="lp-btn-red w-11 h-11 shrink-0 !px-0" aria-label="Subscribe to updates"><ArrowRight size={17} /></button>
              </form>
            )}
          </div>
        </div>
        <div className="border-t py-5" style={{ borderColor: 'rgba(255,255,255,.09)' }}>
          <div className="max-w-[1360px] mx-auto px-4 sm:px-8 flex flex-wrap items-center justify-between gap-3 text-xs" style={{ color: '#A6A0A4' }}>
            <span>© {new Date().getFullYear()} PROMORA. All rights reserved.</span>
            <span className="flex items-center gap-4">
              <Link to="/terms" className="hover:text-[#FF1738] transition">Terms of Service</Link>
              <Link to="/privacy" className="hover:text-[#FF1738] transition">Privacy Policy</Link>
              <Link to="/cookies" className="hover:text-[#FF1738] transition">Cookie Settings</Link>
            </span>
            <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="inline-flex items-center gap-1.5 font-semibold hover:text-[#FF1738] transition">Back to top <ArrowUp size={13} /></button>
          </div>
        </div>
      </footer>
      ) : (
      <footer className="border-t mt-4 backdrop-blur-md" style={{ borderColor: 'var(--line2)', background: 'rgba(9,9,12,.72)' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 grid gap-10 md:grid-cols-5">
          <div className="md:col-span-2">
            <Logo />
            <p className="muted text-sm mt-4 max-w-sm leading-relaxed">Your intelligent AI marketing assistant. Create, schedule, publish, and grow your social media presence without the daily workload.</p>
          </div>
          {([
            ['Platform', [['Features', '/features'], ['How It Works', '/how-it-works'], ['Solutions', '/solutions'], ['Pricing', '/pricing']]],
            ['Company', [['About Us', '/about'], ['Contact', '/contact'], ['FAQ', '/faq'], ['Help Center', '/app/help']]],
            ['Legal', [['Privacy Policy', '/privacy'], ['Terms of Service', '/terms'], ['Cookie Policy', '/cookies']]],
          ] as [string, [string, string][]][]).map(([h, links]) => (
            <nav key={h} aria-label={h}>
              <h4 className="text-xs font-bold tracking-[.2em] uppercase text-brand mb-4">{h}</h4>
              <ul className="space-y-2.5 text-sm">
                {links.map(([l, t]) => <li key={t + l}><Link to={t} className="muted hover:text-brand transition">{l}</Link></li>)}
              </ul>
            </nav>
          ))}
        </div>
        <div className="border-t py-5" style={{ borderColor: 'var(--line2)' }}>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-wrap justify-between gap-3 text-xs muted">
            <span>© {new Date().getFullYear()} PROMORA. All rights reserved.</span>
            <span>Facebook &amp; Instagram integrations use official Meta OAuth and Graph APIs.</span>
          </div>
        </div>
      </footer>
      )}
    </div>
  );
}

interface NavItem { to: string; label: string; icon: ReactNode; badge?: string }

const APP_NAV: NavItem[] = [
  { to: '/app', label: 'Overview', icon: <LayoutDashboard size={18} /> },
  { to: '/app/agent', label: 'AI Agent', icon: <Bot size={18} /> },
  { to: '/app/accounts', label: 'Social Accounts', icon: <Share2 size={18} /> },
  { to: '/app/content', label: 'Content Studio', icon: <PenSquare size={18} /> },
  { to: '/app/image', label: 'AI Image Studio', icon: <ImageIcon size={18} /> },
  { to: '/app/video', label: 'Video Studio', icon: <Video size={18} /> },
  { to: '/app/music', label: 'Music Studio', icon: <Music2 size={18} /> },
  { to: '/app/calendar', label: 'Content Calendar', icon: <CalendarDays size={18} /> },
  { to: '/app/scheduled', label: 'Scheduled Posts', icon: <Clock3 size={18} /> },
  { to: '/app/drafts', label: 'Drafts', icon: <PenSquare size={18} /> },
  { to: '/app/published', label: 'Published Posts', icon: <Send size={18} /> },
  { to: '/app/analytics', label: 'Analytics', icon: <BarChart3 size={18} /> },
  { to: '/app/seo', label: 'SEO & Hashtags', icon: <Hash size={18} /> },
  { to: '/app/brand', label: 'Brand Profile', icon: <Building2 size={18} /> },
  { to: '/app/notifications', label: 'Notifications', icon: <Bell size={18} /> },
  { to: '/app/subscription', label: 'Subscription', icon: <CreditCard size={18} /> },
  { to: '/app/settings', label: 'Settings', icon: <Settings size={18} /> },
  { to: '/app/help', label: 'Help Center', icon: <LifeBuoy size={18} /> },
];

function Shell({ nav, base, title, admin = false }: { nav: NavItem[]; base: string; title: string; admin?: boolean }) {
  const [open, setOpen] = useState(false);
  const { notifs, theme, toggleTheme, toast, brand } = useStore();
  const { configured, demoEnabled, user, signOut } = useAuth();
  const { status: workspaceStatus, workspaces, activeWorkspace, activeWorkspaceId, workspaceRole, selectWorkspace, refresh: refreshWorkspace } = useWorkspace();
  const workspaceLabel = activeWorkspace?.name ?? (workspaceStatus === 'no-workspace' ? 'No workspace assigned' : workspaceStatus === 'loading' ? 'Loading workspace…' : configured ? 'Workspace unavailable' : demoEnabled ? brand.name : 'No workspace');
  const navigate = useNavigate();
  const unread = notifs.filter(n => !n.read).length;
  const sidebar = (
    <div className="flex flex-col h-full">
      <div className="px-5 pt-6 pb-5 border-b" style={{ borderColor: 'var(--line2)' }}>
        <Link to={admin ? '/admin' : '/product-tour'} onClick={() => setOpen(false)} aria-label={admin ? 'Admin portal' : 'About PROMORA'}><Logo size={38} /></Link>
        <p className="text-[.65rem] tracking-[.25em] uppercase muted mt-4 font-bold">{admin ? 'Administration' : 'Workspace'}</p>
        <p className="font-semibold text-sm mt-1 truncate">{admin ? 'PROMORA Admin' : workspaceLabel}</p>
        <span className="inline-flex mt-2 text-[.62rem] font-bold tracking-widest uppercase px-2 py-1 rounded-full border border-brand/40 text-brand bg-brand/10">{admin ? 'Platform administration' : activeWorkspace ? workspaceRole?.replace(/_/g, ' ') : workspaceStatus === 'no-workspace' ? 'No membership' : !configured && demoEnabled ? 'Demo workspace' : workspaceStatus === 'loading' ? 'Resolving access' : 'Workspace unavailable'}</span>
        {!admin && workspaces.length > 1 && (
          <label className="block mt-3">
            <span className="sr-only">Select workspace</span>
            <select className="input text-xs" aria-label="Select workspace" value={activeWorkspaceId ?? ''} onChange={(event) => selectWorkspace(event.target.value)}>
              <option value="" disabled>Choose a workspace…</option>
              {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name} · {workspace.role.replace(/_/g, ' ')}</option>)}
            </select>
          </label>
        )}
      </div>
      <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label={title}>
        {nav.map(n => (
          <NavLink key={n.to} to={n.to} end={n.to === base} onClick={() => setOpen(false)} className={({ isActive }) => `side-item ${isActive ? 'active' : ''}`}>
            {n.icon}<span className="flex-1">{n.label}</span>
            {n.badge && <span className="text-[.65rem] font-bold px-1.5 py-0.5 rounded-md bg-brand text-white">{n.badge}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="p-3 border-t space-y-1" style={{ borderColor: 'var(--line2)' }}>
        {!admin && <NavLink to="/app/profile" onClick={() => setOpen(false)} className={({ isActive }) => `side-item ${isActive ? 'active' : ''}`}><User size={18} /> My Profile</NavLink>}
        {admin && <NavLink to="/app" onClick={() => setOpen(false)} className="side-item"><LayoutDashboard size={18} /> Back to workspace</NavLink>}
        <button className="side-item w-full text-left" onClick={async () => { if (configured) { const { error } = await signOut(); if (error) toast(`Signed out locally, but server revocation failed: ${error}`, 'err'); navigate('/login'); } else { toast('Demo mode: no real session exists to sign out of.', 'info'); navigate('/'); } }}><LogOut size={18} /> Log out</button>
      </div>
    </div>
  );
  return (
    <div className="min-h-screen lg:flex" style={{ background: 'var(--bg)' }}>
      <aside className="hidden lg:block w-[272px] shrink-0 sticky top-0 h-screen border-r backdrop-blur-xl" style={{ borderColor: 'var(--line2)', background: 'rgba(9,9,12,.78)' }}>{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-[80] lg:hidden">
          <button aria-label="Close menu" className="absolute inset-0 bg-black/70" onClick={() => setOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-[284px] border-r fade-up backdrop-blur-xl" style={{ borderColor: 'var(--line2)', background: 'rgba(9,9,12,.9)' }}>{sidebar}</aside>
        </div>
      )}
      <div className="flex-1 min-w-0">
        <header className="sticky top-0 z-40 border-b px-4 sm:px-7 h-[68px] flex items-center gap-3" style={{ borderColor: 'var(--line2)', background: 'color-mix(in srgb, var(--bg) 88%, transparent)', backdropFilter: 'blur(14px)' }}>
          <button className="lg:hidden btn-ghost p-2.5" aria-label="Open navigation" onClick={() => setOpen(true)}><Menu size={19} /></button>
          <p className="font-display text-xl font-bold hidden sm:block">{title}</p>
          <span className="hidden md:inline-flex text-[.62rem] font-bold tracking-widest uppercase px-2 py-1 rounded-full border border-brand/40 text-brand bg-brand/10">{admin ? 'Platform' : activeWorkspace ? workspaceRole?.replace(/_/g, ' ') : !configured && demoEnabled ? 'Demo' : workspaceStatus === 'no-workspace' ? 'No workspace' : workspaceStatus === 'loading' ? 'Loading' : 'Unavailable'}</span>
          <div className="ml-auto flex items-center gap-2.5">
            <button onClick={toggleTheme} aria-label="Toggle theme" className="btn-ghost p-2.5 !rounded-full">{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>
            <Link to="/app/notifications" aria-label={`Notifications, ${unread} unread`} className="btn-ghost p-2.5 !rounded-full relative">
              <Bell size={17} />
              {unread > 0 && <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full gold-grad text-white text-[.65rem] font-bold flex items-center justify-center">{unread}</span>}
            </Link>
            <Link to="/app/profile" className="flex items-center gap-2.5 pl-1" aria-label="Your profile">
              <span className="w-10 h-10 rounded-full gold-grad text-white font-display font-bold flex items-center justify-center text-lg">P</span>
              <span className="hidden md:block leading-tight text-left"><span className="block text-sm font-semibold">{user?.email ?? (demoEnabled ? 'Demo User' : 'Account')}</span><span className="block text-xs muted">{admin ? 'Platform administrator' : workspaceRole?.replace(/_/g, ' ') ?? (!configured && demoEnabled ? 'Demo workspace' : 'No workspace selected')}</span></span>
            </Link>
          </div>
        </header>
        <main className="p-4 sm:p-7 max-w-[1400px] mx-auto fade-up">
          {!admin && configured ? (
            workspaceStatus === 'loading' ? (
              <div className="panel p-8 flex items-center gap-3" role="status"><Loader2 size={20} className="animate-spin text-brand" /><p className="muted text-sm">Verifying your workspace membership…</p></div>
            ) : workspaceStatus === 'no-workspace' ? (
              <section className="panel p-8 max-w-2xl" role="status">
                <p className="eyebrow mb-2">Workspace access required</p>
                <h2 className="font-display text-2xl font-bold mb-3">No workspace membership found</h2>
                <p className="muted text-sm leading-relaxed">This account is not currently a member of a PROMORA workspace. Ask a workspace owner to invite this account. PROMORA will not create or assume a workspace automatically.</p>
                <button type="button" className="btn-ghost px-4 py-2.5 text-sm mt-5" onClick={() => void refreshWorkspace()}>Check again</button>
              </section>
            ) : workspaceStatus === 'error' ? (
              <section className="panel p-8 max-w-2xl" role="alert">
                <p className="eyebrow mb-2">Workspace verification failed</p>
                <h2 className="font-display text-2xl font-bold mb-3">Workspace access is temporarily unavailable</h2>
                <p className="muted text-sm leading-relaxed">Protected workspace pages remain blocked until membership and workspace metadata can be verified. No elevated or fallback access will be attempted.</p>
                <button type="button" className="btn-ghost px-4 py-2.5 text-sm mt-5" onClick={() => void refreshWorkspace()}>Retry verification</button>
              </section>
            ) : workspaceStatus === 'ready' && !activeWorkspace ? (
              <section className="panel p-8 max-w-2xl" role="status">
                <p className="eyebrow mb-2">Choose workspace</p>
                <h2 className="font-display text-2xl font-bold mb-3">Select a workspace to continue</h2>
                <p className="muted text-sm leading-relaxed">This account belongs to more than one workspace. Choose one from the workspace selector in the sidebar before opening workspace data.</p>
              </section>
            ) : workspaceStatus === 'ready' && activeWorkspace ? (
              <>
                <div className="mb-5 rounded-xl border border-brand/25 bg-brand/[.06] px-4 py-3 text-xs leading-relaxed muted">
                  Workspace membership verified for <strong className="text-brand">{activeWorkspace.name}</strong>. Brand Profile, Content Studio drafts, Calendar and review workflows use workspace-scoped database adapters. Other planning, analytics and editor data may remain local preview until their dedicated workspace integrations are completed.
                </div>
                <Outlet />
              </>
            ) : (
              <div className="panel p-8" role="status"><Loader2 size={20} className="animate-spin text-brand" /><p className="muted text-sm mt-3">Preparing workspace access…</p></div>
            )
          ) : <Outlet />}
        </main>
      </div>
    </div>
  );
}

export function AppLayout() { return <Shell nav={APP_NAV} base="/app" title="Workspace" />; }

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Platform Overview', icon: <Gauge size={18} /> },
  { to: '/admin/users', label: 'User Management', icon: <Users size={18} /> },
  { to: '/admin/workspaces', label: 'Workspaces', icon: <Layers size={18} /> },
  { to: '/admin/subscriptions', label: 'Subscriptions', icon: <Wallet size={18} /> },
  { to: '/admin/plans', label: 'Plans & AI Credits', icon: <CreditCard size={18} /> },
  { to: '/admin/credits', label: 'Credit Control', icon: <CreditCard size={18} /> },
  { to: '/admin/usage', label: 'Usage Monitoring', icon: <BarChart3 size={18} /> },
  { to: '/admin/integrations', label: 'Integration Monitoring', icon: <Plug2 size={18} /> },
  { to: '/admin/logs', label: 'Automation Logs', icon: <ScrollText size={18} /> },
  { to: '/admin/failed', label: 'Failed Jobs', icon: <Inbox size={18} /> },
  { to: '/admin/health', label: 'System Health', icon: <HeartPulse size={18} /> },
  { to: '/admin/support', label: 'Support', icon: <LifeBuoy size={18} /> },
  { to: '/admin/audit', label: 'Audit Logs', icon: <ScrollText size={18} /> },
  { to: '/admin/security', label: 'Security Settings', icon: <Lock size={18} /> },
];
export function AdminLayout() { return <Shell nav={ADMIN_NAV} base="/admin" title="Administration" admin />; }

export function AdminGuard() {
  const navigate = useNavigate();
  const [role, setRole] = useState('');
  const [err, setErr] = useState('');
  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bg)' }}>
      <div className="panel-gold p-8 max-w-md w-full fade-up text-center">
        <span className="mx-auto w-16 h-16 rounded-xl border border-brand/30 bg-brand/10 text-brand flex items-center justify-center mb-5"><ShieldCheck size={30} /></span>
        <p className="eyebrow mb-2">Restricted area</p>
        <h1 className="font-display text-3xl font-bold mb-3">Admin access required</h1>
        <p className="muted text-sm leading-relaxed mb-6">PROMORA administration is role-protected (Super Admin / Admin), enforced server-side via Row Level Security on the `profiles` table. This demo gate exists only because no Supabase project is configured yet — it previews the interface and exposes no real data. With a live backend, only users whose profile role is admin/super_admin can enter.</p>
        <label className="block text-left mb-4"><span className="label">Demo admin role</span>
          <select className="input" value={role} onChange={e => setRole(e.target.value)} aria-label="Demo admin role">
            <option value="">Select a role…</option><option>Super Admin (demo)</option><option>Admin (demo)</option>
          </select>
        </label>
        {err && <p role="alert" className="text-sm text-red-300 bg-burgundy/40 border border-red-300/30 rounded-xl px-4 py-3 mb-4">{err}</p>}
        <button className="btn-gold w-full py-3 text-sm" onClick={() => { if (!role) { setErr('Please select a demo admin role to continue.'); return; } try { sessionStorage.setItem('promora:admin-demo', role); } catch { /* ignore */ } navigate('/admin'); }}>Enter admin demo</button>
        <Link to="/app" className="inline-block mt-4 text-sm text-brand font-semibold">← Back to workspace</Link>
      </div>
    </div>
  );
}

/**
 * Real admin authorization (when Supabase is configured):
 * requires a session AND a profiles.role of admin/super_admin loaded from the
 * database. The role dropdown/sessionStorage demo gate is used ONLY in
 * unconfigured demo mode and never grants access to real data.
 */
export function AdminGate() {
  const { configured, demoEnabled, loading, session, user, role, roleLoading, signOut } = useAuth();
  const navigate = useNavigate();
  if (!configured) {
    // Unconfigured backend: demo access ONLY on explicit opt-in. Production
    // (demo disabled) blocks admin entirely — never trust sessionStorage alone.
    if (!demoEnabled) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bg)' }}>
          <div className="panel-gold p-8 max-w-md w-full text-center fade-up">
            <span className="mx-auto w-16 h-16 rounded-xl border border-brand/30 bg-brand/10 text-brand flex items-center justify-center mb-5"><ShieldCheck size={30} /></span>
            <p className="eyebrow mb-2">Access blocked</p>
            <h1 className="font-display text-3xl font-bold mb-3">Backend not configured</h1>
            <p className="muted text-sm leading-relaxed mb-6">No Supabase project is configured and demo mode is disabled, so administration (and the workspace) cannot be accessed. Configure <code className="text-brand">VITE_SUPABASE_URL</code> / <code className="text-brand">VITE_SUPABASE_ANON_KEY</code>, or explicitly opt into demo mode for local development only.</p>
            <Link to="/login" className="btn-gold inline-flex px-6 py-3 text-sm">Go to log in</Link>
          </div>
        </div>
      );
    }
    let ok = false;
    try { ok = Boolean(sessionStorage.getItem('promora:admin-demo')); } catch { ok = false; }
    return ok ? <Outlet /> : <AdminGuard />;
  }
  if (loading || roleLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4" style={{ background: 'var(--bg)' }} role="status">
        <Loader2 size={28} className="animate-spin text-brand" />
        <p className="muted text-sm">Verifying administrator role…</p>
      </div>
    );
  }
  if (!session) return <Navigate to="/admin/login" replace />;
  if (!isAdminRole(role)) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bg)' }}>
        <div className="panel-gold p-8 max-w-md w-full text-center fade-up">
          <span className="mx-auto w-16 h-16 rounded-xl border border-brand/30 bg-brand/10 text-brand flex items-center justify-center mb-5"><ShieldCheck size={30} /></span>
          <p className="eyebrow mb-2">Access denied</p>
          <h1 className="font-display text-3xl font-bold mb-3">Administrator role required</h1>
          <p className="muted text-sm leading-relaxed mb-2">Signed in as <b style={{ color: 'var(--text)' }}>{user?.email}</b>. Your profile role is <b style={{ color: 'var(--text)' }}>{role ?? 'none found'}</b> — administration requires admin or super_admin, granted server-side only.</p>
          <p className="text-xs muted mb-6">Roles are read from the protected profiles table; they cannot be changed from the browser or auth metadata.</p>
          <div className="flex gap-2 justify-center flex-wrap">
            <button className="btn-ghost px-5 py-2.5 text-sm" onClick={() => navigate('/app')}>Back to workspace</button>
            <button className="btn-gold px-5 py-2.5 text-sm" onClick={async () => { await signOut(); navigate('/login'); }}>Sign out</button>
          </div>
        </div>
      </div>
    );
  }
  return <Outlet />;
}
