// PROTÓTIPO DESCARTÁVEL · Direção A · Sóbria corporativa (paradigma "lista e tabela").
// Gera HTML a partir de window.PDV_DATA. Estilos em a.css (tudo sob .v-a).
(() => {
  // ---------- ícones (estilo Lucide: viewBox 24, só traço, largura única de 2) ----------
  const ICONS = {
    'circle-check': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    'circle-play': '<circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/>',
    'circle-alert': '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    'wifi-off': '<path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/>',
    wifi: '<path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.859a10 10 0 0 1 14 0"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/>',
    route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
    'clipboard-list': '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
    'clipboard-check': '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    'refresh-cw': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    'user-x': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="17" x2="22" y1="8" y2="13"/><line x1="22" x2="17" y1="8" y2="13"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    square: '<rect width="18" height="18" x="3" y="3" rx="2"/>',
    'square-check': '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="m9 12 2 2 4-4"/>',
    hourglass: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
    eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    'shield-alert': '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
    'shield-check': '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    'triangle-alert': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    utensils: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
    chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    building: '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>',
    layers: '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
    paperclip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
  };

  const ico = (name, cls = '') =>
    `<svg class="a-i ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

  // Marca-símbolo provisória: pino geométrico (preenchido, não é ícone de traço).
  const MARK =
    '<svg class="a-mark" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="var(--a-mark-bg)"/>' +
    '<path d="M12 4.5a5.5 5.5 0 0 1 5.5 5.5c0 3.6-5.5 9.5-5.5 9.5S6.5 13.6 6.5 10A5.5 5.5 0 0 1 12 4.5Z" fill="var(--a-mark-fg)"/>' +
    '<circle cx="12" cy="10" r="2" fill="var(--a-mark-bg)"/></svg>';

  // ---------- utilitários ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const each = (arr, fn) => arr.map(fn).join('');
  const nota = (n) => n.toFixed(1).replace('.', ',');
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const dataBR = (iso) => iso.split('-').reverse().join('/');
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

  // ---------- peças do app ----------
  const syncPill = (d) => {
    const n = d.sync.itens.length;
    if (!d.sync.online) return `<span class="a-sync a-warn">${ico('wifi-off', 'a-i-s')}Sem internet</span>`;
    if (n > 0) return `<span class="a-sync a-info">${ico('upload', 'a-i-s')}Enviando</span>`;
    return `<span class="a-sync a-ok">${ico('circle-check', 'a-i-s')}Tudo enviado</span>`;
  };

  const appbar = (titulo, d, voltar) =>
    `<header class="a-appbar a-on-navy${voltar ? ' has-back' : ''}">` +
    (voltar ? `<button type="button" class="a-back" aria-label="Voltar">${ico('chevron-left', 'a-i-l')}</button>` : MARK) +
    `<h1 class="a-appbar-t">${titulo}</h1>${syncPill(d)}</header>`;

  const TABS = [['Rota', 'route'], ['Visitas', 'clipboard-list'], ['Sincronia', 'refresh-cw'], ['Perfil', 'user']];
  const tabs = (ativa, d) =>
    `<nav class="a-tabs" aria-label="Navegação principal">${each(TABS, ([nome, icone]) => {
      const n = d.sync.itens.length;
      const badge = nome === 'Sincronia' && n ? `<span class="a-tab-n">${n}</span>` : '';
      return `<button type="button" class="a-tab${nome === ativa ? ' is-on' : ''}"${nome === ativa ? ' aria-current="page"' : ''}>` +
        `<span class="a-tab-i">${ico(icone, 'a-i-l')}${badge}</span>${nome}</button>`;
    })}</nav>`;

  const EST_ROTA = {
    concluida: { t: 'Concluída', i: 'circle-check', c: 't-ok' },
    andamento: { t: 'Em andamento', i: 'circle-play', c: 't-info' },
    pendente: { t: 'Pendente', i: 'clock', c: 't-2' },
  };

  const rotaRow = (p) => {
    const e = EST_ROTA[p.estado];
    const direita = p.estado === 'concluida' ? `Nota ${nota(p.nota)}` : p.dist;
    return `<div class="a-row${p.estado === 'andamento' ? ' is-now' : ''}">
      <span class="${e.c}">${ico(e.i, 'a-i-l')}</span>
      <div class="a-row-m">
        <div class="a-row-1">${esc(p.pdv)}</div>
        <div class="a-row-2"><span class="a-st-t ${e.c}">${e.t}</span> · Classe ${p.classe}</div>
      </div>
      <div class="a-row-r"><b>${p.janela}</b><span>${direita}</span></div>
    </div>`;
  };

  const segmentos = (rota) =>
    each(rota, (p) =>
      p.estado === 'concluida' ? '<i class="a-seg is-ok"></i>' :
      p.estado === 'andamento' ? '<i class="a-seg is-now"><b></b></i>' : '<i class="a-seg"></i>');

  // ---------- 1. App · Rota ----------
  function appRota(d) {
    const r = d.rota;
    const feitas = r.filter((p) => p.estado === 'concluida').length;
    const andamento = r.filter((p) => p.estado === 'andamento').length;
    const fila = d.sync.itens.length;
    const atual = r.find((p) => p.estado === 'andamento');
    const aviso = fila
      ? `<button type="button" class="a-notice" role="status">
          ${ico(d.sync.online ? 'upload' : 'wifi-off', 'a-i-l')}
          <span class="a-notice-t"><b>${plural(fila, 'item aguardando', 'itens aguardando')} sincronização</b>${d.sync.online ? 'Enviando agora.' : 'Sem internet. Envio ao reconectar.'}</span>
          ${ico('chevron-right')}
        </button>`
      : '';
    return `<div class="a-app">
      ${appbar('Rota de hoje', d)}
      <div class="a-scroll">
        <section class="a-head">
          <p class="a-head-d">${cap(d.dia.extenso)}</p>
          <p class="a-head-n">${esc(d.promotor.nome)}</p>
          <div class="a-prog"><b class="a-num">${feitas} de ${r.length} concluídas</b><span>${andamento} em andamento</span></div>
          <div class="a-segs" role="img" aria-label="${feitas} de ${r.length} paradas concluídas">${segmentos(r)}</div>
        </section>
        ${aviso}
        <div class="a-sec"><span>Paradas do dia</span><span>Horário · distância</span></div>
        <div class="a-list">${each(r, rotaRow)}</div>
      </div>
      ${atual ? `<div class="a-cta"><button type="button" class="a-btn a-btn-primary a-btn-block">Continuar visita${ico('arrow-right')}</button></div>` : ''}
      ${tabs('Rota', d)}
    </div>`;
  }

  // ---------- 2. App · Visita ----------
  const fachadaSvg = () => {
    const listras = Array.from({ length: 10 }, (_, i) => `<rect x="${44 + i * 25}" y="44" width="25" height="14" fill="${i % 2 ? '#C7D6F5' : '#8FADE3'}"/>`).join('');
    return `<svg viewBox="0 0 338 128" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <rect width="338" height="128" fill="#223357"/>
      <rect y="104" width="338" height="24" fill="#2C3C5E"/>
      <rect x="44" y="28" width="250" height="76" fill="#3A4C73"/>
      <rect x="44" y="28" width="250" height="14" fill="#5D7AB0"/>
      ${listras}
      <rect x="60" y="68" width="70" height="36" rx="2" fill="#5C759F"/>
      <rect x="208" y="68" width="70" height="36" rx="2" fill="#5C759F"/>
      <rect x="150" y="66" width="38" height="38" fill="#1B2740"/>
      <circle cx="181" cy="86" r="2" fill="#C7D6F5"/>
      <g fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".92">
        <path d="M14 34V16a2 2 0 0 1 2-2h18"/><path d="M324 34V16a2 2 0 0 0-2-2h-18"/>
        <path d="M14 94v18a2 2 0 0 0 2 2h18"/><path d="M324 94v18a2 2 0 0 1-2 2h-18"/>
      </g>
      <g fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" opacity=".7">
        <path d="M169 56v16"/><path d="M161 64h16"/>
      </g>
    </svg>`;
  };

  function appVisita(d) {
    const v = d.visita;
    const rt = d.rota.find((p) => p.clifor === v.clifor);
    const feitos = v.checklist.filter((i) => i.ok).length;
    const passos = each(v.passos, (nome, i) => {
      const n = i + 1;
      const cls = n < v.passo ? 'is-done' : n === v.passo ? 'is-now' : '';
      const estado = n < v.passo ? 'concluído' : n === v.passo ? 'passo atual' : 'a fazer';
      return `<li class="a-step ${cls}"${n === v.passo ? ' aria-current="step"' : ''}>
        <span class="a-dot">${n < v.passo ? ico('check') : n}</span>${esc(nome)}<span class="a-sr"> (${estado})</span></li>`;
    });
    const itens = each(v.checklist, (i) =>
      `<div class="a-chk-w"><button type="button" class="a-chk${i.ok ? ' is-on' : ''}" role="checkbox" aria-checked="${i.ok}">
        ${ico(i.ok ? 'square-check' : 'square', 'a-i-l')}
        <span class="a-chk-t">${esc(i.texto)}</span>
        <span class="a-chk-s ${i.ok ? 't-ok' : 't-warn'}">${i.ok ? 'Ok' : 'Pendente'}</span>
      </button></div>`);
    return `<div class="a-app">
      ${appbar('Visita', d, true)}
      <div class="a-scroll">
        <section class="a-head">
          <p class="a-head-n">${esc(v.pdv)}</p>
          <p class="a-head-d a-num">Clifor ${v.clifor}${rt ? ` · Classe ${rt.classe} · ${esc(rt.bairro)}` : ''}</p>
        </section>
        <ol class="a-steps" aria-label="Passos da visita">${passos}</ol>
        <section class="a-photo">
          <div class="a-sec"><span>Foto de fachada</span><span>Obrigatória</span></div>
          <div class="a-vf" role="img" aria-label="Visor da câmera com a fachada de uma loja enquadrada">
            ${fachadaSvg()}<span class="a-vf-hint">Enquadre a fachada inteira</span>
          </div>
          <button type="button" class="a-btn a-btn-secondary a-btn-block">${ico('camera')}Fotografar fachada</button>
        </section>
        <div class="a-sec"><span>Checklist</span><span class="a-num">${feitos} de ${v.checklist.length} ok</span></div>
        <div class="a-chks">${itens}</div>
      </div>
      <div class="a-cta"><button type="button" class="a-btn a-btn-primary a-btn-block">${ico('clipboard-check')}Registrar visita</button></div>
      ${tabs('Visitas', d)}
    </div>`;
  }

  // ---------- 3. App · Sincronia ----------
  const EST_SYNC = {
    esperando: { t: 'Esperando', i: 'hourglass', c: 't-2', a: '' },
    enviando: { t: 'Enviando', i: 'upload', c: 't-info', a: ' a-nudge' },
    erro: { t: 'Erro', i: 'circle-alert', c: 't-err', a: '' },
  };

  function appSync(d) {
    const it = d.sync.itens;
    const conta = (e) => it.filter((x) => x.estado === e).length;
    const partes = [
      conta('enviando') ? `${conta('enviando')} enviando` : '',
      conta('esperando') ? `${conta('esperando')} esperando` : '',
      conta('erro') ? `${conta('erro')} com erro` : '',
    ].filter(Boolean).join(' · ');
    const linhas = each(it, (x) => {
      const e = EST_SYNC[x.estado];
      return `<div class="a-row${x.estado === 'erro' ? ' is-err' : ''}">
        <span class="${e.c}">${ico(e.i, 'a-i-l' + e.a)}</span>
        <div class="a-row-m">
          <div class="a-row-1">${esc(x.alvo)}</div>
          <div class="a-row-2">${esc(x.tipo)} · ${esc(x.detalhe)}</div>
        </div>
        <div class="a-row-r"><b>${esc(x.quando)}</b><span class="a-st-t ${e.c}">${e.t}</span></div>
      </div>`;
    });
    const faixa = d.sync.online
      ? `<div class="a-offline a-online" role="status">${ico('wifi', 'a-i-l')}<div><b>Conectado</b><span>Os itens da fila seguem automaticamente.</span></div></div>`
      : `<div class="a-offline" role="status">${ico('wifi-off', 'a-i-l')}<div><b>Sem internet</b><span>Seus registros ficam salvos neste aparelho e seguem sozinhos quando a conexão voltar.</span></div></div>`;
    return `<div class="a-app">
      ${appbar('Sincronia', d)}
      <div class="a-scroll">
        ${faixa}
        <section class="a-count">
          <span class="a-count-n">${it.length}</span>
          <div class="a-count-t"><b>${it.length === 1 ? 'item aguardando envio' : 'itens aguardando envio'}</b><span>${partes}</span></div>
        </section>
        <div class="a-sec"><span>Fila de envio</span><span>Hora · estado</span></div>
        <div class="a-list">${linhas}</div>
      </div>
      <div class="a-cta"><button type="button" class="a-btn a-btn-primary a-btn-block">${ico('refresh-cw')}Tentar enviar agora</button></div>
      ${tabs('Sincronia', d)}
    </div>`;
  }

  // ---------- peças do painel ----------
  const NAV = [
    ['Visitas a revisar', 'clipboard-check'],
    ['PDVs em atraso', 'clock'],
    ['Degustações', 'utensils'],
    ['Rotas', 'route'],
    ['Relatórios', 'chart'],
  ];

  const side = (ativa, d) => {
    const contagem = { 'Visitas a revisar': d.revisar.contagem.revisar, 'PDVs em atraso': d.atraso.resumo.emAtraso };
    return `<aside class="a-side a-on-navy">
      <div class="a-brand">${MARK}<span>${esc(d.produto)}</span></div>
      <nav class="a-nav" aria-label="Painel">${each(NAV, ([nome, icone]) =>
        `<button type="button" class="a-nav-i${nome === ativa ? ' is-on' : ''}"${nome === ativa ? ' aria-current="page"' : ''}>
          ${ico(icone)}<span>${nome}</span>${contagem[nome] ? `<span class="a-nav-n">${contagem[nome]}</span>` : ''}</button>`)}
      </nav>
      <div class="a-who"><span class="a-av" aria-hidden="true">SV</span><div><b>Supervisão</b><span>${esc(d.promotor.regiao)}</span></div></div>
    </aside>`;
  };

  const titulo = (h, sub, d) =>
    `<div class="a-main-h"><div><h1>${h}</h1><p>${sub}</p></div>
      <span class="a-emp">${ico('building', 'a-i-s')}Empresa <b>${esc(d.empresa)}</b></span></div>`;

  const kpi = (rotulo, valor, icone, cls) =>
    `<div class="a-kpi"><span class="a-kpi-i ${cls}">${icone}</span><div><span class="a-kpi-l">${rotulo}</span><span class="a-kpi-v">${valor}</span></div></div>`;
  const kpiClasse = (l) => `<b class="a-cls a-cls-${l.toLowerCase()}" style="width:36px;height:36px;font-size:16px">${l}</b>`;

  const fsel = (rotulo, valor, icone) =>
    `<button type="button" class="a-fsel">${icone ? ico(icone, 'a-i-s') : ''}<span class="a-fsel-l">${rotulo}:</span><span class="a-fsel-v">${valor}</span>${ico('chevron-down', 'a-i-s')}</button>`;
  const busca = (ph) =>
    `<label class="a-fsearch"><span class="a-sr">Buscar</span>${ico('search')}<input type="search" placeholder="${ph}"></label>`;

  const CHIP_REV = {
    revisar: { t: 'A revisar', i: 'eye', c: 'a-info' },
    suspeita: { t: 'Suspeita', i: 'shield-alert', c: 'a-err' },
    aprovada: { t: 'Aprovada', i: 'circle-check', c: 'a-ok' },
  };

  const linhaRevisar = (l) => {
    const e = CHIP_REV[l.estado];
    const sinais = l.sinais.length
      ? each(l.sinais, (s) => `<span class="a-sig">${ico('flag', 'a-i-s')}${esc(s)}</span>`)
      : '<span class="t-2">Nenhum</span>';
    return `<tr class="${l.estado === 'suspeita' ? 'is-sus' : ''}">
      <td><span class="a-c1">${esc(l.promotor)}</span></td>
      <td><span class="a-c1">${esc(l.pdv)}</span><span class="a-c2">Clifor ${l.clifor}</span></td>
      <td>${esc(l.regiao)}</td>
      <td class="a-num">${esc(l.quando)}</td>
      <td class="is-r"><span class="a-nota a-num">${nota(l.nota)}</span></td>
      <td>${sinais}</td>
      <td><span class="a-chip ${e.c}">${ico(e.i, 'a-i-s')}${e.t}</span></td>
      <td><button type="button" class="a-btn a-btn-secondary a-btn-sm">Revisar</button></td>
    </tr>`;
  };

  const colgroup = (larguras) => `<colgroup>${each(larguras, (w) => `<col style="width:${w}%">`)}</colgroup>`;

  // ---------- 4. Painel · Visitas a revisar ----------
  function painelRevisar(d) {
    const c = d.revisar.contagem;
    const total = c.revisar + c.suspeita + c.aprovadas;
    return `<div class="a-panel">
      ${side('Visitas a revisar', d)}
      <main class="a-main">
        ${titulo('Visitas a revisar', `${cap(d.dia.extenso)} · fila de revisão do Supervisor`, d)}
        <section class="a-kpis" aria-label="Indicadores">
          ${kpi('A revisar', c.revisar, ico('eye'), 'a-info')}
          ${kpi('Suspeitas', c.suspeita, ico('shield-alert'), 'a-err')}
          ${kpi('Aprovadas', c.aprovadas, ico('circle-check'), 'a-ok')}
          ${kpi('Total na lista', total, ico('layers'), 'a-info')}
        </section>
        <div class="a-filters">
          ${fsel('Período', '06/12 a 07/12', 'calendar')}
          ${fsel('Região', 'Todas')}
          ${fsel('Estado', 'Todos')}
          ${busca('Buscar promotor, PDV ou Clifor')}
          <span class="a-fcount">${d.revisar.linhas.length} de ${total}</span>
        </div>
        <div class="a-tw">
          <table class="a-t">
            ${colgroup([13, 21, 11, 11, 5, 17, 12, 10])}
            <thead><tr>
              <th>Promotor</th><th>PDV · Clifor</th><th>Região</th><th>Quando</th><th class="is-r">Nota</th><th>Sinais</th><th>Estado</th><th><span class="a-sr">Ação</span></th>
            </tr></thead>
            <tbody>${each(d.revisar.linhas, linhaRevisar)}</tbody>
          </table>
        </div>
        <div class="a-foot">
          <span>Mostrando ${d.revisar.linhas.length} de ${total} visitas, mais recentes primeiro</span>
          <span>${ico('shield-alert', 'a-i-s')}Barra vermelha à esquerda: visita com sinais de suspeita</span>
        </div>
      </main>
    </div>`;
  }

  // ---------- 5. Painel · PDVs em atraso ----------
  const diasCell = (dias) =>
    dias >= 30
      ? `<span class="a-chip a-err">${ico('triangle-alert', 'a-i-s')}${dias} dias</span><span class="a-dias-crit">Crítico</span>`
      : `<span class="a-dias">${ico('clock', 'a-i-s')}${dias} dias</span>`;

  const linhaAtraso = (l) => `<tr>
      <td><span class="a-c1">${esc(l.pdv)}</span><span class="a-c2">Clifor ${l.clifor}</span></td>
      <td><span class="a-cls a-cls-${l.classe.toLowerCase()}">${l.classe}<span class="a-sr"> (classe ${l.classe})</span></span></td>
      <td>${esc(l.frequencia)}</td>
      <td class="a-num">${esc(l.ultima)}</td>
      <td>${diasCell(l.dias)}</td>
      <td>${esc(l.regiao)}</td>
      <td>${l.promotor === 'Sem Promotor' ? `<span class="a-dias t-warn">${ico('user-x', 'a-i-s')}${esc(l.promotor)}</span>` : esc(l.promotor)}</td>
      <td><button type="button" class="a-btn a-btn-secondary a-btn-sm">Ver rota</button></td>
    </tr>`;

  function painelAtraso(d) {
    const s = d.atraso.resumo;
    return `<div class="a-panel">
      ${side('PDVs em atraso', d)}
      <main class="a-main">
        ${titulo('PDVs em atraso', `${cap(d.dia.extenso)} · última visita além da frequência esperada`, d)}
        <section class="a-kpis" aria-label="Resumo do atraso">
          ${kpi('PDVs em atraso', s.emAtraso, ico('clock'), 'a-err')}
          ${kpi('Classe A', s.classeA, kpiClasse('A'), '')}
          ${kpi('Classe B', s.classeB, kpiClasse('B'), '')}
          ${kpi('Classe C', s.classeC, kpiClasse('C'), '')}
        </section>
        <div class="a-filters">
          ${fsel('Classe', 'Todas')}
          ${fsel('Região', 'Todas')}
          ${fsel('Frequência', 'Todas')}
          ${busca('Buscar PDV, Clifor ou promotor')}
          <span class="a-fcount">${d.atraso.linhas.length} de ${s.emAtraso}</span>
        </div>
        <div class="a-tw">
          <table class="a-t">
            ${colgroup([21, 7, 11, 9, 14, 12, 15, 11])}
            <thead><tr>
              <th>PDV · Clifor</th><th>Classe</th><th>Frequência esperada</th><th>Última visita</th><th>Dias de atraso</th><th>Região</th><th>Promotor</th><th><span class="a-sr">Ação</span></th>
            </tr></thead>
            <tbody>${each(d.atraso.linhas, linhaAtraso)}</tbody>
          </table>
        </div>
        <div class="a-foot">
          <span>Mostrando ${d.atraso.linhas.length} de ${s.emAtraso} PDVs em atraso</span>
          <span>${ico('triangle-alert', 'a-i-s')}Atraso de 30 dias ou mais é marcado como Crítico</span>
        </div>
      </main>
    </div>`;
  }

  // ---------- 6. Portal da Degustação ----------
  const JUSTIFICATIVA_EXEMPLO =
    'Apresentar o novo molho de tomate aos clientes na entrada da loja, com apoio de uma promotora, no sábado de maior movimento.';

  function portal(d) {
    const p = d.portal;
    const ex = p.exemplo;
    const L = p.limites;
    const nJust = JUSTIFICATIVA_EXEMPLO.length;
    const okJust = nJust >= L.justificativaMin;
    const opcoes = each(p.pdvs, (x, i) => `<option${i === 2 ? ' selected' : ''}>${esc(x)}</option>`);
    return `<div class="a-pw"><div class="a-portal">
      <form class="a-pcard" onsubmit="return false" novalidate>
        <header class="a-phead a-on-navy">${MARK}<b>${esc(d.produto)}</b><span>Portal da Degustação</span></header>
        <div class="a-pbody">
          <div class="a-ptitle">
            <h1>Pedir Degustação</h1>
            <p>Pedido para a empresa <b>${esc(d.empresa)}</b>. Um PDV por pedido. Ao enviar, você recebe um código de acompanhamento.</p>
          </div>

          <label class="a-f"><span class="a-lbl">Seu nome</span>
            <input class="a-in" type="text" value="${esc(ex.nome)}" autocomplete="name"></label>

          <label class="a-f"><span class="a-lbl">PDV</span>
            <span class="a-inw"><select class="a-in">${opcoes}</select>${ico('chevron-down')}</span></label>

          <label class="a-f"><span class="a-lbl">Data da Degustação <small>dd/mm/aaaa</small></span>
            <span class="a-inw"><input class="a-in a-num" type="text" inputmode="numeric" value="${dataBR(ex.data)}" placeholder="dd/mm/aaaa">${ico('calendar')}</span></label>

          <label class="a-f"><span class="a-lbl">Produto ou evento</span>
            <input class="a-in" type="text" maxlength="${L.produto}" value="${esc(ex.produto)}" oninput="Variants.a.count(this, 0)">
            <span class="a-hrow"><span class="a-h">Nome do produto ou do evento</span><span class="a-count-r">${ex.produto.length}/${L.produto}</span></span></label>

          <label class="a-f"><span class="a-lbl">Justificativa</span>
            <textarea class="a-in" rows="4" maxlength="${L.justificativaMax}" oninput="Variants.a.count(this, ${L.justificativaMin})">${esc(JUSTIFICATIVA_EXEMPLO)}</textarea>
            <span class="a-hrow"><span class="a-h ${okJust ? 't-ok' : 't-err'}" data-min="${L.justificativaMin}">${ico(okJust ? 'circle-check' : 'circle-alert', 'a-i-s')}${okJust ? `Mínimo de ${L.justificativaMin} caracteres atingido` : `Faltam ${L.justificativaMin - nJust} caracteres para o mínimo de ${L.justificativaMin}`}</span><span class="a-count-r">${nJust}/${L.justificativaMax}</span></span></label>

          <div class="a-f"><span class="a-lbl">Anexo em PDF <small>Opcional · até ${L.anexoMb} MB</small></span>
            <div class="a-file"><button type="button" class="a-btn a-btn-secondary a-btn-sm">${ico('paperclip', 'a-i-s')}Escolher PDF</button><p>Nenhum arquivo escolhido</p></div></div>

          <div class="a-cap" role="group" aria-label="Verificação de segurança">
            <span class="a-cap-box" aria-hidden="true"></span>
            <div class="a-cap-t"><b>Não sou um robô</b><span>Verificação de segurança</span></div>
            ${ico('shield-check', 'a-i-l')}
          </div>

          <div class="a-psub"><button type="button" class="a-btn a-btn-primary a-btn-block">${ico('send')}Enviar pedido</button></div>
          <div class="a-plink"><a class="a-lnk" href="#" onclick="return false">Já tenho um código de acompanhamento</a></div>
        </div>
      </form>
    </div></div>`;
  }

  // Contadores ao vivo dos campos do portal (progressive enhancement; o HTML já nasce correto).
  function count(el, min) {
    const campo = el.closest('.a-f');
    const n = el.value.length;
    campo.querySelector('.a-count-r').textContent = `${n}/${el.maxLength}`;
    const dica = campo.querySelector('.a-h[data-min]');
    if (!dica) return;
    const ok = n >= min;
    dica.className = `a-h ${ok ? 't-ok' : 't-err'}`;
    dica.innerHTML = ico(ok ? 'circle-check' : 'circle-alert', 'a-i-s') +
      (ok ? `Mínimo de ${min} caracteres atingido` : `Faltam ${min - n} caracteres para o mínimo de ${min}`);
  }

  window.Variants = window.Variants || {};
  window.Variants.a = {
    nome: 'Sóbria corporativa',
    resumo: 'Marinho institucional e azul de ação, tudo em listas e tabelas densas com divisores finos, sem cartões, sombras ou gradientes.',
    count,
    render: { appRota, appVisita, appSync, painelRevisar, painelAtraso, portal },
  };
})();
