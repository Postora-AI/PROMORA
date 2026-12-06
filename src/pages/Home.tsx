import { Link } from 'react-router-dom';
import { useState } from 'react';
import {
  ArrowRight, Activity, ArrowUpRight, Bot, CalendarDays, Check, ChevronDown,
  CircleCheck, Clock3, Command, Facebook, Instagram, Layers3, LockKeyhole,
  MessageSquareText, Network, Play, Radio, Send, ShieldCheck, Sparkles,
  Workflow, Zap,
} from 'lucide-react';
import { GoldLink, GhostLink, DemoBadge } from '../components/ui';
import { PLANS } from '../lib/plans';

/**
 * PROMORA's visual idea: a calm command centre for social growth.
 * One connected workflow — Signal → Strategy → Studio → Distribution → Learning.
 * The hero diagram is a product explanation, not decorative AI imagery.
 */
function WorkflowVisual() {
  return (
    <div className="workflow-visual relative" aria-label="PROMORA workflow: brand signals flow into an AI plan, content studio, publishing queue and performance insights">
      <div className="workflow-topline">
        <span className="flex items-center gap-2"><span className="status-led" /> SYSTEM MAP <span className="muted">/ 01</span></span>
        <span className="hidden sm:inline">ONE WORKFLOW · FIVE CONNECTED STAGES</span>
        <span className="text-gold">PROMORA OS</span>
      </div>
      <div className="workflow-canvas">
        <div className="workflow-origin">
          <span className="workflow-icon"><Layers3 size={18}/></span>
          <span><b>Brand context</b><small>Goals · Voice · Audience</small></span>
        </div>
        <div className="workflow-rail" aria-hidden="true"><i/><i/><i/><i/></div>
        <div className="workflow-nodes">
          <div className="workflow-node node-agent">
            <span className="node-index">01 / THINK</span>
            <span className="node-icon"><Bot size={19}/></span>
            <b>Strategy engine</b>
            <small>Plan the next best action</small>
            <span className="node-state"><span className="status-led"/> ACTIVE</span>
          </div>
          <div className="workflow-node">
            <span className="node-index">02 / MAKE</span>
            <span className="node-icon"><MessageSquareText size={19}/></span>
            <b>Content studio</b>
            <small>On-brand copy & creative</small>
            <span className="node-state">READY</span>
          </div>
          <div className="workflow-node">
            <span className="node-index">03 / DEPLOY</span>
            <span className="node-icon"><CalendarDays size={19}/></span>
            <b>Publishing queue</b>
            <small>Timing & approval controls</small>
            <span className="node-state">CONTROLLED</span>
          </div>
          <div className="workflow-node">
            <span className="node-index">04 / LEARN</span>
            <span className="node-icon"><Activity size={19}/></span>
            <b>Growth signals</b>
            <small>Measure · Refine · Repeat</small>
            <span className="node-state">FEEDBACK LOOP</span>
          </div>
        </div>
        <div className="workflow-output">
          <span className="workflow-icon output-icon"><Radio size={18}/></span>
          <span><b>Connected channels</b><small>Facebook · Instagram</small></span>
          <span className="output-status">DELIVERY LAYER</span>
        </div>
      </div>
      <div className="workflow-foot">
        <span>01 — 04</span>
        <span className="workflow-progress"><i/></span>
        <span>FROM BRIEF TO BETTER DECISIONS</span>
      </div>
    </div>
  );
}

