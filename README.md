# Filamentár

Desktopová aplikácia pre Windows a macOS, ktorá ukáže, koľko naozaj stojí každá 3D tlač. Vedie sklad filamentov, upozorní na dokúpenie a je živo napojená na Bambu Lab tlačiarne.

## Čo vie

**Kalkulačka v troch krokoch**
- Krok 1 – Model: čo naceňuješ, pre koho, na ktorej tlačiarni a koľko kusov chceš. Krok 2 – Materiál a čas: cievky, gramy, čas tlače jednej dosky, koľko kusov sa zmestí na dosku, tvoja práca, elektrina a doplnky. Krok 3 – Cena. Pri každom kroku je popis aj výsledok (počet vecí, čas, cena), vpravo stále vidíš súhrn a cenu.
- „Koľko to bude stáť?“: veľká suma, pod ňou kusy a gramy, koľko vychádza 1 g, náklady, náklad na 1 g a koľko dostaneš nad náklady (alebo o koľko si pod nimi).
- Obrázky: náhľad zo súboru zo slicera sa pridá sám. Vlastné fotky pridáš tlačidlom Fotka, pretiahnutím obrázka do kalkulačky alebo cez Ctrl+V. Kliknutím na náhľad vyberieš hlavný obrázok. Ten je potom v Histórii aj na odhade. Fotky sa pri vkladaní zmenšia, aby nezaberali miesto.
- Počet kusov a dosky: zadáš, koľko kusov chceš a koľko sa ich zmestí na jednu dosku. Kalkulačka vypočíta počet dosiek, celkový čas a spotrebu (napr. 3 kusy na 2 dosky).
- Cena tromi spôsobmi: suma zadaná ručne (za kus alebo spolu, priamo v tabuľke „Veci v nacenení“), prirážka k nákladom v % (0 % znamená len náklady) alebo cena za 1 gram výtlačku. Pri cene za gram vidíš, koľko ťa 1 g stojí (filament, elektrina, stroj, práca aj doplnky), a kalkulačka upozorní, keď je tvoja cena pod nákladmi.
- Náhľad odhadu: „Odhad ceny 3D tlače“ pre známych – dátum, pre koho, kto pripravil, obrázok, model, kusy a suma. Vyberieš, či sa ukáže obrázok, materiál, čas tlače a doplnky, a pridáš poznámku. Na konci je vždy veta, že ide o približný odhad. Odhad skopíruješ ako text do správy, vytlačíš alebo uložíš do PDF.
- **Zoznam 3D návrhov**: uložené odhady s obrázkom, menom, dátumom, kusmi a sumou. Hľadanie, filter podľa obdobia a zoradenie. Odhad z neho znova zobrazíš, upravíš, vytlačíš, použiješ ako nový alebo zmažeš.
- **Viac vecí v jednom nacenení** (napr. 4 rôzne modely pre jedného človeka): pretiahni viac súborov zo slicera naraz alebo pridaj vec tlačidlom „Pridať vec“ – každá vec má vlastné obrázky, súbor, kusy, materiál, čas a prácu. Pri súbore s viacerými doskami pridáš ďalšiu dosku ako samostatnú vec. V kroku Materiál a čas prepínaš medzi vecami hore.
- Cena nacenenia je spoločná (prirážka v % alebo cena za 1 g) a pri jednej veci ju môžeš zmeniť („Zmeniť“ v tabuľke vecí) alebo prepísať vlastnou sumou za kus či spolu. Druhé číslo sa dopočíta, vec je označená „zadaná ručne“ a „Vrátiť spoločnú“ (alebo vymazané políčko) ju vráti. Keď je suma pod nákladmi, kalkulačka to napíše. Ručná suma je konečná a nezaokrúhľuje sa. Doplnok za celé nacenenie (napr. balenie) sa pripočíta raz, bez prirážky. Rezerva na zlyhanie platí pre všetky veci.
- Odhad s viacerými vecami má riadok na každú vec (s malým obrázkom a materiálom), riadok balenia a súčet. V Zozname 3D návrhov je celé nacenenie jeden riadok s náhľadmi vecí; dá sa nájsť aj podľa veci vo vnútri.
- Kalkuláciu uložíš ako Odhad, Plánovanú tlač, Vytlačenú alebo Zlyhanú. Odhady sú v Zozname 3D návrhov, ostatné v Histórii. Nacenenie s viacerými vecami sa ako Odhad uloží spolu; ako Plánovaná tlač, Vytlačená alebo Zlyhaná sa každá vec zapíše do Histórie samostatne (aj s odpočtom zo skladu).
- Načíta narezaný `.gcode.3mf` z Bambu Studia / Orca Slicera alebo `.gcode` (aj PrusaSlicer a Cura): čas, gramy pre každý filament, náhľad a výber dosky pri viacerých doskách.
- Filamenty sa samé spárujú s cievkami zo skladu podľa materiálu a farby.
- Prehľadný výber cievky: farebný krúžok, výrobca, typ a farba, na konci zostatok a kód. Dá sa hľadať a ovládať klávesnicou. Rovnaký výber je aj pri priradení cievky k slotu AMS.
- Súbor zo slicera pretiahneš do prvého kroku alebo ho vyberieš tlačidlom (aj viac naraz). Je nepovinný – všetko sa dá zadať aj ručne.
- Počíta filament, odpad pri výmene farieb, elektrinu, opotrebenie tlačiarne, údržbu, prácu (príprava na zákazku, dokončovanie na kus), doplnky (magnety, krabica…) a rezervu na zlyhané tlače.
- Odpad pri výmene farieb sa počíta za každú dosku.
- Pri každom filamente vidíš cievku, koľko na nej je a koľko ostane po tlači; upozorní, keď filament nevystačí.
- Sledovaný priečinok (Nastavenia → Súbory zo slicera): keď doň uložíš narezaný súbor z Bambu Studia (File → Export → Export plate sliced file), Filamentár ho hneď prečíta, upozorní ťa a jedným klikom ho otvorí v kalkulačke. Cenu tak vidíš ešte pred tlačou.

