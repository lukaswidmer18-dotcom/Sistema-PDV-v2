# 03: Avisos do Admin e tela "Minhas notificações"

**What to build:** o Admin passa a receber por Web Push os seis avisos decididos, e uma tela "Minhas notificações" no painel liga e desliga cada tipo (tudo ligado no começo). O servidor confere a preferência antes de enviar; nunca confia no aparelho.

Na hora: Liberação de Aparelho pedida, Degustação nova e conta bloqueada. No resumo diário, às 08:00 no fuso da Empresa, uma mensagem só ("5 pendências"): Degustação pendente a até 2 dias da data, Justificativa pendente de Região sem Supervisor, fila de sincronização parada há mais de 7 dias e Promotor sem Rota para amanhã. O texto traz só tipo e quantidade ("2 Degustações pendentes"), sem nome de Promotor, PDV, Região, coordenada, nota nem ranking. Cada tipo usa um tópico genérico, de modo que um aviso novo do mesmo tipo substitui o anterior. Cada aviso abre a Pendências já no item correspondente. Tipos cuja fonte ainda não existe (Justificativa, fila parada) ficam implementados no catálogo, mas só disparam quando o dado existir.

**Blocked by:** 02 (assinatura e envio de push).

**Status:** ready-for-agent

- [ ] Criar um pedido de Liberação de Aparelho, receber uma Degustação nova pública e bloquear uma conta por tentativas dispara o aviso ao Admin da Empresa certa, na hora, com urgência alta.
- [ ] O resumo diário sai uma vez por dia, às 08:00 no fuso da Empresa, em uma mensagem única com a contagem total dos quatro tipos do resumo, e não sai quando o total é zero.
- [ ] A tela "Minhas notificações" lista os seis tipos, todos ligados no começo, e a escolha persiste; um tipo desligado nunca é enviado, mesmo que o aparelho esteja assinado (teste de API).
- [ ] O texto de cada aviso contém só tipo e quantidade; um teste percorre todos os tipos com dados semeados cheios de nomes, PDVs e Regiões e confirma que nenhum deles aparece, nem coordenada, nota, ranking, horas, atraso ou "suspeita".
- [ ] Um novo aviso do mesmo tipo substitui o pendente (mesmo tópico) em vez de acumular.
- [ ] Cada aviso abre a Pendências (ou a lista) filtrada no tipo; com a sessão vencida, o painel pede a senha e depois abre o destino.
- [ ] Admin de uma Empresa nunca recebe aviso de outra; o Supervisor e a Diretoria não recebem avisos do Admin.
- [ ] Se o envio falha, a Pendências continua mostrando o item (o aviso é lembrete, não registro).
