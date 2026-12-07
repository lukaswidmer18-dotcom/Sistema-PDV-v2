// PROTÓTIPO DESCARTÁVEL. Direção D · Preto e branco, pílulas (clone fiel do DESIGN.md "Uber").
// Script comum (sem módulos). Estilos em d.css, tudo sob .v-d. Dados fictícios vindos de window.PDV_DATA.
(() => {
  /* ---------- Ícones: estilo Lucide, viewBox 24, só traço (largura do traço fica no CSS) ---------- */
  const P = {
    mapPin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
    clipboardCheck: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    camera: '<path d="M14 4h-4L8.2 6.7A2 2 0 0 1 6.5 7.6H4a2 2 0 0 0-2 2V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9.6a2 2 0 0 0-2-2h-2.5a2 2 0 0 1-1.7-.9z"/><circle cx="12" cy="13" r="3.5"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    undo: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    upload: '<path d="M12 3v12"/><path d="m17 8-5-5-5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
    download: '<path d="M12 15V3"/><path d="m7 10 5 5 5-5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    circleX: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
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
  };
  const ico = (n) => `<svg class="d-i${n === 'loader' ? ' d-i--spin' : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[n]}</svg>`;
  const SYM = '<span class="d-sym" aria-hidden="true"></span>';
  const brand = (d) => `<span class="d-brand">${SYM}<span class="d-brand-t">${d.produto}</span></span>`;
  const virg = (n) => Number(n).toFixed(1).replace('.', ',');
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const iniciais = (nome) => nome.split(' ').map((p) => p[0]).slice(0, 2).join('');
  const chip = (k, ic, txt) => `<span class="d-chip d-chip--${k}">${ico(ic)}${txt}</span>`;

  /* ---------- Ilustração em SVG (sem imagens externas): fachada de PDV em cinzas ---------- */
  const fachada = (i) => {
    const v = i % 3;
    const door = [140, 64, 216][v];
    const wins = [[64, 60], [136, 56], [56, 56]][v].concat(v === 0 ? [196] : v === 1 ? [208] : [128]);
    const bar = [112, 80, 136][v];
    const win = (x, w) => `<rect class="a-win" x="${x}" y="134" width="${w}" height="44"/><path class="a-ol" d="M${x + w / 2} 134v44M${x} 156h${w}"/>`;
    return `<svg class="d-art" viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <rect class="a-bg" width="320" height="240"/><rect class="a-gr" y="196" width="320" height="44"/>
      <rect class="a-wall" x="40" y="64" width="240" height="132"/>
      <rect class="a-sign" x="40" y="64" width="240" height="34"/><rect class="a-bar" x="${160 - bar / 2}" y="76" width="${bar}" height="10" rx="5"/>
      ${Array.from({ length: 12 }, (_, k) => `<rect class="${k % 2 ? 'a-wall' : 'a-win'}" x="${40 + k * 20}" y="98" width="20" height="18"/>`).join('')}
      <path class="a-ol" d="M40 98h240M40 116h240"/><rect class="a-ol" x="40" y="64" width="240" height="132"/>
      ${win(wins[0], wins[1])}${win(wins[2], wins[1])}
      <rect class="a-door" x="${door}" y="128" width="40" height="68"/><rect class="a-ol" x="${door}" y="128" width="40" height="68"/><circle class="a-knob" cx="${door + 32}" cy="164" r="2.5"/>
    </svg>`;
  };

  /* ---------- App: peças comuns ---------- */
  const avatar = (d) => `<button type="button" class="d-iconbtn d-iconbtn--ini" aria-label="Conta de ${d.promotor.nome}">${iniciais(d.promotor.nome)}</button>`;
  const topo = (d) => `<header class="d-top">${brand(d)}${avatar(d)}</header>`;
  const NAV = [['rota', 'route', 'Rota'], ['visita', 'clipboardCheck', 'Visita'], ['envios', 'upload', 'Envios'], ['conta', 'user', 'Conta']];
  const nav = (ativo, pend) => `<nav class="d-nav" aria-label="Principal">${NAV.map(([id, ic, nome]) => `
      <button type="button" class="d-nav-i"${id === ativo ? ' aria-current="page"' : ''}>
        <span class="d-nav-ic">${ico(ic)}${id === 'envios' && pend ? `<span class="d-nav-n"><span class="d-sr">Pendentes: </span>${pend}</span>` : ''}</span>
        <span class="d-nav-l">${nome}</span>
      </button>`).join('')}</nav>`;
  const segs = (itens, cls) => `<ol class="d-segs" aria-hidden="true">${itens.map((c) => `<li class="${cls(c)}"></li>`).join('')}</ol>`;
  // Passos da visita: feito = cheio, atual = vazado, pendente = trilho (mesma gramática da rota)
  const passoSegs = (v) => `<ol class="d-segs" aria-hidden="true">${v.passos.map((_, i) => `<li class="${i + 1 < v.passo ? 'is-feito' : i + 1 === v.passo ? 'is-atual' : ''}"></li>`).join('')}</ol>`;

  /* ---------- App: rota ---------- */
  const linhaProxima = (r) => `<li><button type="button" class="d-row">
      <span class="d-row-t d-tn"><span class="d-sr">Janela </span>${r.janela}</span>
      <span class="d-row-b"><span class="d-row-n">${r.pdv}</span><span class="d-row-m">${r.bairro} · Classe ${r.classe} · ${r.dist}</span></span>
      ${ico('chevR')}</button></li>`;
  const linhaFeita = (r) => `<li><button type="button" class="d-row">
      <span class="d-row-t"><span class="d-done">${ico('check')}</span></span>
      <span class="d-row-b"><span class="d-row-n">${r.pdv}</span><span class="d-row-m">Concluída · ${r.bairro} · nota <span class="d-tn">${virg(r.nota)}</span></span></span>
      ${ico('chevR')}</button></li>`;

  window.Variants = window.Variants || {};
  window.Variants.d = {
    nome: 'D · Preto e branco, pílulas',
    resumo: 'Duo preto e branco: preto só no que converte, pílula em todo elemento interativo, cartões a 16 px, faixas pretas como polaridade invertida e títulos em Geist 700 sem tracking.',
    render: {
      appRota(d) {
        const total = d.rota.length;
        const feitas = d.rota.filter((r) => r.estado === 'concluida');
        const agora = d.rota.find((r) => r.estado === 'andamento');
        const prox = d.rota.filter((r) => r.estado === 'pendente');
        const v = d.visita;
        const pend = d.sync.itens.length;
        return `<div class="d-app">
          <div class="d-scroll">
            ${topo(d)}
            <div class="d-intro">
              <p class="d-sub">${cap(d.dia.extenso)} · ${d.promotor.regiao}</p>
              <h1 class="d-h1">Rota de hoje</h1>
            </div>
            <div class="d-prog">
              <p class="d-prog-t"><strong class="d-tn">${feitas.length} de ${total}</strong> concluídas</p>
              ${segs(d.rota, (r) => `is-${r.estado}`)}
              <p class="d-prog-s">${agora ? '1 em andamento · ' : ''}${prox.length} pendentes</p>
            </div>
            <button type="button" class="d-pillrow">${ico(d.sync.online ? 'upload' : 'wifiOff')}
              <span class="d-pr-b"><span class="d-pr-t">${d.sync.online ? 'Com internet' : 'Sem internet'}</span><span class="d-pr-s">${pend} envios pendentes</span></span>${ico('chevR')}</button>
            ${agora ? `<h2 class="d-h2">Agora</h2>
            <article class="d-focus" aria-label="Visita em andamento">
              ${chip('band', 'mapPin', 'Em andamento')}
              <div><h3 class="d-focus-n">${agora.pdv}</h3><p class="d-focus-m">${agora.bairro} · Classe ${agora.classe}</p></div>
              <ul class="d-facts">
                <li>${ico('clock')}<span>Janela <span class="d-tn">${agora.janela}</span></span></li>
                <li>${ico('mapPin')}<span>${agora.dist === '0 m' ? 'No local' : agora.dist}</span></li>
              </ul>
              <div class="d-focus-p">
                <p><strong class="d-tn">Passo ${v.passo} de ${v.passos.length}</strong> · ${v.passos[v.passo - 1]}</p>
                ${passoSegs(v)}
              </div>
            </article>` : ''}
            <h2 class="d-h2">Próximas</h2>
            <ul class="d-list">${prox.map(linhaProxima).join('')}</ul>
            <h2 class="d-h2">Concluídas</h2>
            <ul class="d-list">${feitas.map(linhaFeita).join('')}</ul>
          </div>
          <div class="d-dock">
            <button type="button" class="d-btn d-btn--primary d-btn--lg d-btn--block">Continuar visita ${ico('arrowR')}</button>
            ${nav('rota', pend)}
          </div>
        </div>`;
      },

      appVisita(d) {
        const v = d.visita;
        const rt = d.rota.find((r) => r.clifor === v.clifor) || {};
        const ok = v.checklist.filter((c) => c.ok).length;
        return `<div class="d-app">
          <div class="d-scroll">
            <header class="d-top">
              <button type="button" class="d-iconbtn" aria-label="Voltar para a rota">${ico('chevL')}</button>
              ${chip('plain', d.sync.online ? 'upload' : 'wifiOff', d.sync.online ? 'Salvando na nuvem' : 'Salvo no celular')}
            </header>
            <div class="d-intro">
              <p class="d-sub">Clifor <span class="d-tn">${v.clifor}</span>${rt.bairro ? ` · ${rt.bairro}` : ''}${rt.classe ? ` · Classe ${rt.classe}` : ''}</p>
              <h1 class="d-h1">${v.pdv}</h1>
            </div>
            <div class="d-prog">
              <p class="d-prog-t"><strong class="d-tn">Passo ${v.passo} de ${v.passos.length}</strong> · ${v.passos[v.passo - 1]}</p>
              ${passoSegs(v)}
              <p class="d-prog-s">${v.passos[v.passo] ? `Depois: ${v.passos[v.passo]}` : 'Último passo'}</p>
            </div>
            <section aria-label="${v.passos[1]}">
              <div class="d-sec-h"><h2 class="d-h2">${v.passos[1]}</h2>${chip('warn', 'alert', 'Falta tirar')}</div>
              <div class="d-cam" role="img" aria-label="Visor da câmera. Enquadre a fachada inteira.">
                ${fachada(0)}<i class="d-br d-br--a"></i><i class="d-br d-br--b"></i><i class="d-br d-br--c"></i><i class="d-br d-br--d"></i>
                <span class="d-float">Enquadre a fachada inteira</span>
              </div>
            </section>
            <section aria-label="${v.passos[2]}">
              <div class="d-sec-h"><h2 class="d-h2">${v.passos[2]}</h2>${chip('plain', 'clipboardCheck', `<span class="d-tn">${ok} de ${v.checklist.length}</span>&nbsp;ok`)}</div>
              <ul class="d-ck-l">${v.checklist.map((c) => `
                <li><button type="button" class="d-ck" role="checkbox" aria-checked="${c.ok}" onclick="this.setAttribute('aria-checked', this.getAttribute('aria-checked') !== 'true')">
                  <span class="d-ck-box">${ico('check')}</span><span class="d-ck-t">${c.texto}</span>
                  <span class="d-ck-s"><span class="d-on">Ok</span><span class="d-off">${ico('alert')}Falta</span></span>
                </button></li>`).join('')}</ul>
            </section>
          </div>
          <div class="d-dock d-dock--flow">
            <button type="button" class="d-btn d-btn--primary d-btn--lg d-btn--block">${ico('camera')}Tirar foto da fachada</button>
          </div>
        </div>`;
      },

      appSync(d) {
        const it = d.sync.itens;
        const n = (e) => it.filter((x) => x.estado === e).length;
        const E = { esperando: ['plain', 'hourglass', 'Esperando'], enviando: ['plain', 'loader', 'Enviando'], erro: ['err', 'circleX', 'Erro'] };
        const T = { Visita: 'clipboardCheck', Foto: 'camera' };
        const resumo = [[n('esperando'), 'esperando'], [n('enviando'), 'enviando'], [n('erro'), 'com erro']].filter((x) => x[0]).map((x) => `${x[0]} ${x[1]}`).join(' · ');
        return `<div class="d-app">
          <div class="d-scroll">
            ${topo(d)}
            <div class="d-intro"><h1 class="d-h1">Envios</h1></div>
            <div class="d-focus d-focus--off" role="status">
              <span class="d-focus-ic">${ico(d.sync.online ? 'upload' : 'wifiOff')}</span>
              <div><h2 class="d-focus-n d-focus-n--sm">${d.sync.online ? 'Com internet' : 'Sem internet'}</h2>
              <p class="d-focus-m">${d.sync.online ? 'Os itens da fila estão sendo enviados.' : 'Suas visitas ficam salvas no celular e seguem quando o sinal voltar.'}</p></div>
            </div>
            <div class="d-count"><h2 class="d-h2 d-h2--md"><span class="d-tn">${it.length}</span> itens aguardando envio</h2><p class="d-sub">${resumo}</p></div>
            <ul class="d-list d-list--q">${it.map((x) => `
              <li class="d-q">
                <span class="d-q-ic">${ico(T[x.tipo])}</span>
                <div class="d-q-b">
                  <div class="d-q-top"><span class="d-q-tipo">${x.tipo} · <span class="d-tn">${x.quando}</span></span>${chip(...E[x.estado])}</div>
                  <p class="d-q-alvo">${x.alvo}</p>
                  <p class="d-q-det">${x.detalhe}</p>
                  ${x.estado === 'erro' ? `<p class="d-q-err">${ico('alert')}Não foi possível enviar. Tente de novo.</p>` : ''}
                </div>
              </li>`).join('')}</ul>
          </div>
          <div class="d-dock">
            <button type="button" class="d-btn d-btn--primary d-btn--lg d-btn--block">${ico('refresh')}Tentar enviar agora</button>
            ${nav('envios', it.length)}
          </div>
        </div>`;
      },

      painelRevisar(d) {
        const c = d.revisar.contagem;
        const EST = { revisar: ['plain', 'eye', 'A revisar'], suspeita: ['err', 'alert', 'Suspeita'], aprovada: ['ok', 'check', 'Aprovada'] };
        const SIG = (s) => (s.startsWith('Foto') ? 'copy' : s.startsWith('Fora') ? 'mapPin' : 'clock');
        const linhas = d.revisar.linhas.map((l, i) => `
          <tr>
            <td><span class="d-thumb">${fachada(i)}</span></td>
            <td><span class="d-pdv"><span class="d-pdv-n">${l.pdv}</span><span class="d-code d-tn">${l.clifor}</span></span><span class="d-pdv-s">${l.promotor} · ${l.regiao}</span></td>
            <td>${l.sinais.length ? `<span class="d-stack">${l.sinais.map((s) => chip('plain', SIG(s), s)).join('')}</span>` : `<span class="d-none">${ico('check')}Sem sinais</span>`}</td>
            <td class="d-tn d-nowrap">${l.quando}</td>
            <td class="d-num d-tn">${virg(l.nota)}</td>
            <td>${chip(...EST[l.estado])}</td>
            <td><span class="d-acts">${l.estado === 'aprovada'
              ? `<button type="button" class="d-btn d-btn--soft">${ico('undo')}Reabrir</button>`
              : `<button type="button" class="d-btn d-btn--soft">${ico('check')}Aprovar</button><button type="button" class="d-btn d-btn--soft">${ico('x')}Reprovar</button>`}</span></td>
          </tr>`).join('');
        return `<div class="d-pan">
          ${painelTopo(d, 'revisar')}
          ${faixa('Visitas a revisar', cap(d.dia.extenso), [[c.revisar, 'A revisar', 'eye', ''], [c.suspeita, 'Suspeitas', 'alert', 'is-err'], [c.aprovadas, 'Aprovadas', 'check', '']], 'Revisar próxima', 'arrowR')}
          <div class="d-wrap d-body">
            <div class="d-filters">${sel('Estado', 'Todos')}${sel('Região', 'Todas')}${sel('Promotor', 'Todos')}</div>
            <table class="d-tbl d-tbl--rev">
              <caption class="d-sr">Visitas a revisar</caption>
              <colgroup><col class="c-foto"><col><col class="c-sin"><col class="c-qd"><col class="c-nt"><col class="c-es"><col class="c-ac"></colgroup>
              <thead><tr><th scope="col"><span class="d-sr">Foto</span></th><th scope="col">Visita</th><th scope="col">Sinais</th><th scope="col">Quando</th><th scope="col" class="d-num">Nota</th><th scope="col">Estado</th><th scope="col"><span class="d-sr">Ações</span></th></tr></thead>
              <tbody>${linhas}</tbody>
            </table>
          </div>
        </div>`;
      },

      painelAtraso(d) {
        const r = d.atraso.resumo;
        const linhas = [...d.atraso.linhas].sort((a, b) => b.dias - a.dias);
        const max = Math.max(...linhas.map((l) => l.dias));
        const corpo = linhas.map((l) => {
          const crit = l.dias >= 30;
          const sem = l.promotor === 'Sem Promotor';
          return `
          <tr>
            <td><span class="d-dias${crit ? ' is-crit' : ''}"><span class="d-dias-l"><b class="d-tn">${l.dias} dias</b>${crit ? chip('err', 'alert', 'Crítico') : ''}</span>
              <span class="d-bar" aria-hidden="true"><i style="width:${Math.round((l.dias / max) * 100)}%"></i></span></span></td>
            <td><span class="d-pdv"><span class="d-pdv-n">${l.pdv}</span></span><span class="d-pdv-s">Clifor <span class="d-tn">${l.clifor}</span></span></td>
            <td><span class="d-class"><span class="d-sr">Classe </span>${l.classe}</span></td>
            <td>${l.frequencia}</td>
            <td class="d-tn d-nowrap">${l.ultima}</td>
            <td>${l.regiao}</td>
            <td>${sem ? chip('warn', 'user', 'Sem Promotor') : l.promotor}</td>
            <td><span class="d-acts">${sem
              ? `<button type="button" class="d-btn d-btn--soft">${ico('user')}Atribuir</button>`
              : `<button type="button" class="d-btn d-btn--soft">${ico('route')}Ver rota</button>`}</span></td>
          </tr>`;
        }).join('');
        return `<div class="d-pan">
          ${painelTopo(d, 'atraso')}
          ${faixa('PDVs em atraso', cap(d.dia.extenso), [[r.emAtraso, 'Em atraso', 'clock', ''], [r.classeA, 'Classe A', '', ''], [r.classeB, 'Classe B', '', ''], [r.classeC, 'Classe C', '', '']], 'Exportar lista', 'download')}
          <div class="d-wrap d-body">
            <div class="d-filters">${sel('Classe', 'Todas')}${sel('Região', 'Todas')}${sel('Promotor', 'Todos')}</div>
            <table class="d-tbl d-tbl--atr">
              <caption class="d-sr">PDVs em atraso</caption>
              <colgroup><col class="c-dias"><col><col class="c-cl"><col class="c-fq"><col class="c-ul"><col class="c-rg"><col class="c-pr"><col class="c-ac2"></colgroup>
              <thead><tr><th scope="col" aria-sort="descending">Atraso${ico('arrowD')}</th><th scope="col">PDV</th><th scope="col">Classe</th><th scope="col">Frequência</th><th scope="col">Última visita</th><th scope="col">Região</th><th scope="col">Promotor</th><th scope="col"><span class="d-sr">Ações</span></th></tr></thead>
              <tbody>${corpo}</tbody>
            </table>
          </div>
        </div>`;
      },

      portal(d) {
        const p = d.portal, ex = p.exemplo, lim = p.limites;
        const justificativa = 'Lançamento do molho de tomate 340 g: queremos oferecer provas na entrada da loja no sábado, com duas promotoras e material de apoio.';
        const [aa, mm, dd] = ex.data.split('-');
        const minH = `var f=this.closest('.d-fld');var n=this.value.length;f.querySelector('.d-n').textContent=n;f.querySelector('.d-min').classList.toggle('is-ok',n>=${lim.justificativaMin});f.querySelector('.d-falta').textContent=Math.max(0,${lim.justificativaMin}-n);`;
        const campo = (rot, ajuda, corpo) => `<label class="d-fld"><span class="d-fld-l">${rot}</span><span class="d-fld-h">${ajuda}</span>${corpo}</label>`;
        return `<div class="d-portal">
          <div class="d-pt-band"><div class="d-pt-in">
            <div class="d-pt-top">${brand(d)}<span class="d-pt-badge">Portal público</span></div>
            <h1 class="d-h1 d-h1--xl">Pedir Degustação</h1>
            <p class="d-pt-lead">Empresa: <strong>${d.empresa}</strong>. Preencha o pedido em poucos minutos. Ao enviar, você recebe um código para acompanhar.</p>
          </div></div>
          <form class="d-pt-card" onsubmit="return false" novalidate>
            ${campo('Seu nome', 'Como você aparece para a equipe.', `<span class="d-in"><input type="text" value="${ex.nome}" autocomplete="name"></span>`)}
            ${campo('PDV', 'Um PDV por pedido.', `<span class="d-in"><select>${p.pdvs.map((x, i) => `<option${i === 2 ? ' selected' : ''}>${x}</option>`).join('')}</select>${ico('chevD')}</span>`)}
            ${campo('Data da Degustação', 'Informe o dia previsto.', `<span class="d-in"><input type="text" value="${dd}/${mm}/${aa}" inputmode="numeric">${ico('calendar')}</span>`)}
            ${campo('Produto ou evento', `Até ${lim.produto} caracteres.`, `<span class="d-in"><input type="text" maxlength="${lim.produto}" value="${ex.produto}" oninput="this.closest('.d-fld').querySelector('.d-n').textContent=this.value.length"></span>
              <span class="d-fld-m"><span></span><span class="d-tn"><span class="d-n">${ex.produto.length}</span>/${lim.produto}</span></span>`)}
            ${campo('Justificativa', `Conte o motivo do pedido. De ${lim.justificativaMin} a ${lim.justificativaMax} caracteres.`, `<span class="d-in d-in--area"><textarea rows="4" maxlength="${lim.justificativaMax}" oninput="${minH}">${justificativa}</textarea></span>
              <span class="d-fld-m"><span class="d-min${justificativa.length >= lim.justificativaMin ? ' is-ok' : ''}"><span class="d-ok">${ico('check')}Mínimo de ${lim.justificativaMin} atingido</span><span class="d-no">${ico('info')}Faltam <span class="d-falta d-tn">${Math.max(0, lim.justificativaMin - justificativa.length)}</span> para o mínimo</span></span><span class="d-tn"><span class="d-n">${justificativa.length}</span>/${lim.justificativaMax}</span></span>`)}
            ${campo('Anexo (opcional)', `PDF de até ${lim.anexoMb} MB.`, `<span class="d-file"><input type="file" accept="application/pdf" class="d-sr"><span class="d-btn d-btn--soft">${ico('clip')}Escolher PDF</span><span class="d-file-n">Nenhum arquivo escolhido</span></span>`)}
            ${campo('Verificação de segurança', 'Confirme que você não é um robô.', `<span class="d-robot"><span class="d-robot-box" aria-hidden="true"></span><span class="d-robot-t">Não sou um robô</span><span class="d-robot-s">${ico('shield')}Verificação</span></span>`)}
            <div class="d-send">
              <button type="button" class="d-btn d-btn--primary d-btn--lg d-btn--block">Enviar pedido ${ico('arrowR')}</button>
              <a href="#" class="d-link-t" onclick="return false">Já tenho um código de acompanhamento</a>
            </div>
          </form>
          <footer class="d-pt-foot"><div class="d-pt-in">${brand(d)}<span class="d-pt-fn">Portal público da Degustação · ${d.empresa}</span></div></footer>
        </div>`;
      },
    },
  };

  /* ---------- Painel: peças comuns ---------- */
  function painelTopo(d, ativo) {
    const TOP = [['revisar', 'Visitas a revisar'], ['atraso', 'PDVs em atraso'], ['rotas', 'Rotas'], ['pdvs', 'PDVs'], ['promotores', 'Promotores'], ['relatorios', 'Relatórios']];
    return `<header class="d-nav-bar"><div class="d-wrap d-nav-in">
      ${brand(d)}
      <nav class="d-links" aria-label="Seções do painel">${TOP.map(([id, nome]) => `<button type="button" class="d-link"${id === ativo ? ' aria-current="page"' : ''}>${nome}</button>`).join('')}</nav>
      <div class="d-nav-r"><span class="d-emp">${ico('store')}${d.empresa}</span><button type="button" class="d-iconbtn" aria-label="Conta">${ico('user')}</button></div>
    </div></header>`;
  }
  function faixa(titulo, sub, stats, cta, ctaIco) {
    return `<section class="d-band" aria-label="${titulo}"><div class="d-wrap d-band-in">
      <div class="d-band-t"><h1 class="d-h1 d-h1--xl">${titulo}</h1><p class="d-band-s">${sub}</p></div>
      <dl class="d-stats">${stats.map(([n, l, ic, cls]) => `<div class="d-stat ${cls}"><dt>${ic ? ico(ic) : ''}${l}</dt><dd class="d-tn">${n}</dd></div>`).join('')}</dl>
      <button type="button" class="d-btn d-btn--band">${cta}${ico(ctaIco)}</button>
    </div></section>`;
  }
  function sel(rot, val) {
    return `<button type="button" class="d-sel"><span class="d-sel-l">${rot}:</span><span>${val}</span>${ico('chevD')}</button>`;
  }
})();
