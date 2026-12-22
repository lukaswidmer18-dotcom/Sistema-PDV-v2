# Plano completo de execução — Primor v2

**Data de referência:** 10/12/2026

**Escopo:** levar a versão atual, ainda protótipo, ao sistema operacional definido nos tickets e nas especificações.

## 1. Estado atual

O Worker de produção esta em `https://sistema-pdv-v2.lukaswidmer18.workers.dev`, versao `e0f18192-39ea-4d36-9bf7-01965b7beb41` (publicada em 21/12/2026 pelo deploy automático, a partir da `main` em `7eff993`, já com o design GALNAR; antes estiveram a `c11ee6a4…` de 20/12 e a `ee6252b9…` de 20/12 da `main` em `2516ccd`), com as migrations 0001 a 0048 (sem 0025) no banco de controle e no da Empresa Teste (a 0048 entrou em 21/12/2026). O deploy de 20/12/2026 exigiu o segredo `USER_MFA_ENCRYPTION_KEY` no Worker, gravado antes (`verificacao-em-duas-etapas.md`); a cópia da chave fica com o dono do produto. Nenhuma tela foi aberta com usuário logado depois do deploy de 21/12/2026. A homologação separada esta em `https://sistema-pdv-v2-staging.lukaswidmer18.workers.dev`, versao `11f92e7c-a4e4-4a85-b3c2-a9c8d02e9f3a`, do mesmo código (`main` em `7eff993`), publicada no mesmo run do deploy automático. Desde 21/12/2026 todo merge na `main` publica em homologação e, depois da aprovação no GitHub, em produção (`docs/runbooks/publicacao-automatica.md`).

Já existem:

- Login básico, troca de senha provisória e sessões.
- Cadastros básicos de usuários, Regiões, PDVs e Produtos; montagem simples de Rotas; lista de Visitas; resumo inicial.
- Regras de transferência de Promotor e PDV entre Regiões, com confirmação do impacto na Rota.
- Migrações e validadores de domínio iniciais para a Visita, mais os endpoints básicos de início e conclusão.
- Endpoint do pacote de campo, cache local em IndexedDB por usuário, pedido de armazenamento persistente e fallback de rede para consultar a Rota salva.
- Build e typecheck funcionando.

Limites importantes:

- O app ainda exige rede para autenticar e para iniciar ou finalizar Visitas. Não existe fila de eventos offline nem login offline.
- A tela do Promotor ainda executa uma visita simples; Jornada, Checklist, Validade, Ruptura, Pesquisa de preço, câmera e sincronização não estão integrados ao fluxo completo.
- O `cloudflare.config.ts` tem um D1 de produção e um D1/Worker separados para homologação; ainda não há binding R2, domínio definitivo, conta do Grupo ou isolamento físico D1 por Empresa.
- As telas de Revisão, Desempenho, Degustação, Auditoria e outras áreas decididas ainda não têm seus fluxos de produto implementados.
- Ha 11 testes unitarios Vitest das regras de domínio da Visita e um workflow CI para testes, typecheck e build; ainda faltam testes de contrato, E2E em navegadores/aparelhos e pipeline de deploy.
- A publicação usa `workers.dev` e uma conta pessoal. Não usar dados reais de Promotores nesta configuração.

### Atualização de implementação — 11/12/2026

Desde a fotografia de 10/12, a prévia ganhou Jornada online (início e encerramento), vínculo da Visita à Jornada, bloqueio de PDV fora da Região, histórico recente no painel, vínculo de Produtos por PDV e encerramento de Visita incompleta com motivo. O Promotor ainda conclui a Visita pelo formulário simples de caixas; não há captura de foto, Checklist, Validade, Ruptura, Pesquisa de preço nem fila offline integrada.

O acesso à lista de Visitas agora respeita o perfil: Promotor consulta as próprias, Supervisor consulta Promotores da sua Região, Admin consulta a Empresa e Diretoria não recebe linhas individuais. O motivo de Visita incompleta aparece no Histórico e no painel operacional.

