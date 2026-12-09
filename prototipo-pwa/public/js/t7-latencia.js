// Teste 7: latencia Brasil -> Worker, D1 e R2. Tambem mede a leitura de sessao no D1 (ticket 24).
(function () {
  const P = self.P;
  let ultimo = null;

  const resumo = (v) => (v.length ? { min: Math.min(...v), mediana: P.mediana(v), max: Math.max(...v) } : null);

  P.acoes['t7.rodar'] = async (botao) => {
    const n = Number(document.getElementById('t7-n').value) || 5;
    botao.disabled = true;
    const foto = await P.fotoSintetica(500);
    const col = { saude: [], sessaoRtt: [], sessaoD1: [], visitaRtt: [], visitaD1: [], fotoRtt: [], fotoServidor: [] };
    let servidor = null;
    await P.logar('t7', `rodando ${n} rodadas (foto de ${P.kb(foto.size)} KB)`);
    for (let i = 0; i < n; i++) {
      try {
        const s = await P.api('/api/saude');
        col.saude.push(s.ms);
        servidor = { cf: s.corpo.cf, d1: s.corpo.d1_meta };
        const se = await P.api('/api/sessao');
        col.sessaoRtt.push(se.ms); col.sessaoD1.push(se.corpo.d1_ms);
        const v = await P.api('/api/visita', { method: 'POST', body: JSON.stringify({ pdv: 'PDV-TESTE', nota: 90 }), headers: { 'content-type': 'application/json' } });
        col.visitaRtt.push(v.ms); col.visitaD1.push(v.corpo.d1_ms);
        const f = await P.api('/api/foto', { method: 'POST', body: foto, headers: { 'content-type': 'image/jpeg', 'x-origem': 't7' } });
        col.fotoRtt.push(f.ms); col.fotoServidor.push(f.corpo.r2_e_d1_ms);
      } catch (e) {
        await P.logar('t7', `rodada ${i + 1} FALHOU`, { erro: e.message });
      }
    }
    ultimo = {
      quando: new Date().toISOString(),
      rede: document.getElementById('t7-rede').value,
      cidade: document.getElementById('t7-cidade').value.trim(),
      tipoEfetivo: navigator.connection?.effectiveType ?? null,
      fotoKb: P.kb(foto.size),
      servidor,
      ms: Object.fromEntries(Object.entries(col).map(([k, v]) => [k, resumo(v)])),
    };
    await P.logar('t7', 'resultado', ultimo);
    botao.disabled = false;
  };

  P.acoes['t7.enviar'] = async () => {
    if (!ultimo) return P.logar('t7', 'rode a medicao antes');
    const r = await P.api('/api/medicoes', { method: 'POST', body: JSON.stringify(ultimo), headers: { 'content-type': 'application/json' } });
    await P.logar('t7', r.ok ? 'medicao guardada no servidor (D1)' : 'falha ao guardar', { status: r.status });
  };

  // Custo do scrypt do ticket 24 (N=2^15, r=8, p=3). O tempo de CPU real vem da observabilidade do Worker.
  P.acoes['t7.hash'] = async () => {
    const r = await P.api('/api/hash?n=32768&r=8&p=3', { method: 'POST' });
    await P.logar('t7', 'scrypt N=2^15 r=8 p=3', { status: r.status, corpo: r.corpo, rttMs: r.ms });
  };
})();
