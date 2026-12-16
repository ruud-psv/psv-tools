import { Memberships } from "@/components/memberships";

export const metadata = {
  title: "Memberships | PSV Tools",
};

/** In de sidebar onder Marketing > Inzichten (`lib/navigation.ts`). */
export default function MembershipsPage() {
  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <Memberships />
    </div>
  );
}
