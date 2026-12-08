import { useState } from 'react';
import '../promora-landing.css';
import { Link } from 'react-router-dom';
import {
  ArrowRight, ArrowUpRight, Activity, Bot, CalendarDays, Check, ChevronDown,
  Facebook, Instagram, Image as ImageIcon, Layers3, MessageSquareText, Play,
  ShieldCheck, Sparkles, Video, WandSparkles, Workflow, Users, Gauge,
  Settings2, CircleCheck, PenLine, BarChart3, Youtube, Plus,
} from 'lucide-react';
import { GoldLink, GhostLink } from '../components/ui';

const features = [
  { icon: <Bot />, title: 'AI Agent', text: 'Turn a brief into a practical content plan, ideas and next actions.', to: '/app/agent', tag: 'INTELLIGENCE' },
  { icon: <PenLine />, title: 'Content Studio', text: 'Create on-brand captions, scripts and campaign copy in one place.', to: '/app/content', tag: 'CREATE' },
  { icon: <ImageIcon />, title: 'AI Image Studio', text: 'Develop visual concepts and image assets for your brand.', to: '/app/image', tag: 'VISUALS' },
  { icon: <Video />, title: 'Video Studio', text: 'Shape video ideas, scripts and creative workflows for social.', to: '/app/video', tag: 'VIDEO' },
  { icon: <CalendarDays />, title: 'Social Planner', text: 'Organise drafts, scheduled posts and approvals on one calendar.', to: '/app/calendar', tag: 'PUBLISH' },
  { icon: <BarChart3 />, title: 'Analytics', text: 'Review channel activity and understand what is working.', to: '/app/analytics', tag: 'INSIGHTS' },
];

const faqs = [
  ['What is PROMORA?', 'PROMORA is an AI-powered social media workspace that brings planning, content creation, media studios, scheduling, analytics and team operations together.'],
  ['Which social channels can I connect?', 'PROMORA is being built around Facebook Pages and Instagram Professional accounts through Meta’s official authorisation flow. Other channels should only be treated as available when their integrations are completed.'],
  ['Can I review posts before publishing?', 'Yes. The platform includes draft, review and approval workflows. Publishing still depends on the required Meta permissions, connected accounts and configured backend services.'],
  ['Are the dashboard figures real?', 'The public dashboard preview is illustrative sample data, not a live customer account or a claim about platform-wide results.'],
  ['Can administrators control credits and features?', 'The admin workspace includes per-user and per-workspace credit and feature entitlement controls. Availability is governed by the configured backend permissions.'],
];

function RobotMascot() {
  return (
    <div className="pm-robot-scene" aria-hidden="true">
      <div className="pm-orbit pm-orbit-one"/><div className="pm-orbit pm-orbit-two"/>
      <div className="pm-platform"><i/><i/><i/><b/></div>
      <div className="pm-robot">
        <span className="pm-antenna left"/><span className="pm-antenna right"/>
        <span className="pm-ear left"/><span className="pm-ear right"/>
        <div className="pm-head"><span className="pm-eye left"/><span className="pm-eye right"/></div>
        <div className="pm-body"><span className="pm-chest-mark">P</span></div>
        <span className="pm-arm left"/><span className="pm-arm right"/>
      </div>
      <div className="pm-float-card pm-float-content"><span><PenLine size={14}/> AI CONTENT</span><b>Ideas → captions</b><small>Brand-aware creation</small><i/></div>
      <div className="pm-float-card pm-float-social"><span><CalendarDays size={14}/> SOCIAL PLANNER</span><div><Facebook/><Instagram/></div><small>Plan · Review · Schedule</small></div>
      <div className="pm-float-card pm-float-analytics"><span><Activity size={14}/> ANALYTICS</span><b>Performance overview</b><div className="pm-mini-bars">{[28,46,37,68,54,82,65,96].map((n,i)=><i key={i} style={{height:n+'%'}}/>)}</div></div>
      <div className="pm-float-card pm-float-video"><span><Video size={14}/> VIDEO STUDIO</span><b>Turn ideas into stories</b><small>Scripts · Scenes · Concepts</small></div>
    </div>
  );
}

