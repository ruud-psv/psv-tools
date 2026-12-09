import { randomBytes } from "node:crypto";
import { get, put } from "@vercel/blob";

import { mailId } from "@/lib/mail-builder/mails";

/**
 * Wat PSV Tools onthoudt van concepten die het in Maileon zette, in Vercel
 * Blob (privé):
 *
 * - `maileon-concepten/<sleutel>.json`: per mail (sleutel = hash van de DMID,
 *   of van de naam zonder DMID) het mailing-ID, de hash om aanpassingen in
 *   Maileon te herkennen, en het ID van het voorbeeld.
 * - `maileon-voorbeelden/<id>.json`: de HTML achter de deellink
 *   `/share/mail/<id>`. Het ID is willekeurig (128 bits) en blijft hetzelfde
 *   bij elke nieuwe versie, zodat een link in Asana blijft werken.
 * - `maileon-concepten/per-mailing/<account>-<mailingId>.json`: welk voorbeeld
 *   bij een mailing hoort, zodat een melding in Teams de voorbeeldlink kan
 *   tonen. Concepten staan in het PSV-account.
 */

const CONCEPTEN = "maileon-concepten/";
const VOORBEELDEN = "maileon-voorbeelden/";
const PER_MAILING = "maileon-concepten/per-mailing/";
/** Concepten zet PSV Tools met `MAILEON_API_KEY`, het PSV-account. */
export const CONCEPT_ACCOUNT = "psv";
const ID_RE = /^[a-f0-9]{32}$/;

/** Zo lang na de laatste versie werkt een voorbeeldlink. */
export const VOORBEELD_DAGEN = 60;

export interface ConceptRecord {
  sleutel: string;
  naam: string;
  dmid?: string;
  mailingId: number;
  /** Hash van de HTML zoals Maileon hem na het zetten teruggaf. */
  hash: string;
  voorbeeldId: string;
  aangemaakt: string;
  bijgewerkt: string;
  /** E-mailadres van wie het concept het laatst zette. */
  door: string;
  /** `cms2`: op een template uit Maileon, in de nieuwe editor. Zonder: HTML van de Mail Builder. */
  editor?: "cms2";
}

export interface VoorbeeldRecord {
  id: string;
  html: string;
  /** `maileon`: het voorbeeld van Maileon zelf; `export`: opgebouwd uit de export. */
  bron: "maileon" | "export";
  mailingId: number;
  bijgewerkt: string;
}

export function conceptSleutel(dmid: string | undefined, naam: string): string {
  return mailId(dmid || naam);
}

/**
 * Voor mails uit Asana: één concept per taak. Zo krijgt elke kopie van een
 * testtaak (met dezelfde DMID) een eigen concept, en werkt een gewijzigde
 * brief het concept van díe taak bij.
 */
export function asanaSleutel(taakGid: string): string {
  return mailId(`asana:${taakGid}`);
}

export function nieuwVoorbeeldId(): string {
  return randomBytes(16).toString("hex");
}

export function isVoorbeeldId(id: string): boolean {
  return ID_RE.test(id);
}

export function voorbeeldVerlopen(record: Pick<VoorbeeldRecord, "bijgewerkt">, nu = Date.now()): boolean {
  const tijd = Date.parse(record.bijgewerkt);
  return !Number.isFinite(tijd) || nu - tijd > VOORBEELD_DAGEN * 24 * 60 * 60 * 1000;
}

async function leesJson<T>(pad: string): Promise<T | null> {
  try {
    const result = await get(pad, { access: "private", useCache: false });
    if (!result || !result.stream) return null;
    return JSON.parse(await new Response(result.stream).text()) as T;
  } catch {
    return null;
  }
}

async function schrijfJson(pad: string, data: unknown): Promise<void> {
  await put(pad, JSON.stringify(data), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
}

export async function getConcept(sleutel: string): Promise<ConceptRecord | null> {
  if (!ID_RE.test(sleutel)) return null;
  const record = await leesJson<ConceptRecord>(`${CONCEPTEN}${sleutel}.json`);
  return record && record.sleutel === sleutel && Number.isInteger(record.mailingId) ? record : null;
}

export async function saveConcept(record: ConceptRecord): Promise<void> {
  await schrijfJson(`${CONCEPTEN}${record.sleutel}.json`, record);
}

export async function getVoorbeeld(id: string): Promise<VoorbeeldRecord | null> {
  if (!ID_RE.test(id)) return null;
  const record = await leesJson<VoorbeeldRecord>(`${VOORBEELDEN}${id}.json`);
  return record && record.id === id && typeof record.html === "string" ? record : null;
}

export async function saveVoorbeeld(record: VoorbeeldRecord): Promise<void> {
  await schrijfJson(`${VOORBEELDEN}${record.id}.json`, record);
}

export interface MailingVoorbeeld {
  account: string;
  mailingId: number;
  voorbeeldId: string;
}

export async function saveMailingVoorbeeld(record: MailingVoorbeeld): Promise<void> {
  await schrijfJson(`${PER_MAILING}${record.account}-${record.mailingId}.json`, record);
}

/** Het ID van het voorbeeld bij een mailing, of null als PSV Tools er geen heeft. */
export async function voorbeeldIdVoorMailing(account: string, mailingId: number): Promise<string | null> {
  if (!/^[a-z]+$/.test(account) || !Number.isInteger(mailingId)) return null;
  const record = await leesJson<MailingVoorbeeld>(`${PER_MAILING}${account}-${mailingId}.json`);
  return record && record.mailingId === mailingId && isVoorbeeldId(record.voorbeeldId) ? record.voorbeeldId : null;
}
