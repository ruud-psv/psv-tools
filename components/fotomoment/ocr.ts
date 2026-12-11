/**
 * Tekstherkenning in de browser: de code van een kaartje lezen. De foto's
 * gaan hiervoor nergens heen; Tesseract draait in een web worker en zijn
 * bestanden komen van PSV Tools zelf (`public/ocr`, zie
 * scripts/kopieer-ocr.mjs).
 *
 * Werkwijze: de QR-code op het kaartje geeft de plek, grootte en draaiing
 * van het kaartje. Daarmee knippen we het witte codevak recht uit
 * (`CODEVAK`), maken het zwart-op-wit en laten de OCR het lezen. Wat die
 * leest, vergelijken we met de codes van het event (`zoekCode`).
 */

import type { Worker } from "tesseract.js";
import { CODEVAK, codevakBeeld, keerOm, vakMaat, vakNaarFoto, zoekCode, type GelezenCode, type GrijsBeeld, type QrHoeken } from "@/lib/fotomoment/ocr";

const TEKENS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

let werker: Promise<Worker> | null = null;

function geefWerker(): Promise<Worker> {
  werker ??= (async () => {
    const { createWorker, OEM, PSM } = await import("tesseract.js");
    const basis = new URL("/ocr/", window.location.origin).href;
    const w = await createWorker("eng", OEM.LSTM_ONLY, {
      workerPath: `${basis}worker.min.js`,
      corePath: basis,
      langPath: basis.replace(/\/$/, ""),
      gzip: true,
      workerBlobURL: false,
    });
    await w.setParameters({
      tessedit_pageseg_mode: PSM.SPARSE_TEXT,
      tessedit_char_whitelist: TEKENS,
      user_defined_dpi: "300",
    });
    return w;
  })();
  // Mislukt het laden, dan de volgende keer opnieuw proberen.
  werker.catch(() => {
    werker = null;
  });
  return werker;
}

/** Ruimt de worker op (bij het verlaten van de pagina). */
export async function stopOcr(): Promise<void> {
  const w = werker;
  werker = null;
  if (w) await (await w.catch(() => null))?.terminate();
}

function naarGrijs(rgba: Uint8ClampedArray, b: number, h: number): GrijsBeeld {
  const data = new Uint8Array(b * h);
  for (let i = 0, j = 0; j < data.length; i += 4, j++) {
    data[j] = Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]);
  }
  return { data, b, h };
}

function grijsNaarCanvas(g: GrijsBeeld): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = g.b;
  c.height = g.h;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  const img = ctx.createImageData(g.b, g.h);
  for (let j = 0, i = 0; j < g.data.length; j++, i += 4) {
    img.data[i] = img.data[i + 1] = img.data[i + 2] = g.data[j];
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export interface Codevak {
  /** De gelezen code, of `null` als de OCR niets bruikbaars las. */
  ocr: GelezenCode | null;
  /** Rechtgezette uitsnede van het codevak (object-URL), om te controleren. */
  vak: string | null;
  /** De tekstherkenning kon niet starten. */
  ocrMislukt: boolean;
}

/**
 * Leest het codevak van een kaartje. `hoeken` zijn de hoeken van de
 * QR-code in pixels van `bitmap`.
 */
export async function leesCodevak(bitmap: ImageBitmap, hoeken: QrHoeken, codes: readonly string[]): Promise<Codevak> {
  const { b, h } = vakMaat(CODEVAK);
  const c = document.createElement("canvas");
  c.width = b;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { ocr: null, vak: null, ocrMislukt: false };
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, b, h);
  ctx.imageSmoothingQuality = "high";
  const m = keerOm(vakNaarFoto(hoeken, CODEVAK, b, h));
  ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
  ctx.drawImage(bitmap, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  const vak = await new Promise<string | null>((klaar) =>
    c.toBlob((blob) => klaar(blob ? URL.createObjectURL(blob) : null), "image/jpeg", 0.85)
  );

  let w: Worker;
  try {
    w = await geefWerker();
  } catch {
    return { ocr: null, vak, ocrMislukt: true };
  }
  try {
    const grijs = naarGrijs(ctx.getImageData(0, 0, b, h).data, b, h);
    const schoon = codevakBeeld(grijs);
    let ocr: GelezenCode | null = null;
    if (schoon) ocr = zoekCode((await w.recognize(grijsNaarCanvas(schoon))).data.text, codes);
    // Lukt het niet op het schoongemaakte vak, dan op de uitsnede zelf.
    if (!ocr) ocr = zoekCode((await w.recognize(c)).data.text, codes);
    return { ocr, vak, ocrMislukt: false };
  } catch {
    return { ocr: null, vak, ocrMislukt: false };
  }
}
