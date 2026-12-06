# Intervalo de almoço no app sem REP-P

Type: research
Status: resolved
Map: ../map.md

## Question

A v1 registra saída e retorno do almoço no app, sem ser ponto eletrônico oficial. Pela legislação atual (CLT, Portaria 671/2021 e entendimento recente da Justiça do Trabalho), quais são os riscos de manter esse registro como controle interno e o que ele precisa ter (ou não pode ter) para não ser confundido com registro oficial de jornada? Incluir o que muda se a empresa já usa outro sistema de ponto.

## Answer

Pesquisa completa em `docs/research/2026-12-almoco-sem-rep-p.md` (cada afirmação marcada como Fato, Inferência ou Não verificado). Não é parecer jurídico: a lista do que o jurídico/RH precisa validar está na seção 8 do arquivo.

- **O almoço é o menor risco; o grande é o art. 62, I da CLT** (atividade externa sem controle de jornada). Jornada com início e fim, horas de cada Visita, Rota definida pelo escritório e GPS pesam mais na jurisprudência do que o almoço. Tirar só o almoço não zera o risco. Desde o Tema 73 do TST (24/03/2025) o ônus de provar a impossibilidade de controle é do empregador. As Turmas do TST divergem: rotas pré-definidas e app com check-in/out já afastaram a exceção; ganhou o empregador quando a rota era própria e o aparelho não registrava visitas.
- **Rótulo não protege.** Não existe norma que defina requisitos de um controle interno "não oficial". A Portaria 671 só define o que torna um registro **oficial** (REP-P: INPI, atestado técnico, comprovante a cada marcação, relógio na Hora Legal, dados imutáveis, AFD/AEJ, ICP-Brasil). Um par saída/retorno de almoço se aproxima de "anotação de entrada e saída em registro eletrônico" (art. 75: só REP-C, REP-A ou REP-P).
- **Precisa ter (inferência):** finalidade real, ciência do Promotor, base legal registrada, coleta mínima, trilha de auditoria, acesso do titular, retenção definida, exportação para fiscalização. **Não pode ter (inferência):** "ponto" no nome (a tela da v1 é `PontoPage`), cálculo de hora extra ou saldo, horário fixo, edição silenciosa, GPS durante o intervalo sem necessidade (o intervalo não conta como trabalho, CLT art. 71 §2º; ponto mais frágil na LGPD).
- **Se a empresa já usa outro ponto:** para os mesmos Promotores, o app vira segundo controle do mesmo fato (risco de divergência) e contradiz o art. 62, I. Ponto oficial só para outros empregados, com Promotores no art. 62, I, é o cenário de maior risco. O app só como coletor de um REP-P de fornecedor é permitido (art. 75, parágrafo único), mas traz o escopo de REP-P que o mapa exclui.
- **Mudanças 2025-2026:** Súmula 437 do TST cancelada (Res. 225, 30/06/2025; vale o art. 71 §4º); Tema 300 do TST (norma coletiva e art. 62, I) pendente; EC 141/2026 reduz a jornada para 42h e depois 40h, e o divisor 220h usado pela v1 no custo por Visita muda (lida por resumo do Planalto; confirmar no DOU).
- **Limites:** vários sites de tribunais deram 403/503, então parte das decisões foi lida por notícia do tribunal, não pelo acórdão. Não decide manter ou remover o almoço: isso é do ticket "Jornada, localização e LGPD".
