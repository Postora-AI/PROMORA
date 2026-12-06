import { useMemo, useState } from "react";
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Bell, Bot, CalendarDays,
  Check, ChevronDown, CircleHelp, Command, Compass, CreditCard, FileImage,
  FileText, Filter, Globe2, Grid2X2, Instagram, LayoutDashboard, Linkedin,
  Menu, MessageSquare, MoreHorizontal, Plus, Search, Send, Settings, ShieldCheck,
  Sparkles, WandSparkles, X, Youtube, Zap
} from "lucide-react";

const initialPosts = [
  { id: 1, title: "The art of showing up consistently", channel: "Instagram", date: "Today · 10:30 AM", status: "Scheduled", color: "rose" },
  { id: 2, title: "A better way to build your brand", channel: "LinkedIn", date: "Today · 2:00 PM", status: "In review", color: "blue" },
  { id: 3, title: "Behind the scenes: our process", channel: "Instagram", date: "Tomorrow · 9:00 AM", status: "Draft", color: "gold" }
];

const nav = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "AI Agent", icon: Bot },
  { label: "Content Studio", icon: WandSparkles },
  { label: "Calendar", icon: CalendarDays },
  { label: "Analytics", icon: Activity }
];

function App() {
  const [active, setActive] = useState("Overview");
  const [posts, setPosts] = useState(initialPosts);
  const [prompt, setPrompt] = useState("");
  const [draft, setDraft] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [period, setPeriod] = useState("Last 7 days");

  const stats = useMemo(() => [
    { label: "Total reach", value: "128.4K", delta: "+18.6%", icon: Globe2, tone: "gold" },
    { label: "Engagement", value: "8.42%", delta: "+2.4%", icon: Activity, tone: "green" },
    { label: "Published posts", value: "34", delta: "+12.0%", icon: FileText, tone: "blue" },
    { label: "Audience growth", value: "2,841", delta: "+9.8%", icon: ArrowUpRight, tone: "rose" }
  ], []);

  function createDraft() {
    if (!prompt.trim()) return;
    setDraft("A strong brand is built one thoughtful moment at a time. Start with what your audience cares about, show up with a clear point of view, and make every interaction count.\n\nWhat is one small change you can make today?");
    setNotice("A sample draft was created. Connect an AI provider to enable live generation.");
  }

  function savePost() {
    if (!draft.trim()) return;
    setPosts(p => [{ id: Date.now(), title: draft.split("\n")[0].slice(0, 54), channel: "Instagram", date: "Just now", status: "Draft", color: "gold" }, ...p]);
    setComposerOpen(false);
    setDraft("");
    setPrompt("");
    setActive("Content Studio");
    setNotice("Draft saved in this preview session.");
  }

  const pageTitle = active === "Overview" ? "Good morning, Alex" : active;
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? "open" : ""}`}>
        <div className="brand"><div className="brand-mark">P</div><div><strong>PROMORA</strong><span>INTELLIGENCE, IN MOTION</span></div><button className="icon-btn mobile-close" onClick={() => setMobileOpen(false)}><X size={18}/></button></div>
        <div className="workspace-switch"><div className="workspace-avatar">N</div><div className="workspace-copy"><b>Northstar Studio</b><span>Free preview workspace</span></div><ChevronDown size={15}/></div>
        <div className="nav-caption">WORKSPACE</div>
        <nav>{nav.map(item => <button key={item.label} className={`nav-item ${active === item.label ? "selected" : ""}`} onClick={() => {setActive(item.label);setMobileOpen(false);}}><item.icon size={18}/><span>{item.label}</span>{item.label === "AI Agent" && <i className="nav-dot"/>}</button>)}</nav>
        <div className="nav-caption second">MANAGE</div>
        <nav>
          <button className={`nav-item ${active === "Social accounts" ? "selected" : ""}`} onClick={() => setActive("Social accounts")}><Globe2 size={18}/><span>Social accounts</span></button>
          <button className={`nav-item ${active === "Team & access" ? "selected" : ""}`} onClick={() => setActive("Team & access")}><ShieldCheck size={18}/><span>Team & access</span></button>
          <button className={`nav-item ${active === "Settings" ? "selected" : ""}`} onClick={() => setActive("Settings")}><Settings size={18}/><span>Settings</span></button>
        </nav>
        <div className="sidebar-bottom"><div className="upgrade-card"><div className="upgrade-icon"><Sparkles size={17}/></div><b>Make room for more</b><p>Unlock advanced workflows and deeper insights.</p><button onClick={() => setNotice("Plans and billing will be enabled after secure billing setup.")}>Explore plans <ArrowRight size={14}/></button></div><div className="profile"><div className="profile-avatar">JD</div><div><b>Jordan Davis</b><span>Workspace owner</span></div><MoreHorizontal size={18}/></div></div>
      </aside>

      <main className="main-area">
        <header className="topbar"><div className="top-left"><button className="icon-btn menu-btn" onClick={() => setMobileOpen(true)}><Menu size={20}/></button><div className="breadcrumb">Workspace <span>/</span> <b>{active}</b></div></div><div className="top-actions"><div className="search-box"><Search size={16}/><span>Search anything</span><kbd>⌘ K</kbd></div><button className="icon-btn" onClick={() => setNotice("You're all caught up in this preview.")}><Bell size={18}/><i/></button><div className="top-avatar">JD</div></div></header>
        <div className="content-wrap">
          <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/>{active === "Overview" ? "MONDAY, DECEMBER 7" : "YOUR COMMAND CENTER"}</div><h1>{pageTitle}{active === "Overview" && <span className="wave">✦</span>}</h1><p>{active === "Overview" ? "Here's what's happening across your social presence." : pageDescription(active)}</p></div><div className="heading-actions"><button className="btn-secondary" onClick={() => setNotice("Your report is being prepared in the full analytics release.")}><FileText size={16}/> Export report</button><button className="btn-primary" onClick={() => {setComposerOpen(true);setActive("Content Studio");}}><Plus size={17}/> Create content</button></div></div>
          {notice && <div className="notice"><Check size={16}/>{notice}<button onClick={() => setNotice("")}><X size={15}/></button></div>}
          {active === "Overview" && <Overview stats={stats} posts={posts} period={period} setPeriod={setPeriod} setActive={setActive} setComposerOpen={setComposerOpen}/>}
          {active === "AI Agent" && <Agent prompt={prompt} setPrompt={setPrompt} createDraft={createDraft} draft={draft} setDraft={setDraft} setNotice={setNotice}/>}
          {active === "Content Studio" && <Studio posts={posts} setComposerOpen={setComposerOpen} setActive={setActive}/>}
          {active === "Calendar" && <Calendar posts={posts} setComposerOpen={setComposerOpen}/>}
          {active === "Analytics" && <Analytics period={period} setPeriod={setPeriod}/>}
          {!["Overview","AI Agent","Content Studio","Calendar","Analytics"].includes(active) && <ComingSoon active={active} setNotice={setNotice}/>}
        </div>
      </main>

      {composerOpen && <div className="modal-backdrop" onClick={() => setComposerOpen(false)}><section className="composer modal" onClick={e => e.stopPropagation()}><div className="modal-head"><div><div className="eyebrow">CONTENT WORKSHOP</div><h2>Create something meaningful</h2></div><button className="icon-btn" onClick={() => setComposerOpen(false)}><X size={19}/></button></div><label>What would you like to create?</label><textarea value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="e.g. An Instagram post introducing our new collection..." rows={3}/><div className="modal-tools"><span><Instagram size={15}/> Instagram</span><span><Sparkles size={15}/> Brand voice: Refined</span></div><label>Draft content</label><textarea value={draft} onChange={e => setDraft(e.target.value)} placeholder="Your content will appear here..." rows={6}/><div className="modal-footer"><span className="muted-small">Preview mode · Nothing will be published</span><div><button className="btn-secondary" onClick={createDraft}><Sparkles size={15}/> Generate sample</button><button className="btn-primary" onClick={savePost} disabled={!draft.trim()}>Save draft <ArrowRight size={15}/></button></div></div></section></div>}
    </div>
  );
}

function pageDescription(active) {
  return ({ "AI Agent":"Your strategic partner for ideas, direction and execution.", "Content Studio":"Create, refine and organize content that moves your brand forward.", "Calendar":"A clear view of what's planned, in progress and ready to publish.", "Analytics":"Understand the signals behind your social performance.", "Social accounts":"Manage the channels connected to your workspace.", "Team & access":"Bring your people together with thoughtful permissions.", "Settings":"Shape your workspace around the way you work." })[active] || "Your workspace, thoughtfully organized.";
}

function SectionTitle({title, sub, action}) { return <div className="section-title"><div><h3>{title}</h3>{sub && <p>{sub}</p>}</div>{action}</div>; }

function Overview({stats,posts,period,setPeriod,setActive,setComposerOpen}) {
  return <>
    <div className="stat-grid">{stats.map(s => <div className="stat-card" key={s.label}><div className="stat-top"><span>{s.label}</span><div className={`stat-icon ${s.tone}`}><s.icon size={17}/></div></div><div className="stat-value">{s.value}</div><div className="stat-foot"><span className="positive"><ArrowUpRight size={14}/>{s.delta}</span><span>vs. previous period</span></div></div>)}</div>
    <div className="overview-grid"><section className="panel performance-panel"><div className="panel-heading"><div><h3>Performance overview</h3><p>Your audience is moving with you.</p></div><select value={period} onChange={e=>setPeriod(e.target.value)}><option>Last 7 days</option><option>Last 30 days</option><option>Last 90 days</option></select></div><div className="chart-legend"><span><i className="legend-gold"/> Reach</span><span><i className="legend-blue"/> Engagement</span><b>128.4K <small>total reach</small></b></div><div className="chart"><div className="chart-y"><span>40k</span><span>30k</span><span>20k</span><span>10k</span><span>0</span></div><svg viewBox="0 0 680 205" preserveAspectRatio="none" role="img" aria-label="Illustrative reach and engagement trend"><defs><linearGradient id="areaGold" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#d6b56d" stopOpacity=".24"/><stop offset="100%" stopColor="#d6b56d" stopOpacity="0"/></linearGradient></defs><path d="M0 156 C45 145 58 116 100 128 S158 150 198 105 S260 115 300 91 S365 111 400 70 S462 85 500 58 S570 74 610 30 S655 46 680 16 L680 205 L0 205Z" fill="url(#areaGold)"/><path d="M0 156 C45 145 58 116 100 128 S158 150 198 105 S260 115 300 91 S365 111 400 70 S462 85 500 58 S570 74 610 30 S655 46 680 16" fill="none" stroke="#d6b56d" strokeWidth="3" strokeLinecap="round"/><path d="M0 176 C50 168 70 154 110 164 S170 170 210 144 S270 158 310 132 S370 145 410 116 S470 132 510 108 S570 121 610 88 S650 97 680 76" fill="none" stroke="#7b9acb" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="5 5"/></svg><div className="chart-x"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div></div></section>
      <section className="panel channels-panel"><SectionTitle title="Channel mix" sub="Where your audience finds you."/><div className="channel-row"><div className="channel-icon instagram"><Instagram size={18}/></div><div className="channel-info"><b>Instagram</b><span>12.8K followers</span></div><div className="channel-share"><b>54%</b><div><i style={{width:"54%"}}/></div></div></div><div className="channel-row"><div className="channel-icon linkedin"><Linkedin size={18}/></div><div className="channel-info"><b>LinkedIn</b><span>8.2K followers</span></div><div className="channel-share"><b>31%</b><div><i style={{width:"31%"}}/></div></div></div><div className="channel-row"><div className="channel-icon youtube"><Youtube size={18}/></div><div className="channel-info"><b>YouTube</b><span>3.1K subscribers</span></div><div className="channel-share"><b>15%</b><div><i style={{width:"15%"}}/></div></div></div><button className="text-link" onClick={()=>setActive("Social accounts")}>Manage channels <ArrowRight size={14}/></button></section></div>
    <section className="panel posts-panel"><SectionTitle title="Your content" sub="The latest from your publishing pipeline." action={<button className="text-link" onClick={()=>setActive("Content Studio")}>View all content <ArrowRight size={14}/></button>}/><div className="post-table"><div className="post-table-head"><span>CONTENT</span><span>CHANNEL</span><span>DATE</span><span>STATUS</span><span/></div>{posts.slice(0,3).map(p=><div className="post-row" key={p.id}><div className="post-title"><div className={`post-thumb ${p.color}`}><FileImage size={17}/></div><b>{p.title}</b></div><span className="channel-name">{p.channel === "Instagram" ? <Instagram size={15}/> : <Linkedin size={15}/>} {p.channel}</span><span className="post-date">{p.date}</span><span><i className={`status-pill ${p.status.toLowerCase().replace(" ","-")}`}>{p.status}</i></span><button className="icon-btn tiny" onClick={()=>setActive("Content Studio")}><MoreHorizontal size={17}/></button></div>)}</div><button className="mobile-view-all" onClick={()=>setActive("Content Studio")}>View all content <ArrowRight size={14}/></button></section>
    <div className="bottom-cta"><div className="cta-orb"><Sparkles size={23}/></div><div><b>A little inspiration goes a long way.</b><p>Let your AI Agent turn a blank page into your next big idea.</p></div><button className="btn-dark" onClick={()=>setActive("AI Agent")}>Meet your AI Agent <ArrowRight size={15}/></button></div>
  </>;
}

function Agent({prompt,setPrompt,createDraft,draft,setDraft,setNotice}) {
  return <div className="agent-layout"><section className="panel agent-main"><div className="agent-welcome"><div className="agent-symbol"><Bot size={27}/><span/></div><div className="eyebrow">PROMORA INTELLIGENCE</div><h2>Good ideas start<br/>with a <em>conversation.</em></h2><p>Your creative and strategic partner, ready to help you plan, write and grow with intention.</p></div><div className="prompt-box"><textarea value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="Tell me what you're working on..."/><div><span><Sparkles size={14}/> Brand-aware assistance · Preview</span><button className="btn-primary" onClick={createDraft} disabled={!prompt.trim()}>Send <Send size={15}/></button></div></div>{draft && <div className="generated-draft"><div className="generated-head"><b><Sparkles size={15}/> A starting point</b><span>Sample output</span></div><textarea value={draft} onChange={e=>setDraft(e.target.value)}/><button className="text-link" onClick={()=>setNotice("Connect an AI provider to unlock live, brand-aware generation.")}>How to enable live AI <ArrowRight size={14}/></button></div>}<div className="suggestion-chips"><button onClick={()=>setPrompt("Build a 7-day content plan for a premium lifestyle brand")}>Build a content plan <ArrowUpRight size={13}/></button><button onClick={()=>setPrompt("Give me five campaign concepts for a product launch")}>Campaign ideas <ArrowUpRight size={13}/></button><button onClick={()=>setPrompt("Improve the tone and clarity of my latest post")}>Refine my copy <ArrowUpRight size={13}/></button></div></section><aside className="agent-side"><div className="panel"><SectionTitle title="What I can help with"/>{[{icon:Compass,title:"Strategy & direction",desc:"Find your angle and build a plan."},{icon:WandSparkles,title:"Content creation",desc:"Turn ideas into on-brand content."},{icon:Activity,title:"Performance insights",desc:"Understand what resonates."},{icon:CalendarDays,title:"Planning & cadence",desc:"Build a rhythm that works."}].map(x=><div className="capability" key={x.title}><div><x.icon size={17}/></div><section><b>{x.title}</b><span>{x.desc}</span></section></div>)}</div><div className="integration-note"><ShieldCheck size={18}/><b>Your data stays yours.</b><p>Live AI, account connections and publishing require secure provider credentials and workspace authorization before activation.</p></div></aside></div>;
}

function Studio({posts,setComposerOpen,setActive}) {
  return <><div className="studio-banner"><div><div className="eyebrow">YOUR CREATIVE SPACE</div><h2>Make every post<br/><em>mean something.</em></h2><p>One place to shape ideas into content worth sharing.</p><button className="btn-primary" onClick={()=>setComposerOpen(true)}><Plus size={16}/> Start creating</button></div><div className="studio-art"><div className="art-card art-back"><span>IDEAS, REFINED.</span><Sparkles size={24}/></div><div className="art-card art-front"><div className="art-top"><span>P / STUDIO</span><MoreHorizontal size={16}/></div><div className="art-shape"/><b>Less noise.<br/>More meaning.</b><small>YOUR NEXT STORY STARTS HERE</small></div></div></div><div className="studio-toolbar"><SectionTitle title="Content library" sub="Your ideas, drafts and scheduled stories." action={<button className="btn-secondary" onClick={()=>setActive("Calendar")}><CalendarDays size={15}/> Open calendar</button>}/></div><div className="library-grid">{posts.map((p,i)=><article className="library-card" key={p.id}><div className={`library-art ${p.color}`}><span>PROMORA / {String(i+1).padStart(2,"0")}</span><b>{p.title}</b><Sparkles size={22}/></div><div className="library-meta"><div><b>{p.title}</b><span>{p.channel} · {p.date}</span></div><i className={`status-pill ${p.status.toLowerCase().replace(" ","-")}`}>{p.status}</i></div></article>)}</div></>;
}

function Calendar({posts,setComposerOpen}) {
  const days = ["MON 07","TUE 08","WED 09","THU 10","FRI 11","SAT 12","SUN 13"];
  return <><div className="calendar-toolbar"><div><button className="btn-secondary">‹</button><b>December 7 – 13, 2026</b><button className="btn-secondary">›</button></div><button className="btn-primary" onClick={()=>setComposerOpen(true)}><Plus size={16}/> Add to calendar</button></div><div className="panel calendar-grid"><div className="calendar-time"/>{days.map((d,i)=><div className={`calendar-day-head ${i===0?"today":""}`} key={d}>{d}</div>)}{["09:00","10:00","11:00","12:00","13:00","14:00","15:00","16:00"].map((t,i)=><div className="calendar-time-row" key={t}><span>{t}</span>{days.map((d,j)=><div className="calendar-cell" key={d}>{(i===1&&j===0&&posts[0])&&( <div className="calendar-event gold-event"><Instagram size={13}/><b>{posts[0].title}</b><span>10:30 AM</span></div>)}{(i===4&&j===0&&posts[1])&&(<div className="calendar-event blue-event"><Linkedin size={13}/><b>{posts[1].title}</b><span>2:00 PM</span></div>)}</div>)}</div>)}</div><p className="muted-small calendar-note">Calendar entries shown here are local preview data. No posts are sent to social networks.</p></>;
}

function Analytics({period,setPeriod}) {
  return <><div className="analytics-controls"><span>Performance snapshot</span><select value={period} onChange={e=>setPeriod(e.target.value)}><option>Last 7 days</option><option>Last 30 days</option><option>Last 90 days</option></select></div><div className="stat-grid">{[{label:"Impressions",value:"184,290",change:"+14.2%"},{label:"Profile visits",value:"12,840",change:"+8.1%"},{label:"Link clicks",value:"4,218",change:"+21.4%"},{label:"Avg. engagement",value:"8.42%",change:"+2.4%"}].map(x=><div className="stat-card" key={x.label}><div className="stat-top"><span>{x.label}</span><Activity size={16}/></div><div className="stat-value">{x.value}</div><div className="stat-foot"><span className="positive"><ArrowUpRight size={14}/>{x.change}</span><span>illustrative preview data</span></div></div>)}</div><div className="panel analytics-empty"><Activity size={28}/><h3>Clarity is a growth strategy.</h3><p>Connect your social accounts to replace sample metrics with verified performance data.</p><button className="btn-secondary">Explore account connections <ArrowRight size={15}/></button></div></>;
}

function ComingSoon({active,setNotice}) {
  return <div className="panel coming-soon"><div className="coming-icon"><Settings size={25}/></div><div className="eyebrow">WORKSPACE CONTROL</div><h2>{active}</h2><p>This area is being prepared for the secure, connected release. Preview data is not connected to live accounts or billing.</p><button className="btn-primary" onClick={()=>setNotice("This capability will be enabled after its backend and access controls are configured.")}>View setup requirements <ArrowRight size={15}/></button></div>;
}

export default App;