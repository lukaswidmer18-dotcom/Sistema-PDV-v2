import pptxgen from 'pptxgenjs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pptx = new pptxgen();
pptx.layout = 'LAYOUT_WIDE';
pptx.author = 'Primor';
pptx.subject = 'Apresentação comercial do sistema Primor';
pptx.title = 'Primor | Execução no PDV';
pptx.company = 'Primor';
pptx.lang = 'pt-BR';
pptx.theme = {
  headFontFace: 'Arial',
  bodyFontFace: 'Arial',
  lang: 'pt-BR',
};
pptx.defineSlideMaster({
  title: 'PRIMOR',
  background: { color: 'FAF7F0' },
  objects: [
    { line: { x: 0.42, y: 7.11, w: 12.48, h: 0, line: { color: 'DFE3EC', width: 0.8 } } },
    { text: { text: 'PRIMOR  /  EXECUÇÃO NO PDV', options: { x: 0.45, y: 7.18, w: 5.6, h: 0.16, fontFace: 'Arial', fontSize: 8, color: '596581', charSpacing: 1.1, margin: 0 } } },
  ],
  slideNumber: { x: 12.45, y: 7.16, w: 0.4, h: 0.18, color: '596581', fontFace: 'Arial', fontSize: 8, margin: 0 },
});

const C = {
  ink: '0B1230', navy: '101936', blue: '21428F', blue2: '3158B0',
  orange: 'FF7417', cream: 'FAF7F0', white: 'FFFFFF', pale: 'EAF0FC',
  pale2: 'F0F3F9', line: 'DCE2ED', muted: '586583', green: '277A68',
  mint: 'E6F3EE', peach: 'FFF0E3', red: '9D4A3D',
};
const SW = 13.333;
const SH = 7.5;

function text(slide, value, x, y, w, h, options = {}) {
  slide.addText(value, {
    x, y, w, h,
    fontFace: 'Arial', fontSize: 15, color: C.ink,
    margin: 0, breakLine: false, valign: 'mid',
    ...options,
  });
}

function logo(slide, x = 0.48, y = 0.38, scale = 1) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x, y, w: 0.48 * scale, h: 0.48 * scale,
    rectRadius: 0.07, fill: { color: C.orange },
    line: { color: C.ink, width: 2.1 },
  });
  text(slide, 'P', x + 0.035 * scale, y + 0.015 * scale, 0.4 * scale, 0.43 * scale,
    { fontSize: 27 * scale, bold: true, color: C.ink, align: 'center' });
}

function header(slide, section, title, subtitle) {
  logo(slide);
  text(slide, section.toUpperCase(), 1.12, 0.43, 8.5, 0.2,
    { fontSize: 9.5, bold: true, charSpacing: 1.4, color: C.blue });
  text(slide, title, 0.48, 1.05, 12.2, 0.61,
    { fontSize: 28, bold: true, color: C.ink, breakLine: false });
  if (subtitle) text(slide, subtitle, 0.5, 1.76, 11.8, 0.36,
    { fontSize: 13, color: C.muted });
}

function card(slide, x, y, w, h, opts = {}) {
  const { fill = C.white, lip = C.navy, line = C.line, accent } = opts;
  // Intentional overlap: the offset navy shape creates the requested raised, 3D container relief.
  slide.addShape(pptx.ShapeType.roundRect, {
    x: x + 0.055, y: y + 0.075, w, h,
    rectRadius: 0.08, fill: { color: lip }, line: { color: lip, transparency: 100 },
  });
  slide.addShape(pptx.ShapeType.roundRect, {
    x, y, w, h, rectRadius: 0.08,
    fill: { color: fill }, line: { color: line, width: 0.85 },
  });
  if (accent) slide.addShape(pptx.ShapeType.rect, {
    x: x + 0.02, y: y + 0.16, w: 0.055, h: h - 0.32,
    fill: { color: accent }, line: { color: accent, transparency: 100 },
  });
}