function DashboardPreview() {
  return (
    <div className="pm-dashboard">
      <aside className="pm-dash-sidebar">
        <div className="pm-dash-brand"><span>P</span> PROMORA</div>
        {[{icon:<Activity size={13}/>,label:'Overview'},{icon:<Bot size={13}/>,label:'AI Agent'},{icon:<PenLine size={13}/>,label:'Content Studio'},{icon:<CalendarDays size={13}/>,label:'Calendar'},{icon:<BarChart3 size={13}/>,label:'Analytics'},{icon:<Users size={13}/>,label:'Workspace'},{icon:<Settings2 size={13}/>,label:'Settings'}].map((item,i)=><div className={i===0?'active':''} key={item.label}>{item.icon}{item.label}</div>)}
        <small>YOUR WORKSPACE</small>
      </aside>
      <div className="pm-dash-main">
        <div className="pm-dash-top"><div><small>WORKSPACE OVERVIEW / SAMPLE</small><h3>Good morning, Creator.</h3><p>Your content operation at a glance.</p></div><span className="pm-avatar">P</span></div>
        <div className="pm-dash-stats">
          <div><small>CONTENT IN QUEUE</small><b>12</b><span>Across connected channels</span></div>
          <div><small>NEEDS YOUR REVIEW</small><b>03</b><span>Awaiting approval</span></div>
          <div><small>THIS MONTH</small><b>28</b><span>Planned content items</span></div>
        </div>
        <div className="pm-dash-lower">
          <div className="pm-dash-chart"><div><b>Content activity</b><small>ILLUSTRATIVE</small></div><div className="pm-chart-bars">{[30,44,37,62,49,74,57,86,67,94,72,100].map((v,i)=><i key={i} style={{height:v+'%'}}/>)}</div><div className="pm-chart-labels"><span>WEEK 01</span><span>WEEK 02</span><span>WEEK 03</span><span>WEEK 04</span></div></div>
          <div className="pm-dash-next"><b>Next in your calendar</b><div><Instagram size={15}/><span><b>Behind the scenes</b><small>Draft · Needs review</small></span></div><div><Facebook size={15}/><span><b>Product spotlight</b><small>Scheduled · Sample</small></span></div></div>
        </div>
        <p className="pm-dash-disclaimer"><ShieldCheck size={11}/> Illustrative interface · Not live account data</p>
      </div>
    </div>
  );
}

