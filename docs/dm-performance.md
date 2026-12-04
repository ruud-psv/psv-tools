# DM Performance

De resultaten van mailings uit Maileon, op `/dashboard/dm-performance`. Je kiest een account
(of **Totaal**: alle accounts samen) en een soort: **Campagnes** of **Triggers & automations**.

## Accounts en sleutels

Een Maileon-sleutel geeft alleen toegang tot zijn eigen account. Elk account heeft dus een
eigen sleutel in Vercel. Lezen van mailings en rapporten is genoeg.

| Account | Variabele in Vercel |
|---|---|
| PSV | `MAILEON_API_KEY` (de sleutel "PSV Tools II"; ook gebruikt door andere tools) |
| PSV Operational | `MAILEON_API_KEY_OPERATIONAL` |
| PSV Business | `MAILEON_API_KEY_BUSINESS` |
| PSV Campaigns | `MAILEON_API_KEY_CAMPAIGNS` |

Ontbreekt een sleutel, dan zegt het dashboard dat de koppeling met dat account nog niet is
ingesteld. Bij Totaal staan de andere accounts er dan gewoon, met een melding erboven.

Een account toevoegen: zet het in `MAILEON_ACCOUNTS` in `lib/maileon/accounts.ts` en de
sleutel in Vercel.

## Campagnes

Mailings met een verzendmoment in de periode en status `done` of `archived`, zonder
triggers (`/mailings/filter/scheduletime`). De cijfers zijn de totalen per mailing uit
`/reports/mailing_summaries`, 50 mailings per verzoek.

## Triggers & automations

Automations versturen in Maileon trigger-mails, dus beide zijn mailings van het type
`trigger`. Bevestigingsmails bij aanmelden (double opt-in, type `doi`) staan er ook bij.

Triggers lopen door en hebben geen verzendmoment, dus de totalen sinds de start zeggen niets
over een periode. Per trigger tellen we daarom wat er in de periode gebeurde:

1. Alle mailings van type `trigger` en `doi` (`/mailings/filter/types`).
2. Per mailing het aantal ontvangers in de periode (`/reports/recipients/count`). Wie er geen
   had, valt af.
3. Voor de rest opens, unieke opens, clicks, unieke clicks, bounces en afmeldingen
   (`/reports/.../count`).

De periode loopt van middernacht (Nederlandse tijd) op de eerste dag tot middernacht na de
laatste dag, in milliseconden (`from_date` telt mee, `to_date` niet). Opens en clicks in de
periode kunnen bij een mail van vóór de periode horen.

Dit zijn veel verzoeken: hooguit 5 tegelijk per account, en bij "te veel verzoeken" probeert
het nog twee keer. Geeft Maileon voor één trigger geen cijfers, dan telt die niet mee en meldt
het dashboard hoeveel er zijn overgeslagen. De uitkomst blijft 5 minuten bewaard
(campagnes 1 minuut); **Vernieuwen** haalt alles opnieuw op.

Een automation zelf (het schema) kan de API van Maileon niet tonen, alleen de mails die hij
verstuurt.

## Code

| Wat | Waar |
|---|---|
| Accounts en sleutels | `lib/maileon/accounts.ts` |
| Ophalen en rekenen (met tests) | `lib/maileon/dm-performance.ts` |
| Route (`from`, `to`, `account`, `soort`, `vers`) | `app/api/maileon/route.ts` |
| "Bekijk email" (`mailingId`, `account`) | `app/api/maileon/archive/route.ts` |
| Dashboard | `components/dm-performance-dashboard.tsx` |
| Deellink | `app/share/dm/page.tsx` (account en soort zitten in de link) |

Zonder `account` en `soort` geeft de route de campagnes van PSV, zoals vroeger. Zo blijven
oude deellinks, de Rapportage-wizard en de gedeelde rapportage hetzelfde. De Maileon-koppeling
van de assistent (`/api/mcp/maileon`) leest ook alleen PSV.
