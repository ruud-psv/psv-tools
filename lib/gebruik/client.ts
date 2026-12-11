"use client";

import type { EigVan, EventNaam } from "./events";

/**
 * Meten vanuit de browser: `track("link_gekopieerd")`. De tool volgt uit de
 * pagina waar je bent; die hoef je niet mee te geven.
 *
 * Events gaan in een buffer en worden elke 10 seconden in één keer verstuurd,
 * en meteen als het tabblad naar de achtergrond gaat of sluit (met
 * `sendBeacon`, zodat ze niet verloren gaan). Het sessiecookie gaat vanzelf
 * mee.
 *
 * `GebruikTracker` (in de layout van het dashboard) zet het meten aan of uit.
 * Tot die het weet, wacht de buffer; staat meten uit, dan wordt hij geleegd en
 * gaat er niets weg.
 */

const ADRES = "/api/gebruik";
const WACHT_MS = 10_000;
const MAX = 50;

interface Uit {
  naam: string;
  pad: string;
  eig?: Record<string, string>;
}

let aan: boolean | null = null;
let buffer: Uit[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let luistert = false;

function verstuur(alsBeacon: boolean): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!aan) return;
  while (buffer.length > 0) {
    const body = JSON.stringify({ events: buffer.splice(0, MAX) });
    try {
      if (alsBeacon && navigator.sendBeacon?.(ADRES, new Blob([body], { type: "application/json" }))) continue;
      void fetch(ADRES, {
        method: "POST",
        body,
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        credentials: "same-origin",
      }).catch(() => undefined);
    } catch {
      // Meten mag nooit iets breken.
    }
  }
}

function plan(): void {
  if (!aan || timer) return;
  timer = setTimeout(() => verstuur(false), WACHT_MS);
}

export function zetMetenAan(waarde: boolean): void {
  aan = waarde;
  if (!waarde) {
    buffer = [];
    return;
  }
  if (!luistert && typeof window !== "undefined") {
    luistert = true;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") verstuur(true);
    });
    window.addEventListener("pagehide", () => verstuur(true));
  }
  if (buffer.length >= MAX) verstuur(false);
  else if (buffer.length > 0) plan();
}

export function track<N extends EventNaam>(naam: N, eig?: EigVan<N>): void {
  if (aan === false || typeof window === "undefined") return;
  buffer.push({ naam, pad: window.location.pathname, ...(eig ? { eig: eig as Record<string, string> } : {}) });
  if (buffer.length > MAX * 4) buffer = buffer.slice(-MAX * 4);
  if (aan && buffer.length >= MAX) verstuur(false);
  else plan();
}
