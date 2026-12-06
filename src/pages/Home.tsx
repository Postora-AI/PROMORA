import { Link } from 'react-router-dom';
import { ArrowRight, Play, Check, X, Bot, PenSquare, CalendarDays, Send, BarChart3, Sparkles, Facebook, Instagram, Clock3, ShieldCheck, Zap, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { GoldLink, GhostLink, DemoBadge } from '../components/ui';
import { PLANS } from '../lib/plans';
import { useStore } from '../lib/store';

function DashboardPreview() {
  const bars = [38, 52, 44, 66, 58, 82, 74, 95];
  return (
    <div className="relative panel-gold glow p-4 sm:p-5 text-left" aria-label="Preview of the PROMORA dashboard (illustration)">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-red-400/70" /><span className="w-2.5 h-2.5 rounded-full bg-gold/70" /><span className="w-2.5 h-2.5 rounded-full bg-emerald-400/70" /></div>
        <span className="text-[.65rem] tracking-widest uppercase muted font-bold">PROMORA · AI Agent</span>
        <DemoBadge />
      </div>
      <div className="grid sm:grid-cols-[1fr_1.4fr] gap-4">
        <div className="space-y-3">
          <div className="rounded-2xl p-4" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
            <p className="text-[.65rem] tracking-widest uppercase muted font-bold mb-2 flex items-center gap-1.5"><Bot size={13} className="text-gold" /> Agent instruction</p>
            <p className="text-[.82rem] leading-relaxed italic">“One image post and two short videos daily for my restaurant — publish on Facebook &amp; Instagram at the best times.”</p>
            <span className="inline-flex items-center gap-1.5 mt-3 text-[.68rem] font-bold text-emerald-300"><span className="w-1.5 h-1.5 rounded-full bg-emerald-300 pulse-dot" /> Planning your December calendar…</span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[['Posts', '24'], ['Videos', '48'], ['Queued', '12']].map(([l, v]) => (
              <div key={l} className="rounded-xl py-3" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
                <p className="font-display text-xl font-bold text-gold">{v}</p><p className="text-[.62rem] tracking-widest uppercase muted font-bold">{l}</p>
              </div>
            ))}
          </div>
          <div className="rounded-xl px-3.5 py-3 flex items-center gap-3 text-[.8rem]" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
            <Send size={16} className="text-gold shrink-0" /><span className="flex-1">Next publish <b>Today · 18:00</b></span><span className="text-[.65rem] font-bold px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">Scheduled</span>
          </div>
        </div>
        <div className="rounded-2xl p-4 flex flex-col" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}>
          <div className="flex justify-between items-center mb-3"><p className="text-[.65rem] tracking-widest uppercase muted font-bold">Engagement preview</p><span className="text-[.65rem] muted">Illustration</span></div>
          <div className="flex-1 flex items-end gap-2 min-h-[110px]" aria-hidden>
            {bars.map((h, i) => <div key={i} className="flex-1 rounded-t-lg gold-grad opacity-90 hover:opacity-100 transition" style={{ height: `${h}%` }} />)}
          </div>
          <div className="flex justify-between text-[.6rem] muted mt-2 font-bold"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span><span>Mon</span></div>
        </div>
      </div>
    </div>
  );
}

const FAQS = [
  ['Which platforms does PROMORA support?', 'PROMORA is built first for Facebook Pages and Instagram Professional Accounts via the official Meta Graph APIs. YouTube, TikTok, LinkedIn and Pinterest are planned expansions.'],
  ['Can the AI publish completely on its own?', 'Yes — Fully Automatic is the default publishing mode. If you prefer control, switch any account or campaign to Approval Required and review content before it goes live.'],
  ['Is PROMORA connected to my accounts already?', 'No connection is made until you sign in with Meta OAuth and authorise specific Pages/accounts. PROMORA never asks for your Facebook password and never displays a fake “connected” status.'],
  ['What do I need to get started?', 'A PROMORA account, your Brand Profile, and authorised Meta connections. Until backend services are configured for your workspace, the dashboard runs in a clearly labelled demo mode.'],
];

