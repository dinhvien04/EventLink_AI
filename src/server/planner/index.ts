import type { Evidence, EvidenceBasis, PlanItem, PlannerResponse, TravelMode } from "../../contracts/eventlink.ts";
import type { WorkspaceDb } from "../db/client.ts";
import { getTrustedCatalogEvent, alternativeEventIds } from "../db/catalog.ts";
import type { CatalogEvent } from "../db/catalog.ts";
import { array,bad,currency,id,moneyToMinor,minorToMoney,nullableInt,obj,string,MAX_MINUTES,nowIso,afterMs } from "../db/validation.ts";

const MODES:TravelMode[]=["walking","bicycle","public_transport","motorbike","car","other"];
const norm=(s:string)=>s.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().replace(/đ/g,"d");
const ticketLabel=(s:string)=>/\b(ticket|registration|admission|ve|dang ky)\b/.test(norm(s));
const travelLabel=(s:string)=>/\b(travel|transport|bus|train|metro|taxi|parking|di chuyen|di lai|khu hoi|xe buyt|xe may|gui xe|tau|xang)\b/.test(norm(s));
type ParsedCost={label:string;minor:number|null;basis:EvidenceBasis;evidenceIds:string[]};
type Alternative={eventId:string;title:string;officialUrl:string|null;ticketUpperBound:number;estimatedTotal:number|null;travelMinutes:number|null;
 budgetFit:"estimated_within_budget"|"ticket_only_within_budget";ticketStatus:string;evidenceIds:string[];caveat:string};