function pill(slide, label, x, y, w, fill = C.pale, color = C.blue) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x, y, w, h: 0.31, rectRadius: 0.12,
    fill: { color: fill }, line: { color: fill, transparency: 100 },
  });
  text(slide, label, x + 0.08, y + 0.035, w - 0.16, 0.22,
    { fontSize: 9.5, bold: true, color, align: 'center' });
}

function dot(slide, x, y, color = C.orange, size = 0.12) {
  slide.addShape(pptx.ShapeType.ellipse, {
    x, y, w: size, h: size, fill: { color }, line: { color, transparency: 100 },
  });
}

function connector(slide, x1, y1, x2, y2, color = C.blue, width = 2.2, endArrowType = 'triangle') {
  slide.addShape(pptx.ShapeType.line, {
    x: x1, y: y1, w: x2 - x1, h: y2 - y1,
    line: { color, width, endArrowType },
  });
}

// 1 — Cover
{
  const slide = pptx.addSlide();
  slide.background = { color: C.cream };
  slide.addShape(pptx.ShapeType.ellipse, { x: 10.1, y: 0.12, w: 2.95, h: 2.95, fill: { color: C.pale }, line: { color: C.pale, transparency: 100 } });
  slide.addShape(pptx.ShapeType.ellipse, { x: 10.2, y: 4.05, w: 3.0, h: 3.0, fill: { color: C.peach }, line: { color: C.peach, transparency: 100 } });
  logo(slide, 0.65, 0.55, 1.15);
  text(slide, 'SISTEMA DE EXECUÇÃO NO PDV', 0.67, 1.72, 5.5, 0.25,
    { fontSize: 10, bold: true, charSpacing: 1.5, color: C.blue });
  text(slide, 'Da rota à visita.\nTudo conectado.', 0.62, 2.18, 7.35, 1.55,
    { fontSize: 37, bold: true, breakLine: false, valign: 'mid', color: C.ink });
  text(slide, 'Planejamento de campo, execução em loja e acompanhamento para equipes que vivem o ponto de venda.',
    0.68, 4.02, 6.45, 0.75, { fontSize: 17, color: C.muted, breakLine: false, valign: 'top', lineSpacingMultiple: 1.12 });
  pill(slide, 'VISÃO DO CLIENTE', 0.68, 5.2, 1.78, C.white, C.blue);
  text(slide, 'Primor', 0.68, 6.32, 1.7, 0.35, { fontSize: 18, bold: true, color: C.ink });
  text(slide, 'Apresentação de produto  ·  Dezembro 2026', 0.68, 6.72, 5.8, 0.22, { fontSize: 10, color: C.muted });

  // Editable diagram: route, storefront, and operational signal.
  card(slide, 8.45, 1.58, 3.78, 4.35, { fill: C.white, line: C.line, lip: C.navy });
  pill(slide, 'OPERAÇÃO EM UM FLUXO', 8.82, 1.94, 2.3, C.pale, C.blue);
  const nodes = [
    { y: 2.65, n: '01', t: 'Planejar a rota', c: C.blue },
    { y: 3.68, n: '02', t: 'Executar a visita', c: C.orange },
    { y: 4.71, n: '03', t: 'Acompanhar a operação', c: C.green },
  ];
  slide.addShape(pptx.ShapeType.line, { x: 9.12, y: 2.94, w: 0, h: 1.98, line: { color: C.line, width: 2.5 } });
  for (const item of nodes) {
    slide.addShape(pptx.ShapeType.ellipse, { x: 8.88, y: item.y, w: 0.5, h: 0.5, fill: { color: item.c }, line: { color: item.c, transparency: 100 } });
    text(slide, item.n, 8.93, item.y + 0.12, 0.4, 0.2, { fontSize: 10, bold: true, color: C.white, align: 'center' });
    text(slide, item.t, 9.6, item.y + 0.06, 2.15, 0.34, { fontSize: 14, bold: true });
  }
  text(slide, 'Um lugar para preparar o campo e enxergar o que acontece na loja.', 8.9, 5.48, 2.9, 0.36,
    { fontSize: 10, color: C.muted, valign: 'top' });
}

