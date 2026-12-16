/**
 * Welke memberships samen één lijn vormen op het dashboard.
 *
 * Ringside kent alleen losse producten. Mijn PSV+ bestaat uit drie (los, met
 * Club Card, met Supportersvereniging); wie van variant wisselt, is geen nieuw
 * lid en ook niet gestopt. Daarom tellen de analyses per groep. De indeling gaat
 * op naam, bij het rekenen en niet bij het inlezen: een nieuwe regel hier werkt
 * dus zonder opnieuw in te lezen.
 *
 * De eerste groep die past, wint. Een product dat nergens past, wordt een eigen
 * groep met zijn eigen naam.
 */

export interface MembershipGroupDef {
  id: string;
  name: string;
  match: RegExp;
  /** Eén zin voor onder de titel: wat dit is. */
  description: string;
}

export const MEMBERSHIP_GROUPS: readonly MembershipGroupDef[] = [
  {
    id: "mijn-psv-plus",
    name: "Mijn PSV+",
    match: /mijn\s*psv\s*\+/i,
    description: "Alle varianten samen: los, inclusief Club Card en met Supportersvereniging PSV.",
  },
  {
    id: "fanclub",
    name: "PSV Fanclub",
    match: /^psv\s*fan\s*club$|^kids\s*club indien scc$/i,
    description: "De Fanclub voor kinderen, per seizoen, met de Kidsclub voor kinderen van SCC-leden.",
  },
  {
    id: "club-card",
    name: "Club Card",
    match: /club\s*card/i,
    description: "De Club Card van PSV en van de Supportersvereniging. Loopt meestal door zonder einddatum.",
  },
  {
    id: "phoxy",
    name: "Phoxy Club",
    match: /phoxy/i,
    description: "De oude kidsclub voor 0 tot en met 6 jaar.",
  },
  {
    id: "fc-psv",
    name: "FC PSV",
    match: /^fc\s*psv\b/i,
    description: "De oude kidsclub voor 7 tot en met 14 jaar.",
  },
];

/** Geen membership om te volgen: de wachtlijst heeft een eigen pagina. */
const EXCLUDED = /wacht\s*lijst|waiting\s*list|wait\s*list/i;

export function isExcludedProduct(name: string): boolean {
  return EXCLUDED.test(name);
}

/** De groep van een product: een vaste groep, of een eigen groep voor dit product. */
export function groupOf(productId: string, name: string): { id: string; name: string; description: string | null } {
  const group = MEMBERSHIP_GROUPS.find((g) => g.match.test(name.trim()));
  if (group) return { id: group.id, name: group.name, description: group.description };
  return { id: `product-${productId}`, name: name.trim() || "Onbekend", description: null };
}
