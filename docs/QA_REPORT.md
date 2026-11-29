# BoxFit 3D, QA izveštaj

**Stanje posle ispravki (drugi prolaz).** Svi nalazi iz tabele u odeljku 3, osim onih navedenih u odeljku 8 pod "Preostalo", ispravljeni su, a testovi koji su ih dokumentovali (`it.fails`) pretvoreni su u obične testove. Odeljak 8 navodi svaku izmenu, test koji je potvrđuje i ono što nije urađeno. Tekst odeljaka 1 do 7 opisuje stanje pre ispravki i ostaje kao evidencija.

Osnova: grana `dimitrije` nad `main` (commit `e62fdbc`). Datum izvršenja: 2026-11-28.
Svi navedeni testovi se nalaze u repozitorijumu i pokreću se komandama iz odeljka 5.

## 1. Test plan i matrica rizika

| Oblast | Poslovni rizik | Verovatnoća | Uticaj | Pokrivenost |
|---|---|---|---|---|
| EU PPWR (≤50% praznog prostora) i rescue tok | Regulatorna kazna, pogrešna preporuka kupcu | Visoka | Visok | Unit, E2E |
| Fizičke invarijante pakovanja (kolizije, granice, oslonac, lomljivo) | Oštećena roba | Niska | Visok | Unit (postojeći i prošireni) |
| Troškovi (DIM, tarifni stepeni, doplata) | Pogrešna cena i ušteda | Srednja | Srednji | Unit (granične vrednosti) |
| API integritet podataka (ID, SKU, brisanje) | Gubitak podataka | Visoka | Visok | API |
| Kontrola pristupa (`reset`, `DELETE`, `PUT`) | Brisanje celog kataloga bez prijave | Visoka | Visok | Security |
| Iscrpljivanje resursa (CSV, JSON telo, količine) | Zaglavljen server | Srednja | Visok | Security |
| Pristupačnost (WCAG 2.1 AA) | Neusklađenost, isključenje korisnika | Visoka | Srednji | axe, E2E |
| Performanse | Spor rad pakera | Niska | Srednji | Benchmark |

## 2. Rezultati izvršenja

| Sloj | Fajl | Pre ispravki | Posle ispravki |
|---|---|---|---|
| Engine unit | `engine/tests/*.test.ts` | 49 (6 poznatih defekata) | 49/49, 0 poznatih defekata |
| Server API i security | `server/tests/*.test.ts` | 52 (15 poznatih defekata) | 84/84, 0 poznatih defekata |
| Selenium E2E | `e2e/tests/*.e2e.ts` | 38 (6 poznatih defekata) | 46/46, 0 poznatih defekata |
| Build svih workspace-ova | `npm run build` | Prolazi | Prolazi |

Konvencija iz prvog prolaza: test sa prefiksom `BUG-`, `SEC-` ili `A11Y-` u nazivu je napisan `it.fails`. Test tvrdi ispravno ponašanje i trenutno pada, pa ceo paket ostaje zelen. Kad se defekt ispravi, test prestaje da pada i vitest ga prijavljuje kao grešku, što je signal da se oznaka ukloni.

### Matrica test slučajeva (sažetak)

| ID grupe | Tehnika | Primer ulaza | Očekivano | Sloj |
|---|---|---|---|---|
| TC-SHIP | BVA | težina 0.99, 1.0, 1.01, 10.2, 12 kg | stepen 4, 4, 8, 14, 16 EUR | Engine |
| TC-PPWR | BVA | prazno 49.9, 50.0, 50.1% | PASS, PASS, FAIL | Engine |
| TC-SUPPORT | BVA | oslonac 64, 65, 100% | FAIL, PASS, PASS | Engine |
| TC-FRAGILE | BVA | gornji lomljiv 0.60 i 0.61 kg, nelomljiv 0.1 kg | PASS, FAIL, FAIL | Engine |
| TC-ROT | Tabela odlučivanja | `uprightOnly` × kocka | 2 i 1 rotacija, `dy` očuvan | Engine |
| TC-PACK | Invarijante | 40 kockica, prevelik artikal, limit težine | 0 kolizija, sve unutar granica | Engine |
| TC-ORDER | Tabela odlučivanja | neaktivna kutija, `allowedBoxIds`, podela u više kutija | prema pravilima | Engine, API |
| TC-CRUD | EP | validan i nevalidan proizvod, kutija, prevoznik | 201/200 ili 400 | API |
| TC-SEC | Negativni | SQLi, XSS, formula injection, traversal, preveliko telo | bez bočnih efekata | Security |
| E2E-01 do E2E-09 | Prelazi stanja | prema specifikaciji | prema specifikaciji | Selenium |