**Sklad filamentov**
- Cievky s farbou, materiálom, variantom, kódom farby, cenou, zostatkom, umiestnením a odkazom do obchodu.
- Knižnica filamentov: pri pridávaní cievky vyberáš výrobcu, materiál, variant a farbu zo zoznamu. Bambu Lab má všetky rady (PLA Basic, Matte, Silk+, PETG HF, TPU…) s oficiálnymi názvami a kódmi farieb, napríklad Jade White 10100. Kód zo štítka cievky stačí napísať do hľadania. Ďalších vyše 30 výrobcov (Prusament, Polymaker, eSun, Sunlu, Elegoo, Devil Design, Fiberlogy, Spectrum…) má rady a farby z otvorenej databázy SpoolmanDB.
- Nového výrobcu, variant alebo farbu pridáš priamo vo formulári alebo v záložke Knižnica filamentov. Uložia sa do tvojej knižnice a nabudúce ich vyberieš zo zoznamu.
- Záložka Knižnica filamentov: prehľad všetkých farieb výrobcu, hľadanie podľa názvu alebo kódu, prepínač „Len farby, ktoré mám“ a pridanie cievky jedným klikom.
- Originálna Bambu cievka pridaná z AMS dostane oficiálny názov a kód farby. Pri starších cievkach s vlastným názvom aplikácia ponúkne najbližšiu oficiálnu farbu.
- **Regál**: cievky stoja na policiach podľa materiálu (alebo výrobcu, farby, zostatku) tak, ako v skutočnosti – hrúbka návinu zodpovedá zostatku, pod každou je menovka s gramami a farbou. Oranžová menovka znamená, že cievka dochádza, priesvitná cievka je práve v tlačiarni. Kliknutím sa vedľa ukáže detail s odvážením, nacenením, sušením a úpravou. Prepneš aj na karty alebo zoznam.
- Filtre, vyhľadávanie, zoradenie (predvolene podľa farby: červené, oranžové a hnedé, žlté, zelené, modré, fialové, ružové – všetky ružové spolu –, potom biela, sivé a čierna; aj podľa materiálu, výrobcu, zostatku), súhrn podľa materiálu a hodnota zásob.
- Odváženie cievky (od hmotnosti na váhe sa odpočíta prázdna cievka), záznam sušenia aj s cenou elektriny. Odvážená alebo ručne zadaná hodnota ostáva aj pri originálnej Bambu cievke v AMS, ďalej sa od nej odpočítavajú tlače.
- **Kópia cievky**: nová cievka s rovnakými údajmi, zmeníš len to, čo treba. Kód, RFID, miesto v AMS, zostatok a história ostávajú pôvodnej cievke.
- Hľadanie v celej aplikácii funguje aj bez dĺžňov a mäkčeňov („cierna“ nájde Čierna).
- Nákupný zoznam: čo dochádza a nemáš ďalšiu rovnakú cievku, aj odhad, na koľko dní ti cievka vydrží pri tvojej spotrebe. Tlačidlo „Kúpené“ založí novú cievku podľa starej. Tlačidlo „Nekupovať znova“ cievku zo zoznamu a z upozornení vyradí (dá sa vrátiť).
- Plánovaný nákup: filament, ktorý ešte nemáš, si naplánuješ v nákupnom zozname („Naplánovať filament“), v Knižnici filamentov alebo vo formulári novej cievky („Naplánovať nákup“) – výrobca, materiál, variant, farba, počet kusov a približná cena. „Kúpené → do skladu“ založí cievky s rovnakými údajmi; pri čiastočnom nákupe zvyšok ostane v pláne. Knižnica naplánované farby označí.
- Typ cievky pri vážení: Bambu Lab refill je prvý a pre nové cievky Bambu Lab predvolený (na opakovane použiteľnej cievke 250 g, samotný 0 g).
- Štítky s QR kódom na cievky, farebný krúžok sa vytlačí vždy (aj viacfarebný).

