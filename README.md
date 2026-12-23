# Sistema PDV v2

Nova versão do sistema de controle de promotores nos pontos de venda do Grupo Pluma (Bello, Levo, Pluma): PWA para Android e iPhone (promotores e supervisores), acessado por link e painel web (administração).

**Estado (12/12/2026):** branch `feat/primor-fase1-lacunas` (sobre `feat/primor-real-test-readiness`) com Degustação pública, Checklist publicável com fotos, Campos dos Formulários, Desempenho com Nota de Execução Perfeita, Revisão, mapa de GPS, app do Promotor com PWA, Importar planilhas, Classe e Frequência com "PDVs em atraso", Vínculo do Aparelho e rotinas agendadas (encerrar esquecidas e retenção de 12 meses), tudo publicado só em homologação (migrations até 0031). Produção não foi tocada. Roteiro de teste, decisões pendentes e bloqueios para dados reais: `docs/runbooks/roteiro-teste-homologacao.md`. As telas novas ainda não foram abertas em navegador logado nem em aparelho real, e a D1 real só recebeu as migrations e consultas de conferência. Ainda faltam, entre outros, antifraude, Pendências com Web Push, fila offline completa, Ranking e fotos no R2. A prévia não está pronta para dados reais.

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

## Homologação isolada

Atualização de 11/12/2026: existe um Worker e um D1 de homologação separados da produção. Esta secao atualiza a afirmação abaixo de que o projeto nao tem suíte de testes propria: agora `npm test` executa testes das regras de domínio da Visita.

- URL: https://sistema-pdv-v2-staging.lukaswidmer18.workers.dev
- A base usa dados fictícios e não recebe cópia dos dados de produção.
- O cenário tem Admin, Promotor, Região, PDV, Produto e Rotas para 11 e 12/12/2026.
- Desenvolvimento no modo de homologação: `npm run dev -- --mode staging`.
- Publicar apenas homologação: `npm exec cf -- deploy --mode staging` (desde 23/12/2026 é o único jeito de atualizá-la; rode antes `node scripts/migrate-d1.mjs --mode staging`).
- Publicar produção: automático a cada merge na `main` (`docs/runbooks/publicacao-automatica.md`). Manual só em emergência: `node scripts/migrate-d1.mjs --mode production` e depois `npm exec cf -- deploy --mode production`.
- Aplicar migrations no D1 de homologação: `npm exec cf -- d1 migrations apply ab281915-7e45-4328-a5e8-1b7d7eaf3c3f --dir db/migrations`.
- Redefinir senha do Admin, sempre selecionando ambiente: `npm run reset:admin -- --mode staging` ou `npm run reset:admin -- --mode production`.
- Ativar e preparar a Central Master: `docs/runbooks/acesso-master-central.md`.
- Verificações locais: `npm test`, `npm run typecheck` e `npm run build`. A cobertura das regras de negócio (meta de 80%) roda com `npm run test:coverage`; como manter a lista de módulos está em `docs/runbooks/qualidade-e-cobertura.md`.
- CI/CD: `.github/workflows/quality.yml` executa testes, typecheck e build nos pull requests e nos pushes de outros ramos. Na `main`, `.github/workflows/deploy.yml` roda esses checks e, passando, migra os bancos e publica direto em produção (a homologação não recebe a `main` sozinha; `docs/runbooks/publicacao-automatica.md`).

Não use dados reais de Promotores nessa homologação. Os tickets jurídicos 16 e 19 seguem pendentes; nao inicie coleta de localização com pessoas reais ate registrar as aprovações.

## Desenvolvimento

O mapa e os 29 tickets em `.scratch/v2/` guardam as decisões e pendências de produto. `resolved` significa decisão tomada; não confirma implementação. Leia o ticket e as ADRs relacionadas antes de alterar uma regra.

Comandos disponíveis: `npm run dev`, `npm run build`, `npm run typecheck` e `npm test`. O projeto agora tem uma suíte Vitest de domínio; ainda não tem pipeline de CI. A conta Cloudflare e os dados de produção são separados da homologação. Use somente dados fictícios na homologação.