Svi scenariji E2E-01 do E2E-09 iz specifikacije su implementirani. E2E-08 koristi `axe-core`, a `e2e/tests/a11y-report.e2e.ts` upisuje `e2e/artifacts/a11y-report.json`.

## 3. Bug i triage izveštaj

Oznaka testa u koloni "Regresioni test" je naziv koji počinje navedenim prefiksom.

| ID | Naslov | Severity / Prioritet | Kategorija | Komponenta | Regresioni test |
|---|---|---|---|---|---|
| SEC-RESET-UNAUTH | Bilo ko može da obriše ceo katalog preko `POST /api/demo/reset`, uz isto za `DELETE` i `PUT /carriers` | Critical / P0 | Security | `server/src/routes/demo.ts`, `catalog.ts`, `app.ts` (nema autentikacije, `cors()` otvoren, server sluša na `0.0.0.0`) | `SEC-RESET-UNAUTH`, `SEC-DELETE-UNAUTH`, `SEC-CARRIER-UNAUTH`, `SEC-CORS` |
| BUG-RESCUE-NOT-COMPLIANT | PPWR rescue kutija ne postiže ≤50%, a obrazloženje tvrdi da prolazi | Critical / P0 | Math | `engine/src/packer3d.ts` (`ppwrRescueCandidate`, donje granice 12×10×8 cm), optimizator bira najjeftiniju kutiju bez obzira na usklađenost | `BUG-RESCUE-NOT-COMPLIANT` (engine i E2E) |
| BUG-TOGGLE-ACTIVE | Dugme ACTIVE/DISABLED u katalogu ne radi | Major / P0 | Functional | `client/src/pages/CatalogPage.tsx:144` šalje `{active}`, `server/src/routes/catalog.ts` zahteva celu kutiju (400) | `BUG-TOGGLE-ACTIVE` (API i E2E) |
| BUG-ID-COLLISION | ID `prod-${Date.now()}` se ponavlja u istoj milisekundi i prepisuje zapis | Major / P1 | Data Integrity | `catalog.ts:73`, `:107` | `BUG-ID-COLLISION` |
| BUG-DUP-SKU | Dupli SKU ili šifra kutije tiho briše postojeći red zbog `INSERT OR REPLACE` | Major / P1 | Data Integrity | `server/src/db.ts` (`upsertProduct`, `upsertBox`) | `BUG-DUP-SKU` |
| BUG-UNKNOWN-PRODUCT | Nepoznat `productId` vraća 200 sa praznom kutijom i cenom | Major / P1 | Functional | `packer3d.ts` (`expandOrderItems` preskače nepoznate), `routes/pack.ts` | `BUG-UNKNOWN-PRODUCT`, `BUG-EMPTY-ORDER` |
| BUG-UNKNOWN-CARRIER | Nepoznat `carrierId` tiho prelazi na prvog prevoznika | Major / P1 | Functional | `packer3d.ts`, `routes/audit.ts` | `BUG-UNKNOWN-CARRIER` |
| BUG-PRESET-MULTIBOX-NO-SPLIT | Preset "Heavy Multi-Box Split" se pakuje u jednu kutiju XL (38.1% praznog, PASS), iako opis navodi 2 paketa | Major / P1 | Functional | `server/src/seedData.ts:401` | `BUG-PRESET-MULTIBOX-NO-SPLIT` (E2E) |
| BUG-ARTICLE24-VOLATILE | Izuzetak po Članu 24 postoji samo u React stanju i nestaje posle osvežavanja | Major / P1 | Data Integrity | `PackStationPage.tsx` (`ppwrExceptionLogged`) | `BUG-ARTICLE24-VOLATILE` (E2E) |
| BUG-FAKE-CARDBOARD | Ušteda kartona je `orderCount * 0.12 * 1.35`, a ne izračunata vrednost | Major / P1 | Math | `engine/src/fleetOptimizer.ts` | `BUG-FAKE-CARDBOARD` |
| SEC-BODY-LIMIT, SEC-UPLOAD-LIMIT | JSON telo do 50 MB, upload CSV-a bez ograničenja, bez rate limita. CSV sa 500.000 validnih redova zaglavio je test paket duže od 5 minuta | Major / P1 | Security | `app.ts`, `routes/audit.ts` (`multer` bez `limits`, sinhrono pakovanje u handleru) | `SEC-BODY-LIMIT`, `SEC-UPLOAD-LIMIT` |
| A11Y-LABELS | axe: `button-name` (36 dugmadi bez teksta u katalogu), `select-name` (3), `label` (1), `color-contrast` (13, 2 i 12 čvorova) | Major / P1 | Accessibility | Katalog, Pack Station, Fleet Audit | `A11Y-PACK-STATION`, `A11Y-CATALOG` |
| SEC-HEADERS | Nema CSP i `X-Content-Type-Options`, prisutan `X-Powered-By` | Minor / P2 | Security | `app.ts` | `SEC-XPOWERED`, `SEC-NOSNIFF`, `SEC-CSP` |
| BUG-DEL-404 | `DELETE` nepostojećeg resursa vraća 200 | Minor / P2 | Functional | `db.ts` (`deleteProduct`, `deleteBox`) | `BUG-DEL-404` |
| BUG-NAIVE-MULTIBOX | Naive baseline uvek računa jednu kutiju | Minor / P2 | Math | `engine/src/naiveBaseline.ts` | `BUG-NAIVE-MULTIBOX` |
| BUG-RANDOM-INSTANCEID | `Math.random()` u `instanceId`, pa isti ulaz ne daje identičan izlaz | Minor / P2 | Functional | `packer3d.ts` (`expandOrderItems`) | `BUG-RANDOM-INSTANCEID` |
| PERF-AUDIOCTX | `playScannerBeep` pravi novi `AudioContext` pri svakom pozivu i ne zatvara ga. Izmereno: 25 skeniranja daje 25 otvorenih konteksta | Minor / P2 | Performance | `client/src/utils/beep.ts` | `PERF-AUDIOCTX` (E2E) |
| A11Y-MODAL | Modali nemaju `role="dialog"` ni `aria-modal`, Escape ih ne zatvara i fokus izlazi iz modala pri Tab navigaciji (proverano na modalu za novi SKU) | Major / P1 | Accessibility | `CatalogPage.tsx`, `MobileTerminalModal.tsx` | `A11Y-MODAL-ROLE`, `A11Y-MODAL-ESCAPE`, `A11Y-MODAL-TRAP` (E2E) |
| BUG-AUDIT-RACE | Fleet Audit pri otvaranju sam pokreće demo audit. Ako se CSV otpremi pre njegovog završetka, spori demo odgovor kasnije prepiše rezultat otpremljenog fajla (poslednji odgovor pobeđuje) | Major / P1 | Functional | `client/src/pages/FleetAuditPage.tsx:60`, `handleRunAudit` (nema prekida ni redosleda zahteva) | uočeno kao povremeni pad E2E testa, nije izolovano u poseban test |
| PERF-SAVEDB | Sinhroni `fs.writeFileSync` cele baze pri svakoj izmeni (utvrđeno čitanjem koda) | Minor / P2 | Performance | `server/src/db.ts` (`saveDb`) | nije automatizovano |
| SEC-SLIPS-CDN | `slips.html` učitava `qrcode` sa CDN-a bez SRI. U izvršenom E2E-u konzola je prijavila `QRCode is not defined` | Minor / P2 | Security | `client/public/slips.html:7` | pokriveno snimkom konzole u `e2e/artifacts` |
| UX-HANDHELD-DETECT | Režim se određuje jednom pri učitavanju, `search.includes('mobile')` pogađa bilo koji query sa tom rečju | Trivial / P3 | UI/UX | `client/src/App.tsx:29` | nije automatizovano |
| UX-FAVICON | `/box.svg` ne postoji u `client/public`. Vite dev server vraća `index.html`, pa se greška vidi tek na produkcionom hostingu. Konzola beleži i 404 za `/favicon.ico` | Trivial / P3 | UI/UX | `client/index.html:5` | nije automatizovano |
| BUG-UNSORTED-TIERS | Stepeni prevoznika se pretpostavljaju sortirani, a server to ne proverava | Trivial / P3 | Math | `engine/src/costCalculator.ts` | `BUG-UNSORTED-TIERS` |
| DEP-AUDIT | `npm audit`: 8 ranjivosti (2 critical, 2 high, 4 moderate), među njima `zod <4.6.6` i `multer@1.x` | Major / P1 | Security | `package-lock.json` | nije automatizovano |