// 2 — Product value and end-to-end flow
{
  const slide = pptx.addSlide('PRIMOR');
  header(slide, 'A proposta', 'Da programação à evidência, em uma sequência simples', 'O Primor aproxima quem organiza a operação de quem executa no PDV.');
  const items = [
    { n: '01', top: 'PLANEJE', title: 'Monte a semana', body: 'Distribua PDVs por promotor e organize a sequência de visitas.', color: C.blue, tint: C.pale },
    { n: '02', top: 'PREPARE', title: 'Leve o contexto', body: 'Cada loja recebe os produtos cadastrados para aquela operação.', color: C.orange, tint: C.peach },
    { n: '03', top: 'EXECUTE', title: 'Registre a visita', body: 'O promotor abre a jornada e registra o resultado no celular.', color: C.green, tint: C.mint },
    { n: '04', top: 'ACOMPANHE', title: 'Veja o andamento', body: 'O escritório consulta rotas, visitas e sinais de atenção.', color: C.blue2, tint: C.pale },
  ];
  const x0 = 0.62, gap = 0.34, w = 2.86, y = 2.64, h = 2.72;
  items.forEach((it, i) => {
    const x = x0 + i * (w + gap);
    card(slide, x, y, w, h, { accent: it.color });
    pill(slide, it.top, x + 0.24, y + 0.28, 1.17, it.tint, it.color);
    text(slide, it.n, x + 2.15, y + 0.25, 0.4, 0.3, { fontSize: 12, bold: true, color: it.color, align: 'right' });
    text(slide, it.title, x + 0.25, y + 0.9, w - 0.5, 0.56, { fontSize: 17, bold: true });
    text(slide, it.body, x + 0.25, y + 1.62, w - 0.48, 0.56, { fontSize: 11.5, color: C.muted, valign: 'top', breakLine: false });
    if (i < items.length - 1) connector(slide, x + w + 0.07, y + 1.35, x + w + gap - 0.07, y + 1.35, C.orange, 1.6);
  });
  slide.addShape(pptx.ShapeType.roundRect, { x: 0.64, y: 5.83, w: 11.93, h: 0.62, rectRadius: 0.12, fill: { color: C.navy }, line: { color: C.navy } });
  text(slide, 'Uma operação visível para o escritório e prática para o time de campo.', 0.92, 6.02, 11.38, 0.25,
    { fontSize: 15, bold: true, color: C.white, align: 'center' });
}

// 3 — Multi-company service model
{
  const slide = pptx.addSlide('PRIMOR');
  header(slide, 'Modelo de operação', 'Um cliente pode reunir várias empresas', 'A Central organiza a carteira; cada Empresa prepara sua própria operação de campo.');
  card(slide, 0.68, 2.45, 3.05, 3.55, { fill: C.navy, lip: C.orange, line: C.navy });
  logo(slide, 0.98, 2.78, 0.86);
  text(slide, 'CENTRAL INTERNA', 0.98, 3.47, 2.25, 0.25, { fontSize: 10, bold: true, charSpacing: 1, color: 'AFC2FF' });
  text(slide, 'Cliente', 0.98, 3.93, 2.1, 0.34, { fontSize: 21, bold: true, color: C.white });
  text(slide, 'Carteira · plano · cobrança manual · suporte', 0.98, 4.55, 2.35, 0.65, { fontSize: 12, color: 'DDE5FF', valign: 'top' });
  pill(slide, 'EQUIPE PRIMOR', 0.98, 5.43, 1.65, C.blue, C.white);

  connector(slide, 3.92, 4.17, 4.62, 4.17, C.orange, 2.5);
  card(slide, 4.84, 2.45, 3.25, 3.55, { fill: C.white });
  pill(slide, 'ADMINISTRAÇÃO', 5.15, 2.78, 1.55, C.pale, C.blue);
  text(slide, 'Empresa', 5.15, 3.31, 2.25, 0.44, { fontSize: 22, bold: true });
  text(slide, 'Usuários e perfis\nRegiões e PDVs\nProdutos e rotas', 5.15, 4.06, 2.4, 1.22, { fontSize: 14, color: C.muted, breakLine: false, valign: 'top', lineSpacingMultiple: 1.08 });
  pill(slide, 'BANCO OPERACIONAL PRÓPRIO', 5.15, 5.48, 2.46, C.mint, C.green);

  connector(slide, 8.3, 4.17, 8.99, 4.17, C.orange, 2.5);
  card(slide, 9.2, 2.45, 3.1, 3.55, { fill: C.white });
  pill(slide, 'EXECUÇÃO NO PDV', 9.5, 2.78, 1.75, C.peach, C.orange);
  text(slide, 'Equipe de campo', 9.5, 3.31, 2.42, 0.44, { fontSize: 20, bold: true });
  text(slide, 'Promotor recebe a rota, visita as lojas e registra o resultado.', 9.5, 4.06, 2.35, 0.86, { fontSize: 14, color: C.muted, valign: 'top' });
  pill(slide, 'PWA NO CELULAR', 9.5, 5.48, 1.76, C.pale, C.blue);
  text(slide, 'Acesso interno da Central é distinto do acesso operacional da Empresa.', 1.0, 6.38, 11.1, 0.27,
    { fontSize: 11.5, color: C.muted, align: 'center' });
}

