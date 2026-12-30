// Shared by SQL catalog queries and client-side checks on assistant results.
export function foldCatalog(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
}

const cityAliases = [
  ["ha noi", "hanoi"],
  ["ho chi minh", "hcm", "hcmc", "tphcm", "sai gon", "saigon"],
  ["da nang", "danang"], ["hai phong", "haiphong"], ["da lat", "dalat"],
  ["quy nhon"], ["quang ngai"], ["can tho"], ["hue"], ["nha trang"],
  ["vung tau"], ["bien hoa"], ["buon ma thuot"], ["ha long"],
];

// Expand the requested province only. An event labelled with just a
// province cannot be assigned to a specific locality inside it.
const provinceLocalities = new Map<string, string[]>([
  ["quang ninh", ["ha long", "tuan chau", "ao tien", "van don", "mong cai"]],
  ["dien bien", ["dien bien phu", "muong phang"]],
  ["lang son", ["dinh lap"]],
  ["dak lak", ["buon ma thuot"]],
]);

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
  const key = normalized.replace(/^tinh /, "");
  const localities = provinceLocalities.get(key);
  return {
    aliases: [...new Set([...cities(city), key, ...(localities ?? [])])],
    vietnamOnly: Boolean(cityNames(city) || localities || normalized !== key),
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
