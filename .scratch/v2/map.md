# Mapa: Sistema de Controle de PDV v2

## Destination

Uma especificação completa da v2, pronta para virar tickets de desenvolvimento com `/to-spec` e `/to-tickets`: o que o sistema faz, para quem, com que arquitetura. A v2 é um projeto novo e multiempresas; a v1 só empresta as regras de negócio.

## Notes

- **Domínio:** execução de trade marketing no PDV (Grupo Pluma: Bello, Levo, Pluma). Vocabulário em `GLOSSARY.md`; use os termos de lá.
- **Skills:** tickets `grilling` chamam `grilling` + `domain-modeling`; `research` chamam `research`; `prototype` chamam `prototype`.
- **Fontes:** v1 em https://github.com/lukaswidmer18-dotcom/SISTEMA-CONTROLE-DE-PDV (referência de regras); `docs/research/2026-12-diagnostico-v1.md`; `docs/research/2026-12-pesquisa-mercado.md`; `docs/research/2026-12-capacidades-do-pwa.md`; `docs/research/2026-12-infra-backend-e-hospedagem.md`; `docs/research/2026-12-regras-da-visita-na-v1.md`.
- **Premissas fixadas no mapeamento (05/12/2026):**
  - Código novo, com a v1 como referência de regras e origem dos dados (`docs/adr/0001-reescrita-com-a-v1-como-referencia.md`).
  - Sem migração de dados da v1: a v2 começa do zero, sem histórico e sem v1 e v2 em paralelo (decisão do dono do produto, 06/12/2026, que revisou a premissa de 05/12 de migrar tudo).
  - Separação por Empresa desde o início (`docs/adr/0002-separacao-por-empresa-desde-o-inicio.md`); o isolamento virou um banco por Empresa (`docs/adr/0004-cloudflare-e-um-banco-por-empresa.md`).
  - Hospedagem, deploy e "todo o resto" na Cloudflare (decisão do dono do produto, 06/12/2026; ADR 0004), com teto de R$ 500 por mês de infraestrutura na fase 1. Condicionada ao ticket "Validar com o jurídico o dado fora do Brasil": se o jurídico exigir dado no Brasil, o ticket "Backend, banco e hospedagem" reabre.
  - Perfis: Admin, Supervisor, Promotor e Diretoria (só leitura, sem Empresa; incluída em 06/12/2026). O Vendedor pede Degustação sem login, com Código de acompanhamento.
  - O app do Promotor é um **PWA** (acessado por link e instalado na tela inicial), no Android e no iPhone, sem app nativo e sem loja (decisão do dono do produto, 06/12/2026, que substituiu app nativo; limites e consequências em "Stack do PWA do Promotor" e em `docs/adr/0003-pwa-em-vez-de-app-nativo.md`). Condicionada ao ticket "Protótipo do PWA em aparelhos reais": se um teste de gravidade alta falhar, a decisão reabre.
  - Escopo: tudo o que a v1 faz, corrigido; offline-first; antifraude; localização só durante a Jornada; nota de Execução Perfeita; Frequência de visita por importância do PDV; Supervisor; separação por Empresa.
  - Um único Aparelho por usuário; entrar de outro Aparelho exige liberação do Admin (detalhes no ticket "Vínculo do Aparelho ao usuário", 06/12/2026).
  - Equipe: o dono do produto e o Claude. Entrega em fases (base → Visita completa → indicadores), sem data fixa.
- **Tracker provisório:** markdown em `.scratch/v2/`; migra para o GitHub Issues quando o repo for conectado.

## Decisions so far

<!-- uma linha por ticket resolvido: [título](issues/NN-slug.md): resumo da resposta -->

