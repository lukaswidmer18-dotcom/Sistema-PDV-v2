# Validar o enquadramento dos Promotores com jurídico e RH

Type: task
Status: open
Map: ../map.md

## Question

A pesquisa "Intervalo de almoço no app sem REP-P" (`docs/research/2026-12-almoco-sem-rep-p.md`, seção 8) mostrou que o risco central não é o almoço e sim o enquadramento do Promotor no art. 62, I da CLT, e que a resposta depende de fatos da empresa que a pesquisa não tem. Levantar com o jurídico/RH do Grupo Pluma:

- Como os Promotores são enquadrados hoje: atividade externa sem controle de jornada (art. 62, I, anotado na CTPS) ou jornada controlada? O divisor 220h usado pela v1 sugere jornada controlada.
- O vínculo é com o Grupo ou com uma terceirizada? Há ponto oficial (REP) para eles ou só para outros empregados?
- Norma coletiva da categoria: o que ela diz sobre jornada externa e intervalo?
- O jurídico aceita o registro de Jornada e de almoço no app como controle interno, e com que cuidados (finalidade, ciência, retenção)?
- Efeito da EC 141/2026 (42h e depois 40h) no divisor de horas usado no custo por Visita.

HITL: o dono do produto leva as perguntas ao jurídico/RH e registra as respostas. Não bloqueia o ticket "Jornada, localização e LGPD": ele começa com o que o dono do produto já sabe e deixa em aberto o que depende desta validação; a resposta pode chegar durante ou depois.

Insumo do ticket resolvido "Jornada, localização e LGPD" (07/12/2026): o que a v2 já decidiu e depende desta validação para valer em produção. (1) O Almoço é opção por Empresa, desligada por padrão; só o dono do produto a liga, depois desta resposta, e ela registra apenas o horário de saída e de retorno (sem GPS, sem cálculo). O jurídico aceita registrar o almoço assim, e com que cuidados? (2) Início e fim da Jornada aparecem ao Supervisor e ao Admin como fatos do dia, sem horas trabalhadas, saldo, hora extra nem alerta de horário. O jurídico aceita esse desenho como controle interno que não é ponto? O nome "Jornada" serve ou convém outro (a troca seria só de nome na tela)? (3) Prazo legal de guarda dos instantes de Jornada e de almoço: hoje ficam enquanto a Visita ficar, sem apagamento. (4) Base legal do tratamento da localização (a v2 chama o termo de "ciência", não de consentimento), finalidade declarada ("comprovar a presença e a execução nas Visitas") e texto do termo, um por Empresa, já que Bello, Levo e Pluma são controladoras diferentes.


## Comments

- **10/12/2026:** O plano de execução registra que as validações já foram confirmadas pelo dono do produto. As respostas do Jurídico/RH para as perguntas acima, porém, não foram transcritas neste ticket. Mantido aberto; não inferir enquadramento, base legal, retenção ou texto aprovado.