export default function Home() {
  const [openFaq, setOpenFaq] = useState(0);
  return (
    <div className="promora-landing">
      <section className="pm-hero">
        <div className="pm-hero-glow"/><div className="pm-hero-grid"/>
        <div className="pm-container pm-hero-layout">
          <div className="pm-hero-copy">
            <span className="pm-eyebrow"><i/> AI-POWERED SOCIAL MEDIA WORKSPACE</span>
            <h1>Create. Automate.<br/>Grow with <em>PROMORA.</em></h1>
            <p>From the first idea to the final insight — create content with AI, organise your social workflow and grow your brand from one intelligent workspace.</p>
            <div className="pm-actions"><GoldLink to="/signup">Start creating <ArrowRight size={16}/></GoldLink><GhostLink to="/features"><Play size={14}/> Explore features</GhostLink></div>
            <div className="pm-proof"><span><ShieldCheck/> Built around workspace control</span><span><Workflow/> One connected workflow</span></div>
          </div>
          <RobotMascot/>
        </div>
        <div className="pm-hero-bottom"><span>IDEA</span><i/><span>CREATE</span><i/><span>PLAN</span><i/><span>GROW</span></div>
      </section>

      <section className="pm-trust">
        <div className="pm-container"><p>BUILT AROUND THE SOCIAL PLATFORMS YOU USE</p><div className="pm-trust-logos"><span><Facebook/> Facebook</span><span><Instagram/> Instagram</span><span><Layers3/> Meta ecosystem</span><b>PROMORA <i>WORKSPACE</i></b></div></div>
      </section>

      <section className="pm-section pm-feature-section" id="features">
        <div className="pm-container pm-feature-layout">
          <div className="pm-section-heading"><span className="pm-eyebrow"><i/> POWERFUL FEATURES</span><h2>Everything you need to<br/><em>supercharge your content.</em></h2><p>From AI content creation to social planning, media generation and analytics — bring your complete marketing workflow into one intelligent workspace.</p><Link to="/features" className="pm-text-link">View all features <ArrowRight size={15}/></Link></div>
          <div className="pm-feature-grid">{features.map((f,i)=><Link to={f.to} className="pm-feature-card" key={f.title}><div className="pm-feature-top"><span>{f.tag}</span><b>0{i+1}</b></div><div className="pm-feature-icon">{f.icon}</div><h3>{f.title}</h3><p>{f.text}</p><span className="pm-feature-arrow"><ArrowUpRight size={17}/></span></Link>)}</div>
        </div>
      </section>

      <section className="pm-product-section">
        <div className="pm-container pm-product-grid">
          <div className="pm-product-art-stack"><div className="pm-product-art"><DashboardPreview/></div><div className="pm-product-art pm-product-art-secondary"><DashboardPreview/></div><div className="pm-product-orbit-mark">P</div></div>
          <div className="pm-product-copy"><span className="pm-eyebrow"><i/> YOUR COMMAND CENTRE</span><h2>Create. Organise.<br/><em>Grow your brand.</em></h2><p>See your drafts, scheduled content, approvals and performance signals in one clear workspace. Keep every next step visible and every team action accountable.</p><ul><li><Check/> AI Agent and content creation tools</li><li><Check/> Calendar, review and scheduling workflow</li><li><Check/> Facebook and Instagram account management</li><li><Check/> Workspace roles, credits and feature controls</li></ul><Link to="/app" className="pm-text-link">Explore your workspace <ArrowRight size={15}/></Link></div>
        </div>
      </section>

      <section className="pm-section pm-integrations-section"><div className="pm-container pm-integrations-row">
        <div><span className="pm-eyebrow"><i/> SEAMLESS INTEGRATIONS</span><h2>Connect your favorite tools.</h2><p>Bring your social channels and creative workflow together in one place.</p></div>
        <div className="pm-integration-strip" aria-label="Supported workflow platforms"><div><Facebook/><span>Facebook</span></div><div><Instagram/><span>Instagram</span></div><div><Youtube/><span>YouTube</span></div><div><b>W</b><span>WordPress</span></div><div><b>N</b><span>Notion</span></div><div><b>✣</b><span>Slack</span></div><div><b>▲</b><span>Drive</span></div><Link to="/app/accounts" aria-label="Manage integrations"><Plus/></Link></div>
      </div></section>

      <section className="pm-section pm-testimonials-section"><div className="pm-container">
        <div className="pm-testimonial-heading"><span className="pm-eyebrow"><i/> WHY PROMORA</span><h2>One workspace. <em>More room to grow.</em></h2><p>Designed to make everyday social media work feel more connected, clear and manageable.</p></div>
        <div className="pm-testimonial-grid">
          <article><span className="pm-quote-mark">“</span><p>Bring ideas, captions, scripts and creative planning together without jumping between disconnected tools.</p><b>AI-powered creation</b><small>From first idea to ready-to-review content</small></article>
          <article><span className="pm-quote-mark">“</span><p>Keep drafts, calendars, approvals and connected social accounts organised around one shared workflow.</p><b>Connected social planning</b><small>Plan clearly across your workspace</small></article>
          <article><span className="pm-quote-mark">“</span><p>Give teams and agencies clear roles, workspace boundaries and flexible credit and feature controls.</p><b>Control for every team</b><small>Collaboration with admin oversight</small></article>
        </div>
      </div></section>
      <section className="pm-cta-wrap"><div className="pm-container"><div className="pm-final-cta"><div className="pm-cta-orbit"/><div className="pm-cta-copy"><span className="pm-eyebrow"><i/> READY TO GET STARTED?</span><h2>Start your <em>PROMORA</em><br/>workspace today.</h2><p>Bring your ideas, content and social workflow together. Start creating with one connected workspace.</p><div className="pm-actions"><GoldLink to="/signup">Start free trial <ArrowRight size={16}/></GoldLink><GhostLink to="/pricing">Learn more</GhostLink></div></div><div className="pm-cta-mark">P</div></div></div></section>
    </div>
  );
}
