import { BeheerTabs } from "@/components/beheer-tabs";
import { leesBeheerTab } from "@/lib/beheer/tabs";

export const metadata = {
  title: "Beheer | PSV Tools",
};

// Alleen admins komen hier: de middleware stuurt de rest terug naar het dashboard.
export default async function BeheerPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const initialTab = leesBeheerTab(tab);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl">
      <div className="mb-6">
        <h1 className="text-3xl tracking-tight">Beheer</h1>
        <p className="mt-1 text-muted-foreground">
          Bepaal per collega welke pagina&apos;s zichtbaar zijn, zie hoe de tools worden gebruikt, welke tools de assistent heeft, de vaardigheden van het team (voor de assistent en voor tools zoals het Contactdruk-advies),
          welke MCP-servers hij mag gebruiken, welk AI-model elke plek gebruikt, welke crons er draaien en welke meldingen naar Teams gaan.
        </p>
      </div>

      <BeheerTabs initialTab={initialTab} />
    </div>
  );
}