**Sklad doplnkov**
- Všetko, čo dávaš k výtlačkom: magnety podľa veľkosti, lepidlá, svetlá, kabeláž, skrutky a vložky, balenie a čokoľvek ďalšie. Pri každom doplnku je veľkosť alebo variant, kód produktu, kategória, zostatok, cena za jednotku, odkaz do obchodu a poznámka. Počíta sa v kusoch, gramoch, mililitroch, metroch alebo baleniach.
- Nákup zapíšeš množstvom a cenou spolu alebo po baleniach (4 balenia po 2 ks, 7,24 € za balenie), cenu za jednotku aplikácia vypočíta. Pri doplnku ostáva zoznam nákupov s cenami, každý sa dá upraviť alebo zmazať a stav na sklade sa prepočíta. Po ručnom „Opraviť stav“ staršie nákupy stav už nemenia. Do kalkulácie sa berie cena z posledného nákupu (pri nákupe sa dá nechať aj pôvodná alebo ju zadáš ručne).
- **Kópia doplnku**: nový doplnok s rovnakými údajmi aj cenou, bez stavu, nákupov a kódu pôvodného.
- Hľadanie podľa názvu, kódu aj veľkosti („6x3“ nájde 6 × 3 mm), filtre podľa kategórií, zoradenie a vlastné kategórie (pridať, premenovať, odstrániť) s ikonou podľa výberu. „Opraviť stav“ po prepočítaní.
- V kalkulačke (Doplnky a balenie, aj Za celé nacenenie) tlačidlo „Vybrať zo skladu doplnkov“: nájdeš doplnok, pridáš ho a zadáš množstvo na kus alebo raz za zákazku. Doplnok, ktorý ešte v sklade nemáš, založíš priamo odtiaľ. „Pridať ručne“ ostáva pre jednorazové veci; tie sa zo skladu neodpočítavajú.
- **Zostavy**: skupina doplnkov, ktoré používaš spolu (napr. LED, vypínač a batéria). Vytvoríš ju v Sklade doplnkov alebo v kalkulačke z práve pridaných doplnkov a nabudúce ju pridáš jedným kliknutím.
- Pri uložení ako Vytlačené alebo Zlyhané sa doplnky odpočítajú spolu s filamentom. Okno vopred ukáže, čo sa odpočíta a koľko zostane. Pri úprave záznamu sa odpočet prepočíta, pri zmazaní sa dá všetko vrátiť. Odhad zo skladu nič neodpočíta.
- Keď doplnok klesne pod tvoju hranicu, aplikácia upozorní a doplnok sa ukáže na Prehľade, v ľavom menu a v nákupnom zozname („Kúpené“ otvorí zápis nákupu).