### Root cause i predlog ispravke za P0

- **SEC-RESET-UNAUTH.** API nema nikakav sloj pristupa. Predlog: API ključ ili sesija za sve mutacije, `demo/reset` isključen van razvojnog okruženja, `cors` sa listom dozvoljenih izvora.
- **BUG-RESCUE-NOT-COMPLIANT.** Kandidat se računa iz granične kutije stavki uz zaokruživanje i minimume (`Math.max(12, ...)`), pa mali artikli daju veći prazan prostor od ograničenja. Dodatno, `packOrder` među kutijama bira najmanji trošak, pa dodata kutija koja ispunjava PPWR gubi od jeftinije koja ga krši. Predlog: prvo filtrirati kandidate koji ispunjavaju PPWR, a trošak koristiti za izbor tek među njima. Rescue kutiju proveriti nad stvarnim rezultatom pre nego što se obrazloženje prikaže.
- **BUG-TOGGLE-ACTIVE.** Klijent šalje delimičan objekat, server zahteva ceo. Predlog: `boxSchema.partial()` za `PUT`, ili da klijent šalje celu kutiju.

## 4. Performanse

Izvršeno: `npm run bench` (`engine/bench/bench.mjs`), jedna mašina, Node 26.

| Scenarij | Prosek | p95 | Napomena |
|---|---|---|---|
| `packOrder`, 120 porudžbina | 0.27 ms | 0.50 ms | maks 10.5 ms (zagrevanje) |
| `packOrder`, 500 porudžbina | 0.08 ms | 0.18 ms | |
| `packOrder`, 1000 porudžbina | 0.05 ms | 0.12 ms | |
| `packSingleBox`, 10, 25, 50, 100, 200 malih artikala | 0.4, 2.5, 5.1, 11.3, 20.2 ms | | rast približno linearan do 200, 125 smešteno u XL |
| `runBatchFleetAudit`, 120 porudžbina | 65 ms | | sinhrono u request handleru |

