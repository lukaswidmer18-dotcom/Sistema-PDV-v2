// PROTÓTIPO DESCARTÁVEL. Dados fictícios compartilhados pelas 3 direções.
// Nenhum dado real. Empresa aparece só como texto (decisão Q1 da Rodada 1).
window.PDV_DATA = {
  produto: 'Primor', // nome escolhido em 08/12/2026 (INPI a conferir antes de comprar o domínio)
  empresa: 'Levo',
  dia: { semana: 'Seg', data: '7 dez', extenso: 'segunda-feira, 7 de dezembro' },
  promotor: { nome: 'Carla Mendes', regiao: 'Grande Curitiba' },

  // Rota do dia do Promotor (estado: concluida | andamento | pendente)
  rota: [
    { clifor: '104522', pdv: 'Supermercado Bom Preço', bairro: 'Centro', classe: 'A', janela: '08:00', estado: 'concluida', nota: 92, dist: '—' },
    { clifor: '118830', pdv: 'Mercado Dois Irmãos', bairro: 'Água Verde', classe: 'B', janela: '09:40', estado: 'andamento', nota: null, dist: '0 m' },
    { clifor: '090377', pdv: 'Atacado Real Norte', bairro: 'Santa Cândida', classe: 'A', janela: '11:10', estado: 'pendente', nota: null, dist: '6,4 km' },
    { clifor: '131045', pdv: 'Mercearia São José', bairro: 'Boqueirão', classe: 'C', janela: '14:00', estado: 'pendente', nota: null, dist: '9,8 km' },
    { clifor: '087610', pdv: 'Hipermercado Vitória', bairro: 'Cajuru', classe: 'B', janela: '15:30', estado: 'pendente', nota: null, dist: '12,1 km' },
  ],

  // Visita em andamento (Mercado Dois Irmãos)
  visita: {
    pdv: 'Mercado Dois Irmãos',
    clifor: '118830',
    passo: 2,
    passos: ['Chegada', 'Foto de fachada', 'Checklist', 'Fechamento'],
    checklist: [
      { id: 'preco', texto: 'Preço visível em todos os produtos', ok: true },
      { id: 'frente', texto: 'Mínimo de 4 frentes na gôndola', ok: true },
      { id: 'ponta', texto: 'Ponta de gôndola montada', ok: false },
      { id: 'validade', texto: 'Nenhum produto vencido', ok: true },
      { id: 'material', texto: 'Material de merchandising instalado', ok: false },
    ],
  },

  // Fila de sincronização do app (offline-first)
  sync: {
    online: false,
    itens: [
      { tipo: 'Jornada', alvo: 'Início da jornada', detalhe: 'Saída às 07:48, Grande Curitiba', estado: 'esperando', quando: '07:48' },
      { tipo: 'Visita', alvo: 'Supermercado Bom Preço', detalhe: '1 foto de fachada, 5 respostas', estado: 'esperando', quando: '08:12' },
      { tipo: 'Foto', alvo: 'Mercado Dois Irmãos', detalhe: 'Fachada, 2,1 MB', estado: 'enviando', quando: '09:44' },
      { tipo: 'Visita', alvo: 'Mercado Dois Irmãos', detalhe: 'Checklist parcial', estado: 'esperando', quando: '09:51' },
      { tipo: 'Foto', alvo: 'Atacado Real Norte', detalhe: 'Ponta de gôndola, 1,8 MB', estado: 'erro', quando: 'ontem' },
    ],
  },

  // Painel: Visitas a revisar (estado: revisar | suspeita | aprovada). Nota é inteiro de 0 a 100.
  revisar: {
    contagem: { revisar: 14, suspeita: 3, aprovadas: 128 },
    linhas: [
      { promotor: 'Carla Mendes', pdv: 'Mercado Dois Irmãos', clifor: '118830', regiao: 'Curitiba', quando: '07/12 09:44', nota: 84, sinais: ['Foto repetida'], estado: 'suspeita' },
      { promotor: 'Rafael Prado', pdv: 'Atacado Real Norte', clifor: '090377', regiao: 'Curitiba', quando: '07/12 09:31', nota: 61, sinais: ['Fora do raio (180 m)'], estado: 'suspeita' },
      { promotor: 'Joana Teixeira', pdv: 'Mercearia São José', clifor: '131045', regiao: 'S. José dos Pinhais', quando: '07/12 08:58', nota: 78, sinais: ['Visita muito curta'], estado: 'revisar' },
      { promotor: 'Marcos Lima', pdv: 'Hipermercado Vitória', clifor: '087610', regiao: 'Curitiba', quando: '07/12 08:40', nota: 90, sinais: [], estado: 'revisar' },
      { promotor: 'Carla Mendes', pdv: 'Supermercado Bom Preço', clifor: '104522', regiao: 'Curitiba', quando: '07/12 08:12', nota: 92, sinais: [], estado: 'revisar' },
      { promotor: 'Paulo Santos', pdv: 'Mini Mercado Esperança', clifor: '142208', regiao: 'Colombo', quando: '06/12 17:20', nota: 55, sinais: ['Fora do raio (95 m)', 'Visita muito curta'], estado: 'suspeita' },
      { promotor: 'Joana Teixeira', pdv: 'Supermercado Pinheiro', clifor: '099871', regiao: 'S. José dos Pinhais', quando: '06/12 16:02', nota: 89, sinais: [], estado: 'aprovada' },
    ],
  },

  // Painel: PDVs em atraso (Classe, Frequência esperada, atraso em dias)
  atraso: {
    resumo: { emAtraso: 23, classeA: 6, classeB: 9, classeC: 8 },
    linhas: [
      { pdv: 'Atacado Real Norte', clifor: '090377', classe: 'A', frequencia: 'Semanal', ultima: '24/11', dias: 13, regiao: 'Curitiba', promotor: 'Rafael Prado' },
      { pdv: 'Supermercado Pinheiro', clifor: '099871', classe: 'A', frequencia: 'Semanal', ultima: '27/11', dias: 10, regiao: 'S. José dos Pinhais', promotor: 'Joana Teixeira' },
      { pdv: 'Mini Mercado Esperança', clifor: '142208', classe: 'B', frequencia: 'Quinzenal', ultima: '20/11', dias: 17, regiao: 'Colombo', promotor: 'Paulo Santos' },
      { pdv: 'Mercearia Boa Vista', clifor: '127733', classe: 'B', frequencia: 'Quinzenal', ultima: '25/11', dias: 12, regiao: 'Curitiba', promotor: 'Marcos Lima' },
      { pdv: 'Empório do Bairro', clifor: '150014', classe: 'C', frequencia: 'Mensal', ultima: '30/10', dias: 38, regiao: 'Pinhais', promotor: 'Sem Promotor' },
      { pdv: 'Mercado Santa Rita', clifor: '083390', classe: 'C', frequencia: 'Mensal', ultima: '03/11', dias: 34, regiao: 'Curitiba', promotor: 'Carla Mendes' },
    ],
  },

  // Portal público da Degustação (um PDV por pedido; produto até 120; justificativa 50 a 1000)
  portal: {
    pdvs: ['090377 · Atacado Real Norte', '104522 · Supermercado Bom Preço', '118830 · Mercado Dois Irmãos', '131045 · Mercearia São José'],
    exemplo: { nome: 'Fernando Alves', produto: 'Degustação do novo molho de tomate 340 g', data: '2026-12-12' },
    limites: { produto: 120, justificativaMin: 50, justificativaMax: 1000, anexoMb: 10 },
  },
};
