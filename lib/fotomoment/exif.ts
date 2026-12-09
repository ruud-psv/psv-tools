/**
 * Leest het opnamemoment uit een JPEG (EXIF `DateTimeOriginal` plus
 * `SubSecTimeOriginal`), zonder bibliotheek. Alleen bedoeld om foto's op
 * volgorde te leggen: de tijd komt terug als milliseconden "alsof het UTC is",
 * want de tijdzone van de camera maakt voor de volgorde niet uit.
 *
 * Werkt op de eerste ~128 kB van het bestand; daar staat EXIF altijd.
 */

const DATETIME_ORIGINAL = 0x9003;
const SUBSEC_ORIGINAL = 0x9291;
const DATETIME = 0x0132;
const EXIF_IFD = 0x8769;

export function leesOpnametijd(buffer: ArrayBuffer): number | null {
  const view = new DataView(buffer);
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null;

  let pos = 2;
  while (pos + 4 <= view.byteLength) {
    if (view.getUint8(pos) !== 0xff) return null;
    const marker = view.getUint8(pos + 1);
    // Begin van de beelddata: geen EXIF meer te verwachten.
    if (marker === 0xda || marker === 0xd9) return null;
    const lengte = view.getUint16(pos + 2);
    if (marker === 0xe1 && pos + 10 <= view.byteLength && tekstOp(view, pos + 4, 6) === "Exif\0\0") {
      return leesTiff(view, pos + 10, Math.min(view.byteLength, pos + 2 + lengte));
    }
    pos += 2 + lengte;
  }
  return null;
}

function tekstOp(view: DataView, start: number, lengte: number): string {
  let s = "";
  for (let i = 0; i < lengte && start + i < view.byteLength; i++) s += String.fromCharCode(view.getUint8(start + i));
  return s;
}

function leesTiff(view: DataView, tiff: number, einde: number): number | null {
  if (tiff + 8 > einde) return null;
  const orde = view.getUint16(tiff);
  const le = orde === 0x4949;
  if (!le && orde !== 0x4d4d) return null;

  const u16 = (p: number) => view.getUint16(p, le);
  const u32 = (p: number) => view.getUint32(p, le);

  /** Alle tags van een IFD als { tag → waarde-offset/tekst }. */
  function ifd(offset: number): Map<number, { type: number; aantal: number; waarde: number }> {
    const tags = new Map<number, { type: number; aantal: number; waarde: number }>();
    const start = tiff + offset;
    if (start + 2 > einde) return tags;
    const n = u16(start);
    for (let i = 0; i < n; i++) {
      const p = start + 2 + i * 12;
      if (p + 12 > einde) break;
      tags.set(u16(p), { type: u16(p + 2), aantal: u32(p + 4), waarde: p + 8 });
    }
    return tags;
  }

  function ascii(tag: { type: number; aantal: number; waarde: number } | undefined): string | null {
    if (!tag || tag.type !== 2) return null;
    const plek = tag.aantal <= 4 ? tag.waarde : tiff + u32(tag.waarde);
    if (plek + tag.aantal > einde) return null;
    return tekstOp(view, plek, tag.aantal).replace(/\0+$/, "").trim();
  }

  const ifd0 = ifd(u32(tiff + 4));
  const exifPointer = ifd0.get(EXIF_IFD);
  const exif = exifPointer ? ifd(u32(exifPointer.waarde)) : new Map();

  const tekst = ascii(exif.get(DATETIME_ORIGINAL)) ?? ascii(ifd0.get(DATETIME));
  const m = tekst && /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(tekst);
  if (!m) return null;
  const [, j, mnd, d, u, min, s] = m.map(Number);
  let ms = Date.UTC(j, mnd - 1, d, u, min, s);
  if (Number.isNaN(ms)) return null;

  const sub = ascii(exif.get(SUBSEC_ORIGINAL));
  if (sub && /^\d+$/.test(sub)) ms += Math.round(Number(`0.${sub}`) * 1000);
  return ms;
}
