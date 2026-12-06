# Mapa: Sistema de Controle de PDV v2

## Destination

Uma especificação completa da v2, pronta para virar tickets de desenvolvimento com `/to-spec` e `/to-tickets`: o que o sistema faz, para quem, com que arquitetura, e como os dados da v1 chegam até ele.

## Notes

- **Domínio:** execução de trade marketing no PDV (Grupo Pluma: Bello, Levo, Pluma). Vocabulário em `GLOSSARY.md`; use os termos de lá.
- **Skills:** tickets `grilling` chamam `grilling` + `domain-modeling`; `research` chamam `research`; `prototype` chamam `prototype`.
- **Fontes:** v1 em https://github.com/lukaswidmer18-dotcom/SISTEMA-CONTROLE-DE-PDV (referência de regras); `docs/research/2026-12-diagnostico-v1.md`; `docs/research/2026-12-pesquisa-mercado.md`.
- **Premissas fixadas no mapeamento (05/12/2026):**
  - Código novo, com a v1 como referência de regras e origem dos dados (`docs/adr/0001-reescrita-com-a-v1-como-referencia.md`).
  - Migrar todos os dados da v1, inclusive o histórico; v1 e v2 em paralelo por um período curto.
  - Separação por Empresa desde o início (`docs/adr/0002-separacao-por-empresa-desde-o-inicio.md`).
  - Perfis: Admin, Supervisor e Promotor. O Vendedor pede Degustação sem login, com Código de acompanhamento.
  - App para Android e iPhone (iPhone incluído em 06/12/2026).
  - Escopo: tudo o que a v1 faz, corrigido; offline-first; antifraude; localização só durante a Jornada; nota de Execução Perfeita; Frequência de visita por importância do PDV; Supervisor; separação por Empresa.
  - Um único Aparelho por usuário; entrar de outro Aparelho exige liberação do Admin (detalhes no ticket "Vínculo do Aparelho ao usuário", 06/12/2026).
  - Equipe: o dono do produto e o Claude. Entrega em fases (base → Visita completa → indicadores), sem data fixa.
- **Tracker provisório:** markdown em `.scratch/v2/`; migra para o GitHub Issues quando o repo for conectado.

## Decisions so far

<!-- uma linha por ticket resolvido: [título](issues/NN-slug.md): resumo da resposta -->

- [Vínculo do Aparelho ao usuário](issues/15-vinculo-do-aparelho-ao-usuario.md): um Aparelho por usuário no app; primeiro login vincula; troca só com Liberação do Admin; antigo só sincroniza pendências por 7 dias; Admin desvincula e vê histórico.

## Not yet specified

- **Estratégia de migração e virada da v1 para a v2:** ordem de migração, período em paralelo, o que acontece com Visitas em andamento no dia da virada. Depende do inventário dos dados da v1.
- **Relatórios e painéis do Admin e do Supervisor:** quais telas de indicadores, exportações (Excel/PDF) e filtros a v2 precisa ter. Depende da nota de Execução Perfeita e dos perfis.
- **Notificações:** o que avisa quem (Promotor sobre nota que caiu, Supervisor sobre Visita suspeita, Admin sobre Degustação nova) e por qual canal.
- **Identidade visual e padrões de tela do app e do painel:** marcas por Empresa ou uma identidade única do grupo.
- **Qualidade e entrega:** estratégia de testes, CI, ambientes (homologação e produção) e distribuição do app (Play Store ou APK direto no Android; App Store, TestFlight ou distribuição corporativa no iPhone, com conta de desenvolvedor Apple).
- **Integração com o sistema comercial:** importar PDVs, Clifor e produtos automaticamente em vez de planilha.

## Out of scope

- Reconhecimento de imagem por IA (share de gôndola, ruptura e planograma pela foto): fase futura; a v2 só padroniza as fotos.
- Gamificação completa (pontos, conquistas, competições): fase futura; a v2 mantém o ranking.
- Controle de despesas e quilometragem.
- Ponto eletrônico oficial (REP-P, Portaria 671).
