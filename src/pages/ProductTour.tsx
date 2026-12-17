import { Link } from 'react-router-dom';
import {
  ArrowRight, BarChart3, Bot, CalendarDays, CheckCircle2, CircleHelp,
  Image as ImageIcon, Music2, PenSquare, ShieldCheck, Share2, Video,
} from 'lucide-react';
import { PageHead } from '../components/ui';

const sections = [
  {
    id: 'overview', icon: <ShieldCheck size={20} />, title: 'PROMORA at a glance', link: '/signup', action: 'Create a workspace',
    status: 'Available now', tone: 'ready',
    summary: 'A workspace for preparing social content, organising campaigns and working with your media.',
    steps: ['Set up your workspace and Brand Profile.', 'Prepare captions and campaign plans.', 'Edit your own media and review everything before sharing.'],
    note: 'PROMORA clearly labels demo data, local tools and services that are not yet connected.',
  },
  {
    id: 'agent', icon: <Bot size={20} />, title: 'AI Agent & Campaign Planner', link: '/app/agent', action: 'Open AI Agent',
    status: 'Local brief preview only', tone: 'limited',
    summary: 'Prepare and refine campaign instructions in a local preview; AI-generated plans and tasks are not active yet.',
    steps: ['Enter your business, audience and campaign goal.', 'Adjust the proposed dates, daily volume and platforms in the form.', 'Copy your brief for later use; live task creation is currently disabled.'],
    note: 'The preview does not call an AI provider, create campaign tasks or spend credits. Live generation remains disabled until a genuinely quota-free provider is verified.',
  },
  {
    id: 'content', icon: <PenSquare size={20} />, title: 'Content Studio', link: '/app/content', action: 'Open Content Studio',
    status: 'Draft workflow available', tone: 'ready',
    summary: 'Write and refine captions, hashtags and post drafts for your social channels.',
    steps: ['Choose a topic and target platform.', 'Edit the caption and hashtags.', 'Save a draft and review it in your content workflow.'],
    note: 'A saved draft is not a published post. Publishing depends on a verified social account connection.',
  },
  {
    id: 'image', icon: <ImageIcon size={20} />, title: 'Image Studio', link: '/app/image', action: 'Open Image Studio',
    status: 'AI generation disabled', tone: 'limited',
    summary: 'Prepare image briefs and manage image work without pretending a disabled model has generated an image.',
    steps: ['Write a clear visual brief.', 'Choose the intended format and placement.', 'Use your own image assets where the current editor supports them.'],
    note: 'Text-to-image and AI editing remain disabled until a genuinely free, usable provider is verified.',
  },
  {
    id: 'video', icon: <Video size={20} />, title: 'Video Studio', link: '/app/video', action: 'Open Video Studio',
    status: 'Browser editing & export', tone: 'ready',
    summary: 'Use your own video footage, still-image clips and local background music in the browser-based editor.',
    steps: ['Upload video or still-image clips from your device.', 'Arrange clips, trim them and review the preview.', 'Add local background audio, adjust its volume and export in the browser.'],
    note: 'Keep the tab open until export finishes. Local files that are not backed up do not survive a browser reload.',
  },
  {
    id: 'music', icon: <Music2 size={20} />, title: 'Music & Audio', link: '/app/music', action: 'Open Music Studio',
    status: 'User-uploaded audio', tone: 'ready',
    summary: 'Use music you own or are licensed to use as background audio for your video.',
    steps: ['Choose an audio file from your device.', 'Preview it and adjust the music level in Video Studio.', 'Export the finished video from your browser.'],
    note: 'A prompt-based Music Generator is not active yet. PROMORA will not show fake generated audio or promise unlimited free generation.',
  },
  {
    id: 'publishing', icon: <Share2 size={20} />, title: 'Social Accounts & Publishing', link: '/app/accounts', action: 'Open Social Accounts',
    status: 'Connection required', tone: 'limited',
    summary: 'Connect supported social accounts before expecting posts to go live.',
    steps: ['Open Social Accounts.', 'Complete the official account authorisation flow.', 'Review permissions and connection status before scheduling.'],
    note: 'Do not assume a draft or scheduled item has been published. Only verified live integrations can publish.',
  },
  {
    id: 'analytics', icon: <BarChart3 size={20} />, title: 'Analytics & Reports', link: '/app/analytics', action: 'Open Analytics',
    status: 'Live data requires connection', tone: 'limited',
    summary: 'Review workspace activity and distinguish demo values from real platform insights.',
    steps: ['Connect an eligible social account.', 'Choose the reporting period.', 'Review only metrics returned by the connected platform.'],
    note: 'Demo metrics are examples, not actual audience performance.',
  },
  {
    id: 'calendar', icon: <CalendarDays size={20} />, title: 'Calendar & Getting Started', link: '/app/calendar', action: 'Open Calendar',
    status: 'Planning workflow available', tone: 'ready',
    summary: 'Organise drafts and planned posts in one place.',
    steps: ['Complete your Brand Profile.', 'Prepare a draft in Content Studio.', 'Review the date and approval state in Calendar.'],
    note: 'Start with one draft and one test export before connecting more services.',
  },
];

