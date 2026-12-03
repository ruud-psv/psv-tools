import { cookies } from "next/headers";
import { verifySession } from "@/lib/auth";
import { getAccess } from "@/lib/access-store";
import { nieuwVoor } from "@/lib/nieuw";
import { NieuwTijdlijn } from "@/components/nieuw/nieuw-tijdlijn";

// Welke meldingen je ziet, hangt af van je toegang (uit de sessiecookie).
export const dynamic = "force-dynamic";

export const metadata = { title: "Wat is er nieuw | PSV Tools" };

export default async function NieuwPage() {
  const token = (await cookies()).get("psv_session")?.value;
  const session = token ? verifySession(token) : null;
  const access = session ? await getAccess(session.email) : null;
  const items = nieuwVoor(access?.pages ?? []);

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mx-auto w-full max-w-4xl">
        <header className="mb-8">
          <h1 className="font-heading text-4xl uppercase tracking-tight sm:text-5xl">Wat is er nieuw</h1>
          <p className="mt-2 text-lg text-muted-foreground">
            Nieuwe tools en handige nieuwe functies in Tools, voor de pagina's waar jij bij kunt.
          </p>
        </header>
        <NieuwTijdlijn items={items} />
      </div>
    </div>
  );
}
