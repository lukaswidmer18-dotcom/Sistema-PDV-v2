// PROTÓTIPO DESCARTÁVEL. Direção C · Neutra, um só acento (tipográfica, sem caixas).
// Script comum (sem módulos). Estilos em c.css, tudo sob .v-c. Dados fictícios vindos de window.PDV_DATA.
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
    chevR: '<path d="m9 18 6-6-6-6"/>',
    chevD: '<path d="m6 9 6 6 6-6"/>',
    arrowR: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    arrowD: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
    clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    store: '<path d="M3 9 4.5 4h15L21 9"/><path d="M3 9h18"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/>',
    map: '<path d="M9 4 3 6.5v13L9 17l6 3 6-2.5v-13L15 7z"/><path d="M9 4v13"/><path d="M15 7v13"/>',
    chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    sliders: '<path d="M21 4h-7"/><path d="M10 4H3"/><path d="M21 12h-9"/><path d="M8 12H3"/><path d="M21 20h-5"/><path d="M12 20H3"/><path d="M14 2v4"/><path d="M8 10v4"/><path d="M16 18v4"/>',
  };
  const ico = (n) => `<svg class="c-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[n]}</svg>`;
  const MARK = '<svg class="c-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="2" y="2" width="20" height="20" rx="6"/><circle cx="12" cy="12" r="4"/></svg>';
  const brand = (d) => `<span class="c-brand">${MARK}<span>${d.produto}</span></span>`;
  const virg = (n) => Number(n).toFixed(1).replace('.', ',');
  const pad = (n) => String(n).padStart(2, '0');
  const addDias = (dm, n) => {
    const [dd, mm] = dm.split('/').map(Number);
    const x = new Date(2026, mm - 1, dd + n);
    return `${pad(x.getDate())}/${pad(x.getMonth() + 1)}`;
  };

  /* ---------- Ilustrações em SVG (sem imagens externas) ---------- */
  const fachada = (cam) => `<svg class="c-art" viewBox="${cam ? '0 26 320 128' : '0 0 320 180'}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    <rect class="a-bg" width="320" height="180"/><rect class="a-gr" y="142" width="320" height="38"/>
    <rect class="a-wall" x="56" y="48" width="208" height="94"/>
    <rect class="a-sign" x="56" y="48" width="208" height="22"/><rect class="a-bar" x="104" y="55" width="112" height="8" rx="4"/>
    ${Array.from({ length: 10 }, (_, i) => `<rect class="${i % 2 ? 'a-wall' : 'a-sign'}" x="${56 + i * 20.8}" y="72" width="20.8" height="14"/>`).join('')}
    <rect class="a-ol" x="56" y="48" width="208" height="94"/><path class="a-ol" d="M56 86h208M56 70h208"/>
    <rect class="a-win" x="72" y="98" width="52" height="34"/><path class="a-ol" d="M98 98v34M72 115h52"/>
    <rect class="a-win" x="196" y="98" width="52" height="34"/><path class="a-ol" d="M222 98v34M196 115h52"/>
    <rect class="a-win" x="140" y="96" width="40" height="46"/><circle class="a-st" cx="173" cy="120" r="1.8"/>
    ${cam ? '<rect class="a-fr" x="36" y="40" width="248" height="104"/><path class="a-br" d="M14 52V38h14M292 38h14v14M306 128v14h-14M28 142H14v-14"/>' : ''}
  </svg>`;

  const mapa = () => `<svg class="c-art" viewBox="0 0 320 150" aria-hidden="true" focusable="false">
    <rect class="m-bg" width="320" height="150"/>
    <path class="m-st" d="M0 120H320M0 26H320M70 0V150M262 0V150"/>
    <circle class="m-raio" cx="160" cy="73" r="52"/>
    <line class="m-lk" x1="160" y1="73" x2="172" y2="64"/>
    <rect class="m-pdv" x="153" y="66" width="14" height="14" rx="3"/>
    <circle class="m-vis" cx="174" cy="62" r="6"/>
    <text class="m-t" x="160" y="104" text-anchor="middle">12 m do PDV</text>
    <text class="m-t2" x="160" y="143" text-anchor="middle">raio de 50 m</text>
  </svg>`;

  /* ---------- App: navegação inferior (4 itens, ícone + rótulo, só traço) ---------- */
  const NAV = [['rota', 'route', 'Rota'], ['visita', 'clipboardCheck', 'Visita'], ['envios', 'upload', 'Envios'], ['conta', 'user', 'Conta']];
  const nav = (ativo, pend) => `<nav class="c-nav" aria-label="Principal">${NAV.map(([id, ic, nome]) => `
    <button type="button" class="c-nav-i"${id === ativo ? ' aria-current="page"' : ''}>
      <span class="c-nav-ic">${ico(ic)}${id === 'envios' && pend ? `<span class="c-nav-n"><span class="c-sr">Pendentes: </span>${pend}</span>` : ''}</span>
      <span class="c-nav-l">${nome}</span>
    </button>`).join('')}</nav>`;

  /* ---------- App: rota ---------- */
  const ROTA_ESTADO = { concluida: 'Concluída', andamento: 'Em andamento', pendente: 'Pendente' };
  const parada = (r, i, todas) => {
    const prim = i === 0, ult = i === todas.length - 1;
    const upOn = r.estado !== 'pendente';
    const dnOn = r.estado === 'concluida';
    const detalhe = r.estado === 'concluida' ? `nota ${virg(r.nota)}` : r.dist === '0 m' ? 'no local' : r.dist;
    return `<li class="c-stop is-${r.estado}">
      <time class="c-time">${r.janela}</time>
      <div class="c-tlr" aria-hidden="true">
        ${prim ? '' : `<span class="c-tlr-up${upOn ? ' on' : ''}"></span>`}${ult ? '' : `<span class="c-tlr-dn${dnOn ? ' on' : ''}"></span>`}
        <span class="c-node c-node--${r.estado}">${r.estado === 'concluida' ? ico('check') : ''}</span>
      </div>
      <div class="c-stop-b">
        <h2 class="c-name">${r.pdv}</h2>
        <p class="c-meta"><span class="c-s">${ROTA_ESTADO[r.estado]}</span> · Classe ${r.classe} · ${detalhe}</p>
        ${r.estado === 'andamento' ? `<div class="c-next"><p>Você já está no PDV. Faltam a foto de fachada e o checklist.</p>
          <button type="button" class="c-btn c-btn--primary c-btn--block">Continuar visita ${ico('arrowR')}</button></div>` : ''}
      </div>
    </li>`;
  };

  /* ---------- Painel: peças comuns ---------- */
  const RAIL = [
    ['revisar', 'clipboardCheck', 'Visitas a revisar'], ['atraso', 'alarm', 'PDVs em atraso'], ['rotas', 'map', 'Rotas'],
    ['pdvs', 'store', 'PDVs'], ['promotores', 'users', 'Promotores'], ['relatorios', 'chart', 'Relatórios'],
  ];
  const rail = (ativo) => `<nav class="c-rail" aria-label="Seções do painel">${MARK}
    ${RAIL.map(([id, ic, nome]) => `<button type="button" class="c-rail-btn" data-label="${nome}" aria-label="${nome}"${id === ativo ? ' aria-current="page"' : ''}>${ico(ic)}</button>`).join('')}
    <span class="c-rail-sp"></span>
    <button type="button" class="c-rail-btn" data-label="Configurações" aria-label="Configurações">${ico('sliders')}</button></nav>`;
  const sel = (rot, val) => `<button type="button" class="c-sel"><span>${rot}</span><b>${val}</b>${ico('chevD')}</button>`;

  const ST = { revisar: ['eye', 'A revisar'], suspeita: ['alert', 'Suspeita'], aprovada: ['check', 'Aprovada'] };
  const estado = (e) => `<span class="c-st c-st--${e}">${ico(ST[e][0])}${ST[e][1]}</span>`;
  const SIG_ICO = (s) => (s.startsWith('Foto') ? 'copy' : s.startsWith('Fora') ? 'mapPin' : 'clock');

  const PERIODO = { Semanal: [7, 6], Quinzenal: [14, 4], Mensal: [30, 3] };
  const ciclo = (l) => {
    const [p, total] = PERIODO[l.frequencia];
    return { p, total, falt: Math.min(total - 1, Math.max(1, Math.ceil(l.dias / p) - 1)) };
  };
  const dots = (l, grande) => {
    const c = ciclo(l);
    const feitas = c.total - c.falt;
    return `<span class="c-dots${grande ? ' c-dots--lg' : ''}" role="img" aria-label="${feitas} de ${c.total} visitas esperadas feitas">${Array.from({ length: c.total }, (_, i) => `<i${i < feitas ? ' class="is-on"' : ''}></i>`).join('')}</span>`;
  };

  /* ---------- Painel: detalhe da visita a revisar (primeira linha) ---------- */
  const detalheRevisar = (l) => {
    const [dia, hora] = l.quando.split(' ');
    const DESC = { 'Foto repetida': 'Idêntica à foto de 23/11 neste PDV.' };
    const passou = [
      ['Localização', '12 m do PDV (raio de 50 m).', l.sinais.some((s) => s.startsWith('Fora'))],
      ['Duração da visita', '18 min (mínimo de 10 min).', l.sinais.some((s) => s.startsWith('Visita muito'))],
      ['Horário', 'Dentro da janela da rota.', false],
    ].filter((x) => !x[2]);
    const sinais = [
      ...l.sinais.map((s) => `<li class="is-alerta">${ico('alert')}<div><b>${s}<em>Alerta</em></b><span>${DESC[s] || 'Marcado pela checagem automática.'}</span></div></li>`),
      ...passou.map(([t, desc]) => `<li class="is-ok">${ico('check')}<div><b>${t}<em>Ok</em></b><span>${desc}</span></div></li>`),
    ].join('');
    const hist = [
      ['Agora', 'Aguardando revisão.', ' is-agora'],
      [`${dia} 09:47`, 'Sinal automático: foto repetida.', ''],
      [`${dia} ${hora}`, `Registrada por ${l.promotor}.`, ''],
      ['23/11 10:05', 'Anterior aprovada, nota 8,8.', ''],
    ];
    return `<article class="c-detail" aria-label="Detalhe da visita">
      <div class="c-detail-b">
        <header class="c-dh">
          <div>
            <p class="c-eyebrow">Visita · ${dia} ${hora} · Clifor <span class="c-tn">${l.clifor}</span></p>
            <h2 class="c-title">${l.pdv}</h2>
            <p class="c-sub">${l.promotor} · ${l.regiao}</p>
          </div>
          ${estado(l.estado)}
        </header>
        <div class="c-cols">
          <div class="c-col">
            <div><h3 class="c-lab">Foto de fachada</h3><div class="c-photo">${fachada(false)}</div><p class="c-cap">Tirada às ${hora} · 2,1 MB (ilustração)</p></div>
            <div><h3 class="c-lab">Distância do PDV</h3><div class="c-map">${mapa()}</div><p class="c-cap">Local da visita a 12 m do PDV (esquema).</p></div>
          </div>
          <div class="c-col">
            <div><h3 class="c-lab">Sinais antifraude</h3><ul class="c-sig">${sinais}</ul></div>
            <div><h3 class="c-lab">Nota</h3><p class="c-nota"><b>${virg(l.nota)}</b><span class="c-sub">de 10, pelo checklist da visita</span></p></div>
            <div><h3 class="c-lab">Histórico</h3><ul class="c-hist">${hist.map(([t, tx, cl]) => `<li class="${cl.trim()}"><time>${t}</time><span>${tx}</span></li>`).join('')}</ul></div>
          </div>
        </div>
      </div>
      <div class="c-detail-f">
        <button type="button" class="c-btn c-btn--primary">${ico('check')}Aprovar</button>
        <button type="button" class="c-btn c-btn--ghost">${ico('x')}Reprovar</button>
        <button type="button" class="c-btn c-btn--ghost">${ico('camera')}Pedir nova foto</button>
      </div>
    </article>`;
  };

  /* ---------- Painel: detalhe do PDV em atraso (primeira linha) ---------- */
  const detalheAtraso = (l) => {
    const c = ciclo(l);
    const notas = [7.9, 8.3, 7.4, 8.8, 8.0, 7.7];
    const itens = [
      { cls: 'is-falta', on: false, t: addDias(l.ultima, c.p), b: 'Visita esperada, não realizada', s: `${c.p} dias depois da última visita` },
      ...Array.from({ length: c.total - c.falt }, (_, k) => ({ cls: '', on: true, t: addDias(l.ultima, -k * c.p), b: 'Visita feita', s: `Nota ${virg(notas[k])}` })),
    ];
    const crit = l.dias >= 30;
    const periodo = l.frequencia === 'Semanal' ? 'semanas' : l.frequencia === 'Mensal' ? 'meses' : 'quinzenas';
    return `<article class="c-detail" aria-label="Detalhe do PDV">
      <div class="c-detail-b">
        <header class="c-dh">
          <div>
            <p class="c-eyebrow">PDV · Clifor <span class="c-tn">${l.clifor}</span></p>
            <h2 class="c-title">${l.pdv}</h2>
            <p class="c-sub">Classe ${l.classe} · ${l.regiao}</p>
          </div>
          <span class="c-st ${crit ? 'c-st--revisar' : 'c-st--esperando'}">${ico(crit ? 'alert' : 'clock')}${l.dias} dias sem visita${crit ? ' · Crítico' : ''}</span>
        </header>
        <dl class="c-facts">
          <div><dt>Frequência esperada</dt><dd>${l.frequencia}</dd></div>
          <div><dt>Última visita</dt><dd class="c-tn">${l.ultima}<small>há ${l.dias} dias</small></dd></div>
          <div><dt>Promotor</dt><dd>${l.promotor}${l.promotor === 'Sem Promotor' ? '<small>Nenhuma rota inclui este PDV.</small>' : ''}</dd></div>
        </dl>
        <div class="c-cols" style="grid-template-columns:minmax(0,1fr)">
          <div class="c-col">
            <div><h3 class="c-lab">Visitas esperadas (últimos ${c.total} ${periodo})</h3>${dots(l, true)}
              <p class="c-legend"><span><i class="is-on"></i>Feita</span><span><i></i>Em falta</span></p></div>
            <div><h3 class="c-lab">Histórico de visitas</h3>
              <ul class="c-timeline">${itens.map((x) => `<li class="${x.cls}"><time>${x.t}</time><span class="c-hmark${x.on ? ' is-on' : ''}" aria-hidden="true"></span><div><b>${x.b}</b><span>${x.s}</span></div></li>`).join('')}</ul></div>
          </div>
        </div>
      </div>
      <div class="c-detail-f">
        <button type="button" class="c-btn c-btn--primary">${ico('route')}Ver rota</button>
      </div>
    </article>`;
  };

  /* ---------- Portal ---------- */
  const campo = (rot, ajuda, corpo) => `<label class="c-fld"><span class="c-fld-l"><b>${rot}</b><span class="c-help">${ajuda}</span></span><span class="c-fld-c">${corpo}</span></label>`;

  window.Variants = window.Variants || {};
  window.Variants.c = {
    nome: 'Neutra, um só acento',
    resumo: 'Editorial e calma: a hierarquia vem de tipografia, espaço e fios finos (sem cartões); um único verde-petróleo marca a ação, a seleção e o foco.',
    render: {
      appRota(d) {
        const feitas = d.rota.filter((r) => r.estado === 'concluida').length;
        const andando = d.rota.filter((r) => r.estado === 'andamento').length;
        const pend = d.sync.itens.length;
        return `<div class="c-app">
          <div class="c-app-body">
            <header>
              <div class="c-head-top">${brand(d)}<span class="c-who">${ico('user')}${d.promotor.nome}</span></div>
              <p class="c-eyebrow">${d.dia.extenso}</p>
              <h1 class="c-h1">Rota de hoje</h1>
            </header>
            <div class="c-prog">
              <p class="c-prog-t"><strong class="c-tn">${feitas} de ${d.rota.length}</strong> concluídas${andando ? `<span> · ${andando} em andamento</span>` : ''}</p>
              <ol class="c-prog-bar" aria-hidden="true">${d.rota.map((r) => `<li class="is-${r.estado}"></li>`).join('')}</ol>
            </div>
            <button type="button" class="c-notice">${ico(d.sync.online ? 'upload' : 'wifiOff')}<span><strong>${pend} itens</strong> aguardando envio</span><span class="c-notice-go">Ver fila ${ico('chevR')}</span></button>
            <ol class="c-tl">${d.rota.map(parada).join('')}</ol>
          </div>
          ${nav('rota', pend)}
        </div>`;
      },

      appVisita(d) {
        const v = d.visita;
        const rt = d.rota.find((r) => r.clifor === v.clifor) || {};
        const ok = v.checklist.filter((c) => c.ok).length;
        return `<div class="c-app">
          <div class="c-top">
            <button type="button" class="c-back" aria-label="Voltar para a rota">${ico('chevL')}Rota</button>
            <span class="c-saved"><strong class="c-tn">Passo ${v.passo} de ${v.passos.length}</strong> · ${v.passos[v.passo - 1]}</span>
          </div>
          <div class="c-app-body">
            <header>
              <h1 class="c-v-title">${v.pdv}</h1>
              <p class="c-meta">Clifor <span class="c-tn">${v.clifor}</span>${rt.bairro ? ` · ${rt.bairro}` : ''}${rt.classe ? ` · Classe ${rt.classe}` : ''}</p>
              <div class="c-steps">
                <ol aria-hidden="true">${v.passos.map((_, i) => `<li class="${i + 1 < v.passo ? 'is-feito' : i + 1 === v.passo ? 'is-atual' : ''}"></li>`).join('')}</ol>
              </div>
            </header>
            <section class="c-sec c-sec--done" aria-label="${v.passos[0]}">
              <div class="c-sec-h"><span class="c-sec-n">1</span><h2 class="c-sec-t">${v.passos[0]}</h2><span class="c-sec-r">${ico('check')}no local</span></div>
            </section>
            <section class="c-sec" aria-label="${v.passos[1]}">
              <div class="c-sec-h"><span class="c-sec-n">2</span><h2 class="c-sec-t">${v.passos[1]}</h2></div>
              <div class="c-cam" role="img" aria-label="Visor da câmera. Enquadre a fachada inteira.">${fachada(true)}</div>
              <div class="c-shoot"><button type="button" class="c-btn c-btn--ghost c-btn--block">${ico('camera')}Fotografar fachada</button></div>
            </section>
            <section class="c-sec" aria-label="${v.passos[2]}">
              <div class="c-sec-h"><span class="c-sec-n">3</span><h2 class="c-sec-t">${v.passos[2]}</h2><span class="c-sec-r c-tn">${ok} de ${v.checklist.length} ok</span></div>
              <div class="c-ck-l" role="group" aria-label="Itens do checklist">${v.checklist.map((c) => `
                <button type="button" class="c-ck" role="checkbox" aria-checked="${c.ok}" onclick="this.setAttribute('aria-checked', this.getAttribute('aria-checked') !== 'true')">
                  <span class="c-ck-box">${ico('check')}</span><span class="c-ck-t">${c.texto}</span>
                  <span class="c-ck-s"><span class="c-on">Ok</span><span class="c-off">Falta</span></span>
                </button>`).join('')}</div>
            </section>
          </div>
          <div class="c-foot"><button type="button" class="c-btn c-btn--primary c-btn--block">Registrar visita ${ico('check')}</button></div>
        </div>`;
      },

      appSync(d) {
        const it = d.sync.itens;
        const n = (e) => it.filter((x) => x.estado === e).length;
        const E = { esperando: ['hourglass', 'Esperando'], enviando: ['loader', 'Enviando'], erro: ['circleX', 'Erro'] };
        const resumo = [[n('esperando'), 'esperando'], [n('enviando'), 'enviando'], [n('erro'), 'com erro']].filter((x) => x[0]).map((x) => `${x[0]} ${x[1]}`).join(' · ');
        return `<div class="c-app">
          <div class="c-app-body">
            <header>
              <div class="c-head-top">${brand(d)}<span class="c-who">${ico('user')}${d.promotor.nome}</span></div>
              <h1 class="c-h1">Envios</h1>
            </header>
            ${d.sync.online
              ? `<div class="c-offline" role="status">${ico('upload')}<div><strong>Com internet</strong><p>Os itens da fila estão sendo enviados.</p></div></div>`
              : `<div class="c-offline" role="status">${ico('wifiOff')}<div><strong>Sem internet</strong><p>Suas visitas ficam salvas no celular e seguem quando o sinal voltar.</p></div></div>`}
            <div class="c-count"><span class="c-count-n">${it.length}</span><div><strong>itens aguardando envio</strong><p>${resumo}</p></div></div>
            <ul>${it.map((x) => `
              <li class="c-q">
                <div class="c-q-top"><span class="c-eyebrow">${x.tipo} · ${x.quando}</span><span class="c-st c-st--${x.estado}">${ico(E[x.estado][0])}${E[x.estado][1]}</span></div>
                <p class="c-q-alvo">${x.alvo}</p>
                <p class="c-q-det">${x.detalhe}</p>
                ${x.estado === 'erro' ? '<p class="c-q-err">Não foi possível enviar. Tente de novo.</p>' : ''}
              </li>`).join('')}</ul>
          </div>
          <div class="c-foot"><button type="button" class="c-btn c-btn--primary c-btn--block">${ico('refresh')}Tentar enviar agora</button></div>
          ${nav('envios', it.length)}
        </div>`;
      },

      painelRevisar(d) {
        const c = d.revisar.contagem;
        return `<div class="c-pan">
          ${rail('revisar')}
          <section class="c-list" aria-label="Visitas a revisar">
            <div class="c-list-h">
              <h1 class="c-title">Visitas a revisar</h1>
              <div class="c-stats">
                <div class="c-stat"><span class="c-stat-n">${c.revisar}</span><span class="c-stat-l">${ico('eye')}A revisar</span></div>
                <div class="c-stat c-stat--suspeita"><span class="c-stat-n">${c.suspeita}</span><span class="c-stat-l">${ico('alert')}Suspeitas</span></div>
                <div class="c-stat"><span class="c-stat-n">${c.aprovadas}</span><span class="c-stat-l">${ico('check')}Aprovadas</span></div>
              </div>
              <div class="c-filters">${sel('Estado', 'Todos')}${sel('Região', 'Todas')}${sel('Promotor', 'Todos')}</div>
            </div>
            <div class="c-colh c-rev-g" style="grid-template-columns:92px minmax(0,1fr) 82px;column-gap:12px"><span>Estado</span><span>Visita</span><span style="text-align:right">Quando</span></div>
            <ul class="c-rows">${d.revisar.linhas.map((l, i) => `
              <li><button type="button" class="c-row c-rev-g"${i === 0 ? ' aria-current="true"' : ''}>
                <span>${estado(l.estado)}</span>
                <span>
                  <span class="c-row-t">${l.pdv}<i>${l.clifor}</i></span>
                  <span class="c-row-s">${l.promotor} · ${l.regiao}</span>
                  ${l.sinais.length ? `<span class="c-row-sig">${l.sinais.map((s) => `<span>${ico(SIG_ICO(s))}${s}</span>`).join('')}</span>` : ''}
                </span>
                <span class="c-row-r">${l.quando}<b>Nota ${virg(l.nota)}</b></span>
              </button></li>`).join('')}</ul>
          </section>
          ${detalheRevisar(d.revisar.linhas[0])}
        </div>`;
      },

      painelAtraso(d) {
        const r = d.atraso.resumo;
        const linhas = [...d.atraso.linhas].sort((a, b) => b.dias - a.dias);
        return `<div class="c-pan">
          ${rail('atraso')}
          <section class="c-list" aria-label="PDVs em atraso">
            <div class="c-list-h">
              <h1 class="c-title">PDVs em atraso</h1>
              <div class="c-stats">
                <div class="c-stat"><span class="c-stat-n">${r.emAtraso}</span><span class="c-stat-l">${ico('clock')}Em atraso</span></div>
                <div class="c-stat"><span class="c-stat-n">${r.classeA}</span><span class="c-stat-l">Classe A</span></div>
                <div class="c-stat"><span class="c-stat-n">${r.classeB}</span><span class="c-stat-l">Classe B</span></div>
                <div class="c-stat"><span class="c-stat-n">${r.classeC}</span><span class="c-stat-l">Classe C</span></div>
              </div>
              <div class="c-filters">${sel('Classe', 'Todas')}${sel('Região', 'Todas')}${sel('Promotor', 'Todos')}</div>
            </div>
            <div class="c-colh" style="grid-template-columns:104px minmax(0,1fr) 92px;column-gap:12px"><span>Dias ${ico('arrowD')}</span><span>PDV</span><span style="text-align:right">Visitas</span></div>
            <ul class="c-rows">${linhas.map((l, i) => {
              const crit = l.dias >= 30;
              return `
              <li><button type="button" class="c-row c-atr-g"${i === 0 ? ' aria-current="true"' : ''}>
                <span class="c-dias${crit ? ' is-crit' : ''}"><b>${ico(crit ? 'alert' : 'clock')}${l.dias} dias</b><small>${crit ? 'Crítico' : 'em atraso'}</small></span>
                <span>
                  <span class="c-row-t">${l.pdv}<i>${l.clifor}</i></span>
                  <span class="c-row-s">Classe ${l.classe} · ${l.frequencia} · última ${l.ultima}</span>
                  <span class="c-row-s">${l.regiao} · ${l.promotor}</span>
                </span>
                <span class="c-row-r">${dots(l, false)}</span>
              </button></li>`;
            }).join('')}</ul>
          </section>
          ${detalheAtraso(linhas[0])}
        </div>`;
      },

      portal(d) {
        const p = d.portal, ex = p.exemplo, lim = p.limites;
        const justificativa = 'Lançamento do molho de tomate 340 g: queremos oferecer provas na entrada da loja no sábado, com duas promotoras e material de apoio.';
        const [aa, mm, dd] = ex.data.split('-');
        const minHandler = `var f=this.closest('.c-fld');var n=this.value.length;f.querySelector('.c-n').textContent=n;var m=f.querySelector('.c-min');m.classList.toggle('is-ok',n>=${lim.justificativaMin});f.querySelector('.c-falta').textContent=Math.max(0,${lim.justificativaMin}-n);`;
        return `<div class="c-spacer" aria-hidden="true"></div><div class="c-portal"><div class="c-pt">
          <div class="c-pt-top">${brand(d)}<span class="c-sub" style="font-size:14px">Portal público</span></div>
          <header class="c-pt-h">
            <h1>Pedir Degustação</h1>
            <p class="c-emp">Empresa: <b>${d.empresa}</b></p>
            <p class="c-intro">Preencha o pedido em poucos minutos. Ao enviar, você recebe um código para acompanhar.</p>
          </header>

          <section class="c-psec">
            <h2 class="c-psec-t"><span>1</span>Quem pede</h2>
            ${campo('Seu nome', 'Como você aparece para a equipe.', `<span class="c-in"><input type="text" value="${ex.nome}" autocomplete="name"></span>`)}
          </section>

          <section class="c-psec">
            <h2 class="c-psec-t"><span>2</span>Onde e quando</h2>
            ${campo('PDV', 'Um PDV por pedido.', `<span class="c-in"><select>${p.pdvs.map((x, i) => `<option${i === 2 ? ' selected' : ''}>${x}</option>`).join('')}</select>${ico('chevD')}</span>`)}
            ${campo('Data da Degustação', 'Informe o dia previsto.', `<span class="c-in"><input type="text" value="${dd}/${mm}/${aa}" inputmode="numeric">${ico('calendar')}</span>`)}
          </section>

          <section class="c-psec">
            <h2 class="c-psec-t"><span>3</span>O que será feito</h2>
            ${campo('Produto ou evento', `Até ${lim.produto} caracteres.`, `<span class="c-in"><input type="text" maxlength="${lim.produto}" value="${ex.produto}" oninput="this.closest('.c-fld').querySelector('.c-n').textContent=this.value.length"></span>
              <span class="c-meta2"><span></span><span><span class="c-n">${ex.produto.length}</span>/${lim.produto}</span></span>`)}
            ${campo('Justificativa', `Conte o motivo do pedido. De ${lim.justificativaMin} a ${lim.justificativaMax} caracteres.`, `<span class="c-in c-in--area"><textarea rows="4" maxlength="${lim.justificativaMax}" oninput="${minHandler}">${justificativa}</textarea></span>
              <span class="c-meta2"><span class="c-min${justificativa.length >= lim.justificativaMin ? ' is-ok' : ''}"><span class="c-ok">${ico('check')}Mínimo de ${lim.justificativaMin} atingido</span><span class="c-no">${ico('info')}Faltam <span class="c-falta">${Math.max(0, lim.justificativaMin - justificativa.length)}</span> para o mínimo</span></span><span><span class="c-n">${justificativa.length}</span>/${lim.justificativaMax}</span></span>`)}
          </section>

          <section class="c-psec">
            <h2 class="c-psec-t"><span>4</span>Anexo e verificação</h2>
            ${campo('Anexo (opcional)', `PDF de até ${lim.anexoMb} MB.`, `<span class="c-file"><input type="file" accept="application/pdf" class="c-sr"><span class="c-btn c-btn--ghost">${ico('clip')}Escolher PDF</span><span class="c-file-n">Nenhum arquivo escolhido</span></span>`)}
            ${campo('Verificação de segurança', 'Confirme que você não é um robô.', `<span class="c-robot"><span class="c-robot-box" aria-hidden="true"></span><span class="c-robot-t">Não sou um robô</span><span class="c-robot-s">${ico('shield')}Verificação<br>de segurança</span></span>`)}
          </section>

          <div class="c-send">
            <button type="button" class="c-btn c-btn--primary">Enviar pedido ${ico('arrowR')}</button>
            <a href="#" class="c-link" onclick="return false">Já tenho um código de acompanhamento</a>
          </div>
        </div></div>`;
      },
    },
  };
})();
