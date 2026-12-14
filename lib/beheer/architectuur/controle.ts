import { DIENSTEN, type Dienst } from "./register";
import { isIngesteld, ontbrekendeSleutels, zonderGeheimen, type Env } from "./status";

/**
 * Lichte controles per dienst: kan PSV Tools er nu bij? Elke controle doet één
 * leesverzoek (een token ophalen, een lijst van één, het eigen account) en
 * schrijft nooit iets. De uitkomst gaat met de vorige samen
 * (`voegSamen`), zodat het laatste succes en de laatste fout bewaard blijven.
 *
 * Draait elke nacht (`/api/cron/architectuur`) en met de knop in Beheer.
 */

export type ControleStatus = "ok" | "fout" | "niet-ingesteld" | "geen-controle";

export interface ControleUitkomst {
  status: ControleStatus;
  melding?: string;
  gecontroleerd: string;
  duurMs?: number;
  laatsteSucces?: string;
  laatsteFout?: string;
  laatsteFoutMelding?: string;
  /** Sinds wanneer de controle onafgebroken faalt. */
  storingSinds?: string;
}

export type ControleUitslag = Record<string, ControleUitkomst>;

/** Eén controle: gooit een fout als de dienst niet bereikbaar is, en geeft anders een korte tekst. */
export type Controle = (env: Env, signal: AbortSignal) => Promise<string>;

const TIME_OUT_MS = 15_000;
const MAX_MELDING = 240;

async function ok(res: Response, wat: string): Promise<void> {
  if (res.ok) return;
  const tekst = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 160);
  throw new Error(`${wat}: HTTP ${res.status}${tekst ? ` (${tekst})` : ""}`);
}

/** De controles per dienst-id. Diensten zonder controle krijgen alleen een sleutelcheck. */
export const CONTROLES: Record<string, Controle> = {
  async blob() {
    const { list } = await import("@vercel/blob");
    await list({ limit: 1 });
    return "Lijst opvragen lukt.";
  },

  async bunny(env, signal) {
    const zones: [string, string | undefined, string | undefined, string | undefined][] = [
      ["openbaar", env.BUNNY_STORAGE_ZONE, env.BUNNY_STORAGE_API_KEY, env.BUNNY_STORAGE_HOST],
      ["groepsfoto", env.GROEPSFOTO_BUNNY_STORAGE_ZONE, env.GROEPSFOTO_BUNNY_STORAGE_KEY, env.GROEPSFOTO_BUNNY_STORAGE_HOST],
      ["fotomoment", env.FOTOMOMENT_BUNNY_STORAGE_ZONE, env.FOTOMOMENT_BUNNY_STORAGE_KEY, env.FOTOMOMENT_BUNNY_STORAGE_HOST],
    ];
    const bereikt: string[] = [];
    for (const [naam, zone, sleutel, host] of zones) {
      if (!zone?.trim() || !sleutel?.trim()) continue;
      const res = await fetch(`https://${host?.trim() || "storage.bunnycdn.com"}/${zone.trim()}/`, {
        headers: { AccessKey: sleutel.trim(), Accept: "application/json" },
        cache: "no-store",
        signal,
      });
      await ok(res, `zone ${naam}`);
      bereikt.push(naam);
    }
    return `Zones bereikbaar: ${bereikt.join(", ") || "geen ingesteld"}.`;
  },

  async anthropic() {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ timeout: TIME_OUT_MS, maxRetries: 0 });
    const pagina = await client.models.list({ limit: 1 });
    return pagina.data.length ? "Modellen opvragen lukt." : "Verbonden, maar geen modellen.";
  },

  async replicate(env, signal) {
    const basis = (env.REPLICATE_API_BASE?.trim() || "https://api.replicate.com/v1").replace(/\/+$/, "");
    const res = await fetch(`${basis}/account`, {
      headers: { Authorization: `Bearer ${env.REPLICATE_API_TOKEN?.trim()}` },
      cache: "no-store",
      signal,
    });
    await ok(res, "account");
    return "Account opvragen lukt.";
  },

  async ringside() {
    const { getRingsideToken } = await import("@/lib/ringside/auth");
    await getRingsideToken();
    return "Inloggen bij Locksmith lukt.";
  },

  async maileon(env, signal) {
    const { maileonApi } = await import("@/lib/maileon/client");
    const vandaag = new Date().toISOString().slice(0, 10);
    const mailings = await maileonApi({ apiKey: env.MAILEON_API_KEY!.trim() }, signal).mailingsSinds(vandaag);
    return `Mailings opvragen lukt (${mailings.length} vanaf vandaag).`;
  },

  async playable(env, signal) {
    const { PLAYABLE_HOST, LEES_SCOPES } = await import("@/lib/playable/rapport");
    const res = await fetch(`${PLAYABLE_HOST}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        grant_type: "client_credentials",
        client_id: env.PLAYABLE_CLIENT_ID?.trim(),
        client_secret: env.PLAYABLE_SECRET?.trim(),
        scope: LEES_SCOPES,
      }),
      cache: "no-store",
      signal,
    });
    await ok(res, "inloggen");
    return "Inloggen lukt.";
  },

  async asana(env, signal) {
    const token = (env.ASANA_MVA || env.ASANA_TOKEN)?.trim();
    const res = await fetch("https://app.asana.com/api/1.0/users/me?opt_fields=gid", {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
      signal,
    });
    await ok(res, "eigen account");
    return "Eigen account opvragen lukt.";
  },

  async meta(env, signal) {
    const { metaApi } = await import("@/lib/meta-ads/client");
    const { metaConfig } = await import("@/lib/meta-ads/rapport");
    const account = await metaApi(metaConfig(env), signal).account();
    const naam = (account as { name?: unknown } | null)?.name;
    return `Advertentieaccount bereikbaar${typeof naam === "string" && naam ? `: ${naam}` : ""}.`;
  },

  async ga4(env) {
    const { gaSites, gaClient, gaApi } = await import("@/lib/google-analytics/client");
    const sites = gaSites(env);
    if (!sites.length) throw new Error("Geen GA_PROPERTY_* ingesteld.");
    await gaApi(gaClient()).getMetadata(`properties/${sites[0].propertyId}/metadata`);
    return `Property van ${sites[0].label} bereikbaar (${sites.length} ingesteld).`;
  },

  async jwplayer(env, signal) {
    const { leesSites } = await import("@/lib/jwplayer/sites");
    const site = leesSites(env)[0];
    if (!site) throw new Error("Geen site ingesteld.");
    const res = await fetch(`https://api.jwplayer.com/v2/sites/${encodeURIComponent(site.id)}/media/?page=1&page_length=1`, {
      headers: { Authorization: `Bearer ${env.JWPLAYER_SECRET?.trim()}`, Accept: "application/json" },
      cache: "no-store",
      signal,
    });
    await ok(res, "media");
    return `Site ${site.label || site.id} bereikbaar.`;
  },

  async blueconic(env) {
    const { blueconicApi, blueconicConfig } = await import("@/lib/fans/blueconic");
    await blueconicApi(blueconicConfig(env)).tokenInfo();
    return "Inloggen lukt.";
  },

  async fileflow() {
    const { categorieen } = await import("@/lib/fileflow/client");
    const lijst = await categorieen();
    return `Categorieën opvragen lukt (${lijst.length}).`;
  },
};

