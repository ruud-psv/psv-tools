"use client";

import { CalendarCheck, CalendarClock, ClipboardList, History, Lightbulb, MessageSquare, Plug } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { AdsAssistent } from "./ads-assistent";
import { Adviezen } from "./adviezen";
import { useAnalyse } from "./analyse-status";
import { Learnings } from "./learnings";
import { Logboek } from "./logboek";
import { MetaTools } from "./meta-tools";
import { Planning } from "./planning";
import { Vandaag } from "./vandaag";

/**
 * De tabbladen van `/yves/paid-ads`. De pagina opent op Vandaag: de werklijst
 * van de dag. Vandaag en de adviezen delen dezelfde analyse.
 */
export function PaidAdsTest() {
  const analyse = useAnalyse();

  return (
    <Tabs defaultValue="vandaag">
      <TabsList className="mb-4 max-w-full justify-start overflow-x-auto">
        <TabsTrigger value="vandaag" className="gap-2 font-heading uppercase tracking-wide">
          <CalendarCheck className="h-4 w-4" />
          Vandaag
        </TabsTrigger>
        <TabsTrigger value="planning" className="gap-2 font-heading uppercase tracking-wide">
          <CalendarClock className="h-4 w-4" />
          Planning
        </TabsTrigger>
        <TabsTrigger value="assistent" className="gap-2 font-heading uppercase tracking-wide">
          <MessageSquare className="h-4 w-4" />
          Assistent
        </TabsTrigger>
        <TabsTrigger value="adviezen" className="gap-2 font-heading uppercase tracking-wide">
          <ClipboardList className="h-4 w-4" />
          Advies opdrachtgever
        </TabsTrigger>
        <TabsTrigger value="learnings" className="gap-2 font-heading uppercase tracking-wide">
          <Lightbulb className="h-4 w-4" />
          Learnings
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
      <TabsContent value="vandaag">
        <Vandaag stand={analyse} />
      </TabsContent>
      <TabsContent value="planning">
        <Planning />
      </TabsContent>
      <TabsContent value="adviezen">
        <Adviezen stand={analyse} />
      </TabsContent>
      <TabsContent value="learnings">
        <Learnings />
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
