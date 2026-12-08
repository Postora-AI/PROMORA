import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Bot, PenSquare, Image as ImageIcon, Video, CalendarDays, Send, BarChart3, Hash, Building2, Bell, ShieldCheck, ChevronDown, Mail, MapPin, Clock3, UtensilsCrossed, ShoppingBag, HeartPulse, GraduationCap, Home as HomeIcon, Sparkles } from 'lucide-react';
import { GoldLink, GhostLink, PageHead, Modal } from '../components/ui';
import { PLANS, priceLabel } from '../lib/plans';
import { useStore } from '../lib/store';

export function Features() {
  const items = [
    { icon: <Bot size={22} />, t: 'Autonomous AI Agent', d: 'Describe a campaign in plain language. The agent analyses your brand, plans the calendar, creates content, schedules at the best times and publishes — then monitors results.', to: '/app/agent', tags: ['Task creation', 'Pause & resume', 'Activity logs'] },
    { icon: <PenSquare size={22} />, t: 'Content Studio', d: 'AI captions, marketing copy and post previews formatted per platform, in your brand voice, with drafts and approval.', to: '/app/content', tags: ['Caption generator', 'Brand voice', 'Drafts'] },
    { icon: <ImageIcon size={22} />, t: 'AI Image Studio', d: 'Text-to-image prompts with luxury advertising, food photography and seasonal campaign styles, aspect ratios and a media library.', to: '/app/image', tags: ['Style presets', 'Regenerate', 'Media library'] },
    { icon: <Video size={22} />, t: 'Video Studio', d: 'Short-form video ideas, scripts, scene plans, voiceover and subtitle planning for Reels and Facebook video.', to: '/app/video', tags: ['Script generator', 'Scene planner', 'Reels-ready'] },
    { icon: <CalendarDays size={22} />, t: 'Content Calendar & Auto-Scheduler', d: 'Monthly, weekly and daily views with drag-and-drop planning, platform filters and automation preferences.', to: '/app/calendar', tags: ['Drag & drop', 'Filters', 'Best-time hints'] },
    { icon: <Send size={22} />, t: 'Publishing & Approvals', d: 'Fully Automatic by default, or Approval Required per account or campaign — with a full publishing history.', to: '/app/scheduled', tags: ['Approval queue', 'Retry failures', 'History'] },
    { icon: <BarChart3 size={22} />, t: 'Analytics', d: 'Reach, engagement, follower growth and content performance with date filters and downloadable reports.', to: '/app/analytics', tags: ['Date filters', 'CSV export', 'Platform compare'] },
    { icon: <Hash size={22} />, t: 'SEO & Hashtags', d: 'Hashtag research, caption SEO scoring, trend signals and best posting-time recommendations.', to: '/app/seo', tags: ['Hashtags', 'Trend analysis', 'Best times'] },
    { icon: <Building2 size={22} />, t: 'Brand Profile', d: 'Your business, audience, tone, colours and objectives — the knowledge base behind every AI decision.', to: '/app/brand', tags: ['Multi-workspace ready', 'Brand voice', 'Assets'] },
  ];
  return (
    <div className="lp marketing-page max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
      <PageHead eyebrow="Features" title="Everything your social media needs. Nothing it doesn’t." sub="A complete autonomous marketing workspace for Facebook Pages and Instagram Professional Accounts — designed to grow into YouTube, TikTok, LinkedIn and Pinterest." />
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {items.map(f => (
          <Link key={f.t} to={f.to} className="panel p-7 block group transition-colors">
            <span className="w-12 h-12 rounded-xl border border-brand/30 bg-brand/10 text-brand flex items-center justify-center mb-5">{f.icon}</span>
            <h3 className="font-display text-2xl font-bold mb-2.5">{f.t}</h3>
            <p className="muted text-sm leading-relaxed">{f.d}</p>
            <div className="flex flex-wrap gap-1.5 mt-4">{f.tags.map(t => <span key={t} className="text-[.68rem] font-bold px-2 py-1 rounded-full border border-brand/30 text-brand bg-brand/5">{t}</span>)}</div>
            <span className="inline-flex items-center gap-1.5 text-brand text-sm font-semibold mt-5 group-hover:gap-2.5 transition-all">Open in workspace <ArrowRight size={14} /></span>
          </Link>
        ))}
      </div>
      <div className="panel-gold p-8 sm:p-10 mt-10 flex flex-col md:flex-row items-start md:items-center gap-6 justify-between">
        <div><h3 className="font-display text-3xl font-bold mb-2">Ready to put it on autopilot?</h3><p className="muted text-sm max-w-lg">Start with the free plan, connect your accounts when you’re ready, and brief your AI agent in one sentence.</p></div>
        <div className="flex gap-3 flex-wrap"><GoldLink to="/signup">Start Free</GoldLink><GhostLink to="/pricing">See Pricing</GhostLink></div>
      </div>
    </div>
  );
}

