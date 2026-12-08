// PROTÓTIPO DESCARTÁVEL. Direção F · Lavanda, camadas finas (clone fiel do DESIGN.md da referência Linear, traduzido para produto).
// Script comum (sem módulos). Estilos em f.css, tudo sob .v-f. Dados fictícios vindos de window.PDV_DATA.
(() => {
  /* ---------- Ícones: estilo Lucide, viewBox 24, só traço (largura do traço fica no CSS) ---------- */
  const P = {
    mapPin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
    clipboardCheck: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    camera: '<path d="M14 4h-4L8.2 6.7A2 2 0 0 1 6.5 7.6H4a2 2 0 0 0-2 2V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9.6a2 2 0 0 0-2-2h-2.5a2 2 0 0 1-1.7-.9z"/><circle cx="12" cy="13" r="3.5"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    upload: '<path d="M12 3v12"/><path d="m17 8-5-5-5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6"/><path d="M22 11h-6"/>',
    userX: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m17 8 5 5"/><path d="m22 8-5 5"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    circleX: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    alarm: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M5 3 2 6"/><path d="m22 6-3-3"/>',
    eye: '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>',
    wifiOff: '<path d="M12 20h.01"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/><path d="M5 12.86a10 10 0 0 1 5.17-2.69"/><path d="M19 12.86a10 10 0 0 0-2.01-1.52"/><path d="M2 8.82a15 15 0 0 1 4.18-2.64"/><path d="M22 8.82a15 15 0 0 0-11.29-3.76"/><path d="m2 2 20 20"/>',
    hourglass: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.17a2 2 0 0 0-.59-1.41L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22"/><path d="M7 2v4.17a2 2 0 0 0 .59 1.41L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2"/>',
    loader: '<path d="M21 12a9 9 0 1 1-6.22-8.56"/>',
    chevL: '<path d="m15 18-6-6 6-6"/>',
    chevU: '<path d="m18 15-6-6-6 6"/>',
    chevD: '<path d="m6 9 6 6 6-6"/>',
    arrowR: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    arrowD: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
    clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    store: '<path d="M3 9 4.5 4h15L21 9"/><path d="M3 9h18"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/>',
    chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    sliders: '<path d="M21 4h-7"/><path d="M10 4H3"/><path d="M21 12h-9"/><path d="M8 12H3"/><path d="M21 20h-5"/><path d="M12 20H3"/><path d="M14 2v4"/><path d="M8 10v4"/><path d="M16 18v4"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  };
  const ico = (n, c) => `<svg class="f-i${c ? ' ' + c : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[n]}</svg>`;
  const MARK = '<svg class="f-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="1" y="1" width="22" height="22" rx="6"/><rect class="f-mark-in" x="7.5" y="7.5" width="9" height="9" rx="2"/></svg>';
  const brand = (d) => `<span class="f-brand">${MARK}<span>${d.produto}</span></span>`;
  const virg = (n) => Number(n).toFixed(1).replace('.', ',');
  const ini = (nome) => nome.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();

  /* Ícone de estado da rota: círculo vazio (pendente), meio círculo (andamento), círculo verde com check (concluída) */
  const STI = {
    pendente: '<circle class="f-st-ring" cx="12" cy="12" r="8.5"/>',
    andamento: '<circle class="f-st-ring is-acc" cx="12" cy="12" r="8.5"/><path class="f-st-half" d="M12 7.5a4.5 4.5 0 0 1 0 9z"/>',
    concluida: '<circle class="f-st-ok" cx="12" cy="12" r="10"/><path class="f-st-tick" d="m7.5 12.3 3 3 6-6.3"/>',
  };
  const stIco = (e) => `<svg class="f-sti" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${STI[e]}</svg>`;

  /* Ilustração de fachada em traço único (sem imagens externas) */
  const loja = () => `<svg class="f-art" viewBox="0 0 160 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <path d="M10 88h140"/><path d="M30 40 38 20h84l8 20z"/>
    <path d="M30 40q5 7 10 0q5 7 10 0q5 7 10 0q5 7 10 0q5 7 10 0q5 7 10 0q5 7 10 0q5 7 10 0q5 7 10 0q5 7 10 0"/>
    <path d="M34 44v44"/><path d="M126 44v44"/><path d="M70 88V58h20v30"/>
    <rect x="42" y="54" width="20" height="18"/><rect x="98" y="54" width="20" height="18"/>
  </svg>`;

  const pill = (cls, ic, txt, extra) => `<span class="f-pill${cls ? ' f-pill--' + cls : ''}">${ico(ic, extra)}${txt}</span>`;

  /* ---------- App ---------- */
  const NAV = [['rota', 'route', 'Rota'], ['visita', 'clipboardCheck', 'Visita'], ['envios', 'upload', 'Envios'], ['conta', 'user', 'Conta']];
  const nav = (ativo, pend) => `<nav class="f-nav" aria-label="Principal">${NAV.map(([id, ic, nome]) => `
    <button type="button" class="f-nav-i"${id === ativo ? ' aria-current="page"' : ''}>
      <span class="f-nav-ic">${ico(ic)}${id === 'envios' && pend ? `<span class="f-nav-n"><span class="f-sr">Pendentes: </span>${pend}</span>` : ''}</span>
      <span>${nome}</span>
    </button>`).join('')}</nav>`;

  const offline = (d) => (d.sync.online ? '' : pill('warn', 'wifiOff', 'Offline'));
  const appTop = (d) => `<header class="f-top">${brand(d)}<span class="f-top-r">${offline(d)}<span class="f-avatar" role="img" aria-label="${d.promotor.nome}">${ini(d.promotor.nome)}</span></span></header>`;

  const ESTADO = { concluida: 'Concluída', andamento: 'Em andamento', pendente: 'Pendente' };
  const parada = (r) => {
    if (r.estado === 'andamento') {
      return `<li class="f-now">
        <div class="f-now-h"><span class="f-tag">${stIco('andamento')}${ESTADO[r.estado]}</span><span class="f-now-t">Janela <time class="f-mono">${r.janela}</time></span></div>
        <h2 class="f-now-n">${r.pdv}</h2>
        <p class="f-now-m">${r.bairro} · Classe ${r.classe} · Clifor <span class="f-mono">${r.clifor}</span></p>
        <ul class="f-now-l">
          <li>${ico('mapPin')}<span>No local, a <span class="f-tn">${r.dist}</span> do PDV</span></li>
          <li>${ico('camera')}<span>Falta a foto de fachada e o checklist</span></li>
        </ul>
      </li>`;
    }
    const direita = r.estado === 'concluida' ? `Nota ${virg(r.nota)}` : r.dist;
    return `<li class="f-stop is-${r.estado}">
      ${stIco(r.estado)}
      <div><h2 class="f-stop-n"><span class="f-sr">${ESTADO[r.estado]}: </span>${r.pdv}</h2><p class="f-stop-m">${r.bairro} · Classe ${r.classe}</p></div>
      <div class="f-stop-r"><time class="f-mono">${r.janela}</time><span class="f-tn">${direita}</span></div>
    </li>`;
  };

  /* ---------- Painel: peças comuns ---------- */
  const SIDE = [
    ['Operação', [['revisar', 'clipboardCheck', 'Visitas a revisar'], ['atraso', 'alarm', 'PDVs em atraso']]],
    ['Cadastros', [['rotas', 'route', 'Rotas'], ['pdvs', 'store', 'PDVs'], ['promotores', 'users', 'Promotores']]],
    ['Análise', [['relatorios', 'chart', 'Relatórios']]],
  ];
  const side = (d, ativo) => {
    const cont = { revisar: d.revisar.contagem.revisar, atraso: d.atraso.resumo.emAtraso };
    return `<aside class="f-side">
      <div class="f-ws">${MARK}<div><b>${d.produto}</b><span>${d.empresa}</span></div></div>
      <button type="button" class="f-search">${ico('search')}<span>Buscar</span><kbd class="f-kbd">/</kbd></button>
      <nav aria-label="Seções do painel">${SIDE.map(([g, itens]) => `
        <p class="f-grp">${g}</p>
        ${itens.map(([id, ic, nome]) => `<button type="button" class="f-side-i"${id === ativo ? ' aria-current="page"' : ''}>${ico(ic)}<span>${nome}</span>${cont[id] != null ? `<b class="f-side-n">${cont[id]}</b>` : ''}</button>`).join('')}`).join('')}
      </nav>
      <div class="f-side-f"><button type="button" class="f-side-i">${ico('sliders')}<span>Configurações</span></button></div>
    </aside>`;
  };
  const filtro = (rot, val) => `<button type="button" class="f-filt">${rot} <b>${val}</b>${ico('chevD')}</button>`;
  const stat = (ic, n, rot, mod) => `<div class="f-stat${mod ? ' f-stat--' + mod : ''}"><span class="f-stat-l">${ic ? ico(ic) : ''}${rot}</span><b class="f-stat-n">${n}</b></div>`;
  const kbd = (t) => `<kbd class="f-kbd">${t}</kbd>`;

  const ST = { revisar: ['', 'eye', 'A revisar'], suspeita: ['err', 'alert', 'Suspeita'], aprovada: ['ok', 'check', 'Aprovada'] };
  const estado = (e) => pill(ST[e][0], ST[e][1], ST[e][2]);
  const SIG_ICO = (s) => (s.startsWith('Foto') ? 'copy' : s.startsWith('Fora') ? 'mapPin' : 'clock');

  const linhaRev = (l, i) => `<tr${i === 0 ? ' aria-selected="true"' : ''}>
    <td><span class="f-thumb">${loja()}</span></td>
    <td><button type="button" class="f-cell-n" title="${l.pdv}"><span>${l.pdv}</span><span class="f-mono">${l.clifor}</span></button><span class="f-cell-s" title="${l.promotor} · ${l.regiao}">${l.promotor} · ${l.regiao}</span></td>
    <td>${l.sinais.length ? `<ul class="f-chips">${l.sinais.map((s) => `<li class="f-chip">${ico(SIG_ICO(s))}${s}</li>`).join('')}</ul>` : '<span class="f-dash">—<span class="f-sr">Sem sinais</span></span>'}</td>
    <td><span class="f-when f-mono">${l.quando}</span><span class="f-cell-s">Nota <b class="f-tn">${virg(l.nota)}</b></span></td>
    <td>${estado(l.estado)}</td>
  </tr>`;

  const detalheRevisar = (l, total) => {
    const [dia, hora] = l.quando.split(' ');
    const sinais = [
      ...l.sinais.map((s) => `<li class="is-err">${ico('alert')}<div><b>${s}</b><span>Marcado pela checagem automática. Confira a foto antes de decidir.</span></div></li>`),
      `<li class="is-ok">${ico('check')}<div><b>Horário dentro da janela da rota</b></div></li>`,
      `<li class="is-ok">${ico('check')}<div><b>Checklist completo</b></div></li>`,
    ].join('');
    return `<aside class="f-detail" aria-label="Detalhe da visita">
      <div class="f-dh">
        <button type="button" class="f-btn f-btn--ghost f-btn--icon" aria-label="Visita anterior">${ico('chevU')}</button>
        <button type="button" class="f-btn f-btn--ghost f-btn--icon" aria-label="Próxima visita">${ico('chevD')}</button>
        <span class="f-mono">1 de ${total}</span><span class="f-dh-sp"></span>${kbd('Esc')}
      </div>
      <div class="f-db">
        <p class="f-d-id f-mono">${dia} ${hora} · Clifor ${l.clifor}</p>
        <h2 class="f-d-t">${l.pdv}</h2>
        <div class="f-d-s"><span>${l.promotor} · ${l.regiao}</span>${estado(l.estado)}</div>
        <div class="f-d-photo">${loja()}</div>
        <p class="f-d-cap">Foto de fachada · ilustração</p>
        <h3 class="f-d-h3">Sinais</h3>
        <ul class="f-sig">${sinais}</ul>
        <dl class="f-facts"><div><dt>Nota</dt><dd>${virg(l.nota)}</dd></div><div><dt>Registrada</dt><dd class="f-mono">${l.quando}</dd></div></dl>
      </div>
      <div class="f-df">
        <button type="button" class="f-btn f-btn--primary">${ico('check')}Aprovar ${kbd('A')}</button>
        <button type="button" class="f-btn f-btn--secondary">${ico('x')}Reprovar ${kbd('R')}</button>
      </div>
    </aside>`;
  };

  const linhaAtr = (l, i) => {
    const crit = l.dias >= 30;
    const sem = l.promotor === 'Sem Promotor';
    return `<tr${i === 0 ? ' aria-selected="true"' : ''}>
      <td><span class="f-dias">${crit ? pill('err', 'alert', `${l.dias} dias`) : pill('', 'clock', `${l.dias} dias`)}<small>${crit ? 'Crítico' : 'Em atraso'}</small></span></td>
      <td><button type="button" class="f-cell-n" title="${l.pdv}"><span>${l.pdv}</span><span class="f-mono">${l.clifor}</span></button></td>
      <td><span class="f-class"><span class="f-sr">Classe </span>${l.classe}</span></td>
      <td>${l.frequencia}</td>
      <td><span class="f-mono">${l.ultima}</span></td>
      <td>${l.regiao}</td>
      <td>${sem ? `<span class="f-warn">${ico('userX')}Sem promotor</span>` : l.promotor}</td>
    </tr>`;
  };

  /* ---------- Portal ---------- */
  const campo = (rot, ajuda, corpo, extra) => `<label class="f-fld"><span class="f-fld-l">${rot}</span>${ajuda ? `<span class="f-help">${ajuda}</span>` : ''}${corpo}${extra || ''}</label>`;

  window.Variants = window.Variants || {};
  window.Variants.f = {
    nome: 'F · Lavanda, camadas finas',
    resumo: 'Clone do Linear traduzido para produto: escada de superfícies com bordas de 1px no lugar de sombra, Inter com tracking negativo, mono para IDs e atalhos, e a lavanda como único acento (botão principal, foco, link, item ativo).',
    render: {
      appRota(d) {
        const feitas = d.rota.filter((r) => r.estado === 'concluida').length;
        const andando = d.rota.filter((r) => r.estado === 'andamento').length;
        const pend = d.sync.itens.length;
        return `<div class="f-app">
          ${appTop(d)}
          <div class="f-body">
            <p class="f-eyebrow">${d.dia.extenso}</p>
            <h1 class="f-h1">Rota de hoje</h1>
            <div class="f-prog">
              <p class="f-prog-t"><span><strong class="f-tn">${feitas} de ${d.rota.length}</strong> concluídas</span>${andando ? `<span class="f-tn">${andando} em andamento</span>` : ''}</p>
              <ol class="f-seg" aria-hidden="true">${d.rota.map((r) => `<li class="is-${r.estado}"></li>`).join('')}</ol>
            </div>
            <ol class="f-route" aria-label="Paradas da rota">${d.rota.map(parada).join('')}</ol>
          </div>
          <div class="f-dock">
            <div class="f-act"><button type="button" class="f-btn f-btn--primary f-btn--lg f-btn--block">Continuar visita ${ico('arrowR')}</button></div>
            ${nav('rota', pend)}
          </div>
        </div>`;
      },

      appVisita(d) {
        const v = d.visita;
        const rt = d.rota.find((r) => r.clifor === v.clifor) || {};
        const ok = v.checklist.filter((c) => c.ok).length;
        return `<div class="f-app">
          <header class="f-top"><button type="button" class="f-back">${ico('chevL')}Rota</button><span class="f-top-r">${offline(d)}</span></header>
          <div class="f-body">
            <h1 class="f-h1 f-h1--sm">${v.pdv}</h1>
            <p class="f-meta">Clifor <span class="f-mono">${v.clifor}</span>${rt.bairro ? ` · ${rt.bairro}` : ''}${rt.classe ? ` · Classe ${rt.classe}` : ''}</p>
            <div class="f-steps">
              <ol aria-hidden="true">${v.passos.map((_, i) => `<li class="${i + 1 < v.passo ? 'is-feito' : i + 1 === v.passo ? 'is-atual' : ''}"></li>`).join('')}</ol>
              <p><strong class="f-tn">Passo ${v.passo} de ${v.passos.length}</strong> · ${v.passos[v.passo - 1]}</p>
            </div>
            <div class="f-done">${stIco('concluida')}<span>${v.passos[0]}</span><small>No local · <span class="f-tn">${rt.dist || '0 m'}</span></small></div>
            <section class="f-card" aria-label="${v.passos[1]}">
              <div class="f-card-h"><h2 class="f-card-t">${v.passos[1]}</h2>${pill('', 'camera', 'Falta tirar')}</div>
              <p class="f-card-s">Fique de frente para a loja e mostre a fachada inteira.</p>
              <div class="f-vf" role="img" aria-label="Visor da câmera. Enquadre a fachada inteira.">
                ${loja()}<i class="f-vf-c f-vf-c--tl"></i><i class="f-vf-c f-vf-c--tr"></i><i class="f-vf-c f-vf-c--bl"></i><i class="f-vf-c f-vf-c--br"></i>
                <span class="f-vf-t">${ico('camera')}Enquadre a fachada inteira</span>
              </div>
            </section>
            <div class="f-sec-h"><h2 class="f-sec-t">${v.passos[2]}</h2><span class="f-sec-r f-tn">${ok} de ${v.checklist.length} ok</span></div>
            <div class="f-ck-l" role="group" aria-label="Itens do checklist">${v.checklist.map((c) => `
              <button type="button" class="f-ck" role="checkbox" aria-checked="${c.ok}" onclick="this.setAttribute('aria-checked', this.getAttribute('aria-checked') !== 'true')">
                <span class="f-ck-box">${ico('check')}</span><span class="f-ck-t">${c.texto}</span>
                <span class="f-ck-s"><span class="f-on">Ok</span><span class="f-off">Falta</span></span>
              </button>`).join('')}</div>
          </div>
          <div class="f-dock"><div class="f-act f-act--solo"><button type="button" class="f-btn f-btn--primary f-btn--lg f-btn--block">${ico('camera')}Tirar foto da fachada</button></div></div>
        </div>`;
      },

      appSync(d) {
        const it = d.sync.itens;
        const n = (e) => it.filter((x) => x.estado === e).length;
        const E = { esperando: ['', 'hourglass', 'Esperando', ''], enviando: ['acc', 'loader', 'Enviando', 'f-spin'], erro: ['err', 'circleX', 'Erro', ''] };
        const resumo = [[n('esperando'), 'esperando'], [n('enviando'), 'enviando'], [n('erro'), 'com erro']].filter((x) => x[0]).map((x) => `${x[0]} ${x[1]}`).join(' · ');
        return `<div class="f-app">
          ${appTop(d)}
          <div class="f-body">
            <h1 class="f-h1">Envios</h1>
            ${d.sync.online
              ? `<div class="f-note" role="status"><span class="f-note-ic">${ico('upload')}</span><div><strong>Com internet</strong><p>Os itens da fila estão sendo enviados.</p></div></div>`
              : `<div class="f-note" role="status"><span class="f-note-ic">${ico('wifiOff')}</span><div><strong>Sem internet</strong><p>Suas visitas ficam salvas no celular e seguem quando o sinal voltar.</p></div></div>`}
            <div class="f-count"><span class="f-count-n">${it.length}</span><div><strong>itens aguardando envio</strong><p>${resumo}</p></div></div>
            <ul class="f-q-l">${it.map((x) => `
              <li class="f-q">
                <div class="f-q-t"><span class="f-q-k">${ico(x.tipo === 'Foto' ? 'camera' : 'clipboardCheck')}${x.tipo} · ${x.quando}</span>${pill(E[x.estado][0], E[x.estado][1], E[x.estado][2], E[x.estado][3])}</div>
                <p class="f-q-n">${x.alvo}</p>
                <p class="f-q-d">${x.detalhe}</p>
                ${x.estado === 'erro' ? `<p class="f-q-e">${ico('alert')}Não foi possível enviar. Tente de novo.</p>` : ''}
              </li>`).join('')}</ul>
          </div>
          <div class="f-dock">
            <div class="f-act"><button type="button" class="f-btn f-btn--primary f-btn--lg f-btn--block">${ico('refresh')}Tentar enviar agora</button></div>
            ${nav('envios', it.length)}
          </div>
        </div>`;
      },

      painelRevisar(d) {
        const c = d.revisar.contagem;
        const ls = d.revisar.linhas;
        return `<div class="f-pan">
          ${side(d, 'revisar')}
          <div class="f-main">
            <section class="f-list" aria-label="Visitas a revisar">
              <div class="f-head"><h1>${ico('clipboardCheck')}Visitas a revisar</h1><span class="f-head-r"><span>${d.dia.semana}, ${d.dia.data}</span></span></div>
              <div class="f-stats">${stat('eye', c.revisar, 'A revisar')}${stat('alert', c.suspeita, 'Suspeitas', 'err')}${stat('check', c.aprovadas, 'Aprovadas', 'ok')}</div>
              <div class="f-filters">${filtro('Estado', 'Todos')}${filtro('Região', 'Todas')}${filtro('Promotor', 'Todos')}</div>
              <div class="f-scroll">
                <table class="f-tbl">
                  <colgroup><col style="width:76px"><col><col style="width:172px"><col style="width:112px"><col style="width:112px"></colgroup>
                  <thead><tr><th scope="col"><span class="f-sr">Foto</span></th><th scope="col">Visita</th><th scope="col">Sinais</th><th scope="col">Quando</th><th scope="col">Estado</th></tr></thead>
                  <tbody>${ls.map(linhaRev).join('')}</tbody>
                </table>
              </div>
              <div class="f-keys"><span>${kbd('J')}${kbd('K')} navegar</span><span>${kbd('A')} aprovar</span><span>${kbd('R')} reprovar</span><span>${kbd('Enter')} abrir</span><span class="f-keys-r">${ls.length} visitas na lista</span></div>
            </section>
            ${detalheRevisar(ls[0], ls.length)}
          </div>
        </div>`;
      },

      painelAtraso(d) {
        const r = d.atraso.resumo;
        const ls = [...d.atraso.linhas].sort((a, b) => b.dias - a.dias);
        return `<div class="f-pan">
          ${side(d, 'atraso')}
          <div class="f-main">
            <section class="f-list" aria-label="PDVs em atraso">
              <div class="f-head"><h1>${ico('alarm')}PDVs em atraso</h1><span class="f-head-r"><button type="button" class="f-btn f-btn--primary">${ico('userPlus')}Atribuir promotor</button></span></div>
              <div class="f-stats f-stats--4">${stat('clock', r.emAtraso, 'Em atraso')}${stat('', r.classeA, 'Classe A')}${stat('', r.classeB, 'Classe B')}${stat('', r.classeC, 'Classe C')}</div>
              <div class="f-filters">${filtro('Classe', 'Todas')}${filtro('Região', 'Todas')}${filtro('Promotor', 'Todos')}</div>
              <div class="f-scroll">
                <table class="f-tbl">
                  <colgroup><col style="width:152px"><col><col style="width:88px"><col style="width:120px"><col style="width:128px"><col style="width:176px"><col style="width:168px"></colgroup>
                  <thead><tr><th scope="col">Dias${ico('arrowD')}</th><th scope="col">PDV</th><th scope="col">Classe</th><th scope="col">Frequência</th><th scope="col">Última visita</th><th scope="col">Região</th><th scope="col">Promotor</th></tr></thead>
                  <tbody>${ls.map(linhaAtr).join('')}</tbody>
                </table>
              </div>
              <div class="f-keys"><span>${kbd('J')}${kbd('K')} navegar</span><span>${kbd('A')} atribuir promotor</span><span>${kbd('Enter')} abrir</span><span class="f-keys-r">${ls.length} de ${r.emAtraso} PDVs em atraso</span></div>
            </section>
          </div>
        </div>`;
      },

      portal(d) {
        const p = d.portal, ex = p.exemplo, lim = p.limites;
        const justificativa = 'Lançamento do molho de tomate 340 g: queremos oferecer provas na entrada da loja no sábado, com duas promotoras e material de apoio.';
        const [aa, mm, dd] = ex.data.split('-');
        const minHandler = `var f=this.closest('.f-fld');var n=this.value.length;f.querySelector('.f-n').textContent=n;var m=f.querySelector('.f-min');m.classList.toggle('is-ok',n>=${lim.justificativaMin});f.querySelector('.f-falta').textContent=Math.max(0,${lim.justificativaMin}-n);`;
        return `<div class="f-portal">
          <header class="f-pt-top">${brand(d)}<span class="f-pt-tag">Portal público</span></header>
          <div class="f-pt">
            <header class="f-pt-h">
              <p class="f-eyebrow">Empresa · ${d.empresa}</p>
              <h1>Pedir Degustação</h1>
              <p>Preencha o pedido em poucos minutos. Ao enviar, você recebe um código para acompanhar.</p>
            </header>
            <form class="f-form" onsubmit="return false" novalidate>
              <div class="f-fg">
                <h2 class="f-fg-t">Quem pede</h2>
                ${campo('Seu nome', 'Como você aparece para a equipe.', `<span class="f-in"><input type="text" value="${ex.nome}" autocomplete="name"></span>`)}
              </div>
              <div class="f-fg">
                <h2 class="f-fg-t">Onde e quando</h2>
                <div class="f-pair">
                  ${campo('PDV', 'Um PDV por pedido.', `<span class="f-in"><select>${p.pdvs.map((x, i) => `<option${i === 2 ? ' selected' : ''}>${x}</option>`).join('')}</select>${ico('chevD')}</span>`)}
                  ${campo('Data da Degustação', 'Informe o dia previsto.', `<span class="f-in"><input type="text" value="${dd}/${mm}/${aa}" inputmode="numeric">${ico('calendar')}</span>`)}
                </div>
              </div>
              <div class="f-fg">
                <h2 class="f-fg-t">O que será feito</h2>
                ${campo('Produto ou evento', `Até ${lim.produto} caracteres.`, `<span class="f-in"><input type="text" maxlength="${lim.produto}" value="${ex.produto}" oninput="this.closest('.f-fld').querySelector('.f-n').textContent=this.value.length"></span>`,
                  `<span class="f-cnt"><span></span><span><span class="f-n f-mono">${ex.produto.length}</span>/${lim.produto}</span></span>`)}
                ${campo('Justificativa', `Conte o motivo do pedido. De ${lim.justificativaMin} a ${lim.justificativaMax} caracteres.`, `<span class="f-in f-in--area"><textarea rows="4" maxlength="${lim.justificativaMax}" oninput="${minHandler}">${justificativa}</textarea></span>`,
                  `<span class="f-cnt"><span class="f-min${justificativa.length >= lim.justificativaMin ? ' is-ok' : ''}"><span class="f-ok">${ico('check')}Mínimo de ${lim.justificativaMin} atingido</span><span class="f-no">${ico('info')}Faltam <span class="f-falta f-mono">${Math.max(0, lim.justificativaMin - justificativa.length)}</span> para o mínimo</span></span><span><span class="f-n f-mono">${justificativa.length}</span>/${lim.justificativaMax}</span></span>`)}
              </div>
              <div class="f-fg">
                <h2 class="f-fg-t">Anexo e verificação</h2>
                ${campo('Anexo (opcional)', `PDF de até ${lim.anexoMb} MB.`, `<span class="f-file"><input type="file" accept="application/pdf" class="f-sr"><span class="f-btn f-btn--secondary">${ico('clip')}Escolher PDF</span><span class="f-file-n">Nenhum arquivo escolhido</span></span>`)}
                ${campo('Verificação de segurança', 'Confirme que você não é um robô.', `<span class="f-robot"><span class="f-robot-b" aria-hidden="true"></span><span class="f-robot-t">Não sou um robô</span><span class="f-robot-s">${ico('shield')}<span>Verificação de segurança</span></span></span>`)}
              </div>
              <div class="f-send">
                <button type="button" class="f-btn f-btn--primary f-btn--lg f-btn--block">Enviar pedido ${ico('arrowR')}</button>
                <a href="#" class="f-link" onclick="return false">Já tenho um código de acompanhamento</a>
              </div>
            </form>
          </div>
        </div>`;
      },
    },
  };
})();
