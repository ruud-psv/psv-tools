import { FotomomentBeheer } from "@/components/fotomoment/beheer";

export const metadata = {
  title: "Fotomoment | PSV Tools",
};

export default function FotomomentPage() {
  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-3xl tracking-tight">Fotomoment</h1>
        <p className="mt-1 max-w-3xl text-muted-foreground">
          Foto&apos;s van een fotomoment privé bij de juiste fan. Importeer de codes van de kaartjes, koppel de foto&apos;s van de
          fotograaf aan de codes en zie wie toestemming gaf voor promotie.
        </p>
      </div>
      <FotomomentBeheer />
    </div>
  );
}
