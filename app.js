(() => {
"use strict";
const root = document.getElementById("app");
if (!root) return;
const pages = ["Overview","AI Agent","Content Studio","Calendar","Social Accounts","Analytics","Workspace","Admin Centre"];
let current = "Overview";
const safe = (s) => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function render() {
  const body = current === "Overview"
    ? '<div class="eyebrow">YOUR SOCIAL COMMAND CENTRE</div><h1 class="heading">Good evening.</h1><p class="sub">A considered view of your social presence.</p><div class="grid"><div class="card"><div class="statlabel">TOTAL REACH</div><div class="stat">24.8K</div><div class="trend">Preview metric</div></div><div class="card"><div class="statlabel">ENGAGEMENT</div><div class="stat">4.8%</div><div class="trend">Preview metric</div></div><div class="card"><div class="statlabel">PUBLISHED POSTS</div><div class="stat">36</div><div class="trend">Sample data</div></div><div class="card"><div class="statlabel">QUEUED CONTENT</div><div class="stat">3</div><div class="trend">Preview data</div></div></div><div class="card"><h2 class="sectiontitle">Welcome to PROMORA</h2><p class="sub">Your royal-luxury social workspace is ready to explore.</p><button class="btn" data-go="Content Studio">Create content</button></div>'
    : current === "AI Agent"
    ? '<div class="eyebrow">CREATIVE COPILOT</div><h1 class="heading">AI Agent</h1><div class="card"><textarea id="brief" class="field" placeholder="Describe the content you want to create..."></textarea><button class="btn" id="generate">Generate concept</button><p id="result" class="sub"></p><p class="muted">Demo interface only. Live AI needs a secure server-side provider.</p></div>'
    : current === "Content Studio"
    ? '<div class="eyebrow">CREATE WITH INTENTION</div><h1 class="heading">Content Studio</h1><div class="card"><textarea id="caption" class="field" placeholder="Write your caption..."></textarea><button class="btn" id="save">Save draft</button></div>'
    : current === "Calendar"
    ? '<div class="eyebrow">PLAN WITH CLARITY</div><h1 class="heading">Content Calendar</h1><div class="card"><p class="sub">December 2026 · Planned content preview</p><div class="calendar">' + ["MON","TUE","WED","THU","FRI","SAT","SUN"].map(x=>'<div class="dayhead">'+x+'</div>').join("") + Array.from({length:35},(_,i)=>'<div class="day">'+(i<31?i+1:"")+'</div>').join("") + '</div></div>'
    : '<div class="eyebrow">PROMORA WORKSPACE</div><h1 class="heading">'+safe(current)+'</h1><div class="card"><p class="sub">'+safe(current)+' preview is ready. Connect the secure backend to enable live account data and actions.</p></div>';
  root.innerHTML = '<div class="shell"><aside class="sidebar"><div class="brand">PROMORA</div><div class="tagline">SOCIAL, ELEVATED.</div><div class="navlabel">WORKSPACE</div><nav class="nav">'+pages.map(p=>'<button class="'+(p===current?'active':'')+'" data-go="'+p+'">'+p+'</button>').join("")+'</nav><div class="sidebottom">Workspace Owner · Preview</div></aside><main class="main"><header class="topbar"><span class="crumb">Workspace / '+safe(current)+'</span><span class="pill">PREVIEW WORKSPACE</span></header><div class="content">'+body+'</div></main></div>';
}
root.addEventListener("click", e => {
 const nav = e.target.closest("[data-go]");
 if (nav) { current = nav.getAttribute("data-go"); render(); return; }
 if (e.target.id === "generate") { const b=document.getElementById("brief").value.trim(); document.getElementById("result").textContent=b ? "Demo concept for: "+b : "Please enter a brief."; }
 if (e.target.id === "save") { const c=document.getElementById("caption").value.trim(); alert(c ? "Draft saved in this preview session." : "Please write a caption first."); }
});
render();
})();