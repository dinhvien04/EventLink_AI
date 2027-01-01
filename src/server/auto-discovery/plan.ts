import type { SearchQuery } from "../search/types.ts";

/** Asia/Ho_Chi_Minh is UTC+07 throughout the year. No host-local timezone. */
export const AUTO_DISCOVERY_CRON_UTC = "0 23 * * *";
export interface DiscoveryTask { day: string; key: string; query: SearchQuery; expiresAt: string }
const DAY = 86_400_000;
const cityPairs = [
  ["Hà Nội Bắc Ninh Hưng Yên","Hải Phòng Quảng Ninh Ninh Bình"],
  ["Đà Nẵng Hội An Huế Quảng Trị","Quảng Ngãi Gia Lai Quy Nhơn"],
  ["TP. Hồ Chí Minh Vũng Tàu","Cần Thơ Đồng Tháp Vĩnh Long"],
  ["Lào Cai Điện Biên Lai Châu","Thái Nguyên Tuyên Quang Phú Thọ"],
  ["Nghệ An Thanh Hóa Hà Tĩnh","Lạng Sơn Cao Bằng Sơn La"],
  ["Đắk Lắk Buôn Ma Thuột","Khánh Hòa Nha Trang Lâm Đồng Đà Lạt Phan Thiết"],
  ["Đồng Nai Tây Ninh Biên Hòa","An Giang Cà Mau Phú Quốc"],
] as const;

export function vietnamSchedule(now: string): {day:string; due:boolean; startsAt:string; expiresAt:string} {
  if (!Number.isFinite(Date.parse(now))) throw new Error("INVALID_SCHEDULER_CLOCK");
  const local = new Date(Date.parse(now)+7*3600_000);
  const day = local.toISOString().slice(0,10);
  const starts = Date.parse(day+"T06:00:00+07:00");
  return {day,due:Date.parse(now)>=starts,startsAt:new Date(starts).toISOString(),expiresAt:new Date(starts+DAY).toISOString()};
}

/** Eight deterministic, bounded Vietnamese/English shards. National and regional
 * queries every day, rotating city clusters supplement coverage. No guarantee
 * of exhaustive geographic/event coverage from a web index. */
export function discoveryPlan(day:string): DiscoveryTask[] {
  const at=Date.parse(day+"T00:00:00Z");
  if(!Number.isFinite(at)||new Date(at).toISOString().slice(0,10)!==day)throw new Error("INVALID_SCHEDULE_DAY");
  const cities=cityPairs[(Math.floor(at/DAY)%cityPairs.length+cityPairs.length)%cityPairs.length];
  const flip=Math.floor(at/(7*DAY))%2!==0;
  const expiresAt=new Date(Date.parse(day+"T06:00:00+07:00")+2*DAY).toISOString();
  const local=new Date(at);
  const months=[0,1].map(i=>new Date(Date.UTC(local.getUTCFullYear(),local.getUTCMonth()+i,1)).toISOString().slice(0,7).split("-").reverse().join("/")).join(" ");
  const concert="concert âm nhạc liveshow music festival lịch diễn upcoming";
  const seasonal=[0,1,11].includes(local.getUTCMonth())?"countdown Tết":"lễ hội";
  const events="workshop hội thảo AI công nghệ triển lãm nghệ thuật thể thao marathon esports";
  const shards=[
    ["vn-concert", "Việt Nam Vietnam "+concert],
    ["vn-events","Việt Nam Vietnam "+events],
    ["north","miền Bắc Hà Nội Hải Phòng "+concert+" sự kiện"],
    ["central","miền Trung Tây Nguyên Đà Nẵng Huế "+concert+" "+events],
    ["south","miền Nam TP Hồ Chí Minh đồng bằng sông Cửu Long "+concert+" "+events],
    ["city-concert",cities[flip?1:0]+" "+concert],
    ["city-events",cities[flip?0:1]+" "+events],
    ["vn-community","Việt Nam lễ hội giáo dục hội chợ việc làm cộng đồng miễn phí "+seasonal],
  ];
  return shards.map(([key,query])=>({day,key,expiresAt,query:{query:query+" "+months,locale:"vi",country:"VN",limit:10}}));
}
