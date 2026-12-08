import type { AdaptiveCard, Notification, Severity } from "../types";

/**
 * Een melding als Adaptive Card 1.5 voor Teams. Kort en direct, zoals Het
 * Rood-Witte Boekje vraagt: bron, titel, één of twee zinnen, de feiten en
 * hooguit een paar knoppen. Tijden zet de bron al in de vorm "dinsdag 8
 * december, 21.00 uur" (`lib/notify/tijd.ts`).
 *
 * Kleur kan een kaart niet vrij kiezen; Teams kent alleen stijlen. Fouten
 * krijgen `attention` (rood), waarschuwingen `warning`, gelukt `good`, de rest
 * een rustige `emphasis`.
 */

const STIJL: Record<Severity, string> = {
  info: "emphasis",
  success: "good",
  warning: "warning",
  error: "attention",
};

const BRONNAAM: Record<string, string> = {
  maileon: "Maileon",
  playable: "Playable",
  jwplayer: "JW Player",
  n8n: "n8n",
  "psv-tools": "PSV Tools",
};

export function bronNaam(source: string): string {
  return BRONNAAM[source] ?? source.charAt(0).toUpperCase() + source.slice(1);
}

export function renderCard(n: Notification): AdaptiveCard {
  const body: Record<string, unknown>[] = [
    {
      type: "Container",
      style: STIJL[n.severity],
      bleed: true,
      items: [
        { type: "TextBlock", text: bronNaam(n.source), size: "Small", weight: "Bolder", isSubtle: true, spacing: "None" },
        { type: "TextBlock", text: n.title, size: "Large", weight: "Bolder", wrap: true, spacing: "Small" },
      ],
    },
  ];
  if (n.summary) body.push({ type: "TextBlock", text: n.summary, wrap: true, spacing: "Medium" });
  if (n.facts.length) {
    body.push({ type: "FactSet", spacing: "Medium", facts: n.facts.map((f) => ({ title: f.label, value: f.value })) });
  }

  return {
    $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
    type: "AdaptiveCard",
    version: "1.5",
    msteams: { width: "Full" },
    fallbackText: [n.title, n.summary].filter(Boolean).join(" "),
    body,
    ...(n.actions.length && { actions: n.actions.map((a) => ({ type: "Action.OpenUrl", title: a.label, url: a.url })) }),
  };
}
