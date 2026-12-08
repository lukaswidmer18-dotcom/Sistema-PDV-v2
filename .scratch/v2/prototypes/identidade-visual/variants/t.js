// PROTÓTIPO DESCARTÁVEL. Direção Tátil (escolhida pelo dono do produto), em claro e escuro.
// Script comum (sem módulos). Estilos em t.css, tudo sob .v-t (tema escuro em .v-t[data-theme='dark']).
// Dados fictícios vindos de window.PDV_DATA. Mesmas telas e mesma assinatura da variante F rejeitada.
(() => {
  /* ---------- Ícones: estilo Lucide, viewBox 24, só traço (largura do traço fica no CSS) ---------- */
  const P = {
    route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
    clipboardCheck: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    upload: '<path d="M12 3v12"/><path d="m17 8-5-5-5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    userX: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m17 8 5 5"/><path d="m22 8-5 5"/>',
    mapPin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    camera: '<path d="M14 4h-4L8.2 6.7A2 2 0 0 1 6.5 7.6H4a2 2 0 0 0-2 2V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9.6a2 2 0 0 0-2-2h-2.5a2 2 0 0 1-1.7-.9z"/><circle cx="12" cy="13" r="3.5"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    alarm: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M5 3 2 6"/><path d="m22 6-3-3"/>',
    eye: '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>',
    wifiOff: '<path d="M12 20h.01"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/><path d="M5 12.86a10 10 0 0 1 5.17-2.69"/><path d="M19 12.86a10 10 0 0 0-2.01-1.52"/><path d="M2 8.82a15 15 0 0 1 4.18-2.64"/><path d="M22 8.82a15 15 0 0 0-11.29-3.76"/><path d="m2 2 20 20"/>',
    wifi: '<path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.86a10 10 0 0 1 14 0"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/>',
    hourglass: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.17a2 2 0 0 0-.59-1.41L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22"/><path d="M7 2v4.17a2 2 0 0 0 .59 1.41L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2"/>',
    loader: '<path d="M21 12a9 9 0 1 1-6.22-8.56"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    chevL: '<path d="m15 18-6-6 6-6"/>',
    chevD: '<path d="m6 9 6 6 6-6"/>',
    arrowR: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
    calendarClock: '<path d="M16 14v2.2l1.6 1"/><path d="M16 2v4"/><path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5"/><path d="M3 10h5"/><path d="M8 2v4"/><circle cx="16" cy="16" r="6"/>',
    clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    store: '<path d="M3 9 4.5 4h15L21 9"/><path d="M3 9h18"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/>',
    chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    sliders: '<path d="M21 4h-7"/><path d="M10 4H3"/><path d="M21 12h-9"/><path d="M8 12H3"/><path d="M21 20h-5"/><path d="M12 20H3"/><path d="M14 2v4"/><path d="M8 10v4"/><path d="M16 18v4"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
  };
  const ico = (n, c) => `<svg class="t-i${c ? ' ' + c : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[n]}</svg>`;

  /* Fachada de loja em traço único (sem imagens externas). O traço é fixo em px (CSS: vector-effect). */
  const loja = (c) => `<svg class="t-art${c ? ' ' + c : ''}" viewBox="0 0 160 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <path d="M10 88h140"/><path d="M30 40 38 20h84l8 20z"/>
    <path d="M30 40q5 7 10 0q5 7 10 0q5 7 10 0q5 7 10 0q5 7 10 0q5 7 10 0q5 7 10 0q5 7 10 0q5 7 10 0q5 7 10 0"/>
    <path d="M34 44v44"/><path d="M126 44v44"/><path d="M70 88V58h20v30"/>
    <rect x="42" y="54" width="20" height="18"/><rect x="98" y="54" width="20" height="18"/>
  </svg>`;

  /* chip com ícone e palavra: tom = info | warn | neutral | danger | success */
  const chip = (tom, ic, txt, opts = {}) =>
    `<span class="t-chip t-chip--${tom}${opts.lg ? ' t-chip--lg' : ''}">${ico(ic, 't-i--xs' + (opts.spin ? ' t-spin' : ''))}${txt}</span>`;

  /* Símbolo do Primor (opção C, aceita em 08/12/2026): letra P em traço grosso na tecla laranja */
  const brandTile = (lg) => `<span class="t-tile t-tile--accent${lg ? ' t-tile--lg' : ''}" aria-hidden="true"><svg class="t-mark" viewBox="0 0 96 96" focusable="false"><path d="M37 68V25h13a14 14 0 0 1 0 28H37"/></svg></span>`;

  /* medidor: barra de progresso SEMPRE com o número em texto */
  const meter = (rotulo, txt, pct, label) => `<div class="t-meter">
    <div class="t-meter-r"><span>${rotulo}</span><b>${txt}</b></div>
    <div class="t-progress" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
  </div>`;

  /* progresso da visita em andamento: Chegada + Foto de fachada + itens do checklist */
  const progVisita = (d) => {
    const v = d.visita;
    const ok = v.checklist.filter((c) => c.ok);
    const falta = v.checklist.filter((c) => !c.ok);
    const total = 2 + v.checklist.length;
    const feitos = 1 + ok.length;
    return { v, ok, falta, total, feitos, faltam: total - feitos, pct: Math.round((feitos / total) * 100) };
  };

  /* ---------- App ---------- */
  const NAV = [['rota', 'route', 'Rota'], ['visita', 'clipboardCheck', 'Visita'], ['envios', 'upload', 'Envios'], ['conta', 'user', 'Conta']];
  const tabbar = (ativo, pend) => `<nav class="t-tabbar" aria-label="Principal">${NAV.map(([id, ic, nome]) => `
    <button type="button" class="t-tab"${id === ativo ? ' aria-current="page"' : ''}>
      <span class="t-tab-ic">${ico(ic)}${id === 'envios' && pend ? `<span class="t-tab-n">${pend}<span class="t-sr"> pendentes</span></span>` : ''}</span>
      <span>${nome}</span>
    </button>`).join('')}</nav>`;

  /* ---------- Painel: peças comuns ---------- */
  const SIDE = [
    ['Operação', [['revisar', 'clipboardCheck', 'Visitas a revisar'], ['atraso', 'alarm', 'PDVs em atraso']]],
    ['Cadastros', [['rotas', 'route', 'Rotas'], ['pdvs', 'store', 'PDVs'], ['promotores', 'users', 'Promotores']]],
    ['Análise', [['relatorios', 'chart', 'Relatórios']]],
  ];
  const side = (d, ativo) => {
    const cont = { revisar: d.revisar.contagem.revisar, atraso: d.atraso.resumo.emAtraso };
    return `<aside class="t-side" aria-label="Menu do painel">
      <div class="t-ws">${brandTile()}<b>${d.produto}</b></div>
      <div class="t-co"><span class="t-co-l">Empresa</span><span class="t-co-n">${d.empresa}</span></div>
      <nav aria-label="Seções do painel">${SIDE.map(([g, itens]) => `
        <p class="t-side-g">${g}</p>
        ${itens.map(([id, ic, nome]) => `<button type="button" class="t-side-i"${id === ativo ? ' aria-current="page"' : ''}>${ico(ic, 't-i--sm')}<span class="t-grow">${nome}</span>${cont[id] != null ? `<b class="t-badge">${cont[id]}<span class="t-sr"> pendentes</span></b>` : ''}</button>`).join('')}`).join('')}
      </nav>
      <div class="t-side-f"><button type="button" class="t-side-i">${ico('sliders', 't-i--sm')}<span class="t-grow">Configurações</span></button></div>
    </aside>`;
  };
  const kpi = (ic, n, rot, cor) => `<div class="t-card t-kpi"><span class="t-kpi-l">${ic ? ico(ic, 't-i--xs') : ''}${rot}</span><div class="t-kpi-n"${cor ? ` style="color:${cor}"` : ''}>${n}</div></div>`;
  const filtro = (rot, val) => `<button type="button" class="t-btn t-btn--secondary t-btn--sm">${rot}: <b>${val}</b>${ico('chevD', 't-i--sm')}</button>`;

  const ESTADO = { revisar: ['info', 'eye', 'A revisar'], suspeita: ['danger', 'alert', 'Suspeita'], aprovada: ['success', 'check', 'Aprovada'] };
  const sinalIco = (s) => (s.startsWith('Foto') ? 'copy' : s.startsWith('Fora') ? 'mapPin' : 'clock');

  const linhaRev = (l) => {
    const [dia, hora] = l.quando.split(' ');
    const [tom, ic, txt] = ESTADO[l.estado];
    return `<tr>
      <td><span class="t-thumb">${loja()}<span class="t-sr">Foto de fachada</span></span></td>
      <td><span class="t-cell"><b>${l.pdv}</b><span class="t-sm">Clifor ${l.clifor}</span></span></td>
      <td><span class="t-cell"><b>${l.promotor}</b><span class="t-sm">${l.regiao}</span></span></td>
      <td><span class="t-cell"><b>${dia}</b><span class="t-sm">${hora}</span></span></td>
      <td>${l.sinais.length
        ? `<span class="t-chips">${l.sinais.map((s) => chip('warn', sinalIco(s), s)).join('')}</span>`
        : '<span class="t-sm">Sem sinais</span>'}</td>
      <td class="t-r"><span class="t-nota">${l.nota}<small>/100</small></span></td>
      <td>${chip(tom, ic, txt)}</td>
      <td><span class="t-acts">${l.estado === 'aprovada'
        ? `<button type="button" class="t-btn t-btn--secondary t-btn--sm">${ico('eye', 't-i--sm')}Ver visita</button>`
        : `<button type="button" class="t-btn t-btn--soft t-btn--sm">${ico('check', 't-i--sm')}Aprovar</button><button type="button" class="t-btn t-btn--secondary t-btn--sm">${ico('x', 't-i--sm')}Reprovar</button>`}</span></td>
    </tr>`;
  };

  const DIAS_CRITICO = 30;
  const linhaAtr = (l) => {
    const crit = l.dias >= DIAS_CRITICO;
    const sem = l.promotor === 'Sem Promotor';
    return `<tr>
      <td><span class="t-cell"><b>${l.pdv}</b><span class="t-sm">Clifor ${l.clifor} · ${l.regiao}</span></span></td>
      <td><span class="t-dias"><b>${l.dias}</b>${crit ? chip('danger', 'alert', 'Crítico') : chip('warn', 'clock', 'Em atraso')}</span></td>
      <td><span class="t-tile t-tile--sm"><span class="t-sr">Classe </span>${l.classe}</span></td>
      <td>${l.frequencia}</td>
      <td>${l.ultima}</td>
      <td>${sem ? `<span class="t-warn">${ico('userX', 't-i--sm')}Sem promotor</span>` : l.promotor}</td>
      <td><span class="t-acts">${sem
        ? `<button type="button" class="t-btn t-btn--secondary t-btn--sm">${ico('eye', 't-i--sm')}Ver</button>`
        : `<button type="button" class="t-btn t-btn--soft t-btn--sm">${ico('calendar', 't-i--sm')}Reagendar</button><button type="button" class="t-btn t-btn--secondary t-btn--sm">Ver</button>`}</span></td>
    </tr>`;
  };

  /* ---------- Portal ---------- */
  const campo = (rot, ajuda, corpo, extra) => `<label class="t-fld"><span class="t-fld-l">${rot}</span>${ajuda ? `<span class="t-help">${ajuda}</span>` : ''}${corpo}${extra || ''}</label>`;

  window.Variants = window.Variants || {};
  window.Variants.t = {
    nome: 'Tátil',
    resumo: 'Direção escolhida: tudo que se toca tem volume (borda inferior grossa e mais escura que afunda 3 px ao toque). Azul-marinho é ação, laranja é atenção e progresso, Nunito pesada, ícones de traço, estados sempre com palavra. Claro e escuro com o mesmo volume.',
    render: {
      appRota(d) {
        const feitas = d.rota.filter((r) => r.estado === 'concluida');
        const atual = d.rota.find((r) => r.estado === 'andamento');
        const prox = d.rota.map((r, i) => ({ ...r, n: i + 1 })).filter((r) => r.estado === 'pendente');
        const notas = feitas.map((r) => r.nota).filter((n) => n != null);
        const media = notas.length ? Math.round(notas.reduce((a, b) => a + b, 0) / notas.length) : null;
        const pv = progVisita(d);
        const pend = d.sync.itens.length;
        const quem = d.promotor.nome.split(' ')[0];
        const nPend = d.rota.filter((r) => r.estado === 'pendente').length;
        const legenda = [`${feitas.length} concluída${feitas.length === 1 ? '' : 's'}`, atual ? '1 em andamento' : '', `${nPend} pendente${nPend === 1 ? '' : 's'}`].filter(Boolean).join(' · ');
        return `<div class="t-app">
          <header class="t-top">
            ${brandTile(true)}
            <div class="t-top-t"><span class="t-eyebrow">${d.produto} · ${d.dia.data}</span><span class="t-top-h">Bom dia, ${quem}</span></div>
            <button type="button" class="t-btn t-btn--accent t-btn--sm">${ico('upload', 't-i--sm')}${pend} a enviar</button>
          </header>
          <div class="t-body">
            <div class="t-count">
              <div class="t-count-n"><b>${feitas.length}<i>/${d.rota.length}</i></b><span class="t-count-l">PDVs hoje</span></div>
              ${media != null ? `<span class="t-count-r">Nota média ${media}</span>` : ''}
            </div>
            <div class="t-steps" role="img" aria-label="${feitas.length} de ${d.rota.length} PDVs concluídos${atual ? ', 1 em andamento' : ''}">${d.rota.map((r) => `<span class="${r.estado === 'concluida' ? 'is-done' : r.estado === 'andamento' ? 'is-now' : ''}"></span>`).join('')}</div>
            <p class="t-legend">${legenda}</p>
            ${atual ? `<section class="t-card t-card--hero t-now" aria-label="Agora">
              <div class="t-now-h">
                <span class="t-tile t-tile--lg" aria-hidden="true">${ico('store', 't-i--lg')}</span>
                <div><span class="t-eyebrow t-eyebrow--ink">Agora · janela ${atual.janela}</span><h2 class="t-now-n">${atual.pdv}</h2><p class="t-sm">${atual.bairro} · Classe ${atual.classe}</p></div>
              </div>
              ${meter('Checklist', `${pv.feitos} de ${pv.total}`, pv.pct, 'Progresso do checklist')}
              <button type="button" class="t-btn t-btn--primary t-btn--main">Continuar visita</button>
            </section>` : ''}
            <div class="t-sec"><h2 class="t-h2">Próximos</h2><button type="button" class="t-btn t-btn--secondary t-btn--sm">${ico('mapPin', 't-i--sm')}Ver mapa</button></div>
            <ul class="t-list">${prox.map((r) => `
              <li><button type="button" class="t-card t-row">
                <span class="t-tile">${r.n}</span>
                <span class="t-row-t"><b>${r.pdv}</b><span class="t-sm">${r.bairro} · Classe ${r.classe}</span></span>
                <span class="t-row-r"><time>${r.janela}</time><span class="t-sm">${r.dist}</span></span>
              </button></li>`).join('')}</ul>
          </div>
          ${tabbar('rota', pend)}
        </div>`;
      },

      appVisita(d) {
        const pv = progVisita(d);
        const { v, ok, falta } = pv;
        const rt = d.rota.find((r) => r.clifor === v.clifor) || {};
        const feitos = [{ t: v.passos[0] }, ...ok.map((c) => ({ t: c.texto }))];
        return `<div class="t-app">
          <header class="t-top">
            <button type="button" class="t-btn t-btn--secondary t-btn--icon" aria-label="Voltar para a rota">${ico('chevL')}</button>
            <div class="t-top-t"><h1 class="t-top-h">${v.pdv}</h1><span class="t-sub-r">${chip('success', 'mapPin', 'No PDV')}<span class="t-sm">Janela ${rt.janela || '—'} · Classe ${rt.classe || '—'}</span></span></div>
          </header>
          <div class="t-body">
            ${meter('Checklist', `${pv.feitos} de ${pv.total} feitos`, pv.pct, 'Progresso do checklist')}
            <ul class="t-done" aria-label="Itens feitos">${feitos.map((f) => `
              <li class="t-card t-mini"><span class="t-tile t-tile--done">${ico('check', 't-i--xs')}</span><b><span class="t-sr">Feito: </span>${f.t}</b></li>`).join('')}</ul>
            <section class="t-card t-card--hero t-card--focus t-focus" aria-label="Item atual">
              <div class="t-focus-h">
                <span class="t-tile t-tile--accent t-tile--sm">${pv.feitos + 1}</span>
                <div><span class="t-eyebrow t-eyebrow--acc">Agora</span><h2 class="t-h2">${v.passos[1]}</h2><p class="t-sm">Fique de frente para a loja e mostre a fachada inteira.</p></div>
              </div>
              <div class="t-photo">${loja()}<div><b>Nenhuma foto ainda</b><span>Só pela câmera, com data, hora e GPS gravados na foto.</span></div></div>
              <button type="button" class="t-btn t-btn--primary t-btn--main">${ico('camera')}Tirar foto</button>
            </section>
            <ul class="t-locks" aria-label="Próximos itens, bloqueados">${falta.map((c) => `
              <li class="t-lock">${ico('lock')}<div><b>${c.texto}</b><span>Bloqueado: libera depois da foto de fachada</span></div></li>`).join('')}</ul>
          </div>
          <div class="t-dock"><button type="button" class="t-btn t-btn--primary t-btn--main t-btn--long" disabled>Encerrar visita · faltam ${pv.faltam}</button></div>
        </div>`;
      },

      appSync(d) {
        const it = d.sync.itens;
        const n = (e) => it.filter((x) => x.estado === e).length;
        const ICONE = { Visita: 'clipboardCheck', Foto: 'camera', Jornada: 'calendarClock' };
        const ESTADOS = {
          esperando: () => chip('neutral', 'hourglass', d.sync.online ? 'Na fila' : 'Aguardando rede'),
          enviando: () => chip('warn', 'loader', 'Enviando', { spin: true }),
          erro: () => chip('danger', 'alert', 'Falhou · tentar de novo'),
        };
        const partes = [[n('esperando'), d.sync.online ? 'na fila' : 'aguardando rede'], [n('enviando'), 'enviando'], [n('erro'), 'falhou']]
          .filter((x) => x[0]).map((x) => `<span class="t-nw">${x[0]} ${x[1]}</span>`).join(' · ');
        const pend = it.length;
        return `<div class="t-app">
          <header class="t-top">
            ${brandTile(true)}
            <div class="t-top-t"><span class="t-eyebrow">${d.produto}</span><h1 class="t-top-h">Pendências de envio</h1></div>
          </header>
          <div class="t-body">
            ${d.sync.online
              ? `<div class="t-card t-card--alert t-banner" role="status"><span class="t-tile t-tile--accent">${ico('wifi')}</span><div><b>Com sinal</b><span>Os itens da fila estão sendo enviados.</span></div></div>`
              : `<div class="t-card t-card--alert t-banner" role="status"><span class="t-tile t-tile--accent">${ico('wifiOff')}</span><div><b>Sem sinal</b><span>Tudo guardado neste aparelho. Envia sozinho quando o sinal voltar.</span></div></div>`}
            <section class="t-card t-card--hero t-pend" aria-label="O que falta enviar">
              <div class="t-pend-h"><b class="t-pend-n">${pend}</b><div><span class="t-pend-t">itens faltam enviar</span><span class="t-sm">${partes}</span></div></div>
              ${d.sync.online
                ? `<button type="button" class="t-btn t-btn--primary t-btn--main">${ico('refresh')}Enviar agora</button>`
                : `<button type="button" class="t-btn t-btn--primary t-btn--main t-btn--long" disabled>Enviar agora · sem sinal</button>`}
            </section>
            <h2 class="t-h2">Na fila</h2>
            <ul class="t-q">${it.map((x) => `
              <li class="t-card t-q-i">
                <div class="t-q-t"><span class="t-q-k">${ico(ICONE[x.tipo] || 'upload', 't-i--sm')}${x.tipo} · ${x.quando}</span>${ESTADOS[x.estado]()}</div>
                <p class="t-q-n">${x.alvo}</p>
                <p class="t-sm">${x.detalhe}</p>
              </li>`).join('')}</ul>
          </div>
          ${tabbar('envios', pend)}
        </div>`;
      },

      painelRevisar(d) {
        const c = d.revisar.contagem;
        const ls = d.revisar.linhas;
        return `<div class="t-pan">
          ${side(d, 'revisar')}
          <div class="t-main">
            <header class="t-head">
              <div><h1 class="t-h1">Visitas a revisar</h1><p class="t-sub">${d.dia.semana}, ${d.dia.data} · ${ls.length} visitas na lista</p></div>
              <div class="t-kpis">${kpi('eye', c.revisar, 'A revisar')}${kpi('alert', c.suspeita, 'Suspeitas', 'var(--t-err-text)')}${kpi('check', c.aprovadas, 'Aprovadas')}</div>
            </header>
            <div class="t-filters">${filtro('Estado', 'Todos')}${filtro('Região', 'Todas')}${filtro('Promotor', 'Todos')}</div>
            <section class="t-card t-card--hero t-tblwrap" aria-label="Visitas a revisar">
              <table class="t-tbl">
                <caption class="t-sr">Visitas a revisar, com sinais de suspeita, nota de 0 a 100 e ações</caption>
                <thead><tr><th scope="col"><span class="t-sr">Foto</span></th><th scope="col">PDV</th><th scope="col">Promotor</th><th scope="col">Quando</th><th scope="col">Sinais de suspeita</th><th scope="col" class="t-r">Nota</th><th scope="col">Estado</th><th scope="col"><span class="t-sr">Ações</span></th></tr></thead>
                <tbody>${ls.map(linhaRev).join('')}</tbody>
              </table>
            </section>
          </div>
        </div>`;
      },

      painelAtraso(d) {
        const r = d.atraso.resumo;
        const ls = [...d.atraso.linhas].sort((a, b) => b.dias - a.dias);
        return `<div class="t-pan">
          ${side(d, 'atraso')}
          <div class="t-main">
            <header class="t-head">
              <div><h1 class="t-h1">PDVs em atraso</h1><p class="t-sub">${d.dia.semana}, ${d.dia.data} · Crítico a partir de ${DIAS_CRITICO} dias sem visita</p></div>
              <div class="t-kpis">${kpi('clock', r.emAtraso, 'Em atraso')}${kpi('', r.classeA, 'Classe A')}${kpi('', r.classeB, 'Classe B')}${kpi('', r.classeC, 'Classe C')}</div>
            </header>
            <div class="t-filters">${filtro('Classe', 'Todas')}${filtro('Região', 'Todas')}${filtro('Promotor', 'Todos')}<span class="t-grow">${ls.length} de ${r.emAtraso} PDVs em atraso</span></div>
            <section class="t-card t-card--hero t-tblwrap" aria-label="PDVs em atraso">
              <table class="t-tbl">
                <caption class="t-sr">PDVs em atraso, do mais atrasado para o menos atrasado</caption>
                <thead><tr><th scope="col">PDV</th><th scope="col">Dias sem visita</th><th scope="col">Classe</th><th scope="col">Frequência</th><th scope="col">Última visita</th><th scope="col">Promotor responsável</th><th scope="col"><span class="t-sr">Ações</span></th></tr></thead>
                <tbody>${ls.map(linhaAtr).join('')}</tbody>
              </table>
            </section>
          </div>
        </div>`;
      },

      portal(d) {
        const p = d.portal, ex = p.exemplo, lim = p.limites;
        const justificativa = 'Lançamento do molho de tomate 340 g: queremos oferecer provas na entrada da loja no sábado, com duas promotoras e material de apoio.';
        const [aa, mm, dd] = ex.data.split('-');
        const minHandler = `var f=this.closest('.t-fld');var n=this.value.length;f.querySelector('.t-n').textContent=n;f.querySelector('.t-min').classList.toggle('is-ok',n>=${lim.justificativaMin});f.querySelector('.t-falta').textContent=Math.max(0,${lim.justificativaMin}-n);`;
        return `<div class="t-portal">
          <header class="t-pt-top"><span class="t-brand">${brandTile()}${d.produto}</span>${chip('neutral', 'shield', 'Portal público')}</header>
          <div class="t-pt">
            <header class="t-pt-h">
              <span class="t-eyebrow">Empresa · ${d.empresa}</span>
              <h1>Pedir Degustação</h1>
              <p>Preencha o pedido em poucos minutos. Ao enviar, você recebe um código para acompanhar.</p>
            </header>
            <form class="t-card t-card--hero t-form" onsubmit="return false" novalidate>
              <div class="t-fg">
                <h2 class="t-fg-t">Quem pede</h2>
                ${campo('Seu nome', 'Como você aparece para a equipe.', `<span class="t-in"><input type="text" value="${ex.nome}" autocomplete="name"></span>`)}
              </div>
              <div class="t-fg">
                <h2 class="t-fg-t">Onde e quando</h2>
                <div class="t-pair">
                  ${campo('PDV', 'Um PDV por pedido.', `<span class="t-in"><select>${p.pdvs.map((x, i) => `<option${i === 2 ? ' selected' : ''}>${x}</option>`).join('')}</select>${ico('chevD')}</span>`)}
                  ${campo('Data da Degustação', 'Informe o dia previsto.', `<span class="t-in"><input type="text" class="t-with-ico" value="${dd}/${mm}/${aa}" inputmode="numeric">${ico('calendar')}</span>`)}
                </div>
              </div>
              <div class="t-fg">
                <h2 class="t-fg-t">O que será feito</h2>
                ${campo('Produto ou evento', `Até ${lim.produto} caracteres.`, `<span class="t-in"><input type="text" maxlength="${lim.produto}" value="${ex.produto}" oninput="this.closest('.t-fld').querySelector('.t-n').textContent=this.value.length"></span>`,
                  `<span class="t-cnt"><span></span><span><span class="t-n">${ex.produto.length}</span>/${lim.produto}</span></span>`)}
                ${campo('Justificativa', `Conte o motivo do pedido. De ${lim.justificativaMin} a ${lim.justificativaMax} caracteres.`, `<span class="t-in"><textarea rows="4" maxlength="${lim.justificativaMax}" oninput="${minHandler}">${justificativa}</textarea></span>`,
                  `<span class="t-cnt"><span class="t-min${justificativa.length >= lim.justificativaMin ? ' is-ok' : ''}"><span class="t-ok">${ico('check', 't-i--xs')}Mínimo de ${lim.justificativaMin} atingido</span><span class="t-no">${ico('info', 't-i--xs')}Faltam <span class="t-falta">${Math.max(0, lim.justificativaMin - justificativa.length)}</span> para o mínimo</span></span><span><span class="t-n">${justificativa.length}</span>/${lim.justificativaMax}</span></span>`)}
              </div>
              <div class="t-fg">
                <h2 class="t-fg-t">Anexo e verificação</h2>
                <div class="t-fld"><span class="t-fld-l">Anexo (opcional)</span><span class="t-help">PDF de até ${lim.anexoMb} MB.</span>
                  <span class="t-file"><button type="button" class="t-btn t-btn--secondary">${ico('clip', 't-i--sm')}Escolher PDF</button><span class="t-file-n">Nenhum arquivo escolhido</span></span></div>
                <div class="t-fld t-fld--err"><span class="t-fld-l" id="t-rob-l">Verificação de segurança</span>
                  <label class="t-check"><input type="checkbox" aria-labelledby="t-rob-l" aria-describedby="t-rob-e" aria-invalid="true" onchange="var f=this.closest('.t-fld');f.classList.toggle('t-fld--err',!this.checked);this.setAttribute('aria-invalid',String(!this.checked))"><span class="t-check-box">${ico('check')}</span><span class="t-check-c"><b>Não sou um robô</b><small>${ico('shield', 't-i--xs')}Confirme para poder enviar</small></span></label>
                  <p class="t-err" id="t-rob-e" role="alert">${ico('alert', 't-i--sm')}<span>Confirme que você não é um robô para enviar o pedido.</span></p></div>
              </div>
              <div class="t-send">
                <button type="button" class="t-btn t-btn--primary t-btn--main">Enviar pedido ${ico('arrowR')}</button>
                <button type="button" class="t-link">Já tenho um código de acompanhamento</button>
              </div>
            </form>
          </div>
        </div>`;
      },
    },
  };
})();
