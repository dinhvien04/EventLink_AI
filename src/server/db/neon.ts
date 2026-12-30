import { neon } from "@neondatabase/serverless";
import type { FullQueryResults } from "@neondatabase/serverless";
import type { WorkspaceDb, QueryResult, SqlValue, Statement } from "./client.ts";

/** Internal repository SQL uses '?' value placeholders, never user-built SQL.
 * Translate them mechanically to PostgreSQL parameters; values remain separate.
 */
export function encodePostgresStatement(statement:Statement):{sql:string;params:SqlValue[]} {
 const params=statement.params??[];
 let index=0;
 const sql=statement.sql.replace(/\?/g,()=>`$${++index}`);
 if(index!==params.length||params.some(p=>p!==null&&typeof p!=="string"&&!(typeof p==="number"&&Number.isSafeInteger(p))))
   throw new Error("Invalid workspace SQL parameters");
 return {sql,params};
}
function normalize<T>(result:FullQueryResults<false>):QueryResult<T> {
 // PostgreSQL bigint is intentionally parsed by the driver as a string.
 // Only INT8 columns are converted, checking safe integer bounds explicitly.
 // Timestamp/date fields become canonical ISO strings for shared wire types.
 const int8Fields=new Set(result.fields.filter(f=>f.dataTypeID===20).map(f=>f.name));
 const rows=result.rows.map(row=>{
  const out:Record<string,unknown>={};
  for(const [key,value] of Object.entries(row)){
   if(value!==null&&int8Fields.has(key)){
    const amount=Number(value);
    if(!Number.isSafeInteger(amount))throw new Error("Workspace integer is outside the supported range");
    out[key]=amount;
   }else out[key]=value instanceof Date?value.toISOString():value;
  }
  return out as T;
 });
 return {rows,changes:result.rowCount??0};
}
const timeout=()=>({signal:AbortSignal.timeout(12_000),cache:"no-store" as const,redirect:"error" as const});
function sqlState(error:unknown):string|null{
 if(typeof error==="object"&&error!==null&&"code" in error&&typeof error.code==="string"&&/^[0-9A-Z]{5}$/.test(error.code))return error.code;
 return null;
}
export class PostgresOperationError extends Error {
 readonly sqlState: string|null;
 constructor(code:string|null) {
   super(code?`Workspace Postgres operation failed (${code})`:"Workspace Postgres operation unavailable");
   this.sqlState=code;
 }
}
/** Only retry serialization/deadlock failures: PostgreSQL has rolled those back.
 * Do NOT retry timeout/network errors, since a write might have committed.
 */
async function retryTransaction<T>(run:()=>Promise<T>):Promise<T>{
 for(let attempt=0;;attempt++){
  try{return await run();}
  catch(error){
   const code=sqlState(error);
   if((code!=="40001"&&code!=="40P01")||attempt>=2)throw new PostgresOperationError(code);
   await new Promise(resolve=>setTimeout(resolve,25*(attempt+1)+Math.floor(Math.random()*25)));
  }
 }
}
const readOnly=(s:Statement)=>/^\s*SELECT\b/i.test(s.sql);
/** Server-side HTTP driver: one-shot reads and atomic non-interactive
 * transactions, suitable for Next.js and serverless runtime. No credentials
 * are sent to the browser. No retries of ambiguous commits.
 */
export function fromNeon(connectionString:string):WorkspaceDb {
 let parsed:URL;
 try{parsed=new URL(connectionString);}catch{throw new Error("Invalid workspace DATABASE_URL");}
 if(!["postgres:","postgresql:"].includes(parsed.protocol)||!parsed.hostname||!parsed.username||!parsed.password)
   throw new Error("Invalid workspace DATABASE_URL");
 const driver=neon(connectionString,{fullResults:true});
 const batch=async(statements:Statement[]):Promise<QueryResult[]>=>{
  if(!statements.length)return [];
  const encoded=statements.map(encodePostgresStatement);
  const reads=statements.every(readOnly);
  const result=await retryTransaction(()=>driver.transaction(
   tx=>encoded.map(s=>tx.query(s.sql,s.params)),
   {fullResults:true,readOnly:reads,isolationLevel:reads?"RepeatableRead":"Serializable",fetchOptions:timeout()}
  ));
  return result.map(r=>normalize(r));
 };
 return {
  dialect:"postgres",
  async query<T>(statement:Statement):Promise<QueryResult<T>>{
   const s=encodePostgresStatement(statement);
   // Single atomic statements (especially quota UPSERT) use PostgreSQL's
   // default READ COMMITTED to avoid serializable conflicts on hot counters.
   // Use batch for all predicate-based multi-row business invariants.
   return retryTransaction(async()=>normalize<T>(await driver.query(s.sql,s.params,{fullResults:true,fetchOptions:timeout()})));
  },
  batch,
 };
}
