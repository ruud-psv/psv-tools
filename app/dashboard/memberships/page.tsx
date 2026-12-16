import { Memberships } from "@/components/memberships";

export const metadata = {
  title: "Memberships | PSV Tools",
};

/** In de sidebar onder Marketing > Inzichten (`lib/navigation.ts`). */
export default function MembershipsPage() {
  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <h1 className="text-3xl mb-2">Memberships</h1>
      <p className="text-muted-foreground mb-6">
        Hoeveel leden Mijn PSV+, de PSV Fanclub en de andere memberships hebben, wie erbij komt, wie verlengt en wie
        stopt. Uit Ringside van SeatGeek; alleen aantallen, geen namen.
      </p>
      <Memberships />
    </div>
  );
}
