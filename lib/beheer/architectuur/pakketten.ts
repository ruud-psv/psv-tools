import { EXTERNE_CODE, PAKKET_UITLEG } from "./register";

/**
 * Beheer > Architectuur > Pakketten: welke npm-pakketten (en andere code van
 * buiten) PSV Tools gebruikt, en waar een bekend lek in zit.
 *
 * - De lijst komt uit `package.json` en `package-lock.json` (wat er echt
 *   geïnstalleerd is, ook de pakketten die een pakket zelf meeneemt).
 * - Lekken komen uit de npm-adviesdatabase, dezelfde bron als `npm audit`
 *   (`/-/npm/v1/security/advisories/bulk`, geen sleutel nodig).
 * - De nieuwste versie van elk direct pakket komt uit het npm-register.
 *
 * Puur: lockfile en `fetch` komen binnen als parameters. De bron voor de
 * routes staat in `pakketten-bron.ts`.
 */

export type Ernst = "kritiek" | "hoog" | "matig" | "laag";
export const ERNST_VOLGORDE: Ernst[] = ["kritiek", "hoog", "matig", "laag"];
const ERNST: Record<string, Ernst> = { critical: "kritiek", high: "hoog", moderate: "matig", low: "laag", info: "laag" };

export interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

interface LockEntry {
  version?: string;
  dev?: boolean;
  link?: boolean;
  resolved?: string;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

export interface Lockfile {
  packages: Record<string, LockEntry>;
}

export interface Geinstalleerd {
  naam: string;
  versie: string;
  /** Pad in de lockfile, bijvoorbeeld `node_modules/a/node_modules/b`. */
  pad: string;
  /** Komt mee in de app die live draait (niet alleen bij het bouwen of testen). */
  productie: boolean;
}

export interface DirectPakket {
  naam: string;
  soort: "app" | "ontwikkeling";
  gevraagd: string;
  geinstalleerd?: string;
  nieuwste?: string;
  /** Lokaal pakket uit deze repo (`file:`), niet van npm. */
  lokaal?: boolean;
  uitleg?: string;
}

export interface Lek {
  id: number;
  naam: string;
  versie: string;
  ernst: Ernst;
  titel: string;
  url: string;
  bereik: string;
  productie: boolean;
  /** Een direct pakket uit package.json zelf. */
  direct: boolean;
  /** De directe pakketten die dit pakket meenemen. */
  via: string[];
  /** De eerste versie zonder dit lek, als die uit het bereik is af te leiden. */
  opgelostIn?: string;
  /** Bij een bereik als `<=X`: het lek zit in X en eerder; een nieuwere versie kan het oplossen. */
  nieuwerDan?: string;
}

export interface PakketRapport {
  gecontroleerd: string;
  totaal: { geinstalleerd: number; productie: number };
  direct: DirectPakket[];
  lekken: Lek[];
  /** Code van buiten npm-install om, met de nieuwste versie als die er is. */
  extern: { id: string; nieuwste?: string; lekken: number }[];
  fouten: string[];
}

/* ---------- Versies vergelijken ---------- */

type Versie = { delen: number[]; pre: string };

function parse(v: string): Versie | null {
  const m = /^v?(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?(?:-([0-9A-Za-z.-]+))?/.exec(v.trim());
  if (!m) return null;
  const n = (s?: string) => (s && /^\d+$/.test(s) ? Number(s) : 0);
  return { delen: [n(m[1]), n(m[2]), n(m[3])], pre: m[4] ?? "" };
}

export function vergelijkVersies(a: string, b: string): number {
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x.delen[i] !== y.delen[i]) return x.delen[i] - y.delen[i];
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1; // 1.0.0 is nieuwer dan 1.0.0-rc.1
  if (!y.pre) return -1;
  return x.pre.localeCompare(y.pre, "en", { numeric: true });
}

function voldoet(versie: string, comparator: string): boolean {
  const m = /^(>=|<=|>|<|=)?\s*(.+)$/.exec(comparator.trim());
  if (!m) return true;
  const c = vergelijkVersies(versie, m[2]);
  switch (m[1]) {
    case ">=":
      return c >= 0;
    case "<=":
      return c <= 0;
    case ">":
      return c > 0;
    case "<":
      return c < 0;
    default:
      return m[2] === "*" || c === 0;
  }
}

/**
 * Valt `versie` in een bereik zoals npm-adviezen ze geven (`>=1.0.0 <1.2.3`,
 * `<=2.0.0 || 3.0.0 - 3.1.0`, `*`). Een bereik dat we niet lezen, telt als
 * geraakt: liever een melding te veel dan een lek over het hoofd zien.
 */
export function versieInBereik(versie: string, bereik: string): boolean {
  return bereik.split("||").some((deel) => {
    const d = deel.trim();
    if (!d || d === "*") return true;
    const streep = /^(\S+)\s+-\s+(\S+)$/.exec(d);
    if (streep) return voldoet(versie, `>=${streep[1]}`) && voldoet(versie, `<=${streep[2]}`);
    return d.split(/\s+/).every((c) => voldoet(versie, c));
  });
}

/** De eerste versie zonder het lek: de hoogste `<X` in het bereik. Bij `<=X` weten we het niet. */
export function opgelostIn(bereik: string): string | undefined {
  const grenzen = [...bereik.matchAll(/(?:^|\s)<\s*(\d[^\s|]*)/g)].map((m) => m[1]);
  return grenzen.sort(vergelijkVersies).at(-1);
}

/** De hoogste `<=X` in het bereik: het lek zit nog in X. */
export function nieuwerDan(bereik: string): string | undefined {
  const grenzen = [...bereik.matchAll(/<=\s*(\d[^\s|]*)/g)].map((m) => m[1]);
  return grenzen.sort(vergelijkVersies).at(-1);
}

export interface LekGroep {
  naam: string;
  versie: string;
  ernst: Ernst;
  productie: boolean;
  direct: boolean;
  via: string[];
  lekken: Lek[];
  /** Wat je moet doen om alle lekken in deze versie kwijt te zijn. */
  advies: string;
}

/** De lekken per pakket en versie, ernstigste eerst. */
export function groepeerLekken(lekken: Lek[]): LekGroep[] {
  const per = new Map<string, Lek[]>();
  for (const l of lekken) {
    const k = `${l.naam}@${l.versie}`;
    per.set(k, [...(per.get(k) ?? []), l]);
  }
  const groepen = [...per.values()].map((ls): LekGroep => {
    const eerste = ls[0];
    const ernst = ERNST_VOLGORDE.find((e) => ls.some((l) => l.ernst === e)) ?? "laag";
    const vast = ls.map((l) => l.opgelostIn).filter((v): v is string => Boolean(v)).sort(vergelijkVersies).at(-1);
    const boven = ls.map((l) => l.nieuwerDan).filter((v): v is string => Boolean(v)).sort(vergelijkVersies).at(-1);
    const onbekend = ls.some((l) => !l.opgelostIn && !l.nieuwerDan);
    let advies: string;
    if (boven && (!vast || vergelijkVersies(boven, vast) >= 0)) advies = `Bijwerken naar een versie nieuwer dan ${boven}`;
    else if (vast) advies = `Bijwerken naar ${vast} of nieuwer`;
    else advies = "Geen versie zonder lek bekend";
    if (onbekend && advies !== "Geen versie zonder lek bekend") advies += "; niet voor elk lek is een oplossing bekend";
    return {
      naam: eerste.naam,
      versie: eerste.versie,
      ernst,
      productie: ls.some((l) => l.productie),
      direct: ls.some((l) => l.direct),
      via: [...new Set(ls.flatMap((l) => l.via))].sort(),
      lekken: ls,
      advies,
    };
  });
  return groepen.sort(
    (a, b) =>
      ERNST_VOLGORDE.indexOf(a.ernst) - ERNST_VOLGORDE.indexOf(b.ernst) ||
      Number(b.productie) - Number(a.productie) ||
      b.lekken.length - a.lekken.length ||
      a.naam.localeCompare(b.naam)
  );
}

/* ---------- Lockfile lezen ---------- */

const naamUitPad = (pad: string) => pad.slice(pad.lastIndexOf("node_modules/") + "node_modules/".length);

export function geinstalleerd(lock: Lockfile): Geinstalleerd[] {
  const uit: Geinstalleerd[] = [];
  for (const [pad, e] of Object.entries(lock.packages)) {
    if (!pad.startsWith("node_modules/") || e.link || !e.version) continue;
    if (e.resolved && !/^https?:/.test(e.resolved)) continue; // lokaal pakket
    uit.push({ naam: naamUitPad(pad), versie: e.version, pad, productie: !e.dev });
  }
  return uit;
}

/** Zoek `naam` vanuit `van` zoals Node dat doet: eerst genest, dan steeds een map hoger. */
function zoek(lock: Lockfile, van: string, naam: string): string | null {
  let basis = van;
  for (;;) {
    const kandidaat = `${basis ? `${basis}/` : ""}node_modules/${naam}`;
    if (lock.packages[kandidaat]) return kandidaat;
    if (!basis) return null;
    const i = basis.lastIndexOf("/node_modules/");
    basis = i === -1 ? "" : basis.slice(0, i);
  }
}

/** Per pad in de lockfile: de directe pakketten die het meenemen. */
export function viaDirect(lock: Lockfile, directe: string[]): Map<string, Set<string>> {
  const via = new Map<string, Set<string>>();
  for (const d of directe) {
    const start = zoek(lock, "", d);
    if (!start) continue;
    const gezien = new Set<string>();
    const rij = [start];
    while (rij.length) {
      const pad = rij.pop()!;
      if (gezien.has(pad)) continue;
      gezien.add(pad);
      if (!via.has(pad)) via.set(pad, new Set());
      via.get(pad)!.add(d);
      const e = lock.packages[pad];
      for (const kind of Object.keys({ ...e?.dependencies, ...e?.optionalDependencies })) {
        const gevonden = zoek(lock, pad, kind);
        if (gevonden) rij.push(gevonden);
      }
    }
  }
  return via;
}

export function directePakketten(pkg: PackageJson, lock: Lockfile): DirectPakket[] {
  const rij = (deps: Record<string, string> | undefined, soort: DirectPakket["soort"]) =>
    Object.entries(deps ?? {}).map(([naam, gevraagd]): DirectPakket => {
      const e = lock.packages[`node_modules/${naam}`];
      return {
        naam,
        soort,
        gevraagd,
        geinstalleerd: e?.version,
        ...(gevraagd.startsWith("file:") || e?.link ? { lokaal: true } : {}),
        ...(PAKKET_UITLEG[naam] ? { uitleg: PAKKET_UITLEG[naam] } : {}),
      };
    });
  return [...rij(pkg.dependencies, "app"), ...rij(pkg.devDependencies, "ontwikkeling")];
}

/* ---------- Bij npm navragen ---------- */

type Fetch = typeof fetch;
const TIME_OUT_MS = 20_000;

interface Advies {
  id: number;
  url: string;
  title: string;
  severity: string;
  vulnerable_versions: string;
}

async function adviezen(f: Fetch, versies: Record<string, string[]>): Promise<Record<string, Advies[]>> {
  const res = await f("https://registry.npmjs.org/-/npm/v1/security/advisories/bulk", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(versies),
    signal: AbortSignal.timeout(TIME_OUT_MS),
  });
  if (!res.ok) throw new Error(`npm-adviezen gaven HTTP ${res.status}`);
  return (await res.json()) as Record<string, Advies[]>;
}