// 4 — Master customer center
{
  const slide = pptx.addSlide('PRIMOR');
  header(slide, 'Central de Clientes', 'A equipe Primor acompanha a carteira e habilita o início', 'Gestão interna para clientes, empresas e suporte operacional.');
  card(slide, 0.68, 2.42, 7.0, 3.94, { fill: C.white });
  text(slide, 'O que a Central reúne', 1.0, 2.75, 5.8, 0.42, { fontSize: 20, bold: true });
  const features = [
    ['01', 'Clientes e Empresas', 'Vincule várias Empresas ao mesmo Cliente.'],
    ['02', 'Plano e cobrança manual', 'Registre status, previsão e observações.'],
    ['03', 'Primeiro acesso', 'Crie o Admin da Empresa com senha temporária.'],
    ['04', 'Suporte rastreado', 'Entre com motivo e registre ações na auditoria.'],
  ];
  features.forEach((f, i) => {
    const y = 3.36 + i * 0.68;
    slide.addShape(pptx.ShapeType.ellipse, { x: 1.02, y, w: 0.39, h: 0.39, fill: { color: i === 3 ? C.orange : C.blue }, line: { color: i === 3 ? C.orange : C.blue } });
    text(slide, f[0], 1.06, y + 0.11, 0.31, 0.15, { fontSize: 8.5, bold: true, color: C.white, align: 'center' });
    text(slide, f[1], 1.62, y - 0.01, 2.7, 0.24, { fontSize: 14, bold: true });
    text(slide, f[2], 1.62, y + 0.28, 5.2, 0.22, { fontSize: 10.5, color: C.muted });
  });
  card(slide, 8.05, 2.42, 4.2, 3.94, { fill: C.navy, lip: C.orange, line: C.navy });
  pill(slide, 'CUIDADO COM O ACESSO', 8.42, 2.78, 2.02, C.blue, C.white);
  text(slide, 'Senha temporária\n→ senha pessoal', 8.42, 3.42, 3.18, 0.95,
    { fontSize: 24, bold: true, color: C.white, breakLine: false, valign: 'mid' });
  text(slide, 'A troca da senha ocorre antes de liberar a Central.', 8.42, 4.72, 3.12, 0.63,
    { fontSize: 13, color: 'DDE5FF', valign: 'top' });
  text(slide, 'A cobrança é acompanhada manualmente nesta fase.', 8.42, 5.67, 3.15, 0.35,
    { fontSize: 10, color: 'DDE5FF' });
}

