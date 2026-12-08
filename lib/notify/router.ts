import type { Destination, Route } from "./types";

/**
 * Welke bestemmingen een topic krijgt. Een `*` is één deel van het topic; een
 * `*` aan het eind mag ook dieper: `maileon.*` past op `maileon.mailing` en op
 * `maileon.mailing.scheduled`. Alleen `*` past op alles.
 */
export function topicMatches(pattern: string, topic: string): boolean {
  const p = pattern.split(".");
  const t = topic.split(".");
  for (let i = 0; i < p.length; i++) {
    const laatste = i === p.length - 1;
    if (p[i] === "*" && laatste) return t.length >= p.length;
    if (i >= t.length) return false;
    if (p[i] !== "*" && p[i] !== t[i]) return false;
  }
  return p.length === t.length;
}

/** De bestemmingen voor een topic, elk één keer, in de volgorde van de routes. */
export function destinationsFor(topic: string, routes: Route[], destinations: Destination[]): Destination[] {
  const perId = new Map(destinations.map((d) => [d.id, d]));
  const uit = new Map<string, Destination>();
  for (const r of routes) {
    if (!topicMatches(r.topicPattern, topic)) continue;
    const d = perId.get(r.destinationId);
    if (d && !uit.has(d.id)) uit.set(d.id, d);
  }
  return [...uit.values()];
}
