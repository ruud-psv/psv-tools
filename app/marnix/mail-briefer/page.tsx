import { MailBriefer } from "@/components/marnix/mail-briefer";

export const metadata = {
  title: "Mail Briefer | PSV Tools",
};

/**
 * Testpagina (alleen admins, niet in het menu): de Mail Briefer, het eerste
 * onderdeel van de Campagne Builder. Komt later onder Marketing > Maken >
 * Campagne Builder. Zie `docs/mail-briefer.md`.
 */
export default function MailBrieferPage() {
  return (
    <>
      <div className="mb-6">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h1 className="text-3xl">Mail Briefer</h1>
          <span className="tag">Test</span>
          <span className="tag tag--gold">Campagne Builder</span>
        </div>
        <p className="max-w-3xl text-muted-foreground">
          Vraag een mail aan in vier stappen: kies de campagne, maak de header en de tekst, bekijk het voorbeeld en verstuur de briefing. PSV Tools zet
          hem in Asana, en maakt er daarna vanzelf een concept van in Maileon.
        </p>
      </div>
      <MailBriefer />
    </>
  );
}
