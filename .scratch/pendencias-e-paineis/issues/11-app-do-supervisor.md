# 11: App do Supervisor no PWA

**What to build:** o Supervisor que entra no PWA vê uma barra de quatro abas escolhida pelo perfil: **Revisar**, **Justificativas**, **Região** e **Perfil**. É o mesmo PWA do Promotor, só online, sem fila offline e sem Liberação de Aparelho. O primeiro acesso é a sequência linear do Promotor (entrar, criar senha, termo, avisos), sem o passo de vínculo do Aparelho.

- **Revisar:** fila de Visitas a revisar. O detalhe mostra a tela do Promotor (fotos, respostas, nota e Pilares) mais um bloco "Revisão" com os motivos que o Supervisor pode ver (os que são só do Admin ficam ocultos), as posições em diagrama SVG e texto, o veredito ("sem problema", com nota opcional, ou "suspeita", com nota interna de 10 caracteres ou mais) e o campo "Comentário ao Promotor", separado, com o aviso "o Promotor lê este comentário". Não reverte veredito do Admin, não anula, não corrige.
- **Justificativas:** lista de Justificativas pendentes das Regiões dele, com aprovar ou reprovar.
- **Região:** Promotores da Região por posição, com Nota média e Cobertura do mês.
- **Perfil:** dados da conta, "Minhas notificações" e "Ativar avisos".

O app não tem mapa, relatório, edição de Rota, Liberação de Aparelho nem anulação. Sem rede, as três primeiras abas dizem "esta parte precisa de internet". O aviso de Visita a revisar abre Revisar e o de Justificativa pendente abre Justificativas, mesmo se a sessão vencer e o usuário digitar a senha antes.

**Blocked by:** revisao-e-antifraude/04; revisao-e-antifraude/08; 05 (Resumo do Supervisor e da Diretoria: a aba Região reaproveita Nota média e Cobertura por Região).

**Status:** ready-for-agent

- [ ] Um usuário Supervisor que entra no PWA vê as quatro abas; um Promotor continua vendo as dele; a escolha é pelo perfil depois do login.
- [ ] Revisar lista só Visitas a revisar das Regiões do Supervisor; o detalhe tem o bloco "Revisão" com os motivos permitidos, as posições em diagrama e texto, o veredito e o "Comentário ao Promotor" separado.
- [ ] "Suspeita" exige nota interna de 10 caracteres ou mais; o comentário ao Promotor aparece ao Promotor como retorno, sem nunca mostrar Sinal antifraude nem a palavra "suspeita".
- [ ] O Supervisor não consegue reverter veredito do Admin, anular, corrigir Visita, editar Rota, liberar Aparelho nem ver mapa (teste de API para cada ação recusada).
- [ ] Justificativas permite aprovar ou reprovar as das Regiões dele; Região mostra Promotores por posição com Nota média e Cobertura do mês, sem dado de outra Região.
- [ ] Sem rede, Revisar, Justificativas e Região mostram "esta parte precisa de internet" e nada é gravado em fila.
- [ ] O primeiro acesso do Supervisor passa por criar senha, termo e "Ativar avisos", sem pedir vínculo de Aparelho.
- [ ] Depois de a sessão vencer, o aviso de Visita a revisar abre Revisar após a senha; o de Justificativa pendente abre Justificativas.
- [ ] Testes de lógica do app cobrem a escolha da barra por perfil e o estado "sem rede"; testes de API cobrem o escopo por Região.