Uslov "prosek ispod 30 ms po porudžbini" je ispunjen sa velikom rezervom.

### Opterećenje API-ja (`npm run bench:load`)

Izvršeno nad izgrađenim serverom na izolovanom portu i bazi. Latencije su u ms, svi zahtevi su uspeli (0 grešaka).

| Scenarij | Korisnika | Zahteva/s | p50 | p95 | p99 |
|---|---|---|---|---|---|
| `GET /api/catalog` | 10 / 25 / 50 | 1632 / 2325 / 2903 | 6 / 9 / 17 | 9 / 16 / 21 | 12 / 21 / 24 |
| `POST /api/pack` | 10 / 25 / 50 | 1198 / 1889 / 2288 | 7 / 12 / 21 | 24 / 16 / 25 | 32 / 17 / 26 |
| `POST /api/audit/batch` (120 porudžbina) | 10 / 25 / 50 | 24.5 / 29.4 / 29.6 | 372 / 833 / 1632 | 443 / 851 / 1723 | 443 / 851 / 1744 |
| `POST /api/products` (upis u bazu) | 10 | 790 | 11 | 17 | 17 |

Zaključci. Čitanje kataloga i pakovanje skaliraju bez problema. Audit je ograničen na oko 30 zahteva u sekundi jer se izvršava sinhrono u jednoj niti, pa p50 raste linearno sa brojem korisnika (1.6 s pri 50). Pri pet uzastopnih audita ostali zahtevi (`/api/health`) su čekali do 29 ms. Upis cele baze pri svakoj izmeni je na trenutnoj veličini zanemarljiv (789 upisa u sekundi), ali sinhroni upis raste sa veličinom baze.

