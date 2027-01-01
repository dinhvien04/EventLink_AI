// Shared by SQL catalog queries and client-side checks on assistant results.
export function foldCatalog(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
}

const cityAliases = [
  ["ha noi", "hanoi"],
  ["ho chi minh", "hcm", "hcmc", "tphcm", "sai gon", "saigon"],
  ["da nang", "danang"], ["hai phong", "haiphong"], ["da lat", "dalat"],
  ["quy nhon"], ["quang ngai"], ["can tho"], ["hue", "thua thien hue"], ["nha trang"],
  ["vung tau"], ["bien hoa"], ["buon ma thuot"], ["ha long"],
];

// Expand the requested province only. An event labelled with just a
// province cannot be assigned to a specific locality inside it.
// docs/data/research/nationwide-research-2026-12-29/province-map.json. Legacy names
// stay specific when requested. Only the current parent expands to them.
export const provinceNames = [
  ["Hà Nội"],
  ["Hải Phòng", "Hải Dương"],
  ["Quảng Ninh"],
  ["Bắc Ninh", "Bắc Giang"],
  ["Hưng Yên", "Thái Bình"],
  ["Ninh Bình", "Nam Định", "Hà Nam"],
  ["Phú Thọ", "Vĩnh Phúc", "Hòa Bình"],
  ["Thái Nguyên", "Bắc Kạn"],
  ["Lạng Sơn"],
  ["Cao Bằng"],
  ["Tuyên Quang", "Hà Giang"],
  ["Lào Cai", "Yên Bái"],
  ["Lai Châu"],
  ["Điện Biên"],
  ["Sơn La"],
  ["Thanh Hóa"],
  ["Nghệ An"],
  ["Hà Tĩnh"],
  ["Quảng Trị", "Quảng Bình"],
  ["Huế", "Thừa Thiên Huế"],
  ["Đà Nẵng", "Quảng Nam"],
  ["Quảng Ngãi", "Kon Tum"],
  ["Gia Lai", "Bình Định"],
  ["Đắk Lắk", "Phú Yên"],
  ["Khánh Hòa", "Ninh Thuận"],
  ["Lâm Đồng", "Đắk Nông", "Bình Thuận"],
  ["Hồ Chí Minh", "Bình Dương", "Bà Rịa - Vũng Tàu"],
  ["Đồng Nai", "Bình Phước"],
  ["Tây Ninh", "Long An"],
  ["Đồng Tháp", "Tiền Giang"],
  ["Vĩnh Long", "Bến Tre", "Trà Vinh"],
  ["Cần Thơ", "Hậu Giang", "Sóc Trăng"],
  ["An Giang", "Kiên Giang"],
  ["Cà Mau", "Bạc Liêu"],
];
const provinceLocalities = new Map<string, string[]>([
  ["lam dong", ["da lat", "dalat", "phan thiet"]],
  ["binh thuan", ["phan thiet"]],
  ["khanh hoa", ["nha trang"]],
  ["dong nai", ["bien hoa"]],
  ["quang nam", ["hoi an"]],
  ["da nang", ["hoi an"]],
  ["an giang", ["phu quoc"]],
  ["kien giang", ["phu quoc"]],
  ["binh dinh", ["quy nhon"]],
  ["gia lai", ["quy nhon", "pleiku"]],
  ["ho chi minh", ["ba ria", "vung tau"]],
  ["ba ria vung tau", ["ba ria", "vung tau"]],
  ["quang ninh", ["ha long", "tuan chau", "ao tien", "van don", "mong cai"]],
  ["dien bien", ["dien bien phu", "muong phang"]],
  ["lang son", ["dinh lap"]],
  ["dak lak", ["buon ma thuot"]],
]);

const vietnamNames = new Set(provinceNames.flat().map(foldCatalog));
for (const [parent, ...legacy] of provinceNames) {
  const key = foldCatalog(parent);
  if (legacy.length) provinceLocalities.set(key, [...(provinceLocalities.get(key) ?? []), ...legacy.map(foldCatalog)]);
}

function cityNames(value: string) {
  const key = foldCatalog(value).replace(/^(?:thanh pho|tp) /, "").replace(/ city$/, "");
  return cityAliases.find(group => group.includes(key));
}

// Keyword parsing uses only equivalent names, never province expansion.
export function cities(value: string) {
  const names = cityNames(value) ?? [];
  return [...new Set([foldCatalog(value), ...names.flatMap(name =>
    [name, "tp " + name, "thanh pho " + name, name + " city"])])];
}

export function catalogLocation(city: string) {
  const normalized = foldCatalog(city);
  const key = cityNames(city)?.[0] ?? normalized.replace(/^tinh /, "");
  const localities = provinceLocalities.get(key);
  return {
    aliases: [...new Set([...cities(city), key, ...(localities ?? [])])],
    vietnamOnly: Boolean(vietnamNames.has(key) || cityNames(city) || localities || normalized !== key),
  };
}

export function matchesCatalogLocation(query: string, city: string | null, country: string | null) {
  if (!city || !foldCatalog(query)) return false;
  const { aliases, vietnamOnly } = catalogLocation(query);
  if (vietnamOnly && country != null && !["vn", "viet nam", "vietnam"].includes(foldCatalog(country))) {
    return false;
  }
  return aliases.includes(foldCatalog(city));
}
