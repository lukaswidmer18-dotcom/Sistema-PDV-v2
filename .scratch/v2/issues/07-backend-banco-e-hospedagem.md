# Backend, banco e hospedagem

Type: grilling
Status: resolved
Map: ../map.md

## Question

Qual a arquitetura do servidor da v2: linguagem e framework, banco (PostgreSQL continua?), onde ficam as fotos (privadas, com link temporário), e onde hospedar (serverless como na Vercel, contêiner gerenciado ou servidor próprio)? Dimensionar por estimativa da v2 (número de Promotores e Empresas, Visitas por dia, fotos por Visita), já que não há migração de dados da v1; considerar o custo mensal aceitável e quem mantém a infraestrutura.

Insumo do ticket resolvido "Modelo de separação por Empresa": isolamento lógico (um banco só, Empresa em toda tabela, filtro obrigatório); decidir aqui como impor (aplicação ou regra no banco) e a rotina técnica que cria Empresa e primeiro Admin.

Restrição do dono do produto (06/12/2026): hospedagem, deploy e "todo o resto" na Cloudflare. A pergunta de hospedagem deixa de ser "qual fornecedor" e vira "como montar a stack dentro da Cloudflare" (Workers, banco, R2, DNS, CI/CD). A pesquisa foi reorientada para isso.

## Answer

Resolvido com o dono do produto em 06/12/2026, em três rodadas, sobre a pesquisa `docs/research/2026-12-infra-backend-e-hospedagem.md`. A v2 roda inteira na Cloudflare, com um banco D1 por Empresa. A decisão tem uma condição aberta (item 6) e dois tickets-tarefa novos que a acompanham.

**Dimensionamento, conta e custo**

1. **Dimensionamento:** 3 Empresas, 60 Promotores, 8 Visitas por Promotor por dia útil, 10 fotos de ~500 KB por Visita, 22 dias úteis por mês. Dá ~53 GB de fotos novos por mês, ~630 GB em 12 meses e ~2,3 GB de dado estruturado em 12 meses. O cenário com o dobro (S2) dá ~1,3 TB de fotos e ~4,6 GB estruturados.
2. **Conta Cloudflare no nome do Grupo**, dono é o dono do produto, cobrança em dólar paga pelo Grupo, sem aprovação da TI. Ainda não confirmado que existe cartão ou forma de pagamento do Grupo em dólar: pendência do ticket "Abrir a conta Cloudflare e registrar o domínio".
3. **Teto de R$ 500 por mês** de infraestrutura na fase 1. Estimativa no mês 12: ~R$ 82 (S1) e ~R$ 136 (S2), com Workers Paid (US$ 5 por mês), D1 e R2.
4. **Domínio próprio e dedicado, definitivo desde o dia 1**, registrado no Registro.br com o DNS na Cloudflare (domínio próprio num Worker exige a zona na Cloudflare; subdomínio de domínio corporativo com DNS externo exigiria plano Business ou Enterprise). Trocar o domínio derruba as instalações do PWA e exige Liberação para todos os Promotores. Nada de `workers.dev` em produção. Dois endereços: `app.<domínio>` (PWA do Promotor e do Supervisor, o único que não pode mudar) e `painel.<domínio>` (Admin, Diretoria, Supervisor). Um Worker só serve os dois, com a API em `/api` no mesmo endereço, sem CORS. O protótipo do ticket "Protótipo do PWA em aparelhos reais" pode usar `workers.dev`.

**Banco**