### Merenja u pregledaču (`e2e/tests/runtime.e2e.ts`)

| Provera | Rezultat |
|---|---|
| WebGL konteksti pri 10, 30 i 90 resetovanja kamere i 5 prelazaka između tabova | Broj nezatvorenih konteksta ostaje 1 bez obzira na broj ponavljanja, pa nema rasta. Taj jedan potiče verovatno od `React.StrictMode` u razvojnom režimu, što u produkcionom buildu nije proveravano |
| `AudioContext` pri 25 skeniranja | 25 napravljeno, 25 otvoreno (potvrđeno curenje, vidi PERF-AUDIOCTX) |
| 15 brzih klikova na `+` | Broj artikala u korpi i rezultat pakovanja se poklapaju posle smirivanja, nema potvrđene trke na ovom toku |
| Odbijena kamera na handheld prikazu (`?mobile=1`) | Prikazuje se poruka o dozvoli, simulator ostaje upotrebljiv, nema neuhvaćenih izuzetaka |

Preostalo i dalje neproverno. Ručni test čitačem ekrana. Produkcioni build za WebGL. Opterećenje preko mreže (testirano na istoj mašini). Produkcioni bundle je 1.99 MB (566 KB gzip), a razdvajanje po rutama (`React.lazy`) i `manualChunks` za `three`, `recharts` i `html5-qrcode` je preporučeno.

## 5. Pokretanje

```bash
npm install
npm test                 # engine (49 testova)
npm run test:server      # API i security (52 testa)
npm run test:all         # engine i server
npm run bench            # benchmark pakera
npm run test:e2e         # Selenium (37 testova)
npm run bench:load       # opterećenje API-ja, 10 do 50 istovremenih korisnika
```

E2E globalni setup pokreće aplikaciju sam, na portovima 3101 (API) i 5273 (HTTPS) i sa izolovanom bazom, pa ne ometa drugi razvojni server na 3001 i 5173. Putanja do baze i portovi se mogu zadati sa `BOXFIT_DATA_DIR`, `E2E_API_PORT` i `E2E_WEB_PORT`. Selenium Manager sam preuzima Chrome. Pri svakom padu se u `e2e/artifacts` snimaju screenshot i konzola.

Izmene u aplikaciji potrebne za testiranje: `server/src/app.ts` (izdvojen Express `app`, bez promene ponašanja), `BOXFIT_DATA_DIR` u `db.ts`, opcioni `VITE_PORT` i `API_PORT` u `vite.config.ts` i `data-testid` atributi uz `aria-label` na dugmadima `+`/`-` i resetu.

## 6. Test code review

