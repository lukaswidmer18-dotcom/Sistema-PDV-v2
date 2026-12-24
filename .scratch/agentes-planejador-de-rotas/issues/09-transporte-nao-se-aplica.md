# 09: Transporte "não se aplica"

**What to build:** No transporte do Promotor (ficha 08) o Admin pode escolher **"não se aplica"**. A escolha fica gravada: o Planejador não calcula custo de deslocamento para esse Promotor, não usa o padrão da Empresa para ele e não o conta como transporte pendente. Spec: `agentes-planejador-de-rotas`, seção "Transporte do Promotor"; ticket 32, decisão 15.

**Blocked by:** 08 (entregue).

**Status:** ready-for-agent (entregue em 24/12/2026, aguardando PR)

**Decidido em 24/12/2026 (dono do produto)**

- Existe a opção "não se aplica" no transporte do Promotor.
- Promotor **sem cadastro** continua usando o padrão da Empresa (a suposição da ficha 08 está confirmada). "Não se aplica" é diferente de não informado.

**Critérios**

- [x] Migration `0055`, compatível com o código antigo: o `CHECK` de `mode` aceita `nao_se_aplica`, sem combustível nem passagem; as linhas já cadastradas ficam como estão.
- [x] A API aceita `{ "mode": "nao_se_aplica" }` e recusa qualquer campo de combustível ou passagem junto.
- [x] O formulário (cadastro do Promotor e Planejador > Transporte dos Promotores) oferece "Não se aplica" e explica o efeito.
- [x] Análise de Rota e resumo: sem custo, sem padrão da Empresa; o km da Rota continua aparecendo. O resumo diz quantos Promotores estão assim, sem tratar como pendência.
- [x] Completude e totais contam o Promotor como cadastrado.
- [x] Sem ranking nem nome de Promotor no resumo (ADR 0007).
- [x] Atualizar o runbook.
