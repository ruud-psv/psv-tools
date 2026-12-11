import { cookies } from "next/headers";
import { verifySession } from "@/lib/auth";
import { getAccess } from "@/lib/access-store";
import { DashboardShell } from "@/components/dashboard-shell";
import { GebruikTracker } from "@/components/gebruik-tracker";
import { leesInstellingen } from "@/lib/gebruik/instellingen";
import { blobGebruikStore } from "@/lib/gebruik/store";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // De middleware laat hier alleen geldige sessies door; de sidebar toont
  // alleen de pagina's waar deze gebruiker recht op heeft.
  const token = (await cookies()).get("psv_session")?.value;
  const session = token ? verifySession(token) : null;
  const access = session
    ? await getAccess(session.email)
    : { level: "custom" as const, isAdmin: false, pages: [] };
  // Meten (Beheer > Gebruik): staat het uit, of is dit een admin en tellen
  // admins niet mee, dan stuurt de browser niets.
  const gebruik = await leesInstellingen(blobGebruikStore());
  const meten = Boolean(session) && gebruik.aan && (!access.isAdmin || gebruik.adminsMeetellen);

  return (
    <DashboardShell allowedPages={access.pages} isAdmin={access.isAdmin}>
      <GebruikTracker aan={meten} />
      {children}
    </DashboardShell>
  );
}