- **Determinizam.** Nema `sleep` poziva. Čekanja su isključivo `WebDriverWait`. Nestabilan test kolizije ID-jeva je pronađen u ponovljenim pokretanjima i zamenjen determinističkim (fiksiran `Date.now`), posle čega je 6 uzastopnih pokretanja prošlo.
- **Asercije.** Server testovi proveravaju statuse i tela, engine testovi proveravaju invarijante (granice, preseci, težina), a ne samo postojanje.
- **POM.** Lokatori su u klasama `*Page`. Za elemente koje je trebalo dodati korišćen je `data-testid`, a za ostale vidljivi tekst, što je osetljivo na izmenu natpisa (npr. "Carton Fleet").
- **Poznata ograničenja.** E2E testovi za mobilni tok koriste Chrome sa lažnom kamerom, pa stvarno skeniranje QR koda nije proveravano. Test tastature pokriva modal za novi SKU, ne i ostale modale. Automatska provera `axe-core` ne zamenjuje ručni test sa čitačem ekrana.
- **Test `it.fails`.** Ne štiti od pada iz pogrešnog razloga. Pre uklanjanja oznake treba proveriti da test pada zbog tvrdnje, a ne zbog greške u okruženju.

## 7. Go / No-Go (prvi prolaz)

**No-Go** u tom trenutku. Aktuelna procena je u odeljku 9.

## 8. Ispravke (drugi prolaz)

### Server i engine

| Nalaz | Ispravka | Potvrda |
|---|---|---|
| SEC-RESET-UNAUTH, SEC-DELETE-UNAUTH, SEC-CARRIER-UNAUTH | Zajednički tajni ključ (`BOXFIT_API_KEY`, zaglavlje `X-API-Key`, poređenje otporno na tajming) za svaku izmenu. Bez ključa u produkciji server odbija izmene (403). `demo/reset` je isključen u produkciji osim uz `BOXFIT_ALLOW_DEMO_RESET=1`. Nije autentikacija korisnika, jer ključ stiže u bundle klijenta | `server/tests/security.test.ts` (access control, production mode) |
| SEC-CORS, SEC-HEADERS | `helmet` (CSP, nosniff, bez `X-Powered-By`), CORS samo za izvore iz `BOXFIT_CORS_ORIGINS`, uklonjeno dvostruko montiranje ruta | security testovi |
| SEC-BODY-LIMIT, SEC-UPLOAD-LIMIT, DoS preko količina | JSON 1 MB, CSV 5 MB, 5000 redova, 1000 porudžbina po auditu, tip fajla CSV, najviše 100 linija, 500 po liniji i 1000 jedinica po porudžbini, ograničenje broja zahteva (`/api/pack` 600/min, `/api/audit` 20/min) | security testovi (413, 400, 429) |
| BUG-ID-COLLISION, BUG-DUP-SKU | UUID identifikatori, `INSERT ... ON CONFLICT(id) DO UPDATE` umesto `INSERT OR REPLACE`, 409 za dupli SKU i šifru | `api.test.ts` |
| BUG-DEL-404, BUG-UNKNOWN-PRODUCT, BUG-UNKNOWN-CARRIER | 404 pri brisanju nepostojećeg, 422 za nepoznat `productId` i `carrierId`, 400 za nevalidnu količinu u CSV-u | `api.test.ts` |
| BUG-TOGGLE-ACTIVE | `PUT` prihvata delimične izmene bez ubacivanja podrazumevanih vrednosti u netaknuta polja | `api.test.ts`, E2E |
| Statusi grešaka i curenje | Jedan error handler (400, 401, 403, 404, 409, 413, 422, 500) bez stack-a u odgovoru | security testovi |
| Idempotentnost | `Idempotency-Key` na kreiranju, klijent ga šalje | security testovi |
| BUG-RESCUE-NOT-COMPLIANT | Rescue kutija se predlaže samo ako zaista ostvaruje 50% ili manje, bez fiksnih minimuma, a pakovanje u jednu kutiju prvo bira usklađene kutije, pa najnižu cenu | `engine.extended.test.ts`, E2E |
| BUG-FAKE-CARDBOARD | Ušteda kartona se sabira iz stvarnih rezultata po porudžbini | engine test |
| BUG-NAIVE-MULTIBOX | Baseline računa broj kutija po zapremini i nosivosti | engine test |
| BUG-RANDOM-INSTANCEID, BUG-UNSORTED-TIERS | Deterministični `instanceId`, tarife se sortiraju pre izbora stepena | engine testovi |
| BUG-PRESET-MULTIBOX-NO-SPLIT | Preset je povećan na 15 jedinica i deli se u 2 paketa (BOX-XL i BOX-L). Važi za novu bazu ili posle `demo/reset` | E2E |
| Zavisnosti | `npm audit` je smanjen sa 8 na 2 nalaza (zod 4, multer 2, csv-parse 7, vitest 5) | `npm audit` |

