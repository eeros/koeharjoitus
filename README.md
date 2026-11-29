# Koeharjoitus

Lasten koe-aluekuulustelut puhelimeen. Lapsi valitsee nimensä ja kokeen ja harjoittelee visalla, käännöksillä ja sanalistalla. Jokainen vastaus kirjataan Google Sheetsiin, ja vanhemmat näkevät kehityksen sivulta `parents.html`.

- Sovellus: `index.html` (lisää puhelimen kotinäytölle: Safari → Jaa → Lisää Koti-valikkoon)
- Vanhemmille: `parents.html` (vaatii vanhempien avaimen)
- Lokin vastaanotto: `apps-script/Code.gs` (käyttöönotto-ohje tiedoston alussa)
- Asetukset: `assets/config.js` (`LOG_URL` = Apps Scriptin /exec-osoite)

Repo on julkinen GitHub Pagesia varten. Tänne tallennetaan vain sovellus ja kokeiden kysymykset. Harjoitusloki on Google Sheetsissä, ei täällä.

## Uuden kokeen lisääminen

1. Lisää rivi tiedostoon `data/exams.json`:
   ```json
   {"id": "2026-12-unto-math-ch3", "child": "unto", "subject": "Matematiikka", "title": "Luku 3: Kertotaulut", "date": "2026-12-10"}
   ```
2. Tee tiedosto `data/exams/<id>.json`:
   ```json
   {
     "id": "<sama id>", "child": "unto", "subject": "Matematiikka", "title": "…", "date": "YYYY-MM-DD",
     "translateTo": "englanniksi",
     "scope": ["Opettajan antama koealue rivi riviltä"],
     "quiz": [{"id": "q01", "q": "Kysymys", "a": ["OIKEA vastaus ensin", "väärä", "väärä", "väärä"], "explain": "Selitys", "hint": "Vihje"}],
     "translations": [{"id": "t01", "fi": "Suomeksi", "en": "Malli"}],
     "words": [{"title": "Ryhmä", "items": [["sana", "käännös"]]}]
   }
   ```
   - `quiz[].a`: oikea vastaus aina ensimmäisenä. Sovellus sekoittaa järjestyksen.
   - `id`:t pysyvät samoina, kun koetta muokataan, koska loki viittaa niihin.
   - `translations`, `words` ja `translateTo` ovat valinnaisia; puuttuva välilehti piilotetaan.
3. Uusi lapsi: lisää rivi tiedostoon `data/children.json`.

## Lokin rivit (Google Sheets, välilehti `log`)

`ts, child, exam, session, kind, qid, correct, answer, score, total`

`kind`: `open` (lapsi valittu), `quiz_start`, `quiz` (yksi vastaus), `quiz_end` (tulos), `translation` (lapsen oma arvio: 1 = osasi).
