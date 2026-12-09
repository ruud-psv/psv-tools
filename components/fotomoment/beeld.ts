/**
 * Beeldwerk in de browser voor het koppelen: opnametijd lezen, QR-code zoeken,
 * de code van het kaartje lezen (OCR, zie ./ocr), een thumbnail maken en de
 * foto verkleinen voor de upload. Zo gaan de
 * originele bestanden (vaak 10 MB of meer) nooit over de lijn.
 */

import jsQR from "jsqr";
import { normaliseerCode } from "@/lib/fotomoment/code";
import { leesOpnametijd } from "@/lib/fotomoment/exif";
import type { GelezenCode, QrHoeken } from "@/lib/fotomoment/ocr";
import { leesCodevak } from "./ocr";

export interface Gelezen {
  tijd: number | null;
  /** Code uit de QR-code, alleen als die in de lijst van het event staat. */
  qr: string | null;
  /** Er staat een QR-code op zonder (bekende) code: een kaartje. */
  kaartjeQr: boolean;
  ocr: GelezenCode | null;
  /** Uitsnede van het codevak, om de gelezen code te controleren. */
  vak: string | null;
  ocrMislukt: boolean;
  thumb: string;
  breedte: number;
  hoogte: number;
}

/** Lange kant bij het zoeken naar een QR-code: groot genoeg voor een kaartje dat iemand voor zich houdt. */
const SCAN_ZIJDE = 1600;
const THUMB_ZIJDE = 360;
/** Lange kant van de foto die online komt; ruim genoeg om af te drukken op 10×15. */
export const UPLOAD_ZIJDE = 2560;
const UPLOAD_KWALITEIT = 0.88;

function canvas(b: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = b;
  c.height = h;
  return c;
}

function schaal(b: number, h: number, max: number) {
  const f = Math.min(1, max / Math.max(b, h));
  return { b: Math.round(b * f), h: Math.round(h * f) };
}

function alsBlob(c: HTMLCanvasElement, kwaliteit: number): Promise<Blob> {
  return new Promise((klaar, mis) =>
    c.toBlob((b) => (b ? klaar(b) : mis(new Error("Kon het beeld niet maken."))), "image/jpeg", kwaliteit)
  );
}

/**
 * Zoekt een QR-code in een uitsnede van het beeld (sx, sy, sb, sh als
 * fractie). Geeft de tekst en de hoeken in pixels van de hele foto.
 */
function zoekQr(bitmap: ImageBitmap, sx: number, sy: number, sb: number, sh: number): { tekst: string; hoeken: QrHoeken } | null {
  const bronB = bitmap.width * sb;
  const bronH = bitmap.height * sh;
  const { b, h } = schaal(bronB, bronH, SCAN_ZIJDE);
  const c = canvas(b, h);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(bitmap, bitmap.width * sx, bitmap.height * sy, bronB, bronH, 0, 0, b, h);
  const data = ctx.getImageData(0, 0, b, h);
  const gevonden = jsQR(data.data, b, h, { inversionAttempts: "attemptBoth" });
  if (!gevonden) return null;
  const f = bronB / b;
  const terug = (p: { x: number; y: number }) => ({ x: bitmap.width * sx + p.x * f, y: bitmap.height * sy + p.y * f });
  const l = gevonden.location;
  return {
    tekst: gevonden.data,
    hoeken: { linksBoven: terug(l.topLeftCorner), rechtsBoven: terug(l.topRightCorner), linksOnder: terug(l.bottomLeftCorner) },
  };
}

/**
 * Leest één foto. `codes` zijn de codes van het event: een QR-code met een
 * van die codes is genoeg; een andere QR-code (zoals een algemene link op
 * het kaartje) maakt de foto een kaartje, en dan lezen we de code met OCR.
 */
export async function leesFoto(bestand: File, codes: readonly string[], geldig: ReadonlySet<string>): Promise<Gelezen> {
  const tijd = leesOpnametijd(await bestand.slice(0, 256 * 1024).arrayBuffer());
  const bitmap = await createImageBitmap(bestand);
  try {
    // Eerst het hele beeld; lukt dat niet, dan het midden op hogere resolutie
    // (een klein kaartje in een grote foto).
    const gevonden = zoekQr(bitmap, 0, 0, 1, 1) ?? zoekQr(bitmap, 0.2, 0.15, 0.6, 0.7);
    const uitQr = gevonden ? normaliseerCode(gevonden.tekst) : null;
    const qr = uitQr && geldig.has(uitQr) ? uitQr : null;
    let kaartjeQr = false;
    let ocr: GelezenCode | null = null;
    let vak: string | null = null;
    let ocrMislukt = false;
    if (gevonden && !qr) {
      kaartjeQr = true;
      ({ ocr, vak, ocrMislukt } = await leesCodevak(bitmap, gevonden.hoeken, codes));
    }

    const { b, h } = schaal(bitmap.width, bitmap.height, THUMB_ZIJDE);
    const c = canvas(b, h);
    c.getContext("2d")?.drawImage(bitmap, 0, 0, b, h);
    const thumb = URL.createObjectURL(await alsBlob(c, 0.75));
    return { tijd, qr, kaartjeQr, ocr, vak, ocrMislukt, thumb, breedte: bitmap.width, hoogte: bitmap.height };
  } finally {
    bitmap.close();
  }
}

/** Verkleint en hercodeert als JPEG: daarmee is ook alle metadata (GPS, camera) eraf. */
export async function maakUpload(bestand: File): Promise<{ blob: Blob; breedte: number; hoogte: number }> {
  const bitmap = await createImageBitmap(bestand);
  try {
    const { b, h } = schaal(bitmap.width, bitmap.height, UPLOAD_ZIJDE);
    const c = canvas(b, h);
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("Kon de foto niet verkleinen.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, b, h);
    return { blob: await alsBlob(c, UPLOAD_KWALITEIT), breedte: b, hoogte: h };
  } finally {
    bitmap.close();
  }
}

/** Voert taken uit met een maximum tegelijk, in volgorde van de lijst. */
export async function tegelijk<T>(items: T[], aantal: number, taak: (item: T, index: number) => Promise<void>): Promise<void> {
  let volgende = 0;
  async function werker() {
    while (volgende < items.length) {
      const i = volgende++;
      await taak(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(aantal, items.length) }, werker));
}
