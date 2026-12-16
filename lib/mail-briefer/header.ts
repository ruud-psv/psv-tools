import { randomBytes } from "node:crypto";

import sharp from "sharp";

import { bunnyOpslag, type BunnyConfig } from "@/lib/bunny/opslag";
import { beeldSoort, type BeeldSoort } from "@/lib/stukken/afbeelding";

/**
 * De beelden van de Mail Briefer: de header en bij Pre-match een beeld per
 * blok. Een eigen beeld, rechtop gezet en verkleind tot de breedte van een
 * mail (600 px, twee keer zo scherp voor retina), op Bunny in de map
 * `mail-briefer/`. Niet bijgesneden: de collega ziet in het voorbeeld hoe het
 * staat.
 */

export const HEADER_BREEDTE = 1200;
export const HEADER_MAP = "mail-briefer";
/** Asana neemt grotere bijlagen aan, maar de automaat haalt hooguit 8 MB op (`MAX_BIJLAGE`). */
export const MAX_HEADER_BYTES = 8 * 1024 * 1024;

export async function beeldKlaarmaken(bytes: Uint8Array): Promise<{ bytes: Uint8Array; soort: BeeldSoort }> {
  const beeld = sharp(bytes, { failOn: "none" }).rotate();
  const { hasAlpha } = await beeld.metadata();
  const verkleind = beeld.resize({ width: HEADER_BREEDTE, withoutEnlargement: true });
  if (hasAlpha) return { bytes: new Uint8Array(await verkleind.png({ compressionLevel: 9 }).toBuffer()), soort: "png" };
  return { bytes: new Uint8Array(await verkleind.jpeg({ quality: 85, mozjpeg: true }).toBuffer()), soort: "jpg" };
}

const CONTENT_TYPE: Record<BeeldSoort, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export async function zetBeeldOpBunny(config: BunnyConfig, klaar: { bytes: Uint8Array; soort: BeeldSoort }): Promise<string> {
  const pad = `${HEADER_MAP}/${randomBytes(16).toString("hex")}.${klaar.soort}`;
  const data = klaar.bytes.buffer.slice(klaar.bytes.byteOffset, klaar.bytes.byteOffset + klaar.bytes.byteLength) as ArrayBuffer;
  return bunnyOpslag(config).upload(pad, data, CONTENT_TYPE[klaar.soort]);
}

/** Is dit een beeld dat de briefer zelf op Bunny zette? Alleen die haalt de server op bij het versturen. */
export function isBrieferBeeld(url: string, config: BunnyConfig): boolean {
  return url.startsWith(`${config.cdnUrl}/${HEADER_MAP}/`) && /^[a-z0-9/._:-]+$/i.test(url) && !url.includes("..");
}

/** Haalt een beeld terug van Bunny, voor de bijlage in Asana. */
export async function haalBeeldOp(url: string, doeFetch: typeof fetch = fetch): Promise<{ data: Uint8Array; soort: BeeldSoort }> {
  const res = await doeFetch(url, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Het beeld kon niet worden opgehaald (${res.status}).`);
  const data = new Uint8Array(await res.arrayBuffer());
  if (data.byteLength > MAX_HEADER_BYTES) throw new Error("Het beeld is groter dan 8 MB.");
  const soort = beeldSoort(data);
  if (!soort) throw new Error("Het beeld is geen JPG, PNG of WebP.");
  return { data, soort };
}
