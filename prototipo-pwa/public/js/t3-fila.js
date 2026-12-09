// Teste 3 (iPhone): fila em IndexedDB parada por mais de 7 dias com o app instalado.
// Teste 4: envio de 20 fotos com o app fechado (Background Sync).
(function () {
  const P = self.P;

  async function resumo() {
    const itens = await P.todos('fila');
    const bytes = itens.reduce((s, i) => s + (i.blob?.size || 0), 0);
    const maisAntigo = itens.reduce((m, i) => (!m || i.criadoEm < m ? i.criadoEm : m), null);
    const carimbo = await P.get('meta', 'carimbo-t3');
    const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
    return {
      itensNaFila: itens.length,
      mb: +(bytes / 1048576).toFixed(1),
      itemMaisAntigo: maisAntigo ? `${((Date.now() - Date.parse(maisAntigo)) / 3600000).toFixed(1)} h` : null,
      carimboT3: carimbo ? `criado ha ${((Date.now() - Date.parse(carimbo.criadoEm)) / 86400000).toFixed(2)} dias, ${carimbo.itens} itens` : 'nao criado',
      persistido: navigator.storage?.persisted ? await navigator.storage.persisted() : null,
      usoMb: est ? +(est.usage / 1048576).toFixed(1) : null,
      cotaMb: est ? Math.round(est.quota / 1048576) : null,
    };
  }
  P.resumoFila = resumo;

  P.acoes['t3.estado'] = async () => P.logar('t3', 'estado da fila', await resumo());

  P.acoes['t3.carimbar'] = async () => {
    const blob = await P.fotoSintetica(250);
    for (let i = 0; i < 5; i++) await P.put('fila', { id: `carimbo-${i}`, criadoEm: new Date().toISOString(), blob, origem: 'carimbo-t3' });
    await P.put('meta', { criadoEm: new Date().toISOString(), itens: 5 }, 'carimbo-t3');
    await P.logar('t3', 'carimbo criado. Instale o app, deixe parado 8+ dias sem abrir e confira com "Ver estado".', await resumo());
  };

  async function enfileirar(n) {
    const blob = await P.fotoSintetica(400);
    for (let i = 0; i < n; i++) await P.put('fila', { id: crypto.randomUUID(), criadoEm: new Date().toISOString(), blob, origem: 'sintetica' });
    await P.logar('t4', `${n} fotos enfileiradas`, { kbCada: P.kb(blob.size) });
  }

  P.acoes['t4.enfileirar'] = () => enfileirar(Number(document.getElementById('t4-n').value) || 20);

  // Envio em primeiro plano, para comparar com o do Service Worker.
  P.acoes['t4.enviar'] = async () => {
    const itens = (await P.todos('fila')).filter((i) => i.origem === 'sintetica');
    const t0 = performance.now();
    let ok = 0;
    for (const it of itens) {
      const nome = await P.nomeAparelho();
      const r = await fetch('/api/foto', { method: 'POST', headers: { 'x-aparelho': nome, 'x-origem': 'app-aberto', 'x-foto-id': it.id, 'content-type': 'image/jpeg' }, body: it.blob });
      if (!r.ok) { await P.logar('t4', 'envio com o app aberto: falha', { status: r.status, ok }); break; }
      await P.apagar('fila', it.id);
      ok++;
    }
    await P.logar('t4', 'envio com o app aberto: fim', { enviados: ok, de: itens.length, s: Math.round((performance.now() - t0) / 1000) });
  };

  P.acoes['t4.sync'] = async () => {
    const reg = await navigator.serviceWorker.ready;
    if (!('sync' in reg)) return P.logar('t4', 'Background Sync NAO existe neste navegador (esperado no iPhone)');
    await reg.sync.register('enviar-fila');
    await P.logar('t4', 'sync registrado ("enviar-fila"). Agora FECHE o app (deslize para fora), espere ~10 min e reabra.');
  };

  // Quem enviou o que, visto do servidor: separa envio do app aberto e do Service Worker.
  P.acoes['t4.servidor'] = async () => {
    const r = await P.api('/api/fotos');
    await P.logar('t4', 'recebido no servidor (por origem)', r.corpo);
  };

  P.acoes['t4.logsw'] = async () => {
    const todos = (await P.todos('logs')).filter((l) => l.secao === 'sync' || l.secao === 'sw');
    await P.logar('t4', `log do Service Worker (${todos.length} linhas)`, todos.slice(-15).map((l) => ({ em: l.em, msg: l.msg, dados: l.dados })));
  };
})();
