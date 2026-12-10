# Sistema de Controle de PDV — v2

Nova versão do sistema de controle de promotores em PDV (Grupo Pluma). A v1 vive em
https://github.com/lukaswidmer18-dotcom/SISTEMA-CONTROLE-DE-PDV e serve de referência de
regras de negócio; o diagnóstico dela está em `docs/research/2026-12-diagnostico-v1.md`.

Idioma do projeto: português (código pode usar nomes em inglês; textos de UI, docs e
tickets em português).

## Estado atual

A implementação inicial existe e está publicada como prévia em `workers.dev`. Login, cadastros básicos, Rotas e Visitas simples funcionam; PWA offline, isolamento por banco de Empresa, segurança prevista, relatórios e outros fluxos ainda faltam. A prévia não está pronta para dados reais.

- Mapa e status do produto: `.scratch/v2/map.md`.
- Tickets de decisão: `.scratch/v2/issues/` (`Status:`, `Type:` e `Blocked by:` no topo). `resolved` registra uma decisão; não significa código entregue.
- Vocabulário: `GLOSSARY.md`. Decisões de arquitetura: `docs/adr/`.
- Antes de implementar, confira tickets e ADRs relacionados. Decisões posteriores prevalecem quando revisam decisões anteriores; registre a revisão no mapa e na ADR afetada.
- A especificação de produto está mapeada, mas falta convertê-la em especificação técnica e tarefas de implementação.
- Main deve receber mudanças por PR. O pipeline previsto no ticket 26 ainda não existe; não trate a ausência de checks como aprovação de testes.

## Agent skills

### Issue tracker

Provisório: tickets e o mapa do wayfinder ficam em markdown em `.scratch/`; quando o usuário pedir, migram para o GitHub Issues (`docs/agents/issue-tracker-github.md`). See `docs/agents/issue-tracker.md`.

### Triage labels

Rótulos padrão: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: um `GLOSSARY.md` e `docs/adr/` na raiz. See `docs/agents/domain.md`.
