import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Bot, PenSquare, CalendarDays, BarChart3, Sparkles, Facebook, Instagram,
  Zap, Check, ShieldCheck, LayoutDashboard, Settings, Briefcase, Crown,
  Image as ImageIcon, Clapperboard, Play, Send, Plus, Youtube, Linkedin, Share2,
} from 'lucide-react';

/* PROMORA landing — cinematic red/black reference composition.
   Sections: hero (robot + floating panels) → platform strip → features →
   dashboard showcase → integrations → product benefits → final CTA.
   Header/footer chrome comes from PublicLayout (landing variant).
   Honesty rules: only genuinely supported platforms are presented as
   supported (Facebook & Instagram via official Meta APIs); planned
   platforms are labelled "Soon"; no fabricated users, ratings or stats —
   the benefits row replaces testimonials until verified reviews exist. */

function Sparkline() {
  return (
    <svg viewBox="0 0 120 42" className="w-full h-10" aria-hidden>
      <defs>
        <linearGradient id="lpSparkFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FF1738" stopOpacity="0.62" />
          <stop offset="100%" stopColor="#FF1738" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points="0,34 18,28 36,31 54,20 72,24 90,12 108,15 120,6 120,42 0,42" fill="url(#lpSparkFill)" />
      <polyline points="0,34 18,28 36,31 54,20 72,24 90,12 108,15 120,6" fill="none" stroke="#FF3355" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" pathLength={100} className="lp-spark-line" />
      <circle cx="120" cy="6" r="3.5" fill="#FF1738" />
    </svg>
  );
}

function MiniBars() {
  const heights = [34, 52, 44, 68, 58, 84, 100];
  return (
    <div className="flex items-end gap-1.5 h-12" aria-hidden>
      {heights.map((h, i) => (
        <div key={i} className="flex-1 rounded-t-sm lp-bar" style={{ height: `${h}%`, background: 'linear-gradient(180deg,#FF3355,#8F1028)', opacity: 0.45 + (h / 100) * 0.55, animationDelay: `${i * 0.22}s` }} />
      ))}
    </div>
  );
}

