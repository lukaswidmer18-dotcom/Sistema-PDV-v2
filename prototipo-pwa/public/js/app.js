// PROTOTIPO DESCARTAVEL (ticket 17). Cola: navegacao, Service Worker, estado do app, logs.
(function () {
  const P = self.P;
  const el = (id) => document.getElementById(id);
  let primeiraVez = true;

  // ---- logs na tela ----
  const fmt = (l) => `${l.em.slice(11, 19)} ${l.origem === 'sw' ? '[sw] ' : ''}${l.msg}${l.dados ? ' ' + JSON.stringify(l.dados) : ''}`;
  const alvoDe = (secao) => document.querySelector(`[data-log="${secao}"]`) || el('log-geral');
  P.aoLogar = (l) => {
    const pre = alvoDe(l.secao);
    pre.textContent += fmt(l) + '\n';
    pre.scrollTop = pre.scrollHeight;
  };
  async function recarregarLogs() {
    const todos = await P.todos('logs');
    const porSecao = {};
    for (const l of todos) (porSecao[l.secao] ||= []).push(l);
    for (const [secao, ls] of Object.entries(porSecao)) alvoDe(secao).textContent = ls.slice(-15).map(fmt).join('\n') + '\n';
  }

  // ---- cliques ----
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-acao]');
    if (!b) return;
    const f = P.acoes[b.dataset.acao];
    if (!f) return P.logar('app', `acao sem codigo: ${b.dataset.acao}`);
    try { await f(b); } catch (e) { await P.logar('app', `ERRO em ${b.dataset.acao}`, { erro: e.name, msg: e.message }); }
  });

  // ---- estado do app ----
  const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  async function pintarEstado() {
    const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
    el('estado').textContent = [
      `versão da página: ${self.VERSAO}`,
      `instalado (tela inicial): ${instalado() ? 'sim' : 'NÃO (abra pelo ícone)'}`,
      `online: ${navigator.onLine}`,
      `armazenamento persistente: ${navigator.storage?.persisted ? await navigator.storage.persisted() : 'n/d'}`,
      est ? `uso: ${(est.usage / 1048576).toFixed(1)} MB de ${Math.round(est.quota / 1048576)} MB` : '',
    ].filter(Boolean).join('\n');
  }

  P.acoes['app.persistir'] = async () => {
    const r = navigator.storage?.persist ? await navigator.storage.persist() : 'sem API';
    await P.logar('app', 'storage.persist()', { resultado: r });
    pintarEstado();
  };

  P.acoes['app.copiar'] = async () => {
    const todos = await P.todos('logs');
    const texto = JSON.stringify({ aparelho: await P.nomeAparelho(), versao: self.VERSAO, ua: navigator.userAgent, logs: todos }, null, 1);
    try { await navigator.clipboard.writeText(texto); await P.logar('app', `copiados ${todos.length} logs`); }
    catch (_) { el('copia').value = texto; el('copia').hidden = false; el('copia').select(); await P.logar('app', 'copie o texto da caixa abaixo'); }
  };

  P.acoes['app.limpar-logs'] = async () => { await P.limpar('logs'); document.querySelectorAll('[data-log]').forEach((p) => (p.textContent = '')); };

  // ---- nome do aparelho ----
  async function iniciarNome() {
    let nome = await P.get('meta', 'nomeAparelho');
    if (!nome) {
      const plataforma = /iPhone|iPad/.test(navigator.userAgent) ? 'iphone' : /Android/.test(navigator.userAgent) ? 'android' : 'outro';
      nome = `${plataforma}-${Math.random().toString(36).slice(2, 5)}`;
      await P.put('meta', nome, 'nomeAparelho');
    }
    el('nome').value = nome;
    el('nome').addEventListener('change', () => P.put('meta', el('nome').value.trim() || 'sem-nome', 'nomeAparelho'));
  }

  // ---- Service Worker e atualizacao (teste 9h) ----
  async function iniciarSw() {
    if (!('serviceWorker' in navigator)) return P.logar('sw', 'sem Service Worker neste navegador');
    const reg = await navigator.serviceWorker.register('/sw.js');
    const relatar = (rotulo) => P.logar('sw', rotulo, { ativo: reg.active?.state ?? null, instalando: reg.installing?.state ?? null, esperando: reg.waiting?.state ?? null });
    await relatar('registrado');
    reg.addEventListener('updatefound', () => {
      relatar('nova versao encontrada');
      reg.installing?.addEventListener('statechange', () => relatar(`nova versao: ${reg.installing?.state ?? 'instalada'}`));
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => P.logar('sw', 'controllerchange: o SW novo assumiu. Recarregue para ver a versao nova.'));
    navigator.serviceWorker.addEventListener('message', (e) => e.data?.versao && P.logar('sw', 'versao do SW ativo', { versao: e.data.versao }));
    (await navigator.serviceWorker.ready).active.postMessage('VERSAO');
    P.reg = reg;
  }
  P.acoes['app.atualizar'] = async () => {
    const reg = P.reg || (await navigator.serviceWorker.ready);
    const t0 = performance.now();
    await reg.update();
    await P.logar('sw', 'update() feito', { ms: Math.round(performance.now() - t0), esperando: !!reg.waiting, instalando: !!reg.installing });
    if (reg.waiting) reg.waiting.postMessage('SKIP_WAITING');
  };

  // ---- pagina morreu? (teste 5) ----
  function vigiarVida() {
    const anterior = localStorage.getItem('vivo');
    if (anterior && localStorage.getItem('saiuLimpo') === '0') {
      P.logar('app', 'A PAGINA ANTERIOR MORREU sem pagehide (travou, foi recarregada ou o sistema a matou)', { ultimoSinal: new Date(Number(anterior)).toISOString() });
    }
    localStorage.setItem('saiuLimpo', '0');
    setInterval(() => localStorage.setItem('vivo', String(Date.now())), 2000);
    addEventListener('pagehide', () => localStorage.setItem('saiuLimpo', '1'));
  }

  document.addEventListener('visibilitychange', () => {
    P.logar('app', `visibilidade: ${document.visibilityState}`);
    if (document.visibilityState === 'visible' && !primeiraVez) P.t1AoVoltar && P.t1AoVoltar();
  });
  addEventListener('online', () => P.logar('app', 'online'));
  addEventListener('offline', () => P.logar('app', 'offline'));

  (async function iniciar() {
    await P.abrirDb();
    await recarregarLogs();
    vigiarVida();
    await iniciarNome();
    await P.logar('app', 'aberto', { versao: self.VERSAO, instalado: instalado(), ua: navigator.userAgent.slice(0, 80) });
    await pintarEstado();
    await iniciarSw();
    P.t6Boot && P.t6Boot();
    primeiraVez = false;
  })();
})();
