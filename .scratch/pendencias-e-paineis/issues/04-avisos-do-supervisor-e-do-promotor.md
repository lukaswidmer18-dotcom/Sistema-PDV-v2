# 04: Avisos do Supervisor e do Promotor e resumo diário

**What to build:** o Supervisor recebe dois avisos das Regiões dele (Visita a revisar e Justificativa pendente) e o Promotor recebe três (Liberação de Aparelho decidida, Justificativa decidida e Rota de hoje mudou). O Supervisor ganha a tela "Minhas notificações" (painel e, quando o ticket 11 existir, o app) com liga e desliga por tipo. O Promotor não tem a tela de preferências; o Perfil dele mostra "Avisos" ligados ou desligados e a instrução de reativar pelo navegador.

Na hora: Liberação decidida, Justificativa decidida, Rota de hoje mudou. Resumo diário às 08:00: Visita a revisar e Justificativa pendente do Supervisor, no fuso da Região (com Regiões de fusos diferentes, vale o fuso da primeira Região em ordem alfabética, regra documentada na tela). O texto traz só tipo e quantidade. Nunca cita nota, ranking, "suspeita" (o aviso diz "Visita a revisar"), horas nem atraso. Cada aviso abre a tela certa: no app do Promotor, Liberação decidida abre a Rota (ou "aguardando liberação"), Justificativa decidida abre o item no Histórico e Rota de hoje mudou abre a Rota com o pacote atualizado; no Supervisor, Visita a revisar abre Revisar e Justificativa pendente abre Justificativas. Quem usa app e painel (o Supervisor) recebe nos dois.

**Blocked by:** 02 (assinatura e envio de push); revisao-e-antifraude/08.

**Status:** ready-for-agent

- [ ] Decidir um pedido de Liberação de Aparelho avisa o Promotor na hora; mudar a Rota de hoje de um Promotor avisa só aquele Promotor; decidir uma Justificativa avisa o Promotor dono dela (o aviso diz só "Justificativa decidida", sem aprovada ou reprovada no texto da tela de bloqueio).
- [ ] Uma Visita que vira "a revisar" e uma Justificativa pendente entram no resumo diário do Supervisor da Região certa, e nunca de outra Região.
- [ ] O Promotor nunca recebe aviso de nota, ranking, Visita a revisar, recusa de sincronização nem termo pendente.
- [ ] O Supervisor liga e desliga cada um dos dois tipos; o servidor respeita a escolha.
- [ ] O Perfil do Promotor mostra "Avisos" ligados ou desligados com a instrução de reativar; o Promotor não vê "Minhas notificações".
- [ ] O texto de todo aviso do Supervisor e do Promotor passa no mesmo teste de conteúdo do ticket 03 (sem nome, PDV, Região, coordenada, nota, ranking, horas, atraso nem "suspeita").
- [ ] Cada aviso abre a tela do item (testes de lógica do app para o destino; teste de API para o link enviado), inclusive depois de a sessão vencer e o usuário digitar a senha.
- [ ] O resumo diário respeita o fuso da Região do Supervisor e a regra para fusos diferentes está escrita na tela de preferências.
