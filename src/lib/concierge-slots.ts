// Read surface forms, never infer a province from an abbreviated development.
export function oceanPark(q: string) {
  const zone =
    /\b(?:vinhomes?\s*)?(?:ocp|ocean\s*park)\s*(?:so |khu |phan khu )?(iii|ii|i|mot|hai|ba|[123])\b/.exec(
      q,
    )?.[1];
  if (!zone) return;
  const n =
    ({ i: 1, ii: 2, iii: 3, mot: 1, hai: 2, ba: 3 } as Record<string, number>)[
      zone
    ] ?? zone;
  return "Ocean Park " + n;
}

export function calendarDays(text: string) {
  const times = [
    ...text.matchAll(
      /\b(?:(\d{1,2})[./-](\d{1,2})[./-](\d{4})|(\d{4})-(\d{2})-(\d{2}))\b/g,
    ),
  ];
  if (!times.length) return;
  const days = times.map(([, d, m, y, iso, month, day]) =>
    iso
      ? [iso, month, day].join("-")
      : [y, m.padStart(2, "0"), d.padStart(2, "0")].join("-"),
  );
  if (
    days.length > 2 ||
    days.some(
      (s) =>
        !Number.isFinite(Date.parse(s)) ||
        new Date(s).toISOString().slice(0, 10) !== s,
    ) ||
    days[0] > days.at(-1)!
  )
    return null;
  return [days[0], days.at(-1)!];
}

export function venueMention(q: string, parking: boolean) {
  const zone = oceanPark(q);
  if (zone) return zone.toLowerCase();
  if (/\bmy dinh\b/.test(q)) return "my dinh";
  const preposition = parking
    ? "gan|near|closer to|o|tai"
    : "gan|near|closer to";
  const name = new RegExp(
    "\\b(?:" +
      preposition +
      ") (.{1,65}?)(?= (?:hon|a|nhe|ngay|toi nay|hom nay|tuan|cuoi tuan|co|gui xe|duoi|gia|mien phi|cho|\\d+)\\b|$)",
  ).exec(q)?.[1];
  if (name && !/^(cho )?(tao|minh|toi|t|day)$/.test(name)) return name;
}

export function parkingSubject(q: string, waiting: boolean) {
  const title =
    /\b(?:concert|live show|show|dem nhac|su kien|chuong trinh) (.+?)(?= (?:o|tai|ngay|co|gui xe|do xe|bai xe|luc|\d{1,2} \d{1,2} \d{4})\b|$)/.exec(
      q,
    )?.[1];
  if (title && !/^(nay|do|nao|o |tai |co |ngay )/.test(title))
    return title.slice(0, 100);
  if (waiting && !/^\d|^(ngay|o |tai |hom nay|mai |toi nay)/.test(q))
    return q.split(/ (?:ngay|tai|o|\d{1,2} \d{1,2} \d{4})\b/)[0].slice(0, 100);
}

export function artistMention(q: string) {
  const name =
    /\b(?:ca si|nghe si|artist|ban nhac|nhom nhac) (.{1,60}?)(?= (?:o|tai|gan|ngay|toi|hom|tuan|cuoi|co|duoi|mien|cho|ve|gia|nhe)\b|$)/.exec(
      q,
    )?.[1];
  return name && !/^(nao|nay|do|gi)$/.test(name) ? name : undefined;
}
export function ticketMention(q: string) {
  if (/\b(vip|ga|general admission)\b/.test(q))
    return /\bvip\b/.test(q) ? "vip" : "ga";
  if (/\b(ve dung|khu dung|dung quay|standing)\b/.test(q)) return "standing";
  if (/\b(ve ngoi|ghe ngoi|khu ngoi|seated)\b/.test(q)) return "seated";
}
