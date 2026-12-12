# Filamentár

Desktopová aplikácia pre Windows a macOS, ktorá ukáže, koľko naozaj stojí každá 3D tlač. Vedie sklad filamentov, upozorní na dokúpenie a je živo napojená na Bambu Lab tlačiarne.

## Čo vie

**Kalkulačka nákladov**
- Načíta narezaný `.gcode.3mf` z Bambu Studia / Orca Slicera alebo `.gcode` (aj PrusaSlicer a Cura): čas, gramy pre každý filament, náhľad a výber dosky pri viacerých doskách.
- Filamenty sa samé spárujú s cievkami zo skladu podľa materiálu a farby.
- Počíta filament, odpad pri výmene farieb, elektrinu, opotrebenie tlačiarne, údržbu, prácu (príprava na zákazku, dokončovanie na kus), doplnky (magnety, krabica…) a rezervu na zlyhané tlače.
- Navrhne predajnú cenu s prirážkou, poplatkom platformy a DPH, zaokrúhlenú za kus. Ponuku skopíruješ do správy alebo vytlačíš.
- Upozorní, keď na cievke nezostáva dosť filamentu na zákazku.
- Sledovaný priečinok (Nastavenia → Súbory zo slicera): keď doň uložíš narezaný súbor z Bambu Studia (File → Export → Export plate sliced file), Filamentár ho hneď prečíta, upozorní ťa a jedným klikom ho otvorí v kalkulačke. Cenu tak vidíš ešte pred tlačou.

**Sklad filamentov**
- Cievky s farbou, materiálom, variantom, kódom farby, cenou, zostatkom, umiestnením a odkazom do obchodu.
- Knižnica filamentov: pri pridávaní cievky vyberáš výrobcu, materiál, variant a farbu zo zoznamu. Bambu Lab má všetky rady (PLA Basic, Matte, Silk+, PETG HF, TPU…) s oficiálnymi názvami a kódmi farieb, napríklad Jade White 10100. Kód zo štítka cievky stačí napísať do hľadania. Ďalších vyše 30 výrobcov (Prusament, Polymaker, eSun, Sunlu, Elegoo, Devil Design, Fiberlogy, Spectrum…) má rady a farby z otvorenej databázy SpoolmanDB.
- Nového výrobcu, variant alebo farbu pridáš priamo vo formulári alebo v záložke Knižnica filamentov. Uložia sa do tvojej knižnice a nabudúce ich vyberieš zo zoznamu.
- Záložka Knižnica filamentov: prehľad všetkých farieb výrobcu, hľadanie podľa názvu alebo kódu, prepínač „Len farby, ktoré mám“ a pridanie cievky jedným klikom.
- Originálna Bambu cievka pridaná z AMS dostane oficiálny názov a kód farby. Pri starších cievkach s vlastným názvom aplikácia ponúkne najbližšiu oficiálnu farbu.
- Vizuálna cievka, ktorej návin zodpovedá zostatku. Filtre, vyhľadávanie, súhrn podľa materiálu a hodnota zásob.
- Odváženie cievky (od hmotnosti na váhe sa odpočíta prázdna cievka), záznam sušenia aj s cenou elektriny.
- Nákupný zoznam: čo dochádza a nemáš ďalšiu rovnakú cievku, aj odhad, na koľko dní ti cievka vydrží pri tvojej spotrebe. Tlačidlo „Kúpené“ založí novú cievku podľa starej. Tlačidlo „Nekupovať znova“ cievku zo zoznamu a z upozornení vyradí (dá sa vrátiť).
- Štítky s QR kódom na cievky.

