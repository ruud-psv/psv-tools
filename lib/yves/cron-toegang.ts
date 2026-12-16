import type { NextRequest } from "next/server";

import { getAccess } from "@/lib/access-store";
import { verifySession } from "@/lib/auth";

/**
 * Mag deze aanroep een cron van `/yves/paid-ads` starten? Met `CRON_SECRET`
 * (zoals Vercel hem meestuurt), of als ingelogde admin om hem met de hand te
 * starten.
 */
export async function magCronDraaien(req: NextRequest): Promise<boolean> {
  const geheim = process.env.CRON_SECRET;
  if (geheim) {
    if (req.headers.get("authorization") === `Bearer ${geheim}`) return true;
    if (req.headers.get("x-cron-secret") === geheim) return true;
  }
  const cookie = req.cookies.get("psv_session")?.value;
  const sessie = cookie ? verifySession(cookie) : null;
  return Boolean(sessie && (await getAccess(sessie.email)).isAdmin);
}
