import { renderCard } from "./render/adaptive-card";
import { destinationsFor, topicMatches } from "./router";
import { needsRetry, type NotifyStore } from "./store";
import type { TransportFor } from "./transports";
import { MAX_ATTEMPTS, type AdaptiveCard, type Destination, type LogEntry, type Notification, type NotificationSource, type Route } from "./types";

/**
 * Van meldingen naar Teams: routeren, ontdubbelen, versturen en loggen.
 *
 * Per melding en bestemming:
 * - Nieuw: versturen.
 * - Zelfde version, al verstuurd (of vastgelegd bij de eerste run): niets.
 * - Andere version: opnieuw versturen; was er al iets bezorgd, dan met de
 *   `changed`-titel ("Mailing verplaatst").
 * - Mislukt: de volgende run opnieuw, tot `MAX_ATTEMPTS` pogingen. Het
 *   transport probeert bij 429/5xx zelf al één keer direct opnieuw.
 */

export type Outcome = "sent" | "failed" | "skipped" | "seeded" | "dry-run";

export interface DeliveryResult {
  dedupeKey: string;
  topic: string;
  destination: string;
  outcome: Outcome;
  version: string | null;
  attempts?: number;
  error?: string;
  /** Alleen bij een dry-run. */
  card?: AdaptiveCard;
}

export interface DispatchDeps {
  store: NotifyStore;
  transportFor: TransportFor;
  now?: () => Date;
}

export interface DispatchOptions {
  dryRun?: boolean;
  /**
   * Alleen vastleggen, niet versturen: de eerste run van een bron naar een
   * bestemming, zodat wat er al lag niet in één keer het kanaal in gaat.
   */
  seed?: (destination: Destination, topic: string) => boolean;
}

function metWijziging(n: Notification): Notification {
  if (!n.changed) return n;
  return { ...n, title: n.changed.title, summary: n.changed.summary ?? n.summary };
}

async function verstuur(
  deps: DispatchDeps,
  dest: Destination,
  n: Notification,
  attempts: number,
  delivered: boolean,
  dryRun: boolean
): Promise<DeliveryResult> {
  const card = renderCard(n);
  const basis = { dedupeKey: n.dedupeKey, topic: n.topic, destination: dest.id, version: n.version ?? null, attempts };
  if (dryRun) return { ...basis, outcome: "dry-run", card };

  const res = await deps.transportFor(dest).send(dest, card);
  const nu = (deps.now?.() ?? new Date()).toISOString();
  const entry: LogEntry = {
    dedupeKey: n.dedupeKey,
    version: n.version ?? null,
    topic: n.topic,
    destination: dest.id,
    status: res.ok ? "sent" : "failed",
    attempts,
    sentAt: res.ok ? nu : null,
    error: res.ok ? null : (res.error ?? "Onbekende fout"),
    updatedAt: nu,
    delivered: delivered || res.ok,
    notification: n,
  };
  await deps.store.putLog(entry);
  if (!res.ok) console.warn(`[notify] ${n.dedupeKey} → ${dest.id} mislukt (poging ${attempts}): ${entry.error}`);
  return { ...basis, outcome: res.ok ? "sent" : "failed", ...(entry.error && { error: entry.error }) };
}

export async function dispatch(deps: DispatchDeps, notifications: Notification[], opties: DispatchOptions = {}): Promise<DeliveryResult[]> {
  const { destinations, routes } = await deps.store.getConfig();
  const uit: DeliveryResult[] = [];

  for (const n of notifications) {
    const version = n.version ?? null;
    for (const dest of destinationsFor(n.topic, routes, destinations)) {
      const vorige = await deps.store.getLog(n.dedupeKey, dest.id);
      const basis = { dedupeKey: n.dedupeKey, topic: n.topic, destination: dest.id, version };

      if (opties.seed?.(dest, n.topic)) {
        if (!vorige && !opties.dryRun) {
          const nu = (deps.now?.() ?? new Date()).toISOString();
          await deps.store.putLog({ ...basis, status: "seeded", attempts: 0, sentAt: null, error: null, updatedAt: nu, delivered: true, notification: n });
        }
        uit.push({ ...basis, outcome: "seeded" });
        continue;
      }

      if (vorige && vorige.version === version) {
        if (needsRetry(vorige)) {
          uit.push(await verstuur(deps, dest, vorige.notification, vorige.attempts + 1, vorige.delivered, Boolean(opties.dryRun)));
        } else {
          uit.push({ ...basis, outcome: "skipped", attempts: vorige.attempts });
        }
        continue;
      }

      const eerderBezorgd = Boolean(vorige && (vorige.delivered || vorige.status !== "failed"));
      const melding = eerderBezorgd ? metWijziging(n) : n;
      uit.push(await verstuur(deps, dest, melding, 1, eerderBezorgd, Boolean(opties.dryRun)));
    }
  }
  return uit;
}

