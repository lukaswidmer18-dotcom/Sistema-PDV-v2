# Sistema de Controle de PDV — v2

Nova versão do sistema de controle de promotores em PDV (Grupo Pluma). A v1 vive em
https://github.com/lukaswidmer18-dotcom/SISTEMA-CONTROLE-DE-PDV e serve de referência de
regras de negócio; o diagnóstico dela está em `docs/research/2026-12-diagnostico-v1.md`.

Idioma do projeto: português (código pode usar nomes em inglês; textos de UI, docs e
tickets em português).

## Estado atual

Fase de planejamento com o `wayfinder` (skills do Matt Pocock). Ainda não há código.

- Mapa: `.scratch/v2/map.md` (destino, premissas, decisões, pendências, fora de escopo).
- Tickets de decisão: `.scratch/v2/issues/` (`Status:`, `Type:`, `Blocked by:` no topo).
- Vocabulário: `GLOSSARY.md`. Decisões de arquitetura: `docs/adr/`.
- Para continuar: rode o `wayfinder` no modo "work through the map" com `.scratch/v2/map.md`, um ticket de conversa por sessão. Quando o mapa limpar: `/to-spec` e `/to-tickets`.

## Agent skills

### Issue tracker

Provisório: tickets e o mapa do wayfinder ficam em markdown em `.scratch/`; quando o usuário pedir, migram para o GitHub Issues (`docs/agents/issue-tracker-github.md`). See `docs/agents/issue-tracker.md`.

### Triage labels

Rótulos padrão: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: um `GLOSSARY.md` e `docs/adr/` na raiz. See `docs/agents/domain.md`.