function selectedOffer(event:CatalogEvent|null,offerId:string|null,c:string){
 if(!event)return null;
 const candidates=event.offers.filter(o=>(offerId===null||o.id===offerId)&&(o.currency===c||(o.currency===null&&o.priceMin===0&&o.priceMax===0))&&o.priceSourceAvailable&&
    o.lastObservedStatus!=="SOLD_OUT"&&o.lastObservedStatus!=="CLOSED_OR_ENDED"&&
    o.priceMax!==null);
 // Do not silently pick a ticket category when several exist.
 if(candidates.length!==1)return null;return candidates[0];
}
function knownTicketMinor(event:CatalogEvent|null,offerId:string|null,c:string):{minor:number;evidenceIds:string[];label:string}|null{
 const offer=selectedOffer(event,offerId,c);
 if(!offer||offer.priceMax===null)return null;
 const amount=moneyToMinor(offer.priceMax,c,"ticket price");
 if(amount===null)return null;
 return {minor:amount,evidenceIds:offer.evidenceIds,label:offer.category};
}
function moneyItem(item:ParsedCost,c:string):PlanItem{
 return {label:item.label,amount:minorToMoney(item.minor,c),basis:item.basis,evidenceIds:item.evidenceIds};
}
/** Pure arithmetic plus optional trusted catalog. No Maps, search, AI or remote fare calls. */
export async function planEventTrip(input:unknown,db:WorkspaceDb|null=null,now=nowIso()):Promise<PlannerResponse & {alternatives:Alternative[];budgetStatus:"within_budget"|"over_budget"|"unknown";itinerary:{travelMode:TravelMode;destination:string|null;startsAt:string|null;endsAt:string|null;travelMinutes:number|null;timeBasis:"user_provided"|"unknown"}}>{
 const x=obj(input),c=currency(x.currency);
 const budget=moneyToMinor(x.budget,c,"budget");
 const travelMode=string(x.travelMode,"travelMode") as TravelMode;
 if(!MODES.includes(travelMode))return bad("Invalid travelMode.");
 const travelMinutes=nullableInt(x.travelMinutes,"travelMinutes",MAX_MINUTES);
 const eventId=x.eventId==null?null:id(x.eventId,"eventId");
 const offerId=x.offerId==null?null:id(x.offerId,"offerId");
 if(offerId&&!eventId)return bad("offerId requires eventId.");
 const vi=x.locale==="vi";
 if(x.locale!==undefined&&!["vi","en"].includes(String(x.locale)))return bad("Invalid locale.");
 const l=(en:string,vn:string)=>vi?vn:en;
 const constraints=array(x.accessConstraints??[],"accessConstraints",10).map(v=>string(v,"access constraint",200));
 const costs:ParsedCost[]=array(x.costs,"costs",16).map(v=>{
   const a=obj(v,"cost");
   const label=string(a.label,"cost label",120),minor=moneyToMinor(a.amount,c,"cost amount");
   const basis=a.basis;
   if(basis!=="user_recorded"&&basis!=="unknown"&&basis!=="estimated")return bad("Client cost basis must be user_recorded, estimated or unknown.");
   if((minor!==null&&basis==="unknown")||(minor===null&&basis!=="unknown"))return bad("Unknown costs require null amounts and unknown basis.");
   if(a.evidenceIds!==undefined&&array(a.evidenceIds,"evidenceIds",12).length)return bad("Client cost evidence cannot be asserted as verified.");
   return {label,minor,basis,evidenceIds:[]};
 });
 if(new Set(costs.map(a=>norm(a.label))).size!==costs.length)return bad("Duplicate cost labels.");
 const warnings:string[]=[l("Travel cost and time are user-provided, not live fares, routes or traffic. User-entered amounts are planning inputs, not proof of actual spending.","Chi phí và thời gian di chuyển do người dùng cung cấp, không phải giá vé xe, tuyến đường hay giao thông trực tiếp. Số tiền nhập vào chưa phải chi tiêu thực tế.")];
 const evidenceMap=new Map<string,Evidence>();
 const collect=(e:CatalogEvent,ids:string[])=>{for(const source of e.evidence)if(ids.includes(source.id))evidenceMap.set(source.id,source);};
 const event=eventId&&db?await getTrustedCatalogEvent(db,eventId,now):null;
 if(eventId&&!event)warnings.push(l("Event is not in the persisted server catalog; ticket prices and event alternatives could not be verified.","Sự kiện chưa có trong dữ liệu lưu máy chủ; không xác minh được giá vé hoặc sự kiện thay thế."));
 if(event&&offerId&&!event.offers.some(o=>o.id===offerId))return bad("Selected offer is not part of the event.");
 const items=costs.slice();
 const ticketRows=items.filter(a=>ticketLabel(a.label));
 const knownTicket=knownTicketMinor(event,offerId,c);
 // Manual ticket estimate is retained as entered; if missing, use a sourced upper bound.
 if(!ticketRows.length||(ticketRows.length===1&&ticketRows[0].minor===null&&knownTicket)){
   if(knownTicket&&event){
     const sourced:ParsedCost={label:l("Ticket (upper bound)","Vé (giá tối đa)"),minor:knownTicket.minor,basis:"verified",evidenceIds:knownTicket.evidenceIds};
     if(ticketRows.length===1)items[items.indexOf(ticketRows[0])]=sourced;else items.unshift(sourced);
     collect(event,knownTicket.evidenceIds);
     warnings.push(l("Ticket estimate uses the published upper price bound; inventory is not certified by a price quote and checkout fees may change.","Dùng giá vé tối đa được công bố; giá vé không xác nhận còn vé và phí thanh toán có thể thay đổi."));
   }else items.unshift({label:l("Ticket / registration","Vé / đăng ký"),minor:null,basis:"unknown",evidenceIds:[]});
 }
 if(!items.some(a=>travelLabel(a.label)))items.push({label:l("Round-trip transport","Di chuyển khứ hồi"),minor:null,basis:"unknown",evidenceIds:[]});
 if(constraints.length){
   if(event?.accessibility.status==="verified"){
     collect(event,event.accessibility.evidenceIds);
     warnings.push(l("Organizer access information is available; verify it against your specific needs before traveling.","Có thông tin tiếp cận từ ban tổ chức; hãy kiểm tra phù hợp nhu cầu trước khi đi."));
   }else warnings.push(l("Accessibility for the requested constraints is unknown. Contact the organizer before traveling.","Chưa xác minh khả năng tiếp cận theo yêu cầu; hãy liên hệ ban tổ chức trước khi đi."));
 }
 if(event?.offers.some(o=>(!offerId||o.id===offerId)&&o.status==="UNKNOWN"))warnings.push(l("Current ticket availability is unknown; reverify registration before traveling.","Chưa rõ tình trạng vé hiện tại; hãy xác minh đăng ký trước khi đi."));
 if(event?.offers.some(o=>(!offerId||o.id===offerId)&&(o.lastObservedStatus==="SOLD_OUT"||o.lastObservedStatus==="CLOSED_OR_ENDED")))
   warnings.push(l("A referenced offer is sold out or closed; a budget does not imply you can attend.","Có loại vé đã hết hoặc đóng; đủ ngân sách không đồng nghĩa có thể tham dự."));
 const unknowns=items.filter(i=>i.minor===null).map(i=>i.label);
 const knownItems=items.filter(i=>i.minor!==null);
 const partialMinor=knownItems.length?knownItems.reduce((sum,i)=>sum+(i.minor??0),0):null;
 const totalMinor=unknowns.length?null:partialMinor;
 const remainingMinor=totalMinor!==null&&budget!==null?budget-totalMinor:null;
 const budgetStatus=budget!==null&&partialMinor!==null&&partialMinor>budget?"over_budget":
    remainingMinor===null?"unknown":remainingMinor>=0?"within_budget":"over_budget";
 if(travelMinutes===null)warnings.push(l("Travel time is unknown.","Chưa biết thời gian đi lại."));
 if(unknowns.length)warnings.push(l("Unknown costs are not counted as zero. The partial total is a lower bound only.","Chi phí chưa biết không được tính bằng 0. Tổng một phần chỉ là mức tối thiểu."));
 if(budgetStatus==="over_budget")warnings.push(l("Known costs already exceed the budget.","Chi phí đã biết vượt ngân sách."));
 const alternatives:Alternative[]=[];
 if(db&&event?.city&&budget!==null){
   // Limit lookups and only propose future, source-backed catalog candidates. No provider calls.
   const reference=event.startsAt&&event.startsAt>now?event.startsAt:now;
   const lower=afterMs(reference,-7*86400000);
   const ids=await alternativeEventIds(db,event.city,event.id,event.category,lower>now?lower:now,afterMs(reference,7*86400000));
   const nonTicket=items.filter(i=>!ticketLabel(i.label));
   const fullyKnownNonTicket=nonTicket.length>0&&nonTicket.every(i=>i.minor!==null);
   const nonTicketTotal=nonTicket.reduce((sum,i)=>sum+(i.minor??0),0);
   for(const alternativeId of ids){
     const alt=await getTrustedCatalogEvent(db,alternativeId,now);
     if(!alt)continue;
     // Offer price range upper bound must be known and sourced. Never rank unknown availability as verified.
     const offer=alt.offers.filter(o=>(o.currency===c||(o.currency===null&&o.priceMin===0&&o.priceMax===0))&&o.priceSourceAvailable&&o.priceMax!==null&&
       !["SOLD_OUT","CLOSED_OR_ENDED"].includes(o.lastObservedStatus)).sort((a,b)=>a.priceMax!-b.priceMax!)[0];
     if(!offer||offer.priceMax===null)continue;
     const price=moneyToMinor(offer.priceMax,c,"alternative price")!;
     if(price>budget)continue;
     const sameVenue=event.venue!==null&&alt.venue!==null&&norm(event.venue)===norm(alt.venue);
     const total=sameVenue&&fullyKnownNonTicket?price+nonTicketTotal:null;
     if(total!==null&&total>budget)continue;
     collect(alt,offer.evidenceIds);
     alternatives.push({eventId:alt.id,title:alt.title,officialUrl:alt.officialUrl,ticketUpperBound:offer.priceMax,
       estimatedTotal:minorToMoney(total,c),travelMinutes:sameVenue?travelMinutes:null,
       budgetFit:total!==null?"estimated_within_budget":"ticket_only_within_budget",ticketStatus:offer.status,
       evidenceIds:offer.evidenceIds,caveat:total!==null?
         l("Assumes the same venue and unchanged user-entered non-ticket expenses; ticket inventory is not guaranteed. Check admission, travel and fees.","Giả định cùng địa điểm và chi phí ngoài vé không đổi; cần kiểm tra đăng ký, di chuyển và phụ phí."):
         l("Ticket fits the budget; travel, fees and suitability are unknown.","Giá vé phù hợp ngân sách; chưa rõ đi lại, phụ phí và mức độ phù hợp.")});
   }
 }
 const formatCurrency=(amount:number)=>new Intl.NumberFormat(vi?"vi-VN":"en",{style:"currency",currency:c}).format(amount);
 const comparisons=alternatives.map(a=>({label:a.estimatedTotal===null?
   `${a.title} — ${l("ticket only","chỉ giá vé")} ${formatCurrency(a.ticketUpperBound)}; ${l("total unknown","chưa rõ tổng chi phí")}`:a.title,
   amount:a.estimatedTotal,travelMinutes:a.travelMinutes,basis:(a.estimatedTotal===null?"unknown":"estimated") as EvidenceBasis}));
 return {id:crypto.randomUUID(),items:items.map(i=>moneyItem(i,c)),total:minorToMoney(totalMinor,c),partialTotal:minorToMoney(partialMinor,c),
   remainingBudget:minorToMoney(remainingMinor,c),currency:c,travelMinutes,unknowns,comparisons,evidence:[...evidenceMap.values()],warnings,alternatives,budgetStatus,itinerary:{travelMode,destination:event?.venue??null,startsAt:event?.startsAt??null,endsAt:event?.endsAt??null,travelMinutes,timeBasis:travelMinutes===null?"unknown":"user_provided"}};
}
export const calculateBudget=planEventTrip;
