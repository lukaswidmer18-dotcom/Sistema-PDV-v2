// PROTÓTIPO DESCARTÁVEL. Direção B · Operacional viva.
// Carregado como script comum. Estilos em b.css (tudo sob .v-b).
(function () {
  'use strict';
  window.Variants = window.Variants || {};

  // ---------- ícones (estilo Lucide: viewBox 24, só traço, traço 2, pontas arredondadas) ----------
  const ICONS = {
    'map-pin': '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    'clipboard-list': '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
    'clipboard-check': '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    'refresh-cw': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    'circle-check': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    'circle-alert': '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
    'triangle-alert': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    'shield-alert': '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
    'shield-check': '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    'wifi-off': '<path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    hourglass: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    play: '<polygon points="6 3 20 12 6 21 6 3"/>',
    eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    paperclip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    'file-text': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    navigation: '<polygon points="3 11 22 2 13 21 11 13 3 11"/>',
    'bar-chart': '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
    route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
    list: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
  };

  const ic = (nome, cls) =>
    `<svg class="b-ic${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[nome]}</svg>`;

  // marca-símbolo: alvo (PDV = ponto de venda), formas cheias
  const marca = () =>
    '<svg class="b-mark" viewBox="0 0 32 32" aria-hidden="true"><rect class="b-mark-bg" width="32" height="32" rx="10"/><circle class="b-mark-o" cx="16" cy="16" r="9"/><circle class="b-mark-i" cx="16" cy="16" r="5.5"/><circle class="b-mark-d" cx="16" cy="16" r="2.5"/></svg>';

  // ---------- utilitários ----------
  const nota = (n) => (n == null ? '—' : n.toFixed(1).replace('.', ','));
  const primeiroNome = (nome) => nome.split(' ')[0];
  const classe = (c, longo) => `<span class="b-cls b-cls--${c.toLowerCase()}">${longo ? 'Classe ' : ''}${c}</span>`;
  const fmtData = (iso) => iso.split('-').reverse().join('/');
  const diaSemana = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long' });
  const chip = (cls, icone, texto, extra) => `<span class="b-chip b-chip--${cls}">${ic(icone, extra)}${texto}</span>`;

  // ilustração de fachada (miniaturas e visor); v varia a cor do toldo
  const fachada = (v, par) => {
    const listras = Array.from({ length: 8 }, (_, i) =>
      `<rect class="${i % 2 ? 'b-ph-aw2' : 'b-ph-aw1'}" x="${14 + i * 16.5}" y="38" width="16.5" height="12"/>`).join('');
    return `<svg class="b-ph-v${v % 3}" viewBox="0 0 160 100" preserveAspectRatio="${par || 'xMidYMid slice'}" aria-hidden="true">
      <rect class="b-ph-sky" width="160" height="100"/>
      <rect class="b-ph-ground" y="84" width="160" height="16"/>
      <rect class="b-ph-wall" x="14" y="26" width="132" height="60"/>
      <rect class="b-ph-sign" x="14" y="26" width="132" height="12"/>
      ${listras}
      <rect class="b-ph-glass" x="24" y="56" width="38" height="28" rx="2"/>
      <rect class="b-ph-glass" x="98" y="56" width="38" height="28" rx="2"/>
      <rect class="b-ph-door" x="68" y="54" width="24" height="32" rx="2"/>
    </svg>`;
  };

  // ---------- APP: pílula de navegação ----------
  const pilula = (ativo, d) => {
    const itens = [
      ['rota', 'map-pin', 'Rota'],
      ['visitas', 'clipboard-list', 'Visitas'],
      ['sync', 'refresh-cw', 'Sincronia'],
      ['perfil', 'user', 'Perfil'],
    ];
    const fila = d.sync.itens.length;
    return `<nav class="b-pill" aria-label="Navegação principal">${itens
      .map(([k, i, t]) =>
        `<button type="button" class="b-pill-it"${k === ativo ? ' aria-current="page"' : ''}>${ic(i)}<span>${t}</span>${
          k === 'sync' && fila ? `<span class="b-pill-badge" aria-label="${fila} na fila">${fila}</span>` : ''
        }</button>`)
      .join('')}</nav>`;
  };

  const paradaCompacta = (p) => {
    const feita = p.estado === 'concluida';
    const sub = feita ? 'Concluída' : 'Pendente';
    const extra = feita ? `nota ${nota(p.nota)}` : p.dist;
    return `<li class="b-stop b-stop--${p.estado}">
      <span class="b-stop-ic">${ic(feita ? 'check' : 'clock')}</span>
      <div class="b-stop-main"><strong class="b-ell">${p.pdv}</strong><div class="b-stop-sub">${sub}${classe(p.classe, true)}</div></div>
      <div class="b-stop-side"><b class="b-num">${p.janela}</b><small>${extra}</small></div>
    </li>`;
  };

  // ---------- PAINEL: barra superior e filtros ----------
  const painelNav = (ativo, d) => {
    const itens = [
      ['revisar', 'clipboard-check', 'Visitas a revisar', d.revisar.contagem.revisar],
      ['atraso', 'clock', 'PDVs em atraso', d.atraso.resumo.emAtraso],
      ['rotas', 'route', 'Rotas'],
      ['degustacoes', 'calendar', 'Degustações'],
      ['relatorios', 'bar-chart', 'Relatórios'],
    ];
    return `<header class="b-tn">
      <div class="b-tn-brand">${marca()}<span>${d.produto}</span></div>
      <nav class="b-tn-links" aria-label="Seções do painel">${itens
        .map(([k, i, t, n]) =>
          `<button type="button" class="b-tn-it"${k === ativo ? ' aria-current="page"' : ''}>${ic(i)}<span>${t}</span>${
            n != null ? `<span class="b-tn-badge">${n}</span>` : ''
          }</button>`)
        .join('')}</nav>
      <div class="b-tn-right"><span class="b-tn-emp">${ic('map-pin', 'b-ic--sm')}Empresa: ${d.empresa}</span>
        <button type="button" class="b-tn-av" aria-label="Minha conta">${ic('user')}</button></div>
    </header>`;
  };

  const filtro = (rotulo, valor) =>
    `<button type="button" class="b-fil"><small>${rotulo}</small>${valor}${ic('chevron-down')}</button>`;
  const busca = () =>
    `<label class="b-search">${ic('search')}<span class="b-sr">Buscar PDV ou Clifor</span><input type="search" placeholder="Buscar PDV ou Clifor"></label>`;

  const ESTADO = {
    suspeita: { txt: 'Suspeita', icone: 'shield-alert', cls: 'err' },
    revisar: { txt: 'A revisar', icone: 'eye', cls: 'warn' },
    aprovada: { txt: 'Aprovada', icone: 'circle-check', cls: 'ok' },
  };
  const sinalIc = (s) => (/raio/i.test(s) ? 'map-pin' : /curta/i.test(s) ? 'clock' : /foto/i.test(s) ? 'copy' : 'triangle-alert');

  const cartaoVisita = (l, i) => {
    const e = ESTADO[l.estado];
    const sinais = l.sinais.length
      ? l.sinais.map((s) => chip('out', sinalIc(s), s)).join('')
      : `<span class="b-sem">${ic('circle-check')}Sem sinais</span>`;
    const acoes =
      l.estado === 'aprovada'
        ? `<button type="button" class="b-btn b-btn--md b-btn--ghost">${ic('eye')}Revisar</button>`
        : l.estado === 'suspeita'
          ? `<button type="button" class="b-btn b-btn--md b-btn--ghost">${ic('check')}Aprovar</button><button type="button" class="b-btn b-btn--md b-btn--blue">${ic('eye')}Revisar</button>`
          : `<button type="button" class="b-btn b-btn--md b-btn--blue">${ic('check')}Aprovar</button><button type="button" class="b-btn b-btn--md b-btn--ghost">${ic('eye')}Revisar</button>`;
    return `<li class="b-rv">
      <span class="b-rv-ph" role="img" aria-label="Miniatura da foto de fachada (ilustrativa)">${fachada(i)}</span>
      <div class="b-rv-who"><b class="b-ell">${l.promotor}</b><span class="b-ell">${l.pdv} · ${l.clifor}</span></div>
      <div class="b-rv-when"><b class="b-ell">${l.regiao}</b><span class="b-num">${l.quando}</span></div>
      <div class="b-nota${l.nota < 6 ? ' b-nota--baixa' : ''}" aria-label="Nota ${nota(l.nota)}">${nota(l.nota)}</div>
      <div class="b-sinais">${sinais}</div>
      ${chip(e.cls, e.icone, e.txt)}
      <div class="b-rv-acts">${acoes}</div>
    </li>`;
  };

  const grupoVisitas = (estado, titulo, icone, linhas, total, offset) =>
    linhas.length
      ? `<section class="b-grp b-grp--${estado}" aria-label="${titulo}">
        <div class="b-grp-rail">${ic(icone)}<div><b>${titulo}</b><span class="b-num">${linhas.length} de ${total}</span></div></div>
        <ul class="b-rvs">${linhas.map((l, i) => cartaoVisita(l, offset + i)).join('')}</ul>
      </section>`
      : '';

  const kpi = (cls, icone, numero, rotulo, dica) =>
    `<article class="b-kpi b-kpi--${cls}"><span class="b-kpi-ic">${ICONS[icone] ? ic(icone) : `<b class="b-kpi-let">${icone}</b>`}</span><span class="b-kpi-n">${numero}</span><div class="b-kpi-l"><b>${rotulo}</b><span>${dica}</span></div></article>`;

  // ---------- PAINEL: atraso ----------
  const MAX_DIAS = 40;
  const linhaAtraso = (l) => {
    const crit = l.dias >= 30;
    const pct = Math.min(100, Math.round((l.dias / MAX_DIAS) * 100));
    return `<li class="b-ad">
      ${classe(l.classe)}
      <div class="b-ad-pdv"><b class="b-ell">${l.pdv}</b><span class="b-num">Clifor ${l.clifor}</span></div>
      <span class="b-ad-t">${l.frequencia}</span>
      <span class="b-ad-t b-num">${l.ultima}</span>
      <div class="b-ad-bar">
        <div class="b-trk${crit ? ' b-trk--crit' : ''}" role="img" aria-label="${l.dias} dias de atraso"><i style="width:${pct}%"></i></div>
        <div class="b-days${crit ? ' b-days--crit' : ''}"><b>${crit ? ic('triangle-alert') : ''}${l.dias} dias</b>${crit ? '<small>30 dias ou mais</small>' : ''}</div>
      </div>
      <span class="b-ad-t b-ell">${l.regiao}</span>
      <span class="b-ad-t b-ell">${l.promotor}</span>
      <button type="button" class="b-btn b-btn--md b-btn--ghost">${ic('route')}Ver rota</button>
    </li>`;
  };

  // ---------- PORTAL ----------
  const JUSTIFICATIVA =
    'Apresentar o novo molho de tomate aos clientes no sábado, no corredor de molhos, com ponto de prova ao lado da gôndola.';

  window.Variants.b = {
    nome: 'Operacional viva',
    resumo: 'Cartões grandes, próximo passo óbvio e botão principal sempre na zona do polegar: azul vivo para estrutura, laranja só para a ação.',
    render: {
      appRota(d) {
        const r = d.rota;
        const feitas = r.filter((p) => p.estado === 'concluida');
                const foco = r.find((p) => p.estado === 'andamento') || r.find((p) => p.estado === 'pendente');
        const seguintes = r.filter((p) => p !== foco && p.estado !== 'concluida');
        const circ = 2 * Math.PI * 32;
        const dash = (feitas.length / r.length) * circ;
        const v = d.visita;
        const noPasso = foco.clifor === v.clifor;
        const fila = d.sync.itens.length;
        const acao = foco.estado === 'andamento' ? 'Continuar visita' : 'Iniciar visita';
        return `<div class="b-app">
          <header class="b-hero">
            <div class="b-hero-top"><span class="b-hero-brand">${marca()}${d.produto}</span><span class="b-hero-date">${ic('calendar', 'b-ic--sm')}${d.dia.semana}, ${d.dia.data}</span></div>
            <div>
              <h1 class="b-hero-hi">Bom dia, ${primeiroNome(d.promotor.nome)}</h1>
              <p class="b-hero-who">${d.promotor.nome} · ${d.promotor.regiao}</p>
              <p class="b-hero-prog b-num">${feitas.length} de ${r.length} concluídas</p>
            </div>
            <div class="b-ring" role="img" aria-label="${feitas.length} de ${r.length} paradas concluídas">
              <svg viewBox="0 0 76 76" aria-hidden="true"><circle class="b-ring-t" cx="38" cy="38" r="32"/><circle class="b-ring-v" cx="38" cy="38" r="32" stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}"/></svg>
              <span class="b-ring-n">${feitas.length}/${r.length}</span>
            </div>
          </header>
          <div class="b-scroll">
            ${d.sync.online ? '' : `<div class="b-notice" role="status">${ic('wifi-off')}<span>Sem internet · <span class="b-num">${fila}</span> aguardando envio</span>${ic('chevron-right')}</div>`}
            <section class="b-focus" aria-label="Próxima parada">
              <div class="b-focus-top">${chip('solid', foco.estado === 'andamento' ? 'play' : 'navigation', foco.estado === 'andamento' ? 'Em andamento' : 'Próxima parada')}${classe(foco.classe, true)}</div>
              <h2 class="b-focus-name">${foco.pdv}</h2>
              <p class="b-focus-sub">Clifor ${foco.clifor} · ${foco.bairro}</p>
              <div class="b-facts">
                <div class="b-fact"><small>Janela</small><b>${foco.janela}</b></div>
                <div class="b-fact"><small>Distância</small><b>${foco.dist}</b></div>
                <div class="b-fact"><small>${noPasso ? 'Passo' : 'Parada'}</small><b>${noPasso ? `${v.passo} de ${v.passos.length}` : `${r.indexOf(foco) + 1} de ${r.length}`}</b></div>
              </div>
            </section>
            <ul class="b-queue">${seguintes.map(paradaCompacta).join('')}${feitas.map(paradaCompacta).join('')}</ul>
          </div>
          <div class="b-dock">
            <button type="button" class="b-btn b-btn--primary b-btn--xl">${acao}${ic('arrow-right')}</button>
            ${pilula('rota', d)}
          </div>
        </div>`;
      },

      appVisita(d) {
        const v = d.visita;
        const marcados = v.checklist.filter((c) => c.ok).length;
        const passos = v.passos
          .map((nome, i) => {
            const n = i + 1;
            const st = n < v.passo ? 'is-done' : n === v.passo ? 'is-now' : '';
            return `<li class="${st}"${n === v.passo ? ' aria-current="step"' : ''}><span class="b-step-c">${n < v.passo ? ic('check') : n}</span><span>${nome}</span></li>`;
          })
          .join('');
        const itens = v.checklist
          .map((c) => `<li><label class="b-chk"><span class="b-chk-t">${c.texto}</span>
              <input type="checkbox" role="switch"${c.ok ? ' checked' : ''}>
              <span class="b-sw" aria-hidden="true"><span class="b-sw-on">Sim</span><span class="b-sw-off">Não</span>
                <span class="b-sw-knob">${ic('check', 'b-ic-ck')}${ic('x', 'b-ic-x')}</span></span>
            </label></li>`)
          .join('');
        const visor = `<svg class="b-cam-ui" viewBox="0 0 338 216" preserveAspectRatio="none" aria-hidden="true">
            <path class="b-cam-line" d="M113 0V216M225 0V216M0 72H338M0 144H338"/>
            <path class="b-cam-shade" d="M20 76V50H46M318 76V50H292M20 142V168H46M318 142V168H292"/>
            <path class="b-cam-br" d="M20 76V50H46M318 76V50H292M20 142V168H46M318 142V168H292"/>
            <rect class="b-cam-line" x="139" y="73" width="60" height="60" rx="6" style="stroke-opacity:.9;stroke-width:2.5"/>
          </svg>`;
        return `<div class="b-app">
          <header class="b-top">
            <button type="button" class="b-back" aria-label="Voltar para a rota">${ic('chevron-left')}</button>
            <div class="b-top-t"><h1 class="b-ell">${v.pdv}</h1><p class="b-num">Clifor ${v.clifor} · Passo ${v.passo} de ${v.passos.length}</p></div>
          </header>
          <div class="b-scroll">
            <ol class="b-steps" aria-label="Passos da visita">${passos}</ol>
            <figure class="b-cam" aria-label="Visor da câmera: foto de fachada">
              ${fachada(1, 'xMidYMin slice')}${visor}
              <span class="b-cam-tag">${ic('camera')}Foto de fachada</span>
              <span class="b-cam-ok">${chip('warn', 'clock', 'Falta a foto')}</span>
              <button type="button" class="b-btn b-btn--blue b-cam-btn">${ic('camera')}Fotografar fachada</button>
            </figure>
            <div class="b-chk-h"><h2>Checklist</h2><span class="b-num">${marcados} de ${v.checklist.length} marcados</span></div>
            <ul class="b-chks">${itens}</ul>
          </div>
          <div class="b-dock">
            <button type="button" class="b-btn b-btn--primary b-btn--xl">Registrar visita${ic('arrow-right')}</button>
          </div>
        </div>`;
      },

      appSync(d) {
        const s = d.sync;
        const ESTADO_Q = {
          esperando: { cls: 'neutral', icone: 'hourglass', txt: 'Esperando', extra: '' },
          enviando: { cls: 'info', icone: 'refresh-cw', txt: 'Enviando', extra: 'b-spin' },
          erro: { cls: 'err', icone: 'circle-alert', txt: 'Erro', extra: '' },
        };
        const itens = s.itens
          .map((i) => {
            const e = ESTADO_Q[i.estado];
            return `<li class="b-q b-q--${i.estado}">
              <div class="b-q-top"><span class="b-q-type">${ic(i.tipo === 'Foto' ? 'camera' : 'clipboard-list')}${i.tipo}</span>${chip(e.cls, e.icone, e.txt, e.extra)}</div>
              <strong>${i.alvo}</strong>
              <span class="b-q-d b-num">${i.detalhe} · ${i.quando}</span>
            </li>`;
          })
          .join('');
        return `<div class="b-app">
          <header class="b-top b-top--big"><div class="b-top-t"><h1>Sincronia</h1></div></header>
          <div class="b-scroll">
            ${s.online ? '' : `<div class="b-off" role="status">${ic('wifi-off', 'b-ic--lg')}<div><h2>Sem internet</h2><p>Salvo no celular. Envia ao voltar.</p></div></div>`}
            <div class="b-cnt">
              <span class="b-cnt-n">${s.itens.length}</span>
              <div class="b-cnt-t"><b>itens aguardando envio</b></div>
            </div>
            <ul class="b-queue">${itens}</ul>
          </div>
          <div class="b-dock">
            <button type="button" class="b-btn b-btn--primary b-btn--xl">${ic('refresh-cw')}Tentar enviar agora</button>
            ${pilula('sync', d)}
          </div>
        </div>`;
      },

      painelRevisar(d) {
        const c = d.revisar.contagem;
        const por = (e) => d.revisar.linhas.filter((l) => l.estado === e);
        const sus = por('suspeita');
        const rev = por('revisar');
        const apr = por('aprovada');
        return `<div class="b-pan">
          ${painelNav('revisar', d)}
          <div class="b-pb">
            <div class="b-ph">
              <div class="b-ph-t"><h1>Visitas a revisar</h1><p>${d.dia.extenso}</p></div>
              <div class="b-fils">${filtro('Período', '06 a 07 dez')}${filtro('Região', 'Todas')}${filtro('Promotor', 'Todos')}${busca()}
                <button type="button" class="b-btn b-btn--md b-btn--primary" style="height:44px">${ic('play', 'b-ic--sm')}Começar revisão</button></div>
            </div>
            <div class="b-kpis">
              ${kpi('sus', 'shield-alert', c.suspeita, 'Suspeitas', 'revisar primeiro')}
              ${kpi('rev', 'eye', c.revisar, 'A revisar', 'aguardando decisão')}
              ${kpi('ok', 'circle-check', c.aprovadas, 'Aprovadas', 'já liberadas')}
            </div>
            <div class="b-queue-p">
              ${grupoVisitas('suspeita', 'Suspeitas', 'shield-alert', sus, c.suspeita, 0)}
              ${grupoVisitas('revisar', 'A revisar', 'eye', rev, c.revisar, sus.length)}
              ${grupoVisitas('aprovada', 'Aprovadas', 'circle-check', apr, c.aprovadas, sus.length + rev.length)}
            </div>
          </div>
        </div>`;
      },

      painelAtraso(d) {
        const r = d.atraso.resumo;
        const grupo = (cl, total) => {
          const ls = d.atraso.linhas.filter((l) => l.classe === cl);
          return ls.length
            ? `<div class="b-adg">${classe(cl)}Classe ${cl}<span class="b-adg-n b-num">${total} em atraso · mostrando ${ls.length}</span></div>
               <ul class="b-adl">${ls.map(linhaAtraso).join('')}</ul>`
            : '';
        };
        return `<div class="b-pan">
          ${painelNav('atraso', d)}
          <div class="b-pb">
            <div class="b-ph">
              <div class="b-ph-t"><h1>PDVs em atraso</h1><p>Fora da frequência esperada de visita</p></div>
              <div class="b-fils">${filtro('Classe', 'A, B e C')}${filtro('Região', 'Todas')}${filtro('Promotor', 'Todos')}${busca()}</div>
            </div>
            <div class="b-kpis b-kpis--4">
              ${kpi('rev', 'clock', r.emAtraso, 'Em atraso', 'PDVs fora da frequência')}
              ${kpi('neu', 'A', r.classeA, 'Classe A', 'em atraso')}
              ${kpi('neu', 'B', r.classeB, 'Classe B', 'em atraso')}
              ${kpi('neu', 'C', r.classeC, 'Classe C', 'em atraso')}
            </div>
            <div class="b-adl">
              <div class="b-ad-head" aria-hidden="true"><span></span><span>PDV</span><span>Frequência</span><span>Última</span><span>Dias de atraso (marca = 30 dias)</span><span>Região</span><span>Promotor</span><span></span></div>
              ${grupo('A', r.classeA)}${grupo('B', r.classeB)}${grupo('C', r.classeC)}
            </div>
          </div>
        </div>`;
      },

      portal(d) {
        const ex = d.portal.exemplo;
        const lim = d.portal.limites;
        const pdvSel = d.portal.pdvs[2];
        const opcoes = d.portal.pdvs.map((p) => `<option${p === pdvSel ? ' selected' : ''}>${p}</option>`).join('');
        const tamJust = JUSTIFICATIVA.length;
        const okMin = tamJust >= lim.justificativaMin;
        const etapas = [
          ['Quem', 'is-done', ic('check')],
          ['Pedido', 'is-now', '2'],
          ['Revisão', '', '3'],
        ];
        return `<div class="b-po-wrap"><div class="b-po">
          <header class="b-po-head"><span class="b-po-brand">${marca()}${d.produto}</span>${chip('neutral', 'map-pin', `Empresa: ${d.empresa}`)}</header>
          <div><h1 class="b-po-title">Pedir Degustação</h1><p class="b-po-lead">Preencha o pedido para a ${d.empresa}. Um PDV por pedido.</p></div>
          <ol class="b-wiz" aria-label="Etapas do pedido">${etapas
            .map(([nome, st, conteudo], i) => `<li class="${st}"${st === 'is-now' ? ' aria-current="step"' : ''}><span class="b-step-c">${conteudo}</span><span>${nome}</span><small>Etapa ${i + 1} de 3</small></li>`)
            .join('')}</ol>
          <div class="b-po-grid">
            <div class="b-po-form">
              <div class="b-po-done"><span class="b-step-c">${ic('check')}</span><div><small>1 · Quem</small><b class="b-ell">${ex.nome}</b></div><button type="button" class="b-linkbtn">Editar</button></div>
              <section class="b-card" aria-label="Etapa 2: Pedido">
                <div class="b-card-h"><span class="b-step-c">2</span><h2>Pedido</h2></div>
                <label class="b-fld"><span class="b-fld-l">PDV<em>um por pedido</em></span>
                  <span class="b-selw"><select class="b-sel">${opcoes}</select>${ic('chevron-down')}</span></label>
                <label class="b-fld"><span class="b-fld-l">Data da Degustação</span>
                  <input class="b-in b-num" type="date" value="${ex.data}">
                  <span class="b-hint"><span>${diaSemana(ex.data)}, ${fmtData(ex.data)}</span></span></label>
                <label class="b-fld"><span class="b-fld-l">Produto ou evento</span>
                  <input class="b-in" type="text" maxlength="${lim.produto}" value="${ex.produto}">
                  <span class="b-hint"><span></span><span class="b-num">${ex.produto.length}/${lim.produto}</span></span></label>
                <label class="b-fld"><span class="b-fld-l">Justificativa<em>mínimo ${lim.justificativaMin}</em></span>
                  <textarea class="b-ta" maxlength="${lim.justificativaMax}">${JUSTIFICATIVA}</textarea>
                  <span class="b-hint">${okMin ? `<span class="b-ok">${ic('check')}Mínimo atingido</span>` : '<span>Faltam caracteres</span>'}<span class="b-num">${tamJust}/${lim.justificativaMax}</span></span></label>
                <div class="b-fld"><span class="b-fld-l">Anexo em PDF<em>opcional</em></span>
                  <div class="b-file">${ic('file-text')}<div>Nenhum arquivo escolhido<small>PDF de até ${lim.anexoMb} MB</small></div><button type="button" class="b-btn b-btn--md b-btn--ghost">${ic('paperclip', 'b-ic--sm')}Escolher</button></div></div>
                <div class="b-fld"><span class="b-fld-l">Verificação de segurança</span>
                  <div class="b-cap"><span class="b-cap-box"></span><b>Não sou um robô</b><small>${ic('shield-check')}Verificação<br>de segurança</small></div></div>
              </section>
            </div>
            <aside class="b-po-sum"><div class="b-sum" aria-label="Resumo do pedido">
              <h2>Resumo do pedido</h2>
              <dl>
                <div><dt>Empresa</dt><dd>${d.empresa}</dd></div>
                <div><dt>Quem pede</dt><dd>${ex.nome}</dd></div>
                <div><dt>PDV</dt><dd>${pdvSel}</dd></div>
                <div><dt>Data</dt><dd class="b-num">${fmtData(ex.data)}</dd></div>
                <div><dt>Produto ou evento</dt><dd>${ex.produto}</dd></div>
              </dl>
              <p>Na etapa 3 você confere tudo e toca em Enviar pedido.</p>
            </div></aside>
            <div class="b-po-act">
              <div class="b-po-act-row"><button type="button" class="b-btn b-btn--ghost">${ic('arrow-left')}Voltar</button><button type="button" class="b-btn b-btn--primary">Continuar${ic('arrow-right')}</button></div>
              <button type="button" class="b-linkbtn">Já tenho um código de acompanhamento</button>
            </div>
          </div>
        </div></div>`;
      },
    },
  };
})();
