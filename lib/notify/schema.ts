import { z } from "zod";

import { DESTINATION_TYPES, SEVERITIES, type Destination, type Notification, type Route } from "./types";

/**
 * Validatie van wat van buiten komt: meldingen op `/api/notify` (n8n) en
 * bestemmingen en routes uit Beheer.
 */

const tekst = (max: number) => z.string().trim().min(1).max(max);
const httpsUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((u) => {
    try {
      return new URL(u).protocol === "https:";
    } catch {
      return false;
    }
  }, "Moet een https-link zijn.");

export const TOPIC_RE = /^[a-z0-9_-]+(\.[a-z0-9_-]+)*$/;
export const TOPIC_PATTERN_RE = /^(\*|[a-z0-9_-]+)(\.(\*|[a-z0-9_-]+))*$/;

export const notificationSchema = z.object({
  topic: z.string().regex(TOPIC_RE, "Topic: kleine letters, cijfers, - en _, gescheiden door punten.").max(100),
  title: tekst(200),
  summary: z.string().trim().max(2000).optional(),
  facts: z.array(z.object({ label: tekst(60), value: tekst(500) })).max(12).default([]),
  actions: z.array(z.object({ label: tekst(40), url: httpsUrl })).max(4).default([]),
  dedupeKey: tekst(200),
  version: z.string().trim().min(1).max(200).optional(),
  changed: z.object({ title: tekst(200), summary: z.string().trim().max(2000).optional() }).optional(),
  severity: z.enum(SEVERITIES).default("info"),
  source: z.string().regex(/^[a-z0-9_-]+$/).max(40),
});

/** Eén melding, een lijst, of `{ notifications: [...] }`; hooguit 20. */
export const inboundSchema = z
  .union([notificationSchema, z.array(notificationSchema), z.object({ notifications: z.array(notificationSchema) })])
  .transform((v) => (Array.isArray(v) ? v : "notifications" in v ? v.notifications : [v]))
  .refine((l) => l.length >= 1 && l.length <= 20, "Stuur 1 tot 20 meldingen per verzoek.");

export function parseInbound(body: unknown): { ok: true; notifications: Notification[] } | { ok: false; error: string } {
  const r = inboundSchema.safeParse(body);
  if (r.success) return { ok: true, notifications: r.data };
  const eerste = r.error.issues[0];
  return { ok: false, error: `${eerste.path.join(".") || "body"}: ${eerste.message}` };
}

/* ---------- Beheer ---------- */

const ID_RE = /^[a-z0-9-]{1,40}$/;
/** Alleen deze env vars mogen een webhook-URL zijn, zodat Beheer geen andere geheimen kan aanwijzen. */
export const WEBHOOK_ENV_RE = /^TEAMS_WEBHOOK_[A-Z0-9_]{1,40}$/;

export const destinationSchema: z.ZodType<Destination> = z.discriminatedUnion("type", [
  z.object({
    id: z.string().regex(ID_RE),
    naam: tekst(60),
    type: z.literal("workflow_webhook"),
    config: z.object({ urlEnv: z.string().regex(WEBHOOK_ENV_RE, "De env var moet beginnen met TEAMS_WEBHOOK_.") }),
  }),
  z.object({
    id: z.string().regex(ID_RE),
    naam: tekst(60),
    type: z.literal("bot_conversation"),
    config: z.object({ conversationKey: tekst(200) }),
  }),
]);

export const routeSchema: z.ZodType<Route> = z.object({
  id: z.string().regex(ID_RE),
  topicPattern: z.string().regex(TOPIC_PATTERN_RE, "Patroon: zoals maileon.* of maileon.mailing.scheduled.").max(100),
  destinationId: z.string().regex(ID_RE),
});

export { DESTINATION_TYPES };
