/**
 * De notificatielaag van PSV Tools: meldingen uit bronnen (Maileon, later
 * Playable, JW Player, n8n) naar Microsoft Teams. Zie `docs/meldingen.md`.
 *
 * Een bron levert `Notification`s, de router koppelt hun topic aan
 * bestemmingen, de renderer maakt er een Adaptive Card van en een transport
 * bezorgt hem. Bronnen weten niets van Teams; transports niets van bronnen.
 */

export const SEVERITIES = ["info", "success", "warning", "error"] as const;
export type Severity = (typeof SEVERITIES)[number];

export interface NotificationFact {
  label: string;
  value: string;
}

export interface NotificationAction {
  label: string;
  url: string;
}

export interface Notification {
  /** Punt-gescheiden, bron eerst: `maileon.mailing.scheduled`. */
  topic: string;
  title: string;
  summary?: string;
  facts: NotificationFact[];
  actions: NotificationAction[];
  /** Wat dezelfde melding is, over runs heen: `maileon:psv:12345`. */
  dedupeKey: string;
  /**
   * Verandert dit (zoals het verzendmoment bij verzetten), dan gaat de melding
   * opnieuw uit. Zonder version gaat een melding één keer uit.
   */
  version?: string;
  /**
   * Titel en samenvatting voor als een eerdere versie al is verstuurd, zoals
   * "Mailing verplaatst". Zonder dit gaat dezelfde titel nog eens uit.
   */
  changed?: { title: string; summary?: string };
  severity: Severity;
  /** De bron: `maileon`, `n8n`. */
  source: string;
}

export interface NotificationSource {
  id: string;
  /**
   * Alles wat er nu te melden is. De dispatcher filtert wat al verstuurd is.
   * Bij een dry-run bewaart een bron niets van wat hij onthoudt.
   */
  detect(ctx?: { dryRun?: boolean }): Promise<Notification[]>;
  /** Optioneel: wat de laatste `detect` zag, voor de dry-run (zoals ruwe statussen). */
  diagnostics?(): unknown;
}

/* ---------- Bestemmingen en routes ---------- */

export const DESTINATION_TYPES = ["workflow_webhook", "bot_conversation"] as const;
export type DestinationType = (typeof DESTINATION_TYPES)[number];

export interface WorkflowWebhookConfig {
  /** Naam van de env var met de webhook-URL, zoals `TEAMS_WEBHOOK_DM`. Nooit de URL zelf. */
  urlEnv: string;
}

export interface BotConversationConfig {
  /** Sleutel van de opgeslagen conversation reference (bij installatie van de bot). */
  conversationKey: string;
}

export type Destination =
  | { id: string; naam: string; type: "workflow_webhook"; config: WorkflowWebhookConfig }
  | { id: string; naam: string; type: "bot_conversation"; config: BotConversationConfig };

export interface Route {
  id: string;
  /** `maileon.*`, `maileon.mailing.scheduled`, `*`. */
  topicPattern: string;
  destinationId: string;
}

/* ---------- Kaart en transport ---------- */

/** Een Adaptive Card (1.5) als JSON. */
export type AdaptiveCard = Record<string, unknown> & { type: "AdaptiveCard"; version: string };

export interface SendResult {
  ok: boolean;
  status?: number;
  error?: string;
  /** Hoe vaak er gepost is in deze send (1, of 2 na een directe retry). */
  tries: number;
}

export interface Transport {
  send(destination: Destination, card: AdaptiveCard): Promise<SendResult>;
}

/* ---------- Log ---------- */

/** `seeded`: bestond al bij de eerste run van de bron, bewust niet verstuurd. */
export type LogStatus = "sent" | "failed" | "seeded";

export interface LogEntry {
  dedupeKey: string;
  version: string | null;
  topic: string;
  destination: string;
  status: LogStatus;
  /** Pogingen voor deze version. */
  attempts: number;
  sentAt: string | null;
  error: string | null;
  updatedAt: string;
  /** Of een eerdere version ooit is bezorgd (of bij de eerste run vastgelegd); dan geldt `changed`. */
  delivered: boolean;
  /** De melding zoals hij uitging (of uit moest), voor een nieuwe poging. */
  notification: Notification;
}

export const MAX_ATTEMPTS = 3;
