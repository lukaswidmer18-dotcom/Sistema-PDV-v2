# 01: Página Pendências para Admin e Supervisor

**What to build:** uma página Pendências no painel que lista, com um contador por tipo, o que pede ação do usuário. Cada contador abre a lista correspondente já filtrada. O Admin vê a Empresa inteira; o Supervisor vê só as Regiões dele e só os seus três tipos. A Diretoria não tem a página. O total aparece como bolinha no menu do painel. A página mostra "dados até hh:mm" e quantos Promotores têm envio pendente, porque o painel só enxerga o que já sincronizou. É o registro de tudo o que os avisos (tickets 02 a 04) vão apenas lembrar.

Tipos do Admin: Visitas a revisar, Justificativas pendentes de Região sem Supervisor, Jornadas encerradas pelo sistema, Liberação de Aparelho pedida, Degustações pendentes (destaque para data vencida), Promotores sem Rota amanhã, entradas suspensas da Repetição, termo de ciência pendente, fila parada há mais de 7 dias, recusas de sincronização e PDVs sem coordenada. Tipos do Supervisor: Visitas a revisar, Justificativas pendentes e Liberação de Aparelho pedida, das Regiões dele. Tipos cujo dado ainda não existe no sistema (Justificativa, Repetição, termo, recusas de sincronização) ficam de fora até a spec dona do dado entregar, sem erro e sem contador zerado enganoso.

**Blocked by:** None (can start immediately).

**Status:** implementado em 27/12/2026; falta o aceite do dono do produto e a conferência da tela no navegador

- [ ] O Admin abre a Pendências e vê um contador por tipo cujo dado já existe (por exemplo Visitas a revisar, Liberação de Aparelho pedida, Degustações pendentes, Jornadas encerradas pelo sistema, Promotores sem Rota amanhã, PDVs sem coordenada), e clicar num contador abre a lista já filtrada.
- [ ] A Degustação pendente de data vencida aparece em destaque, separada das demais.
- [ ] O Supervisor vê só Visitas a revisar, Justificativas pendentes e Liberação de Aparelho pedida, apenas das Regiões dele; um Supervisor sem Região não vê nada de outra.
- [ ] A Diretoria e o Promotor recebem recusa ao pedir a página ou os contadores.
- [ ] A bolinha com o total aparece no menu do painel do Admin e do Supervisor e some quando o total é zero.
- [ ] A página mostra "dados até hh:mm" e o número de Promotores com envio pendente (zero enquanto a fila offline não existir, com o texto explicando).
- [ ] Nenhum item cita horas trabalhadas, atraso de entrada, ranking nem a palavra "suspeita".
- [ ] Teste de API: a Empresa A nunca vê contagem nem item da Empresa B; o Supervisor não vê Região de outro Supervisor; os contadores batem com os dados semeados.
- [ ] A navegação do painel ganha a entrada Pendências, protegida por perfil, sem cair em "em preparação".

## Notas da implementação

- O contador abre a lista na própria página, com a mesma regra da contagem, e um botão leva à tela quando ela existe. Jornadas encerradas pelo sistema e recusas de sincronização não têm tela própria.
- Justificativa, Repetição, termo e recusas de sincronização já têm dado e entraram. "Fila parada há mais de 7 dias" ficou de fora: a fila vive no aparelho e o servidor não a vê.
- **Revisão do aceite:** o número de Promotores com envio pendente não é mostrado. O ticket previa zero enquanto a fila offline não existisse; ela existe e o servidor não sabe contar, então um zero enganaria. A tela avisa que só mostra o que foi sincronizado.
- Jornadas encerradas pelo sistema e recusas não têm "resolvido": contam os últimos 7 dias (`PENDING_RECENT_DAYS`).
- "Amanhã" segue o fuso da Região de cada Promotor; Dia sem Rota não é falta; Rota apagada ou sem parada ativa conta como sem Rota.
- O Admin conta só as Justificativas de Região sem Supervisor ativo; a tela Justificativas continua mostrando todas.
- O Supervisor vê os pedidos de Liberação de Aparelho na lista, sem botão: a tela Aparelhos é do Admin.
- A rotina agendada só roda na homologação (`cloudflare.config.ts`): em produção a Jornada esquecida não é encerrada sozinha, e o contador fica em zero.
