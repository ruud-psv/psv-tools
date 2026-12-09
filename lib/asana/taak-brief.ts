import { createHash } from "node:crypto";

import type { BeeldOpslag } from "@/lib/bunny/opslag";

import { beeldenSleutel, zetBeelden } from "./beelden";
import { briefNaarMail, type BriefUitkomst } from "./brief";
import { AsanaFout, vanTestproject, type AsanaApi, type AsanaBijlage, type AsanaSubtaak, type AsanaTaak } from "./client";
import type { Aanpassing } from "./feedback-tekst";
import { vervangKliktellers } from "./links";

/** Vandaag in Nederland, als JJJJ-MM-DD. */
export function vandaag(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
}

/**
 * Verandert als de aanvrager naam, deadline of beschrijving aanpast, of een
 * afbeelding toevoegt of weghaalt; niet door reacties of een andere sectie.
 * Zonder afbeeldingen is de uitkomst dezelfde als vóór de beelden erbij
 * kwamen, zodat taken die de automaat al kent niet opnieuw een reactie krijgen.
 */
export function briefHash(taak: Pick<AsanaTaak, "naam" | "dueOn" | "notes">, bijlagen: AsanaBijlage[] = []): string {
  const beelden = beeldenSleutel(bijlagen);
  return createHash("sha256")
    .update(`${taak.naam}\n${taak.dueOn ?? ""}\n${taak.notes.replace(/\r\n?/g, "\n")}${beelden ? `\n${beelden}` : ""}`)
    .digest("hex")
    .slice(0, 32);
}

/** De subtaak waar B&D het ontwerp oplevert ("Vormgeving Compleet"). */
const VORMGEVING = /vormgeving/i;

/**
 * De bijlagen van de taak en van de subtaak Vormgeving: daar zet B&D het
 * ontwerp (de header) als het klaar is.
 */
export async function alleBijlagen(api: AsanaApi, taakGid: string): Promise<AsanaBijlage[]> {
  return (await bijlagenEnSubtaken(api, taakGid)).bijlagen;
}

/** `alleBijlagen`, met de subtaken erbij (de automaat kijkt ook naar "Feedback geven"). */
export async function bijlagenEnSubtaken(api: AsanaApi, taakGid: string): Promise<{ bijlagen: AsanaBijlage[]; subtaken: AsanaSubtaak[] }> {
  const [eigen, subtaken] = await Promise.all([api.bijlagen(taakGid), api.subtaken(taakGid)]);
  const vormgeving = await Promise.all(subtaken.filter((s) => VORMGEVING.test(s.naam)).map((s) => api.bijlagen(s.gid)));
  return {
    bijlagen: [
      ...eigen.map((b) => ({ ...b, bron: "taak" as const })),
      ...vormgeving.flat().map((b) => ({ ...b, bron: "vormgeving" as const })),
    ],
    subtaken,
  };
}

/** Hoe de brief van een taak in het testproject gelezen wordt (zonder netwerk); `briefVoorTaak` doet dit ook. */
export function briefOpties(taak: Pick<AsanaTaak, "gid">, aanpassingen: readonly Aanpassing[] = []) {
  // In het testproject: een stuk van het taak-ID in de naam, zodat kopieën van een testtaak elk een eigen mailing krijgen.
  return { test: true, vandaag: vandaag(), uniek: taak.gid.slice(-5), aanpassingen };
}

/**
 * Zet de content brief van een (al opgehaalde) taak om, met de beelden uit
 * de bijlagen op Bunny (`opslag`; zonder opslag alleen een "let op"), en de
 * feedback die al verwerkt is (`aanpassingen`, uit de status van de automaat).
 */
export async function briefVoorTaak(
  api: AsanaApi,
  taak: AsanaTaak,
  opties: { bijlagen?: AsanaBijlage[]; opslag?: BeeldOpslag | null; doeFetch?: typeof fetch; aanpassingen?: readonly Aanpassing[] } = {}
): Promise<BriefUitkomst> {
  const uitkomst = briefNaarMail(taak, briefOpties(taak, opties.aanpassingen));
  await vervangKliktellers({ opzet: uitkomst.opzet, punten: uitkomst.punten, ctaLink: uitkomst.ctaLink, doeFetch: opties.doeFetch });
  const bijlagen = opties.bijlagen ?? (await alleBijlagen(api, taak.gid).catch(() => []));
  await zetBeelden({
    asana: api,
    opslag: opties.opslag ?? null,
    taakGid: taak.gid,
    bijlagen,
    opzet: uitkomst.opzet,
    punten: uitkomst.punten,
    beeldenInBrief: uitkomst.beeldenInBrief,
  });
  return uitkomst;
}

/** Haalt een taak en zijn bijlagen op, controleert dat hij in het testproject staat, en zet de content brief om. */
export async function taakMetBrief(
  api: AsanaApi,
  gid: string,
  opslag: BeeldOpslag | null = null,
  aanpassingen: readonly Aanpassing[] = []
): Promise<{ taak: AsanaTaak; uitkomst: BriefUitkomst; bijlagen: AsanaBijlage[] }> {
  const taak = await api.taak(gid);
  if (!vanTestproject(taak)) {
    throw new AsanaFout("Deze taak staat niet in het Asana-testproject. De koppeling werkt nu alleen daar.", 403);
  }
  const bijlagen = await alleBijlagen(api, gid).catch(() => []);
  return { taak, uitkomst: await briefVoorTaak(api, taak, { bijlagen, opslag, aanpassingen }), bijlagen };
}
