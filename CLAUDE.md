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
- Main deve receber mudanças por PR. **Merge na main publica sozinho direto em produção, sem passar por homologação** (`.github/workflows/deploy.yml`; decisão de 21/12/2026, revisada em 23/12/2026; revisão do ticket 26; a homologação só muda por publicação manual): só faça merge com os checks verdes e com migration compatível com o código antigo. Sem os segredos da Cloudflare no GitHub o deploy falha (`docs/runbooks/publicacao-automatica.md`, que também diz como proteger a main antes de criar os segredos).
- **Homologação e produção são ambientes separados**: bancos de controle, Masters, Clientes e Empresas (com IDs diferentes) não se copiam sozinhos. O deploy leva código e migrations, nunca Empresas, usuários nem dados de teste. Quando a pessoa disser que algo "sumiu" ou que o sistema "está atrás", confira primeiro em qual ambiente ela trabalhou (`docs/runbooks/acesso-master-central.md`) e se o clone local está igual ao `origin/main` (`git fetch`). Para ver qual versão cada ambiente roda: `npm run versoes` (compara a `main` com a produção pelo carimbo de versão do `/api/health`; `-- --homologacao` inclui a homologação).

## Agent skills

### Issue tracker

Provisório: tickets e o mapa do wayfinder ficam em markdown em `.scratch/`; quando o usuário pedir, migram para o GitHub Issues (`docs/agents/issue-tracker-github.md`). See `docs/agents/issue-tracker.md`.

### Triage labels

Rótulos padrão: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: um `GLOSSARY.md` e `docs/adr/` na raiz. See `docs/agents/domain.md`.

## Identidade Visual GALNAR

O sistema se chama **Primor**; a **GALNAR** é a empresa que o desenvolve. A interface usa a paleta GALNAR (Carbon, Swiss Red, Alpine, Titanium) sobre a direção Neobrutalismo já aprovada (contorno, sombra dura, Geist). Antes de criar, modificar ou revisar qualquer interface, leia `DESIGN_SYSTEM.md` (manual da marca GALNAR) e `design/DESIGN.md` (regras do Primor). As cores vivem em `design/tokens.css`; use os tokens `--pdv-*` em vez de hex.

Use só os ativos oficiais da marca, em `design/marca/galnar/`, pelo componente `GalnarCredit` (`src/galnar-credit.tsx`): sem recriar, distorcer, recolorir ou aplicar sombra no logotipo. Preserve a arquitetura, as regras de negócio e as funcionalidades existentes. Mudança visual não altera lógica.
