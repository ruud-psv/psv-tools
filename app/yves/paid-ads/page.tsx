import { PaidAdsTest } from "@/components/yves/paid-ads-test";
import { LEERFASE_DAGEN } from "@/lib/paid-ads/methode";

export const metadata = {
  title: "Paid Ads-assistent | PSV Tools",
};

/** Testpagina voor de paid social-assistent via de MCP-server van Meta; zie `docs/ads-mcp-assistent.md`. */
export default function PaidAdsAssistentPage() {
  return (
    <>
      <div className="mb-6">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h1 className="text-3xl">Paid Ads-assistent</h1>
          <span className="tag">Test</span>
          <span className="tag tag--gold">Meta MCP</span>
        </div>
        <p className="max-w-3xl text-muted-foreground">
          Stel vragen over advertentieaccount PSV, laat concepten klaarzetten, en krijg aanbevelingen voor
          advertentiesets die langer dan {LEERFASE_DAGEN} dagen lopen. Een wijziging komt als aanbeveling of voorstel,
          en jij bepaalt of hij wordt doorgevoerd; adviezen voor de opdrachtgever kopieer je met één klik. Alles wat via deze pagina wordt gewijzigd,
          staat in het logboek.
        </p>
      </div>
      <PaidAdsTest />
    </>
  );
}
