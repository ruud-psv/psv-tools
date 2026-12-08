import type { AdaptiveCard, Notification, Severity } from "../types";

/**
 * Een melding als Adaptive Card 1.5 voor Teams, in PSV-stijl: een rode kop
 * met het embleem, de bron en de titel in wit, daaronder één of twee zinnen,
 * de feiten en hooguit een paar knoppen. Kort en direct, zoals Het Rood-Witte
 * Boekje vraagt; tijden zet de bron al als "dinsdag 8 december, 21.00 uur"
 * (`lib/notify/tijd.ts`).
 *
 * Teams laat een kaart geen eigen kleuren of lettertypes kiezen. Het rood komt
 * daarom uit een plaatje (`public/images/teams/psv-rood.png`) als achtergrond
 * van de kop. De ernst staat als gekleurd woord boven de tekst, in de kleuren
 * die Teams zelf heeft.
 *
 * De afzender ("Werkstromen") en de regel van Microsoft eronder komen van de
 * Workflow, niet van de kaart; die verdwijnen pas met een eigen bot.
 */

/** Plaatjes moeten openbaar zijn; een preview-deployment zit achter inloggen. */
export function afbeeldingenBasis(env: Record<string, string | undefined> = process.env): string {
  return (env.PSV_TOOLS_URL?.trim() || "https://tools.psv.nl").replace(/\/+$/, "");
}

const ERNST: Record<Exclude<Severity, "info">, { woord: string; kleur: string }> = {
  success: { woord: "Gelukt", kleur: "Good" },
  warning: { woord: "Let op", kleur: "Warning" },
  error: { woord: "Fout", kleur: "Attention" },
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

export function renderCard(n: Notification, opties: { basisUrl?: string } = {}): AdaptiveCard {
  const basis = opties.basisUrl ?? afbeeldingenBasis();

  const kop = {
    type: "Container",
    bleed: true,
    backgroundImage: { url: `${basis}/images/teams/psv-rood.png`, fillMode: "Repeat" },
    items: [
      {
        type: "ColumnSet",
        columns: [
          {
            type: "Column",
            width: "auto",
            verticalContentAlignment: "Center",
            items: [{ type: "Image", url: `${basis}/images/teams/psv-embleem-160.png`, altText: "PSV", width: "52px" }],
          },
          {
            type: "Column",
            width: "stretch",
            verticalContentAlignment: "Center",
            items: [
              { type: "TextBlock", text: bronNaam(n.source), size: "Small", weight: "Bolder", color: "Light", spacing: "None" },
              { type: "TextBlock", text: n.title, size: "Large", weight: "Bolder", color: "Light", wrap: true, spacing: "None" },
            ],
          },
        ],
      },
    ],
  };

  const body: Record<string, unknown>[] = [kop];
  if (n.severity !== "info") {
    const e = ERNST[n.severity];
    body.push({ type: "TextBlock", text: e.woord, weight: "Bolder", color: e.kleur, spacing: "Medium" });
  }
  if (n.summary) body.push({ type: "TextBlock", text: n.summary, wrap: true, spacing: n.severity === "info" ? "Medium" : "Small" });
  if (n.facts.length) {
    body.push({ type: "FactSet", spacing: "Medium", separator: true, facts: n.facts.map((f) => ({ title: f.label, value: f.value })) });
  }

  return {
    $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
    type: "AdaptiveCard",
    version: "1.5",
    msteams: { width: "Full" },
    fallbackText: [n.title, n.summary].filter(Boolean).join(" "),
    body,
    ...(n.actions.length && {
      actions: n.actions.map((a, i) => ({ type: "Action.OpenUrl", title: a.label, url: a.url, ...(i === 0 && { style: "positive" }) })),
    }),
  };
}