// 5 — Setup and routes
{
  const slide = pptx.addSlide('PRIMOR');
  header(slide, 'Operação da Empresa', 'O escritório prepara o contexto de cada visita', 'Cadastros conectados à Região e à loja reduzem a preparação repetida do campo.');
  const columns = [
    { x: 0.66, n: '01', title: 'Organize', items: ['Regiões e fuso horário', 'Usuários e perfis', 'Promotores por Região'], color: C.blue },
    { x: 3.82, n: '02', title: 'Cadastre', items: ['PDVs e código Clifor', 'Produtos e SKUs', 'Produtos esperados por PDV'], color: C.orange },
    { x: 6.98, n: '03', title: 'Programe', items: ['Rotas por promotor', 'Dia e sequência de lojas', 'Replicação semanal'], color: C.green },
  ];
  for (const col of columns) {
    card(slide, col.x, 2.65, 2.78, 2.97, { accent: col.color });
    text(slide, col.n, col.x + 0.26, 2.92, 0.44, 0.32, { fontSize: 16, bold: true, color: col.color });
    text(slide, col.title, col.x + 0.26, 3.48, 2.18, 0.4, { fontSize: 20, bold: true });
    col.items.forEach((item, idx) => {
      dot(slide, col.x + 0.3, 4.16 + idx * 0.39, col.color, 0.09);
      text(slide, item, col.x + 0.5, 4.1 + idx * 0.39, 2.0, 0.26, { fontSize: 10.5, color: C.muted });
    });
  }
  connector(slide, 3.5, 4.08, 3.72, 4.08, C.orange, 1.5);
  connector(slide, 6.66, 4.08, 6.88, 4.08, C.orange, 1.5);
  card(slide, 10.1, 2.65, 2.38, 2.97, { fill: C.pale, lip: C.blue, line: C.line });
  text(slide, 'RESULTADO', 10.39, 2.97, 1.78, 0.25, { fontSize: 9, bold: true, charSpacing: 1, color: C.blue });
  text(slide, 'Uma rota\npronta para\no promotor', 10.39, 3.52, 1.75, 1.2, { fontSize: 20, bold: true, breakLine: false });
  text(slide, 'O pacote do dia reúne lojas e produtos esperados.', 10.39, 4.86, 1.68, 0.58, { fontSize: 9.5, color: C.muted, valign: 'top' });
  connector(slide, 9.83, 4.08, 10.02, 4.08, C.orange, 1.5);
  text(slide, 'Alterações de Região e rota respeitam as regras de acesso da Empresa.', 0.7, 6.1, 11.8, 0.26,
    { fontSize: 11, color: C.muted, align: 'center' });
}

