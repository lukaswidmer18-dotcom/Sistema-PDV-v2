# 10: Justificativa do Admin em nome do Promotor

**What to build:** o Admin registra Justificativa em nome do Promotor para corrigir uma Rota de dia fechado (PDV que fechou, Rota montada errada), com motivo obrigatório e sem o prazo de 2 dias. Ela nasce aprovada, fica neutra na Cobertura (regra do ticket 09) e deixa trilha (quem, quando, motivo). Não existe editar Rota passada nem apagar entrada: esta é a única correção. Vale para a entrada da revisão da Rota que o Promotor recebeu e que ainda não tem Visita completa; só o Admin registra, Supervisor e Promotor não.

**Blocked by:** `revisao-e-antifraude/08`.

**Status:** ready-for-agent

- [ ] Admin escolhe Promotor, dia fechado e PDV da Rota sem Visita completa, informa o motivo e a Justificativa nasce aprovada, sem esperar decisão.
- [ ] Não há prazo de 2 dias; data futura continua recusada, e PDV com Visita completa ou fora da Rota daquele dia é recusado.
- [ ] O motivo é obrigatório (pelo menos 10 caracteres) e a trilha guarda o Admin, o instante e o motivo; a origem aparece como "registrada pelo Admin".
- [ ] A Cobertura, o Ranking e o "Seu mês" do Promotor refletem a entrada neutra assim que a Justificativa é registrada, pela regra do ticket 09.
- [ ] Já existindo Justificativa do Promotor para a mesma entrada, o Admin só a decide (ticket 08); não cria duplicada.
- [ ] Supervisor e Promotor recebem recusa ao tentar registrar; Admin só registra para Promotores da própria Empresa; Admin Terceiro segue a permissão atual de Admin, a confirmar na decisão pendente do roteiro de homologação.
- [ ] Rota de dia fechado continua travada: nenhuma edição de entrada nem exclusão passa por este fluxo.
- [ ] Testes pelo seam da API cobrem a criação aprovada, a ausência de prazo, a recusa para Supervisor e Promotor, a unicidade por entrada, o efeito na Cobertura e o isolamento entre Empresas.