function Donut() {
  return (
    <div className="relative w-12 h-12 sm:w-16 sm:h-16 shrink-0" aria-hidden>
      <svg viewBox="0 0 64 64" className="w-12 h-12 sm:w-16 sm:h-16 -rotate-90">
        <circle cx="32" cy="32" r="26" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="7" />
        <circle cx="32" cy="32" r="26" fill="none" stroke="#FF1738" strokeWidth="7" strokeLinecap="round" strokeDasharray="101 163" />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[#FF4D6B]"><Sparkles size={17} /></span>
    </div>
  );
}

const FEATURES = [
  { icon: <Bot size={22} />, t: 'AI Agent', d: 'One instruction becomes a month of posts and videos — planned and published.', to: '/app/agent' },
  { icon: <PenSquare size={22} />, t: 'AI Content Studio', d: 'Captions, hashtags and copy in your brand voice for Facebook & Instagram.', to: '/app/content' },
  { icon: <ImageIcon size={22} />, t: 'AI Image Studio', d: 'On-brand visuals and ad creatives for campaigns and daily posts.', to: '/app/image' },
  { icon: <Clapperboard size={22} />, t: 'AI Video Studio', d: 'Short-form scripts and reels, scheduled beside your image posts.', to: '/app/video' },
  { icon: <CalendarDays size={22} />, t: 'Publishing Calendar', d: 'Plan and publish from a monthly, weekly and daily calendar.', to: '/app/calendar' },
  { icon: <BarChart3 size={22} />, t: 'Analytics Dashboard', d: 'Performance insights and AI recommendations from connected data.', to: '/app/analytics' },
];

const BENEFITS = [
  { icon: <Bot size={20} />, quote: 'One instruction becomes a month of planned content — posts, videos, captions and posting times handled for you.', title: 'Autonomous AI Agent', sub: 'Brief it once, in plain words' },
  { icon: <Send size={20} />, quote: 'Publish fully automatically by default, or switch any campaign to Approval Required and review everything before it goes live.', title: 'You stay in control', sub: 'Automatic or approval-based' },
  { icon: <ShieldCheck size={20} />, quote: 'Official Meta OAuth and Graph APIs only. PROMORA never asks for your Facebook password, and tokens stay protected server-side.', title: 'Secure by design', sub: 'Official APIs · Protected tokens' },
];

const DASH_NAV = [
  { icon: <LayoutDashboard size={14} />, label: 'Dashboard', active: true },
  { icon: <Sparkles size={14} />, label: 'AI Studio', active: false },
  { icon: <PenSquare size={14} />, label: 'Content', active: false },
  { icon: <BarChart3 size={14} />, label: 'Analytics', active: false },
  { icon: <Briefcase size={14} />, label: 'Workspace', active: false },
  { icon: <Settings size={14} />, label: 'Settings', active: false },
];

function DashboardMock() {
  return (
    <div className="lp-dash relative rounded-2xl border border-white/10 overflow-hidden text-left" style={{ background: 'linear-gradient(150deg,#150D11,#0A0709)' }} role="img" aria-label="Illustration of the PROMORA workspace dashboard">
      {/* window chrome */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-white/[.07]">
        <span className="flex gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#FF1738]/80" /><span className="w-2.5 h-2.5 rounded-full bg-white/25" /><span className="w-2.5 h-2.5 rounded-full bg-white/25" />
        </span>
        <span className="hidden sm:block text-[10px] font-semibold px-3 py-1 rounded-full border border-white/10 text-white/50">promora.app/dashboard</span>
        <span className="ml-auto text-[9px] font-bold tracking-widest uppercase px-2.5 py-1 rounded-full border border-[#FF1738]/50 text-[#FF6B84]">Demo preview</span>
      </div>
      <div className="flex">
        {/* sidebar */}
        <div className="hidden md:flex flex-col w-44 shrink-0 border-r border-white/[.07] p-3.5 gap-1">
          <span className="flex items-center gap-2 px-1 pb-3">
            <svg width="22" height="22" viewBox="0 0 64 64" aria-hidden><rect width="64" height="64" rx="14" fill="#0B0B0C" stroke="rgba(255,23,56,.55)" strokeWidth="2" /><path d="M22 50V14h13.5c7.7 0 13 4.6 13 11.4 0 6.7-5.3 11.1-13 11.1H29V50h-7zm7-19.6h6.2c3.6 0 6-1.9 6-5 0-3.2-2.4-5.2-6-5.2H29v10.2z" fill="#FF1738" /></svg>
            <span className="font-display text-[12px] font-bold tracking-[.12em]">PROMORA</span>
          </span>
          {DASH_NAV.map((n) => (
            <span key={n.label} className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-[11px] font-semibold ${n.active ? 'bg-[#FF1738] text-white shadow-[0_0_18px_rgba(255,23,56,.5)]' : 'text-[#A6A0A4]'}`}>
              {n.icon}{n.label}
            </span>
          ))}
          <span className="mt-auto flex items-center gap-2.5 rounded-xl border border-[#FF1738]/35 bg-[#FF1738]/10 px-3 py-2.5 text-[11px] font-semibold text-[#FF8FA3]">
            <Bot size={15} /> AI Agent
          </span>
        </div>
        {/* main */}
        <div className="flex-1 min-w-0 p-4 sm:p-5">
          <p className="font-display text-base sm:text-xl font-bold">Welcome back, Creator!</p>
          <p className="text-[11px] mt-0.5" style={{ color: '#A6A0A4' }}>Here&apos;s what&apos;s happening in your workspace today.</p>
          <div className="grid grid-cols-3 gap-2.5 mt-4">
            {[['Total Posts', '24'], ['Total Videos', '48'], ['Queued', '12']].map(([l, v]) => (
              <div key={l} className="rounded-xl border border-white/[.08] bg-white/[.03] px-3 py-2.5 sm:px-4 sm:py-3">
                <p className="text-[8px] sm:text-[9px] font-bold tracking-widest uppercase" style={{ color: '#8A828A' }}>{l}</p>
                <p className="font-display text-base sm:text-xl font-bold mt-0.5">{v}</p>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-white/[.08] bg-white/[.03] p-3.5 mt-2.5">
            <div className="flex items-center justify-between mb-2">
              <p className="text-[11px] font-bold">Engagement overview</p>
              <p className="text-[9px]" style={{ color: '#8A828A' }}>Illustration</p>
            </div>
            <svg viewBox="0 0 560 150" className="w-full h-20 sm:h-24" preserveAspectRatio="none" aria-hidden>
              <defs>
                <linearGradient id="lpDashFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FF1738" stopOpacity="0.38" />
                  <stop offset="100%" stopColor="#FF1738" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[30, 65, 100, 135].map((y) => <line key={y} x1="0" x2="560" y1={y} y2={y} stroke="rgba(255,255,255,.06)" strokeWidth="1" />)}
              <polygon points="0,118 80,96 160,108 240,72 320,88 400,52 480,64 560,30 560,150 0,150" fill="url(#lpDashFill)" />
              <polyline points="0,118 80,96 160,108 240,72 320,88 400,52 480,64 560,30" fill="none" stroke="#FF3355" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" pathLength={100} className="lp-spark-line" />
              <circle cx="560" cy="30" r="5" fill="#FF1738" />
            </svg>
          </div>
          <div className="grid sm:grid-cols-[1.25fr_1fr] gap-2.5 mt-2.5">
            <div className="flex items-center gap-3 rounded-xl border border-white/[.08] bg-white/[.03] p-3">
              <span className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0" style={{ background: 'linear-gradient(140deg,#FF1738,#8F1028)' }}><Play size={16} className="text-white" /></span>
              <span className="min-w-0">
                <span className="block text-[11px] font-bold truncate">Reel preview</span>
                <span className="block text-[10px] truncate" style={{ color: '#A6A0A4' }}>Chef story — short video</span>
              </span>
              <span className="ml-auto flex shrink-0">
                <span className="w-6 h-6 rounded-full bg-[#1877F2] flex items-center justify-center text-white"><Facebook size={11} /></span>
                <span className="w-6 h-6 rounded-full -ml-1.5 flex items-center justify-center text-white" style={{ background: 'linear-gradient(45deg,#F58529,#DD2A7B,#8134AF)' }}><Instagram size={11} /></span>
              </span>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-white/[.08] bg-white/[.03] p-3">
              <span className="text-[#FF4D6B] shrink-0"><Send size={16} /></span>
              <span>
                <span className="block text-[11px] font-bold">Next publish</span>
                <span className="block text-[10px]" style={{ color: '#A6A0A4' }}>Today · 18:00</span>
              </span>
              <span className="ml-auto text-[9px] font-bold px-2 py-1 rounded-full border border-[#FF1738]/50 text-[#FF6B84]">Scheduled</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll('[data-reveal]'));
    if (!('IntersectionObserver' in window)) { els.forEach(el => el.classList.add('lp-revealed')); return; }
    const reveal = (el: Element) => {
      el.classList.add('lp-revealed');
      const t = (el as HTMLElement).style.transitionDelay;
      if (t) setTimeout(() => { (el as HTMLElement).style.transitionDelay = '0ms'; }, 1100);
    };
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => { if (e.isIntersecting) { reveal(e.target); io.unobserve(e.target); } });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    els.forEach(el => io.observe(el));
    const fallback = setTimeout(() => els.forEach(reveal), 3500);
    return () => { io.disconnect(); clearTimeout(fallback); };
  }, []);
  return (
    <div className="lp">
      {/* ============ SECTION 02 — HERO ============ */}
      <section className="relative overflow-x-clip">
        <div className="lp-hero-edge" aria-hidden />
        <div className="lp-ambient absolute -top-40 -left-40 w-[560px] h-[560px] rounded-full pointer-events-none" style={{ background: 'radial-gradient(circle,rgba(255,23,56,.16),transparent 65%)' }} aria-hidden />
        <div className="lp-ambient absolute top-24 right-[-120px] w-[520px] h-[520px] rounded-full pointer-events-none" style={{ background: 'radial-gradient(circle,rgba(143,16,40,.5),transparent 65%)', animationDelay: '-6s' }} aria-hidden />
        <div className="lp-particles" aria-hidden />
        <div className="lp-streak" style={{ width: '46%', top: '16%', left: '-6%', transform: 'rotate(-14deg)' }} aria-hidden />
        <div className="lp-streak" style={{ width: '34%', bottom: '10%', right: '-4%', transform: 'rotate(-14deg)' }} aria-hidden />

        <div className="relative max-w-[1360px] mx-auto px-4 sm:px-8 pt-12 pb-16 sm:pt-16 lg:pt-20 lg:pb-24 grid lg:grid-cols-[1.5fr_1fr] gap-12 lg:gap-6 items-center">
          {/* left copy */}
          <div className="max-w-[46rem]">
            <p className="lp-eyebrow"><span className="w-1.5 h-1.5 rounded-full bg-[#FF1738] lp-pulse-dot" /> AI-Powered Social Media Workspace</p>
            <h1 className="font-display text-[2.3rem] leading-[1.08] sm:text-5xl lg:text-[3.1rem] xl:text-[4rem] mt-6">
              Create. Automate.<br />Grow with <span className="lp-grad-text">PROMORA.</span>
            </h1>
            <p className="mt-6 text-base sm:text-lg leading-relaxed max-w-[29rem]" style={{ color: '#A6A0A4' }}>
              The all-in-one AI platform to generate stunning content, automate your social media &amp; grow your brand faster than ever.
            </p>
            <div className="flex flex-wrap items-center gap-3.5 mt-9">
              <Link to="/signup" className="lp-btn-red px-7 py-3.5 text-sm">Start Free <ArrowRight size={16} /></Link>
              <a href="#lp-features" className="lp-btn-outline px-7 py-3.5 text-sm">Explore Features</a>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 mt-10 text-sm font-semibold text-white/80">
              <span className="flex items-center gap-2"><Facebook size={16} style={{ color: '#5B9BF5' }} /> Facebook Pages</span>
              <span className="flex items-center gap-2"><Instagram size={16} style={{ color: '#E1306C' }} /> Instagram Professional</span>
              <span className="flex items-center gap-2"><ShieldCheck size={16} className="lp-red" /> Official Meta APIs</span>
            </div>
          </div>

          {/* right robot visual */}
          <div className="relative h-[620px] sm:h-[660px] lg:h-[620px] xl:h-[660px]" aria-label="PROMORA AI robot mascot with product panels">
            <div className="lp-orbit-glow" style={{ width: '80%', height: '34%', left: '10%', bottom: '6%' }} aria-hidden />
            <div className="lp-orbit" style={{ width: '118%', height: '44%', left: '-9%', top: '36%', transform: 'rotate(-8deg)' }} aria-hidden />
            <div className="lp-robot-glow" aria-hidden />
            <div className="lp-robot-stage absolute inset-0 pointer-events-none" aria-hidden="true"><img src="/robot-hero.svg" alt="PROMORA dimensional vector robot mascot hovering above a glowing holographic platform" className="lp-robot-img lp-robot-motion absolute left-1/2 top-[47%] -translate-x-1/2 -translate-y-1/2 h-auto w-[132%] sm:w-[min(700px,138%)] lg:w-[160%] xl:w-[min(860px,170%)] max-w-none object-contain select-none" draggable={false} /></div>
            <div className="lp-platform-base" aria-hidden="true" />
            <div className="lp-ring-spin top-[73%] sm:top-[77%] lg:top-[73%] xl:top-[80%] w-[88%] sm:w-[70%] lg:w-[115%] xl:w-[121%]" aria-hidden />

            {/* floating panel: AI Analytics */}
            <div className="lp-glass lp-float lp-float-analytics absolute z-20 left-0 lg:-left-4 xl:-left-14 top-[1%] w-[148px] sm:w-56 lg:w-60 p-3.5 sm:p-4">
              <p className="flex items-center justify-between text-[11px] font-bold">AI Analytics <span className="w-1.5 h-1.5 rounded-full bg-[#FF1738] lp-pulse-dot" /></p>
              <div className="mt-2"><Sparkline /></div>
              <p className="text-[9px] mt-1.5" style={{ color: '#A6A0A4' }}>Content performance</p>
            </div>

            {/* floating panel: Social Planner */}
            <div className="lp-glass lp-float lp-float-social absolute z-20 right-0 lg:-right-4 xl:-right-14 top-[2%] lg:top-[0%] w-[148px] sm:w-56 lg:w-60 p-3.5 sm:p-4" style={{ animationDelay: '1.2s' }}>
              <p className="text-[11px] font-bold">Social Planner</p>
              <div className="flex items-center gap-2 mt-2.5">
                <span className="w-8 h-8 rounded-full bg-[#1877F2] flex items-center justify-center text-white"><Facebook size={14} /></span>
                <span className="w-8 h-8 rounded-full flex items-center justify-center text-white" style={{ background: 'linear-gradient(45deg,#F58529,#DD2A7B,#8134AF)' }}><Instagram size={14} /></span>
              </div>
              <p className="text-[9px] mt-2" style={{ color: '#A6A0A4' }}>Plan · Schedule · Grow</p>
            </div>

            {/* floating panel: Data Insights */}
            <div className="lp-glass lp-float lp-float-insights absolute z-20 left-0 lg:-left-6 xl:-left-20 bottom-[30%] w-[158px] sm:w-60 lg:w-64 p-3.5 sm:p-4 flex items-center gap-2.5 sm:gap-3" style={{ animationDelay: '2s' }}>
              <Donut />
              <span>
                <span className="block text-[11px] font-bold">Data Insights</span>
                <span className="block h-1.5 w-16 rounded bg-white/15 mt-2" />
                <span className="block h-1.5 w-11 rounded bg-white/15 mt-1.5" />
                <span className="block h-1.5 w-14 rounded bg-[#FF1738]/70 mt-1.5" />
              </span>
            </div>

            {/* floating panel: Performance */}
            <div className="lp-glass lp-float lp-float-performance absolute z-20 right-0 lg:-right-4 xl:-right-10 bottom-[30%] w-[148px] sm:w-56 lg:w-60 p-3.5 sm:p-4" style={{ animationDelay: '.6s' }}>
              <p className="text-[11px] font-bold mb-2">Performance</p>
              <MiniBars />
            </div>
            
            <div className="lp-glass lp-float lp-float-content absolute z-20 left-[2%] sm:left-[5%] lg:left-[1%] bottom-[1%] sm:bottom-[0%] w-[148px] sm:w-56 lg:w-60 p-3.5 sm:p-4" style={{ animationDelay: '1.8s' }}>
              <div className="flex items-center gap-2.5">
                <span className="lp-mini-icon"><PenSquare size={16}/></span>
                <span className="min-w-0"><span className="block text-[11px] font-bold">AI Content Studio</span><span className="block text-[9px] mt-1 text-white/55">Captions · Hashtags · Copy</span></span>
              </div>
              <div className="mt-3 flex gap-1.5"><span className="h-1.5 flex-1 rounded-full bg-[#FF3355]/80"/><span className="h-1.5 w-8 rounded-full bg-white/15"/><span className="h-1.5 w-5 rounded-full bg-white/10"/></div>
            </div>
            <div className="lp-glass lp-float lp-float-media absolute z-20 right-[2%] sm:right-[5%] lg:right-[1%] bottom-[1%] sm:bottom-[0%] w-[148px] sm:w-56 lg:w-60 p-3.5 sm:p-4" style={{ animationDelay: '2.5s' }}>
              <div className="flex items-center gap-2.5">
                <span className="lp-mini-icon"><Clapperboard size={16}/></span>
                <span className="min-w-0"><span className="block text-[11px] font-bold">Image &amp; Video Studio</span><span className="block text-[9px] mt-1 text-white/55">Create · Edit · Export</span></span>
              </div>
              <div className="mt-3 flex items-center gap-1.5"><span className="w-5 h-5 rounded-md bg-[#FF1738]/25 border border-[#FF1738]/30"/><span className="h-1.5 flex-1 rounded-full bg-white/15"/><span className="w-5 h-5 rounded-md bg-white/10"/></div>
            </div>
          </div>
        </div>
      </section>

      {/* ============ SECTION 02B — CAPABILITY CARDS (reference row) ============ */}
      <section className="relative overflow-x-clip">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 pt-4 pb-14 lg:pb-20 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { icon: <Bot size={20} />, t: 'AI Agent', d: 'One instruction becomes a month of planned content.', to: '/app/agent', hot: true },
            { icon: <Zap size={20} />, t: 'Automation', d: 'Scheduling and publishing on autopilot — or approval-first.', to: '/app/calendar', hot: false },
            { icon: <BarChart3 size={20} />, t: 'Analytics', d: 'Performance insights and smart recommendations.', to: '/app/analytics', hot: false },
            { icon: <Share2 size={20} />, t: 'Integrations', d: 'Facebook & Instagram via official Meta APIs.', to: '/app/accounts', hot: false },
          ].map((c, i) => (
            <Link key={c.t} to={c.to} className="lp-card group relative p-6 block" data-reveal style={{ transitionDelay: `${i * 80}ms`, ...(c.hot ? { background: 'linear-gradient(150deg,#6E1024,#3A0A15 70%)', borderColor: 'rgba(255,90,120,.45)' } : {}) }}>
              <span className={`w-11 h-11 rounded-xl flex items-center justify-center mb-5 ${c.hot ? 'bg-[#FF1738] text-white shadow-[0_0_20px_rgba(255,23,56,.65)]' : 'bg-white/[.05] border border-white/10 text-white/85'}`}>{c.icon}</span>
              <h3 className="font-display text-lg font-bold">{c.t}</h3>
              <p className="text-sm leading-snug mt-2 max-w-[16rem]" style={{ color: '#A6A0A4' }}>{c.d}</p>
              <span className="absolute bottom-5 right-5 w-9 h-9 rounded-full border border-white/20 text-white/80 flex items-center justify-center transition-all group-hover:bg-[#FF1738] group-hover:border-[#FF1738] group-hover:text-white group-hover:shadow-[0_0_18px_rgba(255,23,56,.6)]" aria-hidden><ArrowRight size={15} /></span>
            </Link>
          ))}
        </div>
      </section>

      {/* ============ SECTION 03 — PLATFORM STRIP ============ */}
      <section className="relative overflow-x-clip border-b border-white/[.08]" style={{ background: '#070507' }}>
        <svg className="absolute -top-6 left-1/2 -translate-x-1/2 w-[170%] sm:w-[130%] lg:w-[105%] max-w-none pointer-events-none" viewBox="0 0 1200 140" preserveAspectRatio="none" aria-hidden>
          <path d="M0 128 Q600 -24 1200 128" fill="none" stroke="rgba(255,23,56,.4)" strokeWidth="1.5" />
          <path d="M0 138 Q600 -8 1200 138" fill="none" stroke="rgba(255,23,56,.14)" strokeWidth="1" />
        </svg>
        <div className="relative max-w-[1360px] mx-auto px-4 sm:px-8 pt-14 pb-9">
          <p className="text-center text-[10px] sm:text-[11px] font-bold tracking-[.32em] uppercase" style={{ color: '#8A828A' }}>Connected via official Meta Graph APIs</p>
          <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-4 mt-6">
            <span className="flex items-center gap-2.5 font-display text-lg font-bold text-white/85"><Facebook size={21} style={{ color: '#5B9BF5' }} /> Facebook Pages</span>
            <span className="flex items-center gap-2.5 font-display text-lg font-bold text-white/85"><Instagram size={21} style={{ color: '#E1306C' }} /> Instagram Professional</span>
            <span className="flex items-center gap-2.5 font-display text-lg font-bold text-white/85"><ShieldCheck size={20} className="lp-red" /> Official Meta OAuth</span>
            <span className="flex items-center gap-2.5 font-display text-lg font-bold text-white/85"><Zap size={20} className="lp-red" /> Fully Automatic Publishing</span>
          </div>
        </div>
      </section>

      {/* ============ SECTION 04 — FEATURES ============ */}
      <section id="lp-features" className="relative overflow-x-clip scroll-mt-24">
        <div className="lp-particles" aria-hidden />
        <div className="lp-streak" style={{ width: '36%', top: '8%', right: '-8%', transform: 'rotate(-12deg)' }} aria-hidden />
        <div className="relative max-w-[1400px] mx-auto px-4 sm:px-6 py-16 lg:py-24 grid lg:grid-cols-[1fr_1.85fr] gap-12 lg:gap-14">
          <div className="lg:self-center" data-reveal>
            <p className="lp-eyebrow"><Zap size={12} /> Powerful Features</p>
            <h2 className="font-display text-4xl lg:text-[2.3rem] xl:text-[2.35rem] leading-[1.12] mt-6">
              Everything You Need to <span className="lp-grad-text">Supercharge Your Content.</span>
            </h2>
            <p className="mt-5 leading-relaxed max-w-md" style={{ color: '#A6A0A4' }}>
              From AI content creation to advanced analytics, PROMORA gives you the tools to work smarter, not harder.
            </p>
            <Link to="/features" className="lp-btn-red px-6 py-3 text-sm mt-8">View All Features <ArrowRight size={15} /></Link>
          </div>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {FEATURES.map((f, i) => (
              <Link key={f.t} to={f.to} className="lp-card p-5 block group" data-reveal style={{ transitionDelay: `${i * 70}ms` }}>
                <span className="lp-icon-tile mb-4">{f.icon}</span>
                <h3 className="font-display text-lg font-bold leading-snug">{f.t}</h3>
                <p className="text-sm leading-snug mt-2" style={{ color: '#A6A0A4' }}>{f.d}</p>
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold mt-4 lp-red opacity-0 -translate-x-1 transition-all group-hover:opacity-100 group-hover:translate-x-0">Open workspace <ArrowRight size={14} /></span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ============ SECTION 05 — DASHBOARD SHOWCASE ============ */}
      <section id="lp-dashboard" className="relative overflow-x-clip border-t border-white/[.07]" style={{ background: 'linear-gradient(180deg,#070507,#050505)' }}>
        <div className="lp-ambient absolute top-1/3 -left-40 w-[560px] h-[560px] rounded-full pointer-events-none" style={{ background: 'radial-gradient(circle,rgba(255,23,56,.19),transparent 65%)' }} aria-hidden />
        <div className="lp-particles" aria-hidden />
        <div className="relative max-w-[1360px] mx-auto px-4 sm:px-8 py-20 lg:py-28 grid lg:grid-cols-[1.55fr_1fr] gap-16 lg:gap-10 items-center">
          {/* angled dashboard scene */}
          <div className="relative lp-dash-scene pt-12 sm:pt-16 pb-6" data-reveal>
            <div className="lp-orbit" style={{ width: '125%', height: '58%', left: '-14%', top: '22%', transform: 'rotate(-8deg)' }} aria-hidden />
            <div className="lp-orbit-glow" style={{ width: '80%', height: '26%', left: '8%', bottom: '-2%' }} aria-hidden />
            {/* secondary overlapping screen */}
            <div className="lp-dash-back absolute -top-4 right-[-3%] sm:-right-[4%] w-[54%] rounded-2xl border border-[#FF1738]/25 p-4 hidden sm:block shadow-[0_24px_60px_rgba(0,0,0,.6)]" style={{ background: 'linear-gradient(150deg,#160E12,#0B080A)' }} aria-hidden>
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold text-white/85">Content preview</p>
                <span className="flex gap-1"><span className="w-1.5 h-1.5 rounded-full bg-[#FF1738]" /><span className="w-1.5 h-1.5 rounded-full bg-white/25" /></span>
              </div>
              <svg viewBox="0 0 200 64" className="w-full h-14 mt-3" preserveAspectRatio="none">
                <polyline points="0,48 34,38 68,44 102,26 136,33 170,16 200,20" fill="none" stroke="#FF3355" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" pathLength={100} className="lp-spark-line" />
                <polygon points="0,48 34,38 68,44 102,26 136,33 170,16 200,20 200,64 0,64" fill="rgba(255,23,56,.14)" />
              </svg>
              <div className="space-y-2 mt-3">
                <div className="h-2 rounded bg-white/15 w-4/5" />
                <div className="h-2 rounded bg-white/15 w-3/5" />
                <div className="h-2 rounded bg-[#FF1738]/60 w-2/3" />
              </div>
            </div>
            <div className="relative z-10 w-full sm:w-[90%]">
              <DashboardMock />
            </div>
            {/* floating platform badges */}
            <div className="absolute -top-1 right-[10%] sm:right-[16%] z-20 flex lp-float">
              <span className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#1877F2] border-4 border-[#050505] flex items-center justify-center text-white shadow-[0_0_24px_rgba(24,119,242,.55)]"><Facebook size={19} /></span>
              <span className="w-11 h-11 sm:w-12 sm:h-12 rounded-full -ml-3 border-4 border-[#050505] flex items-center justify-center text-white shadow-[0_0_24px_rgba(221,42,123,.5)]" style={{ background: 'linear-gradient(45deg,#F58529,#DD2A7B,#8134AF)' }}><Instagram size={19} /></span>
            </div>
          </div>

          {/* right copy */}
          <div className="relative z-10" data-reveal>
            <p className="lp-eyebrow"><Sparkles size={12} /> Inside the Workspace</p>
            <h2 className="font-display text-4xl sm:text-5xl leading-[1.12] mt-6">
              Create. Automate.<br />Grow Your <span className="lp-grad-text">Brand.</span>
            </h2>
            <p className="mt-5 leading-relaxed" style={{ color: '#A6A0A4' }}>
              Powerful analytics and smart automation help you save time, reach more people, and get better results.
            </p>
            <ul className="space-y-4 mt-8">
              {[
                'Detailed Analytics & Reports',
                'Smart Automation — fully automatic or approval-based',
                'Multi-Platform Publishing via official Meta APIs',
              ].map((b) => (
                <li key={b} className="flex items-start gap-3 font-semibold text-[.95rem]">
                  <span className="w-6 h-6 rounded-full bg-[#FF1738] text-white flex items-center justify-center shrink-0 shadow-[0_0_14px_rgba(255,23,56,.6)]"><Check size={13} /></span>
                  {b}
                </li>
              ))}
            </ul>
            <Link to="/app" className="lp-btn-red px-7 py-3.5 text-sm mt-10">Explore Dashboard <ArrowRight size={16} /></Link>
          </div>
        </div>
      </section>

      {/* ============ SECTION 06 — INTEGRATIONS ============ */}
      <section id="lp-integrations" className="relative overflow-x-clip">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 py-16 lg:py-24">
          <div className="lp-card lp-glow-border relative overflow-hidden p-6 sm:p-10" data-reveal>
            <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full pointer-events-none" style={{ background: 'radial-gradient(circle,rgba(255,23,56,.18),transparent 65%)' }} aria-hidden />
            <div className="relative flex flex-wrap items-center justify-between gap-8">
              <div className="max-w-md">
                <p className="lp-eyebrow"><Zap size={12} /> Seamless Integrations</p>
                <h2 className="font-display text-3xl sm:text-4xl mt-5">Connect Your Favorite Tools</h2>
                <p className="text-sm leading-relaxed mt-3" style={{ color: '#A6A0A4' }}>
                  PROMORA publishes through the official Meta Graph APIs to the Facebook Pages and Instagram Professional Accounts you authorise — so you can do more with less effort.
                </p>
              </div>
              <div className="flex items-center gap-2.5 sm:gap-4">
                <Link to="/app/accounts" aria-label="Connect Facebook Pages" className="w-[52px] h-[52px] sm:w-[72px] sm:h-[72px] rounded-2xl border border-white/10 bg-white/[.03] flex items-center justify-center transition hover:border-[#FF1738]/60 hover:shadow-[0_0_22px_rgba(255,23,56,.35)]">
                  <Facebook size={24} className="sm:w-[27px] sm:h-[27px]" style={{ color: '#5B9BF5' }} />
                </Link>
                <Link to="/app/accounts" aria-label="Connect Instagram Professional Accounts" className="w-[52px] h-[52px] sm:w-[72px] sm:h-[72px] rounded-2xl border border-white/10 bg-white/[.03] flex items-center justify-center transition hover:border-[#FF1738]/60 hover:shadow-[0_0_22px_rgba(255,23,56,.35)]">
                  <Instagram size={24} className="sm:w-[27px] sm:h-[27px]" style={{ color: '#E1306C' }} />
                </Link>
                <span className="relative w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl border border-white/10 bg-white/[.02] flex items-center justify-center opacity-40" aria-label="YouTube — planned">
                  <Youtube size={24} className="text-white sm:w-[27px] sm:h-[27px]" />
                  <span className="absolute -top-2 -right-2 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-[#FF1738] text-white">Soon</span>
                </span>
                <span className="relative w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl border border-white/10 bg-white/[.02] flex items-center justify-center opacity-40" aria-label="LinkedIn — planned">
                  <Linkedin size={24} className="text-white sm:w-[26px] sm:h-[26px]" />
                  <span className="absolute -top-2 -right-2 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-[#FF1738] text-white">Soon</span>
                </span>
                <Link to="/app/accounts" aria-label="Connect a platform" className="w-[52px] h-[52px] sm:w-[72px] sm:h-[72px] rounded-2xl border border-[#FF1738]/50 bg-[#FF1738]/10 flex items-center justify-center text-[#FF4D6B] transition hover:bg-[#FF1738] hover:text-white hover:shadow-[0_0_24px_rgba(255,23,56,.5)]">
                  <Plus size={24} className="sm:w-[26px] sm:h-[26px]" />
                </Link>
              </div>
            </div>
          </div>
          <p className="text-center text-xs mt-6" style={{ color: '#8A828A' }}>
            Facebook &amp; Instagram are supported today via official Meta OAuth. YouTube, TikTok and LinkedIn are planned expansions.
          </p>
        </div>
      </section>

      {/* ============ SECTION 07 — PRODUCT BENEFITS (testimonial composition, no fabricated reviews) ============ */}
      <section className="relative overflow-x-clip border-t border-white/[.07]" style={{ background: '#070507' }}>
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 py-20 lg:py-28">
          <div className="text-center" data-reveal>
            <p className="lp-eyebrow"><Sparkles size={12} /> Why PROMORA</p>
            <h2 className="font-display text-4xl sm:text-5xl mt-6">
              Built for <span className="lp-grad-text">Creators, Brands &amp; Agencies</span>
            </h2>
          </div>
          <div className="grid md:grid-cols-3 gap-5 mt-14">
            {BENEFITS.map((b, i) => (
              <div key={b.title} className="lp-card p-7 sm:p-8 flex flex-col" data-reveal style={{ transitionDelay: `${i * 90}ms` }}>
                <p className="text-[.98rem] leading-relaxed font-medium flex-1">&ldquo;{b.quote}&rdquo;</p>
                <div className="flex items-center gap-3.5 border-t border-white/[.08] pt-6 mt-7">
                  <span className="w-11 h-11 rounded-full bg-[#FF1738]/15 border border-[#FF1738]/40 text-[#FF4D6B] flex items-center justify-center shrink-0">{b.icon}</span>
                  <span>
                    <span className="block font-display font-bold text-[.95rem]">{b.title}</span>
                    <span className="block text-xs mt-0.5" style={{ color: '#A6A0A4' }}>{b.sub}</span>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ SECTION 08 — FINAL CTA ============ */}
      <section className="relative overflow-x-clip">
        <div className="lp-particles" aria-hidden />
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 py-16 lg:py-24">
          <div className="relative overflow-hidden rounded-[28px] border border-[#FF1738]/35 px-7 py-12 sm:p-14 lg:p-16" data-reveal style={{ background: 'radial-gradient(ellipse 70% 120% at 18% 50%,rgba(143,16,40,.5),transparent 60%),linear-gradient(120deg,#14090D,#070507 55%)' }}>
            <div className="lp-streak" style={{ width: '55%', top: '12%', right: '-10%', transform: 'rotate(-10deg)' }} aria-hidden />
            <div className="relative grid md:grid-cols-[1.4fr_1fr] gap-10 items-center">
              <div>
                <span className="lp-icon-tile !w-14 !h-14 !rounded-2xl mb-6"><Crown size={24} /></span>
                <h2 className="font-display text-4xl sm:text-5xl leading-[1.12]">Ready to Get <span className="lp-grad-text">Started?</span></h2>
                <p className="mt-4 leading-relaxed max-w-lg" style={{ color: '#A6A0A4' }}>
                  Create your workspace, define your brand, and let PROMORA&apos;s agent take the daily workload off your shoulders.
                </p>
                <div className="flex flex-wrap gap-3.5 mt-8">
                  <Link to="/signup" className="lp-btn-red px-7 py-3.5 text-sm">Start Free <ArrowRight size={16} /></Link>
                  <Link to="/how-it-works" className="lp-btn-outline px-7 py-3.5 text-sm">Learn More</Link>
                </div>
              </div>
              <div className="relative h-52 sm:h-60 flex items-center justify-center" aria-hidden>
                <div className="lp-orbit-glow" style={{ width: '85%', height: '55%', bottom: '0%' }} />
                <div className="lp-orbit" style={{ width: '92%', height: '42%', bottom: '4%', transform: 'rotate(-6deg)' }} />
                <div className="lp-orbit" style={{ width: '68%', height: '30%', bottom: '10%', transform: 'rotate(-6deg)', opacity: .6 }} />
                <div className="lp-float lp-cta-emblem relative w-40 h-40 sm:w-48 sm:h-48 rounded-[30px] border border-[#FF1738]/60 bg-black/70 flex items-center justify-center shadow-[0_0_55px_rgba(255,23,56,.45)]">
                  <svg width="132" height="132" viewBox="0 0 64 64" style={{ filter: 'drop-shadow(0 0 14px rgba(255,23,56,.85))' }}>
                    <path d="M22 50V14h13.5c7.7 0 13 4.6 13 11.4 0 6.7-5.3 11.1-13 11.1H29V50h-7zm7-19.6h6.2c3.6 0 6-1.9 6-5 0-3.2-2.4-5.2-6-5.2H29v10.2z" fill="#FF1738" />
                    <path d="M48 14 42.5 23" stroke="#FF1738" strokeWidth="1.4" />
                    <circle cx="48" cy="14" r="2.8" fill="#FF1738" /><circle cx="42.5" cy="23" r="1.8" fill="#FF1738" />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
