import { NIEUW_HREF, nieuwContext, nieuwVoor } from "@/lib/nieuw";
import { ASSISTENT_HREF } from "@/lib/assistent-start";
import type { ChatTool } from "./toegang";

export const NIEUW_TOOL_NAAM = "wat_is_er_nieuw";

export const NIEUW_TOOL_LABEL = "Wat is er nieuw";

const BESCHRIJVING =
  "De nieuwe tools en functies van PSV Tools, nieuwste eerst, met per melding de datum, de soort, een korte uitleg en de pagina. Alleen meldingen over pagina's die deze collega mag zien. Gebruik deze tool bij vragen als 'wat is er nieuw?', 'wat kan Tools sinds kort?' of 'wat is er veranderd aan Paid Ads?'. Vertel het in gewone taal: wat je nu kunt en waarom dat handig is.";

/**
 * De tool waarmee de assistent "Wat is er nieuw" (`lib/nieuw.ts`) voorleest.
 * Iedereen met de assistent krijgt hem; welke meldingen erin staan, hangt af
 * van de pagina's die de collega mag zien.
 */
export function nieuwTool(pages: readonly string[]): ChatTool {
  return {
    name: NIEUW_TOOL_NAAM,
    label: NIEUW_TOOL_LABEL,
    page: ASSISTENT_HREF,
    href: NIEUW_HREF,
    description: BESCHRIJVING,
    inputSchema: { type: "object", properties: {}, required: [] },
    lees: () => ({ invoer: {} }),
    run: async () => nieuwContext(nieuwVoor(pages)),
    soort: "pagina",
    vatSamen: () => {
      const aantal = nieuwVoor(pages).length;
      return `${aantal} ${aantal === 1 ? "melding" : "meldingen"}`;
    },
  };
}
