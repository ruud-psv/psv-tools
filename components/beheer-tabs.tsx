"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, Bell, Bot, Network, Plug, Sprout, Timer, Users } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UserManagement } from "@/components/user-management";
import { McpBeheer } from "@/components/mcp-beheer";
import { ModelGarden } from "@/components/model-garden";
import { CronBeheer } from "@/components/cron-beheer";
import { AssistentBeheer } from "@/components/assistent-beheer";
import { MeldingenBeheer } from "@/components/meldingen-beheer";
import { GebruikBeheer } from "@/components/gebruik-beheer";
import { ArchitectuurBeheer } from "@/components/architectuur-beheer";
import { leesBeheerTab, type BeheerTab } from "@/lib/beheer/tabs";

export type { BeheerTab };

/**
 * De tabbladen van Beheer. Het gekozen tabblad staat in de URL (`?tab=mcp`),
 * (of `?tab=gebruik` met `&weergave=modellen` voor het modelgebruik, `?tab=assistent`, `?tab=modellen`, `?tab=crons`, `?tab=meldingen`, `?tab=architectuur`), zodat je naar een tabblad kunt linken en verversen je op dezelfde plek laat.
 */
export function BeheerTabs({ initialTab }: { initialTab: BeheerTab }) {
  const [tab, setTab] = useState<BeheerTab>(initialTab);
  const router = useRouter();
  const pathname = usePathname();

  // Een link naar een ander tabblad (zoals van Modelgebruik naar de Model garden) laadt de
  // pagina niet opnieuw; volg dan het tabblad uit de URL.
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  function kies(value: string) {
    const next = leesBeheerTab(value);
    setTab(next);
    router.replace(next === "gebruikers" ? pathname : `${pathname}?tab=${next}`, { scroll: false });
  }

  return (
    <Tabs value={tab} onValueChange={kies}>
      <TabsList className="mb-4 max-w-full justify-start overflow-x-auto">
        <TabsTrigger value="gebruikers" className="gap-2 font-heading uppercase tracking-wide">
          <Users className="h-4 w-4" />
          Gebruikers
        </TabsTrigger>
        <TabsTrigger value="gebruik" className="gap-2 font-heading uppercase tracking-wide">
          <BarChart3 className="h-4 w-4" />
          Gebruik
        </TabsTrigger>
        <TabsTrigger value="assistent" className="gap-2 font-heading uppercase tracking-wide">
          <Bot className="h-4 w-4" />
          Assistent
        </TabsTrigger>
        <TabsTrigger value="mcp" className="gap-2 font-heading uppercase tracking-wide">
          <Plug className="h-4 w-4" />
          MCP Servers
        </TabsTrigger>
        <TabsTrigger value="modellen" className="gap-2 font-heading uppercase tracking-wide">
          <Sprout className="h-4 w-4" />
          Model garden
        </TabsTrigger>
        <TabsTrigger value="crons" className="gap-2 font-heading uppercase tracking-wide">
          <Timer className="h-4 w-4" />
          Crons
        </TabsTrigger>
        <TabsTrigger value="meldingen" className="gap-2 font-heading uppercase tracking-wide">
          <Bell className="h-4 w-4" />
          Meldingen
        </TabsTrigger>
        <TabsTrigger value="architectuur" className="gap-2 font-heading uppercase tracking-wide">
          <Network className="h-4 w-4" />
          Architectuur
        </TabsTrigger>
      </TabsList>
      <TabsContent value="gebruikers">
        <UserManagement />
      </TabsContent>
      <TabsContent value="gebruik">
        <GebruikBeheer />
      </TabsContent>
      <TabsContent value="assistent">
        <AssistentBeheer />
      </TabsContent>
      <TabsContent value="mcp">
        <McpBeheer />
      </TabsContent>
      <TabsContent value="modellen">
        <ModelGarden />
      </TabsContent>
      <TabsContent value="crons">
        <CronBeheer />
      </TabsContent>
      <TabsContent value="meldingen">
        <MeldingenBeheer />
      </TabsContent>
      <TabsContent value="architectuur">
        <ArchitectuurBeheer />
      </TabsContent>
    </Tabs>
  );
}
