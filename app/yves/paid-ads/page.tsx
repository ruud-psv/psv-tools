import { AdsAssistent } from "@/components/yves/ads-assistent";
import { MetaTools } from "@/components/yves/meta-tools";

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
          Stel vragen over advertentieaccount PSV, laat een campagne, advertentieset of advertentie als concept
          klaarzetten, of laat iets aanpassen. Concepten staan uit; aanzetten, budgetten, doelgroepen en creatives
          wijzigen blokkeert Meta.
        </p>
      </div>
      <div className="space-y-6">
        <AdsAssistent />
        <MetaTools />
      </div>
    </>
  );
}
