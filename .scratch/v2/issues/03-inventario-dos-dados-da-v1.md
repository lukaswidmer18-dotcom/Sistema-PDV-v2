# Inventário dos dados da v1

Type: task
Status: wontfix
Map: ../map.md

## Question

Levantar os fatos dos dados reais da v1 que as decisões de migração e hospedagem precisam: onde o banco está hospedado e como acessá-lo; quantidade de usuários, PDVs, produtos, Rotas, Visitas, fotos e Degustações; volume total das fotos no Blob; Visitas por dia em média; quantas Empresas aparecem no campo `company`.

HITL: o dono do produto fornece o acesso (ou um dump/as contagens); o agente roda as consultas e registra os números.

## Answer

Fora de escopo, sem levantar nada. O dono do produto decidiu em 06/12/2026 que a v2 não precisa dos dados da v1: o que interessa da v1 é a ideia do projeto e as regras de negócio. A v2 é um projeto novo, multiempresas, que começa sem migração e sem v1 e v2 em paralelo. O inventário só existia para alimentar migração e dimensionamento; o dimensionamento da v2 passa a vir de estimativa (ticket "Backend, banco e hospedagem").
