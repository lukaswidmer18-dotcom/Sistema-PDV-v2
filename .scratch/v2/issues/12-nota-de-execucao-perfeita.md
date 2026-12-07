# Nota de Execução Perfeita

Type: grilling
Status: claimed
Blocked by: 09
Map: ../map.md

## Question

Quais Pilares compõem a Execução Perfeita, com que pesos, e de que dado de cada Visita sai cada Pilar (Ruptura, Pesquisa de preço, Checklist...)? Os Pilares e pesos são configuráveis por Empresa? A nota é por Visita, por PDV no período, ou as duas? Como ela aparece para o Promotor e para o Supervisor?

Insumo do ticket resolvido "Modelo de separação por Empresa": Checklist e Produtos são por Empresa, e toda Visita é de uma só Empresa. Decidir aqui se pesos e Pilares da Execução Perfeita variam por Empresa.

Insumo do ticket resolvido "Perfis e permissões": a Justificativa nasce pendente e é aprovada ou reprovada pelo Supervisor da Região ou pelo Admin; a Visita anulada sai das notas. Decidir aqui como Justificativa aprovada, reprovada e pendente entram na nota e no ranking, e como a Visita sinalizada entra.

Insumo do ticket resolvido "Fluxo da Visita na v2" (06/12/2026): a Visita é completa, incompleta ou anulada (a anulada sai das notas). Decidir aqui: (1) como a Visita incompleta entra na nota (PDV só com incompleta conta como não visitado, como Justificativa, ou com nota parcial) e se o motivo (loja fechada, esquecida) muda o efeito; (2) como a falta de registro de Ruptura e de Pesquisa de preço entra (ambas são opcionais para encerrar; ausência não vale "sem ruptura"); (3) a Visita fora da rota não aumenta a cobertura, mas conta na nota e no custo; (4) a Justificativa aprovada, reprovada ou pendente, sem repetir a distorção da v1, em que justificar piorava o ranking; (5) a correção do Admin (respostas, quantidades e datas) exige recalcular a nota da Visita; (6) a v1 tinha nota manual de 0,5 a 5 sobre "qualidade das fotos", que a v2 tirou: se a qualidade da foto for um Pilar, quem a avalia (pessoa ou, na fase futura, IA)? O Supervisor não altera nota (ticket 05).

## Progresso

Rascunho de trabalho; vira Answer quando o ticket fechar. Rodada 1 confirmada em 06/12/2026 pelo dono do produto ("pode gravar" logo após a rodada, tomado como aceite dos 4 itens).

### Já decidido em outros tickets, sem pergunta aqui

- O Supervisor não altera nota (ticket 05).
- Não há nota manual por Visita nem Pilar avaliado por pessoa na fase 1 (ticket 09, item 7).
- A Visita anulada sai das notas (ticket 05).
- A correção do Admin recalcula a nota da Visita (ticket 09, item 6).
- Reconhecimento de imagem por IA (share de gôndola, planograma) é fase futura (mapa).
- A nota vai de 0 a 100 e é composta por Pilares ponderados (glossário).

### Rodada 1: unidade, Pilares, pesos e ausência de registro

1. **Unidade da nota.**
   - A nota é calculada **por Visita completa**, de 0 a 100 (soma dos Pilares × pesos), e fica gravada na Visita.
   - Visita incompleta e Visita anulada **não têm nota** (não é zero: é sem nota). A falta de Visita entra na Cobertura do ranking, não na nota.
   - A nota de PDV, Promotor, Região ou Empresa em um período é a **média simples** das notas das Visitas completas. Não se guarda nota de PDV à parte: sempre se deriva das Visitas. O período é filtro; o padrão é o mês corrente.
   - Visita fora da rota conta na nota normalmente (ticket 09).
   - A sinalização de suspeita **não muda** a nota; só a anulação pelo Admin tira a Visita das notas. O Promotor não percebe que foi sinalizado.
   - A Justificativa não entra na nota (PDV não visitado não tem Visita). O efeito dela é na Cobertura (Rodada 2).
2. **Pilares da fase 1.**
   - **Três Pilares do sistema**, iguais para todas as Empresas, vindos de dado estruturado: **Disponibilidade** (da Ruptura), **Validade** (dos registros de Validade) e **Preço** (da Pesquisa de preço).
   - **Pilares do Checklist**, criados pelo Admin de cada Empresa, com nome livre (Espaço na gôndola, Ponto extra, Material de PDV, o que a Empresa quiser). Cada item do Checklist pode ser marcado como "pontua", ligado a um Pilar do Checklist, e diz qual resposta vale ponto (Sim ou Não; as opções certas de uma múltipla escolha; a presença da foto). Item de texto não pontua.
   - Não pontuam: **Foto de fachada** (pré-condição da Visita, não qualidade), **Caixas abertas** (abastecimento e custo) e **Cobertura e Frequência** (são do ranking do Promotor).
   - Nenhum Pilar é avaliado por pessoa na fase 1. A qualidade da foto também não é Pilar; a foto só pontua como presença.
3. **Pesos e configuração por Empresa.**
   - O Admin de cada Empresa define o **peso de cada Pilar**, em porcentagem, somando 100. Peso 0 desliga o Pilar. A fórmula dos três Pilares do sistema é a mesma em todas as Empresas; só o peso e os Pilares do Checklist variam.
   - A configuração tem **versão**, como o Checklist: mudar pesos ou Pilares vale só para Visitas completas que começam depois. A nota de cada Visita é gravada com a configuração da época; a correção do Admin recalcula com a configuração da época, não com a atual. O histórico nunca é recalculado.
   - Toda Empresa nasce com uma configuração padrão (valores na Rodada 2), criada pelo comando técnico que cria Empresa (ticket 07).
4. **Falta de registro.**
   - Pilar sem registro vale **0** naquela Visita. Os pesos **nunca se redistribuem** (a v1 tirava o componente ausente e redistribuía, o que premiava quem deixava de registrar). Encerrar a Visita continua possível sem registrar; só não pontua.
   - A etapa de Ruptura se **conclui** de uma de duas formas: listando os Produtos em ruptura (os demais ficam como disponíveis) ou tocando em **"Todos disponíveis"**, como o "Não encontrei produtos" da Validade. Etapa nunca concluída = Disponibilidade 0.
   - Preço não tem atalho (pede número): sem registro, o Pilar vale 0. Como o Preço se mede e o que acontece sem preço sugerido é da Rodada 2.
   - Item de Checklist que pontua e não foi respondido vale 0 ponto.
   - "Não encontrei produtos" zera a Disponibilidade. Como ele entra na Validade é da Rodada 2.

### Ainda a decidir (Rodada 2)

Fórmula de cada Pilar do sistema e como "Não encontrei produtos" entra na Validade; pesos padrão; como a Visita incompleta (e o motivo dela) e a Justificativa aprovada, reprovada e pendente entram no Ranking dos Promotores, sem repetir a distorção da v1; componentes e período do Ranking; como a nota aparece para Promotor e Supervisor.
