/*
 * Tajné údaje (token Bambu účtu, prístupové kódy tlačiarní). Šifruje ich systém – Windows DPAPI / macOS Keychain –
 * takže sa dajú prečítať len v tom istom účte na tom istom počítači. Nešifrovane sa na disk nezapíšu nikdy.
 */
const PLAIN_CODE = /("accessCode"\s*:\s*)"((?!enc:)(?:[^"\\]|\\.)+)"/g;

function createSecrets(safeStorage) {
  const available = () => { try { return !!safeStorage.isEncryptionAvailable(); } catch (e) { return false; } };
  const s = {
    available,
    isEncrypted: v => String(v || '').startsWith('enc:'),
    /** Zašifruje text; keď systém šifrovanie neponúka, vráti null (volajúci údaj neuloží). */
    encrypt: t => { if (!available()) return null; try { return 'enc:' + safeStorage.encryptString(String(t)).toString('base64'); } catch (e) { return null; } },
    /** Prečíta uložený údaj. Staré nešifrované hodnoty ešte prečíta, iný počítač alebo účet dostane null. */
    decrypt: v => {
      const x = String(v || '');
      if (!x) return null;
      if (!x.startsWith('enc:')) return x.replace(/^raw:/, '') || null;
      try { return safeStorage.decryptString(Buffer.from(x.slice(4), 'base64')); } catch (e) { return null; }
    },
    /** Text súboru s dátami: nešifrované prístupové kódy nahradí šifrovanými. Bez zmeny vráti null. */
    scrubText: text => {
      if (!available()) return null;
      let n = 0;
      const out = String(text).replace(PLAIN_CODE, (m, key, raw) => {
        let code; try { code = JSON.parse('"' + raw + '"'); } catch (e) { code = raw; }
        const enc = s.encrypt(code);
        if (!enc) return m;
        n++;
        return key + JSON.stringify(enc);
      });
      return n ? out : null;
    }
  };
  return s;
}

module.exports = { createSecrets };