async function nieuwsteVersie(f: Fetch, naam: string): Promise<string | undefined> {
  const res = await f(`https://registry.npmjs.org/${naam.replace("/", "%2f")}/latest`, { signal: AbortSignal.timeout(TIME_OUT_MS) });
  if (!res.ok) return undefined;
  return ((await res.json()) as { version?: string }).version;
}

export async function controleerPakketten(
  pkg: PackageJson,
  lock: Lockfile,
  opties: { fetch?: Fetch; nu?: () => Date } = {}
): Promise<PakketRapport> {
  const f = opties.fetch ?? fetch;
  const fouten: string[] = [];
  const alles = geinstalleerd(lock);
  const direct = directePakketten(pkg, lock);
  const npmExtern = EXTERNE_CODE.filter((e) => e.npm);

  // Alle versies per naam, plus de npm-pakketten die buiten de lockfile om binnenkomen.
  const versies: Record<string, string[]> = {};
  for (const p of alles) (versies[p.naam] ??= []).includes(p.versie) || versies[p.naam].push(p.versie);
  for (const e of npmExtern) (versies[e.npm!] ??= []).push(e.versie);

  let gevonden: Record<string, Advies[]> = {};
  try {
    gevonden = await adviezen(f, versies);
  } catch (err) {
    fouten.push(`Lekken controleren mislukt: ${err instanceof Error ? err.message : String(err)}`);
  }

  const directeNamen = direct.filter((d) => !d.lokaal).map((d) => d.naam);
  const via = viaDirect(lock, directeNamen);
  const lekken: Lek[] = [];
  const sleutel = new Set<string>();
  for (const p of alles) {
    for (const a of gevonden[p.naam] ?? []) {
      if (!versieInBereik(p.versie, a.vulnerable_versions)) continue;
      const k = `${a.id}:${p.naam}:${p.versie}`;
      const viaHier = [...(via.get(p.pad) ?? [])];
      const bestaand = sleutel.has(k) ? lekken.find((l) => `${l.id}:${l.naam}:${l.versie}` === k) : undefined;
      if (bestaand) {
        bestaand.productie ||= p.productie;
        bestaand.via = [...new Set([...bestaand.via, ...viaHier])].sort();
        continue;
      }
      sleutel.add(k);
      const opgelost = opgelostIn(a.vulnerable_versions);
      const boven = nieuwerDan(a.vulnerable_versions);
      lekken.push({
        id: a.id,
        naam: p.naam,
        versie: p.versie,
        ernst: ERNST[a.severity] ?? "matig",
        titel: a.title,
        url: a.url,
        bereik: a.vulnerable_versions,
        productie: p.productie,
        direct: p.pad === `node_modules/${p.naam}` && directeNamen.includes(p.naam),
        via: viaHier.sort(),
        ...(opgelost ? { opgelostIn: opgelost } : {}),
        ...(boven ? { nieuwerDan: boven } : {}),
      });
    }
  }
  lekken.sort(
    (a, b) =>
      ERNST_VOLGORDE.indexOf(a.ernst) - ERNST_VOLGORDE.indexOf(b.ernst) ||
      Number(b.productie) - Number(a.productie) ||
      a.naam.localeCompare(b.naam)
  );

  // Nieuwste versies: los per pakket; een fout hier kost alleen dat ene getal.
  const teVragen = [...directeNamen, ...npmExtern.map((e) => e.npm!)];
  const nieuwste = new Map<string, string>();
  await Promise.all(
    teVragen.map(async (n) => {
      const v = await nieuwsteVersie(f, n).catch(() => undefined);
      if (v) nieuwste.set(n, v);
    })
  );
  if (teVragen.length && nieuwste.size === 0) fouten.push("Nieuwste versies opvragen mislukt.");

  const extern = EXTERNE_CODE.map((e) => ({
    id: e.id,
    ...(e.npm && nieuwste.get(e.npm) ? { nieuwste: nieuwste.get(e.npm) } : {}),
    lekken: e.npm ? (gevonden[e.npm] ?? []).filter((a) => versieInBereik(e.versie, a.vulnerable_versions)).length : 0,
  }));

  return {
    gecontroleerd: (opties.nu?.() ?? new Date()).toISOString(),
    totaal: { geinstalleerd: alles.length, productie: alles.filter((p) => p.productie).length },
    direct: direct.map((d) => (nieuwste.get(d.naam) ? { ...d, nieuwste: nieuwste.get(d.naam) } : d)),
    lekken,
    extern,
    fouten,
  };
}

/** Hoeveel hoofdversies een pakket achterloopt (0 als het bij is of onbekend). */
export function hoofdversiesAchter(geinstalleerd?: string, nieuwste?: string): number {
  if (!geinstalleerd || !nieuwste) return 0;
  return Math.max(0, (parse(nieuwste)?.delen[0] ?? 0) - (parse(geinstalleerd)?.delen[0] ?? 0));
}