Também foram integrados captura opcional de GPS no início/fim da Jornada e da Visita, aviso com aceite explícito, envio da última posição durante a Jornada, tela Admin ao vivo/histórico e auditoria de consultas. A migration correspondente é `0009_gps_tracking.sql`. O aceite não substitui a aprovação jurídica; tickets 16 e 19 continuam abertos, portanto localização de Promotores reais segue bloqueada.

`npm run typecheck`, `npm run build` e `git diff --check` passaram nesta revisão. Isso valida compilação e formato do diff; não substitui testes automatizados, testes em aparelhos ou verificação de migrações na infraestrutura.

### Homologação separada - 11/12/2026

Foi criado o Worker `sistema-pdv-v2-staging` e o D1 `sistema-pdv-v2-staging`, com as nove migrações aplicadas. A base contém somente dados fictícios: uma Empresa, Admin e Promotor de teste, uma Região, um PDV, um Produto e Rotas para 11 e 12/12/2026. A leitura do pacote de campo retornou Rota, PDV e Produto; iniciar Visita sem Jornada foi corretamente recusado com HTTP 409. Nenhuma Jornada, Visita ou amostra GPS foi criada. `npm test` passou com 11 testes; `npm run typecheck` passou.

### Formulários de campo — 11/12/2026

A prévia de homologação agora oferece configuração por Empresa para Validade, Ruptura e Pesquisa de Preço. Campos essenciais mantêm tipo e obrigatoriedade protegidos; campos extras ativos são incluídos no pacote do Promotor. Durante uma Visita em andamento, o Promotor registra cada formulário por Produto. Os dados centrais e as respostas extras são gravados com evento da Visita, e o Admin ou Supervisor pode consultá-los em **Visitas → Detalhes**. Concluir a Visita exige uma Validade quando produtos foram encontrados e impede marcar “Não encontrei produtos” se há registros.

Permanecem pendentes captura e armazenamento de fotos, publicação do Checklist, fila offline e testes em aparelhos reais. A migração `0018_visit_form_extra_answers.sql` foi aplicada nos bancos de homologação; produção ainda precisa da migração antes de receber esta versão.

### Desempenho — 11/12/2026

A aba Desempenho consulta rotas e visitas para mostrar cobertura de paradas, visitas concluídas e incompletas, caixas abertas, evolução diária e resultados por Promotor. O Supervisor vê sua Região; a Diretoria recebe apenas totais e evolução, sem lista nominal. O período é limitado a 31 dias e as consultas usam os índices da migração `0019_performance_indexes.sql`. Cobertura representa paradas planejadas com Visita concluída; Visitas fora da Rota não entram nesse percentual.

### Revisão — 11/12/2026

Desvios de Rota e Visitas incompletas sem foto de fachada entram na fila de Revisão. Admin e Supervisor podem registrar uma decisão com comentário; o sistema guarda quem revisou e quando. O Supervisor só vê pendências da sua Região. Marcar uma pendência como revisada não muda o estado da Visita. A migração `0020_review_resolution.sql` acrescenta os dados da decisão.

### Mapa do GPS — 11/12/2026

Na aba GPS, o Admin pode selecionar uma posição ao vivo ou histórica e abrir um mapa interativo do OpenStreetMap com o ponto marcado. O mapa só carrega após o clique, evitando requisições externas na abertura da página. Esta primeira visualização mostra um ponto por vez; um mapa geral com várias posições e filtros continua pendente.

## 2. Registro das validações

Você confirmou na conversa que está tudo validado. Vou tratar isso como confirmação do dono do produto e não planejar repetição automática dos testes já aprovados.

O tracker local ainda não reflete essa confirmação: os tickets 16 e 17 aparecem como `claimed`, o 19 como `open`, e o ticket 17 ainda descreve resultados pendentes. O próximo passo é sincronizar os resultados e decisões já validados nos tickets, sem dados pessoais, e então atualizar seus status. Para os tickets jurídicos, registrar a decisão, as condições e os textos aprovados; para o protótipo, registrar os resultados de aparelho e da infraestrutura. Isso evita que a implementação dependa de uma confirmação que não está escrita no repositório.

