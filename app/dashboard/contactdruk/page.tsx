import { ContactdrukKalender } from "@/components/contactdruk/contactdruk-kalender";

export const metadata = {
  title: "Contactdruk | PSV Tools",
};

export default function ContactdrukPage() {
  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h1 className="text-3xl">Contactdruk</h1>
          <span className="tag">Beta</span>
          <span className="tag tag--gold">Asana</span>
        </div>
        <p className="max-w-3xl text-muted-foreground">
          Alle e-mails uit het productiebord in Asana, op de dag van hun vervaldatum, met de volledige naam. Zo zie je in één
          oogopslag op welke dagen fans veel mails krijgen. Klik op een mail voor de details en de link naar Asana.
        </p>
      </div>
      <ContactdrukKalender />
    </div>
  );
}
