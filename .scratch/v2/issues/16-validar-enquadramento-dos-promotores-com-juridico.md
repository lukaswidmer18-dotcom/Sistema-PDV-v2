# Validar o enquadramento dos Promotores com jurídico e RH

Type: task
Status: claimed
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

- **09/12/2026: ticket reivindicado; roteiro de conversa montado. Nenhuma resposta foi colhida.** A resposta só existe depois que o jurídico e o RH falarem; o ticket fica `claimed` até o dono do produto registrar o que ouviu. O roteiro abaixo reúne as perguntas deste ticket e as do ticket "Validar com o jurídico o dado fora do Brasil", que o próprio ticket recomenda levar na mesma conversa. Está em linguagem de quem não é de TI, para o dono do produto levar ou encaminhar como está.

### Roteiro para a conversa com o jurídico e o RH

**Em poucas palavras, o que o sistema faz.** O Promotor usa o celular para registrar o começo e o fim do dia de trabalho ("Jornada"), tirar fotos nas lojas que visita e registrar a Visita. O aparelho anota a localização (GPS) no começo e no fim do dia e em cada Visita. Opcionalmente, por Empresa, ele também registra a saída e a volta do almoço, só os dois horários. O sistema não calcula horas trabalhadas, saldo nem hora extra, e não avisa sobre horário. Supervisor e Admin veem os instantes de começo e fim como fatos do dia. Não é ponto eletrônico (REP-P). Os dados ficam em servidores da Cloudflare nos EUA, porque o serviço não tem região no Brasil.

**Bloco A. Enquadramento dos Promotores (este ticket)**

1. Como os Promotores estão enquadrados hoje: atividade externa sem controle de jornada (art. 62, I da CLT, anotado na carteira) ou jornada controlada? (O divisor de 220 horas usado pelo sistema atual sugere jornada controlada.)
2. Quem contrata o Promotor: uma Empresa do Grupo ou uma terceirizada? Existe ponto oficial (REP) para ele, ou só para outros empregados?
3. A norma coletiva da categoria (convenção ou acordo) diz o quê sobre jornada externa e sobre intervalo?
4. Registrar a Jornada e o almoço no app, como controle interno que não é ponto, é aceitável? Com quais cuidados (finalidade, ciência do Promotor, retenção)? O nome "Jornada" serve, ou outro nome evita confusão com ponto? (Trocar o nome é só mudar o texto na tela.)
5. Por quanto tempo é preciso guardar os instantes de Jornada e de almoço? Hoje ficam enquanto a Visita ficar, sem apagamento.
6. A EC 141/2026 (42 horas, depois 40) muda o divisor de horas que o sistema usa para calcular o custo de cada Visita? Qual divisor usar?

**Bloco B. Localização e termo de ciência (item 4 do "Insumo" acima)**

7. Qual a base legal para tratar a localização do Promotor? (O sistema chama o termo de "ciência", não de consentimento.) A finalidade "comprovar a presença e a execução nas Visitas" serve? Qual o texto do termo? Cada Empresa (Bello, Levo e Pluma) é controladora própria, então o termo é um por Empresa?

**Bloco C. Dado fora do Brasil (ticket "Validar com o jurídico o dado fora do Brasil")**

8. Guardar dado de Promotor em servidor nos EUA é transferência internacional de dados? Qual base do art. 33 da LGPD o Grupo usaria?
9. O contrato de tratamento de dados (DPA) da Cloudflare cita as cláusulas da União Europeia, do Reino Unido e da Suíça e o Data Privacy Framework dos EUA, e não a LGPD. A Cloudflare oferece as cláusulas-padrão da Resolução ANPD 19/2024, que devem ser adotadas sem alteração? O jurídico aceita o contrato como está?
10. Em caso de incidente, o prazo é de 3 dias úteis para comunicar a ANPD e os titulares. Quem no Grupo avisa, e como a Cloudflare avisa o Grupo?
11. Estes prazos de guarda servem, ou o jurídico pede outros? Fotos: 12 meses, depois apagadas. Coordenadas de localização: 12 meses. Cópias de segurança com dado pessoal: 90 dias. Registros técnicos (logs): 7 dias, sem dado pessoal.
12. É preciso avisar o Promotor, ou colher um termo, sobre o local onde os dados ficam guardados?

**O que registrar ao voltar** (sem nome de pessoa, de loja nem número de processo): a resposta de cada item de 1 a 12, quem respondeu (cargo) e a data; o que o jurídico exigiu como condição; e se alguma resposta muda o sistema.

**O que cada resposta muda no sistema**

| Se o jurídico disser | O que acontece |
|---|---|
| Os Promotores estão em jornada controlada e o app pode registrar como controle interno | Nada muda; o dono do produto liga o Almoço nas Empresas que quiser. |
| Os Promotores estão no art. 62, I, ou o registro precisa de cuidados | Ajustar o nome "Jornada", o texto do termo e talvez o que o Supervisor vê; o Almoço continua desligado. |
| Pede outro prazo de guarda | Muda o prazo do apagamento automático (fotos, coordenadas, cópias de segurança). |
| Exige dado no Brasil | O ticket "Backend, banco e hospedagem" reabre: banco em região brasileira (custo estimado de R$ 310 a 1.250 por mês, podendo passar do teto de R$ 500), ADR 0004 substituído. |
| Aceita o contrato da Cloudflare como está | Nada muda. |

Não bloqueia nenhum ticket do mapa nem o protótipo. Bloqueia ligar o Almoço e ir para produção com Promotores reais.
