# 12: Detalhe da Visita no painel

**What to build:** na tela Visitas do painel, o detalhe deixa de abrir fora da vista e passa a reunir o que foi registrado sobre a Visita. Surgiu da comparação com a aba "Visitas" de outro sistema (27/12/2026).

**Blocked by:** None (can start immediately).

**Status:** implementado em 27/12/2026; o dono do produto viu a foto ampliada no navegador, pediu os botões mais discretos, aprovou o ajuste e pediu a publicação

- [ ] Ao abrir o detalhe (pela tela Visitas ou pelos relatórios de Conteúdo), a tela rola até ele.
- [ ] O detalhe mostra Promotor, PDV, situação, início, fim, Caixas, motivo da Visita incompleta e, para o Admin com a localização ligada na Empresa, a posição de início e de fim.
- [ ] Visita fora da Rota ou fora de ordem mostra uma faixa com a justificativa no detalhe e um selo na lista. O selo vem da pendência de revisão criada no início da Visita e continua depois de revisada.
- [ ] A coluna "Posição final" sai da lista. A lista deixa de devolver coordenada; o registro de acesso à posição passa a ser gravado quando o detalhe é aberto, só para o Promotor daquela Visita.
- [ ] Clicar numa foto abre a foto ampliada, com legenda, anterior e próxima (uma seta de cada lado da foto e setas do teclado) e fechar (X no canto superior direito, Esc, fundo).

Fora deste ticket: coluna de fotos enviadas e exigidas, paradas sem Visita na lista, encerrar Visita esquecida pelo Admin, anular Visita. Excluir Visita não entra (ticket v2/05, item 9).

## Notas da implementação

- Endpoint novo `GET /api/visits/:id` (Admin, e Supervisor na Região dele). Sem migration: a marca de sequência vem da pendência de revisão que já existia.
- **Revisão:** `GET /api/visits` deixa de entregar coordenada ao Admin, inclusive com o antigo `?audit=1`, e não grava mais registro de acesso em lote. O registro passa a ser um por Admin, Promotor e dia, gravado ao abrir o detalhe, com o contexto (e o Master, numa sessão de suporte). Tela antiga aberta durante a publicação mostra "—" na coluna de posição.
- O Supervisor continua sem coordenada.
- O Promotor continua recebendo as próprias coordenadas na lista dele.

## Revisão de 28/12/2026

O dono do produto pediu o detalhe como no outro sistema: uma tela própria. Substitui o primeiro critério (rolar até o detalhe):
ao clicar em "Detalhes" (na tela Visitas e nos relatórios de Conteúdo), o detalhe toma o lugar da lista, com "Voltar para a lista";
o Voltar do navegador faz o mesmo. A lista continua montada, então filtros, página e posição voltam como estavam.