- [Perfis e permissões](issues/05-perfis-e-permissoes.md): quatro perfis (Admin por Empresa e só ele monta Rotas; Supervisor só consulta, sinaliza e aprova Justificativas nas Regiões dele; Promotor só executa; Diretoria só leitura, sem Empresa); Região é lista plana por Empresa com no máximo um Supervisor, e Promotor e PDV pertencem a uma só; Rota só com PDVs da Região do Promotor; Visita encerrada nunca se apaga, o Admin anula com motivo.
- [Modelo de separação por Empresa](issues/04-modelo-de-separacao-por-empresa.md): nada é compartilhado entre Empresas; mesma loja física em duas Empresas são dois PDVs; usuário pertence a uma só Empresa (login único no sistema); Promotor transferido ganha cadastro novo; visão do grupo só de leitura; Empresa nova criada fora do app; isolamento lógico num banco só.
- [Capacidades nativas do app (Android e iPhone)](issues/01-capacidades-nativas-do-app.md): Capacitor 9 e RN/Expo 58 cobrem GPS falso, câmera, SQLite, segundo plano e ID do Aparelho, mas nenhum entrega foto ao vivo com marca d'água pronta; plugins de segundo plano do Capacitor são de comunidade/pagos e sem verificação na v9; Keychain do iPhone não documentado; lacunas pedem aparelho real. Não escolhe a stack. Feita para app nativo; o dono do produto escolheu PWA depois (06/12/2026), então vale só como contraste.
- [Intervalo de almoço no app sem REP-P](issues/02-intervalo-de-almoco-no-app-sem-rep-p.md): o risco central é o art. 62, I da CLT (Jornada, Visitas, Rota e GPS pesam mais que o almoço); rótulo não protege; ônus da prova é do empregador (Tema 73); depende de fatos do jurídico/RH (ticket "Validar o enquadramento dos Promotores"). Não decide manter ou tirar o almoço.
- [Vínculo do Aparelho ao usuário](issues/15-vinculo-do-aparelho-ao-usuario.md): um Aparelho por usuário no app; primeiro login vincula; troca só com Liberação do Admin; antigo só sincroniza pendências por 7 dias; Admin desvincula e vê histórico. A resposta sobre reinstalar e formatar foi refeita pela decisão PWA: reinstalar, limpar dados ou trocar de navegador também exige Liberação.
- [Stack do PWA do Promotor](issues/06-stack-do-app-mobile.md): app em PWA instalado e obrigatório; sem rastro contínuo (localização só nos momentos-chave, com o app aberto); GPS falso só por heurística, Visita suspeita e nunca bloqueio; foto só por câmera ao vivo, sem galeria; Aparelho é uma instalação por usuário (chave não exportável mais Liberação do Admin); app e painel são dois aplicativos web no mesmo repositório (React, TypeScript, Vite, Workbox, IndexedDB); protótipo em aparelhos reais antes de desenvolver.
- [Backend, banco e hospedagem](issues/07-backend-banco-e-hospedagem.md): tudo na Cloudflare (Workers, D1, R2), um D1 por Empresa mais um banco de controle, dado nos EUA sob condição do jurídico; TypeScript com Hono, Zod e Drizzle; a Empresa vem só da sessão; fotos privadas no R2 pelo Worker, apagadas aos 12 meses; domínio próprio definitivo (`app.` e `painel.`); homologação e produção; comando técnico que cria Empresa; backup semanal de 90 dias; logs sem dado pessoal; teto de R$ 500 por mês (estimativa ~R$ 82 a ~R$ 136). Abriu os tickets da conta e do jurídico; muda a ADR 0002 (ADR 0004).
- [Fluxo da Visita na v2](issues/09-fluxo-da-visita-na-v2.md): Visita em andamento, completa, incompleta ou anulada; uma completa por Promotor, PDV e dia garantida pelo banco; Foto de fachada é item fixo e abre o resto; Checklist com versão por Visita; Validade, Caixas abertas e Checklist obrigatório para encerrar; fora da rota com motivo e sinalizada; Promotor encerra como incompleta e o sistema encerra a esquecida na virada do dia; edição só pelo Admin, com trilha e sem trocar foto, horário nem localização; sem nota manual por Visita; Justificativa só até 2 dias depois, sem Visita completa.

