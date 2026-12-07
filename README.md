# Meriträknare GY11

Meritvärdesräknare för Teknikprogrammet, Teknikspets vid Hitachigymnasiet Västerås. Kursdata kommer från `static/hitachigymnasiet_teknikspets_gy11.json`.

## Kom igång

```sh
npm install
npm run dev
```

Kontrollera typer och Svelte-diagnostik med `npm run check`, och skapa en produktionsbuild med `npm run build`.

## Programdata

`/api/programs` hämtar aktuella program från Skolverkets Susa-navet. API-adressen kan anges med `SUSA_NAVET_API_URL`. Standardvärdet är `https://api.skolverket.se/susa-navet/v3/education-events`. Programvyn kombinerar liveutbudet med `static/universitetsprogram_gy11_grupperade.json`, som innehåller fem namngivna program och nationella behörighetsprofiler. Filen anger att katalogen inte är komplett; profilerna är inte specifika antagningsomgångar. Om livekällan inte är tillgänglig används det inbyggda GY11-underlaget.

Behörighetsmatchningen är vägledande och bygger på krav som kan mappas entydigt till kurserna i kursunderlaget. Resultat med saknade eller okända krav markeras för kontroll.
