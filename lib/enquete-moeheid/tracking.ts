/**
 * De optionele lijst met tracking-contacten: een CSV met een kolom
 * `contact_id` (bijvoorbeeld een export van de contacten met DOI+). Is die er,
 * dan gaat de analyse alleen over die contacten. Puur, zodat de pagina het
 * bestand al in de browser kan lezen: naar de server gaan alleen de ID's.
 */

export interface TrackingLijst {
  ids: number[];
  overgeslagen: number;
  kolom: string;
}

export function leesTrackingCsv(tekst: string): TrackingLijst {
  const regels = tekst.replace(/^﻿/, "").split(/\r?\n/).filter((r) => r.trim() !== "");
  if (regels.length === 0) return { ids: [], overgeslagen: 0, kolom: "contact_id" };
  const scheiding = [";", ",", "\t"].sort((a, b) => regels[0].split(b).length - regels[0].split(a).length)[0];
  const cellen = (regel: string) => regel.split(scheiding).map((c) => c.trim().replace(/^"(.*)"$/, "$1").trim());

  const kop = cellen(regels[0]);
  const heeftKop = kop.some((c) => !/^\d+$/.test(c));
  const kolomIndex = heeftKop ? Math.max(0, kop.findIndex((c) => c.toLowerCase().replace(/[\s-]/g, "_") === "contact_id")) : 0;
  const ids = new Set<number>();
  let overgeslagen = 0;
  for (const regel of heeftKop ? regels.slice(1) : regels) {
    const waarde = cellen(regel)[kolomIndex] ?? "";
    if (/^\d{1,15}$/.test(waarde)) ids.add(Number(waarde));
    else overgeslagen++;
  }
  return {
    ids: [...ids].sort((a, b) => a - b),
    overgeslagen,
    kolom: heeftKop ? kop[kolomIndex] : "eerste kolom",
  };
}