## Not yet specified

- **Relatórios e painéis do Admin e do Supervisor:** quais telas de indicadores, exportações (Excel/PDF) e filtros a v2 precisa ter. Depende da nota de Execução Perfeita e dos perfis. Insumo do ticket "Backend, banco e hospedagem": cada Empresa tem seu banco, então a Diretoria lê somando os bancos no código (sem junção em SQL entre Empresas); exportações grandes pesam no limite de CPU do Worker.
- **Autenticação e sessão:** login por e-mail ou usuário curto (o identificador é único no sistema todo), recuperação de senha, tempo de sessão, bloqueio por tentativas, e se o painel web do Admin precisa de verificação em duas etapas. Inclui passkey (biometria) como forma de entrar no app; a pesquisa do PWA mostrou que ela identifica o usuário, não o aparelho. Surgiu nos tickets "Modelo de separação por Empresa" e "Perfis e permissões". Insumo do ticket "Backend, banco e hospedagem": a sessão assinada carrega a Empresa (é ela que escolhe o banco) e o login consulta o banco de controle; a senha provisória do comando que cria Empresa é trocada no primeiro acesso. Falta escolher o hash de senha nos Workers (o PBKDF2 do WebCrypto tem limite de iterações não verificado; `hash-wasm` é alternativa) e a biblioteca de sessão e passkey (Better Auth, `jose` e `@simplewebauthn/server` foram listadas, nenhuma testada em Workers com D1).
- **Notificações:** o que avisa quem (Promotor sobre nota que caiu, Supervisor sobre Visita suspeita, Admin sobre Degustação nova) e por qual canal. Insumo do ticket "Backend, banco e hospedagem": o envio de e-mail da Cloudflare (Email Sending) está em beta e a Cloudflare não traz alertas prontos para Workers, D1 ou R2; o canal e o alerta de erro e de custo precisam ser escolhidos e construídos.
- **Identidade visual e padrões de tela do app e do painel:** marcas por Empresa ou uma identidade única do grupo.
- **Qualidade e entrega:** estratégia de testes, CI, ambientes (homologação e produção) e entrega do PWA (domínio e HTTPS, como o Promotor instala no Android e no iPhone, como uma versão nova chega ao celular sem o Promotor perceber). Sem loja: as questões de Play Store e App Store saíram com a decisão PWA. Já decidido no ticket "Backend, banco e hospedagem": dois ambientes (homologação em `homolog.<domínio>` e produção, cada um com bancos, bucket e segredos próprios) e deploy automático do GitHub por Workers Builds, com testes antes; teste obrigatório de erro assíncrono no Hono e teste de acesso entre Empresas. Falta: a estratégia de testes e de CI em si, alertas de erro e de custo (a construir) e a atualização do PWA no celular.
- **Integração com o sistema comercial:** importar PDVs, Clifor e produtos automaticamente em vez de planilha. Inclui como entra a carga inicial dos cadastros (PDVs, produtos, Promotores), já que não há migração da v1.

## Out of scope

- Migração dos dados da v1 e período em paralelo com a v1: o dono do produto decidiu em 06/12/2026 que a v2 começa do zero e só aproveita a ideia e as regras da v1. Ticket [Inventário dos dados da v1](issues/03-inventario-dos-dados-da-v1.md) fechado sem levantamento; a estratégia de migração e virada saiu do mapa.
- Reconhecimento de imagem por IA (share de gôndola, ruptura e planograma pela foto): fase futura; a v2 só padroniza as fotos.
- Gamificação completa (pontos, conquistas, competições): fase futura; a v2 mantém o ranking.
- Controle de despesas e quilometragem.
- Ponto eletrônico oficial (REP-P, Portaria 671).
