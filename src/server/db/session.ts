import { getWorkspaceDb, one, sql, WorkspaceError } from "./client.ts";
import type { WorkspaceDb } from "./client.ts";
import { afterMs, nowIso } from "./validation.ts";

const LOCAL_COOKIE="eventlink_workspace";
const SECURE_COOKIE="__Host-eventlink_workspace";
const secureRequest=(req:Request)=>new URL(req.url).protocol==="https:"||(typeof process!=="undefined"&&process.env.NODE_ENV==="production");
const cookieName=(req:Request)=>secureRequest(req)?SECURE_COOKIE:LOCAL_COOKIE;
const TTL=30*24*60*60*1000;
export interface Session { ownerId:string; setCookie?:string }
export async function reserveQuota(db:WorkspaceDb,bucket:string,limit:number,now=nowIso(),units=1):Promise<boolean>{
  if(!Number.isSafeInteger(limit)||!Number.isSafeInteger(units)||units<=0||limit<units)return false;
  const day=now.slice(0,10);
  const row=await one<{used:number}>(db,`INSERT INTO workspace_quota(bucket,period,used) VALUES(?,?,?)
    ON CONFLICT(bucket,period) DO UPDATE SET used=workspace_quota.used+excluded.used WHERE workspace_quota.used<=?
    RETURNING used`,bucket,day,units,limit-units);
  return row!==null;
}
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
async function digest(token:string):Promise<string>{
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))));
}
function getCookie(req:Request):string|null {
  const name=cookieName(req);
  const vals=(req.headers.get("cookie")??"").split(";").map(s=>s.trim()).filter(s=>s.startsWith(name+"="));
  if(vals.length!==1) return null;
  const token=vals[0].slice(name.length+1);
  return /^[a-f0-9]{64}$/.test(token)?token:null;
}
export function guardOrigin(req:Request):void {
  if(["GET","HEAD","OPTIONS"].includes(req.method)) return;
  const fetchSite=req.headers.get("sec-fetch-site");
  const origin=req.headers.get("origin");
  const requestUrl=new URL(req.url);
  // Next dev/standalone normalizes req.url's host (e.g. localhost). Accept the
  // actual HTTP Host as well, but never X-Forwarded-Host supplied by a client.
  // Browsers cannot forge Host, Origin, or Sec-Fetch-Site headers.
  const host=req.headers.get("host");
  let hostOrigin:string|null=null;
  if(host&&/^[a-zA-Z0-9.\-:\[\]]+$/.test(host)){
    try{hostOrigin=new URL(requestUrl.protocol+"//"+host).origin;}catch{/* invalid Host */}
  }
  if(fetchSite==="cross-site"||fetchSite==="same-site"||(origin!==null&&origin!==requestUrl.origin&&origin!==hostOrigin))
    throw new WorkspaceError("FORBIDDEN","Cross-origin workspace changes are not allowed.",403);
}
export async function sessionFor(req:Request,db:WorkspaceDb,now=nowIso()):Promise<Session>{
  // Bound platform usage before per-session access, including requests with invalid cookies.
  if(!await reserveQuota(db,"workspace-api",2_500,now))
    throw new WorkspaceError("RATE_LIMITED","Workspace daily request budget exhausted.",429);
  const token=getCookie(req);
  if(token){
    const ownerId=await digest(token);
    if(await one(db,"SELECT id FROM workspace_sessions WHERE id=? AND expires_at>?",ownerId,now)){
      if(!await reserveQuota(db,"session:"+ownerId,100,now))
        throw new WorkspaceError("RATE_LIMITED","Session daily request budget exhausted.",429);
      return {ownerId};
    }
  }
  if(!await reserveQuota(db,"session-create",300,now))
    throw new WorkspaceError("RATE_LIMITED","New session daily budget exhausted.",429);
  const nextToken=hex(crypto.getRandomValues(new Uint8Array(32)));
  const ownerId=await digest(nextToken);
  await db.query(sql("INSERT INTO workspace_sessions(id,created_at,expires_at) VALUES(?,?,?)",ownerId,now,afterMs(now,TTL)));
  const secure=secureRequest(req);
  return {ownerId,setCookie:`${cookieName(req)}=${nextToken}; Path=/; Max-Age=${TTL/1000}; HttpOnly; SameSite=Lax${secure?"; Secure":""}`};
}
export async function deleteWorkspace(db:WorkspaceDb,ownerId:string):Promise<void>{
  // Cascading foreign keys remove all user-owned watches, alerts, and measurements.
  // Public catalog and shared change history contain no owner identifiers.
  await db.batch([
    sql("DELETE FROM workspace_quota WHERE bucket=?","session:"+ownerId),
    sql("DELETE FROM workspace_sessions WHERE id=?",ownerId)
  ]);
}
export function expiredCookie(req:Request):string{
  return `${cookieName(req)}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secureRequest(req)?"; Secure":""}`;
}
export async function cleanExpiredWorkspace(db:WorkspaceDb,now=nowIso()):Promise<void>{
  // Bounded, indexed maintenance; do not run on every request.
  await db.batch([
    sql("DELETE FROM workspace_sessions WHERE id IN (SELECT id FROM workspace_sessions WHERE expires_at<=? ORDER BY expires_at LIMIT 100)",now),
    sql("DELETE FROM workspace_watch_targets WHERE id IN (SELECT t.id FROM workspace_watch_targets t WHERE NOT EXISTS(SELECT 1 FROM workspace_watches w WHERE w.target_id=t.id) LIMIT 100)"),
    sql("DELETE FROM workspace_quota WHERE (bucket,period) IN (SELECT bucket,period FROM workspace_quota WHERE (bucket<>? AND period<?) OR (bucket=? AND period<?) ORDER BY period,bucket LIMIT 300)","retrieval:provider-month",afterMs(now,-3*86400000).slice(0,10),"retrieval:provider-month",now.slice(0,7)+"-01"),
    sql("DELETE FROM workspace_watch_changes WHERE id IN (SELECT id FROM workspace_watch_changes WHERE observed_at<? LIMIT 100)",afterMs(now,-30*86400000))
  ]);
}
export async function readJson(req:Request):Promise<unknown> {
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type")??""))
    throw new WorkspaceError("UNSUPPORTED_MEDIA_TYPE","Expected application/json.",415);
  const max=24_576;
  if(Number(req.headers.get("content-length")??0)>max)
    throw new WorkspaceError("PAYLOAD_TOO_LARGE","Request body is too large.",413);
  const reader=req.body?.getReader();
  if(!reader) throw new WorkspaceError("INVALID_INPUT","JSON body is required.");
  const chunks:Uint8Array[]=[]; let size=0;
  try {
    for(;;){
      const {done,value}=await reader.read(); if(done)break;
      size+=value.byteLength;
      if(size>max){await reader.cancel();throw new WorkspaceError("PAYLOAD_TOO_LARGE","Request body is too large.",413);}
      chunks.push(value);
    }
    const bytes=new Uint8Array(size);
    let offset=0; for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
    try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}
    catch{throw new WorkspaceError("INVALID_INPUT","Invalid JSON.");}
  } finally { reader.releaseLock(); }
}
export function success(data:unknown,session?:Session,status=200):Response{
  const headers=new Headers({"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
  if(session?.setCookie) headers.set("set-cookie",session.setCookie);
  return new Response(JSON.stringify({ok:true,data}),{status,headers});
}
export function failure(error:unknown,session?:Session):Response{
  const e=error instanceof WorkspaceError?error:new WorkspaceError("WORKSPACE_UNAVAILABLE","Workspace operation could not be completed.",503);
  const headers=new Headers({"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
  if(session?.setCookie)headers.set("set-cookie",session.setCookie);
  if(e.status===429) headers.set("retry-after","3600");
  return new Response(JSON.stringify({ok:false,error:{code:e.code,message:e.message}}),{status:e.status,headers});
}
let routeWindow=0,routeRequests=0;
export async function workspaceRoute(req:Request,handle:(db:WorkspaceDb,session:Session)=>Promise<Response>):Promise<Response>{
  let session:Session|undefined;
  try{guardOrigin(req);const now=Date.now();
    if(now-routeWindow>=60_000){routeWindow=now;routeRequests=0;}
    if(++routeRequests>180)throw new WorkspaceError("RATE_LIMITED","Workspace request limit reached.",429);
    const db=getWorkspaceDb();session=await sessionFor(req,db);return await handle(db,session);}
  catch(e){return failure(e,session);}
}
