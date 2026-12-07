# Frequência de visita e montagem de Rotas

Type: grilling
Status: open
Blocked by: 04
Map: ../map.md

## Question

Como se define a importância de um PDV (volume de vendas, classificação manual, rede/canal) e a Frequência de visita correspondente? As Rotas continuam montadas à mão pelo Admin, ou o sistema sugere a Rota a partir da Frequência e da ordem otimizada? Quem pode alterar a Rota do dia?

Insumo do ticket resolvido "Perfis e permissões": só o Admin monta e edita Rotas; Rota e Visita fora da rota só com PDVs da Região atual do Promotor (todo PDV e todo Promotor pertencem a uma Região); cobrir outra Região é o Admin trocar a Região do Promotor pelo período; o Supervisor só consulta.

Insumo do ticket resolvido "Fluxo da Visita na v2" (06/12/2026): PDV que já teve Visita só se desativa, nunca se apaga; tirar um PDV da Rota nunca apaga a Visita feita nele (na v1 apagava). A Rota é a referência da cobertura: só Visita completa a um PDV da Rota conta, e Visita fora da rota (PDV da Região fora da Rota de hoje) não conta. A Justificativa vale para PDV da Rota de hoje ou passada, até 2 dias depois da data da Rota; decidir aqui se o Admin pode editar a Rota de um dia passado e com qual trilha, já que isso muda o que conta como PDV não visitado.

Insumo do ticket resolvido "Modelo de sincronização offline" (06/12/2026): o aparelho baixa as Rotas de 2 dias atrás até amanhã e a Visita grava a versão do pacote que o app tinha; a Rota precisa ter versão (uma revisão a cada edição) para o servidor julgar "fora da rota" pela versão que o Promotor viu. A data da Rota é a data no fuso da Região. O Promotor pode trabalhar com Rota até 2 dias desatualizada; a edição do Admin chega no próximo contato.