**Tlačiarne Bambu Lab (A1, A1 mini, A2L, P1P, P1S, P2S, P3C, X1, X1C, X1E, X2D, H2S, H2D, H2C, H3C)**
- Pripojenie cez Bambu účet (ako Bambu Studio, na tlačiarni netreba nič prepínať) alebo priamo v sieti.
- Živý stav: percentá, vrstvy, čas do konca, teploty, rýchlosť, svetlo, hlásenia HMS.
- Panel „Práve sa tlačí“: názov tlače, čas zo slicera, koľko zostáva, koľko gramov ktorého filamentu tlač spotrebuje, z ktorej cievky a odhad nákladov. Spotreba sa číta z Bambu cloudu (pri pripojení cez účet) alebo zo súboru v tlačiarni (pri pripojení v sieti) chvíľu po začiatku tlače.
- Ilustrácia tlačiarne, v ktorej rastie výtlačok vo farbe práve používaného filamentu, a obsah AMS so zostatkami. P3C a H3C majú nakreslený zásobník nástrojov vo farbách filamentov.
- Pri pripojení priamo v sieti aj kamera (A1 a P1 priamo, X1 / P2S / P3C / X2D / H2 / H3C cez ffmpeg) a ovládanie: pozastaviť, pokračovať, zastaviť (s potvrdením), svetlo a rýchlosť.
- Automatický záznam každej tlače: po skončení vytvorí záznam v histórii s presnou spotrebou zo súboru v tlačiarni, spočíta náklady a odpočíta filament z priradených cievok. Zlyhané a zrušené tlače účtuje podľa toho, kam sa dostali.
- Originálne Bambu cievky s RFID sa spárujú a ich zostatok sa preberá z AMS.
- Voliteľne skutočná spotreba zo smart zásuvky (Shelly Gen1/Gen2/Gen3, Tasmota).
- Upozornenia na koniec tlače, chyby a dochádzajúci filament. Po zatvorení okna beží ďalej v lište.

**Prístup z tabletu a mobilu**
- Filamentár v počítači sprístupní svoje rozhranie v domácej Wi-Fi. Otvoríš ho v prehliadači na iPade, Androide, mobile aj inom počítači, bez inštalácie a bez cloudu.
- Zapneš ho v Nastaveniach → Prístup z tabletu a mobilu. Tablet naskenuje QR kód a je spárovaný. Potom si ho pridaj na plochu: v Safari Zdieľať → Pridať na plochu, v Chrome menu ⋮ → Pridať na plochu.
- Dáta zostávajú v počítači. Čo pridáš na tablete, hneď vidíš v počítači aj na ostatných zariadeniach, a naopak. Počítač musí byť zapnutý a Filamentár spustený, stačí v lište.
- Bezpečnosť: bez prístupového kľúča z QR kódu sa nedá nič čítať ani meniť. Pripojiť sa dá len z domácej siete. Tlačidlom „Nový kľúč“ odpojíš všetky zariadenia naraz. Z tabletu sa nedá prihlásiť do Bambu účtu, obnoviť zálohu, meniť cestu k ffmpeg ani sledovaný priečinok, tie veci sú len v počítači.
- Windows sa pri prvom zapnutí opýta na bránu firewall. Povoľ v nej Súkromné siete.

**Offline sklad v mobile a tablete**
- Sklad si vezmeš do mobilu a cievky pridávaš (aj s knižnicou a kódmi farieb), vážiš a odoberáš bez internetu a bez počítača.
- Adresa: https://frto3d.github.io/filamentar/ (otvor v Safari alebo Chrome a pridaj na plochu, potom funguje offline). Na Androide môžeš použiť aj samostatný súbor HTML.
- V počítači: Sklad filamentov → Mobil → Stiahnuť sklad pre mobil. Súbor si pošli do mobilu a načítaj ho v offline sklade.
- V mobile: Uložiť zmeny pre počítač. V počítači: Sklad filamentov → Mobil → Načítať zmeny z mobilu. Pred zápisom uvidíš, čo sa zmení.
- Zostatok odvážený v mobile sa v počítači zníži o to, čo tlačiarne spotrebovali po vážení. Ten istý súbor zmien sa dá načítať aj viackrát, nič sa nezdvojí.
- Offline sklad na GitHub Pages treba raz zapnúť: na GitHube Settings → Pages → Source: GitHub Actions, potom Actions → Offline sklad (GitHub Pages) → Run workflow.

**História a štatistiky**: náklady po mesiacoch, na čo išli peniaze, úspešnosť, filtre a export do CSV pre Excel.

## Aktualizácie

Od verzie 1.5.1 sa Filamentár aktualizuje sám z GitHub Releases. Pri spustení a potom každé 4 hodiny skontroluje, či je nová verzia, a stiahne ju na pozadí. Vľavo dole sa potom ukáže „Nová verzia je pripravená“. Klikneš na **Reštartovať a aktualizovať**, alebo sa nainštaluje sama pri ďalšom ukončení aplikácie. Stav aktualizácií nájdeš aj v Nastaveniach.