function ProductPreview() {
  const bars = [34,48,41,61,54,77,68,91,73,96,82,100];
  return (
    <div className="product-preview">
      <div className="preview-sidebar">
        <div className="preview-brand"><span className="preview-mark">P</span><b>PROMORA</b></div>
        <span className="preview-nav active"><Activity size={13}/> Overview</span>
        <span className="preview-nav"><Bot size={13}/> AI Agent</span>
        <span className="preview-nav"><CalendarDays size={13}/> Calendar</span>
        <span className="preview-nav"><Send size={13}/> Publishing</span>
        <span className="preview-nav"><Activity size={13}/> Insights</span>
        <div className="preview-sidebar-foot">WORKSPACE / DEMO</div>
      </div>
      <div className="preview-main">
        <div className="preview-header"><div><span className="preview-overline">MONDAY, 07 DECEMBER</span><h3>Good morning, Alex.</h3></div><span className="preview-avatar">A</span></div>
        <div className="preview-summary"><span><b>Workspace pulse</b><small>Your content operation at a glance</small></span><span className="preview-demo">SAMPLE DATA</span></div>
        <div className="preview-stats">
          <div><small>IN THE QUEUE</small><b>12</b><span>Across 2 channels</span></div>
          <div><small>NEEDS REVIEW</small><b>03</b><span>Awaiting approval</span></div>
          <div><small>THIS MONTH</small><b>28</b><span>Planned posts</span></div>
        </div>
        <div className="preview-lower">
          <div className="preview-chart">
            <div className="flex justify-between items-center"><b>Publishing rhythm</b><small>LAST 12 DAYS</small></div>
            <div className="preview-bars">{bars.map((height,i)=><i key={i} style={{height:`${height}%`}}/>)}</div>
            <div className="preview-chart-labels"><span>26 NOV</span><span>01 DEC</span><span>07 DEC</span></div>
          </div>
          <div className="preview-next">
            <b>Next in queue</b>
            <div className="preview-post"><span className="preview-post-icon"><Instagram size={14}/></span><span><b>Behind the scenes</b><small>Today · 18:30</small></span></div>
            <div className="preview-post"><span className="preview-post-icon"><Facebook size={14}/></span><span><b>Weekend offer</b><small>Tomorrow · 10:00</small></span></div>
          </div>
        </div>
        <div className="preview-note"><LockKeyhole size={12}/> Illustrative workspace · Not live account data</div>
      </div>
    </div>
  );
}

const steps = [
  { n:'01', title:'Give it context', desc:'Set your brand voice, audience, goals and connected social channels. PROMORA works from your strategy — not generic prompts.', icon:<Layers3 size={19}/> },
  { n:'02', title:'Build the plan', desc:'Turn a brief into a structured content calendar with channel-specific ideas, timing and review points.', icon:<Workflow size={19}/> },
  { n:'03', title:'Create & approve', desc:'Prepare captions and creative, then route each post through the approval rules your team chooses.', icon:<MessageSquareText size={19}/> },
  { n:'04', title:'Publish & improve', desc:'Distribute approved content and use performance signals to make the next cycle more informed.', icon:<Activity size={19}/> },
];

const capabilities = [
  { no:'01', title:'A strategy that remembers your brand', desc:'Keep tone, audience, offers and campaign goals in one reusable Brand Profile.', icon:<Layers3 size={20}/> },
  { no:'02', title:'An agent with a clear brief', desc:'Translate natural-language instructions into an organised, reviewable plan.', icon:<Bot size={20}/> },
  { no:'03', title:'Creative built for each channel', desc:'Create channel-aware captions, content concepts and creative assets from one studio.', icon:<Sparkles size={20}/> },
  { no:'04', title:'Publishing with human control', desc:'Schedule content with approval gates, role permissions and a clear publishing queue.', icon:<CalendarDays size={20}/> },
  { no:'05', title:'Signals that inform the next move', desc:'Bring content activity and performance into one view to guide what happens next.', icon:<Activity size={20}/> },
  { no:'06', title:'An operating system for teams', desc:'Keep people, roles, client reviews and brand work inside a shared workspace.', icon:<Network size={20}/> },
];

