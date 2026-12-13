# 04: Veredito "sem problema" ou "suspeita" na lista única de revisão

**What to build:** a Revisão deixa de ser só uma nota de texto e passa a ter veredito humano. O Supervisor da Região ou o Admin abre uma Visita "a revisar" e fecha como "sem problema" (nota opcional) ou "suspeita" (nota interna obrigatória de pelo menos 10 caracteres, visível só a Supervisor e Admin), com um comentário ao Promotor separado e opcional (o formulário avisa "o Promotor lê este comentário"). O Admin reverte o veredito do Supervisor, com motivo; o Supervisor não reverte o do Admin. Qualquer um dos dois marca à mão uma Visita como "a revisar" ou dá "suspeita" sem haver Sinal, com nota. Cada mudança acrescenta uma linha à trilha (quem, quando, veredito e nota) e nada é apagado. A lista é uma só, com filtro por motivo e por Região; mostra a idade de cada item e destaca o que passou de 7 dias; a Visita nunca fecha sozinha. Sinal novo depois de "sem problema" devolve a Visita a "a revisar" (veredito antigo na trilha); depois de "suspeita", só acrescenta o Sinal. "Suspeita" não dispara nenhuma ação: nota, Cobertura, Ranking e acesso não mudam, e o sistema nunca usa "fraude confirmada".

**Blocked by:** `revisao-e-antifraude/01`.

**Status:** ready-for-agent

- [ ] Fechar como "sem problema" sai da lista pendente e mantém os Sinais guardados; a nota é opcional. Fechar como "suspeita" sem nota interna de pelo menos 10 caracteres é recusado com mensagem legível.
- [ ] Supervisor só decide Visitas das Regiões dele e só os motivos que lhe cabem; motivos só do Admin (encerrada pelo sistema, encerrada à força, foto não recebida, duplicada) ficam fora da lista dele.
- [ ] O Admin reverte o veredito do Supervisor com motivo; o Supervisor tentando reverter o do Admin recebe recusa; quem fecha primeiro fecha.
- [ ] Marcação manual: Supervisor (Regiões dele) e Admin põem qualquer Visita em "a revisar" ou dão "suspeita" sem Sinal, com nota; a marcação aparece na lista com o motivo "marcada à mão".
- [ ] A trilha da Visita mostra todas as linhas em ordem, com quem, quando, veredito e nota; mudar o veredito acrescenta uma linha e nunca apaga nem reescreve; decisões já tomadas antes deste ticket continuam legíveis.
- [ ] Sinal que chega depois de "sem problema" devolve a Visita a "a revisar" e preserva o veredito antigo na trilha; depois de "suspeita" a Visita continua "suspeita" com o Sinal acrescentado.
- [ ] A lista mostra a idade do item, destaca o que passou de 7 dias e nunca fecha sozinha por tempo. Há filtro por motivo e por Região, e o filtro "suspeita" funciona nas listas.
- [ ] "Suspeita" e "a revisar" não mudam nota, Cobertura nem Ranking; nenhuma resposta da API do Promotor traz Sinal, veredito ou nota interna; o comentário ao Promotor fica guardado como campo próprio, separado da nota interna.
- [ ] Decisão feita em sessão de suporte continua aparecendo como "Suporte Primor".
- [ ] Testes pelo seam da API cobrem: veredito, nota mínima, audiências, reversão do Admin, reabertura por Sinal novo, marcação manual, isolamento entre Empresas e escopo por Região; os testes de decisão existentes continuam passando ou são atualizados para a nova trilha.
