import type { ControleUitslag } from "./controle";
import type { OpslagMeting } from "./meting";
import type { PakketRapport } from "./pakketten";

/**
 * Opslag van Beheer > Architectuur in Vercel Blob, onder `architectuur/`:
 *
 * - `architectuur/controle.json`: de laatste uitkomst per dienst.
 * - `architectuur/metingen/<JJJJ-MM-DD>.json`: één meting per dag; een tweede
 *   meting op dezelfde dag vervangt de eerste. Zo groeit de geschiedenis met
 *   één klein bestand per dag.
 * - `architectuur/pakketten.json`: de laatste controle van de npm-pakketten.
 */

export interface ArchitectuurStore {
  leesControle(): Promise<ControleUitslag>;
  bewaarControle(uitslag: ControleUitslag): Promise<void>;
  bewaarMeting(meting: OpslagMeting): Promise<void>;
  /** De metingen van de laatste `dagen` dagen, oudste eerst. */
  leesMetingen(dagen: number): Promise<OpslagMeting[]>;
  leesPakketten(): Promise<PakketRapport | null>;
  bewaarPakketten(rapport: PakketRapport): Promise<void>;
}

const CONTROLE = "architectuur/controle.json";
const METINGEN = "architectuur/metingen/";
const PAKKETTEN = "architectuur/pakketten.json";

async function leesJson<T>(pad: string): Promise<T | null> {
  const { get } = await import("@vercel/blob");
  const res = await get(pad, { access: "private", useCache: false });
  if (!res?.stream) return null;
  return JSON.parse(await new Response(res.stream).text()) as T;
}

async function schrijfJson(pad: string, data: unknown): Promise<void> {
  const { put } = await import("@vercel/blob");
  await put(pad, JSON.stringify(data), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

export function blobArchitectuurStore(): ArchitectuurStore {
  return {
    async leesControle() {
      try {
        return (await leesJson<ControleUitslag>(CONTROLE)) ?? {};
      } catch (err) {
        // Een nog niet bestaand bestand geeft bij sommige versies een fout in plaats van null.
        if (err instanceof Error && /not found|404/i.test(err.message)) return {};
        throw err;
      }
    },
    bewaarControle: (uitslag) => schrijfJson(CONTROLE, uitslag),
    async leesPakketten() {
      try {
        return await leesJson<PakketRapport>(PAKKETTEN);
      } catch (err) {
        if (err instanceof Error && /not found|404/i.test(err.message)) return null;
        throw err;
      }
    },
    bewaarPakketten: (rapport) => schrijfJson(PAKKETTEN, rapport),
    bewaarMeting: (meting) => schrijfJson(`${METINGEN}${meting.gemeten.slice(0, 10)}.json`, meting),
    async leesMetingen(dagen) {
      const { list } = await import("@vercel/blob");
      const paden: string[] = [];
      let cursor: string | undefined;
      do {
        const pagina = await list({ prefix: METINGEN, cursor, limit: 1000 });
        paden.push(...pagina.blobs.map((b) => b.pathname));
        cursor = pagina.hasMore ? pagina.cursor : undefined;
      } while (cursor);
      const recent = paden.sort().slice(-dagen);
      const metingen = await Promise.all(recent.map((p) => leesJson<OpslagMeting>(p).catch(() => null)));
      return metingen.filter((m): m is OpslagMeting => Boolean(m));
    },
  };
}

/** Voor de tests. */
export function geheugenArchitectuurStore(): ArchitectuurStore & {
  metingen: Map<string, OpslagMeting>;
  controle: ControleUitslag;
  pakketten: PakketRapport | null;
} {
  const metingen = new Map<string, OpslagMeting>();
  const self = {
    metingen,
    controle: {} as ControleUitslag,
    pakketten: null as PakketRapport | null,
    async leesPakketten() {
      return self.pakketten;
    },
    async bewaarPakketten(rapport: PakketRapport) {
      self.pakketten = rapport;
    },
    async leesControle() {
      return self.controle;
    },
    async bewaarControle(uitslag: ControleUitslag) {
      self.controle = uitslag;
    },
    async bewaarMeting(meting: OpslagMeting) {
      metingen.set(meting.gemeten.slice(0, 10), meting);
    },
    async leesMetingen(dagen: number) {
      return [...metingen.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-dagen).map(([, m]) => m);
    },
  };
  return self;
}