## 3. Plano por fases

### Fase 0 — Reconciliar tickets e validações

1. Atualizar o ticket 17 com os resultados finais que você validou e encerrar itens realmente aprovados. Manter como não testado apenas o que não foi validado.
2. Registrar no ticket 16 as respostas do Jurídico/RH sobre enquadramento, registros de Jornada, retenção e texto do termo.
3. Registrar no ticket 19 as respostas sobre transferência internacional, DPA, prazos de retenção, incidentes e aviso de privacidade.
4. Anotar no ticket 18 o que já foi feito da conta/domínio e o que falta. Registrar no ticket 28 as informações obtidas com a TI sobre o sistema comercial e seus arquivos.

**Pronto quando:** tickets, mapa e aprovações representam a situação confirmada pelo dono do produto; nenhuma resposta jurídica ou técnica é inferida pelo código.

### Fase 1 — Fechar infraestrutura e residência de dados

1. Confirmar a decisão jurídica de residência/transferência de dados. Se exigir hospedagem no Brasil, reabrir a arquitetura antes de criar banco ou guardar dados reais.
2. Concluir o ticket 18: conta Cloudflare do Grupo, Workers Paid, domínio definitivo, zona/DNS e token mínimo por ambiente, guardado fora do repositório.
3. Criar homologação e produção separadas, com deploy manual de produção apenas do commit aprovado em homologação.
4. Implementar o desenho multiempresa decidido: banco de controle separado e banco D1 por Empresa, com roteamento pelo vínculo da sessão. A configuração atual tem um único D1 e ainda não entrega esse isolamento físico.
5. Criar binding R2 privado para fotos, políticas de acesso, limite, checksum, retenção e rotina de remoção, conforme a decisão jurídica.
6. Preparar seed fictício, migração sequencial, backup e procedimento de restauração antes de operações com dados de Empresa.

**Pronto quando:** conta e domínio pertencem ao Grupo; homologação e produção estão separadas; cada Empresa está isolada; R2 e D1 têm teste de restauração; nenhuma credencial está no Git.

### Fase 2 — Segurança, Termo e vínculo do Aparelho

1. Implementar TOTP obrigatório para Admin e Diretoria, códigos de recuperação, rate limiting e Turnstile conforme o ticket 24.
2. Implementar Termo de Ciência versionado por Empresa, com o texto aprovado, aceite registrado antes de qualquer leitura de localização e histórico de versão aceita.
3. Implementar identidade do Aparelho do PWA com chave não exportável, vínculo de um Aparelho por usuário e assinatura dos registros locais.
4. Criar pedido de Liberação de Aparelho, aprovação exclusiva do Admin, revogação, histórico e regra de envio de pendências do aparelho antigo por até 7 dias.
5. Implementar o primeiro acesso em etapas: senha provisória, senha pessoal, Termo, vínculo do Aparelho, avisos opcionais e download do pacote.
6. Aplicar regras de retenção a coordenadas, registros, sessões e eventos de segurança.

**Pronto quando:** um usuário não consegue usar outro Aparelho sem liberação; o servidor valida assinatura e estado do Aparelho; localização não é lida antes do Termo; TOTP e recuperação passam por testes de segurança.

### Fase 3 — Completar Visita online e Jornada

Implementar a sequência da especificação `01-visita-completa.md`, primeiro com conexão e validação do servidor:

1. Início e encerramento de Jornada, com fuso e dia local da Região; regras de acesso definidas pelo Jurídico.
2. Nova criação de Visita somente com Jornada ativa, pacote válido, PDV da Região, Rota/revisão conhecidas e Aparelho liberado.
3. Registrar eventos imutáveis e idempotentes: início, Checklist, Validade, Ruptura, preço, foto, conclusão, incompleta e remoção.
4. Integrar o Checklist versionado e as regras de conclusão estrita no servidor.
5. Integrar as etapas do app: Foto de fachada primeiro; depois Validade, Caixas abertas, Ruptura, preço e Checklist. Incluir conclusão incompleta com motivo.
6. Integrar câmera ao vivo, compressão e marca d’água da marca. Localização somente nos momentos permitidos; coordenada na marca d’água somente na foto de fachada.
7. Gravar fotos como metadados/eventos primeiro e bytes depois, em R2 privado, com checksum, estados de envio e expiração.

**Pronto quando:** API e interface aplicam as mesmas regras; não há visita completa duplicada por Promotor/PDV/dia local; fotos e dados ficam isolados por Empresa; cada estado de erro tem explicação recuperável.

### Fase 4 — Offline-first real

1. Expandir o IndexedDB para pacote, Jornada, Visita, eventos, miniaturas e fila. Hoje só o pacote está cacheado.
2. Criar eventos com UUID e assinatura do Aparelho antes de atualizar a interface.
3. Sincronizar FIFO, um envio por vez; dados leves antes dos bytes das fotos; reenvio idempotente; recusas não travam os próximos itens.
4. Reabrir o app com a fila intacta, sobreviver a atualizações do PWA e manter registros presos ao mesmo usuário/Aparelho.
5. Tratar sessão vencida sem apagar a fila; exigir nova autenticação para enviar quando a regra do ticket 24 exigir.
6. Exibir estado, tamanho, idade e validade do pacote, itens pendentes/recusados e ação “Enviar agora”. Aplicar avisos e limites de armazenamento definidos no ticket 08.
7. Manter visível que o cache atual não permite iniciar ou finalizar Visitas offline enquanto essa fila não existir.

**Pronto quando:** modo avião, rede intermitente, repetição de envio, sessão vencida, atualização e falta de armazenamento não perdem nem duplicam eventos/fotos.

### Fase 5 — Operação do Admin e do Supervisor

1. Implementar Produtos por PDV e os cadastros e fluxos ausentes para preparar o pacote de campo.
2. Implementar importação CSV/XLSX em prévia, validação, lotes, relatório de erros e desfazer, segundo o ticket 27. Usar apenas arquivos fictícios no ambiente de teste; guardar exemplos comerciais fora do repositório.
3. Completar frequências, sugestões e repetição de Rotas; manter edição e revisão do Admin conforme ticket 13.
4. Implementar Justificativas, fila de Revisão, decisão de Supervisor/Admin, comentários e trilha, sem bloqueio automático por antifraude.
5. Completar auditoria de segurança, liberação de Aparelho, histórico e impacto de mudanças em usuários/PDVs.

**Pronto quando:** Admin consegue preparar cadastros e Rotas sem alterar dados de outra Empresa; Supervisor só opera nas Regiões autorizadas; alterações e decisões ficam auditadas.

### Fase 6 — Relatórios, nota, Degustação e notificações

1. Implementar Nota de Execução Perfeita versionada, Cobertura e Ranking conforme ticket 12; nunca mostrar preço sugerido ao Promotor.
2. Completar painéis de Admin, Supervisor e Diretoria; a Diretoria recebe apenas agregados por Empresa/Região e não acessa dados individuais proibidos.
3. Implementar portal de Degustação com Turnstile, código de acompanhamento, decisões do Admin e retenção de anexos condicionada ao parecer jurídico.
4. Implementar Web Push e página Pendências com mensagens sem dados pessoais; assinatura, revogação e preferências por perfil.
5. Implementar rotinas agendadas: encerramentos necessários, expiração, retenção, resumos e limpeza, com execução observável.

**Pronto quando:** números batem com consultas de referência; permissões são testadas por perfil; push não é a fonte única do registro; rotinas falhadas geram alerta.

### Fase 7 — Qualidade, homologação e liberação

