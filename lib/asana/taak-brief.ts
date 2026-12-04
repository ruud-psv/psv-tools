import { createHash } from "node:crypto";

import type { BeeldOpslag } from "@/lib/bunny/opslag";

import { beeldenSleutel, zetBeelden } from "./beelden";
import { briefNaarMail, type BriefUitkomst } from "./brief";
import { AsanaFout, vanTestproject, type AsanaApi, type AsanaBijlage, type AsanaTaak } from "./client";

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

/**
 * Zet de content brief van een (al opgehaalde) taak om, met de beelden uit
 * de bijlagen op Bunny (`opslag`; zonder opslag alleen een "let op").
 */
export async function briefVoorTaak(
  api: AsanaApi,
  taak: AsanaTaak,
  opties: { bijlagen?: AsanaBijlage[]; opslag?: BeeldOpslag | null } = {}
): Promise<BriefUitkomst> {
  // In het testproject: een stuk van het taak-ID in de naam, zodat kopieën van een testtaak elk een eigen mailing krijgen.
  const uitkomst = briefNaarMail(taak, { test: true, vandaag: vandaag(), uniek: taak.gid.slice(-5) });
  const bijlagen = opties.bijlagen ?? (await api.bijlagen(taak.gid).catch(() => []));
  await zetBeelden({ asana: api, opslag: opties.opslag ?? null, taakGid: taak.gid, bijlagen, opzet: uitkomst.opzet, punten: uitkomst.punten });
  return uitkomst;
}

/** Haalt een taak en zijn bijlagen op, controleert dat hij in het testproject staat, en zet de content brief om. */
export async function taakMetBrief(
  api: AsanaApi,
  gid: string,
  opslag: BeeldOpslag | null = null
): Promise<{ taak: AsanaTaak; uitkomst: BriefUitkomst; bijlagen: AsanaBijlage[] }> {
  const taak = await api.taak(gid);
  if (!vanTestproject(taak)) {
    throw new AsanaFout("Deze taak staat niet in het Asana-testproject. De koppeling werkt nu alleen daar.", 403);
  }
  const bijlagen = await api.bijlagen(gid).catch(() => []);
  return { taak, uitkomst: await briefVoorTaak(api, taak, { bijlagen, opslag }), bijlagen };
}
