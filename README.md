# Meriträknare GY11

Meritvärdesräknare för Teknikprogrammet, Teknikspets vid Hitachigymnasiet Västerås. Kursdata kommer från `static/hitachigymnasiet_teknikspets_gy11.json`.

## Kom igång

```sh
npm install
npm run dev
```

Kontrollera typer och Svelte-diagnostik med `npm run check`, och skapa en produktionsbuild med `npm run build`.

## Programdata

`/api/programs` hämtar program från Skolverkets Susa-navet. API-adressen kan anges med `SUSA_NAVET_API_URL`. Standardvärdet är `https://api.skolverket.se/susa-navet/v3/education-events`. Om källan inte är tillgänglig visas ett fel i programvyn; meritvärdesräknaren fungerar fortfarande.

Behörighetsmatchningen är vägledande och bygger på krav som kan mappas entydigt till kurserna i kursunderlaget. Resultat med saknade eller okända krav markeras för kontroll.
