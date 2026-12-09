// Teste 1 (Android): posicao com tela bloqueada / economia de bateria e ao reabrir o app.
// Tambem mede precisao e tempo ate a melhor leitura (sugestao do ticket de Jornada e LGPD).
// Nao grava coordenadas no log, so tempo e precisao.
(function () {
  const P = self.P;
  let vigia = null;

  P.acoes['t1.ler'] = async () => {
    await lerPor(20000, 'leitura manual');
  };

  async function lerPor(limiteMs, rotulo) {
    if (!navigator.geolocation) return P.logar('t1', 'sem geolocation no navegador');
    const t0 = performance.now();
    const leituras = [];
    await P.logar('t1', `${rotulo}: inicio`, { visibilidade: document.visibilityState });
    await new Promise((ok) => {
      const id = navigator.geolocation.watchPosition(
        (p) => leituras.push({ t: +((performance.now() - t0) / 1000).toFixed(1), precisao: Math.round(p.coords.accuracy) }),
        (e) => P.logar('t1', `${rotulo}: erro`, { codigo: e.code, msg: e.message }),
        { enableHighAccuracy: true, maximumAge: 0, timeout: limiteMs },
      );
      setTimeout(() => { navigator.geolocation.clearWatch(id); ok(); }, limiteMs);
    });
    if (!leituras.length) return P.logar('t1', `${rotulo}: NENHUMA leitura em ${limiteMs / 1000}s`);
    const melhor = leituras.reduce((a, b) => (b.precisao < a.precisao ? b : a));
    await P.logar('t1', `${rotulo}: ${leituras.length} leituras`, { primeira: leituras[0], melhor, ultima: leituras[leituras.length - 1] });
  }

  // Ao reabrir o app, tenta sozinho (e e isso que o teste 1 quer ver: a posicao volta sem o usuario fazer nada?).
  P.t1AoVoltar = () => {
    if (document.getElementById('t1-auto')?.checked) lerPor(20000, 'ao reabrir (automatico)');
  };

  // Vigia continuo: mostra se chegam leituras com a tela bloqueada (esperado: nao).
  P.acoes['t1.vigiar'] = async (botao) => {
    if (vigia !== null) {
      navigator.geolocation.clearWatch(vigia);
      vigia = null;
      botao.textContent = 'Ligar vigia contínuo';
      return P.logar('t1', 'vigia: desligado');
    }
    vigia = navigator.geolocation.watchPosition(
      (p) => P.logar('t1', 'vigia: leitura', { visibilidade: document.visibilityState, precisao: Math.round(p.coords.accuracy) }),
      (e) => P.logar('t1', 'vigia: erro', { codigo: e.code, msg: e.message }),
      { enableHighAccuracy: true, maximumAge: 0 },
    );
    botao.textContent = 'Desligar vigia';
    await P.logar('t1', 'vigia: ligado. Bloqueie a tela por alguns minutos e reabra.');
  };
})();
