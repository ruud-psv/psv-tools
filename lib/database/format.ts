/**
 * Opmaak van de cijfers van de Database-tool, gedeeld door de pagina
 * (`components/database/shared.tsx`) en de assistent (`lib/database/context.ts`),
 * zodat een percentage overal op dezelfde manier wordt afgerond.
 */

/** Eén decimaal, want bij 40.000 deelnemers is een heel procent te grof. */
export function formatPercent(part: number, total: number): string {
  if (!total) return "—";
  return `${((part / total) * 100).toLocaleString("nl-NL", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}