1. Criar suíte Vitest de contrato para login, isolamento entre Empresas, autorização por Região, Jornada, eventos, idempotência, foto, retenção e fila.
2. Criar E2E Playwright em Chromium e WebKit para instalação suportada, IndexedDB, offline, sincronização, formulários e recuperação.
3. Configurar GitHub Actions: checks obrigatórios, build, testes, segurança de dependências, deploy automático da homologação e promoção manual do mesmo commit para produção.
4. Criar dados fictícios de homologação e executar migrações em sequência; guardar marcador de restauração antes de alterações de produção.
5. Configurar `/health`, monitoramento, alertas, orçamento, backup e ensaio de restauração.
6. Executar roteiro manual de 15 minutos no Android e iPhone para alterações sensíveis de câmera, localização, fila, instalação, service worker ou push. Sua confirmação atual cobre as validações já feitas; repetir apenas quando a mudança exigir.
7. Liberar produção por commit aprovado; confirmar health, D1, R2 e fluxos principais; manter rollback de código e restauração de dados separados.

**Pronto quando:** testes obrigatórios estão verdes, homologação usa dados fictícios, restauração foi ensaiada, alertas estão ativos e nenhuma porta jurídica/infraestrutural está aberta para o dado que será usado.

## 4. Dependências críticas

```text
Decisões jurídicas 16 e 19 ──> Termo, Jornada, GPS, retenção e uso de dados reais
Ticket 18 (conta/domínio) ──> homologação, segredos e deploy da organização
Arquitetura D1 por Empresa + R2 ──> isolamento, eventos e fotos
Vínculo do Aparelho + Termo ──> criação de Jornada/Visita segura
Eventos + R2 ──> fila offline e sincronização
Fluxo de Visita ──> Revisão, Nota, Cobertura e Ranking
Ticket 28 (TI comercial) ──> mapeamento das planilhas; importação manual não precisa esperar integração
Suíte/CI + homologação ──> promoção segura para produção com dados reais
```

## 5. Ações humanas ainda registradas no projeto

Os arquivos de ticket ainda marcam estes itens como abertos ou reivindicados, apesar da confirmação geral de validação dada na conversa:

- **16 — Jurídico/RH:** registrar respostas e condições aprovadas.
- **17 — PWA em aparelhos reais:** consolidar os resultados validados no ticket e fechar o que foi aprovado.
- **18 — Conta e domínio:** confirmar titularidade do Grupo, pagamento, plano, domínio, DNS e segredos por ambiente.
- **19 — Dados fora do Brasil:** registrar a decisão jurídica e eventual alteração de retenção/residência.
- **28 — Sistema comercial:** obter da TI nome, formatos e colunas disponíveis; arquivos reais ficam fora do Git.

## 6. Ordem recomendada de execução

1. Registrar agora as validações já concluídas nos tickets 16, 17 e 19.
2. Fechar a conta/domínio do Grupo e as decisões de residência de dados; isso define a arquitetura que receberá dados reais.
3. Implementar isolamento físico por Empresa, R2, homologação e pipeline.
4. Implementar Termo, Aparelho e controles de autenticação.
5. Completar Jornada e Visita online, incluindo câmera e R2.
6. Construir e validar a fila offline de ponta a ponta.
7. Completar Admin/Supervisor, importação e operações de campo.
8. Fechar relatórios, Degustação, notificações e rotinas.
9. Rodar a matriz de testes, revisar segurança e liberar produção real por promoção manual.

## 7. Critério final para dizer “pronto para operação real”

O sistema só está pronto quando dados de cada Empresa ficam isolados; conta e domínio pertencem à organização; pareceres e textos jurídicos estão registrados; Aparelho e sessões são protegidos; Visitas e fotos são completas e sincronizam sem perda; Admin e Supervisor têm os fluxos necessários; relatórios respeitam os perfis; a suíte e o pipeline bloqueiam regressões; backup/restauração e alertas foram verificados; e a homologação foi aprovada antes da promoção de produção.

Até lá, a versão `workers.dev` serve para demonstração e validação, sem dados reais de Promotores ou clientes.