export default function Home() {
  const { theme } = useStore();
  const [openFaq, setOpenFaq] = useState(0);
  const features = [
    { icon: <Bot size={22} />, t: 'Autonomous AI Agent', d: 'Give one instruction — the agent plans a month of content, creates posts and videos, picks the best times, and publishes.', to: '/app/agent' },
    { icon: <PenSquare size={22} />, t: 'Content Studio', d: 'Captions, hashtags and marketing copy in your brand voice, formatted for Facebook and Instagram.', to: '/app/content' },
    { icon: <CalendarDays size={22} />, t: 'Smart Scheduling', d: 'A monthly, weekly and daily calendar with drag-and-drop planning and recommended posting times.', to: '/app/calendar' },
    { icon: <Send size={22} />, t: 'Automatic Publishing', d: 'Fully automatic by default, or approval-first when you want a human eye on every post.', to: '/app/scheduled' },
    { icon: <BarChart3 size={22} />, t: 'Marketing Intelligence', d: 'Performance analytics, trend signals and AI recommendations — only from genuinely connected data.', to: '/app/analytics' },
    { icon: <ShieldCheck size={22} />, t: 'Secure by Design', d: 'Official Meta OAuth, protected tokens, tenant isolation and row-level security architecture.', to: '/solutions' },
  ];
  const problems = ['Hours lost writing captions and chasing posting times', 'Inconsistent presence — quiet weeks, then rushed bursts', 'Guessing what to post, when, and with which hashtags', 'No clear view of what is actually working'];
  const solutions = ['One AI agent plans and creates content on schedule', 'Publishing at recommended best times, automatically', 'Brand-aware captions, hashtags and media in minutes', 'Honest analytics with actionable AI recommendations'];
  return (
    <div className="overflow-x-clip">
      {/* HERO */}
      <section className="relative">
        <div className="absolute inset-0 pointer-events-none" aria-hidden>
          <div className="absolute inset-0 pattern opacity-40" />
          <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[900px] h-[520px] rounded-full" style={{ background: theme === 'dark' ? 'radial-gradient(closest-side, rgba(214,181,109,.16), transparent)' : 'radial-gradient(closest-side, rgba(214,181,109,.25), transparent)' }} />
          <div className="absolute top-40 -left-40 w-[420px] h-[420px] rounded-full" style={{ background: 'radial-gradient(closest-side, rgba(82,29,42,.5), transparent)' }} />
          <div className="absolute top-64 -right-40 w-[460px] h-[460px] rounded-full" style={{ background: 'radial-gradient(closest-side, rgba(16,29,54,.75), transparent)' }} />
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-16 pb-16 sm:pt-24 sm:pb-24 text-center">
          <p className="eyebrow fade-up">PROMORA · AI Social Media Automation</p>
          <h1 className="font-display font-bold leading-[1.04] mt-6 text-[2.9rem] sm:text-7xl lg:text-[5.4rem] fade-up">
            Your Social Media.<br /><span className="gold-text italic">On Autopilot.</span>
          </h1>
          <p className="muted max-w-2xl mx-auto mt-6 text-base sm:text-lg leading-relaxed fade-up">
            Meet your intelligent AI marketing assistant. Create, schedule, publish, and grow your social media presence — without the daily workload.
          </p>
          <div className="flex flex-wrap justify-center gap-3 mt-9 fade-up">
            <GoldLink to="/signup">Start Free <ArrowRight size={17} /></GoldLink>
            <GhostLink to="/app"><Play size={16} className="text-gold" /> Explore Platform</GhostLink>
          </div>
          <p className="text-xs muted mt-4">Facebook Pages &amp; Instagram Professional Accounts · Built on official Meta APIs</p>
          <div className="max-w-4xl mx-auto mt-14 floaty"><DashboardPreview /></div>
          <div className="flex flex-wrap justify-center gap-x-10 gap-y-3 mt-10 text-sm muted font-semibold">
            <span className="flex items-center gap-2"><Facebook size={17} className="text-gold" /> Facebook Pages</span>
            <span className="flex items-center gap-2"><Instagram size={17} className="text-gold" /> Instagram Professional</span>
            <span className="flex items-center gap-2"><Clock3 size={17} className="text-gold" /> Smart scheduling</span>
            <span className="flex items-center gap-2"><Zap size={17} className="text-gold" /> Autonomous agent</span>
          </div>
        </div>
      </section>

      {/* PROBLEM / SOLUTION */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
        <p className="eyebrow text-center mb-3">The manual way vs. PROMORA</p>
        <h2 className="font-display text-4xl sm:text-5xl font-bold text-center mb-12">Social media shouldn’t be a <span className="gold-text italic">second job.</span></h2>
        <div className="grid md:grid-cols-2 gap-5">
          <div className="panel p-7 sm:p-9">
            <h3 className="font-display text-2xl font-bold mb-6 flex items-center gap-2.5"><span className="w-9 h-9 rounded-xl bg-burgundy/60 border border-red-300/25 text-red-200 flex items-center justify-center"><X size={18} /></span> Managing it manually</h3>
            <ul className="space-y-4">{problems.map(p => <li key={p} className="flex gap-3 text-[.95rem] muted leading-relaxed"><X size={18} className="text-red-300 shrink-0 mt-0.5" />{p}</li>)}</ul>
          </div>
          <div className="panel-gold p-7 sm:p-9">
            <h3 className="font-display text-2xl font-bold mb-6 flex items-center gap-2.5"><span className="w-9 h-9 rounded-xl gold-grad text-obsidian flex items-center justify-center"><Check size={18} /></span> With PROMORA</h3>
            <ul className="space-y-4">{solutions.map(p => <li key={p} className="flex gap-3 text-[.95rem] leading-relaxed"><Check size={18} className="text-gold shrink-0 mt-0.5" />{p}</li>)}</ul>
            <Link to="/how-it-works" className="inline-flex items-center gap-2 text-gold font-semibold text-sm mt-7 hover:gap-3 transition-all">See how it works <ArrowRight size={15} /></Link>
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section className="border-y" style={{ borderColor: 'var(--line2)', background: 'var(--bg2)' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
          <p className="eyebrow text-center mb-3">The platform</p>
          <h2 className="font-display text-4xl sm:text-5xl font-bold text-center mb-4">One intelligent system for <span className="gold-text italic">every post.</span></h2>
          <p className="muted text-center max-w-2xl mx-auto mb-12">From a single sentence of instruction to a month of published content — PROMORA handles the whole journey.</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {features.map(f => (
              <Link key={f.t} to={f.to} className="panel p-7 group hover:-translate-y-1 transition-transform block">
                <span className="w-12 h-12 rounded-2xl gold-grad text-obsidian flex items-center justify-center mb-5 group-hover:scale-105 transition">{f.icon}</span>
                <h3 className="font-display text-2xl font-bold mb-2.5">{f.t}</h3>
                <p className="muted text-sm leading-relaxed">{f.d}</p>
                <span className="inline-flex items-center gap-1.5 text-gold text-sm font-semibold mt-4">Open workspace <ArrowRight size={14} /></span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* AGENT SPOTLIGHT */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24 grid lg:grid-cols-2 gap-10 items-center">
        <div>
          <p className="eyebrow mb-3">Autonomous AI agent</p>
          <h2 className="font-display text-4xl sm:text-5xl font-bold leading-tight mb-5">Brief it once.<br /><span className="gold-text italic">It does the month.</span></h2>
          <blockquote className="panel-gold p-6 italic text-[.98rem] leading-relaxed mb-6">“From December 1 to December 30, create one image post and two short videos every day about my restaurant, its food, promotions, and special offers. Publish on Facebook and Instagram at the best available times.”</blockquote>
          <ol className="space-y-3 text-sm">
            {['Understands your instruction and brand profile', 'Builds a monthly content calendar with captions & hashtags', 'Prepares images and video scripts, chooses best times', 'Publishes automatically — or waits for your approval', 'Monitors performance and recommends improvements'].map((s, i) => (
              <li key={s} className="flex gap-3"><span className="w-6 h-6 rounded-full gold-grad text-obsidian text-xs font-bold flex items-center justify-center shrink-0">{i + 1}</span><span className="muted leading-relaxed">{s}</span></li>
            ))}
          </ol>
          <GoldLink to="/app/agent" className="mt-8">Try the Agent Workspace <ArrowRight size={16} /></GoldLink>
        </div>
        <div className="panel p-6">
          <div className="flex items-center gap-3 mb-5">
            <span className="w-11 h-11 rounded-2xl gold-grad text-obsidian flex items-center justify-center"><Sparkles size={20} /></span>
            <div><p className="font-semibold">PROMORA Agent</p><p className="text-xs muted flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-emerald-300 pulse-dot" /> Online · Planning preview</p></div>
            <span className="ml-auto"><DemoBadge /></span>
          </div>
          {[
            ['Analysing brand profile', 'Done', true], ['Generating December strategy', 'Done', true],
            ['Creating 30-day calendar', 'In progress', false], ['Preparing images & video scripts', 'Queued', false], ['Scheduling at best times', 'Queued', false],
          ].map(([t, s, done]) => (
            <div key={t as string} className="flex items-center gap-3 py-3 border-b last:border-0" style={{ borderColor: 'var(--line2)' }}>
              <span className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${done ? 'gold-grad text-obsidian' : 'border border-gold/40 text-gold'}`}>{done ? <Check size={13} /> : <Clock3 size={13} />}</span>
              <span className="flex-1 text-sm">{t}</span><span className={`text-xs font-bold ${done ? 'text-emerald-300' : 'muted'}`}>{s}</span>
            </div>
          ))}
          <p className="text-xs muted mt-4 leading-relaxed">Illustrative preview. Live autonomous execution runs through PROMORA’s backend AI service once connected — see the Agent workspace to build your own task.</p>
        </div>
      </section>

      {/* PRICING PREVIEW */}
      <section className="border-y" style={{ borderColor: 'var(--line2)', background: 'var(--bg2)' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
          <p className="eyebrow text-center mb-3">Pricing</p>
          <h2 className="font-display text-4xl sm:text-5xl font-bold text-center mb-12">Start free. <span className="gold-text italic">Scale when you’re ready.</span></h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {PLANS.map(p => (
              <div key={p.id} className={`p-7 flex flex-col ${p.popular ? 'panel-gold glow' : 'panel'}`}>
                {p.popular && <span className="self-start text-[.65rem] font-bold tracking-widest uppercase px-2.5 py-1 rounded-full gold-grad text-obsidian mb-3">Most popular</span>}
                <h3 className="font-display text-2xl font-bold">{p.name}</h3>
                <p className="font-display text-4xl font-bold mt-3">{p.price.monthly}<span className="text-base muted font-sans font-medium"> /mo</span></p>
                <ul className="space-y-2.5 mt-6 text-sm muted flex-1">{p.features.slice(0, 4).map(f => <li key={f} className="flex gap-2.5"><Check size={16} className="text-gold shrink-0 mt-0.5" />{f}</li>)}</ul>
                <Link to="/pricing" className={`${p.popular ? 'btn-gold' : 'btn-ghost'} text-center py-3 text-sm mt-7`}>View {p.name}</Link>
              </div>
            ))}
          </div>
          <p className="text-center text-xs muted mt-6">Paid-plan prices are configurable placeholders until launch pricing is published.</p>
        </div>
      </section>

      {/* FAQ */}
      <section className="max-w-3xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
        <p className="eyebrow text-center mb-3">FAQ</p>
        <h2 className="font-display text-4xl sm:text-5xl font-bold text-center mb-10">Questions, <span className="gold-text italic">answered.</span></h2>
        <div className="space-y-3">
          {FAQS.map(([q, a], i) => (
            <div key={q} className="panel overflow-hidden">
              <button className="w-full flex items-center justify-between gap-4 px-6 py-5 text-left font-semibold" aria-expanded={openFaq === i} onClick={() => setOpenFaq(openFaq === i ? -1 : i)}>{q}<ChevronDown size={18} className={`text-gold shrink-0 transition-transform ${openFaq === i ? 'rotate-180' : ''}`} /></button>
              {openFaq === i && <p className="px-6 pb-6 muted text-sm leading-relaxed fade-up">{a}</p>}
            </div>
          ))}
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-20">
        <div className="relative panel-gold glow overflow-hidden p-10 sm:p-16 text-center">
          <div className="absolute inset-0 pattern opacity-30 pointer-events-none" aria-hidden />
          <div className="relative">
            <h2 className="font-display text-4xl sm:text-6xl font-bold leading-tight">Your Social Media.<br /><span className="gold-text italic">Your AI. Your Growth.</span></h2>
            <p className="muted max-w-xl mx-auto mt-5">Create your workspace, define your brand, and let PROMORA’s agent take the daily workload off your shoulders.</p>
            <div className="flex flex-wrap justify-center gap-3 mt-8">
              <GoldLink to="/signup">Start Free <ArrowRight size={16} /></GoldLink>
              <GhostLink to="/pricing">See Plans</GhostLink>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