Prechod zo staršej verzie: verzie do 1.5.0 sa kvôli chybe samy neaktualizovali (v Nastaveniach písali „Automatické aktualizácie nie sú nastavené“). Raz si stiahni `Filamentar-Setup-x.y.z.exe` zo stránky [Releases](https://github.com/frto3d/filamentar/releases/latest) a nainštaluj ju cez starú verziu. Dáta zostanú. Od verzie 1.5.1 už všetko pôjde samo.

Na Macu Apple automatickú inštaláciu nepodpísaných aplikácií nedovolí. Filamentár novú verziu oznámi a otvorí stránku na stiahnutie.

Zostavovanie na GitHube je pri verejnom repozitári zadarmo. Bežné vydanie zostavuje len Windows. Verziu pre Mac zostavíš na požiadanie: Actions → Vydanie novej verzie → Run workflow → zaškrtni macOS.

**Vydanie novej verzie (pre vývoj):** zvýš `version` v `package.json`, dopíš `build/release-notes.md` a nahraj zmenu do vetvy `main`. GitHub Actions spozná nové číslo verzie, spustí testy, zostaví inštalačky a zverejní ich v Releases. Bežné zmeny bez nového čísla verzie nič nevydávajú.

## Spustenie

Potrebuješ [Node.js LTS](https://nodejs.org) (jednorazovo).

**Windows**
1. Rozbaľ priečinok `filamentar`.
2. Dvojklikom spusti `Spustit-Windows.bat`. Prvé spustenie stiahne balíčky (pár minút).
3. Ak chceš klasickú inštalačku, spusti `Vytvorit-instalacku-Windows.bat`. V priečinku `dist` vznikne `Filamentar-Setup-x.y.z.exe` a prenosná verzia bez inštalácie. Windows môže pri prvom spustení ukázať SmartScreen. Klikni na „Ďalšie informácie“ → „Spustiť aj tak“, lebo aplikácia nie je podpísaná certifikátom.

**macOS**
1. Rozbaľ priečinok `filamentar`.
2. Na `Spustit-Mac.command` klikni pravým tlačidlom → Otvoriť (iba prvýkrát, kvôli Gatekeeperu).
3. Aplikáciu do priečinka Aplikácie vytvoríš cez `Vytvorit-aplikaciu-Mac.command`. V `dist` vznikne `.dmg` pre tvoj Mac.
4. Ak si `.dmg` stiahol z iného počítača a macOS hlási „poškodená aplikácia“, spusti v Termináli `xattr -cr /Applications/Filamentár.app`.

Z príkazového riadku: `npm install`, potom `npm start`. Inštalačky vytvoríš cez `npm run dist:win` alebo `npm run dist:mac`.

## Pripojenie tlačiarne

Sú dva spôsoby a pri každej tlačiarni si vyberieš jeden.

**Cez Bambu účet (odporúčané)** – tak, ako sa pripája Bambu Studio cez Wi-Fi:
1. Tlačiarne → **Bambu účet** → prihlás sa rovnakým e-mailom a heslom ako v Bambu Studiu. Ak príde overovací kód na e-mail (alebo ho máš v autentifikátore), zadáš ho v aplikácii.
2. Zobrazia sa tlačiarne z účtu. Pri každej klikni na **Pridať**.
3. Na tlačiarni nič neprepínaš a Bambu Handy funguje ďalej. Uvidíš stav tlače, teploty a AMS. Každá tlač sa zapíše do histórie aj so spotrebou filamentu z cloudu.
4. Bambu Lab cez cloud iným aplikáciám nepovoľuje ovládanie ani kameru. Tie ostanú v Bambu Studiu a Handy.
5. Ak si sa registroval cez Google alebo Apple, použi „Iné spôsoby prihlásenia → Prihlásiť sa cez web Bambu Lab“. Druhá možnosť je nastaviť si heslo v Bambu Handy (profil → Zabezpečenie účtu → Zmeniť heslo).

Heslo sa posiela iba do Bambu Lab a aplikácia ho neukladá. Ukladá sa len prihlasovací token, zašifrovaný systémom (Windows DPAPI / macOS Keychain). Do záloh sa nedostane. Platí približne 3 mesiace, potom sa prihlásiš znova. Aplikácia sa pýta cloudu šetrne: zoznam tlačí si stiahne raz za tlač, nie pri každej správe.

**Priamo v sieti (LAN)** – aj s kamerou a ovládaním:
1. Na displeji tlačiarne v sieťových nastaveniach nájdeš **IP adresu** a **prístupový kód (Access Code)**. **Sériové číslo** je v informáciách o zariadení alebo v Bambu Studiu.
2. Na aktuálnom firmvéri zapni **LAN Only Mode** a v ňom **Developer Mode** ([návod na Bambu Lab Wiki](https://wiki.bambulab.com/en/knowledge-sharing/enable-developer-mode)). V tomto režime nefunguje Bambu Handy ani cloud.
3. V aplikácii pri tlačiarni zvoľ „Priamo v sieti“, vyplň údaje a klikni na Otestovať pripojenie. Ak sa Windows opýta na firewall, povoľ súkromné siete.

Porty pri pripojení v sieti: 8883 (MQTT), 990 (FTPS), 6000 (kamera A1/P1), 322 (kamera ostatných modelov).

## Ako sa počíta cena

```
filament       = Σ gramy × cena cievky za kg
odpad          = gramy odpadu × priemerná cena filamentu za gram
elektrina      = (príkon tlačiarne + AMS) × hodiny × cena kWh   (alebo namerané kWh)
opotrebenie    = (kúpna cena + vylepšenia) / životnosť v hodinách × hodiny + údržba za hodinu × hodiny
rezerva        = (filament + odpad + elektrina + opotrebenie) × f / (1 − f)
práca          = (príprava + dokončovanie × kusy) / 60 × hodinová sadzba
náklady        = všetko vyššie + doplnky
predajná cena  = náklady × (1 + prirážka) / (1 − poplatok platformy) × (1 + DPH), zaokrúhlené nahor za kus
```

Príkon tlačiarní pri tlači je podľa [Bambu Lab Wiki – Power consumption](https://wiki.bambulab.com/en/general/power-consumption). Pre A2L, P2S, P3C, X2D, H2S, H2C a H3C ho výrobca na tej stránke nezverejnil, preto sú to odhady. Pri tlačiarni ich prepíšeš vlastnými číslami, napríklad zo smart zásuvky.

## Dáta

Všetko ostáva len v tvojom počítači, v jednom súbore `filamentar-data.json`. Aplikácia si každý deň robí zálohu a posledných 14 si nechá v priečinku `zalohy`.
- Windows: `%APPDATA%\Filamentár`
- macOS: `~/Library/Application Support/Filamentár`

Zálohu exportuješ a obnovíš v Nastaveniach.

## Obmedzenia

- Cez Bambu účet je k dispozícii len sledovanie (bez kamery a ovládania). Tak to Bambu Lab určuje pre aplikácie tretích strán.
- Presná spotreba z tlačiarne sa dá načítať, len keď tlačiareň ukladá súbor s tlačou na SD kartu alebo do `/cache`. Inak aplikácia použije pokles percent v AMS (iba originálne cievky s RFID) alebo záznam označí na kontrolu.
- Kamera X1, P2S, P3C, X2D, H2 a H3C potrebuje [ffmpeg](https://ffmpeg.org) a v tlačiarni zapnuté „LAN Mode Liveview“.
- Aplikácia nie je podpísaná certifikátom Apple ani Microsoft (pozri vyššie, ako ju povoliť).

## Pre vývojárov

```
src/main/      hlavný proces Electronu (MQTT, Bambu účet, kamera, FTPS, smart zásuvka, automatický záznam, úložisko)
src/shared/    modely tlačiarní, výpočet nákladov, čítanie .3mf a G-kódu (spoločné pre obe strany)
src/renderer/  rozhranie (čisté HTML/CSS/JS bez zostavovania)
test/          testy: npm test
```

Protokol tlačiarní vychádza z komunitnej dokumentácie [OpenBambuAPI](https://github.com/Doridian/OpenBambuAPI). Knižnica filamentov: farby Bambu Lab z údajov Bambu Studia, ostatní výrobcovia zo [SpoolmanDB](https://github.com/Donkie/SpoolmanDB) (MIT). Knižnicu znova zostavíš skriptom `scripts/build-library.py`. Rozhranie sa dá otvoriť aj v prehliadači (`src/renderer/index.html`). Vtedy beží so simulovanými ukážkovými dátami.

## Licencia

Copyright © 2026 FRTO3D. Všetky práva vyhradené. Kód je zverejnený len na nahliadnutie, podmienky sú v súbore [LICENSE](LICENSE). Chybu nahlásiš v záložke [Issues](../../issues).
