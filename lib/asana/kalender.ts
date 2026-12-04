/**
 * Contactdruk: welke e-mails staan op welke dag gepland in het Asana-
 * productiebord. Alleen lezen; deze module schrijft niets naar Asana.
 *
 * De schrijvende client (`client.ts`) blijft beperkt tot het testproject.
 * Dit bestand leest een ander project, het productiebord, met hetzelfde
 * token (`ASANA_MVA`). Het project staat in `ASANA_PRODUCTIEBORD` (de GID
 * uit de Asana-link: app.asana.com/0/<GID>/...).
 *
 * Ophalen gaat via de zoek-API (`/workspaces/{ws}/tasks/search`), omdat die
 * op vervaldatum filtert en ook afgeronde taken geeft, hoe lang geleden ook
 * afgevinkt: een briefing die al in november klaar was maar op 10 december
 * verstuurd wordt, telt mee voor 10 december. Zonder Asana Premium geeft
 * zoeken een 402; dan vallen we terug op alle taken van het project.
 */

import { ASANA_API, AsanaConfigError, AsanaFout, isGid } from "./client";

export interface KalenderVeld {
  naam: string;
  waarde: string;
  /** Asana-kleurnaam van een keuzeveld, zoals "green" of "hot-pink". */
  kleur?: string;
}

export interface KalenderTaak {
  gid: string;
  naam: string;
  /** JJJJ-MM-DD, de vervaldag (in Amsterdamse tijd bij een tijdstip). */
  dag: string;
  /** UU:MM in Amsterdamse tijd, alleen als de taak een tijdstip heeft. */
  tijd?: string;
  afgerond: boolean;
  eigenaar?: string;
  sectie?: string;
  url?: string;
  /** Het deel van de naam voor de eerste "|", zoals "MKT" of "MIJN PSV+". */
  onderwerp: string;
  velden: KalenderVeld[];
  tags: string[];
  /** Het begin van de beschrijving. */
  notes: string;
}

export const NOTES_MAX = 700;
const MAX_PAGINAS = 30;

/** `ASANA_PRODUCTIEBORD` in Vercel: de GID van het productiebord. */
export function productiebordConfig(env: Record<string, string | undefined> = process.env): string {
  const project = env.ASANA_PRODUCTIEBORD?.trim();
  if (!project) throw new AsanaConfigError("Het productiebord is nog niet ingesteld: zet ASANA_PRODUCTIEBORD (de project-ID uit de Asana-link) in Vercel.");
  if (!isGid(project)) throw new AsanaConfigError("ASANA_PRODUCTIEBORD is geen geldige project-ID: gebruik alleen het getal uit de Asana-link.");
  return project;
}

/* ---------- Datums ---------- */

const DAG = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function isDag(waarde: string): boolean {
  return DAG.test(waarde);
}

