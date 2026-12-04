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
          Per dag alle e-mails uit het productiebord in Asana, met de volledige naam. Laat Claude de briefings lezen om te zien welke
          mails waarschijnlijk bij dezelfde fans landen, en krijg een voorstel om ze beter over de week te verdelen.
        </p>
      </div>
      <ContactdrukKalender />
    </div>
  );
}
