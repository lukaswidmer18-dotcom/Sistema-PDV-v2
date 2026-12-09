// PROTOTIPO DESCARTAVEL (ticket 17). Script classico: roda na pagina e no Service Worker.
(function () {
  const P = (self.P = self.P || {});
  P.acoes = P.acoes || {};
  let dbPromise = null;

  P.abrirDb = () =>
    (dbPromise ||= new Promise((ok, erro) => {
      const r = indexedDB.open('proto', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('fila', { keyPath: 'id' });
        d.createObjectStore('logs', { autoIncrement: true });
        d.createObjectStore('meta');
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => erro(r.error);
    }));

  P.tx = async (store, modo, fn) => {
    const db = await P.abrirDb();
    return new Promise((ok, erro) => {
      const t = db.transaction(store, modo);
      let res;
      const rq = fn(t.objectStore(store));
      if (rq) rq.onsuccess = () => (res = rq.result);
      t.oncomplete = () => ok(res);
      t.onerror = () => erro(t.error);
      t.onabort = () => erro(t.error);
    });
  };
  P.put = (store, valor, chave) => P.tx(store, 'readwrite', (s) => (chave === undefined ? s.put(valor) : s.put(valor, chave)));
  P.get = (store, chave) => P.tx(store, 'readonly', (s) => s.get(chave));
  P.todos = (store) => P.tx(store, 'readonly', (s) => s.getAll());
  P.apagar = (store, chave) => P.tx(store, 'readwrite', (s) => s.delete(chave));
  P.contar = (store) => P.tx(store, 'readonly', (s) => s.count());
  P.limpar = (store) => P.tx(store, 'readwrite', (s) => s.clear());

  // Log: grava no IndexedDB (sobrevive ao app fechado) e avisa a tela, se houver.
  P.aoLogar = null;
  P.logar = async (secao, msg, dados) => {
    const linha = { em: new Date().toISOString(), origem: self.document ? 'pagina' : 'sw', secao, msg, dados: dados ?? null };
    try { await P.put('logs', linha); } catch (e) { /* o log nao pode derrubar o teste */ }
    if (P.aoLogar) P.aoLogar(linha);
    return linha;
  };

  P.nomeAparelho = async () => (await P.get('meta', 'nomeAparelho')) || 'sem-nome';

  P.api = async (caminho, opcoes = {}) => {
    const nome = await P.nomeAparelho();
    const t0 = performance.now();
    const r = await fetch(caminho, { ...opcoes, headers: { 'x-aparelho': nome, ...(opcoes.headers || {}) } });
    const corpo = await r.json().catch(() => null);
    return { status: r.status, ok: r.ok, ms: Math.round(performance.now() - t0), corpo };
  };

  P.mediana = (v) => {
    const s = [...v].sort((a, b) => a - b);
    return s.length ? s[Math.floor(s.length / 2)] : null;
  };
  P.kb = (bytes) => Math.round(bytes / 1024);
  P.dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));
})();
