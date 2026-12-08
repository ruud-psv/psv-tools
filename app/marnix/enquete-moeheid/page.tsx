import { EnqueteMoeheid } from "@/components/marnix/enquete-moeheid";

export const metadata = {
  title: "Enquêtemoeheid | PSV Tools",
};

export default function EnqueteMoeheidPage() {
  return (
    <>
      <div className="mb-6">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h1 className="text-3xl">Enquêtemoeheid</h1>
          <span className="tag">Test</span>
          <span className="tag tag--gold">Maileon</span>
        </div>
        <p className="max-w-3xl text-muted-foreground">
          Neemt de click rate af naarmate iemand meer enquête- of onderzoeksmails van ons krijgt? De uitkomst vergelijkt dezelfde
          persoon met zichzelf, per mailing gecorrigeerd. Wie veel enquêtes krijgt, is namelijk vaak een betrokkener contact, en wie
          afhaakt meldt zich af: een gewone vergelijking tussen mensen maskeert de moeheid daardoor.
        </p>
      </div>
      <EnqueteMoeheid />
    </>
  );
}
