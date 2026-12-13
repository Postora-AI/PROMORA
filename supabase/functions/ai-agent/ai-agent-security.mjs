const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLATFORMS=new Set(["facebook","instagram","both"]);
const MODES=new Set(["automatic","approval_required"]);
export function resolveAgentOrigins(raw,defaults=[]){
 const origins=new Set();
 for(const value of (raw??defaults.join(",")).split(",")){const candidate=value.trim();if(!candidate)continue;try{const u=new URL(candidate);if((u.protocol==="https:"||u.hostname==="localhost"||u.hostname==="127.0.0.1")&&!u.username&&!u.password&&u.pathname==="/"&&!u.search&&!u.hash)origins.add(u.origin);}catch{}}
 return origins;
}
export function isAllowedAgentOrigin(origin,allowed){
 if(!origin)return true;try{const u=new URL(origin);return u.origin===origin&&(allowed.has(origin)||u.hostname==="promora-preview.jawadazimkhan.workers.dev"||(u.protocol==="https:"&&/^[a-z0-9-]+\.promora-preview\.pages\.dev$/i.test(u.hostname)));}catch{return false;}
}
export function validateAgentPayload(p){
 if(!p||typeof p!=="object"||Array.isArray(p)||Object.keys(p).some(k=>!["workspace_id","request_id","instruction","start_date","end_date","daily_posts","daily_videos","platforms","publishing_mode","brand","time_zone","privacy_acknowledged"].includes(k)))return{ok:false,reason:"invalid_payload"};
 if(p.privacy_acknowledged!==true)return{ok:false,reason:"privacy_acknowledgement_required"};
 if(typeof p.workspace_id!=="string"||!UUID_RE.test(p.workspace_id.trim()))return{ok:false,reason:"invalid_workspace_id"};
 if(typeof p.request_id!=="string"||!UUID_RE.test(p.request_id.trim()))return{ok:false,reason:"invalid_request_id"};
 if(typeof p.instruction!=="string"||p.instruction.trim().length<12||p.instruction.trim().length>4000)return{ok:false,reason:"invalid_instruction"};
 const date=/^\d{4}-\d{2}-\d{2}$/;
 if(typeof p.start_date!=="string"||!date.test(p.start_date)||typeof p.end_date!=="string"||!date.test(p.end_date)||p.end_date<p.start_date)return{ok:false,reason:"invalid_date_range"};
 const startMs=Date.parse(p.start_date+"T00:00:00Z"),endMs=Date.parse(p.end_date+"T00:00:00Z");
 if(!Number.isFinite(startMs)||!Number.isFinite(endMs)||new Date(startMs).toISOString().slice(0,10)!==p.start_date||new Date(endMs).toISOString().slice(0,10)!==p.end_date)return{ok:false,reason:"invalid_date_range"};
 const days=Math.round((endMs-startMs)/86400000)+1;
 if(days<1||days>30)return{ok:false,reason:"date_range_too_large"};
 for(const k of ["daily_posts","daily_videos"])if(!Number.isInteger(p[k])||p[k]<0||p[k]>5)return{ok:false,reason:"invalid_daily_count"};
 const total=days*(p.daily_posts+p.daily_videos);if(total<1||total>60)return{ok:false,reason:"campaign_item_limit_exceeded"};
 const timeZone=typeof p.time_zone==="string"?p.time_zone.trim():"";
 try{if(!timeZone||timeZone.length>64)throw new Error("invalid_time_zone");new Intl.DateTimeFormat("en-US",{timeZone}).format(new Date());}catch{return{ok:false,reason:"invalid_time_zone"};}
 const platform=typeof p.platforms==="string"?p.platforms.toLowerCase():"both";
 const mode=typeof p.publishing_mode==="string"?p.publishing_mode.toLowerCase():"automatic";
 if(!PLATFORMS.has(platform)||!MODES.has(mode))return{ok:false,reason:"invalid_campaign_options"};
 return{ok:true,value:{workspace_id:p.workspace_id.trim(),request_id:p.request_id.trim(),instruction:p.instruction.trim(),start_date:p.start_date,end_date:p.end_date,days,daily_posts:p.daily_posts,daily_videos:p.daily_videos,platforms:platform,publishing_mode:mode,time_zone:timeZone,brand:p.brand&&typeof p.brand==="object"&&!Array.isArray(p.brand)?p.brand:{}}};
}
export function validateAgentItems(items,expected,days,dailyPosts,dailyVideos){
 if(!Array.isArray(items)||items.length!==expected||items.length>60)return{ok:false,reason:"invalid_generated_item_count"};
 const seen=new Set(); const counts=new Map();
 for(const item of items){
  if(!item||typeof item!=="object"||typeof item.title!=="string"||item.title.trim().length<2||item.title.length>180||typeof item.caption!=="string"||item.caption.trim().length<5||item.caption.length>4000||typeof item.hashtags!=="string"||item.hashtags.length>800||!Number.isInteger(item.day_offset)||item.day_offset<0||item.day_offset>=days||!["post","video"].includes(item.content_type))return{ok:false,reason:"invalid_generated_item"};
  const key=item.day_offset+":"+item.content_type+":"+item.title.trim().toLowerCase();if(seen.has(key))return{ok:false,reason:"duplicate_generated_item"};seen.add(key);const countKey=item.day_offset+":"+item.content_type;counts.set(countKey,(counts.get(countKey)||0)+1);
 }
 for(let day=0;day<days;day++){if((counts.get(day+":post")||0)!==dailyPosts||(counts.get(day+":video")||0)!==dailyVideos)return{ok:false,reason:"generated_daily_distribution_invalid"};}
 return{ok:true,items};
}