/** Of er voor deze dienst een controle is; houdt het register en dit bestand gelijk. */
export function heeftControle(d: Dienst): boolean {
  return Boolean(CONTROLES[d.id]);
}

async function controleer(d: Dienst, env: Env, nu: () => Date): Promise<ControleUitkomst> {
  const gecontroleerd = nu().toISOString();
  const controle = CONTROLES[d.id];
  if (!controle) return { status: "geen-controle", gecontroleerd };
  if (!isIngesteld(d, env)) {
    return { status: "niet-ingesteld", gecontroleerd, melding: `Ontbreekt: ${ontbrekendeSleutels(d, env).join(", ")}.` };
  }
  const start = Date.now();
  const signal = AbortSignal.timeout(TIME_OUT_MS);
  try {
    const melding = await controle(env, signal);
    return { status: "ok", gecontroleerd, melding, duurMs: Date.now() - start };
  } catch (err) {
    const ruw = err instanceof Error ? err.message : String(err);
    const tekst = zonderGeheimen(ruw, env).replace(/\s+/g, " ").trim().slice(0, MAX_MELDING);
    return { status: "fout", gecontroleerd, melding: tekst || "Onbekende fout.", duurMs: Date.now() - start };
  }
}

/** Voegt een nieuwe uitkomst samen met de vorige: laatste succes, laatste fout en sinds wanneer het misgaat. */
export function voegSamen(nieuw: ControleUitkomst, vorig?: ControleUitkomst): ControleUitkomst {
  const uit: ControleUitkomst = { ...nieuw };
  uit.laatsteSucces = nieuw.status === "ok" ? nieuw.gecontroleerd : vorig?.laatsteSucces;
  if (nieuw.status === "fout") {
    uit.laatsteFout = nieuw.gecontroleerd;
    uit.laatsteFoutMelding = nieuw.melding;
    uit.storingSinds = vorig?.status === "fout" ? (vorig.storingSinds ?? vorig.gecontroleerd) : nieuw.gecontroleerd;
  } else {
    uit.laatsteFout = vorig?.laatsteFout;
    uit.laatsteFoutMelding = vorig?.laatsteFoutMelding;
  }
  for (const k of Object.keys(uit) as (keyof ControleUitkomst)[]) if (uit[k] === undefined) delete uit[k];
  return uit;
}

/** Controleert alle diensten tegelijk en voegt de uitkomst samen met de vorige. */
export async function controleerAlles(
  env: Env,
  vorig: ControleUitslag = {},
  opties: { nu?: () => Date; diensten?: Dienst[] } = {}
): Promise<ControleUitslag> {
  const nu = opties.nu ?? (() => new Date());
  const diensten = opties.diensten ?? DIENSTEN;
  const uitkomsten = await Promise.all(diensten.map((d) => controleer(d, env, nu)));
  const uit: ControleUitslag = {};
  diensten.forEach((d, i) => (uit[d.id] = voegSamen(uitkomsten[i], vorig[d.id])));
  return uit;
}
