# Filamentár

Aplikácia pre Windows a macOS, ktorá ukáže, koľko naozaj stojí každá 3D tlač. Vedie sklad filamentov a doplnkov a sleduje tlačiarne Bambu Lab.

- **Kalkulačka** – cena z filamentu, času, elektriny, opotrebenia, práce a doplnkov. Načíta súbor z Bambu Studia alebo Orca Slicera.
- **Sklad filamentov** – zostatky, regál, váženie, sušenie, nákupný zoznam, štítky s QR kódom.
- **Sklad doplnkov** – magnety, skrutky, svetlá, balenie, s nákupmi a zostavami.
- **Tlačiarne** – živý stav, automatický záznam každej tlače a odpočet filamentu z cievok.
- **Odhady a História** – odhad ceny pre známych, náklady po mesiacoch, export do CSV.
- **Offline súbor** – sklad a kalkulačka v jednom súbore HTML pre iný počítač, bez internetu.

## Inštalácia

Stiahni `Filamentar-Setup-x.y.z.exe` z [Releases](https://github.com/frto3d/filamentar/releases/latest) a spusti ho. Aplikácia nie je podpísaná plateným certifikátom, preto Windows môže zobraziť upozornenie: klikni na „Ďalšie informácie“ → „Spustiť aj tak“. Ďalšie verzie si Filamentár stiahne sám.

Verzia pre Mac sa zostavuje len na požiadanie a aktualizuje sa ručne.

## Pripojenie tlačiarne

- **Bambu účet** – najjednoduchšie, na tlačiarni netreba nič prepínať. Len sledovanie.
- **V domácej sieti, len sledovanie** – stačí IP adresa a prístupový kód z displeja tlačiarne. Bez účtu a bez internetu.
- **V domácej sieti s ovládaním a kamerou** – treba zapnúť LAN Only Mode a Developer Mode. Bambu Handy ani cloud potom nefungujú a tlačiareň môže ovládať každý v sieti, kto pozná jej kód.

## Dáta a bezpečnosť

Všetko ostáva v tvojom počítači, zálohu exportuješ v Nastaveniach. Heslo sa neukladá, prihlásenie a prístupové kódy tlačiarní šifruje systém a nejdú do záloh ani do offline súboru.

**Zálohy exportované do verzie 1.22.0 obsahujú prístupové kódy tlačiarní v čitateľnej podobe.** Nikomu ich neposielaj, alebo ich zmaž a exportuj novú.

## Licencia

Copyright © 2026 FRTO3D. Všetky práva vyhradené, podmienky sú v súbore [LICENSE](LICENSE). Farby filamentov: Bambu Studio a [SpoolmanDB](https://github.com/Donkie/SpoolmanDB) (MIT). Protokol tlačiarní: [OpenBambuAPI](https://github.com/Doridian/OpenBambuAPI).
