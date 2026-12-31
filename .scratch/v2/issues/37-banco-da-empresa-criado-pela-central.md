# Banco da Empresa criado pela Central

Type: research
Status: needs-info
Map: ../map.md

## Pedido do dono do produto (31/12/2026)

Quando o Master cadastra um Cliente ou uma Empresa, o banco deve ser criado sozinho.

## Como está hoje

O passo é manual (`docs/runbooks/acesso-master-central.md`): criar o D1, registrar em `db/company-databases.json`, aplicar as migrations, gravar o espelho e publicar. O Worker só enxerga banco declarado na publicação.

## A pesquisar antes de decidir

- A Central disparar uma automação que faz os passos do runbook e republica: quanto tempo leva, qual credencial precisa e o que fazer com a aprovação manual da publicação.
- Alternativas sem republicar e o que mudam na ADR 0004.
