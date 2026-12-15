## Oprava vo verzii 1.16.1

- Panel „Práve sa tlačí“ ukazoval pri viacfarebnej tlači zlú cievku (napr. na P2S obidva filamenty ako cievku zo slotu 1). Slot filamentu sa teraz berie z čísla slotu, ktoré posiela Bambu cloud rovnako pre všetky tlačiarne, a spresní sa podľa toho, z ktorého slotu tlačiareň filament naozaj tlačí. Pri každom filamente je napísaný slot (napr. AMS 1·4) a filament, z ktorého sa práve tlačí, má značku „tlačí sa“.
- Tlač, ktorá beží počas aktualizácie, si spotrebu z cloudu načíta znova so správnymi slotmi.