/**
 * Nieuwe pogingen voor mislukte meldingen die in deze run niet langskwamen,
 * zoals een melding van n8n. Meldingen van een bron die deze run gewoon
 * draaide, slaan we over: komt zo'n melding niet meer langs (een mailing die
 * niet meer ingepland staat), dan is hij niet meer waar.
 */
export async function retryFailed(
  deps: DispatchDeps,
  alGedaan: Set<string>,
  opties: { dryRun?: boolean; bronnenGedraaid?: Set<string> } = {}
): Promise<DeliveryResult[]> {
  const { destinations } = await deps.store.getConfig();
  const perId = new Map(destinations.map((d) => [d.id, d]));
  const uit: DeliveryResult[] = [];
  for (const e of await deps.store.listRetries()) {
    if (alGedaan.has(`${e.dedupeKey}|${e.destination}`) || e.attempts >= MAX_ATTEMPTS) continue;
    if (opties.bronnenGedraaid?.has(e.notification.source)) continue;
    const dest = perId.get(e.destination);
    if (!dest) continue;
    uit.push(await verstuur(deps, dest, e.notification, e.attempts + 1, e.delivered, Boolean(opties.dryRun)));
  }
  return uit;
}

export interface SourceRun {
  source: string;
  error?: string;
  /** Routes die voor het eerst langs deze bron kwamen: wat er lag is vastgelegd, niet verstuurd. */
  seededRoutes: string[];
  results: DeliveryResult[];
  /** Alleen bij een dry-run: elke melding van de bron met zijn kaart, ook zonder route. */
  preview?: { dedupeKey: string; topic: string; version: string | null; card: AdaptiveCard }[];
  diagnostics?: unknown;
}

/** Wat een bron onthoudt over vastleggen: welke routes zijn eerste run al hadden. */
interface SeedState {
  routes: string[];
}
const seedSleutel = (id: string) => `seeded-${id}`;

/** Of een route meldingen van deze bron kan krijgen: het eerste deel is `*` of de bron. */
export function routeVoorBron(route: Route, bronId: string): boolean {
  const eerste = route.topicPattern.split(".")[0];
  return eerste === "*" || eerste === bronId;
}

/**
 * Alle bronnen één keer: detecteren, versturen, en daarna de mislukte van
 * eerder opnieuw. Een bron die faalt, houdt de andere niet tegen.
 *
 * Eerste run: komt een route voor het eerst langs een bron (een nieuwe bron,
 * of een nieuwe route in Beheer), dan legt de run vast wat er al lag zonder
 * te versturen. Alleen wat daarna verschijnt of verandert, gaat uit.
 */
export async function runSources(
  deps: DispatchDeps,
  sources: NotificationSource[],
  opties: { dryRun?: boolean } = {}
): Promise<{ sources: SourceRun[]; retries: DeliveryResult[] }> {
  const runs: SourceRun[] = [];
  const gedaan = new Set<string>();
  const gedraaid = new Set<string>();
  const { routes } = await deps.store.getConfig();

  for (const bron of sources) {
    try {
      const meldingen = await bron.detect({ dryRun: opties.dryRun });
      const bekend = new Set((await deps.store.getSourceState<SeedState>(seedSleutel(bron.id)))?.routes ?? []);
      const relevant = routes.filter((r) => routeVoorBron(r, bron.id));
      const nieuw = new Set(relevant.filter((r) => !bekend.has(r.id)).map((r) => r.id));
      // Vastleggen als élke route van dit topic naar deze bestemming nieuw is.
      const seed = (dest: Destination, topic: string) => {
        const via = routes.filter((r) => r.destinationId === dest.id && topicMatches(r.topicPattern, topic));
        return via.length > 0 && via.every((r) => nieuw.has(r.id));
      };
      const results = await dispatch(deps, meldingen, { dryRun: opties.dryRun, seed });
      if (nieuw.size && !opties.dryRun) {
        await deps.store.saveSourceState(seedSleutel(bron.id), { routes: [...new Set([...bekend, ...relevant.map((r) => r.id)])] } satisfies SeedState);
      }
      for (const r of results) gedaan.add(`${r.dedupeKey}|${r.destination}`);
      gedraaid.add(bron.id);
      runs.push({
        source: bron.id,
        seededRoutes: [...nieuw],
        results,
        ...(opties.dryRun && {
          preview: meldingen.map((n) => ({ dedupeKey: n.dedupeKey, topic: n.topic, version: n.version ?? null, card: renderCard(n) })),
          diagnostics: bron.diagnostics?.(),
        }),
      });
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      console.error(`[notify] bron ${bron.id} mislukt:`, error);
      runs.push({ source: bron.id, seededRoutes: [], error, results: [] });
    }
  }

  const retries = await retryFailed(deps, gedaan, { dryRun: opties.dryRun, bronnenGedraaid: gedraaid });
  return { sources: runs, retries };
}
