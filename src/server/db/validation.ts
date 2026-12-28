import { WorkspaceError } from "./client.ts";
export const MAX_MONEY=1_000_000_000_000; // integer amounts in currency minor units
export const MAX_MINUTES=60*24*31;
export const bad = (message: string): never => { throw new WorkspaceError("INVALID_INPUT",message); };
export function obj(value: unknown, label="body"): Record<string,unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return bad(`${label} must be an object.`);
  return value as Record<string,unknown>;
}
export function string(value: unknown,label: string,max=160): string {
  if(typeof value!=="string" || !value.trim() || value.length>max || /[\u0000-\u001f\u007f]/u.test(value)) return bad(`${label} must be a non-empty string (max ${max}).`);
  return value.trim();
}
export function optionalString(value: unknown,label: string,max=160): string|null {
  return value===undefined||value===null ? null : string(value,label,max);
}
export function id(value: unknown,label="id"): string {
  const v=string(value,label,160);
  if(!/^[\w.:@-]+$/u.test(v)) return bad(`Invalid ${label}.`);
  return v;
}
export function nullableInt(value: unknown,label: string,max=MAX_MONEY): number|null {
  if(value===undefined||value===null) return null;
  if(typeof value!=="number"||!Number.isSafeInteger(value)||value<0||value>max) return bad(`${label} must be a non-negative integer or null (max ${max}).`);
  return value;
}
export function bool(value: unknown,label: string,fallback?:boolean): boolean {
  if(value===undefined && fallback!==undefined) return fallback;
  if(typeof value!=="boolean") return bad(`${label} must be boolean.`);
  return value;
}
export function consent(value:unknown): void {
  if(value!==true) throw new WorkspaceError("CONSENT_REQUIRED","Explicit user consent is required.",403);
}
export function currency(value: unknown): string {
  const v=string(value,"currency",3);
  if(!/^[A-Z]{3}$/.test(v)) return bad("Currency must be an uppercase ISO currency code.");
  return v;
}
export function instant(value: unknown,label: string): string|null {
  if(value===null||value===undefined) return null;
  const v=string(value,label,40);
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(v)||!Number.isFinite(Date.parse(v))) return bad(`${label} must be a UTC ISO datetime.`);
  const parsed=new Date(v).toISOString();
  if(parsed.slice(0,19)!==v.slice(0,19)) return bad(`Invalid ${label}.`);
  return parsed;
}
export function publicUrl(value: unknown,label="url"): string|null {
  if(value===null||value===undefined) return null;
  const v=string(value,label,2048);
  let u:URL;
  try {u=new URL(v);} catch {return bad(`Invalid ${label}.`);}
  if(!["https:","http:"].includes(u.protocol)||u.username||u.password) return bad(`Invalid ${label}.`);
  // This guards rendered links, NOT network requests. Only B's SSRF-safe adapter may fetch.
  return u.href;
}
export function array(value:unknown,label:string,max:number):unknown[] {
  if(!Array.isArray(value)||value.length>max) return bad(`${label} must contain at most ${max} items.`);
  return value;
}
export const nowIso = () => new Date().toISOString();
export const afterMs = (now:string,ms:number) => new Date(Date.parse(now)+ms).toISOString();
export const json = (v:unknown) => JSON.stringify(v);

/** Public amounts are major currency units (VND has zero fractional digits).
 * Store and sum integer minor units to avoid floating-point monetary drift. */
function currencyScale(c:string):number{
 return 10**(new Intl.NumberFormat("en",{style:"currency",currency:c}).resolvedOptions().maximumFractionDigits??2);
}
export function moneyToMinor(value:unknown,c:string,label:string):number|null{
 if(value===null||value===undefined)return null;
 if(typeof value!=="number"||!Number.isFinite(value)||value<0)return bad(`Invalid ${label}.`);
 const scaled=value*currencyScale(c),rounded=Math.round(scaled);
 if(!Number.isSafeInteger(rounded)||rounded>MAX_MONEY||Math.abs(scaled-rounded)>Math.min(0.0001,Math.max(1e-9,Math.abs(scaled)*Number.EPSILON*2)))
   return bad(`${label} has invalid currency precision or exceeds the supported limit.`);
 return rounded;
}
export const minorToMoney=(value:number|null,c:string):number|null=>value===null?null:value/currencyScale(c);