export function HowItWorks() {
  const steps = [
    ['Create your workspace', 'Sign up, create a workspace and complete your Brand Profile — business, audience, tone, location and goals. This becomes the agent’s knowledge base.'],
    ['Connect your accounts', 'Authorise your Facebook Pages and Instagram Professional Accounts through official Meta OAuth. PROMORA never sees your password.'],
    ['Brief the AI Agent', 'Describe your campaign in plain language: dates, daily posts and videos, topics and platforms. Example: “One image post and two short videos every day about my restaurant’s food and offers.”'],
    ['Review the plan', 'The agent generates a content strategy and calendar with captions, hashtags, media briefs and recommended publishing times.'],
    ['Approve or go automatic', 'Fully Automatic publishes on schedule. Approval Required pauses each item in your queue for one-tap approval, edits or rescheduling.'],
    ['Publish & learn', 'Content goes live via official APIs. Analytics track performance, failures are surfaced for retry, and the agent recommends improvements.'],
  ];
  return (
    <div className="lp marketing-page max-w-5xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
      <PageHead eyebrow="How it works" title="From one sentence to a month of content." sub="Six steps between you and a social presence that runs itself." />
      <div className="relative pl-2">
        <div className="absolute left-[27px] top-2 bottom-6 w-px" style={{ background: 'rgba(255,23,56,.3)' }} aria-hidden />
        <div className="space-y-5">
          {steps.map(([t, d], i) => (
            <div key={t} className="flex gap-5 fade-up" style={{ animationDelay: `${i * 70}ms` }}>
              <span className="w-[52px] h-[52px] rounded-xl border border-brand/30 bg-brand/10 text-brand font-display text-xl font-bold flex items-center justify-center shrink-0 relative z-10">{i + 1}</span>
              <div className="panel p-6 flex-1">
                <h3 className="font-display text-2xl font-bold mb-2">{t}</h3>
                <p className="muted text-sm leading-relaxed">{d}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-3 mt-10 justify-center">
        <GoldLink to="/app/agent">Open the Agent Workspace <ArrowRight size={16} /></GoldLink>
        <GhostLink to="/features">Explore Features</GhostLink>
      </div>
    </div>
  );
}

export function Solutions() {
  const items = [
    { icon: <UtensilsCrossed size={22} />, t: 'Restaurants & Cafés', d: 'Daily food photography posts, chef-story reels, seasonal menus and weekend offers — planned a month ahead.', ex: '“One post + two videos daily about our food and promotions.”' },
    { icon: <ShoppingBag size={22} />, t: 'Retail & E-commerce', d: 'Product showcases, launch announcements and seasonal campaigns that keep your catalogue moving.', ex: '“Launch our new collection with daily product stories.”' },
    { icon: <Sparkles size={22} />, t: 'Beauty & Wellness', d: 'Treatment showcases, before/after stories and appointment campaigns in a calm, premium tone.', ex: '“Weekly rituals and offers for our salon.”' },
    { icon: <HeartPulse size={22} />, t: 'Health & Clinics', d: 'Educational posts and service announcements with an approval-first workflow for sensitive content.', ex: '“Health tips every Monday, services every Friday.”' },
    { icon: <GraduationCap size={22} />, t: 'Education & Coaching', d: 'Course announcements, student wins and tip series that build authority consistently.', ex: '“Daily tips and weekly cohort announcements.”' },
    { icon: <HomeIcon size={22} />, t: 'Local Services', d: 'Home services, real estate and local businesses stay visible in their neighbourhood — without daily effort.', ex: '“Showcase recent projects and seasonal offers.”' },
  ];
  return (
    <div className="lp marketing-page max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
      <PageHead eyebrow="Solutions" title="Built for businesses that live on social." sub="Whatever you sell, PROMORA’s agent learns your brand and keeps your presence consistent, on-voice and on schedule." />
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {items.map(s => (
          <div key={s.t} className="panel p-7 transition-colors">
            <span className="w-12 h-12 rounded-xl border border-brand/30 bg-brand/10 text-brand flex items-center justify-center mb-5">{s.icon}</span>
            <h3 className="font-display text-2xl font-bold mb-2.5">{s.t}</h3>
            <p className="muted text-sm leading-relaxed">{s.d}</p>
            <p className="mt-4 text-sm text-brand border-l-2 border-brand/50 pl-3">{s.ex}</p>
          </div>
        ))}
      </div>
      <div className="text-center mt-12"><GoldLink to="/signup">Start Free <ArrowRight size={16} /></GoldLink></div>
    </div>
  );
}

export function Pricing() {
  const [yearly, setYearly] = useState(false);
  const [checkout, setCheckout] = useState<string | null>(null);
  const { toast } = useStore();
  return (
    <div className="lp marketing-page max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
      <PageHead eyebrow="Pricing" title="Premium automation, honest pricing." sub="Start free. Upgrade when your agent earns it. Paid prices below are launch placeholders set by PROMORA admins — no payment is taken until a gateway is connected." />
      <div className="flex items-center justify-center gap-4 mb-10">
        <span className={!yearly ? 'font-bold' : 'muted'}>Monthly</span>
        <button role="switch" aria-checked={yearly} aria-label="Toggle yearly billing" onClick={() => setYearly(!yearly)} className={`w-14 h-8 rounded-full p-1 transition ${yearly ? 'gold-grad' : 'bg-white/10 border border-white/15'}`}><span className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${yearly ? 'translate-x-6' : ''}`} /></button>
        <span className={yearly ? 'font-bold' : 'muted'}>Yearly <span className="text-[.65rem] font-bold px-2 py-1 rounded-full bg-brand/15 text-brand border border-brand/30 ml-1">2 months free*</span></span>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
        {PLANS.map(p => (
          <div key={p.id} className={`p-7 flex flex-col ${p.popular ? 'panel-gold' : 'panel'}`}>
            {p.popular && <span className="self-start text-[.65rem] font-bold tracking-widest uppercase px-2.5 py-1 rounded-full gold-grad text-white mb-3">Most popular</span>}
            <h3 className="font-display text-2xl font-bold">{p.name}</h3>
            <p className="muted text-sm mt-1">{p.tagline}</p>
            <p className="font-display text-3xl font-bold mt-5">{priceLabel(p, yearly)}<span className="text-base muted font-sans font-medium"> {p.id === 'free' ? '' : yearly ? '/yr' : '/mo'}</span></p>
            <p className="text-xs muted mt-1.5">{priceLabel(p, yearly) === 'TBD' ? 'Launch price to be announced' : yearly ? 'Billed yearly' : 'Billed monthly'}</p>
            <ul className="space-y-2.5 mt-6 text-sm flex-1">
              {p.features.map(f => <li key={f} className="flex gap-2.5"><Check size={16} className="text-brand shrink-0 mt-0.5" /><span>{f}</span></li>)}
              {p.limits.map(f => <li key={f} className="flex gap-2.5 muted"><Check size={16} className="shrink-0 mt-0.5 opacity-60" /><span>{f}</span></li>)}
            </ul>
            <button className={`${p.popular ? 'btn-gold' : 'btn-ghost'} py-3 text-sm mt-7`} onClick={() => p.id === 'free' ? setCheckout('free') : setCheckout(p.name)}>{p.id === 'free' ? 'Start Free' : `Choose ${p.name}`}</button>
          </div>
        ))}
      </div>
      <p className="text-center text-xs muted mt-8">*Yearly discount applies once launch pricing is published. All plans include Facebook &amp; Instagram publishing via official Meta APIs. Payments are not yet active.</p>
      <Modal open={!!checkout} onClose={() => setCheckout(null)} title={checkout === 'free' ? 'Create your free workspace' : `${checkout} — checkout coming soon`}>
        {checkout === 'free' ? (
          <div><p className="muted text-sm leading-relaxed mb-5">The Free plan includes a basic AI content workspace, content calendar and basic scheduling. Create your account to begin — no card required.</p>
            <div className="flex gap-2"><Link to="/signup" className="btn-gold flex-1 py-3 text-sm text-center">Create free account</Link><button className="btn-ghost px-5 text-sm" onClick={() => setCheckout(null)}>Later</button></div></div>
        ) : (
          <div><p className="muted text-sm leading-relaxed mb-5">Payments aren’t active yet — PROMORA has no connected payment gateway, and we won’t pretend otherwise. Join the free plan now and we’ll notify you when {checkout} opens with server-verified checkout.</p>
            <div className="flex gap-2"><button className="btn-gold flex-1 py-3 text-sm" onClick={() => { setCheckout(null); toast('You’re on the list — we’ll email you when paid plans launch.'); }}>Notify me at launch</button><button className="btn-ghost px-5 text-sm" onClick={() => setCheckout(null)}>Close</button></div></div>
        )}
      </Modal>
    </div>
  );
}

export function About() {
  const vals = [
    ['Intelligence first', 'Real AI systems — planning, creating, scheduling and learning — not gimmicks.'],
    ['Automation with control', 'Fully automatic when you want it, approval-first when you don’t. Your brand, your rules.'],
    ['Honest by design', 'No fabricated numbers, no fake “connected” states. If a service isn’t live, we say so.'],
    ['Security as a feature', 'Official platform APIs, protected tokens and tenant isolation are the foundation, not an afterthought.'],
  ];
  return (
    <div className="lp marketing-page max-w-5xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
      <PageHead eyebrow="About PROMORA" title="An AI marketing company, built on trust." sub="PROMORA is an AI agent and social media automation platform helping businesses plan, create, schedule, publish and analyse content — autonomously, and beautifully." />
      <div className="panel-gold p-8 sm:p-10 mb-6">
        <p className="font-display text-2xl sm:text-3xl leading-relaxed">“Intelligence. Automation. Growth.”</p>
        <p className="muted text-sm leading-relaxed mt-4">Our promise is simple: <b style={{ color: 'var(--text)' }}>Your Social Media. Your AI. Your Growth.</b> PROMORA exists so a restaurant owner, a retailer or a clinic can enjoy the output of a full marketing team — planned content, consistent presence, measured results — without hiring one or spending their evenings posting.</p>
      </div>
      <div className="grid sm:grid-cols-2 gap-5">
        {vals.map(([t, d]) => (
          <div key={t} className="panel p-7"><span className="w-10 h-10 rounded-lg border border-brand/30 bg-brand/10 text-brand flex items-center justify-center mb-4"><ShieldCheck size={18} /></span><h3 className="font-display text-2xl font-bold mb-2">{t}</h3><p className="muted text-sm leading-relaxed">{d}</p></div>
        ))}
      </div>
      <div className="text-center mt-12"><GoldLink to="/signup">Start Free <ArrowRight size={16} /></GoldLink></div>
    </div>
  );
}

export function Contact() {
  const { toast } = useStore();
  const [form, setForm] = useState({ name: '', email: '', subject: 'General enquiry', message: '' });
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !/^\S+@\S+\.\S+$/.test(form.email) || form.message.trim().length < 10) { setErr('Please add your name, a valid email, and a message of at least 10 characters.'); return; }
    setErr(''); setSent(true); toast('Message prepared. Connect a mail service to deliver enquiries in production.');
  };
  return (
    <div className="lp marketing-page max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
      <PageHead eyebrow="Contact" title="Talk to the PROMORA team." sub="Questions about the platform, integrations or partnerships — we reply on business days." />
      <div className="grid lg:grid-cols-[1fr_1.5fr] gap-6 items-start">
        <div className="space-y-4">
          {[
            { icon: <Mail size={19} />, t: 'Email us', d: 'hello@promora.example', s: 'Placeholder address — replace with your support inbox.' },
            { icon: <MapPin size={19} />, t: 'Where we are', d: 'Dhaka, Bangladesh', s: 'Serving businesses internationally.' },
            { icon: <Clock3 size={19} />, t: 'Response time', d: 'Within 1–2 business days', s: 'Priority support is included with the Business plan.' },
          ].map(c => (
            <div key={c.t} className="panel p-6 flex gap-4"><span className="w-11 h-11 rounded-xl bg-brand/12 border border-brand/25 text-brand flex items-center justify-center shrink-0">{c.icon}</span><div><h3 className="font-bold">{c.t}</h3><p className="text-sm mt-1">{c.d}</p><p className="text-xs muted mt-1">{c.s}</p></div></div>
          ))}
        </div>
        <form className="panel-gold p-7 sm:p-8" onSubmit={submit} noValidate>
          {sent ? (
            <div className="text-center py-8">
              <span className="mx-auto w-14 h-14 rounded-xl border border-brand/30 bg-brand/10 text-brand flex items-center justify-center mb-4"><Check size={26} /></span>
              <h3 className="font-display text-2xl font-bold mb-2">Thank you, {form.name.split(' ')[0]}.</h3>
              <p className="muted text-sm max-w-sm mx-auto">Your message is ready. In production this form delivers to our support inbox via the configured mail service.</p>
              <button type="button" className="btn-ghost px-5 py-2.5 text-sm mt-5" onClick={() => { setSent(false); setForm({ name: '', email: '', subject: 'General enquiry', message: '' }); }}>Send another</button>
            </div>
          ) : (
            <>
              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block"><span className="label">Your name</span><input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Jane Rahman" /></label>
                <label className="block"><span className="label">Email</span><input className="input" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="you@business.com" /></label>
              </div>
              <label className="block mt-4"><span className="label">Subject</span>
                <select className="input" value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })}>
                  {['General enquiry', 'Sales & plans', 'Technical support', 'Partnerships', 'Privacy'].map(s => <option key={s}>{s}</option>)}
                </select></label>
              <label className="block mt-4"><span className="label">Message</span><textarea className="input min-h-[140px]" value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} placeholder="How can we help?" /></label>
              {err && <p role="alert" className="text-sm text-red-200 bg-burgundy/50 border border-red-300/30 rounded-xl px-4 py-3 mt-4">{err}</p>}
              <button className="btn-gold w-full py-3.5 text-sm mt-6">Send Message</button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}

const FAQ_ITEMS: [string, string][] = [
  ['Which platforms does PROMORA support?', 'Facebook Pages and Instagram Professional Accounts today, via official Meta OAuth and Graph APIs. YouTube, TikTok, LinkedIn and Pinterest are on the roadmap.'],
  ['How autonomous is the AI Agent, really?', 'The agent plans, creates, schedules and publishes according to your chosen mode — Fully Automatic by default, or Approval Required. Live execution runs through PROMORA’s backend services; the workspace you see now is the full interface, running in labelled demo mode until backend AI and Meta credentials are configured.'],
  ['Do you ever ask for my Facebook password?', 'Never. Connections use Meta’s official OAuth flow with minimum necessary permissions. Tokens are stored securely server-side with refresh handling.'],
  ['Can I control publishing per account?', 'Yes. Automatic vs. Approval Required can be set independently per social account and per campaign.'],
  ['What are AI credits?', 'Credits power content generation, image creation and agent tasks. Each plan includes a monthly allowance; usage is tracked in your dashboard and by admins.'],
  ['Are paid plans available yet?', 'Pricing structure is live with configurable placeholder prices. Payments activate only with a connected gateway and server-side verification — we never simulate a successful payment.'],
  ['Is my business data isolated?', 'Yes — the architecture uses per-workspace tenant isolation with PostgreSQL Row Level Security and server-side authorisation. No cross-workspace access.'],
  ['Can my team collaborate?', 'The Business plan adds multiple workspaces, team members and role-based permissions (Workspace Owner / Member).'],
];

export function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <div className="lp marketing-page max-w-3xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
      <PageHead eyebrow="FAQ" title="Frequently asked questions." sub="Straight answers — including what’s live today and what needs integration." />
      <div className="space-y-3">
        {FAQ_ITEMS.map(([q, a], i) => (
          <div key={q} className="panel overflow-hidden">
            <button className="w-full flex items-center justify-between gap-4 px-6 py-5 text-left font-semibold" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>{q}<ChevronDown size={18} className={`text-brand shrink-0 transition-transform ${open === i ? 'rotate-180' : ''}`} /></button>
            {open === i && <p className="px-6 pb-6 muted text-sm leading-relaxed fade-up">{a}</p>}
          </div>
        ))}
      </div>
      <div className="panel-gold p-7 mt-8 text-center">
        <h3 className="font-display text-2xl font-bold mb-2">Still curious?</h3>
        <p className="muted text-sm mb-5">Our team replies within 1–2 business days.</p>
        <GhostLink to="/contact">Contact Us <ArrowRight size={15} /></GhostLink>
      </div>
    </div>
  );
}

const LEGAL: Record<string, { title: string; updated: string; intro: string; sections: [string, string][] }> = {
  privacy: {
    title: 'Privacy Policy', updated: 'December 6, 2026',
    intro: 'PROMORA (“we”, “our”) respects your privacy. This policy explains what we collect, why, and the controls you have. It is a foundation template — replace bracketed items with your final legal text before launch.',
    sections: [
      ['Information we collect', 'Account information (name, email), Brand Profile details you provide, social account identifiers you authorise via Meta OAuth, content and media you create or upload, usage and credit records, and technical logs needed for security and reliability.'],
      ['How we use information', 'To operate your workspace, generate and schedule content, publish through authorised platform APIs, enforce plan limits, provide support, and improve the service. We do not sell personal data.'],
      ['Social connections & tokens', 'Facebook/Instagram access happens only through Meta’s official OAuth flow with minimum necessary permissions. Access tokens are encrypted and stored server-side — never in browser code — with refresh and revocation handling. We never receive or store your social passwords.'],
      ['Data sharing', 'We share data only with processors required to run the service (for example hosting, database and AI providers you configure), with social platforms at your instruction (publishing), or where legally required.'],
      ['Your controls', 'You may disconnect social accounts at any time (which revokes tokens), export or delete workspace content, and request account deletion by contacting support. Disconnected tokens are deleted or revoked according to platform policy.'],
      ['Security', 'Tenant isolation, PostgreSQL Row Level Security, server-side authorisation, encrypted transport, and audit logging protect workspace data. No system is perfectly secure; we minimise stored data and monitor access.'],
      ['Cookies', 'See our Cookie Policy for the categories of cookies and local storage this site uses.'],
      ['Contact', 'Privacy questions: [privacy@your-domain]. Replace this placeholder before launch.'],
    ],
  },
  terms: {
    title: 'Terms of Service', updated: 'December 6, 2026',
    intro: 'By creating a PROMORA account or using the platform you agree to these terms. This is a foundation template — have qualified counsel review it for your jurisdiction before launch.',
    sections: [
      ['The service', 'PROMORA provides AI-assisted content creation, scheduling and publishing tools for connected social accounts. Features marked as requiring integration may be unavailable until backend services are configured for your workspace.'],
      ['Accounts & responsibilities', 'You are responsible for the accuracy of your Brand Profile, the content you publish or approve, and compliance with the terms of each social platform (including Meta’s policies). Keep credentials secure and notify us of unauthorised use.'],
      ['AI-generated content', 'AI outputs may contain errors. Review content — especially in Approval Required mode — before publication. You retain rights in content you create with PROMORA subject to your plan terms; platform rules still apply.'],
      ['Plans, credits & payments', 'Plan limits and AI credit allowances are described on the Pricing page. Paid plans activate only through our payment gateway with server-side verification. Unused credits do not roll over unless your plan states otherwise.'],
      ['Acceptable use', 'No unlawful, infringing, deceptive or harmful content; no attempts to access other workspaces, bypass limits, or misuse platform APIs. We may suspend accounts that violate these terms or platform policies.'],
      ['Availability', 'We aim for reliable operation but do not guarantee uninterrupted service. Social platform changes, API limits or outages may affect publishing; failures are surfaced in your dashboard for retry.'],
      ['Liability', 'To the maximum extent permitted by law, PROMORA is not liable for indirect or consequential losses arising from use of the service or third-party platforms.'],
      ['Changes', 'We may update these terms and will post the revised version with a new date. Continued use constitutes acceptance.'],
    ],
  },
  cookies: {
    title: 'Cookie Policy', updated: 'December 6, 2026',
    intro: 'This policy explains cookies and similar storage PROMORA uses. Foundation template — update it to match your production configuration before launch.',
    sections: [
      ['Strictly necessary', 'Session and security storage required to keep you signed in and protect the service. The site cannot function properly without these.'],
      ['Preferences', 'Remembered choices such as your theme (light/dark) and interface settings, stored locally in your browser.'],
      ['Demo-mode storage', 'When no backend is configured, this foundation build stores demo workspace data (posts, tasks, brand profile) only in your browser’s local storage. Clearing site data removes it.'],
      ['Analytics & marketing', 'None are enabled in this foundation build. If added later, they will be listed here and controlled by your consent choices.'],
      ['Managing cookies', 'You can clear or block cookies and local storage in your browser settings. Doing so may sign you out and remove locally stored demo data.'],
    ],
  },
};

export function Legal({ kind }: { kind: 'privacy' | 'terms' | 'cookies' }) {
  const doc = LEGAL[kind];
  return (
    <div className="lp marketing-page max-w-3xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
      <p className="eyebrow mb-3">Legal</p>
      <h1 className="font-display text-3xl font-bold mb-3">{doc.title}</h1>
      <p className="muted text-sm mb-8">Last updated: {doc.updated}</p>
      <p className="muted leading-relaxed mb-8">{doc.intro}</p>
      <div className="space-y-4">
        {doc.sections.map(([t, d], i) => (
          <section key={t} className="panel p-6 sm:p-7">
            <h2 className="font-display text-2xl font-bold mb-2.5">{i + 1}. {t}</h2>
            <p className="muted text-sm leading-relaxed">{d}</p>
          </section>
        ))}
      </div>
      <div className="flex gap-2 mt-8 flex-wrap">
        {(['privacy', 'terms', 'cookies'] as const).map(k => (
          <Link key={k} to={`/${k}`} className={`chip ${k === kind ? 'active' : ''}`}>{LEGAL[k].title}</Link>
        ))}
      </div>
    </div>
  );
}
