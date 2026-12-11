/**
 * Opslag van het meten. PSV Tools heeft geen database; alles staat als privé
 * JSON in Vercel Blob (`blobGebruikStore`), in de tests in het geheugen
 * (`memoryGebruikStore`). Alle paden zijn relatief aan de map van de omgeving:
 * `gebruik/` in productie, `gebruik-test/` in previews en lokaal, zodat
 * testen de echte cijfers niet raakt.
 *
 * - `instellingen.json`: meten aan of uit, admins meetellen.
 * - `ruw/<dag>/<uur>/<tijd>-<willekeurig>.json`: één bestand per batch, zodat
 *   schrijvers elkaar nooit in de weg zitten. Na 30 dagen opgeruimd.
 * - `uur/<dag>/<uur>-<bronnen>.json`: de optelling van een uur, met in de naam
 *   uit hoeveel ruwe bestanden. Na 30 dagen opgeruimd.
 * - `dag/<dag>.json`: de optelling van een dag. 25 maanden bewaard.
 * - `gebruikers.json`: per pseudoniem de eerste en laatste dag, en per tool de
 *   eerste dag (voor nieuwe en terugkerende gebruikers).
 * - `status.json`: wanneer de cron voor het laatst heeft bijgewerkt.
 */

export interface BlobInfo {
  pathname: string;
  uploadedAt: Date;
}

export interface GebruikStore {
  lees<T>(pad: string): Promise<T | null>;
  schrijf(pad: string, data: unknown): Promise<void>;
  /** Alle bestanden onder een prefix, met paden relatief aan de map van de omgeving. */
  lijst(prefix: string): Promise<BlobInfo[]>;
  verwijder(paden: string[]): Promise<void>;
}

/** De map van de omgeving: alleen productie telt echt. */
export function gebruikMap(env: Record<string, string | undefined> = process.env): string {
  return env.VERCEL_ENV === "production" ? "gebruik/" : "gebruik-test/";
}

/* ---------- Geheugen (tests) ---------- */

export function memoryGebruikStore(klok: () => Date = () => new Date()): GebruikStore & { bestanden: Map<string, { data: string; uploadedAt: Date }> } {
  const bestanden = new Map<string, { data: string; uploadedAt: Date }>();
  return {
    bestanden,
    async lees<T>(pad: string) {
      const b = bestanden.get(pad);
      return b ? (JSON.parse(b.data) as T) : null;
    },
    async schrijf(pad, data) {
      bestanden.set(pad, { data: JSON.stringify(data), uploadedAt: klok() });
    },
    async lijst(prefix) {
      return [...bestanden.entries()]
        .filter(([pad]) => pad.startsWith(prefix))
        .map(([pathname, b]) => ({ pathname, uploadedAt: b.uploadedAt }))
        .sort((a, b) => (a.pathname < b.pathname ? -1 : 1));
    },
    async verwijder(paden) {
      for (const p of paden) bestanden.delete(p);
    },
  };
}

/* ---------- Vercel Blob ---------- */

export function blobGebruikStore(map: string = gebruikMap()): GebruikStore {
  // Pas laden als het nodig is, zodat de tests (met de geheugenversie) geen Blob nodig hebben.
  const blob = () => import("@vercel/blob");
  return {
    async lees<T>(pad: string) {
      const { readPrivateBlob } = await import("../blob/read");
      const bytes = await readPrivateBlob(`${map}${pad}`);
      return bytes ? (JSON.parse(bytes.toString("utf8")) as T) : null;
    },
    async schrijf(pad, data) {
      const { put } = await blob();
      await put(`${map}${pad}`, JSON.stringify(data), {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/json",
      });
    },
    async lijst(prefix) {
      const { list } = await blob();
      const uit: BlobInfo[] = [];
      let cursor: string | undefined;
      do {
        const pagina = await list({ prefix: `${map}${prefix}`, cursor, limit: 1000 });
        uit.push(...pagina.blobs.map((b) => ({ pathname: b.pathname.slice(map.length), uploadedAt: new Date(b.uploadedAt) })));
        cursor = pagina.hasMore ? pagina.cursor : undefined;
      } while (cursor);
      return uit;
    },
    async verwijder(paden) {
      if (paden.length === 0) return;
      const { del } = await blob();
      for (let i = 0; i < paden.length; i += 500) {
        await del(paden.slice(i, i + 500).map((p) => `${map}${p}`));
      }
    },
  };
}