// 6 — Mobile workflow, with explicit online limitation.
{
  const slide = pptx.addSlide('PRIMOR');
  header(slide, 'Aplicativo de campo', 'A rota chega ao celular; a visita volta como registro', 'O Promotor e o Supervisor usam um PWA, acessado por link e instalável na tela inicial.');
  // Device mockup built with editable native shapes.
  slide.addShape(pptx.ShapeType.roundRect, { x: 0.92, y: 2.34, w: 3.16, h: 4.12, rectRadius: 0.18, fill: { color: C.navy }, line: { color: C.navy, width: 1.2 } });
  slide.addShape(pptx.ShapeType.roundRect, { x: 1.07, y: 2.54, w: 2.86, h: 3.72, rectRadius: 0.13, fill: { color: C.cream }, line: { color: C.cream, width: 0.5 } });
  text(slide, 'PRIMOR', 1.3, 2.76, 1.12, 0.2, { fontSize: 9, bold: true, color: C.blue, charSpacing: 1 });
  text(slide, 'Sua rota de hoje', 1.3, 3.14, 2.15, 0.32, { fontSize: 17, bold: true });
  card(slide, 1.3, 3.68, 2.32, 0.76, { fill: C.white, lip: C.line, line: C.line });
  text(slide, 'Supermercado Ipê', 1.49, 3.86, 1.98, 0.2, { fontSize: 10, bold: true });
  text(slide, 'PDV 01  ·  Campinas Centro', 1.49, 4.13, 1.98, 0.16, { fontSize: 7.5, color: C.muted });
  pill(slide, 'INICIAR VISITA', 1.48, 4.75, 1.96, C.blue, C.white);
  text(slide, 'Rota  ·  Jornada  ·  Histórico  ·  Perfil', 1.3, 5.74, 2.38, 0.22, { fontSize: 7.5, color: C.muted, align: 'center' });

  const steps = [
    { n: '1', title: 'Abrir a Jornada', desc: 'A equipe inicia o trabalho no app.' },
    { n: '2', title: 'Visitar na sequência', desc: 'O sistema confere rota, Região e PDV.' },
    { n: '3', title: 'Encerrar ou justificar', desc: 'Registra caixas e encerra; se incompleta, informa o motivo.' },
  ];
  steps.forEach((s, i) => {
    const y = 2.69 + i * 1.1;
    slide.addShape(pptx.ShapeType.ellipse, { x: 4.72, y, w: 0.45, h: 0.45, fill: { color: i === 1 ? C.orange : C.blue }, line: { color: i === 1 ? C.orange : C.blue } });
    text(slide, s.n, 4.82, y + 0.1, 0.25, 0.2, { fontSize: 11, bold: true, color: C.white, align: 'center' });
    text(slide, s.title, 5.4, y - 0.01, 3.0, 0.3, { fontSize: 16, bold: true });
    text(slide, s.desc, 5.4, y + 0.38, 4.25, 0.46, { fontSize: 11, color: C.muted });
    if (i < 2) slide.addShape(pptx.ShapeType.line, { x: 4.94, y: y + 0.46, w: 0, h: 0.65, line: { color: C.line, width: 2 } });
  });
  card(slide, 9.78, 2.69, 2.66, 2.98, { fill: C.peach, lip: C.orange, line: C.peach });
  text(slide, 'IMPORTANTE', 10.08, 3.02, 2.0, 0.2, { fontSize: 9, bold: true, charSpacing: 1, color: C.red });
  text(slide, 'A visita exige conexão', 10.08, 3.48, 1.97, 0.58, { fontSize: 17, bold: true, breakLine: false });
  text(slide, 'Se o pacote foi salvo, a rota pode ser consultada sem resposta da rede. Iniciar e finalizar visita ainda depende de conexão.',
    10.08, 4.25, 1.98, 1.0, { fontSize: 10, color: C.muted, valign: 'top', breakLine: false });
}

// 7 — Visibility, privacy, and roles
{
  const slide = pptx.addSlide('PRIMOR');
  header(slide, 'Acompanhamento', 'Visibilidade operacional com regras claras de acesso', 'A informação aparece para o perfil que precisa agir sobre ela.');
  const cols = [
    { x: 0.68, w: 3.75, tag: 'ADMIN', title: 'Acompanha a Empresa', body: 'Consulta resumo, rotas, visitas e localização nos fluxos de auditoria autorizados.', color: C.blue, tint: C.pale },
    { x: 4.8, w: 3.75, tag: 'SUPERVISOR', title: 'Cuida da Região', body: 'Acessa visitas e decisões da equipe conforme os limites da sua Região.', color: C.orange, tint: C.peach },
    { x: 8.92, w: 3.75, tag: 'PROMOTOR', title: 'Executa a rota', body: 'Vê a própria agenda, jornada, histórico e os PDVs atribuídos.', color: C.green, tint: C.mint },
  ];
  cols.forEach((c, i) => {
    card(slide, c.x, 2.55, c.w, 2.24, { fill: C.white, accent: c.color });
    pill(slide, c.tag, c.x + 0.28, 2.86, 1.32, c.tint, c.color);
    text(slide, c.title, c.x + 0.28, 3.42, c.w - 0.56, 0.34, { fontSize: 17, bold: true });
    text(slide, c.body, c.x + 0.28, 3.91, c.w - 0.56, 0.58, { fontSize: 11.5, color: C.muted, valign: 'top' });
  });
  card(slide, 0.68, 5.17, 7.27, 1.22, { fill: C.navy, lip: C.orange, line: C.navy });
  text(slide, 'LOCALIZAÇÃO', 0.98, 5.43, 1.42, 0.2, { fontSize: 9, bold: true, charSpacing: 1, color: 'AFC2FF' });
  text(slide, 'Sinal para comprovar a visita; não calcula horas trabalhadas nem atraso.', 2.54, 5.38, 4.98, 0.48,
    { fontSize: 13, bold: true, color: C.white });
  card(slide, 8.36, 5.17, 4.31, 1.22, { fill: C.peach, lip: C.orange, line: C.peach });
  text(slide, 'ANTES DE USAR DADOS REAIS', 8.68, 5.43, 3.53, 0.2, { fontSize: 9, bold: true, charSpacing: 0.8, color: C.red });
  text(slide, 'Aprovação jurídica e teste em aparelho real continuam necessários.', 8.68, 5.74, 3.55, 0.38,
    { fontSize: 10, color: C.muted, valign: 'top' });
}

