// PROTÓTIPO DESCARTÁVEL. Direção E · Wise (clone do DESIGN.md "Wise-Inspired").
// Script comum (sem módulos). Estilos em e.css, tudo sob .v-e. Dados fictícios vindos de window.PDV_DATA.
(() => {
  /* ---------- Ícones: estilo Lucide, viewBox 24, só traço (largura do traço fica no CSS) ---------- */
  const P = {
    mapPin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
    clipboardCheck: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    camera: '<path d="M14 4h-4L8.2 6.7A2 2 0 0 1 6.5 7.6H4a2 2 0 0 0-2 2V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9.6a2 2 0 0 0-2-2h-2.5a2 2 0 0 1-1.7-.9z"/><circle cx="12" cy="13" r="3.5"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    upload: '<path d="M12 3v12"/><path d="m17 8-5-5-5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
    download: '<path d="M12 15V3"/><path d="m7 10 5 5 5-5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    circleX: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    alarm: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M5 3 2 6"/><path d="m22 6-3-3"/>',
    eye: '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>',
    wifiOff: '<path d="M12 20h.01"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/><path d="M5 12.86a10 10 0 0 1 5.17-2.69"/><path d="M19 12.86a10 10 0 0 0-2.01-1.52"/><path d="M2 8.82a15 15 0 0 1 4.18-2.64"/><path d="M22 8.82a15 15 0 0 0-11.29-3.76"/><path d="m2 2 20 20"/>',
    wifi: '<path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.86a10 10 0 0 1 14 0"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/>',
    hourglass: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.17a2 2 0 0 0-.59-1.41L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22"/><path d="M7 2v4.17a2 2 0 0 0 .59 1.41L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2"/>',
    loader: '<path d="M21 12a9 9 0 1 1-6.22-8.56"/>',
    play: '<polygon points="6 3 20 12 6 21 6 3"/>',
    chevL: '<path d="m15 18-6-6 6-6"/>',
    chevR: '<path d="m9 18 6-6-6-6"/>',
    chevD: '<path d="m6 9 6 6 6-6"/>',
    arrowR: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
    clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    store: '<path d="M3 9 4.5 4h15L21 9"/><path d="M3 9h18"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/>',
    map: '<path d="M9 4 3 6.5v13L9 17l6 3 6-2.5v-13L15 7z"/><path d="M9 4v13"/><path d="M15 7v13"/>',
    chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    sliders: '<path d="M21 4h-7"/><path d="M10 4H3"/><path d="M21 12h-9"/><path d="M8 12H3"/><path d="M21 20h-5"/><path d="M12 20H3"/><path d="M14 2v4"/><path d="M8 10v4"/><path d="M16 18v4"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    userX: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m17 8 5 5"/><path d="m22 8-5 5"/>',
  };
  const ico = (n) => `<svg class="e-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[n]}</svg>`;
  // Símbolo neutro (placeholder): quadradinho com um quadrado menor dentro.
  const MARK = '<svg class="e-mark" viewBox="0 0 28 28" aria-hidden="true" focusable="false"><rect class="m-o" width="28" height="28" rx="8"/><rect class="m-i" x="9" y="9" width="10" height="10" rx="3"/></svg>';
  const brand = (d) => `<span class="e-brand">${MARK}<span>${d.produto}</span></span>`;
  const virg = (n) => Number(n).toFixed(1).replace('.', ',');
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const iniciais = (nome) => nome.split(' ').map((p) => p[0]).slice(0, 2).join('');
  const avatar = (d) => `<span class="e-avatar" role="img" aria-label="${d.promotor.nome}">${iniciais(d.promotor.nome)}</span>`;

  /* ---------- Ilustração de fachada (foto fictícia), SVG sem imagens externas ---------- */
  const fachada = (tom, cam) => `<svg class="e-art e-art--${tom}" viewBox="${cam ? '28 6 264 198' : '0 0 320 180'}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    <rect class="a-bg" width="320" height="210"/><rect class="a-gr" y="142" width="320" height="68"/>
    <rect class="a-wall" x="52" y="46" width="216" height="96"/>
    <rect class="a-sign" x="52" y="46" width="216" height="24"/><rect class="a-bar" x="104" y="54" width="112" height="8" rx="4"/>
    ${Array.from({ length: 10 }, (_, i) => `<rect class="${i % 2 ? 'a-wall' : 'a-sign'}" x="${52 + i * 21.6}" y="72" width="21.6" height="14"/>`).join('')}
    <rect class="a-ol" x="52" y="46" width="216" height="96"/><path class="a-ol" d="M52 86h216M52 70h216"/>
    <rect class="a-win" x="68" y="98" width="54" height="34"/><path class="a-ol" d="M95 98v34M68 115h54"/>
    <rect class="a-win" x="198" y="98" width="54" height="34"/><path class="a-ol" d="M225 98v34M198 115h54"/>
    <rect class="a-door" x="138" y="96" width="44" height="46"/><circle class="a-st" cx="174" cy="120" r="2"/>
    ${cam ? '<path class="a-br" d="M38 38V22h16M266 22h16v16M282 172v16h-16M54 188H38v-16"/>' : ''}
  </svg>`;

  /* ---------- App: navegação inferior (4 itens, ícone + rótulo; ativo = pílula limão) ---------- */
  const NAV = [['rota', 'route', 'Rota'], ['visita', 'clipboardCheck', 'Visita'], ['envios', 'upload', 'Envios'], ['conta', 'user', 'Conta']];
  const nav = (ativo, pend) => `<nav class="e-nav" aria-label="Principal">${NAV.map(([id, ic, nome]) => `
    <button type="button" class="e-nav-i"${id === ativo ? ' aria-current="page"' : ''}>
      <span class="e-nav-ic">${ico(ic)}${id === 'envios' && pend ? `<span class="e-nav-n"><span class="e-sr">Pendentes: </span>${pend}</span>` : ''}</span>
      <span class="e-nav-l">${nome}</span>
    </button>`).join('')}</nav>`;

  /* ---------- App: rota ---------- */
  const foco = (r) => `<section class="e-card e-foco" aria-label="Em andamento agora">
    <div class="e-foco-top">
      <span class="e-pill e-pill--solid">${ico('play')}Em andamento</span>
      <span class="e-time e-tn">${r.janela}</span>
    </div>
    <h2 class="e-pdv-t">${r.pdv}</h2>
    <p class="e-meta">${r.bairro} · Classe ${r.classe} · Clifor <span class="e-tn">${r.clifor}</span></p>
    <p class="e-local">${ico('mapPin')}Você está no local (<span class="e-tn">${r.dist}</span>)</p>
    <p class="e-hint">Faltam a foto de fachada e o checklist.</p>
  </section>`;

  const linhaPend = (r) => `<li><button type="button" class="e-row">
    <span class="e-row-m"><span class="e-row-t">${r.pdv}</span><span class="e-row-s">${r.bairro} · Classe ${r.classe}</span></span>
    <span class="e-row-r"><span class="e-row-time e-tn">${r.janela}</span><span class="e-row-s e-tn">${r.dist}</span></span>
    ${ico('chevR')}
  </button></li>`;

  const linhaFeita = (r) => `<li><button type="button" class="e-row">
    <span class="e-row-ck">${ico('check')}</span>
    <span class="e-row-m"><span class="e-row-t">${r.pdv}</span><span class="e-row-s">Concluída às <span class="e-tn">${r.janela}</span> · Classe ${r.classe}</span></span>
    <span class="e-row-nota"><b class="e-tn">${virg(r.nota)}</b><span>nota</span></span>
    ${ico('chevR')}
  </button></li>`;

  /* ---------- Painel: peças comuns ---------- */
  const RAIL = [
    ['revisar', 'clipboardCheck', 'Visitas a revisar'], ['atraso', 'alarm', 'PDVs em atraso'], ['rotas', 'map', 'Rotas'],
    ['pdvs', 'store', 'PDVs'], ['promotores', 'users', 'Promotores'], ['relatorios', 'chart', 'Relatórios'],
  ];
  const side = (d, ativo, cont) => `<aside class="e-side"><div class="e-side-in">
    <div class="e-side-top">${brand(d)}</div>
    <nav class="e-side-nav" aria-label="Seções do painel">${RAIL.map(([id, ic, nome]) => `
      <button type="button" class="e-side-i"${id === ativo ? ' aria-current="page"' : ''}>${ico(ic)}<span>${nome}</span>${cont[id] ? `<b class="e-tn">${cont[id]}</b>` : ''}</button>`).join('')}
    </nav>
    <span class="e-side-sp"></span>
    <button type="button" class="e-side-i">${ico('sliders')}<span>Configurações</span></button>
  </div></aside>`;
  const sel = (rot, val) => `<button type="button" class="e-sel"><span class="e-sel-l">${rot}</span><span class="e-sel-v">${val}</span>${ico('chevD')}</button>`;
  const filtros = (itens) => `<div class="e-filters" role="group" aria-label="Filtros">${itens.map((x) => sel(x[0], x[1])).join('')}
    <label class="e-search">${ico('search')}<input type="text" placeholder="Buscar PDV, Clifor ou promotor" aria-label="Buscar PDV, Clifor ou promotor"></label></div>`;
  const pager = (txt) => `<div class="e-tbl-f"><span class="e-tn">${txt}</span>
    <span class="e-pager"><button type="button" class="e-ibtn e-ibtn--line" aria-label="Página anterior" disabled>${ico('chevL')}</button><button type="button" class="e-ibtn e-ibtn--line" aria-label="Próxima página">${ico('chevR')}</button></span></div>`;

  const ST = { revisar: ['eye', 'A revisar', 'soft'], suspeita: ['alert', 'Suspeita', 'neg'], aprovada: ['check', 'Aprovada', 'pos'] };
  const estado = (e) => `<span class="e-pill e-pill--${ST[e][2]}">${ico(ST[e][0])}${ST[e][1]}</span>`;
  const SIG_ICO = (s) => (s.startsWith('Foto') ? 'copy' : s.startsWith('Fora') ? 'mapPin' : 'clock');

  window.Variants = window.Variants || {};
  window.Variants.e = {
    nome: 'E · Verde-limão, cartões macios',
    resumo: 'Clone do Wise: fundo salvia com cartões brancos de 24 px (a diferença de superfície é a elevação), botão de ação em verde-limão com texto escuro e números enormes em peso 800; estados com a paleta semântica, sempre com ícone e texto.',
    render: {
      appRota(d) {
        const feitas = d.rota.filter((r) => r.estado === 'concluida');
        const agora = d.rota.find((r) => r.estado === 'andamento');
        const depois = d.rota.filter((r) => r.estado === 'pendente');
        const pend = d.sync.itens.length;
        const resumo = [agora ? '1 em andamento' : '', depois.length ? `${depois.length} pendentes` : ''].filter(Boolean).join(' · ');
        return `<div class="e-app">
          <div class="e-app-body">
            <header class="e-head">
              <div class="e-head-top">${brand(d)}${avatar(d)}</div>
              <p class="e-eyebrow">${cap(d.dia.extenso)}</p>
              <h1 class="e-h1">Rota de hoje</h1>
            </header>
            <section class="e-hero" aria-label="Progresso da rota">
              <p class="e-hero-n e-tn">${feitas.length} de ${d.rota.length}</p>
              <p class="e-hero-l">concluídas</p>
              <ol class="e-seg" aria-hidden="true">${d.rota.map((r) => `<li class="is-${r.estado}"></li>`).join('')}</ol>
              <p class="e-hero-s">${resumo}</p>
            </section>
            ${agora ? foco(agora) : ''}
            <button type="button" class="e-card e-notice">
              <span class="e-notice-ic">${ico(d.sync.online ? 'upload' : 'wifiOff')}</span>
              <span class="e-notice-t"><strong>${d.sync.online ? 'Com internet' : 'Sem internet'}</strong><span><span class="e-tn">${pend}</span> itens aguardando envio</span></span>
              ${ico('chevR')}
            </button>
            <h2 class="e-sec">Depois <span class="e-tn">${depois.length}</span></h2>
            <ul class="e-card e-list">${depois.map(linhaPend).join('')}</ul>
            <h2 class="e-sec">Concluídas <span class="e-tn">${feitas.length}</span></h2>
            <ul class="e-card e-list">${feitas.map(linhaFeita).join('')}</ul>
          </div>
          <div class="e-act"><button type="button" class="e-btn e-btn--primary e-btn--lg">Continuar visita ${ico('arrowR')}</button></div>
          ${nav('rota', pend)}
        </div>`;
      },

      appVisita(d) {
        const v = d.visita;
        const rt = d.rota.find((r) => r.clifor === v.clifor) || {};
        const ok = v.checklist.filter((c) => c.ok).length;
        const passos = v.passos.map((nome, i) => {
          const n = i + 1;
          const cls = n < v.passo ? 'is-feito' : n === v.passo ? 'is-atual' : 'is-falta';
          return `<li class="${cls}"${n === v.passo ? ' aria-current="step"' : ''}>
            <span class="e-st-c">${n < v.passo ? ico('check') : `<span class="e-tn">${n}</span>`}</span>
            <span class="e-st-l">${nome}</span>
            <span class="e-sr">${n < v.passo ? ', concluído' : n === v.passo ? ', passo atual' : ', pendente'}</span>
          </li>`;
        }).join('');
        return `<div class="e-app">
          <div class="e-app-body">
            <header class="e-head">
              <div class="e-head-top">
                <button type="button" class="e-ibtn" aria-label="Voltar para a rota">${ico('chevL')}</button>
                <span class="e-pill e-pill--solid e-pill--lg"><span class="e-tn">Passo ${v.passo} de ${v.passos.length}</span></span>
              </div>
              <h1 class="e-h1 e-h1--md">${v.pdv}</h1>
              <p class="e-meta">Clifor <span class="e-tn">${v.clifor}</span>${rt.bairro ? ` · ${rt.bairro}` : ''}${rt.classe ? ` · Classe ${rt.classe}` : ''}</p>
              <p class="e-local">${ico('mapPin')}Você está no local</p>
            </header>
            <ol class="e-card e-steps" aria-label="Passos da visita">${passos}</ol>
            <section class="e-card e-cam-card" aria-label="${v.passos[1]}">
              <div class="e-card-h"><h2 class="e-h2">${v.passos[1]}</h2><span class="e-pill e-pill--warn">${ico('clock')}Pendente</span></div>
              <div class="e-cam" role="img" aria-label="Visor da câmera. Enquadre a fachada inteira.">${fachada(0, true)}</div>
              <p class="e-hint">Enquadre a fachada inteira, com o nome do PDV visível.</p>
            </section>
            <section class="e-card e-ck-card" aria-label="${v.passos[2]}">
              <div class="e-card-h"><h2 class="e-h2">${v.passos[2]}</h2><span class="e-pill e-pill--soft"><span class="e-tn">${ok} de ${v.checklist.length}</span> ok</span></div>
              <div class="e-ck-l" role="group" aria-label="Itens do checklist">${v.checklist.map((c) => `
                <button type="button" class="e-ck" role="checkbox" aria-checked="${c.ok}" onclick="this.setAttribute('aria-checked', this.getAttribute('aria-checked') !== 'true')">
                  <span class="e-ck-box">${ico('check')}</span><span class="e-ck-t">${c.texto}</span>
                  <span class="e-ck-s"><span class="e-pill e-pill--pos e-on">Ok</span><span class="e-pill e-pill--warn e-off">Falta</span></span>
                </button>`).join('')}</div>
            </section>
          </div>
          <div class="e-act e-act--solo"><button type="button" class="e-btn e-btn--primary e-btn--lg">${ico('camera')}Fotografar fachada</button></div>
        </div>`;
      },

      appSync(d) {
        const it = d.sync.itens;
        const n = (e) => it.filter((x) => x.estado === e).length;
        const E = { esperando: ['hourglass', 'Esperando', 'warn'], enviando: ['loader', 'Enviando', 'soft'], erro: ['circleX', 'Erro', 'neg'] };
        const TIPO = { Visita: 'clipboardCheck', Foto: 'camera' };
        const resumo = [[n('esperando'), 'esperando'], [n('enviando'), 'enviando'], [n('erro'), 'com erro']].filter((x) => x[0]).map((x) => `${x[0]} ${x[1]}`).join(' · ');
        return `<div class="e-app">
          <div class="e-app-body">
            <header class="e-head">
              <div class="e-head-top">${brand(d)}${avatar(d)}</div>
              <h1 class="e-h1">Envios</h1>
            </header>
            <section class="e-hero" aria-label="Resumo da fila de envio">
              <span class="e-pill ${d.sync.online ? 'e-pill--pos' : 'e-pill--warn'}">${ico(d.sync.online ? 'wifi' : 'wifiOff')}${d.sync.online ? 'Com internet' : 'Sem internet'}</span>
              <p class="e-hero-n e-tn">${it.length}</p>
              <p class="e-hero-l">itens aguardando envio</p>
              <p class="e-hero-s">${resumo}</p>
              <p class="e-hero-p">${d.sync.online ? 'Os itens da fila estão sendo enviados.' : 'Suas visitas ficam salvas no celular e seguem quando o sinal voltar.'}</p>
            </section>
            <ul class="e-qs">${it.map((x) => `
              <li class="e-card e-q">
                <div class="e-q-top"><span class="e-q-tipo">${ico(TIPO[x.tipo] || 'upload')}${x.tipo} · <span class="e-tn">${x.quando}</span></span>
                  <span class="e-pill e-pill--${E[x.estado][2]}${x.estado === 'enviando' ? ' is-spin' : ''}">${ico(E[x.estado][0])}${E[x.estado][1]}</span></div>
                <p class="e-q-alvo">${x.alvo}</p>
                <p class="e-q-det">${x.detalhe}</p>
                ${x.estado === 'erro' ? `<p class="e-q-err">${ico('alert')}Não foi possível enviar. Tente de novo.</p>` : ''}
              </li>`).join('')}</ul>
          </div>
          <div class="e-act"><button type="button" class="e-btn e-btn--primary e-btn--lg">${ico('refresh')}Tentar enviar agora</button></div>
          ${nav('envios', it.length)}
        </div>`;
      },

      painelRevisar(d) {
        const c = d.revisar.contagem;
        return `<div class="e-pan">
          ${side(d, 'revisar', { revisar: c.revisar, atraso: d.atraso.resumo.emAtraso })}
          <div class="e-main">
            <header class="e-ph">
              <div><p class="e-eyebrow">${cap(d.dia.extenso)}</p><h1 class="e-h1">Visitas a revisar</h1></div>
              <button type="button" class="e-btn e-btn--primary">Revisar a próxima ${ico('arrowR')}</button>
            </header>
            <div class="e-kpis e-kpis--3">
              <section class="e-kpi e-kpi--dark" aria-label="A revisar"><p class="e-kpi-l">${ico('eye')}A revisar</p><p class="e-kpi-n e-tn">${c.revisar}</p></section>
              <section class="e-kpi" aria-label="Suspeitas"><p class="e-kpi-l"><span class="e-kpi-ic e-kpi-ic--neg">${ico('alert')}</span>Suspeitas</p><p class="e-kpi-n e-tn">${c.suspeita}</p></section>
              <section class="e-kpi" aria-label="Aprovadas"><p class="e-kpi-l"><span class="e-kpi-ic e-kpi-ic--pos">${ico('check')}</span>Aprovadas</p><p class="e-kpi-n e-tn">${c.aprovadas}</p></section>
            </div>
            ${filtros([['Estado', 'Todos'], ['Região', 'Todas'], ['Promotor', 'Todos']])}
            <section class="e-tbl-card">
              <table class="e-tbl e-tbl--rev">
                <caption class="e-sr">Visitas a revisar</caption>
                <colgroup><col class="c-foto"><col><col class="c-sin"><col class="c-nota"><col class="c-est"><col class="c-act"></colgroup>
                <thead><tr><th scope="col">Foto</th><th scope="col">Visita</th><th scope="col">Sinais</th><th scope="col">Nota</th><th scope="col">Estado</th><th scope="col"><span class="e-sr">Ações</span></th></tr></thead>
                <tbody>${d.revisar.linhas.map((l, i) => `
                  <tr>
                    <td><div class="e-thumb" role="img" aria-label="Foto de fachada (ilustração)">${fachada(i % 4, false)}</div></td>
                    <td><span class="e-pdv">${l.pdv}</span><span class="e-sub">${l.promotor} · ${l.regiao}</span><span class="e-sub e-tn">${l.quando} · Clifor ${l.clifor}</span></td>
                    <td>${l.sinais.length ? `<span class="e-sigs">${l.sinais.map((s) => `<span class="e-pill e-pill--sig">${ico(SIG_ICO(s))}${s}</span>`).join('')}</span>` : `<span class="e-none">${ico('check')}Sem sinais</span>`}</td>
                    <td><span class="e-nota e-tn">${virg(l.nota)}</span></td>
                    <td>${estado(l.estado)}</td>
                    <td><span class="e-acts">
                      <button type="button" class="e-btn e-btn--tertiary e-btn--sm" aria-label="Aprovar visita: ${l.pdv}">${ico('check')}Aprovar</button>
                      <button type="button" class="e-btn e-btn--tertiary e-btn--sm" aria-label="Reprovar visita: ${l.pdv}">${ico('x')}Reprovar</button>
                    </span></td>
                  </tr>`).join('')}</tbody>
              </table>
              ${pager(`Mostrando ${d.revisar.linhas.length} visitas`)}
            </section>
          </div>
        </div>`;
      },

      painelAtraso(d) {
        const r = d.atraso.resumo;
        const linhas = [...d.atraso.linhas].sort((a, b) => b.dias - a.dias);
        return `<div class="e-pan">
          ${side(d, 'atraso', { revisar: d.revisar.contagem.revisar, atraso: r.emAtraso })}
          <div class="e-main">
            <header class="e-ph">
              <div><p class="e-eyebrow">${cap(d.dia.extenso)}</p><h1 class="e-h1">PDVs em atraso</h1></div>
              <button type="button" class="e-btn e-btn--primary">${ico('download')}Exportar lista</button>
            </header>
            <div class="e-kpis e-kpis--4">
              <section class="e-kpi e-kpi--dark" aria-label="Em atraso"><p class="e-kpi-l">${ico('alarm')}Em atraso</p><p class="e-kpi-n e-tn">${r.emAtraso}</p></section>
              <section class="e-kpi" aria-label="Classe A"><p class="e-kpi-l"><span class="e-cls">A</span>Classe A</p><p class="e-kpi-n e-tn">${r.classeA}</p></section>
              <section class="e-kpi" aria-label="Classe B"><p class="e-kpi-l"><span class="e-cls">B</span>Classe B</p><p class="e-kpi-n e-tn">${r.classeB}</p></section>
              <section class="e-kpi" aria-label="Classe C"><p class="e-kpi-l"><span class="e-cls">C</span>Classe C</p><p class="e-kpi-n e-tn">${r.classeC}</p></section>
            </div>
            ${filtros([['Classe', 'Todas'], ['Região', 'Todas'], ['Promotor', 'Todos']])}
            <section class="e-tbl-card">
              <table class="e-tbl e-tbl--atr">
                <caption class="e-sr">PDVs em atraso, do maior para o menor atraso</caption>
                <colgroup><col class="c-dias"><col><col class="c-cls"><col class="c-freq"><col class="c-prom"><col class="c-act"></colgroup>
                <thead><tr><th scope="col">Atraso ${ico('arrowD')}</th><th scope="col">PDV</th><th scope="col">Classe</th><th scope="col">Frequência</th><th scope="col">Promotor</th><th scope="col"><span class="e-sr">Ações</span></th></tr></thead>
                <tbody>${linhas.map((l) => {
                  const crit = l.dias >= 30;
                  return `
                  <tr>
                    <td><span class="e-pill e-pill--${crit ? 'neg' : 'warn'}">${ico(crit ? 'alert' : 'clock')}<span class="e-tn">${l.dias}</span> dias</span><span class="e-sub${crit ? ' e-sub--neg' : ''}">${crit ? 'Crítico' : 'Em atraso'}</span></td>
                    <td><span class="e-pdv">${l.pdv}</span><span class="e-sub">Clifor <span class="e-tn">${l.clifor}</span> · ${l.regiao}</span></td>
                    <td><span class="e-cls e-cls--lg">${l.classe}</span><span class="e-sr">Classe ${l.classe}</span></td>
                    <td><span class="e-pdv">${l.frequencia}</span><span class="e-sub">Última <span class="e-tn">${l.ultima}</span></span></td>
                    <td>${l.promotor === 'Sem Promotor' ? `<span class="e-pdv e-pdv--neg">${ico('userX')}Sem Promotor</span>` : `<span class="e-pdv">${l.promotor}</span>`}</td>
                    <td><span class="e-acts"><button type="button" class="e-btn e-btn--tertiary e-btn--sm" aria-label="Ver rota: ${l.pdv}">${ico('route')}Ver rota</button></span></td>
                  </tr>`;
                }).join('')}</tbody>
              </table>
              ${pager(`Mostrando ${linhas.length} de ${r.emAtraso} PDVs`)}
            </section>
          </div>
        </div>`;
      },

      portal(d) {
        const p = d.portal, ex = p.exemplo, lim = p.limites;
        const justificativa = 'Lançamento do molho de tomate 340 g: queremos oferecer provas na entrada da loja no sábado, com duas promotoras e material de apoio.';
        const [aa, mm, dd] = ex.data.split('-');
        const minHandler = `var f=this.closest('.e-fld');var n=this.value.length;f.querySelector('.e-n').textContent=n;var m=f.querySelector('.e-min');m.classList.toggle('is-ok',n>=${lim.justificativaMin});f.querySelector('.e-falta').textContent=Math.max(0,${lim.justificativaMin}-n);`;
        const campo = (rot, ajuda, corpo) => `<label class="e-fld"><span class="e-fld-l"><b>${rot}</b><span class="e-help">${ajuda}</span></span>${corpo}</label>`;
        return `<div class="e-portal"><div class="e-pt">
          <div class="e-pt-top">${brand(d)}<span class="e-pt-tag">Portal público</span></div>
          <div class="e-card e-pt-card">
            <header class="e-pt-h">
              <p class="e-pill e-pill--soft">${ico('store')}Empresa: ${d.empresa}</p>
              <h1 class="e-h1">Pedir Degustação</h1>
              <p class="e-intro">Preencha o pedido em poucos minutos. Ao enviar, você recebe um código para acompanhar.</p>
            </header>
            <div class="e-form">
              ${campo('Seu nome', 'Como você aparece para a equipe.', `<span class="e-in"><input type="text" value="${ex.nome}" autocomplete="name"></span>`)}
              ${campo('PDV', 'Um PDV por pedido.', `<span class="e-in"><select>${p.pdvs.map((x, i) => `<option${i === 2 ? ' selected' : ''}>${x}</option>`).join('')}</select>${ico('chevD')}</span>`)}
              ${campo('Data da Degustação', 'Informe o dia previsto.', `<span class="e-in"><input type="text" value="${dd}/${mm}/${aa}" inputmode="numeric">${ico('calendar')}</span>`)}
              ${campo('Produto ou evento', `Até ${lim.produto} caracteres.`, `<span class="e-in"><input type="text" maxlength="${lim.produto}" value="${ex.produto}" oninput="this.closest('.e-fld').querySelector('.e-n').textContent=this.value.length"></span>
                <span class="e-count"><span></span><span class="e-tn"><span class="e-n">${ex.produto.length}</span>/${lim.produto}</span></span>`)}
              ${campo('Justificativa', `Conte o motivo do pedido. De ${lim.justificativaMin} a ${lim.justificativaMax} caracteres.`, `<span class="e-in e-in--area"><textarea rows="4" maxlength="${lim.justificativaMax}" oninput="${minHandler}">${justificativa}</textarea></span>
                <span class="e-count"><span class="e-min${justificativa.length >= lim.justificativaMin ? ' is-ok' : ''}"><span class="e-min-ok">${ico('check')}Mínimo de ${lim.justificativaMin} atingido</span><span class="e-min-no">${ico('info')}Faltam <span class="e-falta e-tn">${Math.max(0, lim.justificativaMin - justificativa.length)}</span> para o mínimo</span></span><span class="e-tn"><span class="e-n">${justificativa.length}</span>/${lim.justificativaMax}</span></span>`)}
              ${campo('Anexo (opcional)', `PDF de até ${lim.anexoMb} MB.`, `<span class="e-file"><input type="file" accept="application/pdf" class="e-sr"><span class="e-btn e-btn--tertiary">${ico('clip')}Escolher PDF</span><span class="e-file-n">Nenhum arquivo escolhido</span></span>`)}
              <label class="e-fld"><span class="e-fld-l"><b>Verificação de segurança</b><span class="e-help">Confirme que você não é um robô.</span></span>
                <span class="e-robot"><input type="checkbox" class="e-robot-cb"><span class="e-robot-t">Não sou um robô</span><span class="e-robot-s">${ico('shield')}<span>Verificação<br>de segurança</span></span></span></label>
            </div>
            <div class="e-send">
              <button type="button" class="e-btn e-btn--primary e-btn--lg">Enviar pedido ${ico('arrowR')}</button>
              <a href="#" class="e-link" onclick="return false">Já tenho um código de acompanhamento</a>
            </div>
          </div>
        </div></div>`;
      },
    },
  };
})();
