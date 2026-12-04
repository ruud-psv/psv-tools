import { cookies } from "next/headers";
import { ContactdrukKalender } from "@/components/contactdruk/contactdruk-kalender";
import { getAccess } from "@/lib/access-store";
import { verifySession } from "@/lib/auth";

export const metadata = {
  title: "Contactdruk | PSV Tools",
};

export default async function ContactdrukPage() {
  // Admins zien de knop Instellingen (doelgroepen, niet meetellen, agenda's).
  const token = (await cookies()).get("psv_session")?.value;
  const session = token ? verifySession(token) : null;
  const isAdmin = session ? (await getAccess(session.email)).isAdmin : false;

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h1 className="text-3xl">Contactdruk</h1>
          <span className="tag">Beta</span>
          <span className="tag tag--gold">Asana</span>
        </div>
        <p className="max-w-3xl text-muted-foreground">
          Hoeveel mails krijgt één fan per dag? Claude leest de taken uit het productiebord in Asana, bepaalt per mail welke fans hem
          krijgen en zet dat per doelgroep naast de wedstrijden van PSV 1, Jong PSV en PSV Vrouwen. Met een voorstel om de mails beter
          over de week te verdelen.
        </p>
      </div>
      <ContactdrukKalender isAdmin={isAdmin} />
    </div>
  );
}
