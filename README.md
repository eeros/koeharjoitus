# Koeharjoitus

Lasten koe-aluekuulustelut puhelimeen. Lapsi valitsee nimensä ja kokeen. Kokeen etusivulla on edistymismittari ja harjoitustilat:

- **Opettele**: kortit kertausrytmillä (laatikot 0–5; hallussa = laatikko 3+, tallessa puhelimessa)
- **Kirjoita**: lapsi kirjoittaa vastauksen, kirjainvertailu näyttää virheet, tekoäly antaa palautteen ja hyväksyy toisin muotoillut oikeat vastaukset
- **Rakenna lause**: sanat oikeaan järjestykseen (kielikokeet)
- **Kuuntele ja kirjoita**: puhesynteesi lausuu, lapsi kirjoittaa (kielikokeet, `lang`)
- **Visa**: monivalinnat, väärät kysytään lopuksi uudelleen
- **Sanalista** ja **Koealue**

Väärin mennyt kohde palaa samalla kierroksella uudelleen. Jokainen vastaus kirjataan Google Sheetsiin, ja vanhemmat näkevät kehityksen sivulta `parents.html`.

- Sovellus: `index.html` (iPhone: Safari → Jaa → Lisää Koti-valikkoon)
- Android-sovellus: [`koeharjoitus.apk`](https://eeros.github.io/koeharjoitus/koeharjoitus.apk). Kevyt kuori (`android/`), joka avaa saman sivun Androidin omassa WebView'ssa eikä tarvitse Chromea, joten Family Link voi antaa sille rajattoman ruutuajan. Puhesynteesi tulee puhelimesta (`window.AndroidTTS`). GitHub Actions rakentaa APK:n aina, kun `android/` muuttuu. APK on allekirjoitettu rakennuskohtaisella debug-avaimella, joten kuoren päivitys vaatii vanhan version poistamisen ensin; sivun sisältö päivittyy ilman uutta APK:ta.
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
     "lang": "en-GB",
     "translateTo": "englanniksi",
     "scope": ["Opettajan antama koealue rivi riviltä"],
     "quiz": [{"id": "q01", "q": "Kysymys", "a": ["OIKEA vastaus ensin", "väärä", "väärä", "väärä"], "explain": "Selitys", "hint": "Vihje"}],
     "translations": [{"id": "t01", "fi": "Suomeksi", "en": "Malli"}],
     "words": [{"title": "Ryhmä", "items": [["sana", "käännös"]]}]
   }
   ```
   - `quiz[].a`: oikea vastaus aina ensimmäisenä. Sovellus sekoittaa järjestyksen.
   - `id`:t pysyvät samoina, kun koetta muokataan, koska loki viittaa niihin.
   - `translations`, `words` ja `translateTo` ovat valinnaisia; puuttuva tila piilotetaan.
   - `lang` (esim. `sv-SE`, `en-GB`) vain kielikokeissa: avaa Kuuntele- ja Rakenna-tilat ja ääntämisnapit.
   - `words[].items`: `[kohdekielellä, suomeksi]`. `translations[].en` on mallivastaus kohdekielellä (myös ruotsissa) tai muissa aineissa mallivastaus suomeksi.
3. Uusi lapsi: lisää rivi tiedostoon `data/children.json`.

## Lokin rivit (Google Sheets, välilehti `log`)

`ts, child, exam, session, kind, qid, correct, answer, score, total`

`kind`: `open` (lapsi valittu), `quiz_start`, `quiz` (yksi vastaus), `quiz_end` (tulos), `card`, `write`, `build`, `listen` (harjoitustilat; `qid` = `w:<sana>` tai `t:<lauseen id>`), `ai` (tekoälypalaute, `correct` = hyväksyikö), `translation` (vanha).

## Tekoälypalaute

Apps Script kutsuu Clauden API:a (`feedback`-toiminto). Avain on Apps Scriptin skriptin ominaisuuksissa (`ANTHROPIC_API_KEY`, valinnainen `MODEL`). Päiväraja `AI_DAILY_LIMIT` (400 kutsua). Ilman avainta sovellus toimii, mutta palautetta ei tule.