### Klijent

| Nalaz | Ispravka | Potvrda |
|---|---|---|
| BUG-AUDIT-RACE | Novi audit prekida prethodni (`AbortController`), demo audit pri otvaranju se preskače ako je korisnik već pokrenuo svoj. Isto za pakovanje na Pack Station | E2E |
| BUG-ARTICLE24-VOLATILE | Izuzetak se čuva u `localStorage` po sadržaju porudžbine, a oznaka koristi `crypto.randomUUID()`. Panel za izuzetak se prikazuje i kada rescue kutija nije ostvariva | E2E |
| PERF-AUDIOCTX | Jedan deljeni `AudioContext` | E2E (25 skeniranja, najviše 1 kontekst) |
| A11Y: dugmad, select, label | Redizajn je već dodao `aria-label`, a `axe-core` posle ispravki ne prijavljuje nijednu povredu na tri ekrana u svetloj i tamnoj temi | `a11y-report.e2e.ts` (strogo) |
| A11Y-MODAL | Zarobljen fokus i vraćanje fokusa na okidač (uz postojeći `role="dialog"`, Escape i zaključavanje skrolovanja) | E2E |
| Privatnost | Font Archivo i QR biblioteka se isporučuju sa istog origina, `slips.html` više ne koristi CDN, source mape isključene, stranica `privacy.html`, nema kolačića | E2E (svi resursi sa istog origina, nema kolačića) |
| Performanse paketa | Ulazni JS paket je pao sa 1.99 MB na 117 KB. `three` (1.1 MB), `recharts` i `html5-qrcode` se učitavaju po potrebi | `npm run build` |

### UI/UX (na postojećem "die-line" sistemu)

- **Tokeni.** Paleta je prebačena u OKLCH promenljive (`client/scripts/gen-tokens.py` generiše `src/styles/tokens.css`), svetla tema je preračunata iz postojećih heksadecimalnih vrednosti, a ivice su alfa vrednosti boje teksta.
- **Tamna tema** sa dubinom (svetlija površina, tanka svetla ivica i gornji highlight umesto senke). Prekidač teme menja ikonicu uz zamućenje, nema treptanja pri učitavanju, a tema prati sistemsku postavku dok korisnik ne izabere.
- **Interakcije.** Pritisak dugmeta `scale(0.97)`, prelaz između stranica preko View Transitions (160 ms, poštuje `prefers-reduced-motion`), puls potvrde pri evidentiranju izuzetka, toast sa opcijom "Undo" umesto `confirm()` pri brisanju, optimistično prebacivanje kutije, učitavanje u fazama (ništa do 1 s, skeleton do 10 s, zatim proteklo vreme), meni komandi (`Ctrl+K`) i prečice `Alt+1/2/3`.
- **Mobilni prikaz.** Mete dodira od 44 px na uređajima sa dodirom, `dvh`, `safe-area-inset` na zaglavljima, mikro-fontovi podignuti na 11 px.
- **Detektor** (`impeccable detect`) prijavljuje jednu savetodavnu napomenu: pozadinska mreža tela stranice. Zadržana je jer je deo postojećeg identiteta (podloga za sečenje kartona) i bila je tu pre ovih izmena.

### Preostalo (nije urađeno)

