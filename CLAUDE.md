# Sistema de Controle de PDV — v2

Nova versão do sistema de controle de promotores em PDV (Grupo Pluma). A v1 vive em
https://github.com/lukaswidmer18-dotcom/SISTEMA-CONTROLE-DE-PDV e serve de referência de
regras de negócio; o diagnóstico dela está em `docs/research/2026-12-diagnostico-v1.md`.

Idioma do projeto: português (código pode usar nomes em inglês; textos de UI, docs e
tickets em português).

## Agent skills

### Issue tracker

Provisório: tickets e o mapa do wayfinder ficam em markdown em `.scratch/` até o repo do GitHub ser conectado; depois migram para o GitHub Issues (`docs/agents/issue-tracker-github.md`). See `docs/agents/issue-tracker.md`.

### Triage labels

Rótulos padrão: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: um `GLOSSARY.md` e `docs/adr/` na raiz. See `docs/agents/domain.md`.