const faqs = [
  ['What is PROMORA?', 'PROMORA is a social media operations platform. It brings brand context, AI-assisted planning, content creation, approvals, scheduling and performance review into one connected workspace.'],
  ['Which channels are supported?', 'The platform is being built around Facebook Pages and Instagram Professional accounts using Meta’s official APIs. Other channels should only be presented as supported when their integrations are completed.'],
  ['Does PROMORA publish without review?', 'Publishing behaviour is designed to follow workspace settings. Teams can require approval before content is scheduled or sent. A live publishing connection must be configured before real posts can be published.'],
  ['Is the dashboard showing live results?', 'The public product preview uses clearly labelled illustrative data. Real account metrics and automation require a configured backend and authorised social accounts.'],
];

export default function Home() {
  const [openFaq, setOpenFaq] = useState(0);
  return (
    <div className="overflow-x-clip">
      <section className="home-hero">
        <div className="hero-grid-lines" aria-hidden="true"/>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-16 sm:pt-24 pb-16 sm:pb-20 relative">
          <div className="hero-copy">
            <p className="eyebrow hero-eyebrow"><span className="status-led"/> THE SOCIAL OPERATIONS PLATFORM</p>
            <h1 className="hero-title">Make every post<br/>part of a <span>larger plan.</span></h1>
            <p className="hero-description">PROMORA connects brand strategy, AI-assisted content, team approvals and social publishing — so your marketing works as one coordinated system.</p>
            <div className="flex flex-wrap gap-3 mt-8">
              <GoldLink to="/signup">Build your workspace <ArrowRight size={16}/></GoldLink>
              <GhostLink to="/how-it-works"><Play size={14}/> See how it works</GhostLink>
            </div>
            <div className="hero-proof"><span><ShieldCheck size={14}/> Permission-aware workflows</span><span><Workflow size={14}/> One connected process</span><span><LockKeyhole size={14}/> Built around control</span></div>
          </div>
          <div className="hero-system"><WorkflowVisual/></div>
        </div>
        <div className="hero-bottom-rule"><span>STRATEGY</span><i/><span>EXECUTION</span><i/><span>LEARNING</span></div>
      </section>

      <section className="section-wrap py-20 sm:py-28">
        <div className="section-intro">
          <p className="eyebrow">THE OPERATING MODEL</p>
          <h2 className="section-title">Not another content generator.<br/><span>A system that connects the work.</span></h2>
          <p className="section-lead">Most teams manage ideas, assets, calendars, approvals and results in separate places. PROMORA gives those steps a shared context and a single direction.</p>
        </div>
        <div className="product-showcase">
          <div className="showcase-copy">
            <span className="showcase-kicker">THE WORKSPACE / 01</span>
            <h3>One clear view of<br/>what moves next.</h3>
            <p>See what is planned, what needs a decision and what is ready to go. Keep the team focused on the next action — not another disconnected tool.</p>
            <Link to="/features" className="text-link">Explore the platform <ArrowUpRight size={15}/></Link>
            <div className="showcase-micro"><span><i/> PLAN</span><span><i/> REVIEW</span><span><i/> PUBLISH</span></div>
          </div>
          <ProductPreview/>
        </div>
      </section>

      <section className="process-section py-20 sm:py-28">
        <div className="section-wrap">
          <div className="section-intro">
            <p className="eyebrow">A CONTINUOUS WORKFLOW</p>
            <h2 className="section-title">From first brief<br/><span>to the next better decision.</span></h2>
            <p className="section-lead">Every stage has a purpose. Every hand-off is visible. Every result can inform the next cycle.</p>
          </div>
          <div className="process-grid">
            {steps.map((step,i)=><article className="process-card" key={step.n}>
              <div className="process-card-top"><span>{step.n} / 04</span><span className="process-icon">{step.icon}</span></div>
              <h3>{step.title}</h3><p>{step.desc}</p>
              {i<3&&<span className="process-connector" aria-hidden="true"><ArrowRight size={15}/></span>}
            </article>)}
          </div>
        </div>
      </section>

      <section className="section-wrap py-20 sm:py-28">
        <div className="section-intro">
          <p className="eyebrow">THE PLATFORM LAYERS</p>
          <h2 className="section-title">Everything has a role.<br/><span>Nothing is here just for show.</span></h2>
          <p className="section-lead">A focused set of capabilities designed around the actual lifecycle of social media work.</p>
        </div>
        <div className="capability-grid">
          {capabilities.map(item=><article key={item.no} className="capability-card">
            <div className="capability-head"><span>{item.no}</span><span className="capability-icon">{item.icon}</span></div>
            <h3>{item.title}</h3><p>{item.desc}</p>
          </article>)}
        </div>
      </section>

      <section className="trust-section py-20 sm:py-24">
        <div className="section-wrap trust-grid">
          <div><p className="eyebrow">CONTROL IS A FEATURE</p><h2 className="section-title">Automation should be<br/><span>accountable by design.</span></h2><p className="section-lead">Teams need more than speed. They need to know who can act, what is awaiting review and which workspace owns each piece of work.</p></div>
          <div className="trust-list">
            <div><ShieldCheck size={20}/><span><b>Role-aware access</b><small>Workspace permissions shape who can manage, review and approve.</small></span></div>
            <div><LockKeyhole size={20}/><span><b>Isolated workspaces</b><small>Tenant boundaries protect each organisation’s data.</small></span></div>
            <div><CircleCheck size={20}/><span><b>Human approval paths</b><small>Keep a review step between creation and publishing when needed.</small></span></div>
            <div><Activity size={20}/><span><b>Visible operating state</b><small>Know what is planned, queued, approved or awaiting attention.</small></span></div>
          </div>
        </div>
      </section>

      <section className="section-wrap py-20 sm:py-28">
        <div className="section-intro">
          <p className="eyebrow">PLANS THAT GROW WITH THE TEAM</p>
          <h2 className="section-title">Start with the essentials.<br/><span>Expand when the work does.</span></h2>
        </div>
        <div className="pricing-preview">
          {PLANS.map(plan=><article className={`pricing-card ${plan.popular?'pricing-card-featured':''}`} key={plan.id}>
            {plan.popular&&<span className="pricing-label">MOST POPULAR</span>}
            <h3>{plan.name}</h3><p className="pricing-price">{plan.price.monthly}<small> / month</small></p>
            <ul>{plan.features.slice(0,4).map(feature=><li key={feature}><Check size={14}/>{feature}</li>)}</ul>
            <Link to="/pricing" className="pricing-link">Explore {plan.name} <ArrowRight size={14}/></Link>
          </article>)}
        </div>
        <p className="pricing-note">Plan details and prices are configurable and will be confirmed before commercial launch.</p>
      </section>

      <section className="faq-section py-20 sm:py-24">
        <div className="section-wrap faq-layout">
          <div><p className="eyebrow">GOOD QUESTIONS</p><h2 className="section-title">Clarity before<br/><span>you get started.</span></h2><p className="section-lead">A platform should be clear about what it does — and what still needs to be connected.</p><Link to="/faq" className="text-link mt-5">Visit help centre <ArrowUpRight size={15}/></Link></div>
          <div className="faq-list">{faqs.map(([question,answer],i)=><article className="faq-item" key={question}>
            <button aria-expanded={openFaq===i} onClick={()=>setOpenFaq(openFaq===i?-1:i)}>{question}<ChevronDown size={17} className={openFaq===i?'rotate-180':''}/></button>
            {openFaq===i&&<p>{answer}</p>}
          </article>)}</div>
        </div>
      </section>

      <section className="section-wrap py-16 sm:py-24">
        <div className="final-cta">
          <div className="final-cta-mark"><Command size={22}/></div>
          <p className="eyebrow">A BETTER WAY TO RUN SOCIAL</p>
          <h2>Bring the whole workflow<br/><span>into focus.</span></h2>
          <p>Give your team one place to plan, create, review and learn — with PROMORA.</p>
          <div className="flex justify-center flex-wrap gap-3 mt-8"><GoldLink to="/signup">Create your workspace <ArrowRight size={16}/></GoldLink><GhostLink to="/contact">Talk to our team</GhostLink></div>
        </div>
      </section>
    </div>
  );
}
