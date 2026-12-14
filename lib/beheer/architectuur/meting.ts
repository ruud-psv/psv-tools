import { BLOB_MAPPEN, mapVoorPad } from "./register";

/**
 * De omvang van Vercel Blob, per map uit het register. Een bestand dat onder
 * geen enkele map valt, komt in een eigen regel "niet geregistreerd" met zijn
 * eerste mapnaam, zodat een nieuwe map meteen opvalt.
 */

export interface BlobBestand {
  pathname: string;
  size: number;
  uploadedAt: Date | string;
}

export interface MapMeting {
  prefix: string;
  /** False als de map niet in het register staat. */
  geregistreerd: boolean;
  aantal: number;
  bytes: number;
  laatstGewijzigd: string | null;
}

export interface OpslagMeting {
  gemeten: string;
  totaal: { aantal: number; bytes: number };
  mappen: MapMeting[];
  /** De meting is gestopt bij het maximum aantal pagina's. */
  onvolledig?: boolean;
}

/** Groepeert de bestanden per map. Pure functie, voor de tests. */
export function telPerMap(bestanden: Iterable<BlobBestand>, gemeten: string): OpslagMeting {
  const per = new Map<string, MapMeting>();
  for (const m of BLOB_MAPPEN) per.set(m.prefix, { prefix: m.prefix, geregistreerd: true, aantal: 0, bytes: 0, laatstGewijzigd: null });
  let aantal = 0;
  let bytes = 0;
  for (const b of bestanden) {
    aantal++;
    bytes += b.size;
    const map = mapVoorPad(b.pathname);
    const sleutel = map ? map.prefix : `${b.pathname.split("/")[0]}${b.pathname.includes("/") ? "/" : ""}`;
    let rij = per.get(sleutel);
    if (!rij) {
      rij = { prefix: sleutel, geregistreerd: false, aantal: 0, bytes: 0, laatstGewijzigd: null };
      per.set(sleutel, rij);
    }
    rij.aantal++;
    rij.bytes += b.size;
    const moment = new Date(b.uploadedAt).toISOString();
    if (!rij.laatstGewijzigd || moment > rij.laatstGewijzigd) rij.laatstGewijzigd = moment;
  }
  const mappen = [...per.values()].sort((a, b) => b.bytes - a.bytes || a.prefix.localeCompare(b.prefix));
  return { gemeten, totaal: { aantal, bytes }, mappen };
}

/** Zoveel pagina's van duizend bestanden; daarboven stopt de meting en staat er "onvolledig". */
const MAX_PAGINAS = 400;

/** Loopt alle bestanden in Vercel Blob langs. */
export async function meetBlob(nu: () => Date = () => new Date()): Promise<OpslagMeting> {
  const { list } = await import("@vercel/blob");
  const bestanden: BlobBestand[] = [];
  let cursor: string | undefined;
  let paginas = 0;
  do {
    const pagina = await list({ cursor, limit: 1000 });
    for (const b of pagina.blobs) bestanden.push({ pathname: b.pathname, size: b.size, uploadedAt: b.uploadedAt });
    cursor = pagina.hasMore ? pagina.cursor : undefined;
    paginas++;
  } while (cursor && paginas < MAX_PAGINAS);
  const meting = telPerMap(bestanden, nu().toISOString());
  if (cursor) meting.onvolledig = true;
  return meting;
}
