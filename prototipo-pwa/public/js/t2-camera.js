// Teste 2 (iPhone): prompt de camera/localizacao a cada abertura; central de etapas x tela unica.
// Teste 5 (iPhone antigo): rajada de 30 a 40 fotos com marca d'agua.
(function () {
  const P = self.P;
  const ETAPAS = [
    { id: 'fachada', nome: 'Foto de fachada', posicao: true },
    { id: 'validade', nome: 'Validade', posicao: false },
    { id: 'caixas', nome: 'Caixas abertas', posicao: false },
    { id: 'ruptura', nome: 'Ruptura', posicao: false },
  ];
  const feitas = {};
  let stream = null;
  let etapaAtual = null;
  const el = (id) => document.getElementById(id);
  const modo = () => el('t2-modo').value; // 'central' | 'unica'

  async function abrirStream() {
    let estado = 'desconhecido';
    try { estado = (await navigator.permissions.query({ name: 'camera' })).state; } catch (_) { /* iOS pode nao suportar */ }
    const t0 = performance.now();
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: false,
    });
    const ms = Math.round(performance.now() - t0);
    const v = el('t2-video');
    v.srcObject = stream;
    await v.play().catch(() => {});
    const s = stream.getVideoTracks()[0].getSettings();
    // ms alto com permissao nao 'granted' costuma ser o prompt do sistema aparecendo.
    await P.logar('t2', `camera aberta (${modo()}, etapa ${etapaAtual})`, { ms, permissaoAntes: estado, resolucao: `${s.width}x${s.height}`, promptProvavel: ms > 1000 && estado !== 'granted' });
  }

  function fecharStream() {
    if (!stream) return;
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
    el('t2-video').srcObject = null;
  }

  function desenharCentral() {
    el('t2-central').innerHTML = ETAPAS.map((e) => `<button data-acao="t2.etapa" data-etapa="${e.id}">${e.nome}<br><small>${feitas[e.id] || 0} foto(s)</small></button>`).join('');
  }

  P.acoes['t2.etapa'] = async (botao) => {
    etapaAtual = botao.dataset.etapa;
    el('t2-cam').hidden = false;
    el('t2-titulo').textContent = ETAPAS.find((e) => e.id === etapaAtual).nome;
    try {
      if (!stream) await abrirStream();
      else await P.logar('t2', `camera reaproveitada (${modo()}, etapa ${etapaAtual})`);
    } catch (e) {
      await P.logar('t2', 'camera FALHOU', { erro: e.name, msg: e.message });
    }
  };

  P.acoes['t2.voltar'] = async () => {
    if (modo() === 'central') fecharStream();
    el('t2-cam').hidden = true;
    desenharCentral();
    await P.logar('t2', 'voltou para a central', { cameraAberta: !!stream });
  };

  P.acoes['t2.encerrar'] = async () => {
    fecharStream();
    el('t2-cam').hidden = true;
    desenharCentral();
    await P.logar('t2', 'Visita encerrada: camera fechada');
  };

  function opcoes(etapa) {
    return {
      lado: Number(el('t2-lado').value),
      marca: el('t2-marca').checked,
      posicao: !!ETAPAS.find((e) => e.id === etapa)?.posicao,
    };
  }

  async function tirar(sequencial) {
    const r = await P.capturar(el('t2-video'), opcoes(etapaAtual));
    const id = crypto.randomUUID();
    await P.put('fila', { id, criadoEm: new Date().toISOString(), blob: r.blob, origem: `camera-${etapaAtual}` });
    feitas[etapaAtual] = (feitas[etapaAtual] || 0) + 1;
    mostrarMiniatura(r.blob);
    if (!sequencial) await P.logar('t2', 'foto tirada', { etapa: etapaAtual, ms: r.ms, kb: P.kb(r.blob.size), dim: `${r.w}x${r.h}`, pos: r.pos });
    return r;
  }

  function mostrarMiniatura(blob) {
    const img = el('t2-mini');
    if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
    img.dataset.url = URL.createObjectURL(blob);
    img.src = img.dataset.url;
    img.hidden = false;
  }

  P.acoes['t2.tirar'] = async () => {
    try { await tirar(false); } catch (e) { await P.logar('t2', 'foto FALHOU', { erro: e.name, msg: e.message }); }
  };

  // Teste 5: N fotos seguidas. Registra tempo por foto e se a pagina foi recarregada no meio.
  P.acoes['t2.rajada'] = async (botao) => {
    const n = Number(el('t2-n').value) || 40;
    botao.disabled = true;
    const tempos = [], falhas = [];
    const inicio = performance.now();
    await P.logar('t5', `rajada: inicio de ${n} fotos`, { lado: el('t2-lado').value, marca: el('t2-marca').checked });
    for (let i = 1; i <= n; i++) {
      try {
        const r = await tirar(true);
        tempos.push(r.ms);
        if (i % 5 === 0) await P.logar('t5', `rajada: ${i}/${n}`, { ultimoMs: r.ms, kb: P.kb(r.blob.size) });
      } catch (e) {
        falhas.push({ i, erro: e.name, msg: e.message });
        await P.logar('t5', `rajada: foto ${i} FALHOU`, { erro: e.name, msg: e.message });
      }
      await P.dormir(250);
    }
    await P.logar('t5', 'rajada: fim', { feitas: tempos.length, falhas: falhas.length, medianaMs: P.mediana(tempos), maxMs: Math.max(0, ...tempos), totalS: Math.round((performance.now() - inicio) / 1000), conferirMarcaNaMiniatura: true });
    botao.disabled = false;
  };

  desenharCentral();
})();