5. **Desenho B: um D1 por Empresa, mais um banco de controle, com as fotos no R2.** O isolamento passa a ser por estrutura (o Worker só abre o banco da Empresa da sessão), além da camada de acesso da aplicação. O D1 não tem Row Level Security, então um banco único dependeria só do código. Cada Empresa se restaura (Time Travel, 30 dias) e se apaga sem tocar nas outras, e ganha 10 GB. O banco de controle guarda o registro das Empresas, o login único (identificador para Empresa), os usuários da Diretoria (sem Empresa) e o registro das execuções do comando de criação. A Diretoria lê somando os bancos no código. **Isto muda a ADR 0002 e o item 7 do ticket "Modelo de separação por Empresa"** (que diziam "um banco só"); ver ADR 0004. Descartados: D1 único (sem trava estrutural; o pessimista de 12,7 GB estoura o limite de um banco), Durable Objects (modelo diferente, sem console SQL, nascem na América do Norte), Postgres via Hyperdrive com R2 (R$ 212 a 1.057 por mês) e tudo no Brasil com fotos no S3 (R$ 310 a 1.253 por mês).
6. **Dado nos EUA, sob condição do jurídico.** D1 e R2 não têm região no Brasil. A LGPD não obriga guardar dado no Brasil, mas a transferência internacional exige uma base do art. 33, e o contrato da Cloudflare cita cláusulas da UE, do Reino Unido, da Suíça e o DPF, não a LGPD. Condição: ticket "Validar com o jurídico o dado fora do Brasil". **Se o jurídico exigir dado no Brasil, este ticket reabre** e a stack vai para Postgres em sa-east-1 via Hyperdrive, com fotos no S3 (R$ 310 a 1.250 por mês, podendo passar do teto).
7. **Acesso ao banco: Drizzle sobre D1, versão travada.** Migrações em SQL no repositório, aplicadas por script em cada banco. Um esquema vale para todos os bancos de Empresa; o banco de controle tem esquema próprio. Atualizar só com testes passando. Risco aceito: a versão 1.0 ainda é candidata e a doc manda instalar `@rc`. Descartados: Prisma (`latest` aponta para candidata) e Kysely (adaptador de D1 parado há ~20 meses).
8. **Como o Worker acha o banco da Empresa:** a Empresa vem só da sessão assinada, nunca do corpo, do endereço nem de cabeçalho. Uma função única (`bancoDaEmpresa`) entrega o banco; nenhum código abre banco de Empresa por outro caminho. O login consulta o banco de controle (identificador para Empresa) e grava a Empresa na sessão. Teste automático obrigatório: sessão da Empresa A pedindo dado da Empresa B recebe "não encontrado".

**Back-end**

9. **TypeScript nos Workers com Hono e Zod**, no mesmo repositório do app e do painel. Hono é o único framework que as páginas da Cloudflare tratam como caminho principal; Express, Fastify e NestJS não são documentados em Workers. Validação por schema em todo corpo, query, parâmetro e cabeçalho, com dado tipado no handler; regra de negócio em camada de serviço; `app.onError` e `HTTPException` para erro controlado. A doc do Hono não diz que promessa rejeitada em handler assíncrono cai no `onError`: **teste obrigatório** (handler assíncrono que falha devolve erro controlado). Compartilhar tipos com o cliente pelo RPC do Hono: só uma frase lida, a página específica não foi lida.

**Fotos**

10. **Fotos pelo Worker, não por URL pré-assinada.** O Worker confere tamanho, tipo (pelos primeiros bytes) e checksum antes de gravar no R2. R2 sem acesso público; chave opaca `empresa/<id>/<ano-mes>/<uuid>.jpg`. Para ver, o Worker confere Empresa e Região a cada pedido e entrega por link de poucos minutos. O ciclo de vida do R2 apaga com 12 meses e a Visita mostra "foto expirada". Miniatura gerada no PWA e enviada junto, em vez do Cloudflare Images. O prazo legal de guarda vai para o ticket "Validar o enquadramento dos Promotores com jurídico e RH" e para o do dado fora do Brasil.

**Operação**

11. **Comando que cria Empresa**, rodado pelo dono do produto ou por quem mantém o projeto, com token da Cloudflare fora do repositório: cria o banco, aplica as migrações, registra a Empresa no banco de controle, cria o primeiro Admin e a Diretoria com senha provisória (exibida uma vez, guardada só em hash, trocada no primeiro acesso, nunca em log) e gera a linha de vínculo do banco no arquivo de configuração. Essa linha segue por commit e deploy normais (homologação, depois produção); só então a Empresa fica disponível. Pode rodar de novo sem duplicar; cada execução fica registrada no banco de controle. Apagar ou desativar Empresa fica fora da fase 1.
12. **Dois ambientes, homologação e produção**, cada um com bancos, bucket, segredos e endereço próprios (`homolog.<domínio>`). ~~Deploy automático do GitHub por Workers Builds, com testes antes.~~ **Revisado em 09/12/2026 pelo ticket "Qualidade e entrega" (item 8): o pipeline é GitHub Actions, não Workers Builds.** O PR roda os testes; o push no `main` migra e sobe a homologação; a produção é um workflow manual que sobe o mesmo commit da homologação, com um token da Cloudflare por ambiente nos segredos do GitHub. O Workers Builds saiu porque não pode ser exigido como check de merge, a doc não garante que falha de teste impede o deploy e o token padrão dele não tem escopo de D1. A estratégia de testes, a migração em N bancos e os alertas estão em "Qualidade e entrega". A Cloudflare não traz alertas prontos para Workers, D1 ou R2: o alerta de erro, de banco sem resposta e de cron perdido vem de uma rota `/saude` mais um monitor externo, e o de custo, do orçamento da Cloudflare mais um resumo diário.
13. **Backup:** além do Time Travel (30 dias, que restaura o banco inteiro), exportação semanal de cada banco (Empresas e controle) para um bucket R2 privado, separado das fotos, guardada 90 dias. Custo desprezível. O mecanismo (Workflows ou API) fica para a implementação. O prazo de guarda do backup, que contém dado pessoal, vai para o ticket do jurídico.
14. **Logs sem dado pessoal:** logs do Worker ligados, com amostragem, e nunca com corpo de requisição, coordenadas, nome, senha, token ou foto: só ids, rota, status e tempo. Retenção de 7 dias. Erro inesperado registra o id da requisição e a pilha, sem o dado do usuário.

