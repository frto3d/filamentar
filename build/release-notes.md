## Novinky vo verzii 1.23.0

Táto verzia je o bezpečnosti.

- **Nové pripojenie „V domácej sieti, len sledovanie“.** Filamentár číta tlačiareň priamo, bez Bambu účtu a bez internetu, a nič jej neposiela. Zapneš ho v úprave tlačiarne. Ak je tlačiareň v tvojom účte, stačí doplniť IP adresu.
- **Prístupové kódy tlačiarní sú zašifrované.** Doteraz boli v súbore s dátami čitateľné. Existujúce kódy sa zašifrujú samy, aj v denných zálohách.
- **Kód dostane len tvoja tlačiareň.** Ak sa na jej adrese hlási iné zariadenie, Filamentár sa neprihlási a opýta sa ťa. Mimo domácej siete sa kód nepošle vôbec.
- **Po prihlásení do Bambu účtu nezostanú na disku cookies.** Uložený je len zašifrovaný token.
- **Okno aplikácie nemá prístup na internet ani k súborom v počítači** a zálohy, offline zmeny aj súbory 3MF sa pred použitím kontrolujú.
- Každá nová verzia sa pred vydaním skúšobne spustí.

**Skontroluj staré zálohy.** Tie, ktoré si exportoval do verzie 1.22.0, obsahujú prístupové kódy tlačiarní v čitateľnej podobe. Nikomu ich neposielaj, alebo ich zmaž a exportuj novú.

Zobrazenie Skladu filamentov (regál, karty, zoznam) si po aktualizácii raz vyber znova.
