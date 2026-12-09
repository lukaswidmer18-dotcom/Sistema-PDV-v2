// Teste 6: a chave do Aparelho volta depois de restaurar backup (iCloud/Google) em aparelho novo?
// Cria um id e um par de chaves NAO exportavel no IndexedDB. Anote o id e a impressao digital no
// aparelho antigo, restaure o backup no novo, abra o app e compare.
(function () {
  const P = self.P;
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

  async function estado() {
    let meta = await P.get('meta', 'aparelho');
    let criada = false;
    if (!meta) {
      const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
      const pub = await crypto.subtle.exportKey('raw', par.publicKey);
      meta = { id: crypto.randomUUID(), criadoEm: new Date().toISOString(), impressao: hex(await crypto.subtle.digest('SHA-256', pub)).slice(0, 16) };
      await P.put('meta', par, 'par');
      await P.put('meta', meta, 'aparelho');
      try { localStorage.setItem('aparelho-id', meta.id); } catch (_) {}
      criada = true;
    }
    const par = await P.get('meta', 'par');
    let assina = false;
    try {
      const dados = new TextEncoder().encode('teste');
      const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, par.privateKey, dados);
      assina = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, par.publicKey, sig, dados);
    } catch (_) { /* chave invalida */ }
    return {
      criadaAgora: criada,
      id: meta.id,
      impressaoDigital: meta.impressao,
      criadaEm: meta.criadoEm,
      chaveAindaAssina: assina,
      localStorageIgual: localStorage.getItem('aparelho-id') === meta.id,
      modelo: navigator.userAgent.slice(0, 90),
    };
  }

  P.acoes['t6.ver'] = async () => P.logar('t6', 'chave do Aparelho', await estado());
  P.t6Boot = () => estado().then((e) => P.logar('t6', e.criadaAgora ? 'chave criada nesta abertura' : 'chave ja existia', e));
})();
