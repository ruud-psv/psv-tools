/**
 * Een fotomoment-event in PSV Tools: instellingen, de gedrukte codes en
 * welke foto's bij welke code horen. Puur (geen opslag), zodat het te testen is.
 */

import { isGeldigeEventSlug, toonCode, type CodeFoto, type EventConfig } from "./code";

export interface EventCode {
  code: string;
  /** Volgnummer op het kaartje, voor de drukker. */
  nummer: number;
}

export interface Koppeling {
  fotos: CodeFoto[];
  op: string;
  door: string;
}

export interface FotomomentEvent {
  slug: string;
  naam: string;
  /** JJJJ-MM-DD: tot en met deze dag kun je een nieuwe code openen. */
  einde: string;
  /** De Playable-pagina; de QR-code linkt naar `<paginaUrl>#code=…`. */
  paginaUrl: string;
  origins: string[];
  actief: boolean;
  /** Versie van de toestemmingsteksten in de widget. Verhoog bij een nieuwe tekst. */
  tekstversie: string;
  codes: EventCode[];
  /** Per code (kaal, zonder streepje) de geüploade foto's. */
  koppelingen: Record<string, Koppeling>;
  /** Codes waarvan de foto's zijn opgeruimd (ongebruikt na de einddatum). */
  opgeruimd: Record<string, string>;
  aangemaaktOp: string;
  aangemaaktDoor: string;
  bijgewerktOp: string;
  gepubliceerdOp?: string;
}

export const MAX_CODES = 5000;
export const MAX_PER_KEER = 2000;
export const STANDAARD_ORIGINS = ["https://club.psv.nl", "https://appv2.leadfamly.com"];
export const STANDAARD_TEKSTVERSIE = "kerst-2026-v1";

export type EventInvoer = Pick<FotomomentEvent, "slug" | "naam" | "einde" | "paginaUrl" | "origins" | "actief" | "tekstversie">;

function isDatum(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}

function isHttps(s: string): boolean {
  try {
    return new URL(s).protocol === "https:";
  } catch {
    return false;
  }
}

export function valideerEvent(ruw: Record<string, unknown>): { event: EventInvoer } | { fout: string } {
  const slug = typeof ruw.slug === "string" ? ruw.slug.trim() : "";
  if (!isGeldigeEventSlug(slug)) {
    return { fout: "De sleutel mag alleen kleine letters, cijfers en streepjes bevatten (3 tot 40 tekens)." };
  }
  const naam = typeof ruw.naam === "string" ? ruw.naam.trim().slice(0, 80) : "";
  if (!naam) return { fout: "Geef het event een naam." };
  if (!isDatum(ruw.einde)) return { fout: "Kies een einddatum." };

  const paginaUrl = typeof ruw.paginaUrl === "string" ? ruw.paginaUrl.trim() : "";
  if (!isHttps(paginaUrl) || paginaUrl.includes("#")) {
    return { fout: "De pagina moet een https-adres zijn, zonder # erin." };
  }

  const origins = (Array.isArray(ruw.origins) ? ruw.origins : [])
    .filter((o): o is string => typeof o === "string")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  if (origins.length === 0) return { fout: "Geef minstens één pagina-adres op dat het script mag aanroepen." };
  for (const o of origins) {
    if (!isHttps(o) || new URL(o).origin !== o) return { fout: `"${o}" is geen geldig adres, zoals https://club.psv.nl.` };
  }

  const tekstversie = typeof ruw.tekstversie === "string" && /^[a-z0-9.-]{1,40}$/i.test(ruw.tekstversie.trim())
    ? ruw.tekstversie.trim()
    : STANDAARD_TEKSTVERSIE;

  return {
    event: { slug, naam, einde: ruw.einde as string, paginaUrl, origins, actief: ruw.actief === true, tekstversie },
  };
}

export function bouwConfig(event: FotomomentEvent, nu: Date): EventConfig {
  return {
    schema: 1,
    event: event.slug,
    actief: event.actief,
    einde: event.einde,
    origins: event.origins,
    tekstversie: event.tekstversie,
    gepubliceerdOp: nu.toISOString(),
  };
}

/** De link achter de QR-code. Met `#`, zodat de code niet in logs of analytics belandt. */
export function qrLink(event: Pick<FotomomentEvent, "paginaUrl">, code: string): string {
  return `${event.paginaUrl}#code=${toonCode(code)}`;
}

/** Na de einddatum (Nederlandse tijd) kun je ongebruikte foto's opruimen. */
export function isVoorbij(einde: string, nu: Date): boolean {
  const vandaag = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(nu);
  return vandaag > einde;
}

function csvVeld(waarde: string | number | null | undefined): string {
  const s = waarde === null || waarde === undefined ? "" : String(waarde);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csv(rijen: (string | number | null | undefined)[][]): string {
  // Puntkomma en BOM: zo opent Excel met Nederlandse instellingen het netjes.
  return "﻿" + rijen.map((r) => r.map(csvVeld).join(";")).join("\r\n") + "\r\n";
}

/** Het bestand voor de drukker: één rij per kaartje. */
export function drukkerCsv(event: FotomomentEvent): string {
  return csv([
    ["nummer", "code", "qr_link"],
    ...event.codes.map((c) => [c.nummer, toonCode(c.code), qrLink(event, c.code)]),
  ]);
}
