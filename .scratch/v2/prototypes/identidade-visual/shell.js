// PROTÓTIPO DESCARTÁVEL. Casca: lê ?variant= &tela= &tema= &clean=1, monta as telas de cada direção
// e desenha o alternador. Cada direção registra window.Variants[chave] (ver variants/*.js).
(() => {
  const D = window.PDV_DATA;
  const V = (window.Variants = window.Variants || {});
  const KEYS = ['d', 'e', 'f'];
  const TELAS = [
    ['app', 'App'],
    ['painel', 'Painel'],
    ['portal', 'Portal'],
  ];

  const params = new URLSearchParams(location.search);
  const pick = (v, ok, def) => (ok.includes(v) ? v : def);
  const state = {
    variant: pick(params.get('variant'), KEYS, 'd'),
    tela: pick(params.get('tela'), TELAS.map((t) => t[0]), 'app'),
    tema: pick(params.get('tema'), ['claro', 'escuro'], 'claro'),
    clean: params.get('clean') === '1',
  };

  const stage = document.getElementById('stage');
  const head = document.getElementById('head');
  const bar = document.getElementById('switcher');

  const screen = (k, html) =>
    `<div class="screen v-${k}" data-theme="${state.tema === 'escuro' ? 'dark' : 'light'}">${html}</div>`;

  const phone = (k, legenda, html) =>
    `<figure><figcaption>${legenda}</figcaption><div class="phone">${screen(k, html)}</div></figure>`;

  const browser = (k, legenda, url, cls, html) =>
    `<figure><figcaption>${legenda}</figcaption><div class="browser ${cls}">
       <div class="bar"><span class="dots"><i></i><i></i><i></i></span><span class="url">${url}</span></div>
       ${screen(k, html)}</div></figure>`;

  function renderStage() {
    const k = state.variant;
    const v = V[k];
    stage.className = 'stage' + (state.tela === 'painel' ? ' col' : '');
    if (!v) {
      stage.innerHTML = `<p>Direção ${k.toUpperCase()} ainda não carregou (variants/${k}.js).</p>`;
      return;
    }
    const r = v.render;
    if (state.tela === 'app') {
      stage.innerHTML =
        phone(k, 'Rota do dia', r.appRota(D)) +
        phone(k, 'Visita: foto de fachada e checklist', r.appVisita(D)) +
        phone(k, 'Pendências de sincronização (offline)', r.appSync(D));
    } else if (state.tela === 'painel') {
      stage.innerHTML =
        browser(k, 'Painel: Visitas a revisar', 'painel.exemplo.com.br/revisar', 'desk', r.painelRevisar(D)) +
        browser(k, 'Painel: PDVs em atraso', 'painel.exemplo.com.br/atraso', 'desk', r.painelAtraso(D));
    } else {
      stage.innerHTML =
        browser(k, 'Portal da Degustação (computador)', 'painel.exemplo.com.br/degustacao/levo', 'portal', r.portal(D)) +
        browser(k, 'Portal da Degustação (celular)', 'painel.exemplo.com.br/degustacao/levo', 'portal-m', r.portal(D));
    }
  }

  function renderHead() {
    const v = V[state.variant];
    head.innerHTML = `<h1><span class="tag">PROTÓTIPO</span>Identidade visual, Rodada 2: 3 direções a partir de referências (descartável)</h1>
      <p>${v ? `<strong>${state.variant.toUpperCase()} · ${v.nome}.</strong> ${v.resumo}` : ''}
      Dados fictícios. Nome do produto é provisório (“${D.produto}”). Empresa (“${D.empresa}”) só como texto.</p>`;
  }

  function renderBar() {
    const v = V[state.variant];
    bar.innerHTML = `
      <button class="arrow" data-act="prev" aria-label="Direção anterior">‹</button>
      <span class="nome">${state.variant.toUpperCase()} · ${v ? v.nome : '...'}</span>
      <button class="arrow" data-act="next" aria-label="Próxima direção">›</button>
      <span class="sep"></span>
      ${TELAS.map(([id, nome], i) => `<button data-tela="${id}" aria-pressed="${state.tela === id}">${i + 1} ${nome}</button>`).join('')}
      <span class="sep"></span>
      <button data-act="tema" aria-pressed="${state.tema === 'escuro'}">${state.tema === 'escuro' ? 'Escuro' : 'Claro'} (T)</button>
      <span class="hint">← →</span>`;
  }

  function sync() {
    const q = new URLSearchParams({ variant: state.variant, tela: state.tela, tema: state.tema });
    if (state.clean) q.set('clean', '1');
    history.replaceState(null, '', '?' + q.toString());
    document.body.classList.toggle('clean', state.clean);
    document.body.dataset.shell = state.tema;
    renderHead();
    renderBar();
    renderStage();
  }

  const step = (d) => {
    state.variant = KEYS[(KEYS.indexOf(state.variant) + d + KEYS.length) % KEYS.length];
    sync();
  };

  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.act === 'prev') step(-1);
    else if (b.dataset.act === 'next') step(1);
    else if (b.dataset.act === 'tema') { state.tema = state.tema === 'claro' ? 'escuro' : 'claro'; sync(); }
    else if (b.dataset.tela) { state.tela = b.dataset.tela; sync(); }
  });

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
    else if (e.key === '1' || e.key === '2' || e.key === '3') { state.tela = TELAS[Number(e.key) - 1][0]; sync(); }
    else if (e.key === 't' || e.key === 'T') { state.tema = state.tema === 'claro' ? 'escuro' : 'claro'; sync(); }
  });

  // Direções são carregadas antes deste script; renderiza quando tudo estiver pronto.
  window.addEventListener('DOMContentLoaded', sync);
  if (document.readyState !== 'loading') sync();
})();
