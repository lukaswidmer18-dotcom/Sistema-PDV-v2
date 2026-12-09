// PROTÓTIPO DESCARTÁVEL. Uma só marcação por tela: o Tátil e o Neobrutalismo recebem o MESMO HTML,
// então a comparação é só de estilo. Estrutura e conteúdo vêm do ticket "Telas e navegação do app do Promotor".
// Nomes, PDVs e números são fictícios.
(function () {
  const P = '<svg viewBox="0 0 96 96" focusable="false"><path d="M37 68V25h13a14 14 0 0 1 0 28H37"/></svg>';
  const ICO_LOJA = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M3 9l1.5-5h15L21 9M3 9h18v11H3zM9 20v-6h6v6"/></svg>';
  const ICO_VOLTAR = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  const passos = (...c) => `<div class="pdv-steps">${c.map((x) => `<span class="${x}"></span>`).join('')}</div>`;
  const etapa = (nome, sub) =>
    `<div class="pdv-card" style="padding:8px 10px;display:flex;gap:8px;align-items:center"><span class="pdv-tile pdv-tile--done">✓</span><span style="display:flex;flex-direction:column"><b style="font-size:13px">${nome}</b><span class="muted" style="font-size:12px">${sub}</span></span></div>`;
  const pdv = (n, nome, rua) =>
    `<a href="#" class="pdv-card" style="display:flex;align-items:center;gap:12px"><span class="pdv-tile">${n}</span><span style="display:flex;flex-direction:column"><span style="font-size:16px;font-weight:var(--pdv-fw-bold)">${nome}</span><span class="muted" style="font-size:13px">${rua}</span></span></a>`;

  const TELAS = {
    rota: () => `
<div class="phone pdv-surface-app">
  <div style="padding:22px 18px 10px;display:flex;justify-content:space-between;align-items:center">
    <div style="display:flex;align-items:center;gap:10px">
      <button class="pdv-btn pdv-btn--secondary pdv-btn--icon" aria-label="Perfil">MS</button>
      <div style="display:flex;flex-direction:column"><span class="muted" style="font-size:13px">Terça, 8 dez</span><span style="font-size:calc(17px * var(--nb-k, 1));font-weight:var(--pdv-fw-black)">Bom dia, Marcos</span></div>
    </div>
    <button class="pdv-btn pdv-btn--accent pdv-btn--sm">2 a enviar</button>
  </div>
  <div style="padding:10px 18px 0;display:flex;align-items:flex-end;gap:12px"><span class="t-hero"><span class="n">3</span><span class="d">/8</span></span><span style="font-size:calc(16px * var(--nb-k, 1));font-weight:var(--pdv-fw-bold);padding-bottom:8px">PDVs hoje</span></div>
  <div style="margin:16px 18px 0">${passos('is-done', 'is-done', 'is-done', 'is-now', '', '', '', '')}</div>
  <a href="#" class="pdv-card" style="margin:16px 16px 0;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;gap:8px"><span class="eyebrow" style="white-space:nowrap">Seu mês</span><span style="font-size:13px;font-weight:var(--pdv-fw-bold);white-space:nowrap">Nota 82 · Cob. 91% · 12º de 40</span></a>
  <div class="pdv-card pdv-card--hero" style="margin:16px 16px 0;display:flex;flex-direction:column;gap:12px">
    <div style="display:flex;align-items:center;gap:12px">
      <span class="pdv-tile pdv-tile--lg">${ICO_LOJA}</span>
      <div style="display:flex;flex-direction:column;gap:4px"><span class="eyebrow eyebrow--pill">Agora · desde 10:42</span><h3 style="font-size:calc(24px * var(--nb-k, 1))">Super Vila Nova</h3></div>
    </div>
    <div style="display:flex;justify-content:space-between;font-size:14px;font-weight:var(--pdv-fw-bold)"><span>Obrigatórias</span><span>3 de 8</span></div>
    <div class="pdv-progress"><span style="width:38%"></span></div>
    <a href="#" class="pdv-btn pdv-btn--primary pdv-btn--main">Continuar visita</a>
  </div>
  <div style="padding:20px 18px 10px"><h3 style="font-size:calc(19px * var(--nb-k, 1))">Próximos</h3></div>
  <div style="flex:1;overflow:hidden;padding:0 16px 6px;display:flex;flex-direction:column;gap:12px">
    ${pdv(5, 'Mercearia São José', 'R. XV de Novembro, 88')}
    ${pdv(6, 'Hiper Oeste', 'Av. Tancredo Neves, 2100')}
    ${pdv(7, 'Mercado Popular', 'R. Goiás, 77')}
  </div>
  <nav class="pdv-tabbar"><a href="#" aria-current="page">Rota</a><a href="#">Jornada</a><a href="#">Histórico</a><a href="#">Perfil</a></nav>
</div>`,

    visita: () => `
<div class="phone pdv-surface-app">
  <div style="padding:20px 16px 8px;display:flex;align-items:center;gap:12px">
    <a href="#" class="pdv-btn pdv-btn--secondary pdv-btn--icon" aria-label="Voltar">${ICO_VOLTAR}</a>
    <div style="flex:1;display:flex;flex-direction:column"><h3 style="font-size:calc(21px * var(--nb-k, 1))">Super Vila Nova</h3><span class="muted" style="font-size:13px">Desde 10:42</span></div>
  </div>
  <div style="padding:8px 16px 0;display:flex;flex-direction:column;gap:6px"><div style="display:flex;justify-content:space-between;font-size:14px;font-weight:var(--pdv-fw-black)"><span>Obrigatórias</span><span>3 de 8</span></div><div class="pdv-progress"><span style="width:38%"></span></div></div>
  <div style="padding:16px 16px 0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">
    ${etapa('Foto de fachada', '10:43')}${etapa('Validades', '3 registros')}${etapa('Caixas abertas', '2 caixas')}${etapa('Ruptura', '12 produtos')}
  </div>
  <div class="pdv-card pdv-card--hero pdv-card--focus" style="margin:16px 16px 0;display:flex;flex-direction:column;gap:12px">
    <div style="display:flex;align-items:center;gap:10px"><span class="pdv-tile pdv-tile--accent" style="width:34px;height:34px">5</span><div style="display:flex;flex-direction:column"><h3 style="font-size:calc(19px * var(--nb-k, 1))">Foto da gôndola</h3><span class="muted" style="font-size:13px">Mostre a frente da gôndola inteira</span></div></div>
    <div class="muted" style="height:96px;border-radius:12px;border:2px dashed var(--pdv-ctl);display:flex;align-items:center;justify-content:center;font-weight:var(--pdv-fw-bold);font-size:14px">Nenhuma foto ainda</div>
    <a href="#" class="pdv-btn pdv-btn--primary pdv-btn--main">Tirar foto</a>
    <span class="muted" style="font-size:12px;text-align:center">Só pela câmera · data e hora gravadas na foto</span>
  </div>
  <div class="pdv-card" style="margin:16px 16px 0;padding:10px 12px;font-size:14px;font-weight:var(--pdv-fw-bold);box-shadow:none"><span class="muted">Depois: ponto extra, material de PDV e mais 2 · Preço (opcional)</span></div>
  <div style="flex:1"></div>
  <div style="padding:12px 16px 22px;background:var(--pdv-card);border-top:2px solid var(--pdv-line);display:flex;flex-direction:column;gap:10px"><button class="pdv-btn pdv-btn--primary pdv-btn--main" disabled style="font-size:17px">Encerrar visita</button><span class="muted" style="font-size:13px;font-weight:var(--pdv-fw-bold);text-align:center">Falta: Foto da gôndola, ponto extra e mais 3</span><a href="#" class="pdv-btn pdv-btn--secondary pdv-btn--sm" style="align-self:center">Não consegui concluir</a></div>
</div>`,

    // Painel: conteúdo já corrigido (sem "Mapa ao vivo", "Em trânsito" nem "GPS simulado"), conforme os tickets 06, 10 e 20.
    painel: () => `
<div style="display:flex;flex-wrap:wrap;border-radius:18px;overflow:hidden;border:2px solid var(--pdv-line)">
  <aside class="pdv-sidebar" style="flex:1 1 220px;padding:22px 14px;display:flex;flex-direction:column;gap:16px">
    <div class="pdv-brand"><span class="pdv-mark" aria-hidden="true">${P}</span>Primor</div>
    <button class="pdv-btn pdv-btn--primary" style="justify-content:space-between;--pdv-face:var(--pdv-side-line);--pdv-on:#fff">Empresa: Bello</button>
    <nav style="display:flex;flex-direction:column;gap:6px">
      <a href="#" aria-current="page">Visão geral</a><a href="#">Rotas</a><a href="#">PDVs</a><a href="#">Promotores</a>
      <a href="#">Aparelhos<span class="pdv-sidebar__badge">2</span></a><a href="#">Degustações<span class="pdv-sidebar__badge">3</span></a><a href="#">Relatórios</a>
    </nav>
  </aside>
  <main style="flex:999 1 520px;min-width:0;padding:26px 28px 32px;display:flex;flex-direction:column;gap:22px;background:var(--pdv-bg)">
    <div style="display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:center">
      <div><h3 style="font-size:calc(28px * var(--nb-k, 1))">Visão geral</h3><span class="muted" style="font-size:15px">Terça, 8 de dezembro · atualizado há 1 min</span></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="pdv-btn pdv-btn--secondary">Hoje</button><button class="pdv-btn pdv-btn--secondary">Todas as regiões</button><button class="pdv-btn pdv-btn--primary">+ Nova rota</button></div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:16px">
      <div class="pdv-card pdv-card--hero"><span class="muted" style="font-weight:var(--pdv-fw-bold)">Cobertura do dia</span><div class="pdv-kpi__value">62%</div><span class="muted" style="font-weight:var(--pdv-fw-bold);font-size:13px">31 de 50 PDVs</span></div>
      <div class="pdv-card pdv-card--hero"><span class="muted" style="font-weight:var(--pdv-fw-bold)">Execução Perfeita</span><div class="pdv-kpi__value">81</div><span style="color:var(--pdv-success-text);font-weight:var(--pdv-fw-bold);font-size:13px">+3 vs. semana passada</span></div>
      <div class="pdv-card pdv-card--hero"><span class="muted" style="font-weight:var(--pdv-fw-bold)">Promotores em campo</span><div class="pdv-kpi__value">9 de 11</div><span class="muted" style="font-weight:var(--pdv-fw-bold);font-size:13px">2 em almoço</span></div>
      <div class="pdv-card pdv-card--hero"><span class="muted" style="font-weight:var(--pdv-fw-bold)">Rupturas abertas</span><div class="pdv-kpi__value">14</div><span style="color:var(--pdv-danger-text);font-weight:var(--pdv-fw-bold);font-size:13px">+5 desde ontem</span></div>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">
      <div class="pdv-card pdv-card--hero" style="flex:999 1 480px;min-width:0">
        <h3 style="font-size:calc(19px * var(--nb-k, 1));margin-bottom:10px">Promotores agora</h3>
        <div style="overflow-x:auto"><table class="pdv-table" style="min-width:480px">
          <thead><tr><th>Promotor</th><th>Situação</th><th>PDV atual</th><th>Rota</th><th style="text-align:right">Nota</th></tr></thead>
          <tbody>
            <tr><td><b>Marcos S.</b></td><td><span class="pdv-chip pdv-chip--info">Em visita</span></td><td>Super Vila Nova</td><td>3/8</td><td style="text-align:right"><b>82</b></td></tr>
            <tr><td><b>Ana P.</b></td><td><span class="pdv-chip pdv-chip--danger">Aparelho bloqueado</span></td><td>—</td><td>0/7</td><td style="text-align:right">—</td></tr>
            <tr><td><b>João L.</b></td><td><span class="pdv-chip pdv-chip--info">Em visita</span></td><td>Hiper Oeste</td><td>5/9</td><td style="text-align:right"><b>88</b></td></tr>
            <tr><td><b>Carla M.</b></td><td><span class="pdv-chip pdv-chip--info">Em visita</span></td><td>Atacado Norte</td><td>4/6</td><td style="text-align:right"><b>79</b></td></tr>
            <tr><td><b>Bruna K.</b></td><td><span class="pdv-chip pdv-chip--neutral">Almoço</span></td><td>—</td><td>4/7</td><td style="text-align:right"><b>85</b></td></tr>
            <tr><td><b>Rafael T.</b></td><td><span class="pdv-chip pdv-chip--success">Rota encerrada</span></td><td>—</td><td>8/8</td><td style="text-align:right"><b>71</b></td></tr>
          </tbody>
        </table></div>
      </div>
      <div style="flex:1 1 280px;min-width:0;display:flex;flex-direction:column;gap:14px">
        <h3 style="font-size:calc(19px * var(--nb-k, 1))">Precisa de você</h3>
        <div class="pdv-card pdv-card--hero pdv-card--alert" style="display:flex;flex-direction:column;gap:10px">
          <span class="eyebrow" style="color:var(--pdv-accent-text)">Liberação de aparelho · 2</span>
          <b style="font-size:16px">Ana P. tentou entrar de um aparelho novo</b>
          <span class="muted" style="font-size:13px">Hoje, 07:58 · aparelho antigo: Moto G54</span>
          <div style="display:flex;gap:10px"><button class="pdv-btn pdv-btn--primary" style="flex:1">Liberar</button><button class="pdv-btn pdv-btn--secondary" style="flex:1">Recusar</button></div>
        </div>
        <div class="pdv-card"><b>1 visita a revisar</b><br><span class="muted" style="font-size:13px">Fachada com justificativa · Rafael T.</span></div>
        <div class="pdv-card"><b>3 degustações aguardando</b><br><span class="muted" style="font-size:13px">A mais próxima em 4 dias</span></div>
      </div>
    </div>
  </main>
</div>`,

    componentes: (p) => `
<div style="display:flex;flex-direction:column;gap:22px">
  <div class="swatch-line">
    <button class="pdv-btn pdv-btn--primary">Primário</button>
    <button class="pdv-btn pdv-btn--accent">Destaque</button>
    <button class="pdv-btn pdv-btn--secondary">Secundário</button>
    <button class="pdv-btn pdv-btn--soft">Suave</button>
    <button class="pdv-btn pdv-btn--soft pdv-btn--sm">Aprovar</button>
    <button class="pdv-btn pdv-btn--secondary pdv-btn--sm">Reprovar</button>
    <button class="pdv-btn pdv-btn--primary" disabled>Desabilitado</button>
  </div>
  <div class="swatch-line">
    <span class="pdv-chip pdv-chip--info">Em visita</span><span class="pdv-chip pdv-chip--warn">Envio pendente</span><span class="pdv-chip pdv-chip--neutral">Almoço</span>
    <span class="pdv-chip pdv-chip--danger">Aparelho bloqueado</span><span class="pdv-chip pdv-chip--success">Rota encerrada</span>
  </div>
  <div style="max-width:380px;display:flex;flex-direction:column;gap:14px">
    <div><label class="pdv-label" for="${p}-nome">Nome do vendedor</label><input id="${p}-nome" class="pdv-field" type="text" value="Ana Souza" autocomplete="off"><p class="pdv-help">Como aparece no termo de Degustação.</p></div>
    <div><label class="pdv-label" for="${p}-obs">Motivo</label><input id="${p}-obs" class="pdv-field" type="text" aria-invalid="true" value="" autocomplete="off"><p class="pdv-error">Escreva o motivo para continuar.</p></div>
    <button class="pdv-btn pdv-btn--primary pdv-btn--main">Continuar visita</button>
    <div style="display:flex;flex-direction:column;gap:8px"><div style="display:flex;justify-content:space-between;font-size:14px;font-weight:var(--pdv-fw-black)"><span>Obrigatórias</span><span>4 de 9</span></div><div class="pdv-progress"><span style="width:44%"></span></div></div>
  </div>
</div>`,
  };

  // sombra (preta|azul|laranja) só para a seção "Sombra no escuro": o palco fica escuro mesmo com a página no claro.
  const tela = (nome, estilo, idx, sombra) => `<div class="${estilo === 'neo' ? 'neo ' : ''}${sombra ? `sh-${sombra} ` : ''}stage ${nome === 'rota' || nome === 'visita' ? 'stage--phone' : 'stage--wide'}"${sombra ? ' data-theme="dark"' : ''}>${TELAS[nome](`${estilo}${idx}`)}</div>`;

  document.querySelectorAll('[data-tela]').forEach((el, i) => {
    const estilo = el.dataset.estilo;
    el.innerHTML = tela(el.dataset.tela, estilo, i, el.dataset.sombra);
  });
})();
