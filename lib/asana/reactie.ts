import { escapeAsana } from "./client";
import type { Punt } from "./brief";
import { kortCitaat, VELD_NAAM, type Aanpassing } from "./feedback-tekst";

/**
 * De reactie die PSV Tools in Asana zet nadat het concept in Maileon staat.
 * Asana accepteert in `html_text` alleen een paar tags (onder meer strong,
 * code, a, ul, li); een regeleinde blijft een regeleinde.
 */
export function conceptReactie(opties: {
  mailingId: number;
  naam: string;
  nieuw: boolean;
  voorbeeldUrl: string;
  punten: Punt[];
  /** Het template in Maileon waarop het concept staat, als het er een is. */
  template?: string;
  /** De naam van het Maileon-account waar het concept in staat, zoals "PSV Operational". */
  account?: string;
  /**
   * Wat Claude zag toen hij de mail naast de brief legde (`controle-claude.ts`):
   * de punten (leeg: niets gezien), of "mislukt". Zonder: niet nagelopen.
   */
  controle?: string[] | "mislukt";
}): string {
  const lijst = (punten: Punt[]) => `<ul>${punten.map((p) => `<li>${escapeAsana(p.tekst)}</li>`).join("")}</ul>`;
  const nodig = opties.punten.filter((p) => p.soort === "nodig");
  const letOp = opties.punten.filter((p) => p.soort === "let-op");
  const verbeterd = opties.punten.filter((p) => p.soort === "verbeterd");
  const url = escapeAsana(opties.voorbeeldUrl);

  const delen = [
    `<strong>🤖 PSV Tools · ${opties.nieuw ? "Concept in Maileon gezet" : "Concept in Maileon bijgewerkt"}</strong>`,
    `Mailing ${opties.mailingId}${opties.account ? ` in account ${escapeAsana(opties.account)}` : ""}: <code>${escapeAsana(opties.naam)}</code>`,
    ...(opties.template ? [`Template in Maileon: <code>${escapeAsana(opties.template)}</code>, gevuld met de brief`] : []),
    `Voorbeeld (werkt zonder inloggen, blijft dezelfde link): <a href="${url}">${url}</a>`,
  ];
  if (nodig.length) delen.push(`\n<strong>Nog nodig</strong>${lijst(nodig)}`);
  if (letOp.length) delen.push(`${nodig.length ? "" : "\n"}<strong>Let op</strong>${lijst(letOp)}`);
  if (verbeterd.length) {
    delen.push(`${nodig.length || letOp.length ? "" : "\n"}<strong>Verbeterd in de mail</strong> (de brief in Asana is niet aangepast)${lijst(verbeterd)}`);
  }
  if (opties.controle !== undefined) delen.push(`\n${controleHtml(opties.controle)}`);
  delen.push("Daarna in Maileon: doelgroep (met de preference-regel), testmail en inplannen. PSV Tools verstuurt niets.");
  return `<body>${delen.join("\n")}</body>`;
}

function controleHtml(controle: string[] | "mislukt"): string {
  const kop = "<strong>Nagelopen door Claude</strong>";
  if (controle === "mislukt") return `${kop}: dat lukte deze keer niet. Kijk de mail zelf na tegen de brief.`;
  if (!controle.length) return `${kop}: Claude legde de mail naast de brief en zag niets wat afwijkt.`;
  return `${kop} (Claude legde de mail naast de brief; kijk deze punten na)<ul>${controle.map((p) => `<li>${escapeAsana(p)}</li>`).join("")}</ul>`;
}

function puntenHtml(punten: Punt[]): string {
  const lijst = (p: Punt[]) => `<ul>${p.map((x) => `<li>${escapeAsana(x.tekst)}</li>`).join("")}</ul>`;
  const nodig = punten.filter((p) => p.soort === "nodig");
  const letOp = punten.filter((p) => p.soort === "let-op");
  return [nodig.length ? `<strong>Nog nodig</strong>${lijst(nodig)}` : "", letOp.length ? `<strong>Let op</strong>${lijst(letOp)}` : ""]
    .filter(Boolean)
    .join("");
}

/** De brief is nog niet compleet: wat er mist, en dat PSV Tools het opnieuw probeert. */
export function wachtReactie(punten: Punt[]): string {
  return `<body><strong>🤖 PSV Tools · Nog niet klaar voor Maileon</strong>
Er mist nog iets in de content brief. Pas de beschrijving van de taak aan; PSV Tools kijkt elke 5 minuten opnieuw en zet de mail dan als concept in Maileon.
${puntenHtml(punten)}</body>`;
}

