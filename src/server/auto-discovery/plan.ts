import type { SearchQuery } from "../search/types.ts";

/** Asia/Ho_Chi_Minh is UTC+07 throughout the year. No host-local timezone. */
export const AUTO_DISCOVERY_CRON_UTC = "0 23 * * *";
export interface DiscoveryTask { day: string; key: string; query: SearchQuery; expiresAt: string }
const DAY = 86_400_000;
const cityPairs = [
  ["Hà Nội Hanoi","Hải Phòng Quảng Ninh"],["Đà Nẵng Huế","Quảng Ngãi Quy Nhơn"],
  ["TP Hồ Chí Minh Ho Chi Minh City","Cần Thơ Đồng Tháp"],["Lào Cai Điện Biên","Thái Nguyên Tuyên Quang"],
  ["Nghệ An Thanh Hóa","Hà Tĩnh Quảng Trị"],["Đắk Lắk Gia Lai","Khánh Hòa Lâm Đồng"],
  ["Đồng Nai Tây Ninh","An Giang Cà Mau Vĩnh Long"],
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
  const expiresAt=new Date(Date.parse(day+"T06:00:00+07:00")+2*DAY).toISOString();
  const concert="concert hòa nhạc đêm nhạc liveshow music festival lịch biểu diễn sắp tới upcoming";
  const events="sự kiện workshop hội thảo hội chợ việc làm triển lãm thể thao hoạt động cộng đồng upcoming events";
  const shards=[
    ["vn-concert", "Việt Nam Vietnam "+concert],
    ["vn-events","Việt Nam Vietnam "+events],
    ["north","miền Bắc Hà Nội Hải Phòng "+concert+" sự kiện"],
    ["central","miền Trung Tây Nguyên Đà Nẵng Huế "+concert+" "+events],
    ["south","miền Nam TP Hồ Chí Minh đồng bằng sông Cửu Long "+concert+" "+events],
    ["city-concert",cities[0]+" "+concert],
    ["city-events",cities[1]+" "+events],
    ["vn-community","Việt Nam Vietnam lễ hội văn hóa giáo dục hội chợ việc làm hội thảo sự kiện miễn phí upcoming events"],
  ];
  return shards.map(([key,query])=>({day,key,expiresAt,query:{query,locale:"vi",country:"VN",limit:10}}));
}
