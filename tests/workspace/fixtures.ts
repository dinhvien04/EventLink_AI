import type { Event, Evidence, TicketStatus } from "../../src/contracts/eventlink.ts";
import { sql } from "../../src/server/db/client.ts";
import type { WorkspaceDb } from "../../src/server/db/client.ts";
// Node test files run in separate processes. Only synthetic fixture hosts are approved by default here.
process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS ??= "workspace.fixture.example.org,organizer.fixture.example.org";
export const T0="2026-12-28T03:00:00.000Z";
export const tick=(hours:number)=>new Date(Date.parse(T0)+hours*3600000).toISOString();
/** Explicit synthetic test fixture; never used in production or public results. */
export function officialEvidence(at=T0,key="evidence-fixture"):Evidence{
 return {id:key,url:"https://workspace.fixture.example.org/fixture",title:"Synthetic official-source fixture",sourceType:"official_organizer",retrievedAt:at,
 claim:"ticket_status",excerpt:"Fixture, not a real event.",limitations:"Test only."};
}
export function eventFixture(opts:{id?:string;at?:string;status?:TicketStatus;price?:number;venue?:string;sourceType?:Evidence["sourceType"]}={}):Event{
 const eventId=opts.id??"event-fixture",at=opts.at??T0;
 const e={...officialEvidence(at,eventId+"-evidence"),sourceType:opts.sourceType??"official_organizer",claim:"ticket_offer"};
 const status={...e,id:eventId+"-status",claim:"ticket_status"};
 const evidence=opts.status&&opts.status!=="UNKNOWN"?[e,status]:[e];
 return {id:eventId,title:"Synthetic "+eventId,category:"education",organizer:"Fixture organizer",startsAt:tick(48),endsAt:tick(50),timezone:"Asia/Ho_Chi_Minh",
 city:"Hà Nội",country:"VN",venue:opts.venue??"Fixture venue",officialUrl:e.url,evidence,accessibility:{status:"unknown",details:null,evidenceIds:[]},
 offers:[{id:"offer-fixture",category:"General",seatingType:"unknown",priceMin:opts.price??50000,priceMax:opts.price??50000,currency:"VND",status:opts.status??"ON_SALE_UNVERIFIED",bookingUrl:e.url,checkedAt:at,evidenceIds:evidence.map(v=>v.id)}]};
}
export async function addSession(db:WorkspaceDb,owner:string,now=T0){
 await db.query(sql("INSERT INTO workspace_sessions(id,created_at,expires_at) VALUES(?,?,?)",owner,now,tick(24*30)));
}