export default function ProductTour() {
  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)' }}>
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-14 sm:pt-20 pb-10">
        <PageHead
          eyebrow="ABOUT PROMORA · PRODUCT GUIDE"
          title="Your guide to everything PROMORA."
          sub="A practical walkthrough of what each workspace tool does, how to use it, and what is genuinely available today."
        >
          <Link to="/signup" className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2">Create a workspace <ArrowRight size={15} /></Link>
          <Link to="/faq" className="btn-ghost px-5 py-3 text-sm inline-flex items-center gap-2">Help & FAQ <CircleHelp size={15} /></Link>
        </PageHead>
        <div className="panel p-5 sm:p-7 mt-6">
          <div className="flex items-center gap-2 text-sm font-semibold mb-2"><ShieldCheck size={17} className="text-brand" /> Our promise: clear and honest product status</div>
          <p className="muted text-sm leading-relaxed">Available features, local-only workflows, connection-dependent services and disabled AI features are identified separately. No paid API, hidden token, or fake generation is required to follow this guide.</p>
          <div className="flex flex-wrap gap-2 mt-4 text-xs">
            <span className="rounded-full px-3 py-1.5 border border-emerald-500/30 text-emerald-400">Available workflow</span>
            <span className="rounded-full px-3 py-1.5 border border-amber-500/30 text-amber-400">Limited / connection required</span>
            <span className="rounded-full px-3 py-1.5 border border-white/15 muted">Not active yet</span>
          </div>
        </div>
      </section>

      <nav aria-label="Product guide sections" className="max-w-7xl mx-auto px-4 sm:px-6 pb-8">
        <div className="flex flex-wrap gap-2">
          {sections.map(s => <a key={s.id} href={`#${s.id}`} className="btn-ghost px-3 py-2 text-xs">{s.title}</a>)}
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pb-20 space-y-4">
        {sections.map((s, i) => (
          <section id={s.id} key={s.id} className="panel p-6 sm:p-8 scroll-mt-24">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl border border-brand/30 bg-brand/10 text-brand flex items-center justify-center">{s.icon}</span>
                <div><p className="eyebrow">GUIDE {String(i + 1).padStart(2, '0')}</p><h2 className="font-display text-2xl sm:text-3xl font-bold">{s.title}</h2></div>
              </div>
              <span className={`text-xs rounded-full px-3 py-1.5 border ${s.tone === 'ready' ? 'border-emerald-500/30 text-emerald-400' : 'border-amber-500/30 text-amber-400'}`}>{s.status}</span>
            </div>
            <p className="muted text-sm leading-relaxed mt-5 max-w-3xl">{s.summary}</p>
            <div className="grid md:grid-cols-[1fr_1fr] gap-6 mt-6">
              <div><h3 className="text-sm font-bold mb-3">How to use it</h3><ol className="space-y-2">{s.steps.map((step, n) => <li key={step} className="flex gap-3 text-sm"><span className="w-6 h-6 rounded-full bg-brand/10 text-brand flex items-center justify-center text-xs font-bold shrink-0">{n + 1}</span><span className="muted leading-relaxed">{step}</span></li>)}</ol></div>
              <div className="rounded-xl border p-4" style={{ borderColor: 'var(--line2)', background: 'var(--bg2)' }}><div className="flex items-center gap-2 text-sm font-semibold mb-2"><CheckCircle2 size={16} className="text-brand" /> Important to know</div><p className="muted text-sm leading-relaxed">{s.note}</p>{s.link && <Link to={s.link} className="inline-flex items-center gap-2 text-sm text-brand font-semibold mt-4">{s.action || 'Open in PROMORA'} <ArrowRight size={14}/></Link>}</div>
            </div>
          </section>
        ))}
        <section className="panel-gold p-7 sm:p-9 text-center">
          <h2 className="font-display text-3xl font-bold">Ready to try PROMORA?</h2>
          <p className="muted text-sm mt-2 mb-5">Start with your Brand Profile, prepare a draft and test a browser export.</p>
          <div className="flex flex-wrap justify-center gap-3"><Link to="/signup" className="btn-gold px-5 py-3 text-sm">Start free</Link><Link to="/features" className="btn-ghost px-5 py-3 text-sm">Explore features</Link></div>
        </section>
      </main>
    </div>
  );
}
