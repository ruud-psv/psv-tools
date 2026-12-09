# Fotomoment

Beta tool op `/dashboard/fotomoment`. Voor een fotomoment zoals de kerstfoto
op 20 december 2026: elk gezin krijgt een kaartje met een code, de fotograaf
fotografeert eerst het kaartje en daarna het gezin, en elk gezin ziet online
alleen de eigen foto's.

## Waarom zo

- **Geen openbaar album.** Je ziet alleen je eigen foto, met de code van je kaartje.
- **Toestemming digitaal vastgelegd.** Per code een logboek met tijdstempel en
  tekstversie: bekeken (met de verklaring "16+ en ouder/vertegenwoordiger"),
  promotie aan, promotie uit, verwijderd. Geen toestemmingsfoto met bordjes nodig.
- **Promotie is een losse opt-in**, nooit vooraf aangevinkt, en altijd weer uit
  te zetten. Aanzetten kan alleen met de verklaring dat iedereen op de foto
  (en bij kinderen jonger dan 16 hun ouder) instemt.
- **Verwijderen** kan de fan zelf: de foto's gaan weg, promotie gaat uit, de code
  geeft daarna "verwijderd". Het logboek blijft als bewijs.
- **Veilige codes**: 8 willekeurige tekens uit 31 (geen 0/O, 1/I/L), ±8,5 × 10¹¹
  mogelijkheden. Max. 10 foute codes per IP-adres per kwartier. In de opslag staan
  alleen hashes, geen codes.
- **Ongebruikte foto's opruimen** na de einddatum: één knop in het Overzicht.

## Onderdelen

| Onderdeel | Waar |
|---|---|
| Beheer | `/dashboard/fotomoment` (`components/fotomoment/`), API onder `app/api/fotomoment/` |
| Gedeelde logica | `lib/fotomoment/`: codes en opslagschema (`code.ts`), event (`event.ts`), koppelen (`koppelen.ts`), EXIF (`exif.ts`), opslag (`opslag.ts`) |
| Script op Bunny | `packages/fotomoment-edge/` (zie de README daar) |
| Playable-pagina | `packages/fotomoment-edge/widget/` (HTML, CSS, JS) |

De browser van de fan praat alleen met het script op Bunny, nooit met
`tools.psv.nl` (zelfde opzet als de groepsfoto-campagne). De foto's staan in een
**privé** storage zone; het script geeft ze alleen af met een geldige sessie.

## Werkwijze

1. **Instellingen**: naam, sleutel (bijv. `kerstfoto-2026`), einddatum, de
   Playable-pagina en de pagina's die het script mogen aanroepen. Opslaan zet de
   config meteen op Bunny.
2. **Kaartjes**: maak codes (ruim meer dan je verwacht). Download de CSV voor de
   drukker (nummer, code, link voor de QR-code) of print zelf een proefvel.
   De QR-code linkt naar `<pagina>#code=ABCD-EFGH`: met `#` komt de code niet in
   serverlogs of Google Analytics, en de pagina haalt hem direct uit de adresbalk.
3. **Op de dag**: kaartje eerst, groot en recht in beeld, dan het gezin. Eén
   camera per map, klok goed.
4. **Foto's koppelen**: kies de map. Tools leest de opnametijd (EXIF) en zoekt op
   elke foto een QR-code. Een kaartje begint een nieuw gezin; elke foto erna hoort
   erbij. Wat aandacht vraagt is rood (geen of onbekende code) of oranje (meer dan
   8 foto's, of meer dan 3 minuten tussen twee foto's: misschien een gemist
   kaartje). Corrigeren met *Is een kaartje* + code overtypen, *Is geen kaartje*
   of *Overslaan*. Daarna **Zet online**: elke foto wordt in de browser verkleind
   tot 2560 px (zonder metadata) en geüpload. Codes die al online staan slaan we
   over, tenzij je *Vervang* aanvinkt.
5. **Overzicht**: per code foto's, eerst bekeken, promotie, verwijderd. Filter
   *Promotie: ja* toont de foto's om een selectie te maken. Export: stand per code
   en het volledige logboek (voor legal). *Offline halen* ontkoppelt één code.
6. **Na de einddatum**: *Ongebruikte foto's verwijderen*.

Getest: QR-herkenning en koppelen op 12-megapixelfoto's in Chromium (ook een klein
kaartje, ook bestanden in verkeerde volgorde), ±0,2 s per foto; het beheerscherm
met nagebootste API's; de Playable-pagina tegen het echte script met nagebootste
opslag (desktop en iPhone). Niet getest tegen een echte Bunny-zone.

## In Vercel

| Variabele | Wat |
|---|---|
| `FOTOMOMENT_BUNNY_STORAGE_ZONE` | naam van een storage zone **zonder pull zone**. Tools weigert de openbare zone van de Playable loader |
| `FOTOMOMENT_BUNNY_STORAGE_KEY` | het password van die zone |
| `FOTOMOMENT_BUNNY_STORAGE_HOST` | optioneel, bij een andere regio |

## Open punten (vóór 20 december)

- **Legal** bevestigt de grondslag: de foto staat al op een PSV-server vóór het
  akkoord (privé afleveren is geen publiceren), en de teksten bij beide vinkjes
  (`TODO legal` in `widget/pagina.html`). Verandert een tekst, verhoog dan de
  tekstversie in Instellingen.
- Bewaartermijn van gebruikte foto's en de privacylink op de pagina.
- Promotie: alleen een kleine selectie, liefst met Jerdy, Phoxy of de Kerstman en
  duidelijk één gezin; terughoudend met kinderen in uitingen van 50+Mobiel.
- Rate limit in Bunny Shield op `/fotomoment/*/open` (de limiet in het script
  geldt per instantie).
