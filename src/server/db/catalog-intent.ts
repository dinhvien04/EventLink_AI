import type { Event, SearchEventsRequest } from "../../contracts/eventlink.ts";
import { cities, foldCatalog, provinceNames } from "../../lib/catalog-location.ts";
import { vietnamDayStart } from "../../lib/event-lifecycle.ts";
import { fresh } from "./catalog.ts";

const locations = [...new Set([...provinceNames.flat(), "Hạ Long","Nha Trang","Đà Lạt","Vũng Tàu","Hội An",
  "Quy Nhơn","Phú Quốc","Biên Hòa","Pleiku","Buôn Ma Thuột","Hanoi","Saigon","Sài Gòn","TP HCM","HCM","HCMC",
  "TPHCM","Haiphong","Danang","Dalat","HN"].map(foldCatalog))].sort((a,b)=>b.length-a.length);
const words = ["concert","countdown","festival","liveshow","workshop","exhibition","standing","stadium"];
// Restricted vocabulary only. Never edit a performer, price, date or arbitrary title.
function corrected(word:string) {
  if(word.length<5 || words.includes(word)) return word;
  const possible=words.filter(target=>{
    if (Math.abs(target.length-word.length)>1) return false;
    let i=0;
    while(i<word.length && word[i]===target[i]) i++;
    if (word.length!==target.length)
      return word.slice(i+Number(word.length>target.length))===target.slice(i+Number(target.length>word.length));
    return word.slice(i+1)===target.slice(i+1) ||
      (word[i]===target[i+1] && word[i+1]===target[i] && word.slice(i+2)===target.slice(i+2));
  });
  return possible.length===1 ? possible[0] : word;
}

const day = (n:number)=>new Date(n+25200000).toISOString().slice(0,10);
export function interpret(input:SearchEventsRequest,now:string) {
  const search={...input};
  if(foldCatalog(search.city??"")==="hn") search.city="Hà Nội";
  const raw=input.keyword??"";
  const plain = {search,standing:false,empty:false,constrained:false};
  if(!raw || /^[“"]/.test(raw)) return plain;
  let empty=false, constrained=false;
  function interval(start:string,end:string){
    constrained=true;
    search.dateFrom=search.dateFrom && search.dateFrom>start ? search.dateFrom : start;
    search.dateTo=search.dateTo && search.dateTo<end ? search.dateTo : end;
    if(search.dateFrom>search.dateTo) empty=true;
  }
  const withoutDate=raw.replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g,(_,d,m,y)=>{
    const date=y+"-"+m.padStart(2,"0")+"-"+d.padStart(2,"0");
    if(!Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date) empty=true;
    interval(date,date);
    return " ";
  });
  let text=foldCatalog(withoutDate).replace(/^([^ ]+)/,corrected);
  if(/\b(cuoi tuan nay|this weekend)\b/.test(text)){
    const today=vietnamDayStart(Date.parse(now));
    const sunday=today+(7-new Date(today+25200000).getUTCDay())%7*86400000;
    interval(day(sunday-86400000),day(sunday));
    text=text.replace(/\b(cuoi tuan nay|this weekend)\b/," ");
  }
  text=text.replace(/\b(mien phi|free entry|free admission|free)\b/g,()=>{
    search.freeOnly=true; constrained=true; return " ";
  });
  text=text.replace(/\b(duoi|under|toi da|khong qua|up to) (\d+) ?(k|nghin|ngan|trieu|vnd|d)?\b/g,(_,op,n,unit)=>{
    const cap=Number(n)*(unit==="trieu"?1000000:["k","nghin","ngan"].includes(unit)?1000:1)-
      Number(op==="duoi"||op==="under");
    if(!Number.isSafeInteger(cap)||cap<0||cap>1e9) empty=true;
    search.maxBudget=Math.min(cap,search.maxBudget??Infinity);
    constrained=true;return " ";
  });
  const standing=/\b(ve dung|khu dung|standing tickets?|standing)\b/.test(text);
  if(standing) text=text.replace(/\b(ve dung|khu dung|standing tickets?|standing)\b/g," ");
  text=text.replace(/^su kien\b/,"").replace(/\b(?:san van dong|svd|stadium) (?=my dinh\b)/,"")
    .replace(/ +/g," ").trim();
  // Preserve significant words in titles such as "Lost In Hanoi".
  if (!search.city && !/\b(?:In|At) /.test(raw)) {
    const city=locations.find(c=>text===c || text.endsWith(" "+c));
    if(city){
      search.city=city==="hn"?"Hà Nội":city;
      text=text.slice(0,-city.length).trim().replace(/(?:^| )(?:in|tai|o|at)$/,"").trim();
      constrained=true;
    }
  }
  if(search.city && /^concerts? hn$/.test(text) && cities(search.city).includes("ha noi")) text="concert";
  const kind=/^(trien lam|exhibition|liveshow|live show|nhac hoi|show ca nhac)(?: |$)/.exec(text);
  if(kind){
    const category=/^(trien lam|exhibition)/.test(kind[1])?"exhibition":"concert";
    if(search.categories?.length && !search.categories.includes(category)) empty=true;
    search.categories=[category];
    text=text.slice(kind[0].length);
    constrained=true;
  }
  if(!text && !standing && !constrained) return plain;
  if (/^(concerts?|dem nhac|hoa nhac)( |$)/.test(text) && search.categories?.length &&
      !search.categories.includes("concert")) empty=true;
  // Keep the original spelling when the existing title parser needs case information.
  search.keyword=text===foldCatalog(raw) ? raw : text || undefined;
  return {search,standing,empty,constrained:constrained||standing};
}

export function standingOffers(event:Event,search:SearchEventsRequest,now:string) {
  return event.offers.filter(o=>o.seatingType==="standing" &&
    (!search.freeOnly || (o.priceMin===0 && o.priceMax===0)) &&
    (search.maxBudget===undefined || (o.priceMax!==null && o.priceMax<=search.maxBudget &&
      (o.currency==="VND"||o.priceMax===0))) &&
    event.evidence.some(e=>o.evidenceIds.includes(e.id) && e.claim==="ticket_offer" &&
      (e.sourceType==="official_organizer"||e.sourceType==="authorized_seller") &&
      fresh(e.retrievedAt,now) && e.url.startsWith("https://") &&
      /\b(standing|khu dung|ve dung)\b/.test(foldCatalog(e.excerpt??""))));
}
