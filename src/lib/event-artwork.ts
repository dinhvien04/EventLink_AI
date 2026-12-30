import type { Event } from "../contracts/eventlink.ts";

// Local editorial illustrations only. Never treat a listing or evidence URL as artwork.
export function eventArtwork(event: Pick<Event, "title" | "category">): string {
  const title = event.title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("đ", "d");
  if (/phao hoa|firework|countdown|giao thua/.test(title))
    return "/v4/fireworks.webp";
  if (/am thuc|food|mon ngon/.test(title)) return "/v4/food.webp";
  if (
    /piano|duong cam|hoa tau|symphony|giao huong|classical|thinh phong|violin/.test(
      title,
    )
  )
    return "/v4/piano.webp";
  if (/xiec|circus|kich|san khau|theat(er|re)|ballet|roi nuoc/.test(title))
    return "/v4/theater.webp";
  if (/marathon|chay bo|duong chay|trail run/.test(title))
    return "/v4/run.webp";
  if (/den long|lantern|hoi an|hoa dang/.test(title))
    return "/v4/lanterns.webp";
  if (/le hoi|mua lan|hoi xuan/.test(title)) return "/v4/festival.webp";
  switch (event.category) {
    case "concert":
    case "esports":
      return "/v4/concert.webp";
    case "sports":
      return "/v4/run.webp";
    case "culture":
    case "exhibition":
      return "/v4/lanterns.webp";
    default:
      return "/v4/theater.webp";
  }
}
