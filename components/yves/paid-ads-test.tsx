"use client";

import { ClipboardList, History, Lightbulb, MessageSquare, Plug } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { AdsAssistent } from "./ads-assistent";
import { Aanbevelingen } from "./aanbevelingen";
import { Adviezen } from "./adviezen";
import { useAnalyse } from "./analyse-status";
import { Logboek } from "./logboek";
import { MetaTools } from "./meta-tools";

/** De tabbladen van `/yves/paid-ads`. Aanbevelingen en adviezen delen dezelfde analyse. */
export function PaidAdsTest() {
  const analyse = useAnalyse();
  const open = analyse.analyse?.aanbevelingen.filter((a) => a.status === "open" || a.status === "mislukt").length ?? 0;

  return (
    <Tabs defaultValue="assistent">
      <TabsList className="mb-4 max-w-full justify-start overflow-x-auto">
        <TabsTrigger value="assistent" className="gap-2 font-heading uppercase tracking-wide">
          <MessageSquare className="h-4 w-4" />
          Assistent
        </TabsTrigger>
        <TabsTrigger value="aanbevelingen" className="gap-2 font-heading uppercase tracking-wide">
          <Lightbulb className="h-4 w-4" />
          Aanbevelingen{open > 0 ? ` (${open})` : ""}
        </TabsTrigger>
        <TabsTrigger value="adviezen" className="gap-2 font-heading uppercase tracking-wide">
          <ClipboardList className="h-4 w-4" />
          Advies opdrachtgever
        </TabsTrigger>
        <TabsTrigger value="logboek" className="gap-2 font-heading uppercase tracking-wide">
          <History className="h-4 w-4" />
          Logboek
        </TabsTrigger>
        <TabsTrigger value="tools" className="gap-2 font-heading uppercase tracking-wide">
          <Plug className="h-4 w-4" />
          Tools bij Meta
        </TabsTrigger>
      </TabsList>
      {/* De chat blijft staan als je van tabblad wisselt. */}
      <TabsContent value="assistent" forceMount className="data-[state=inactive]:hidden">
        <AdsAssistent />
      </TabsContent>
      <TabsContent value="aanbevelingen">
        <Aanbevelingen stand={analyse} />
      </TabsContent>
      <TabsContent value="adviezen">
        <Adviezen stand={analyse} />
      </TabsContent>
      <TabsContent value="logboek">
        <Logboek />
      </TabsContent>
      <TabsContent value="tools">
        <MetaTools />
      </TabsContent>
    </Tabs>
  );
}