**Pendências e riscos registrados**

- Forma de pagamento em dólar do Grupo, não confirmada (ticket da conta).
- Latência do Brasil até D1 e R2: não medida (a pesquisa não tem medição). Entra como teste no ticket "Protótipo do PWA em aparelhos reais".
- Se a Cloudflare oferece as cláusulas-padrão da Resolução ANPD 19/2024 sem alteração: não verificado (ticket do jurídico).
- Preço do Cloudflare Access, termos do Cloudflare for SaaS e `.com.br` no Cloudflare Registrar: não verificados; não pesam nesta decisão.
- ~~Limite de iterações do PBKDF2 no WebCrypto e escolha do hash de senha: ficam no ticket de autenticação.~~ Fechado em 08/12/2026 pelo ticket "Autenticação e sessão": scrypt do `node:crypto` (o PBKDF2 tem teto de 100.000 iterações em produção); a CPU real num Worker Paid falta medir.

**Consequências que outros tickets herdam**

- "Modelo de sincronização offline": escrita idempotente por UUID gerado no aparelho; D1 serializa as escritas de cada banco (cada Empresa tem o seu) e `batch()` faz o papel da transação; fotos sobem uma por requisição, pelo Worker.
- "Antifraude": detecção de foto repetida roda dentro do banco da Empresa, sem atravessar Empresas.
- "Jornada, localização e LGPD": coordenadas ficam fora dos logs e entram nos backups de 90 dias.
- Mapa: Qualidade e entrega, Autenticação e sessão, Notificações e Relatórios herdam os pontos descritos na seção "Not yet specified".

## Comments

- 06/12/2026: a pergunta original era "qual fornecedor". O dono do produto decidiu a Cloudflare no meio da primeira rodada ("hospedagem, deploy e todo o resto"), o que invalidou as perguntas de região no Brasil e de Postgres com RLS; a rodada 1 foi refeita e a pesquisa reorientada para a Cloudflare.
- 08/12/2026 (ticket "Autenticação e sessão"): o banco de controle ganha as tabelas de usuário, sessão (só o hash do ID), bloqueio por tentativas, TOTP (semente cifrada) e registro de segurança; o login e a leitura da sessão passam por ele (uma leitura por requisição, latência do Brasil a medir). O Worker ganha, por ambiente, um segredo para a chave que cifra a semente do TOTP. O hash de senha exige CPU acima dos 10 ms do plano Free, então o Workers Paid, já no custo do item 3, é obrigatório. A regra de rate limiting do `/login` é configurada na zona do domínio próprio (ticket 18).
- 09/12/2026 (ticket "Qualidade e entrega"): o item 12 mudou de ferramenta, de Workers Builds para GitHub Actions. A migração dos bancos roda por script que para na primeira falha, em sequência (controle, depois Empresas), com a homologação antes da produção; o item 11 (comando que cria Empresa) e o item 13 (backup) não mudam. O banco ganha a regra de "expandir e contrair" (a remoção de coluna espera 30 dias) e o deploy anota o marcador do Time Travel de cada banco antes de migrar a produção. O Worker ganha a rota `/saude` (sem dado pessoal), e cada cron grava a "última execução" no banco de controle. O Email Sending (beta) leva o resumo diário ao dono do produto; o token padrão do Workers Builds não tinha D1, e o novo token por ambiente provavelmente precisa de D1 Edit (inferência; escopo mínimo a confirmar no protótipo).
- 12/12/2026 (rotinas agendadas e migrations 0027 a 0031): o item 10 (fotos apagadas aos 12 meses) vale hoje como etapa `photos` do Cron da homologação: a foto `RECEIVED` com mais de 12 meses vira `EXPIRED` e os bytes saem de `visit_photo_blobs` (ADR 0009); o aviso "foto expirada" na tela da Visita não existe. Com o R2, a expiração vira regra de ciclo de vida do bucket. Cada execução do Cron gasta cerca de 10 a 40 consultas D1 por Empresa: cabe no plano pago, não no gratuito (50 por invocação). A mesma pasta `db/migrations` vai aos três bancos, então as migrations 0027 a 0031 rodam também no banco de controle (a 0031 altera `sessions` de lá). Aplicadas na homologação nesse dia; produção não foi tocada.
