/**
 * Het openbare adres van PSV Tools, voor links die buiten de app terechtkomen
 * (Asana, Teams). Een cron roept de deployment aan, niet per se tools.psv.nl;
 * daarom `PSV_TOOLS_URL`, of in productie het vaste productiedomein.
 */
export function publiekeBasis(fallbackOrigin: string, env: Record<string, string | undefined> = process.env): string {
  const vast = env.PSV_TOOLS_URL?.trim();
  if (vast) return vast.replace(/\/+$/, "");
  const productie = env.VERCEL_PROJECT_PRODUCTION_URL;
  if (env.VERCEL_ENV === "production" && productie) return `https://${productie}`;
  return fallbackOrigin;
}