/** Maileon weigerde het concept, of PSV Tools kon het niet bewaren. */
export function foutReactie(melding: string): string {
  return `<body><strong>🤖 PSV Tools · Concept niet gezet</strong>
${escapeAsana(melding)}
Pas de brief aan om het opnieuw te proberen, of zet de mail met de hand via de testpagina Maileon-concept.</body>`;
}

/** Eén wijziging uit feedback, leesbaar: wat er veranderde, met de oude en de nieuwe tekst. */
export function aanpassingRegel(a: Aanpassing): string {
  const uitleg = (a.uitleg ?? "aangepast").replace(/[.\s]+$/, "");
  const oud = kortCitaat(a.zoek, 120);
  const nieuw = kortCitaat(a.vervang, 120);
  const wat = !oud ? `nieuw: "${nieuw}"` : !nieuw ? `"${oud}" weggehaald` : `"${oud}" → "${nieuw}"`;
  // "Onderwerp korter gemaakt" noemt het veld al; anders komt de naam ervoor.
  const naam = VELD_NAAM[a.veld];
  return `${uitleg.toLowerCase().includes(naam.toLowerCase()) ? uitleg : `${naam}: ${uitleg}`} (${wat})`;
}

/**
 * De reactie in de subtaak "Feedback verwerken" nadat PSV Tools de feedback
 * uit "Feedback geven" las. `bijgewerkt`: het concept is bijgewerkt; `geen`:
 * er hoefde niets aan de tekst te veranderen; `niet`: de wijzigingen zijn
 * niet doorgevoerd (`melding` zegt waarom).
 */
export function feedbackReactie(opties: {
  uitkomst: "bijgewerkt" | "geen" | "niet";
  aanpassingen: Aanpassing[];
  nietVerwerkt: string[];
  punten: Punt[];
  /** `nieuw`: er kwam een nieuw concept, bijvoorbeeld omdat het eerdere in een ander account stond. */
  concept?: { mailingId: number; naam: string; voorbeeldUrl: string; nieuw?: boolean; account?: string };
  melding?: string;
}): string {
  const lijst = (regels: string[]) => `<ul>${regels.map((r) => `<li>${escapeAsana(r)}</li>`).join("")}</ul>`;
  const nodig = opties.punten.filter((p) => p.soort === "nodig").map((p) => p.tekst);
  const letOp = opties.punten.filter((p) => p.soort !== "nodig").map((p) => p.tekst);
  const aangepast = opties.aanpassingen.map(aanpassingRegel);
  const delen: string[] = [];

  if (opties.uitkomst === "bijgewerkt" && opties.concept) {
    const c = opties.concept;
    const url = escapeAsana(c.voorbeeldUrl);
    const mailing = `mailing ${c.mailingId}${c.account ? ` in account ${escapeAsana(c.account)}` : ""}, <code>${escapeAsana(c.naam)}</code>`;
    delen.push(
      "<strong>🤖 PSV Tools · Feedback verwerkt</strong>",
      c.nieuw ? `Er staat een nieuw concept in Maileon: ${mailing}.` : `Het concept in Maileon is bijgewerkt: ${mailing}.`,
      `Voorbeeld (dezelfde link als eerst): <a href="${url}">${url}</a>`,
      `\n<strong>Aangepast</strong>${lijst(aangepast)}`
    );
  } else if (opties.uitkomst === "geen") {
    delen.push(
      "<strong>🤖 PSV Tools · Feedback gelezen</strong>",
      "Er hoefde niets aan de tekst te veranderen; het concept in Maileon is niet aangepast."
    );
  } else {
    delen.push(
      "<strong>🤖 PSV Tools · Feedback niet verwerkt</strong>",
      `${escapeAsana(opties.melding ?? "De feedback kon niet worden verwerkt.")} Het concept in Maileon is niet aangepast.`
    );
    if (nodig.length) delen.push(`\n<strong>Nog nodig</strong>${lijst(nodig)}`);
    if (aangepast.length) delen.push(`<strong>Wat PSV Tools wilde aanpassen</strong>${lijst(aangepast)}`);
  }

  if (opties.nietVerwerkt.length) delen.push(`<strong>Niet verwerkt</strong> (dit pakt een collega op)${lijst(opties.nietVerwerkt)}`);
  if (opties.uitkomst === "bijgewerkt" && letOp.length) delen.push(`<strong>Let op</strong>${lijst(letOp)}`);
  if (opties.uitkomst === "bijgewerkt") {
    delen.push("De brief in Asana is niet aangepast. PSV Tools onthoudt deze feedback en past hem opnieuw toe als de brief verandert.");
  }
  return `<body>${delen.join("\n")}</body>`;
}
