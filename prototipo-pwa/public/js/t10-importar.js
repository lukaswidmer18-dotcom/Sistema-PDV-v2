// Teste 10: importacao em pedacos no D1 real (so informa). Dados 100% ficticios.
(function () {
  const P = self.P;
  const CIDADES = ['Cidade A', 'Cidade B', 'Cidade C', 'Cidade D', 'Cidade E'];
  const linhas = (n, prefixo) => Array.from({ length: n }, (_, i) => ({ codigo: `${prefixo}${String(i).padStart(6, '0')}`, nome: `Loja de Teste ${i}`, cidade: CIDADES[i % CIDADES.length], rede: `Rede ${i % 12}` }));
  const post = (caminho, corpo) => P.api(caminho, { method: 'POST', body: JSON.stringify(corpo), headers: { 'content-type': 'application/json' } });
  const val = (id) => document.getElementById(id).value;

  async function importar(total, pedaco, falharNo) {
    const lote = `lote-${Date.now()}`;
    const todas = linhas(total, 'T');
    const rel = [];
    const t0 = performance.now();
    for (let i = 0, k = 1; i < todas.length; i += pedaco, k++) {
      const fatia = todas.slice(i, i + pedaco).map((l) => ({ ...l }));
      if (falharNo && k === falharNo) fatia[Math.min(3, fatia.length - 1)].nome = null; // viola NOT NULL de proposito
      const r = await post('/api/importar', { lote, linhas: fatia });
      rel.push({ k, status: r.status, rttMs: r.ms, servidorMs: r.corpo?.ms, escritas: r.corpo?.rows_written, escritasPorLinha: r.corpo?.rows_written_por_linha, erro: r.corpo?.erro });
      if (!r.ok) { await P.logar('t10', `PEDACO ${k} FALHOU: lote fica parcial`, rel[rel.length - 1]); break; }
    }
    const ok = rel.filter((x) => x.status === 200);
    await P.logar('t10', `importacao ${total} linhas, pedaco ${pedaco}`, {
      lote, pedacosOk: ok.length, de: Math.ceil(total / pedaco), totalS: +((performance.now() - t0) / 1000).toFixed(1),
      medianaRttMs: P.mediana(ok.map((x) => x.rttMs)), maxRttMs: Math.max(0, ...ok.map((x) => x.rttMs)),
      escritasTotais: ok.reduce((s, x) => s + (x.escritas || 0), 0), escritasPorLinha: ok[0]?.escritasPorLinha,
    });
    document.getElementById('t10-lote').value = lote;
    return { lote, todas, pedaco };
  }

  P.acoes['t10.importar'] = async (botao) => {
    botao.disabled = true;
    const falhar = Number(val('t10-falhar')) || 0;
    await importar(Number(val('t10-total')), Number(val('t10-pedaco')), falhar);
    botao.disabled = false;
  };

  // (d) reenviar o mesmo pedaco: o estado final nao pode mudar.
  P.acoes['t10.reenviar'] = async () => {
    const antes = (await P.api('/api/importar/contar')).corpo.n;
    const lote = val('t10-lote') || 'lote-reenvio';
    const r = await post('/api/importar', { lote, linhas: linhas(Number(val('t10-pedaco')), 'T') });
    const depois = (await P.api('/api/importar/contar')).corpo.n;
    await P.logar('t10', 'reenvio do 1o pedaco', { linhasAntes: antes, linhasDepois: depois, igual: antes === depois, escritas: r.corpo?.rows_written });
  };

  // (b) maior numero de instrucoes por batch().
  P.acoes['t10.batch'] = async () => {
    const saida = [];
    for (const n of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
      const r = await P.api(`/api/batch?n=${n}`);
      saida.push({ n, ok: r.ok, ms: r.corpo?.ms, erro: r.corpo?.erro });
      if (!r.ok) break;
    }
    await P.logar('t10', 'tamanho de batch()', saida);
  };

  // (c) rows_written da exclusao por lote.
  P.acoes['t10.apagar'] = async () => {
    const lote = val('t10-lote');
    if (!lote) return P.logar('t10', 'importe antes (o campo lote fica preenchido)');
    const r = await P.api(`/api/importar/apagar?lote=${encodeURIComponent(lote)}`, { method: 'POST' });
    await P.logar('t10', `exclusao do ${lote}`, r.corpo);
  };

  // (f) ler um arquivo de ate 10.000 linhas no navegador do aparelho.
  async function lerEParse(arquivo, rotulo) {
    const t0 = performance.now();
    const texto = await arquivo.text();
    const t1 = performance.now();
    const linhasCsv = texto.split('\n').map((l) => l.split(';'));
    await P.logar('t10', `leitura de arquivo (${rotulo})`, { kb: P.kb(arquivo.size), linhas: linhasCsv.length, lerMs: Math.round(t1 - t0), parseMs: Math.round(performance.now() - t1) });
  }
  P.acoes['t10.gerar-arquivo'] = async () => {
    const n = Number(val('t10-total'));
    const csv = ['codigo;nome;cidade;rede', ...linhas(n, 'T').map((l) => `${l.codigo};${l.nome};${l.cidade};${l.rede}`)].join('\n');
    await lerEParse(new File([csv], 'teste.csv', { type: 'text/csv' }), `gerado, ${n} linhas`);
  };
  document.getElementById('t10-arquivo')?.addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (f) lerEParse(f, `escolhido: ${f.size} bytes`);
  });
})();