**Tlačiarne Bambu Lab (A1, A1 mini, A2L, P1P, P1S, P2S, P3C, X1, X1C, X1E, X2D, H2S, H2D, H2C, H3C)**
- Pripojenie cez Bambu účet (ako Bambu Studio, na tlačiarni netreba nič prepínať) alebo priamo v sieti.
- Živý stav: percentá, vrstvy, výška vrstvy (z nastavení tlače v Bambu Studiu – pri pripojení cez Bambu účet z cloudu, v sieti zo súboru v tlačiarni; na prvej vrstve jej výška), čas do konca, teploty, svetlo, hlásenia HMS. Pri hlásení je uvedená časť tlačiarne a pri častých kódoch aj význam po slovensky. Upozornenie na ten istý kód príde najviac raz za 6 hodín, bežné priebežné hlásenia (napr. kontrola prvej vrstvy) vôbec.
- Panel „Práve sa tlačí“: názov tlače, čas zo slicera, koľko zostáva a kedy bude hotová (dnes / zajtra / deň a dátum). Pri každom filamente koľko sa už minulo a za koľko a koľko bude za celú tlač, súhrn „Tlač ťa zatiaľ stojí“ (filament, elektrina, opotrebenie) a odhad celej tlače. Doteraz sa počíta podľa vrstiev zo súboru v tlačiarni (aj pri viacfarebnej tlači), pri pripojení len cez Bambu cloud podľa percent. Skrátene aj pri tlačiarni na Prehľade.
- Kresba tlačiarne podľa skutočného modelu: P3C s AMS 3P (7 cievok: vpredu sloty 1, 3, 5, 7, vzadu 2, 4, 6) a siedmimi tryskami, P1/P2S/X/H s komorou a AMS hore, A1 a A1 mini s otvoreným rámom, AMS lite vedľa alebo cievkou na držiaku. Na Prehľade stoja všetky tlačiarne na jednom stole, svetlý režim má svetlé pozadie a tmavý tmavé. Výtlačok na podložke je náhľad zo slicera a rastie podľa vrstiev; popisy pri kresbe ukazujú aktívnu cievku, teplotu trysky a vrstvu. Prúžok priebehu má farby filamentov tlače. Cievky majú rovnaký tvar ako v regáli. Tlačiareň bez AMS má cievku na držiaku vo farbe filamentu (aj na novšom firmvéri, ktorý ju hlási ako vir_slot). Keď tlačiareň farbu externej cievky nehlási, použije sa farba cievky zo skladu, ktorá je k nej priradená; externú cievku sa dá nastaviť aj ručne, rovnako ako slot AMS.
- P3C a H3C: AMS 3P má sloty 1–7 a AMS 3H sloty 1–9, spotreba sa pripíše slotu, z ktorého sa naozaj tlačilo (aj podľa číslovania v Bambu cloude).
- Klik na tlačiareň na Prehľade otvorí jej detail so všetkými údajmi: priebeh, teploty, vrstvy, signál, firmvér, HMS, práve tlačené filamenty s cenou, AMS, opotrebenie, údržba a denník.
- Pri pripojení v domácej sieti s ovládaním aj kamera (A1 a P1 priamo, X1 / P2S / P3C / X2D / H2 / H3C cez ffmpeg) a ovládanie: pozastaviť, pokračovať, zastaviť (s potvrdením), svetlo a rýchlosť.
- Automatický záznam každej tlače: po skončení vytvorí záznam v histórii s presnou spotrebou zo súboru v tlačiarni, spočíta náklady a odpočíta filament z priradených cievok. Zlyhané a zrušené tlače účtuje podľa toho, kam sa dostali.
- Živý odpočet: počas tlače sa pri cievke, z ktorej sa tlačí (v slote AMS aj na držiaku mimo AMS), ukazuje zostatok znížený o to, čo sa už minulo, s riadkom „−X g počas tlače“ – v detaile tlačiarne, na ilustrácii aj v Sklade. Do skladu sa zapíše raz, po skončení tlače (pri zrušenej tlači len to, čo sa naozaj minulo).
- Originálne Bambu cievky s RFID sa spárujú a odpočítavajú po gramoch ako všetky ostatné. AMS hlási zostatok len v celých percentách (1 % = 10 g pri kilovej cievke), preto slúži ako kontrola: zostatok sa podľa neho opraví, len keď sa rozchádza o viac ako 10 g, napríklad keď sa tlačilo bez spusteného Filamentára. Odváženú hodnotu neprepíše. Keď AMS zostatok nepočíta (vypnuté „Update remaining capacity“), percentá sa neberú. Kontrola sa dá pri cievke vypnúť. Novú cievku v AMS aplikácia sama nájde v sklade (RFID podľa radu a kódu farby, bez RFID podľa materiálu a farby nastavenej pre slot): keď sedí jediná, priradí ju a dá vedieť, keď viac, navrhne ich. Keď sa cievka v slote vymení alebo vyberie, staré priradenie zruší. Zmeny AMS sa zlučujú po slotoch (P1 a A1 posielajú len zmeny) a po vložení alebo vybratí cievky si aplikácia vypýta celý stav. Cievka, o ktorej tlačiareň nič nevie (bez RFID a nenastavená v tlačiarni), sa ukáže ako „Neznámy filament“. Čo tlačiareň o slote hlási, je zapísané v denníku tlačiarne. „Obnoviť“ pri AMS povie, či tlačiareň poslala celý stav.
- Priradenie slotu AMS sa dá kedykoľvek zmeniť alebo zrušiť (klik na kód cievky v slote, v Sklade „Odpojiť“). Pri zmene ponúkne presun už odpočítanej spotreby zo zlej cievky na správnu.
- Ručne nastavený slot: keď priradíš cievku, ktorá nesedí s tým, čo hlási tlačiareň (napr. iný filament na cievke s RFID štítkom inej farby), aplikácia sa opýta a po potvrdení má tvoja cievka prednosť – v AMS aj na kresbe jej farba so značkou „ručne“, spotreba sa odpočíta z nej a zostatok sa z AMS nepreberá. Keď tlačiareň o slote začne hlásiť niečo iné alebo sa po vypnutí znova ozve (cez Bambu účet to hlási cloud, v sieti opätovné spojenie), dá vedieť s voľbou „Ponechať“ alebo „Prevziať z tlačiarne“. Keď tlačiareň začne hlásiť to isté ako tvoja cievka, ručné nastavenie sa zruší samo.
- Keď sa obsah slotu zmení a v sklade taká cievka nie je, aplikácia dá vedieť hneď.
- Sila signálu Wi-Fi slovom: napríklad „Dobrý (−67 dBm)“.
- Voliteľne skutočná spotreba zo smart zásuvky (Shelly Gen1/Gen2/Gen3, Tasmota).
- Poradie tlačiarní si nastavíš potiahnutím alebo šípkami v Tlačiarňach. Platí všade v aplikácii.
- Odpracované hodiny: pri pripojení cez Bambu účet sa sčítajú z celej histórie tlačí v Bambu cloude (aj spred používania Filamentára), inak z Histórie Filamentára. Pripočíta sa bežiaca tlač a ručná oprava. Stav sa dá zadať aj ručne (napr. z tlačiarne) – odvtedy sa pripočítavajú len nové tlače. Ukáže sa zostávajúca životnosť, pri 90 % príde upozornenie a po prekročení sa ukazuje, o koľko hodín je prekročená (s jedným upozornením).
- Údržba podľa odpracovaných hodín v paneli Opotrebenie: čistenie a mazanie osí (A1 každých 200 h, ostatné 300 h), kontrola trysky a hotendu (500 h), extrudér, nožík a ventilátory (1 000 h), opotrebenie hotendu a ozubenia extrudéra (3 000 h), remene X/Y (P1/X1 4 700 h, ostatné 5 000 h), ložiská, vedenia a motory (A1 5 000 h, ostatné 8 000 h). Keď sa krok blíži alebo nastal, príde raz upozornenie s odporúčaním; „Hotovo“ zapíše vykonanie a ďalší krok sa ráta odtiaľ. Bambu Lab udáva údržbu v mesiacoch, hodiny pri opotrebení dielov sú zo skúseností majiteľov.
- Predvolená životnosť: A1 mini 4 000 h, A1 a A2L 5 000 h, P1P, P1S, P2S, X1, X1C 8 000 h, X2D a P3C 7 000 h, X1E a rad H 8 000 h (podľa skúseností majiteľov; v úprave tlačiarne sa dá zmeniť).
- Upozornenia na koniec tlače, chyby a dochádzajúci filament. Okienka vpravo dole zmiznú samy alebo ich hneď zavrieš krížikom. Po zatvorení okna beží ďalej v lište.