- Ključ API-ja je zajednička tajna u bundle-u klijenta. Prava autentikacija po korisniku nije dodata.
- CSP za statički frontend mora da postavi hosting ispred aplikacije. `helmet` pokriva samo API.
- Batch audit se i dalje izvršava sinhrono u jednoj niti (oko 28 zahteva u sekundi, p50 1.8 s pri 50 korisnika). Ograničenja broja zahteva i veličine ublažavaju zloupotrebu, ali premeštanje u radnu nit nije urađeno.
- `npm audit`: preostala 2 nalaza su u `vite` i `esbuild` (razvojni server), a ispravka traži Vite 8.
- `/api/network-info` i dalje vraća LAN adresu, jer je potrebna za QR kod.
- Ručni test čitačem ekrana, produkcioni build za WebGL i merenje preko mreže.
- Stavke iz liste koje nisu primenjene. Teksture i dekorativni efekti (filc, rebrasto staklo, zrnasti gradijenti, ASCII i slično) i pokreti iz crtanog filma (squash, stretch, lukovi, anticipacija) ne služe alatu koji se koristi stalno. Stavke za Next.js, Supabase, Stripe, JWT, COPPA, email i slično ne važe za aplikaciju bez naloga, plaćanja i emaila.

## 9. Go / No-Go (aktuelno)

**Uslovni Go za interni razvoj i demo.** Za javnu objavu ostaje No-Go dok se ne uvede autentikacija po korisniku i ne postavi CSP na hostingu.

| Kriterijum | Stanje |
|---|---|
| 0 otvorenih P0, Blocker i Critical nalaza | Ispunjen za kod. Autentikacija po korisniku je preostala za javnu objavu |
| 100% prolaznost fizičkih i PPWR invarijanti, prosek ispod 30 ms | Ispunjen (49/49, prosek ispod 1 ms) |
| 100% prolaznost kritičnih E2E tokova | Ispunjen (46/46) |
| 0 Critical/Serious WCAG 2.1 AA povreda | Ispunjen u automatskoj proveri za obe teme. Ručni test čitačem ekrana nije urađen |

---

## 10. Ažuriranje posle prelaska na PostgreSQL, prijavu i realne podatke

**Stanje testova (poslednje pokretanje):**

| Sloj | Testova | Rezultat |
|---|---|---|
| Engine (Vitest) | 73 | svi prolaze |
| Server API, RBAC, tenanti, bezbednost (Supertest) | 109 | svi prolaze |
| Selenium E2E + axe-core (obe teme) | 37 | svi prolaze u jednom celom pokretanju; skup traje oko 2,4 minuta (ranije oko 6,5) |

**Šta je promenjeno u testovima:**
- Uklonjeni su duplikati: dva primerka istih blokova u `api.test.ts`, drugi axe sken (pokriva ga izveštaj za obe teme), test koji samo pravi screenshotove, dva testa koja su ponavljala korake Člana 24 i podele na više kutija, trivijalni test tipa loga i test navigacije koji su pokrivali drugi testovi.
- E2E server ima isključen rate limit (`BOXFIT_RATE_LIMIT_DISABLED=1`), jer stalni reseti i auditi inače daju 429.
- Test za rescue kutiju sada proverava da se šalje zahtev nabavci, a ne da stanica upisuje kutiju u katalog (poslovno pravilo).
- Dodati su testovi za mailere, dijagonalno postavljanje (prava zapremina tela), nosivost, hazard grupe, optimizator flote, RBAC, izolaciju tenanta, registar pošiljki, CSV formula injection, izveštaj i seed zahteve za kutije.

**Ispravljeni nalazi iz ovog kruga:**
- P0: dijagonalno postavljeni artikli su računali zapreminu opisanog kvadra, što je moglo da prikaže lažan PPWR PASS. Sada se koristi prava zapremina tela.
- P2: TLS ka PostgreSQL-u proverava sertifikat po defaultu, `/api/network-info` traži prijavu, putanje sa završnom kosom crtom se normalizuju na jednom mestu, boje u 3D prikazu se ne alociraju pri svakom renderu.
- A11y: dugme upozorenja i crveni brojevi u tamnoj temi su dobili dovoljan kontrast.
- Stabilnost: oporavak oštećene lokalne baze posle prekinutog `tsx watch` restarta.

**Poznata ograničenja:** nema ručnog testa čitača ekrana, E2E se vrti samo u headless Chrome-u, tarife kurira su ilustrativne, a ocena „Go / No-Go” iz odeljka 9 nije ponovo izračunata.
