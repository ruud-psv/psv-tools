"use client";

import { useEffect, useState } from "react";

/**
 * Welke meldingen uit `lib/nieuw.ts` je al gezien hebt, per browser. Alleen een
 * gemak: vergeet de browser het (privévenster, gewiste gegevens), dan zie je
 * hooguit een paar meldingen opnieuw als nieuw.
 */

const KEY = "nieuw-gezien";
/** Laat de sidebar en het dashboard meteen bijwerken als je de meldingen hebt bekeken. */
const EVENT = "nieuw-gezien";

function lees(): string[] {
  try {
    const waarde = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(waarde) ? waarde.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

/** Zet meldingen op gezien. Ids van meldingen die niet meer bestaan, mogen weg via `bestaand`. */
export function markeerGezien(ids: readonly string[], bestaand?: readonly string[]): void {
  try {
    const alles = new Set([...lees(), ...ids]);
    const bewaren = bestaand ? [...alles].filter((id) => bestaand.includes(id)) : [...alles];
    localStorage.setItem(KEY, JSON.stringify(bewaren));
  } catch {
    // Zonder opslag onthoudt de browser het alleen niet.
  }
  window.dispatchEvent(new Event(EVENT));
}

/**
 * De ids die je al gezien hebt, of `null` zolang de pagina nog niet in de
 * browser draait: dan tonen we nog geen "nieuw", zodat server en browser
 * hetzelfde renderen.
 */
export function useGezien(): string[] | null {
  const [gezien, setGezien] = useState<string[] | null>(null);
  useEffect(() => {
    const bij = () => setGezien(lees());
    bij();
    window.addEventListener(EVENT, bij);
    // Ook als je de meldingen in een ander tabblad bekijkt.
    window.addEventListener("storage", bij);
    return () => {
      window.removeEventListener(EVENT, bij);
      window.removeEventListener("storage", bij);
    };
  }, []);
  return gezien;
}