// 8 — Demo readiness and next milestone
{
  const slide = pptx.addSlide('PRIMOR');
  header(slide, 'Próximo passo', 'Demonstrável em homologação; piloto real exige fechamento', 'Separar o que já pode ser visto do que ainda precisa de validação.');
  const w = 3.68, y = 2.55, h = 2.75;
  const cards = [
    { x: 0.72, tag: 'HOJE', title: 'Demonstração segura', tint: C.mint, color: C.green, items: ['Ambiente de homologação', 'Cadastros e rotas fictícias', 'Fluxo online de jornada e visita'] },
    { x: 4.82, tag: 'VALIDAR', title: 'Antes do piloto real', tint: C.peach, color: C.orange, items: ['Termos e retenção com Jurídico/RH', 'Android e iPhone em campo', 'Conta, domínio e bancos por Empresa'] },
    { x: 8.92, tag: 'EVOLUIR', title: 'Próximas capacidades', tint: C.pale, color: C.blue, items: ['Visita com câmera e checklist integrados', 'Fila offline e sincronização', 'Importação de cadastros em lote'] },
  ];
  cards.forEach((c) => {
    card(slide, c.x, y, w, h, { accent: c.color });
    pill(slide, c.tag, c.x + 0.28, y + 0.27, 1.05, c.tint, c.color);
    text(slide, c.title, c.x + 0.28, y + 0.78, w - 0.52, 0.43, { fontSize: 17, bold: true });
    c.items.forEach((item, i) => {
      dot(slide, c.x + 0.31, y + 1.49 + i * 0.37, c.color, 0.09);
      text(slide, item, c.x + 0.51, y + 1.42 + i * 0.37, w - 0.77, 0.35, { fontSize: 9, color: C.muted });
    });
  });
  connector(slide, 4.48, 3.93, 4.7, 3.93, C.orange, 1.7);
  connector(slide, 8.58, 3.93, 8.8, 3.93, C.orange, 1.7);
  slide.addShape(pptx.ShapeType.roundRect, { x: 0.74, y: 5.75, w: 11.88, h: 0.76, rectRadius: 0.12, fill: { color: C.navy }, line: { color: C.navy } });
  text(slide, 'Próxima etapa: validar o fluxo com a equipe em staging e fechar os critérios do piloto.', 1.02, 5.98, 11.3, 0.3,
    { fontSize: 15, bold: true, color: C.white, align: 'center' });
  text(slide, 'A suíte automatizada cobre regras de domínio e cliente HTTP; ainda não substitui a validação em aparelhos reais.', 0.85, 6.72, 11.3, 0.2,
    { fontSize: 9, color: C.muted, align: 'center' });
}

const outputFile = process.argv[2]
  ? resolve(process.argv[2])
  : resolve(dirname(fileURLToPath(import.meta.url)), 'apresentacao-primor.pptx');
await pptx.writeFile({ fileName: outputFile });