export function plusDagen(dag: string, n: number): string {
  const d = new Date(`${dag}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 0 = maandag … 6 = zondag. */
export function weekdag(dag: string): number {
  return (new Date(`${dag}T12:00:00Z`).getUTCDay() + 6) % 7;
}

/** De dagen die de maandkalender toont: van de maandag voor de 1e tot de zondag na de laatste. */
export function maandRaster(maand: string): { van: string; tot: string } {
  const eerste = `${maand}-01`;
  const volgende = new Date(`${eerste}T12:00:00Z`);
  volgende.setUTCMonth(volgende.getUTCMonth() + 1);
  const laatste = plusDagen(volgende.toISOString().slice(0, 10), -1);
  return { van: plusDagen(eerste, -weekdag(eerste)), tot: plusDagen(laatste, 6 - weekdag(laatste)) };
}

const AMSTERDAM = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Amsterdam",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function inAmsterdam(iso: string): { dag: string; tijd: string } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = Object.fromEntries(AMSTERDAM.formatToParts(d).map((x) => [x.type, x.value]));
  return { dag: `${p.year}-${p.month}-${p.day}`, tijd: `${p.hour}:${p.minute}` };
}

/* ---------- Taken lezen ---------- */

interface RuweKalenderTaak {
  gid?: unknown;
  name?: unknown;
  notes?: unknown;
  due_on?: unknown;
  due_at?: unknown;
  completed?: unknown;
  permalink_url?: unknown;
  assignee?: { name?: unknown } | null;
  memberships?: { project?: { gid?: unknown }; section?: { name?: unknown } }[];
  tags?: { name?: unknown }[];
  custom_fields?: {
    name?: unknown;
    display_value?: unknown;
    enum_value?: { color?: unknown } | null;
    multi_enum_values?: { color?: unknown }[] | null;
  }[];
}

function tekst(waarde: unknown): string {
  return typeof waarde === "string" ? waarde.trim() : "";
}

export function onderwerpVan(naam: string): string {
  const i = naam.indexOf("|");
  return (i > 0 ? naam.slice(0, i) : "").trim().replace(/\s+/g, " ") || "Overig";
}

/** Een ruwe Asana-taak als kalendertaak, of `null` zonder vervaldag. */
export function leesKalenderTaak(ruw: RuweKalenderTaak, project: string): KalenderTaak | null {
  const dueAt = tekst(ruw.due_at);
  const plek = dueAt ? inAmsterdam(dueAt) : null;
  const dag = plek?.dag ?? tekst(ruw.due_on);
  if (!isDag(dag)) return null;

  const memberships = Array.isArray(ruw.memberships) ? ruw.memberships : [];
  const lid = memberships.find((m) => tekst(m.project?.gid) === project) ?? memberships[0];
  const velden: KalenderVeld[] = [];
  for (const veld of Array.isArray(ruw.custom_fields) ? ruw.custom_fields : []) {
    const naam = tekst(veld.name);
    const waarde = tekst(veld.display_value);
    if (!naam || !waarde) continue;
    const kleur = tekst(veld.enum_value?.color) || tekst(veld.multi_enum_values?.[0]?.color);
    velden.push({ naam, waarde, ...(kleur && kleur !== "none" && { kleur }) });
  }
  const naam = tekst(ruw.name);
  const notes = tekst(ruw.notes);
  const eigenaar = tekst(ruw.assignee?.name);
  const sectie = tekst(lid?.section?.name);
  const url = tekst(ruw.permalink_url);
  return {
    gid: tekst(ruw.gid),
    naam,
    dag,
    ...(plek && { tijd: plek.tijd }),
    afgerond: ruw.completed === true,
    ...(eigenaar && { eigenaar }),
    ...(sectie && { sectie }),
    ...(url && { url }),
    onderwerp: onderwerpVan(naam),
    velden,
    tags: (Array.isArray(ruw.tags) ? ruw.tags : []).map((t) => tekst(t.name)).filter(Boolean),
    notes: notes.length > NOTES_MAX ? `${notes.slice(0, NOTES_MAX).trimEnd()}…` : notes,
  };
}

/** Op dag en daarbinnen op tijd en naam. */
export function sorteer(taken: KalenderTaak[]): KalenderTaak[] {
  return [...taken].sort(
    (a, b) => a.dag.localeCompare(b.dag) || (a.tijd ?? "99").localeCompare(b.tijd ?? "99") || a.naam.localeCompare(b.naam, "nl")
  );
}

/* ---------- Ophalen ---------- */

const VELDEN = [
  "name",
  "notes",
  "due_on",
  "due_at",
  "completed",
  "created_at",
  "permalink_url",
  "assignee.name",
  "memberships.project.gid",
  "memberships.section.name",
  "tags.name",
  "custom_fields.name",
  "custom_fields.display_value",
  "custom_fields.enum_value.color",
  "custom_fields.multi_enum_values.color",
].join(",");

function asanaMelding(antwoord: string): string {
  try {
    const json = JSON.parse(antwoord) as { errors?: { message?: unknown }[] };
    const berichten = (json.errors ?? []).map((e) => e.message).filter((m): m is string => typeof m === "string");
    if (berichten.length) return berichten.join(" ");
  } catch {
    // Geen JSON.
  }
  return antwoord.trim().slice(0, 300);
}

/**
 * De taken van het productiebord met een vervaldag van `van` tot en met `tot`,
 * afgerond of niet.
 */
export async function kalenderTaken(
  opties: { token: string; project: string; van: string; tot: string },
  doeFetch: typeof fetch = fetch
): Promise<KalenderTaak[]> {
  const { token, project, van, tot } = opties;
  if (!isGid(project)) throw new AsanaFout("Ongeldige project-ID.", 400);
  if (!isDag(van) || !isDag(tot) || van > tot) throw new AsanaFout("Ongeldige periode.", 400);

  async function vraag<T>(pad: string, params: Record<string, string>): Promise<{ data: T; next_page?: { offset?: string } | null }> {
    const url = new URL(`${ASANA_API}${pad}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = await doeFetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
    });
    const antwoord = await res.text();
    if (!res.ok) throw new AsanaFout(asanaMelding(antwoord) || res.statusText, res.status);
    return JSON.parse(antwoord);
  }

  const binnen = (t: KalenderTaak | null): t is KalenderTaak => !!t && t.dag >= van && t.dag <= tot;

  // Een dag ruimer zoeken: een tijdstip laat op de avond kan in UTC op een andere dag vallen.
  const ruimVan = plusDagen(van, -2);
  const ruimTot = plusDagen(tot, 2);

  try {
    const { data: proj } = await vraag<{ workspace?: { gid?: unknown } }>(`/projects/${project}`, { opt_fields: "workspace.gid" });
    const workspace = tekst(proj?.workspace?.gid);
    if (!isGid(workspace)) throw new AsanaFout("Workspace van het productiebord niet gevonden.", 502);

    // De zoek-API kent geen offset: verder bladeren op aanmaakdatum.
    const gezien = new Map<string, KalenderTaak>();
    let na: string | undefined;
    for (let i = 0; i < MAX_PAGINAS; i++) {
      const { data } = await vraag<(RuweKalenderTaak & { created_at?: unknown })[]>(`/workspaces/${workspace}/tasks/search`, {
        "projects.any": project,
        "due_on.after": ruimVan,
        "due_on.before": ruimTot,
        sort_by: "created_at",
        sort_ascending: "true",
        opt_fields: VELDEN,
        limit: "100",
        ...(na && { "created_at.after": na }),
      });
      const pagina = data ?? [];
      for (const ruw of pagina) {
        const taak = leesKalenderTaak(ruw, project);
        if (binnen(taak)) gezien.set(taak.gid, taak);
      }
      const laatste = tekst(pagina[pagina.length - 1]?.created_at);
      if (pagina.length < 100 || !laatste || laatste === na) break;
      na = laatste;
    }
    return sorteer([...gezien.values()]);
  } catch (err) {
    // 402: zoeken vraagt Asana Premium. Dan alle taken van het project doorlopen.
    if (!(err instanceof AsanaFout) || err.status !== 402) throw err;
  }

  const taken: KalenderTaak[] = [];
  let offset: string | undefined;
  for (let i = 0; i < MAX_PAGINAS; i++) {
    const { data, next_page } = await vraag<RuweKalenderTaak[]>(`/projects/${project}/tasks`, {
      opt_fields: VELDEN,
      limit: "100",
      ...(offset && { offset }),
    });
    for (const ruw of data ?? []) {
      const taak = leesKalenderTaak(ruw, project);
      if (binnen(taak)) taken.push(taak);
    }
    offset = next_page?.offset || undefined;
    if (!offset) break;
  }
  return sorteer(taken);
}

