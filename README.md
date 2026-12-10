# Sistema PDV v2

Nova versão do sistema de controle de promotores nos pontos de venda do Grupo Pluma (Bello, Levo, Pluma): PWA para Android e iPhone (promotores e supervisores), acessado por link e painel web (administração).

**Estado:** implementação inicial em andamento. O app já tem login, cadastros básicos, Rotas e Visitas simples, além de uma prévia publicada em `workers.dev`. Ainda não atende à especificação completa nem está pronto para dados reais.

## Onde está cada coisa

| O quê | Onde |
|---|---|
| Mapa do planejamento (objetivo, premissas, decisões, pendências) | `.scratch/v2/map.md` |
| Tickets de decisão | `.scratch/v2/issues/` |
| Vocabulário do domínio | `GLOSSARY.md` |
| Decisões de arquitetura (ADRs) | `docs/adr/` |
| Estado do código, lacunas e próximos passos | `.scratch/v2/map.md` |
| Visual aplicado | `src/styles.css` |
| Histórico da direção visual anterior | `design/DESIGN.md` |
| Diagnóstico da v1 | `docs/research/2026-12-diagnostico-v1.md` |
| Pesquisa de mercado e boas práticas | `docs/research/2026-12-pesquisa-mercado.md` |
| Pesquisa de infraestrutura (Cloudflare, banco, fotos, custos) | `docs/research/2026-12-infra-backend-e-hospedagem.md` |
| Regras da Visita na v1, lidas no código | `docs/research/2026-12-regras-da-visita-na-v1.md` |
| Instruções para agentes (Claude Code) | `CLAUDE.md` e `docs/agents/` |

A v1, usada como referência de regras de negócio e origem dos dados, está em https://github.com/lukaswidmer18-dotcom/SISTEMA-CONTROLE-DE-PDV.

## Desenvolvimento

O mapa e os 29 tickets em `.scratch/v2/` guardam as decisões e pendências de produto. `resolved` significa decisão tomada; não confirma implementação. Leia o ticket e as ADRs relacionadas antes de alterar uma regra.

Comandos disponíveis: `npm run dev`, `npm run build`, `npm run typecheck` e `npm test`. O projeto ainda não tem suíte de testes própria nem pipeline de CI. A conta Cloudflare e o banco configurados pertencem ao ambiente de protótipo; não use dados reais de Promotores.
