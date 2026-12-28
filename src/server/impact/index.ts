import type { ImpactBasis, ImpactInput, ImpactMeasurement, ImpactRecord } from "../../contracts/eventlink.ts";
import { one,rows,sql,WorkspaceError } from "../db/client.ts";
import type { WorkspaceDb } from "../db/client.ts";
import { bad,currency,id,moneyToMinor,minorToMoney,nullableInt,obj,string,MAX_MINUTES,nowIso } from "../db/validation.ts";

type MinorMeasurement={cost:number|null;minutes:number|null;label:string};
function measurement(input:unknown,c:string):MinorMeasurement{
 const m=obj(input,"measurement");
 return {cost:moneyToMinor(m.cost,c,"measurement cost"),minutes:nullableInt(m.minutes,"measurement minutes",MAX_MINUTES),label:string(m.label,"measurement label",120)};
}
function parse(input:unknown){
 const x=obj(input),c=currency(x.currency),basis=x.basis;
 if(basis!=="estimated"&&basis!=="user_recorded"&&basis!=="unknown")return bad("Invalid impact basis.");
 const baseline=measurement(x.baseline,c),comparison=measurement(x.comparison,c);
 if(basis==="unknown"&&(comparison.cost!==null||comparison.minutes!==null))return bad("Unknown comparison must contain null measurements.");
 const planId=x.planId==null?null:id(x.planId,"planId");
 return {c,basis:basis as ImpactBasis,baseline,comparison,planId};
}
const diff=(a:number|null,b:number|null)=>a===null||b===null?null:a-b;
const publicMeasurement=(m:MinorMeasurement,c:string):ImpactMeasurement=>({...m,cost:minorToMoney(m.cost,c)});
/** Read-only calculator, safe for the AI tool. Positive differences mean lower cost/time
 * than the user-selected baseline, never proof an actual trip or social impact was avoided. */
export function compareResourceImpact(input:unknown):Omit<ImpactRecord,"id"|"recordedAt">{
 const m=parse(input);
 const result:ImpactInput={currency:m.c,basis:m.basis,baseline:publicMeasurement(m.baseline,m.c),comparison:publicMeasurement(m.comparison,m.c),
 ...(m.planId?{planId:m.planId}:{})};
 const costDifference=m.basis==="unknown"?null:minorToMoney(diff(m.baseline.cost,m.comparison.cost),m.c);
 const timeDifference=m.basis==="unknown"?null:diff(m.baseline.minutes,m.comparison.minutes);
 return {...result,costDifference,timeDifference,caveats:[
   "Difference = user-selected baseline minus comparison. Positive means less cost or time; negative means more.",
   m.basis==="estimated"?"Projected comparison only; not an observed saving.":m.basis==="user_recorded"?"Self-reported comparison; the baseline may still be hypothetical. Not independently verified.":"Insufficient comparison information.",
   "Missing measurements remain unknown. This does not prove a trip was avoided or any population-level social impact."
 ]};
}
type ImpactRow={id:string;plan_id:string|null;currency:string;baseline_cost:number|null;baseline_minutes:number|null;expected_cost:number|null;expected_minutes:number|null;actual_cost:number|null;actual_minutes:number|null;baseline_label:string;comparison_label:string;basis:ImpactBasis;recorded_at:string;updated_at:string};
function fromRow(r:ImpactRow):ImpactRecord & {updatedAt:string}{
 const baseline={label:r.baseline_label,cost:minorToMoney(r.baseline_cost,r.currency),minutes:r.baseline_minutes};
 const comparison={label:r.comparison_label,cost:minorToMoney(r.basis==="user_recorded"?r.actual_cost:r.expected_cost,r.currency),
 minutes:r.basis==="user_recorded"?r.actual_minutes:r.expected_minutes};
 return {...compareResourceImpact({planId:r.plan_id,currency:r.currency,basis:r.basis,baseline,comparison}),
   id:r.id,recordedAt:r.recorded_at,updatedAt:r.updated_at};
}
function columns(m:ReturnType<typeof parse>){
 return [m.planId,m.c,m.baseline.cost,m.baseline.minutes,m.basis==="estimated"?m.comparison.cost:null,m.basis==="estimated"?m.comparison.minutes:null,
 m.basis==="user_recorded"?m.comparison.cost:null,m.basis==="user_recorded"?m.comparison.minutes:null,m.baseline.label,m.comparison.label,m.basis] as const;
}
/** Direct UI write only, never expose these functions as model tools. */
export async function createImpact(db:WorkspaceDb,ownerId:string,input:unknown,now=nowIso()){
 const m=parse(input),recordId=crypto.randomUUID();
 const [result]=await db.batch([sql(`INSERT INTO workspace_impact(id,owner_id,plan_id,currency,baseline_cost,baseline_minutes,expected_cost,expected_minutes,actual_cost,actual_minutes,
 baseline_label,comparison_label,basis,recorded_at,updated_at)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM workspace_impact WHERE owner_id=?)<100
 AND EXISTS(SELECT 1 FROM workspace_sessions WHERE id=? AND expires_at>?) RETURNING *`,
 recordId,ownerId,...columns(m),now,now,ownerId,ownerId,now)]);
 const r=result.rows[0] as ImpactRow|undefined;
 if(!r)throw new WorkspaceError("IMPACT_LIMIT","A session can save at most 100 measurement records.",429);
 return fromRow(r);
}
export async function updateImpact(db:WorkspaceDb,ownerId:string,recordId:string,input:unknown,now=nowIso()){
 const m=parse(input);
 const r=await one<ImpactRow>(db,`UPDATE workspace_impact SET plan_id=?,currency=?,baseline_cost=?,baseline_minutes=?,expected_cost=?,expected_minutes=?,
 actual_cost=?,actual_minutes=?,baseline_label=?,comparison_label=?,basis=?,updated_at=? WHERE owner_id=? AND id=? RETURNING *`,
 ...columns(m),now,ownerId,id(recordId));
 if(!r)throw new WorkspaceError("NOT_FOUND","Measurement not found.",404);
 return fromRow(r);
}
export async function listImpact(db:WorkspaceDb,ownerId:string){
 return (await rows<ImpactRow>(db,"SELECT * FROM workspace_impact WHERE owner_id=? ORDER BY recorded_at DESC,id LIMIT 100",ownerId)).map(fromRow);
}
export async function deleteImpact(db:WorkspaceDb,ownerId:string,recordId:string){
 const r=await one(db,"DELETE FROM workspace_impact WHERE owner_id=? AND id=? RETURNING id",ownerId,id(recordId));
 if(!r)throw new WorkspaceError("NOT_FOUND","Measurement not found.",404);
}