**Navigácia**: tlačidlo Späť vráti na predchádzajúcu obrazovku na to isté miesto (napríklad zo Skladu do Kalkulačky a späť ku tej istej cievke). Funguje aj Alt+← a bočné tlačidlo myši. Každá obrazovka si pamätá, kde bola posunutá.

**Offline súbor (sklad filamentov, sklad doplnkov, kalkulačka a odhady)**
- V Sklade filamentov alebo Sklade doplnkov tlačidlo Offline súbor → Vytvoriť offline súbor. Vznikne jeden súbor HTML so skladom filamentov, skladom doplnkov, knižnicou filamentov a kalkulačkou ceny tlače.
- Otvoríš ho dvojklikom v prehliadači na ľubovoľnom počítači. Funguje úplne offline: bez internetu, bez inštalácie, bez GitHubu aj bez Claude. Nič sa z neho nikam neposiela.
- V súbore sú cievky, vlastná knižnica, doplnky aj s nákupmi, kategóriami a zostavami, tlačiarne (len údaje pre výpočet ceny, bez IP adresy, prístupového kódu a sériového čísla) a ceny z Nastavení s tvojím menom na odhad.
- V offline súbore pridávaš, vážiš, upravuješ a odoberáš cievky, spravuješ celý sklad doplnkov (nový doplnok, kópia, nákup, opraviť stav, úprava, kategórie, zmazanie) a počítaš cenu tlače. Odhad si uložíš do Zoznamu 3D návrhov a importom ho prenesieš do počítača. Zostavy sa dajú použiť, vytvárajú sa vo Filamentári. Doplnky vyberáš priamo v kalkulačke a chýbajúci tam aj založíš. Zmeny sa pamätajú v prehliadači. Tlačidlom Exportovať zmeny ich uložíš do súboru JSON.
- Vo Filamentári: Offline súbor → Importovať zmeny. Pred zápisom uvidíš, čo sa zmení. Zostatok odvážený v offline súbore sa zníži o to, čo tlačiareň spotrebovala po vážení. Nákup doplnkov sa pripočíta k tomu, čo je vo Filamentári, a od stavu opraveného v offline súbore sa odpočíta, čo minuli tlače zapísané potom. Keď si ten istý údaj zmenil na oboch miestach, platí novšia zmena. Odhady pribudnú do Zoznamu 3D návrhov s cenou z offline súboru; odhad, ktorý si medzitým zmenil v počítači, sa neprepíše. Ten istý súbor zmien sa dá importovať aj viackrát, nič sa nezdvojí.
- Po importe si vytvor nový offline súbor, aby mal aktuálne dáta.

