/**
 * Codes uit een CSV halen, zoals de lijst die naar de drukker ging. Werkt met
 * puntkomma, komma of tab, met of zonder kopregel. Een kolom met "code" in de
 * naam wint; anders de eerste kolom. Een kolom "nummer" of "nr" wordt het
 * volgnummer; anders de volgorde in het bestand.
 *
 * Codes zijn niet hoofdlettergevoelig: "XCMy7d" en "XCMY7D" zijn dezelfde
 * code. Staan er in het bestand twee codes die alleen zo verschillen, dan
 * zouden twee gezinnen dezelfde code krijgen; dat melden we als `botsing`.
 */

import { normaliseerCode } from "./code";

export interface GelezenCode {
  code: string;
  nummer: number | null;
}

export interface CsvUitslag {
  codes: GelezenCode[];
  /** Regels met een waarde die geen code kan zijn (regelnummer is 1-based). */
  ongeldig: { regel: number; waarde: string }[];
  /** Codes die precies zo vaker in het bestand staan; alleen de eerste telt. */
  dubbel: string[];
  /** Verschillende codes die alleen in hoofdletters verschillen ("XCMy7d" en "XCMY7D"). */
  botsing: { a: string; b: string }[];
  kolom: string;
}

function splits(regel: string, scheiding: string): string[] {
  const velden: string[] = [];
  let veld = "";
  let inAanhaling = false;
  for (let i = 0; i < regel.length; i++) {
    const t = regel[i];
    if (inAanhaling) {
      if (t === '"' && regel[i + 1] === '"') { veld += '"'; i++; }
      else if (t === '"') inAanhaling = false;
      else veld += t;
    } else if (t === '"') inAanhaling = true;
    else if (t === scheiding) { velden.push(veld); veld = ""; }
    else veld += t;
  }
  velden.push(veld);
  return velden.map((v) => v.trim());
}

export function leesCodesCsv(tekst: string): CsvUitslag {
  const regels = tekst.replace(/^﻿/, "").split(/\r?\n/);
  const eerste = regels.find((r) => r.trim()) ?? "";
  const scheiding = ["\t", ";", ","].reduce((beste, s) => (eerste.split(s).length > eerste.split(beste).length ? s : beste), ";");

  const kop = splits(eerste, scheiding).map((k) => k.toLowerCase());
  const heeftKop = kop.some((k) => /code|nummer|^nr\.?$|^id$/.test(k)) || normaliseerCode(splits(eerste, scheiding)[0]) === null;
  let codeKolom = heeftKop ? kop.findIndex((k) => k.includes("code") && !k.includes("qr") && !k.includes("link")) : 0;
  if (codeKolom < 0) codeKolom = 0;
  const nummerKolom = heeftKop ? kop.findIndex((k) => /^(nummer|nr\.?|volgnummer)$/.test(k)) : -1;

  const uit: CsvUitslag = { codes: [], ongeldig: [], dubbel: [], botsing: [], kolom: heeftKop ? kop[codeKolom] || "kolom 1" : "kolom 1" };
  /** Per genormaliseerde code hoe hij in het bestand stond. */
  const gezien = new Map<string, string>();
  let begonnen = false;
  regels.forEach((regel, i) => {
    if (!regel.trim()) return;
    if (!begonnen) {
      begonnen = true;
      if (heeftKop) return;
    }
    const velden = splits(regel, scheiding);
    const ruw = velden[codeKolom] ?? "";
    const code = normaliseerCode(ruw);
    if (!code) {
      uit.ongeldig.push({ regel: i + 1, waarde: ruw.slice(0, 40) });
      return;
    }
    // Spaties, streepjes en punten zijn opmaak; hoofdletters niet.
    const vorm = ruw.replace(/[\s.-]+/g, "");
    const vorige = gezien.get(code);
    if (vorige !== undefined) {
      if (vorige.replace(/[\s.-]+/g, "") === vorm) uit.dubbel.push(code);
      else uit.botsing.push({ a: vorige, b: ruw });
      return;
    }
    gezien.set(code, ruw);
    const nummer = nummerKolom >= 0 ? Number.parseInt(velden[nummerKolom] ?? "", 10) : NaN;
    uit.codes.push({ code, nummer: Number.isFinite(nummer) ? nummer : null });
  });
  return uit;
}
