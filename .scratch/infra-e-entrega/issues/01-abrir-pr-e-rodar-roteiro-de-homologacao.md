# 01: Abrir o PR da branch atual para main e rodar o roteiro de homologação logado e em aparelho

**What to build:** o trabalho recente (Ranking, "Seu mês", "Todos disponíveis", fase 1 de lacunas e as branches que ela inclui) entra em `main` por pedido de mudança, e o dono do produto confere de verdade o que hoje só foi testado por código: abre as telas novas logado na homologação, no navegador e num celular real, e registra o resultado de cada passo. Isto vale para o que o roteiro já lista como "nunca aberto": Importar planilhas, PDVs em atraso, Aparelhos, nota no detalhe da Visita, Ranking, "Seu mês", e uma execução real do Cron da homologação.

Tarefa humana: envolve conta do GitHub, navegador logado e aparelho do dono do produto. Um agente pode preparar a descrição do PR e o passo a passo, mas não executa os testes de aparelho nem decide o aceite.

**Blocked by:** None (can start immediately).

**Status:** ready-for-human

- [ ] Existe um PR da branch atual para `main` com descrição que resume as fatias entregues e aponta o roteiro de homologação; o CLAUDE.md pede PR, então não há push direto em `main`
- [ ] A ausência de checks no PR está escrita na descrição: não vale como aprovação de testes (o pipeline previsto no ticket 26 ainda não existe)
- [ ] As seções 6 a 10 do roteiro de homologação foram executadas com usuário logado; cada passo tem resultado registrado como passou, falhou ou não testado, com o motivo quando não passou
- [ ] O roteiro do Promotor no celular (instalar na tela inicial, modo avião, botão Voltar do Android, GPS negado, sessão expirada, tela de 360 px) foi rodado em pelo menos um Android e um iPhone reais, ou a falta do aparelho está registrada
- [ ] Uma execução real do Cron da homologação foi conferida (resultado em "execuções agendadas"), incluindo duas execuções seguidas devolvendo `closed` igual a zero na segunda
- [ ] Falhas encontradas viram tickets novos ou entram como comentário neste ticket; nenhuma é "corrigida" sem registro
- [ ] O PR foi aprovado e incorporado em `main` pelo dono do produto, e o mapa e o README refletem o novo estado

## Andamento

- **13/12/2026:** os PRs #6 a #9 (inclui o Ranking e "Seu mês") já estão em `main`; o PR do ticket não é mais necessário. Falta o dono do produto conferir se as descrições deles dizem que a falta de checks não vale como aprovação de testes (critério 2). Os critérios 1 e 7 ficam abertos até essa conferência e até o mapa e o README refletirem o estado.
- A homologação responde `/api/health` 200 e `/api/me/month` 401 sem login (a rota do "Seu mês" está publicada). Isso não prova que as telas funcionam.
- Folha para registrar o resultado de cada passo: `.scratch/infra-e-entrega/homologacao-resultados.md`. Os critérios 3 a 6 dependem de navegador logado e de aparelho real, então só o dono do produto fecha.
