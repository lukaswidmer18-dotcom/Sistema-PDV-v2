# 07: Justificativa pedida pelo Promotor

**What to build:** o Promotor pede Justificativa para um PDV da Rota de hoje ou de dia passado que não recebeu Visita completa. Na aba Histórico do app aparece "Para justificar" no topo, com os PDVs ainda elegíveis, e cada Justificativa mostra o estado (pendente, aprovada, reprovada). Ao encerrar uma Visita como incompleta, o app oferece "Criar Justificativa" já com o motivo preenchido. O texto tem pelo menos 10 caracteres, sem foto; o prazo é de até 2 dias depois da data da Rota, no fuso da Região, nunca para data futura; há uma Justificativa por PDV da Rota; depois de decidida ela não muda e o Promotor não reescreve. A Justificativa nasce pendente. Se uma Visita completa chegar depois no PDV, a Justificativa fica sem efeito. O pedido é online nesta fatia e usa identificador do cliente idempotente, para a fila offline adotá-lo depois sem mudar o contrato. Esta fatia não decide a Justificativa (ticket 08) e ainda não muda a Cobertura (ticket 09).

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Promotor pede Justificativa para PDV da Rota de hoje ou passada sem Visita completa; PDV com Visita completa, PDV fora da Rota ou data futura são recusados com mensagem legível.
- [ ] Texto com menos de 10 caracteres é recusado; o pedido não aceita foto.
- [ ] Pedido até 2 dias depois da data da Rota (no fuso da Região) é aceito; no terceiro dia o PDV aparece sem Justificativa e o pedido é recusado.
- [ ] Segundo pedido para a mesma entrada de Rota é recusado; repetir o mesmo pedido com o mesmo identificador do cliente devolve o resultado original sem duplicar.
- [ ] A Justificativa nasce pendente e fica imutável para o Promotor depois de decidida; Visita completa que chegue depois no PDV deixa a Justificativa sem efeito.
- [ ] O Histórico do app mostra "Para justificar" (PDVs elegíveis dentro do prazo) e a lista de Justificativas com estado; encerrar como incompleta oferece "Criar Justificativa" com o motivo preenchido.
- [ ] O Promotor só vê e cria as próprias Justificativas; outro Promotor ou outra Empresa não acessa.
- [ ] A Justificativa não é confundida com o motivo de Visita fora da Rota digitado ao iniciar a Visita, que segue como está.
- [ ] Testes pelo seam da API cobrem elegibilidade, prazo de 2 dias com relógio fixado, unicidade, idempotência, escopo do Promotor e isolamento entre Empresas; a lógica de elegibilidade tem teste puro.