/* ---------- Contactdruk ---------- */

export type Druk = "geen" | "rustig" | "druk" | "heel-druk";

/** Hoe vol een dag is, op het aantal e-mails. */
export const DRUK_GRENZEN = { druk: 3, heelDruk: 5 } as const;

export function drukVan(aantal: number): Druk {
  if (aantal <= 0) return "geen";
  if (aantal >= DRUK_GRENZEN.heelDruk) return "heel-druk";
  if (aantal >= DRUK_GRENZEN.druk) return "druk";
  return "rustig";
}

export function perDag(taken: KalenderTaak[]): Map<string, KalenderTaak[]> {
  const dagen = new Map<string, KalenderTaak[]>();
  for (const taak of sorteer(taken)) {
    const lijst = dagen.get(taak.dag) ?? [];
    lijst.push(taak);
    dagen.set(taak.dag, lijst);
  }
  return dagen;
}

/**
 * De Asana-kleuren van keuzevelden, zodat een kaart dezelfde kleur krijgt als
 * in Asana. Dit zijn Asana's eigen kleurnamen, geen PSV-kleuren.
 */
export const ASANA_KLEUREN: Record<string, string> = {
  red: "#f06a6a",
  orange: "#ec8d71",
  "yellow-orange": "#f1bd6c",
  yellow: "#f8df72",
  "yellow-green": "#b3df97",
  green: "#83c9a9",
  "blue-green": "#4ecbc4",
  aqua: "#9ee7e3",
  blue: "#4573d2",
  indigo: "#8d84e8",
  purple: "#b36bd4",
  magenta: "#f9aaef",
  "hot-pink": "#f26fb2",
  pink: "#fc979a",
  "cool-gray": "#6d6e6f",
};
