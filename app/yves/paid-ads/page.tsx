import { AdsAssistent } from "@/components/yves/ads-assistent";
import { LEERFASE_DAGEN } from "@/lib/paid-ads/methode";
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
          Stel vragen over advertentieaccount PSV, vraag om aanbevelingen voor advertentiesets die langer dan{" "}
          {LEERFASE_DAGEN} dagen lopen, of laat een campagne, advertentieset of advertentie als concept klaarzetten.
          De assistent past alleen concepten aan; wat loopt, pas je zelf aan in Ads Manager.
        </p>
      </div>
      <div className="space-y-6">
        <AdsAssistent />
        <MetaTools />
      </div>
    </>
  );
}
