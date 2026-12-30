import { sql, WorkspaceError, type WorkspaceDb } from './client.ts';
import { reserveQuota } from './session.ts';
import type { Limits } from '../search/limits.ts';
import type { PreferredSearchProvider, SequentialSearchQuota } from '../search/service.ts';

export const TAVILY_MONTHLY_CAP=1000;
export const EXA_MONTHLY_CAP=2000;
export const SEARCH_MONTHLY_CAP=TAVILY_MONTHLY_CAP+EXA_MONTHLY_CAP;
export const SEARCH_DAILY_CAP=120;
export const SEARCH_AUTOMATIC_CAP=600;
export const SEARCH_INTERACTIVE_CAP=2400;
export type SearchPurpose="automatic"|"interactive";
const lane=(purpose:SearchPurpose)=>"retrieval:provider-month:lane:"+purpose;
export const AUTO_DISCOVERY_BUCKET=lane("automatic");
export const AUTO_DISCOVERY_MONTHLY_CAP=SEARCH_AUTOMATIC_CAP;
const cap=(name:PreferredSearchProvider)=>name==='tavily'?TAVILY_MONTHLY_CAP:EXA_MONTHLY_CAP;
const bucket=(name:PreferredSearchProvider)=>'retrieval:provider-month:'+name;
const refused=(name:PreferredSearchProvider)=>'retrieval:provider-month:refused:'+name;
const month=(now:string)=>now.slice(0,7)+'-01';
const denied=()=>new WorkspaceError('QUOTA_EXCEEDED','Shared retrieval budget exhausted.',429);

/** DB-owned, UTC monthly state. No process-local or user/key-scoped reset.
 * A 402/432 provider refusal is a separate marker, not fabricated usage. */
export function createSequentialSearchQuota(db:WorkspaceDb,limits:Limits,clock:()=>string,purpose:SearchPurpose="interactive",
 verifiedCap?:(provider:PreferredSearchProvider,at:string)=>number):SequentialSearchQuota {
 async function exhaustedAt(name:PreferredSearchProvider,at:string){
  const {rows}=await db.query<{bucket:string;used:number}>(sql(
   'SELECT bucket,used FROM workspace_quota WHERE period=? AND bucket IN (?,?)',month(at),bucket(name),refused(name)));
  return rows.some(row=>row.bucket===refused(name)?row.used>0:row.used>=cap(name));
 }
 return {
  exhausted:name=>exhaustedAt(name,clock()),
  async markExhausted(name,period){await reserveQuota(db,refused(name),1,period);},
  async reserve(name){
   const now=clock(),period=month(now),daily=Math.min(SEARCH_DAILY_CAP,limits.callsPerDay),monthly=Math.min(SEARCH_MONTHLY_CAP,limits.callsPerMonth);
   const providerLimit=Math.min(cap(name),verifiedCap?.(name,now)??cap(name));
   if(!Number.isSafeInteger(providerLimit)||providerLimit<1||daily<1||monthly<1)throw denied();
   // Never authorize Exa merely because a primary key is missing, a day is
   // capped, or a transient rate/transport/source error occurs.
   const date=db.dialect==='postgres'?'CAST(? AS DATE)':'?';
   // All four caps are reserved atomically, before a network call. Neon
   // batches are serializable; SQLite/D1 batches are atomic. The conflict
   // guard is defense in depth even if a future driver changes isolation.
   const row='(CAST(? AS TEXT),'+date+',CAST(? AS INTEGER))';
   const [result]=await db.batch([sql(`WITH caps(bucket,period,cap) AS (VALUES ${row},${row},${row},${row})
      INSERT INTO workspace_quota(bucket,period,used)
      SELECT c.bucket,c.period,1 FROM caps c WHERE NOT EXISTS (
        SELECT 1 FROM caps b JOIN workspace_quota q ON q.bucket=b.bucket AND q.period=b.period WHERE q.used>=b.cap
      ) AND (?='automatic' OR
        COALESCE((SELECT used FROM workspace_quota WHERE bucket='retrieval:provider-month' AND period=${date}),0)
        - COALESCE((SELECT used FROM workspace_quota WHERE bucket='retrieval:provider-month:lane:automatic' AND period=${date}),0)<?)
      AND NOT EXISTS(SELECT 1 FROM workspace_quota q WHERE q.bucket=? AND q.period=${date} AND q.used>0)
      AND (?='tavily' OR EXISTS (
        SELECT 1 FROM workspace_quota q WHERE q.period=${date}
        AND ((q.bucket=? AND q.used>=?) OR (q.bucket=? AND q.used>0))
      ))
      ON CONFLICT(bucket,period) DO UPDATE SET used=workspace_quota.used+1
      WHERE workspace_quota.used<(SELECT c.cap FROM caps c WHERE c.bucket=workspace_quota.bucket AND c.period=workspace_quota.period)
      RETURNING bucket`,
    'retrieval:provider-day',now.slice(0,10),daily,'retrieval:provider-month',period,monthly,bucket(name),period,providerLimit,lane(purpose),period,purpose==="automatic"?SEARCH_AUTOMATIC_CAP:SEARCH_INTERACTIVE_CAP,purpose,period,period,SEARCH_INTERACTIVE_CAP,refused(name),period,name,period,bucket('tavily'),TAVILY_MONTHLY_CAP,refused('tavily'))]);
   if(result.rows.length===4)return {status:"reserved",period};
   if(result.rows.length!==0)throw new Error('Incomplete search quota reservation'); // fail closed; no network
   if(purpose==="automatic"){
     const {rows}=await db.query<{used:number}>(sql("SELECT used FROM workspace_quota WHERE bucket=? AND period="+date,AUTO_DISCOVERY_BUCKET,period));
     if((rows[0]?.used??0)>=SEARCH_AUTOMATIC_CAP)throw new WorkspaceError("AUTO_DISCOVERY_QUOTA_EXCEEDED","Automatic discovery monthly budget exhausted.",429);
   }
   if(name==='exa'&&!await exhaustedAt('tavily',now))return {status:"primary_not_exhausted"};
   if(await exhaustedAt(name,now))return {status:"exhausted"};
   throw denied(); // shared or lane quota, not permission to consume the secondary pool
  },
 };
}
