# 02: Decidir as seis pendências que o código tomou por conta própria

**What to build:** o dono do produto responde, uma a uma, às seis decisões listadas em "Decisões pendentes do dono do produto" do roteiro de homologação, e cada resposta fica escrita onde a regra mora (ticket de origem, mapa e runbook), para que deixe de ser suposição do código. Quando a resposta muda o comportamento atual, nasce um ticket de código pequeno.

As seis decisões:

1. **Desvincular Aparelho:** o padrão mantém 7 dias de envio de pendências do Aparelho antigo; inverter para cortar na hora? (ticket 15, runbook do vínculo do Aparelho)
2. **Supervisor e Aparelho:** o Supervisor não é vinculado a Aparelho porque usa o mesmo login do painel; separar a sessão do app da sessão do painel antes de vincular? (ticket 15, ticket 29)
3. **Retenção:** a rotina não percorre Empresa suspensa; o nome do Vendedor da Degustação ainda não é apagado; o PDF da Degustação conta 12 meses da data do evento, talvez da decisão. (tickets 11 e 14)
4. **Admin Terceiro:** pode liberar Aparelho, importar planilha e mexer em pesos. É intencional? (ticket 05)
5. **Importação:** limite de 5.000 linhas (o ticket 27 dizia 10.000); Rota tudo-ou-nada por Promotor e dia; a mensagem de login "indisponível" revela que o nome existe em outra Empresa. (ticket 27, ticket 24)
6. **Frequência:** o filtro de Promotor mede a última Visita dele ou a Rota dele de hoje em diante; PDVs já existentes ficam Classe C (30 dias) até o Admin classificar. (ticket 13)

Tarefa humana: é decisão de produto e de risco. Um agente pode preparar a pergunta, as opções e a consequência de cada uma, e depois registrar a resposta, mas não decide.

**Blocked by:** None (can start immediately).

**Status:** ready-for-human

- [ ] Cada uma das seis decisões tem resposta registrada com data, no ticket de origem (comentário ou revisão) e na seção "Decisões pendentes" do roteiro, que passa a dizer "decidido" e não "pendente"
- [ ] O mapa (`map.md`) tem a revisão registrada em "Decisions so far" e o item correspondente sai de "Open questions"
- [ ] Onde a resposta contraria o comportamento atual, há um ticket de código novo, com critério de aceite objetivo
- [ ] A decisão 5 diz explicitamente se o limite de importação fica em 5.000 ou volta a 10.000, e se a mensagem de login deixa de revelar que o usuário existe em outra Empresa
- [ ] A decisão 3 diz de qual data conta a retenção do PDF da Degustação e se o nome do Vendedor passa a ser apagado, ficando condicionada ao parecer do ticket 19
- [ ] Nenhuma decisão é inferida pelo agente: sem resposta do dono do produto, o item permanece aberto