**História a štatistiky**: náklady po mesiacoch, na čo išli peniaze, úspešnosť, filtre a export do CSV pre Excel.

## Aktualizácie

Od verzie 1.5.1 sa Filamentár aktualizuje sám z GitHub Releases. Pri spustení a potom každé 4 hodiny skontroluje, či je nová verzia, a stiahne ju na pozadí. Vľavo dole sa potom ukáže „Nová verzia je pripravená“. Klikneš na **Reštartovať a aktualizovať**, alebo sa nainštaluje sama pri ďalšom ukončení aplikácie. Stav aktualizácií nájdeš aj v Nastaveniach.

Prechod zo staršej verzie: verzie do 1.5.0 sa kvôli chybe samy neaktualizovali (v Nastaveniach písali „Automatické aktualizácie nie sú nastavené“). Raz si stiahni `Filamentar-Setup-x.y.z.exe` zo stránky [Releases](https://github.com/frto3d/filamentar/releases/latest) a nainštaluj ju cez starú verziu. Dáta zostanú. Od verzie 1.5.1 už všetko pôjde samo.

Na Macu Apple automatickú inštaláciu nepodpísaných aplikácií nedovolí. Filamentár novú verziu oznámi a otvorí stránku na stiahnutie.

Zostavovanie na GitHube je pri verejnom repozitári zadarmo. Bežné vydanie zostavuje len Windows. Verziu pre Mac zostavíš na požiadanie: Actions → Vydanie novej verzie → Run workflow → zaškrtni macOS.

**Vydanie novej verzie (pre vývoj):** zvýš `version` v `package.json`, dopíš `build/release-notes.md` a nahraj zmenu do vetvy `main`. GitHub Actions spozná nové číslo verzie, spustí testy a zostaví inštalačku. Hotovú aplikáciu potom na skúšku naozaj spustí a až keď sa otvorí, zverejní ju v Releases. Bežné zmeny bez nového čísla verzie nič nevydávajú.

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

Sú tri spôsoby a pri každej tlačiarni si vyberieš jeden.

**Cez Bambu účet (najjednoduchšie)** – tak, ako sa pripája Bambu Studio cez Wi-Fi:
1. Tlačiarne → **Bambu účet** → prihlás sa rovnakým e-mailom a heslom ako v Bambu Studiu. Ak príde overovací kód na e-mail (alebo ho máš v autentifikátore), zadáš ho v aplikácii.
2. Zobrazia sa tlačiarne z účtu. Pri každej klikni na **Pridať**.
3. Na tlačiarni nič neprepínaš a Bambu Handy funguje ďalej. Uvidíš stav tlače, teploty a AMS. Každá tlač sa zapíše do histórie aj so spotrebou filamentu z cloudu. Úloha v cloude sa hľadá podľa čísla, ktoré hlási tlačiareň (nikdy sa nevezme staršia tlač toho istého súboru), a spotreba sa pripíše cievke v slote, z ktorého sa naozaj tlačilo. Slot filamentu sa berie z plošného čísla slotu z cloudu (amsId/slotId len náhradne) a spresní sa podľa tabuľky slotov, ktorú hlási tlačiareň (novší firmvér).
4. Bambu Lab cez cloud iným aplikáciám nepovoľuje ovládanie ani kameru. Tie ostanú v Bambu Studiu a Handy. Filamentár tlačiareň cez cloud len sleduje: nič na ňu neposiela, iba si občas vypýta aktuálny stav. Odpovede tlačiarne na príkazy z Bambu Studia či Handy (napr. svetlo) ignoruje.
5. Ak si sa registroval cez Google alebo Apple, použi „Iné spôsoby prihlásenia → Prihlásiť sa cez web Bambu Lab“. Druhá možnosť je nastaviť si heslo v Bambu Handy (profil → Zabezpečenie účtu → Zmeniť heslo).

Heslo sa posiela iba do Bambu Lab a aplikácia ho neukladá. Ukladá sa len prihlasovací token, zašifrovaný systémom (Windows DPAPI / macOS Keychain). Do záloh sa nedostane. Cookies z prihlásenia sa na disk nezapisujú a po prihlásení sa zmažú. Ak systém šifrovanie neponúka, token ostane len v pamäti a prihlásenie platí do vypnutia aplikácie. Platí približne 3 mesiace, potom sa prihlásiš znova. Aplikácia sa pýta cloudu šetrne: zoznam tlačí si stiahne raz za tlač, nie pri každej správe.

**V domácej sieti, len sledovanie (najbezpečnejšie)** – bez účtu a bez internetu:
1. Na displeji tlačiarne v sieťových nastaveniach nájdeš **IP adresu** a **prístupový kód (Access Code)**. Ak je tlačiareň v tvojom Bambu účte a si prihlásený, kód sa doplní sám a stačí IP adresa.
2. V úprave tlačiarne zvoľ „V domácej sieti, len sledovanie“, vyplň údaje a klikni na **Otestovať pripojenie**. Ak sa Windows opýta na firewall, povoľ súkromné siete.
3. Filamentár tlačiarni posiela len žiadosť o stav. Tlačidlá na ovládanie ani kamera sa nezobrazujú a príkaz sa neodošle ani omylom.
4. Na tlačiarni zvyčajne netreba nič prepínať a Bambu Handy funguje ďalej. Podľa skúseností iných aplikácií to platí pre A1, P1S a P2S. Ak tlačiareň spojenie odmietne, jej model alebo firmvér to nepovoľuje. Vtedy nechaj Bambu účet.
5. Počítač musí byť v rovnakej sieti ako tlačiareň. Hodiny z histórie účtu sa takto nenačítajú.

**V domácej sieti s ovládaním a kamerou:**
1. Na displeji tlačiarne v sieťových nastaveniach nájdeš **IP adresu** a **prístupový kód (Access Code)**. **Sériové číslo** je v informáciách o zariadení alebo v Bambu Studiu.
2. Na aktuálnom firmvéri zapni **LAN Only Mode** a v ňom **Developer Mode** ([návod na Bambu Lab Wiki](https://wiki.bambulab.com/en/knowledge-sharing/enable-developer-mode)). V tomto režime nefunguje Bambu Handy ani cloud a tlačiareň môže ovládať každý v sieti, kto pozná jej kód. Zapni ho, len ak ovládanie z Filamentára naozaj chceš.
3. V aplikácii pri tlačiarni zvoľ „V domácej sieti s ovládaním a kamerou“, vyplň údaje a klikni na Otestovať pripojenie. Ak sa Windows opýta na firewall, povoľ súkromné siete.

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
dosky          = kusy / kusov na doske (filament, odpad, čas a elektrina sa násobia počtom dosiek)
cena           = náklady × (1 + prirážka)            – pri prirážke v %
               = cena za 1 g × gramy všetkých dosiek  – pri cene za gram
               potom / (1 − poplatok platformy) × (1 + DPH), ak ich máš v Nastaveniach zapnuté, zaokrúhlené nahor za kus
               = tvoja suma za kus × kusy alebo spolu  – pri cene zadanej ručne (konečná suma, bez úprav)
náklad na 1 g  = náklady / gramy všetkých dosiek
nacenenie      = súčet cien vecí (každá vec ako samostatná zákazka) + doplnky za celé nacenenie (raz, bez prirážky)
```

Príkon tlačiarní pri tlači je podľa [Bambu Lab Wiki – Power consumption](https://wiki.bambulab.com/en/general/power-consumption). Pre A2L, P2S, P3C, X2D, H2S, H2C a H3C ho výrobca na tej stránke nezverejnil, preto sú to odhady. Pri tlačiarni ich prepíšeš vlastnými číslami, napríklad zo smart zásuvky.

## Dáta

Všetko ostáva len v tvojom počítači, v jednom súbore `filamentar-data.json`. Aplikácia si každý deň robí zálohu a posledných 14 si nechá v priečinku `zalohy`.
- Windows: `%APPDATA%\Filamentár`
- macOS: `~/Library/Application Support/Filamentár`

Zálohu exportuješ a obnovíš v Nastaveniach. Neobsahuje prihlásenie do Bambu účtu ani prístupové kódy tlačiarní. Pri obnove na tom istom počítači kódy ostanú, na novom ich doplníš v úprave tlačiarne.

**Zálohy exportované do verzie 1.22.0 obsahujú prístupové kódy tlačiarní v čitateľnej podobe.** Nikomu ich neposielaj, alebo ich zmaž a exportuj novú.

## Bezpečnosť

- **Tajné údaje.** Prihlasovací token a prístupové kódy tlačiarní šifruje systém (Windows DPAPI / macOS Keychain). Prečíta ich len tvoj účet na tvojom počítači. Nejdú do okna aplikácie, do záloh ani do offline súboru.
- **Tlačiarne.** Kód sa posiela len zariadeniu v domácej sieti (alebo VPN), nikdy na internet. Pri prvom spojení si Filamentár zapamätá certifikát tlačiarne. Ak sa na jej adrese neskôr hlási iné zariadenie, neprihlási sa a opýta sa ťa.
- **Len sledovanie.** Cez Bambu účet a v režime „len sledovanie“ sa tlačiarni odošle iba žiadosť o stav. Iný príkaz aplikácia zablokuje priamo pred odoslaním.
- **Okno aplikácie** sa nepripája na internet, nečíta súbory v počítači a nemá prístup ku kamere, mikrofónu ani polohe. Vidí len súbory vlastného rozhrania.
- **Cudzie súbory.** Zálohy, zmeny z offline súboru, .3mf a správy z tlačiarne sa pred použitím kontrolujú. Zo zálohy sa nikdy neprevezme prihlásenie ani cesta k programu.
- **Offline súbor** spustí len vlastné skripty a nesmie sa pripojiť na internet.
- **Vydania.** Zostavuje ich GitHub Actions zo zdrojového kódu v tomto repozitári. Odtlačok inštalačky sa overí pred vydaním aj pri aktualizácii. Kód z balíkov tretích strán nemá pri zostavovaní prístup k vydaniam.

Čo aplikácia nevyrieši: nie je podpísaná plateným certifikátom, preto ju sťahuj len z [Releases](https://github.com/frto3d/filamentar/releases/latest). Program, ktorý už beží pod tvojím účtom vo Windows, sa môže dostať k tomu, k čomu aj ty. Na Bambu účte a na GitHube si zapni dvojstupňové overenie.

## Obmedzenia

- Cez Bambu účet je k dispozícii len sledovanie (bez kamery a ovládania). Tak to Bambu Lab určuje pre aplikácie tretích strán.
- Presná spotreba z tlačiarne sa dá načítať, len keď tlačiareň ukladá súbor s tlačou na SD kartu alebo do `/cache`. Inak aplikácia použije pokles percent v AMS (iba originálne cievky s RFID) alebo záznam označí na kontrolu.
- Kamera X1, P2S, P3C, X2D, H2 a H3C potrebuje [ffmpeg](https://ffmpeg.org) a v tlačiarni zapnuté „LAN Mode Liveview“.
- Aplikácia nie je podpísaná certifikátom Apple ani Microsoft (pozri vyššie, ako ju povoliť).

## Pre vývojárov

```
src/main/      hlavný proces Electronu (tajné údaje, spojenia v sieti, MQTT, Bambu účet, kamera, FTPS, smart zásuvka, automatický záznam, úložisko)
src/shared/    modely tlačiarní, výpočet nákladov, čítanie .3mf a G-kódu (spoločné pre obe strany)
src/renderer/  rozhranie (čisté HTML/CSS/JS bez zostavovania)
test/          testy: npm test
```

Protokol tlačiarní vychádza z komunitnej dokumentácie [OpenBambuAPI](https://github.com/Doridian/OpenBambuAPI). Knižnica filamentov: farby Bambu Lab z údajov Bambu Studia, ostatní výrobcovia zo [SpoolmanDB](https://github.com/Donkie/SpoolmanDB) (MIT). Knižnicu znova zostavíš skriptom `scripts/build-library.py`. Rozhranie sa dá otvoriť aj v prehliadači (`src/renderer/index.html`). Vtedy beží so simulovanými ukážkovými dátami.

## Licencia

Copyright © 2026 FRTO3D. Všetky práva vyhradené. Kód je zverejnený len na nahliadnutie, podmienky sú v súbore [LICENSE](LICENSE). Chybu nahlásiš v záložke [Issues](../../issues).
