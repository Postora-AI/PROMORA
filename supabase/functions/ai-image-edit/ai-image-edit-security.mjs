const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RATIOS=new Set(["1:1","2:3","3:2","3:4","4:3","4:5","5:4","9:16","16:9","21:9"]);
export function validateImageEditPayload(payload){
 if(!payload||typeof payload!=="object"||Array.isArray(payload))return{ok:false,reason:"invalid_payload"};
 const body=payload;
 if(Object.keys(body).some(key=>!["workspace_id","request_id","source_media_id","prompt","aspect_ratio","privacy_acknowledged"].includes(key)))return{ok:false,reason:"invalid_payload"};
 if(body.privacy_acknowledged!==true)return{ok:false,reason:"privacy_acknowledgement_required"};
 for(const [key,reason] of [["workspace_id","invalid_workspace_id"],["request_id","invalid_request_id"],["source_media_id","invalid_source_media_id"]])if(typeof body[key]!=="string"||!UUID_RE.test(body[key].trim()))return{ok:false,reason};
 if(typeof body.prompt!=="string"||body.prompt.trim().length<8||body.prompt.trim().length>4000)return{ok:false,reason:"invalid_prompt"};
 const ratio=typeof body.aspect_ratio==="string"?body.aspect_ratio.trim():"1:1";if(!RATIOS.has(ratio))return{ok:false,reason:"invalid_aspect_ratio"};
 return{ok:true,value:{workspace_id:body.workspace_id.trim(),request_id:body.request_id.trim(),source_media_id:body.source_media_id.trim(),prompt:body.prompt.trim(),aspect_ratio:ratio,privacy_acknowledged:true}};
}
