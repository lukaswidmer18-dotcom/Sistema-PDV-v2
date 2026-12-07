# Infraestrutura, back-end e hospedagem da v2: stack inteira na Cloudflare, com plano B

Pesquisa feita em 06/12/2026 para o ticket "Backend, banco e hospedagem". Durante a pesquisa o dono do produto decidiu usar a Cloudflare para hospedagem, deploy e "todo o resto"; por isso o documento cobre a stack inteira na Cloudflare e deixa os demais fornecedores só na seção 8 (plano B, curto). Só levanta fatos, contas e consequências: **não escolhe o desenho**.

Legenda:

- **Fato** [Sn]: li a fonte; a URL está na seção "Fontes" no fim (Sn aponta para ela). Preços e limites foram lidos em 06/12/2026.
- **Inferência**: dedução minha, inclusive toda conta feita aqui; não está escrita em nenhuma fonte.
- **Não verificado**: não achei fonte, a página não renderizou ou só vi o dado em resultado de busca sem ler a página.

Convenções: preços em **US$**. As páginas da Cloudflare, da Neon e da Supabase usam "$" sem nomear a moeda; tratei como USD, o que é **Inferência** (as listas de preços da AWS, da Azure e da Oracle trazem a moeda USD no próprio dado). Conversão para **R$** pela PTAX de venda do Banco Central de 04/12/2026 (última cotação antes de 06/12): **US$ 1 = R$ 5,6934** [S104]. Sem impostos, IOF nem encargos do cartão (não verificado se a Cloudflare cobra imposto brasileiro). Estado dos produtos confirmado nas páginas da Cloudflare e no changelog com entradas até 04/12/2026 [S27].

Dimensionamento (inalterado): **S1** = 3 Empresas, 60 Promotores, 8 Visitas por Promotor por dia útil, 10 fotos de ~500 KB, 22 dias úteis. **S2** = o dobro de tudo (6 Empresas, 120 Promotores, mesmas taxas por Promotor, o que dá 2x o volume).

## Resumo executivo

1. **A Cloudflare cobre computação, arquivos estáticos do PWA, objetos (R2), filas, cron, e-mail e proteção.** Não encontrei Postgres gerenciado próprio da Cloudflare até 04/12/2026: a página de bancos lista D1, Hyperdrive, Basin SQL (analítico), Analytics Engine e Vectorize [S26][S30]; o changelog recente não traz nada de Postgres [S27]. O caminho de Postgres é o Hyperdrive contra um banco de terceiros (e a parceria com a PlanetScale, cobrada na fatura da Cloudflare [S28][S29]).
2. **Nada que a Cloudflare guarda tem região no Brasil.** D1: `sam` não existe [S11]. R2: não há dica `sam` [S40]. Durable Objects: `sam` existe na lista, mas o objeto "nasce na América do Norte Leste" [S19]. Para ter dado em repouso no Brasil é preciso Postgres externo em sa-east-1 (Neon, Supabase, AWS e Azure têm) via Hyperdrive.
3. **Custo base é baixo:** Workers Paid custa US$ 5/mês por conta [S2]; arquivos estáticos do PWA são grátis e ilimitados [S2]. Fotos no R2 em 12 meses: US$ 9,35/mês (S1) e US$ 18,86/mês (S2), sem cobrança de saída de dados [S39] (Inferência, conta na seção 3).
4. **Os desenhos A, B e D (D1 único, D1 por Empresa, DO SQLite) ficam em ~US$ 14 a 24/mês; o desenho C (Postgres no Brasil) em ~US$ 37 a 247; o E (tudo em repouso no Brasil) em ~US$ 54 a 220** (tabela na seção 7; Inferência).
5. **D1 e DO SQLite não têm Row Level Security** (não há menção nas docs; Inferência: não existe). Isolamento por Empresa seria da aplicação (coluna `empresa_id` com camada obrigatória) ou estrutural (um banco/objeto por Empresa). Só o Postgres impõe a regra no banco (RLS), com `set_config(..., true)` por transação, que o Hyperdrive suporta por transação [S23][S95]; o cache de consultas do Hyperdrive é ligado por padrão e precisa ser desligado para leituras por usuário [S24].
6. **Limites que importam:** D1 10 GB por banco e 1 TB por conta [S9]; DO SQLite 10 GB por objeto [S17]; Worker de 128 MB de memória [S1]. Dados estruturados em 12 meses: ~2,3 GB (S1) e ~4,6 GB (S2) na estimativa central, até 6,3 e 12,7 GB na pessimista (Inferência); em S2 pessimista um D1 único estoura.
7. **Domínio:** Custom Domain e Routes de Worker exigem zona ativa na Cloudflare [S50][S58]. Subdomínio de domínio com DNS fora só funciona com CNAME setup (Business ou Enterprise) [S51], setup de subdomínio (Enterprise) [S52], ou via Cloudflare for SaaS com 100 hostnames grátis [S54][S56] (uso para domínio próprio é Não verificado). `workers.dev` não é recomendado para produção [S53].
8. **Senha:** WebCrypto tem PBKDF2 [S82]; o teto de 100.000 iterações no Workers vem de issue do workerd lida só pelo resultado de busca [S88], contra 600.000 recomendadas pela OWASP para SHA-256 [S96]. `node:crypto` tem scrypt e não tem argon2 [S84].
9. **LGPD:** nos arts. 33 a 36 não vi obrigação de manter dados no Brasil; há condições para transferência internacional (art. 33) e a Resolução CD/ANPD nº 19/2024 exige cláusulas-padrão adotadas sem alteração [S99][S100]. O DPA da Cloudflare cita cláusulas da UE, Reino Unido e Suíça e o Data Privacy Framework, e não cita LGPD [S103]. O jurídico precisa decidir se o uso conta como transferência internacional.
10. **Pontos que o dono precisa saber antes de escolher:** domínio definitivo e o caminho de DNS; latência do banco a partir do Brasil (D1/DO/R2 ficam fora, sem medição minha); e se a Diretoria exige restauração de uma Empresa isolada.

## 1. Workers: runtime, limites, preço, PWA e região

### 1.1 Limites (Workers, runtime baseado em V8, não é Node)

| Item | Free | Paid | Rótulo |
|---|---|---|---|
| CPU por requisição HTTP | 10 ms | 30 s por padrão, até 5 min | Fato [S1] |
| Duração (relógio) por requisição HTTP | sem limite | sem limite | Fato [S1] |
| Memória por isolate | 128 MB | 128 MB | Fato [S1] |
| Subrequisições por invocação | 50 | 10.000 (até 10 milhões) | Fato [S1] |
| Conexões simultâneas abertas | 6 | 6 | Fato [S1] |
| Corpo da requisição | 100 MB (domínio Free ou Pro), 200 MB (Business) | igual ao plano do domínio | Fato [S1] |
| Tamanho do Worker | 64 MiB descomprimido | 64 MiB descomprimido; sem limite comprimido | Fato [S1] |
| Tempo de partida do Worker | 1 s | 1 s | Fato [S1] |
| Workers por conta | 100 | 500 | Fato [S1] |
| Cron Triggers por conta | 5 | 1.000 | Fato [S1] |
| Arquivos estáticos por versão / tamanho por arquivo | 20.000 / 25 MiB | 100.000 / 25 MiB | Fato [S1] |
| Requisições por dia | 100.000 | sem limite | Fato [S1] |
| Rotas por zona / Custom Domains por zona | 1.000 / 100 | 1.000 / 100 | Fato [S1] |
| Limite de bindings por Worker (relevante ao desenho B) | não listado | não listado | Não verificado [S1] |

Consequências (Inferência): fotos de ~500 KB cabem folgadas no corpo de requisição e na memória; o plano Free não serve (10 ms de CPU por requisição e 100.000 requisições por dia); o plano Paid é obrigatório em produção, também para Hyperdrive ilimitado, Logpush e envio de e-mail a qualquer destinatário [S21][S68][S76].

### 1.2 Preço

| Item | Valor | Rótulo |
|---|---|---|
| Plano Paid | US$ 5,00 por mês por conta (mínimo) | Fato [S2] |
| Incluído no Paid | 10 milhões de requisições e 30 milhões de ms de CPU por mês | Fato [S2] |
| Excedente | US$ 0,30 por milhão de requisições; US$ 0,02 por milhão de ms de CPU | Fato [S2] |
| Requisições a arquivos estáticos | "grátis e ilimitadas" | Fato [S2] |
| Duração (relógio) | não cobrada | Fato [S2] |
| Workers Logs | passou para o preço de Observability a partir de 01/12/2026 (seção 4) | Fato [S2][S66] |

Estimativa de uso em S1 (Inferência): ~30 chamadas de API por Visita (login, carga inicial, envio da Visita, assinatura e confirmação de 10 fotos) = ~317 mil por mês, mais ~220 mil do painel; total abaixo de 1 milhão de requisições e muito abaixo dos 30 milhões de ms de CPU. S2 dobra e continua dentro do incluído. Custo de Workers em S1 e S2 = US$ 5/mês.

### 1.3 Static Assets e Pages

- **Fato:** Static Assets sobe os arquivos junto com a versão do Worker e responde sem executar código quando o arquivo existe; `not_found_handling = "single-page-application"` devolve o `index.html` com 200 para rotas de SPA; `run_worker_first` permite decidir a rota no Worker [S3].
- **Fato:** a página da Cloudflare diz "para novos sites estáticos e aplicações full-stack, comece com Cloudflare Workers" e remete a um guia de migração de Pages para Workers [S7][S8]. Pages **não** aparece como descontinuado nessas páginas [S7].
- **Fato:** no guia de migração, "assim como no Pages, requisições a arquivos estáticos no Workers são grátis"; Pages Functions são cobradas pelo preço de Workers; Workers tem recursos que Pages não tem (Durable Objects, Workflows, Cron Triggers, Observabilidade) [S8].
- **Fato:** com Smart Placement, os arquivos estáticos continuam sendo servidos do local mais próximo da requisição, não do local onde o Worker foi colocado [S4].
- **Inferência:** para o PWA e o painel, Workers com Static Assets (um Worker só, ou um por origem) é o caminho sem dívida; Pages só faria sentido por hábito. Duas origens (por exemplo `app.` para o Promotor e `painel.` para Admin/Supervisor/Diretoria) permitiriam mudar uma sem afetar a outra, mas custam dois hostnames definitivos.

### 1.4 Região de execução, Smart Placement e partida a frio

- **Fato:** a requisição a um `*.workers.dev` ou domínio gerenciado pela Cloudflare "é recebida por qualquer data center da Cloudflare" e invoca o `fetch()` do Worker; a página não diz que o Worker roda no mais próximo do usuário nem cita Brasil [S5].
- **Fato:** a página de status da Cloudflare lista ao menos 30 locais no Brasil, entre eles São Paulo (GRU), Rio de Janeiro (GIG), Campinas (VCP), Fortaleza (FOR), Porto Alegre (POA) e Brasília (BSB) [S6]. (O modelo que li falhou em contar o total exato e GRU aparecia "em manutenção"; a lista pode estar incompleta.)
- **Inferência:** um Promotor no Brasil tende a cair em colo brasileiro; a documentação que li não garante que o Worker rode naquele colo.
- **Fato:** Smart Placement analisa o tráfego e move o Worker para perto do back-end; só afeta o handler `fetch`; precisa de tráfego consistente de vários locais; até 15 minutos de análise; 1% das requisições fica fora do placement como linha de base; sem custo adicional além do plano [S4]. Há dicas explícitas `placement.region` no formato `{provedor}:{região}` (exemplos `aws:us-east-1`, `gcp:us-east4`, `azure:westeurope`) [S4]; a página **não nomeia** `aws:sa-east-1` (Não verificado se funciona).
- **Fato:** o Hyperdrive mantém o pool de conexões "na(s) região(ões) mais próxima(s) do banco de origem" e recomenda `placement.region` para reduzir viagens em consultas sequenciais [S23].
- **Fato:** a Cloudflare diz que isolates "eliminam as partidas a frio do modelo de máquina virtual" e começam "cerca de cem vezes mais rápido que um processo Node em contêiner"; não afirma "zero partida a frio" nem dá milissegundos [S5].
- **Inferência (não medido):** a latência de usuário no Brasil para um Worker em colo brasileiro é pequena; o que pesa é a distância até o dado: D1, R2 e DO ficam fora do Brasil (seções 2 e 3). Cada ida e volta Brasil a América do Norte costuma passar de 100 ms. Por isso o número de consultas sequenciais por requisição importa e `batch()` (D1) ou uma transação (Postgres) deve ser a regra.

## 2. Banco de dados

### 2.0 Volume de dados estruturados em 12 meses (Inferência, premissas explícitas)

Premissas minhas (a Cloudflare não fornece isso): por Visita, ~56 linhas (1 visita, 10 metadados de foto, ~25 respostas de checklist, ~20 observações de produto com validade, ruptura e preço), ~320 bytes por linha contando 2 índices = ~18 KB por Visita (central). Cenário pessimista: ~50 KB por Visita (textos longos, mais índices).

| Item | S1 | S2 |
|---|---|---|
| Visitas por mês | 10.560 | 21.120 |
| Visitas em 12 meses | 126.720 | 253.440 |
| Fotos por mês / em 12 meses | 105.600 / 1.267.200 | 211.200 / 2.534.400 |
| Fotos novas por mês / em 12 meses (500 KB) | 52,8 GB / 633,6 GB | 105,6 GB / 1.267,2 GB |
| Dados estruturados em 12 meses, central (18 KB/Visita) | ~2,3 GB | ~4,6 GB |
| Dados estruturados em 12 meses, pessimista (50 KB/Visita) | ~6,3 GB | ~12,7 GB |
| Linhas gravadas por mês no D1 (56 linhas x 3 por índice) | ~1,8 milhão | ~3,5 milhões |

Encaixe nos limites do D1 (**Fato** [S9]): máximo 10 GB por banco, 1 TB por conta. **Inferência:** S1 cabe num D1 único nos dois casos; S2 central cabe (4,6 GB), S2 pessimista (12,7 GB) **não cabe** num banco só e exigiria um D1 por Empresa (6 bancos de ~2 GB) ou outro desenho. As linhas gravadas (1,8 a 3,5 milhões por mês) ficam abaixo dos 50 milhões incluídos [S10], e índices contam como linha gravada adicional [S16].

**Picos da fila offline (Inferência):** em S1, o pior fim de dia seria os 60 Promotores enviando ~480 Visitas e ~4.800 fotos em ~20 minutos: ~0,4 Visita por segundo (~25 comandos SQL por segundo) e ~4 fotos por segundo (~2 MB/s). O D1 processa uma consulta por vez por banco: ~1.000 consultas por segundo se cada uma levar 1 ms [S9]; o pico fica ~40 vezes abaixo do teto. Em S2, 2 vezes isso, sem mudar a conclusão.

### 2.a D1 (SQLite gerenciado)

| Item | Valor | Rótulo |
|---|---|---|
| Bancos por conta | Free 10; Paid até 1.000.000 (100.000 incluídos, US$ 0,10 por mês por banco extra) | Fato [S9][S10] |
| Tamanho por banco / por conta | Free 500 MB / 5 GB; Paid 10 GB / 1 TB (aumentável a pedido) | Fato [S9] |
| Consultas por invocação do Worker | Free 50; Paid 1.000 | Fato [S9] |
| Tamanho máximo de linha, texto ou BLOB | 2 MB | Fato [S9] |
| Resultado máximo de consulta | 50 MB (a partir de 04/11/2026) | Fato [S9] |
| Duração máxima de consulta | 30 s | Fato [S9] |
| Escrita | cada banco é de thread única, uma consulta por vez; `batch()` reduz o custo por consulta | Fato [S9] |
| Transações | `BEGIN/COMMIT` não são aceitos; `batch()` roda em uma transação SQLite e desfaz tudo se uma instrução falha | Fato [S14] |
| Preço (Paid) | linhas lidas: 25 bilhões por mês incluídos, depois US$ 0,001 por milhão; gravadas: 50 milhões incluídos, depois US$ 1,00 por milhão; armazenamento: 5 GB incluídos, depois US$ 0,75 por GB-mês | Fato [S10] |
| Linhas lidas e gravadas | varredura completa conta todas as linhas lidas; cada índice atualizado conta uma linha gravada a mais | Fato [S16] |
| Réplicas de leitura | sem custo extra; só via Sessions API (binding do Worker); replicação assíncrona; regiões ENAM, WNAM, WEUR, EEUR, APAC, OC (sem América do Sul) | Fato [S12] |
| Time Travel | restaura qualquer minuto dos últimos 7 dias (Free) ou 30 dias (Paid); sem custo; **destrutivo** (sobrescreve o banco no lugar); clonar para um banco novo "ainda não está disponível" | Fato [S13] |
| Retenção além de 30 dias | exportar para o R2 com Workflows (sugestão da própria doc) | Fato [S13] |
| Dicas de localização | wnam, enam, weur, eeur, apac, oc; **sem sam, afr, me**; dica é "best effort" | Fato [S11] |
| Jurisdições | eu, fedramp, us; só na criação | Fato [S11] |
| Vínculo com o Worker | `[[d1_databases]]` na config do Wrangler (binding, database_name, database_id) ou no dashboard; a página não diz se dá para criar binding em tempo de execução | Fato [S15]; criação dinâmica: Não verificado |
| Row Level Security | não encontrei menção nas docs de D1 | Inferência: não existe |

### 2.b Durable Objects com SQLite (um "banco" por Empresa)

| Item | Valor | Rótulo |
|---|---|---|
| Armazenamento SQLite por objeto | Free 1 GB; Paid 10 GB | Fato [S17] |
| Armazenamento por conta | Free 5 GB; Paid ilimitado | Fato [S17] |
| Taxa de requisição por objeto (soft) | 1.000 por segundo | Fato [S17] |
| CPU por requisição | 30 s por padrão, até 5 min | Fato [S17] |
| Linha / BLOB | 8 MB | Fato [S17] |
| Preço (Paid) | requisições: 1 milhão incluído, US$ 0,15 por milhão extra; duração: 400.000 GB-s incluídos, US$ 12,50 por milhão de GB-s extra; armazenamento SQL: 5 GB-mês incluídos, US$ 0,20 por GB-mês extra | Fato [S18] |
| Cobrança de armazenamento | a página diz que começaria em 07/01/2026; tratei como em vigor | Fato [S18]; "em vigor": Inferência |
| Transações | `sql.exec()` não aceita `BEGIN`/`SAVEPOINT`; usar `transactionSync` (síncrono) | Fato [S20] |
| Recuperação | PITR de todo o SQLite para qualquer ponto dos últimos 30 dias (`getBookmarkForTime`, `onNextSessionRestoreBookmark`); não funciona em desenvolvimento local | Fato [S20] |
| Localização | dica `sam` existe na lista, mas objetos com dica `sam` "nascem na América do Norte Leste"; só o primeiro `get()` respeita a dica; objetos não mudam de lugar depois | Fato [S19] |
| Jurisdições | eu, us, fedramp | Fato [S19] |

Inferência: a duração só custa quando o objeto está ativo; em S1 e S2 a duração e as requisições ficam dentro do incluído (menos de 1 milhão de requisições por mês em S1). Um objeto mantido acordado o mês inteiro (por exemplo por conexão aberta) consumiria 0,128 GB x 86.400 s x 30 = ~331.776 GB-s, quase todo o incluído de um objeto só.

### 2.c Hyperdrive com PostgreSQL externo

**Fatos do Hyperdrive:**

- Incluído nos planos Free (100.000 consultas por dia) e Paid (consultas ilimitadas); pooling e cache de consultas sem custo adicional; sem cobrança de saída de dados [S21].
- Limites: 10 configurações (Free) ou 100 (Paid) por conta; pool de ~20 (Free) ou até 1.500 (Paid) conexões ao banco de origem por configuração; consulta de no máximo 60 s; resposta em cache de no máximo 50 MB; conexão ociosa 10 minutos [S22].
- Bancos: PostgreSQL "9.0 a 18.x", gerenciado ou próprio (AWS, Azure, Google Cloud, Oracle); MySQL 5.7 a 8.x; não suporta SQL Server nem MongoDB. Neon e Supabase aparecem com Postgres 15.x [S25]. Não suportados no Postgres: `PREPARE`/`DEALLOCATE` em SQL, advisory locks de sessão, `LISTEN`/`NOTIFY` [S25]. O PostgreSQL atual na documentação oficial é o 19 [S94]; suporte do Hyperdrive ao 19: Não verificado.
- Pooling em modo de transação: uma conexão fica presa durante a transação e volta ao pool depois; `SET` vale "pela duração de uma transação ou consulta" e a conexão é reiniciada ao voltar ao pool [S23]. Prepared statements nomeados funcionam em `postgres.js` e `node-postgres` [S23].
- **Cache de consultas ligado por padrão**; só consultas de leitura; `max_age` de 60 s (máximo 1 h) e `stale_while_revalidate` de 15 s; **não invalida** quando a aplicação grava; a página manda ler dados dependentes do usuário (autenticação, sessões, permissões, leitura logo após gravação) por uma configuração com cache desligado (`--caching-disabled`) [S24]. A página não menciona RLS nem diz se a chave de cache considera o usuário.

**Inferências para RLS com Hyperdrive:** (1) com RLS, toda leitura depende da Empresa, então a configuração usada pelo app deve ter o cache **desligado**; (2) a Empresa deve ser definida por transação (`set_config('app.empresa_id', $1, true)`; o PostgreSQL documenta que com `is_local = true` o valor "só vale durante a transação atual" [S95]); a doc do Hyperdrive não cita `set_config` nem `SET LOCAL` pelo nome, só `SET` por transação [S23]; (3) pool de até 1.500 conexões por configuração pode estourar o limite de conexões de um Postgres pequeno (Supabase Micro: 60 diretas, Small: 90 [S33]); como limitar o pool: Não verificado.

**Postgres com região no Brasil (Fato):**

| Provedor | Região | Preço lido | Rótulo |
|---|---|---|---|
| Neon | `aws-sa-east-1` (São Paulo); Postgres e Better Auth gerenciado disponíveis, Object Storage, Functions, AI Gateway e Realtime não | Free; Launch: US$ 0,106 por CU-hora, armazenamento US$ 0,35 por GB-mês, histórico de restauração até 7 dias; Scale: US$ 0,222 por CU-hora, até 30 dias; pooling até 10.000 conexões por compute; sem mínimo mensal | Fato [S31][S32] |
| Supabase | `sa-east-1` (São Paulo) | Pro a partir de US$ 25 por mês (inclui crédito de computação de US$ 10 e 8 GB de disco); Micro US$ 10, Small US$ 15, Medium US$ 60, Large US$ 110 (conexões do pooler 200, 400, 600, 800); disco extra US$ 0,125 por GB; backups diários por 7 dias; PITR é complemento de US$ 100 por mês por 7 dias | Fato [S33][S34] |
| AWS RDS PostgreSQL | sa-east-1 (lista de preços publicada em 02/12/2026) | db.t4g.small US$ 0,069 por hora (2 GiB, 2 vCPU) Single-AZ, US$ 0,137 Multi-AZ; db.t4g.medium US$ 0,137 Single-AZ, US$ 0,275 Multi-AZ; db.t4g.large US$ 0,275 Single-AZ, US$ 0,550 Multi-AZ; armazenamento gp3 US$ 0,219 por GB-mês (Single-AZ), US$ 0,438 (Multi-AZ); backup excedente US$ 0,095 por GB-mês | Fato [S35] |
| Azure Database for PostgreSQL Flexible Server | Brazil South | B1MS US$ 0,035 por hora, B2S US$ 0,14, B2ms US$ 0,28, D2ds v5 US$ 0,24; armazenamento US$ 0,2185 por GB-mês; backup LRS US$ 0,095 por GB-mês | Fato [S36] |
| PlanetScale (cobrado na fatura da Cloudflare) | região no Brasil: não encontrada | preço igual ao da PlanetScale direta; cobrança diária desde a criação do banco | Fato [S28][S29]; região: Não verificado |

Fato: Railway e Render não têm região no Brasil [S107][S108]; a Fly tem `gru` (São Paulo) com Managed Postgres, mas o preço regional de `gru` e o PITR não estavam na página [S105][S106] (Não verificado).

PITR/backup (Fato onde lido): Neon 7 dias (Launch) ou 30 dias (Scale) de histórico [S31]; Supabase backups diários 7 dias, PITR pago à parte [S33]. Para AWS RDS e Azure o prazo de PITR: Não verificado (li só preços).

**Latência a partir do Worker (Inferência, não medi):** com o pool do Hyperdrive perto do banco em São Paulo [S23] e Worker em colo brasileiro, a latência por consulta é de poucos milissegundos; sem `placement.region` o Worker fica perto do usuário e o salto até o pool corre dentro da rede da Cloudflare.

### 2.d A Cloudflare lançou Postgres gerenciado próprio?

- **Não encontrei.** Fato: a página "Databases" dos Workers lista Hyperdrive, D1, Basin SQL, Analytics Engine e Vectorize [S26]; as 25 últimas entradas do changelog (até 04/12/2026) não têm Postgres [S27]; a busca nos domínios da Cloudflare só achou PlanetScale (parceria, cobrada na fatura da Cloudflare em 2026), Hyperdrive e conectores [S28][S29].
- Fato: "Basin" é plataforma analítica sobre Apache Iceberg e R2 (R2 SQL, R2 Data Catalog e Pipelines foram renomeados Basin SQL, Basin Catalog e Basin Pipelines), não banco transacional [S30].
- Não verificado: não li o blog oficial inteiro nem o roadmap; um anúncio fora das páginas que li poderia existir.

### 2.e Padrões de isolamento por Empresa

Contexto: ADR 0002 (isolamento lógico, um banco, Empresa em toda tabela, filtro obrigatório; visão do grupo só de leitura; Empresa nova e primeiro Admin criados fora do app). Esta tabela compara **onde a regra é imposta**. Tudo abaixo é **Inferência** a partir dos fatos das seções 2.a a 2.c, salvo marcação.

| Critério | D1 único, coluna `empresa_id` e camada de acesso obrigatória | Um D1 por Empresa | Um Durable Object SQLite por Empresa | Postgres com RLS (Hyperdrive) |
|---|---|---|---|---|
| Quem impõe a regra | só a aplicação (repositório que injeta `empresa_id`; testes) | estrutura: o Worker pega o handle do banco pela Empresa do token, sem filtro por consulta | estrutura: o id do objeto é derivado da Empresa; só esse objeto é acessível | o banco (política RLS); a aplicação define a Empresa por transação |
| Risco de vazamento | um esquecimento de `WHERE empresa_id` em qualquer consulta vaza entre todas as Empresas | erro no mapeamento Empresa para binding vaza uma Empresa; consulta nunca atravessa bancos | idem, e não há SQL que cruze objetos | falha "fecha": sem `set_config` a política compara com NULL e devolve zero linhas, desde que o papel do app não seja dono da tabela nem `BYPASSRLS` [S94] e a política seja escrita assim |
| Leitura da Diretoria (todas as Empresas) | uma consulta com `GROUP BY empresa_id` | fan-out: 1 consulta por Empresa em paralelo (limite de 6 conexões simultâneas e 1.000 consultas por invocação não pesam com 3 a 6 bancos [S1][S9]), soma no código; sem JOIN entre bancos | fan-out por RPC aos objetos, soma no código | uma consulta; a visão do grupo exige papel/política própria de leitura ampla |
| Migrações | uma execução | N execuções (Wrangler por banco) e controle de versão por banco; Empresa nova = criar banco, binding, implantar | cada objeto migra ao acordar (código no objeto); versões divergentes convivem | uma execução (Drizzle/Prisma migrate) [S90][S92] |
| Backup e restauração | Time Travel 30 dias do banco inteiro, **destrutivo**: restaurar uma Empresa desfaz as outras [S13] | Time Travel por Empresa: restaura uma sem tocar nas outras [S13] | PITR de 30 dias por objeto [S20] | depende do provedor: Neon 7/30 dias, Supabase PITR pago [S31][S33] |
| Eliminação (LGPD) de uma Empresa | `DELETE` por `empresa_id`; histórico do Time Travel mantém os dados até 30 dias | apagar o banco | apagar o objeto | `DELETE` por `empresa_id` e política de backup do provedor |
| Limite de tamanho | 10 GB para todas as Empresas juntas (S2 pessimista estoura) | 10 GB por Empresa | 10 GB por Empresa | limite do plano contratado |
| Custo | US$ 0 de banco (dentro do incluído) | igual ao único (100.000 bancos incluídos) [S10] | igual (5 GB-mês incluídos de SQL) [S18] | US$ 30 a 250 por mês (seção 7) |
| Ferramentas e consulta ad hoc | console do D1 | por banco | sem console SQL equivalente documentado nas páginas que li (Não verificado) | psql e qualquer cliente |
| Regra de ouro de implementação | chave composta `(empresa_id, id)` em toda tabela e chaves estrangeiras compostas; helper `daEmpresa(empresaId)` como única porta de acesso; teste automatizado que tenta ler dado de outra Empresa | script único que cria banco, binding e primeira migração | idem | papel do app sem `BYPASSRLS`, `FORCE ROW LEVEL SECURITY` nas tabelas [S94], cache do Hyperdrive desligado [S24], transação por requisição |

Fato: o Prisma, em seu exemplo oficial de RLS, usa `SELECT set_config('app.current_company_id', ${companyId}, TRUE)` dentro de uma transação e avisa que o exemplo "não é pensado para produção", que `$transaction` explícito "pode não funcionar como esperado" e que superusuários e `BYPASSRLS` ignoram as políticas [S93]. Fato: a doc do Drizzle suporta `pgPolicy`, `pgTable.withRLS(...)` e `pgRole`; o único padrão por requisição que mostra é o helper do Supabase, que abre transação, roda `set_config` com as claims do JWT e `set local role` [S91].

## 3. R2 para fotos

### 3.1 Preço e classes (Fato [S39][S44])

| Item | Standard | Infrequent Access (IA) |
|---|---|---|
| Armazenamento | US$ 0,015 por GB-mês | US$ 0,01 por GB-mês |
| Operações Classe A (gravação, listagem) | US$ 4,50 por milhão | US$ 9,00 por milhão |
| Operações Classe B (leitura) | US$ 0,36 por milhão | US$ 0,90 por milhão |
| Recuperação de dados | nenhuma | US$ 0,01 por GB |
| Saída de dados (egress) para a internet | grátis | grátis |
| Duração mínima | nenhuma | 30 dias |
| Faixa grátis mensal | 10 GB-mês, 1 milhão de Classe A, 10 milhões de Classe B | não se aplica |

IA não volta para Standard por regra de ciclo de vida (só por `CopyObject`) [S44].

### 3.2 Conta para S1 e S2 (Inferência, mês 12; US$ por mês)

Premissas: fotos de 500 KB (decimal), 20% das fotos vistas uma vez, 20% de operações extras (HEAD, listagem, exclusão) sobre as gravações. As operações ficam dentro da faixa grátis (1 milhão de Classe A e 10 milhões de Classe B por mês).

| | S1 | S2 |
|---|---|---|
| Armazenado no mês 12 | 633,6 GB | 1.267,2 GB |
| Armazenamento Standard: (GB - 10 grátis) x 0,015 | US$ 9,35 (R$ 53,2) | US$ 18,86 (R$ 107,4) |
| Classe A: 126.720 / 253.440 por mês | US$ 0 (dentro de 1 milhão grátis) | US$ 0 |
| Classe B: ~21.120 leituras (+ ~105.600 HEAD de validação) / dobro | US$ 0 (dentro de 10 milhões grátis) | US$ 0 |
| Saída de dados | US$ 0 | US$ 0 |
| **Total R2 no mês 12** | **US$ 9,35** | **US$ 18,86** |
| Média ao longo do primeiro ano (armazenado médio ~55% do mês 12) | ~US$ 5,00 | ~US$ 10,15 |

Mover fotos com mais de 90 dias para IA em S1 economizaria ~US$ 2,4 por mês de armazenamento no mês 12 (475 GB x US$ 0,005) e custaria ~US$ 0,95 por mês de transições (105.600 transições Classe A a US$ 9 por milhão, fora da faixa grátis): ganho líquido de ~US$ 1,4 por mês, antes de eventuais taxas de recuperação; não compensa em S1 (Inferência). Se um dia o volume dobrar duas vezes, passa a compensar.

### 3.3 Localização, privacidade e limites

- **Localização (Fato):** não há dica `sam`; dicas são `wnam`, `enam`, `weur`, `eeur`, `apac`, `oc`; "best effort"; jurisdições `eu`, `fedramp`, `us` [S40]. Padrão "Automatic": o bucket fica "na região disponível mais próxima da requisição que o criou" e a dica só vale na primeira criação do nome [S40]. Onde exatamente cai o bucket criado a partir do Brasil: Não verificado.
- **Privado por padrão (Fato):** "buckets nunca são acessíveis publicamente" sem permissão explícita; `r2.dev` é só para desenvolvimento (limitado por taxa); cache, WAF e controle de acesso exigem domínio próprio [S49].
- **Limites (Fato [S42]):** objeto de até 5 TiB (multipart 4,995 TiB; envio único até 5 GiB); chave de 1.024 bytes; **metadados de 8.192 bytes**; 1 gravação por segundo por mesma chave (senão 429); 100 Gbps de banda padrão por conta; buckets: padrão 100.000.
- **Ciclo de vida (Fato [S43]):** regras por prefixo para apagar objetos após N dias ou numa data, passar de Standard para IA após N dias (cada transição é uma Classe A) e abortar multiparts; remoção "tipicamente em até 24 horas"; máximo de 1.000 regras; a exclusão vence a transição se coincidirem. **Inferência:** uma regra "apagar após 12 meses" no prefixo `fotos/` cumpre a retenção, mas o banco ficaria com referência a foto inexistente; o evento `object-delete` com ação `LifecycleDeletion` [S46] pode alimentar uma fila que marca a foto como expirada.

### 3.4 URLs pré-assinadas, Worker e validação

- **Pré-assinadas (Fato [S41]):** a API S3 do R2 assina `GET`, `HEAD`, `PUT` e `DELETE`; `POST` não é suportado; validade de 1 segundo a 7 dias; cada URL vale para uma operação num objeto; "não podem ser usadas com domínios próprios" (domínio próprio exige validação HMAC pelo WAF, plano Pro ou acima); o binding do Worker não gera URLs assinadas (usa-se `aws4fetch` ou o SDK da AWS com credenciais S3 do R2); quem tem a URL pode usá-la até expirar ("trate como token ao portador"); restringir `Content-Type` na assinatura limita abuso.
- **CORS (Fato [S45]):** o navegador exige regra de CORS no bucket com `AllowedOrigins` exato (esquema, host, porta), `AllowedMethods` (`GET`, `PUT`), `AllowedHeaders` (todo cabeçalho que o cliente envia) e `ExposeHeaders: ["ETag"]` para conferir o envio.
- **S3 API do R2 (Fato [S47]):** `PutObject`, `CreateMultipartUpload`, `ListObjectsV2`, `DeleteObjects` e `CopyObject` suportados; `Content-MD5` implementado; **sem** ACL, versionamento nem Object Lock; PostObject (política de POST com limite de tamanho) não aparece na tabela. "Feature implementation is currently in progress".
- **Pelo Worker (Fato [S48]):** `env.BUCKET.put(chave, stream, opções)` com `httpMetadata`, `customMetadata`, verificação de checksum (`sha256`, `md5` etc., um algoritmo por vez), `onlyIf` e `storageClass`; se o corpo for stream, "o comprimento precisa ser conhecido" (`Content-Length` ou `FixedLengthStream`); `get` aceita `range`; `delete` até 1.000 chaves por chamada.
- **Notificações (Fato [S46]):** eventos `object-create` (PutObject, CopyObject, CompleteMultipartUpload) e `object-delete` para uma fila, com chave, tamanho e `eTag`; filtros de prefixo e sufixo; até 100 regras por bucket; 5.000 mensagens por segundo por fila; a página não descreve garantias de entrega nem preço.

**Duas formas de validar tipo e tamanho no servidor (Inferência):**

| | Envio pelo Worker (`PUT /fotos/:id`) | URL pré-assinada direto no R2 |
|---|---|---|
| Tamanho e tipo | o Worker confere `Content-Length`, `Content-Type` e os primeiros bytes (assinatura JPEG/PNG/WebP) antes do `put` | só `Content-Type` assinado; tamanho e conteúdo só podem ser conferidos depois |
| Conferência depois | desnecessária | evento `object-create` para uma fila, consumidor lê o início do objeto, confere tamanho e tipo e apaga o inválido |
| Segredos | nenhum credencial S3 | chave S3 do R2 como segredo do Worker; regra de CORS |
| Custo | 1 requisição de Worker por foto: ~105.600 por mês em S1, dentro dos 10 milhões incluídos [S2] | 1 requisição para assinar mais as da fila |
| Fotos de ~500 KB | cabem com folga (corpo até 100 MB) [S1] | idem |

Metadados sugeridos (Inferência): chave opaca `empresa/<id>/<ano-mes>/<uuid>.jpg` (sem nome do Promotor ou da loja), `customMetadata` com id da Visita e hash; dado pessoal fica no banco, não no objeto.

## 4. Outras peças da Cloudflare

| Peça | Fatos lidos | Uso na v2 (Inferência) |
|---|---|---|
| Queues | Free e Paid; Paid: 1 milhão de operações por mês incluído, US$ 0,40 por milhão extra; operação = cada 64 KB gravados, lidos ou apagados (entrega típica = 3 operações); mensagem de 128 KB; 5.000 mensagens por segundo por fila; retenção até 14 dias (24 h no Free); 100 tentativas; consumidor com até 15 min de relógio; sem cobrança de saída [S62][S63] | validação de foto, miniaturas, avisos; em S1, ~105.600 fotos x 3 operações = ~317 mil por mês, dentro do incluído |
| Cron Triggers | 5 no Free, 1.000 no Paid; CPU de 30 s (intervalos menores que 1 h) ou 15 min (1 h ou mais) [S1] | fechamento diário, limpeza, relatórios |
| Workflows | incluído em Free e Paid; Paid: 10 milhões de requisições (compartilhadas), 500.000 passos por mês incluídos e US$ 0,80 por 100.000 extras; cobrança de passos e armazenamento desde 10/08/2026; estado retido 7 dias (até 30) [S64] | exportação periódica do D1 para o R2, tarefas longas |
| KV | Paid: 10 milhões de leituras e 1 milhão de gravações por mês incluídos; US$ 0,50 por milhão de leituras extras, US$ 5,00 por milhão de gravações extras; 1 GB incluído, US$ 0,50 por GB-mês [S65] | cache de leitura sem dado pessoal; não para sessão que precise de consistência imediata (KV é eventualmente consistente; não li a página que confirma) |
| Images | 5.000 transformações únicas por mês grátis; depois US$ 0,50 por 1.000; imagens guardadas no R2 pagam só a transformação mais o R2 [S69] | miniaturas do painel. Conta: se 20% das fotos forem vistas, 21.120 (S1) = ~US$ 8,06 por mês e 42.240 (S2) = ~US$ 18,62 por mês. Alternativa sem custo: o PWA gera a miniatura e envia 2 objetos |
| Access (Zero Trust) | proteger aplicação própria com política "deny por padrão"; exige domínio na Cloudflare (setup completo ou parcial) [S74]. Free até 50 usuários e US$ 7 por usuário por mês: só vi em resultado de busca com páginas oficiais, as páginas não renderizaram | camada extra no painel; a v2 já terá login próprio (decisão do mapa), então é opcional. Preço: **Não verificado** |
| Turnstile | Free: 20 widgets, 10 hostnames por widget, verificações ilimitadas, análise de 7 dias [S70] | login e recuperação de senha |
| WAF e rate limiting | Free: 1 regra de rate limit, só por IP, bloqueio de 10 s; Pro: 2; Business: 5 [S71]. Planos de domínio: Free US$ 0, Pro US$ 25 mensal (US$ 20 anual), Business US$ 250 mensal (US$ 200 anual); "Cloudflare Rules": 70, 225, 450 [S57]. Binding de rate limit do Worker: limites aproximados por localização, eventualmente consistentes, `period` de 10 ou 60 s; para limite estrito usar Durable Object; sem visibilidade no dashboard [S72] | limitar tentativas de login por usuário no Worker; o limite do WAF Free é fraco |
| E-mail | Email Sending em **Beta**; Paid: 3.000 e-mails por mês incluídos e US$ 0,35 por mil extras; Free: só a destinatários verificados; via binding, REST ou SMTP [S75][S76]. Exigência de domínio na Cloudflare: Não verificado | recuperação de senha (volume pequeno cabe nos 3.000) |
| Observabilidade | desde 01/12/2026: Free 0,5 GB de ingestão por dia e 7 dias; Paid 50 GB de ingestão e 10 GB-mês de armazenamento incluídos, US$ 0,25 por GB e US$ 0,10 por GB-mês extras; retenção padrão de 7 dias (30, 90 e 365 dias "planejados"); Workers Logs, traces e logs de R2/AI Gateway dividem a franquia [S66][S67]. Workers Logs: amostragem `head_sampling_rate` (0 a 1), 256 KB por log [S66]. Logpush de eventos de Workers só no Paid; destino citado: R2; a doc sugere OpenTelemetry para integrações novas [S68] | ~1 KB por requisição x ~540 mil = ~0,5 GB por mês em S1: dentro da franquia |
| Alertas | a lista de notificações **não traz** alertas específicos de Workers, D1, R2, Queues, DO nem Hyperdrive; "Usage Based Billing" exige plano Pro ou acima do domínio e conta pay-as-you-go [S77] | alerta de erro e de custo precisaria ser feito no próprio Worker (e-mail ou webhook a partir de um Cron) ou via Logpush; é lacuna |
| Secrets | segredo some do Wrangler e do dashboard depois de gravado; `vars` não é cifrado; `.dev.vars` local; variáveis e segredos **não são herdados** por ambiente [S81][S80] | chaves de assinatura, credenciais S3 do R2, senha do banco |
| Ambientes | `[env.staging]` e `[env.production]` no Wrangler; cada um vira um Worker com sufixo (`nome-staging`); **bindings, variáveis e segredos precisam ser redefinidos por ambiente**; para PR/branch a doc recomenda Previews [S80]. Version URLs (`*.workers.dev`) não funcionam em domínio próprio [S60] | homologação com bancos, buckets e hostname próprios; hostname de homologação também exige zona |
| CI/CD | Workers Builds liga GitHub ou GitLab; Free 3.000 min por mês, 1 build simultâneo, 2 vCPU; Paid 6.000 min, depois US$ 0,005 por minuto, 6 simultâneos, 4 vCPU; build de 20 min no máximo; logs retidos 90 dias; builds de preview para branches que não são a de produção [S78][S79]. GitHub Actions com `wrangler`: Não li a doc | o nome do Worker no dashboard deve coincidir com `name` do Wrangler, senão o build falha [S79] |

### 4.1 Domínio próprio, TLS e `workers.dev` (o PWA instalado é amarrado à origem)

**Fato [S50]:** Custom Domain exige "uma zona ativa na Cloudflare"; não se cria em hostname com CNAME existente nem em zona que você não controla; casa por hostname exato; não aceita wildcard; `www` e raiz são hostnames distintos; cria automaticamente DNS e certificado (certificado avançado no hostname). **Fato [S58]:** Routes exigem zona ativa **e** registro DNS com proxy; sem isso o hostname dá `ERR_NAME_NOT_RESOLVED`.

**Opções reais** (domínio é definitivo; mudá-lo derruba as instalações do PWA, segundo o contexto do pedido):

| Opção | O que a doc diz | Consequência (Inferência) |
|---|---|---|
| 1. Mover o DNS do domínio corporativo inteiro para a Cloudflare (setup completo) | disponível em todos os planos, inclusive Free; é o único para Free ou Pro [S59]; envolve o registrador (a página não detalha a troca de servidores de nome nem a cópia de registros e MX) | Inferência: todo o DNS do grupo (e-mail/MX incluídos) passa a viver na Cloudflare e a troca é de servidores de nome; planejar com TI |
| 2. Domínio novo só do produto, com setup completo na Cloudflare | idem [S59] | isola o produto do DNS corporativo; o hostname do PWA (por exemplo `app.<domínio-do-produto>`) fica independente do domínio do grupo; registrar o domínio onde o grupo preferir; Cloudflare Registrar para `.com.br`: Não verificado [S61] |
| 3. Subdomínio do domínio corporativo, DNS ficando onde está | CNAME setup (parcial): **só Business (US$ 200 anual ou US$ 250 mensal) e Enterprise**; Free e Pro "não" [S51][S57]; não funciona em domínio registrado na Cloudflare Registrar [S51]. Setup de subdomínio (delegar o subdomínio a uma zona própria): **só Enterprise** [S52]. A página do CNAME setup não cita Workers [S51] | custo de US$ 200 a 250 por mês só para o hostname, e a doc não confirma que Workers funcione nesse modo (Não verificado) |
| 4. Cloudflare for SaaS (hostnames personalizados) com Worker como origem | Free, Pro e Business incluem 100 hostnames; US$ 0,10 por hostname extra [S54]. O cliente cria um CNAME para o seu alvo; validação por TXT, HTTP ou DCV delegada; o Worker é a origem via rota `*/*` na zona do provedor [S55][S56] | permitiria `pdv.empresa.com.br` (DNS do grupo) apontar por CNAME para uma zona do produto na Cloudflare, sem mover o DNS do grupo; ainda exige uma zona Cloudflare para o "domínio de serviço". A doc descreve o caso de clientes de um SaaS; se os termos permitem uso para domínio próprio: **Não verificado** |
| 5. `workers.dev` | cada conta tem um subdomínio `<conta>.workers.dev`, configurável no dashboard; a doc "não recomenda" produção e o descreve como para projetos pessoais; Browser Integrity Check não desligável; pode ser desabilitado por Worker (`workers_dev = false`) [S53] | trocar o subdomínio da conta muda a URL de todos os Workers; **não serve** como origem definitiva do PWA |

Certificados: Universal SSL cobre o apex e um nível de subdomínio; o certificado gerado pelo Custom Domain cobre níveis mais fundos [S50]. Ao apagar um Custom Domain o certificado não é apagado [S50].

CNAME simples, no DNS de fora, apontando um hostname do grupo direto para `<worker>.<conta>.workers.dev`: a documentação que li não descreve esse caminho (Não verificado). Inferência: sem zona na Cloudflare não há certificado nem roteamento para o hostname do grupo, então não é uma opção.

## 5. Framework e acesso a dados em Workers (TypeScript)

Versões lidas no registro do npm em 06/12/2026 (Fato [S89]; "manutenção ativa" é Inferência a partir da data da última versão, não li as páginas de manutenção):

| Pacote | Versão `latest` (data) | Observação |
|---|---|---|
| hono | 4.13.23 (26/11/2026); tag `next` 5.0.0-rc.1 | |
| express | 5.3.0 (09/10/2026) | linha 4 em `latest-4` 4.22.3 |
| fastify | 5.12.8 (02/11/2026) | tag `next` 6.0.0-alpha.6 |
| @nestjs/core | 12.6.3 (26/11/2026) | |
| drizzle-orm | 0.45.4 (08/10/2026); tag `rc` 1.0.0-rc.6 (20/11/2026) | a doc do Drizzle para D1 manda instalar `@rc` e cita a atualização para a v1.0 RC [S90] |
| drizzle-kit | 0.31.11 (21/09/2026) | |
| prisma | tag `latest` aponta para 8.0.0-rc.40 (04/12/2026) | `@prisma/adapter-d1` e `@prisma/adapter-pg` em 7.10.1 (15/10/2026) |
| kysely | 0.29.9 (12/11/2026) | `kysely-d1` 0.4.0 de 19/04/2025 (sem versão em ~20 meses) |
| zod / valibot | 4.6.7 (12/10/2026) / 1.6.0 (04/12/2026) | |
| better-auth | 1.7.29 (28/11/2026) | |
| jose / @simplewebauthn/server | 6.3.0 / 14.1.0 | |
| wrangler | 4.171.0 (03/12/2026) | |
| postgres (postgres.js) / pg | 4.2.0 / 8.23.1 | |

### 5.1 Framework

- **Hono** é o framework dos exemplos da Cloudflare: o template oficial de PWA/SPA com API usa Hono, React e o plugin Vite da Cloudflare; a página o chama de "ultrarrápido e leve", não o recomenda explicitamente nem cita versão [S86].
- **`nodejs_compat`:** a partir da data de compatibilidade 04/08/2026 o Workers liga `nodejs_compat` e `nodejs_compat_v2` por padrão; antes é preciso a flag [S83]. Módulos suportados: crypto, http, https, net, fs, stream, AsyncLocalStorage, buffer, events, path, zlib e outros; parciais: dns, os, tls, console; `http2`, `child_process` e `worker_threads` são stubs que não funcionam [S83].
- **Servidor Node `http`:** `createServer` exige `nodejs_compat` + `enable_nodejs_http_server_modules` (ligada sozinha para datas a partir de 01/09/2025) e `httpServerHandler` de `cloudflare:node`; não há `closeAllConnections`, `keepAliveTimeout`, eventos `upgrade` e `socket`, nem trailers [S85]. **A doc não cita Express, Fastify ou NestJS** [S83][S85]: se rodam em Workers é **Não verificado**. Inferência: Hono (API padrão Web Fetch) é o único dos quatro que as páginas da Cloudflare tratam como caminho de primeira classe; Express 5, Fastify e NestJS 12 dependem de testes e de serem aceitos pelo modelo `http` acima.
- **Erro em handler assíncrono:** não li a documentação de tratamento de erro de Hono, Fastify, Express 5 ou NestJS (Não verificado). Contexto da v1: Express 4 não capturava rejeição de handler assíncrono; **Inferência** (conhecimento anterior, não relido hoje): Express 5 trata promessa rejeitada como erro, e o Hono tem `app.onError`. A confirmar nas docs antes de decidir.

### 5.2 ORM e acesso a dados

| | D1 | Postgres via Hyperdrive |
|---|---|---|
| Drizzle | "suporta totalmente" D1 e Workers; `drizzle(env.DB)` de `drizzle-orm/d1`; `migrations_dir` na config do Wrangler [S90] | `pgPolicy`, `.withRLS()`, `pgRole`; padrão de RLS por requisição só via helper do Supabase (transação + `set_config` + `set local role`) [S91] |
| Prisma | adaptador D1 existe (`@prisma/adapter-d1` 7.10.1 [S89]); a página de Workers manda guia separado [S92] | `@prisma/adapter-pg` com `nodejs_compat`; a página de Workers não cita Hyperdrive; exemplo de RLS com `set_config(..., TRUE)` em transação, "não para produção" [S92][S93] |
| Kysely | `kysely-d1` 0.4.0 sem versão há ~20 meses (Inferência: pouca manutenção) [S89]; o Better Auth usa Kysely para D1 [S98] | via driver `pg` ou `postgres.js` (não li a doc do Kysely) |
| Observação | a página do Prisma cita limite de 3 MB para Workers no plano Free [S92], mas a página de limites da Cloudflare lista 64 MiB descomprimido nos dois planos [S1]; vale a da Cloudflare (Inferência: a do Prisma está desatualizada) | transação por requisição é do app (`BEGIN`, `set_config`, consultas, `COMMIT`) |

**Validação:** Zod 4.6.7 e Valibot 1.6.0 são ativos [S89]; existe `@hono/zod-validator` 0.9.1 [S89]. Não li as docs de TypeBox nem Valibot com Hono. Escolha por tamanho de bundle é Inferência (Valibot costuma ser menor; não medi).

### 5.3 Hash de senha dentro do limite de CPU

| Fato | Rótulo |
|---|---|
| Workers Free: 10 ms de CPU por requisição (hash de senha não cabe); Paid: 30 s por padrão | Fato [S1] |
| WebCrypto do Workers tem PBKDF2 e HKDF (sem scrypt nem argon2) e `timingSafeEqual` | Fato [S82] |
| `node:crypto` tem `pbkdf2`, `scrypt`, `randomBytes`, `timingSafeEqual`; `argon2` e `argon2Sync` **não suportados** | Fato [S84] |
| Isolate de 128 MB | Fato [S1] |
| OWASP: PBKDF2-HMAC-SHA256 com 600.000 iterações; scrypt N=2^17 (128 MiB), r=8, p=1, ou N=2^15 (32 MiB), r=8, p=3; Argon2id m=19 MiB, t=2, p=1 como base | Fato [S96] |
| O Workers limitaria PBKDF2 a 100.000 iterações (issue do workerd: limite histórico, mudança "configurável" no workerd sem confirmação para produção); li só o resultado de busca, não a issue | Não verificado [S88] |

**Consequências (Inferência):** com o teto de 100.000, o PBKDF2 do WebCrypto ficaria abaixo dos 600.000 da OWASP; scrypt de 32 MiB (N=2^15, r=8, p=3) cabe nos 128 MB e `node:crypto.scrypt` é suportado; Argon2id em WASM (por exemplo `hash-wasm` 4.13.0 [S89]) com ~19 MiB também cabe; `@node-rs/argon2` (nativo) não roda no Workers. CPU de cada login (~50 a 200 ms, estimativa) x ~2.600 logins por mês = ~260 mil ms: irrelevante diante dos 30 milhões de ms incluídos [S2]. Medir no Worker antes de fixar parâmetros.

### 5.4 Autenticação que funciona em Workers

- **Better Auth** 1.7.29: a página de instalação mostra montagem em Worker e remete a guia da Cloudflare; D1 entra pelo adaptador Kysely embutido; o CLI não acessa D1 (migrações por endpoint do Worker); tem plugin de passkey; algoritmo padrão de hash: Não verificado [S97][S98].
- **Sessão e refresh token feitos à mão:** `jose` 6.3.0 (JWT) e `@simplewebauthn/server` 14.1.0 (passkeys) existem no npm [S89]; se funcionam no runtime do Workers: Não verificado (não li as docs).
- Lucia e outras: não pesquisei.

## 6. LGPD e onde os dados ficam com a Cloudflare

**Não é parecer jurídico.** Só o que o texto diz e o que o jurídico precisa validar.

### 6.1 O que o texto legal diz

- **LGPD art. 3 [S99] (Fato):** a lei se aplica a qualquer tratamento, "independentemente do meio, do país da sede ou do país onde estejam localizados os dados", quando o tratamento é feito no Brasil, visa ofertar bens ou serviços ou tratar dados de pessoas localizadas no Brasil, ou os dados foram coletados no Brasil. Ou seja, guardar fora do Brasil não tira a v2 do alcance da LGPD.
- **Art. 5, XV [S99] (Fato):** transferência internacional é a "transferência de dados pessoais para país estrangeiro ou organismo internacional do qual o país seja membro".
- **Art. 33 [S99] (Fato; parafraseado, li o texto):** a transferência internacional só é permitida em hipóteses listadas: país ou organismo com grau de proteção adequado (I); controlador que ofereça e comprove garantias, como cláusulas contratuais específicas, **cláusulas-padrão contratuais**, normas corporativas globais, selos, certificados e códigos de conduta (II); cooperação jurídica internacional (III); proteção da vida (IV); autorização da ANPD (V); compromisso em acordo de cooperação (VI); execução de política pública (VII); **consentimento específico e em destaque** do titular, com informação prévia do caráter internacional (VIII); e hipóteses do art. 7, II, V e VI (IX).
- **Arts. 34 a 36 [S99] (Fato):** a ANPD avalia o grau de proteção do país; define as cláusulas-padrão e verifica as demais garantias; mudanças nas garantias devem ser comunicadas à ANPD.
- **Art. 42, §1 [S99] (Fato):** o operador responde solidariamente por dano quando descumpre a lei ou as instruções lícitas do controlador.
- **Obrigação de manter dados no Brasil:** nos arts. 3, 5, 33 a 36 e 42 **não encontrei**. Li os primeiros ~100 mil dos ~125 mil caracteres da página da lei; os ~25 mil finais (disposições finais) não foram lidos: Não verificado para esse trecho.
- **Resolução CD/ANPD nº 19/2024 [S100] (Fato, lida na página oficial):** exportador é "agente de tratamento, localizado no território nacional ou em país estrangeiro, que transfere dados pessoais a importador" (art. 3, I); transferência é transmitir, compartilhar ou "disponibilizar acesso" (art. 3, III); coleta internacional direta do titular pelo agente no exterior não é transferência internacional (art. 6). A transferência exige hipótese legal dos arts. 7 ou 11 da LGPD e mecanismo válido (art. 9); mecanismos: decisão de adequação, cláusulas-padrão, normas corporativas globais e cláusulas específicas, ou outras hipóteses do art. 33 (art. 9, II). **Cláusulas-padrão valem se o texto do Anexo II for adotado "integralmente e sem alteração"** (art. 16), e o prazo para quem usa cláusulas incorporá-las era de 12 meses da publicação (art. 2, parágrafo único). O controlador deve verificar se a operação "caracteriza transferência internacional" (art. 4), publicar em português, em linguagem simples, documento com forma, duração e país de destino (art. 17, §2) e atender pedido do titular em 15 dias (art. 17). A Cláusula 16.1 do Anexo II fixa comunicação de incidente à ANPD e aos titulares em 3 dias úteis.
- **Prazo (Inferência):** publicada em 23/08/2024 (DOU, segundo a busca; a página trazia também uma data de "26/04/2024" que não explica), o prazo de 12 meses terminou em ~23/08/2025 [S100][S101]. A busca informa que, até a consulta, a ANPD não reconheceu cláusulas-padrão equivalentes nem aprovou cláusulas específicas [S101] (resultado de busca, página não lida: Não verificado).
- **Nuvem:** o texto da Resolução não usa a palavra "nuvem". Como "transferência" inclui "disponibilizar acesso", contratar provedor estrangeiro como operador **pode** configurar transferência internacional; a verificação é do controlador, caso a caso (art. 4) [S100]. **Inferência:** com Worker em colo brasileiro e dado em repouso nos EUA, o jurídico decide se há transferência e qual hipótese do art. 33 usar.

### 6.2 Onde a Cloudflare guarda cada coisa

| Serviço | Onde fica (Fato) | Brasil? |
|---|---|---|
| Worker (código, execução) | "recebido por qualquer data center" [S5]; a lista de locais da Cloudflare inclui ao menos 30 no Brasil [S6] | execução possivelmente sim (Não verificado), dado não persiste |
| D1 | sem dica `sam`; dica "best effort"; réplicas só em ENAM, WNAM, WEUR, EEUR, APAC, OC [S11][S12] | não |
| R2 | sem dica `sam`; "Automatic" = região mais próxima de quem criou o bucket [S40] | não |
| Durable Objects | `sam` aceito, mas "nascem na América do Norte Leste"; não se movem [S19] | não |
| Hyperdrive | pool "perto do banco de origem" [S23]; os dados ficam no banco de terceiros | sim, se o Postgres estiver em sa-east-1 |
| Logs (Workers Logs) | retenção de 7 dias; local de armazenamento não encontrado | Não verificado [S66][S67] |

**Data Localization Suite (Fato [S102]):** Geo Key Manager, Customer Metadata Boundary e Regional Services, apresentado como "complemento pago só para Enterprise"; a página não diz se o Brasil é região suportada nem cita Workers, R2, D1 ou DO.

**DPA da Cloudflare (Fato [S103]):** aplica as cláusulas-padrão da UE (cl. 6.2(a)), com adendo do Reino Unido e acordo suíço; menciona o Data Privacy Framework (cl. 6.4); autorização geral de subprocessadores com aviso de 30 dias e direito de objeção em 10; **não menciona LGPD nem Brasil**; a página não diz se um cliente Free ou Pro aceita o DPA automaticamente (cita o "Self-Serve Subscription Agreement" como contrato principal possível).

### 6.3 O que o jurídico precisa validar (lista)

1. Quem é controlador (cada Empresa do grupo?) e quem é operador (Cloudflare? o grupo?); tratamento inclui foto de gôndola com possível imagem de pessoas.
2. Se D1/R2/DO nos EUA ou Hyperdrive para banco no Brasil configuram transferência internacional (art. 4 da Res. 19).
3. Qual hipótese do art. 33 usar: cláusulas-padrão do Anexo II adotadas **sem alteração** com a Cloudflare (a Cloudflare oferece esse texto? Não verificado), país adequado (nenhuma decisão de adequação encontrada), ou outra.
4. Publicar o documento em português exigido pelo art. 17, §2 da Res. 19 e o prazo de 15 dias ao titular.
5. Plano de incidente de 3 dias úteis (Cláusula 16.1) e retenção (fotos: 12 meses; logs: 7 dias).
6. Como contratar o DPA para uma conta Paid de uso próprio.

**Se não houver região no Brasil (Fato + Inferência):** com D1, R2 e DO a única forma de ter dado em repouso no Brasil é Hyperdrive com Postgres em sa-east-1 e armazenamento de fotos fora da Cloudflare (desenho E); permanecer em D1/R2/DO exige o enquadramento do art. 33 e, se for cláusula-padrão, o Anexo II.

## 7. Cinco desenhos na Cloudflare (custo mensal estimado, Inferência)

Premissas da conta (Inferência): custos do **mês 12** (pior mês do primeiro ano; a média do primeiro ano é menor, ver seção 3); sem impostos; Workers Paid US$ 5,00 [S2]; Hyperdrive, Queues, Cron, Logs e Turnstile dentro do incluído; Access, Images e Email fora (ver seção 4). Câmbio R$ 5,6934 [S104]. Faixas de Postgres: seção 2.c.

Componentes de banco usados (US$ por mês, Inferência):

| Componente | S1 | S2 |
|---|---|---|
| D1 ou DO SQLite (dentro do incluído) | 0 | 0 (se a estimativa pessimista de 12,7 GB valer, +US$ 6,5 por mês de armazenamento em D1/DO acima dos 5 GB incluídos, a US$ 0,75 por GB no D1 [S10]) |
| Neon Launch, sa-east-1: CU 24x7 x 730 h x US$ 0,106 + 0,35 por GB | 0,25 a 1 CU (US$ 19,34 a 77,38) + 10 GB (US$ 3,50) = US$ 22,84 a 80,88 | 0,5 a 2 CU (US$ 38,69 a 154,76) + 20 GB (US$ 7,00) = US$ 45,69 a 161,76 |
| Supabase Pro, sa-east-1 | Pro US$ 25 + Small US$ 15 - crédito US$ 10 = US$ 30 (com PITR de 7 dias: +US$ 100) | Pro + Medium US$ 60 - US$ 10 = US$ 75 (com PITR: +US$ 100) |
| RDS Single-AZ, sa-east-1 | db.t4g.small US$ 50,37 + 20 GB gp3 US$ 4,38 = US$ 54,75 | db.t4g.medium US$ 100,01 + 50 GB US$ 10,95 = US$ 110,96 |
| RDS Multi-AZ, sa-east-1 | small US$ 100,01 + 20 GB US$ 8,76 = US$ 108,77 | medium US$ 200,75 + 50 GB US$ 21,90 = US$ 222,65 |
| R2 (mês 12) | 9,35 | 18,86 |
| S3 sa-east-1 (armazenamento US$ 0,0405 por GB + PUT US$ 0,007 por mil; saída dentro dos 100 GB grátis do mês) | 25,66 + 0,89 + 0,07 = US$ 26,62 | 51,32 + 1,77 + 0,14 = US$ 53,24 |

(S3: [S37][S38]. Neon: o mínimo de CU em autoscaling não está na página; as faixas são hipótese: Não verificado.)

### Resumo de custo (US$ por mês, mês 12 / R$ por mês)

| Desenho | S1 | S2 |
|---|---|---|
| **A** D1 único + R2 | US$ 14,35 (R$ 82) | US$ 23,86 (R$ 136) |
| **B** D1 por Empresa + R2 | US$ 14,35 (R$ 82) | US$ 23,86 (R$ 136) |
| **C** Hyperdrive + Postgres no Brasil + R2: Neon | US$ 37,19 a 95,23 (R$ 212 a 542) | US$ 69,55 a 185,62 (R$ 396 a 1.057) |
| C: Supabase | US$ 44,35 (R$ 253); com PITR US$ 144,35 (R$ 822) | US$ 98,86 (R$ 563); com PITR US$ 198,86 (R$ 1.132) |
| C: RDS Single-AZ | US$ 69,10 (R$ 393) | US$ 134,82 (R$ 768) |
| C: RDS Multi-AZ | US$ 123,12 (R$ 701) | US$ 246,51 (R$ 1.403) |
| **D** DO SQLite por Empresa + R2 | US$ 14,35 (R$ 82) | US$ 23,86 (R$ 136) |
| **E** Hyperdrive + Postgres no Brasil + fotos no S3 sa-east-1: Supabase | US$ 61,62 (R$ 351) | US$ 133,24 (R$ 759) |
| E: RDS Single-AZ | US$ 86,37 (R$ 492) | US$ 169,20 (R$ 963) |
| E: Neon | US$ 54,46 a 112,50 (R$ 310 a 641) | US$ 103,93 a 220,00 (R$ 592 a 1.253) |

Acréscimos possíveis (não somados): miniaturas pelo Cloudflare Images US$ 8,06 (S1) e US$ 18,62 (S2) por mês; Access acima de 50 usuários (US$ 7 por usuário por mês: Não verificado); Business para CNAME setup US$ 200 a 250 por mês (opção 3 de domínio); e-mail acima de 3.000 por mês a US$ 0,35 por mil.

### A) Workers + D1 único (`empresa_id`) + R2

- **Gerenciado:** tudo. **Ponto fraco:** D1 e réplicas não têm região no Brasil [S11][S12]: cada consulta do Worker até o D1 atravessa o hemisfério (Inferência: >100 ms); 10 GB por banco juntando todas as Empresas [S9]; restauração só do banco inteiro e destrutiva [S13]; escrita de thread única por banco [S9].
- **O que impede de dar certo:** vazamento entre Empresas por um `WHERE` esquecido (não há RLS); estouro de 10 GB em S2 pessimista (~12,7 GB); LGPD exige enquadramento do art. 33 (dado nos EUA).
- **Isolamento exige:** repositório único que injeta `empresa_id`, chaves compostas `(empresa_id, id)`, ausência de SQL cru, teste automatizado de acesso cruzado, visão da Diretoria como consulta com papel próprio na camada de acesso.

### B) Workers + um D1 por Empresa + R2

- **Gerenciado:** tudo. **Ponto fraco:** N migrações, N bindings; criar Empresa = criar banco + editar config do Wrangler + implantar (criação dinâmica de binding: Não verificado [S15]); sem JOIN entre Empresas (fan-out na Diretoria). **Vantagens:** Time Travel por Empresa [S13]; cada banco 10 GB; eliminação de Empresa apagando o banco.
- **O que impede de dar certo:** mesma latência Brasil a ENAM; limite de bindings por Worker não listado [S1]; consistência de esquema entre bancos; tooling de operação por banco.
- **Isolamento exige:** função única `bancoDaEmpresa(empresaIdDoToken)`; sem aceitar `empresa_id` vindo do corpo da requisição; testes que garantem que um token de uma Empresa nunca resolve o binding de outra.

### C) Workers + Hyperdrive + Postgres com região no Brasil + R2

- **Gerenciado:** o banco é do provedor (Neon, Supabase, AWS), o resto é Cloudflare; **o dono teria de operar:** conta, plano e usuários do provedor do banco, escolha de papel sem `BYPASSRLS`, monitoramento de conexões. **Ponto fraco:** custo fixo mensal do banco (US$ 30 a 250), duas faturas, fotos ainda fora do Brasil (R2 sem `sam`).
- **O que impede de dar certo:** o cache do Hyperdrive ligado por padrão com RLS [S24]; pool de até 1.500 conexões contra Postgres pequeno [S22][S33]; Hyperdrive não suporta `PREPARE` em SQL nem `LISTEN/NOTIFY` [S25]; versão do Postgres (Neon e Supabase aparecem como 15.x na página do Hyperdrive [S25]).
- **Isolamento exige:** RLS com política `empresa_id = current_setting('app.empresa_id', true)::...`, `FORCE ROW LEVEL SECURITY` [S94], papel do app sem `BYPASSRLS`, transação por requisição com `set_config(..., true)` [S95][S93], configuração Hyperdrive com cache desligado [S24], papel separado para a visão do grupo.

### D) Workers + Durable Objects SQLite por Empresa + R2

- **Gerenciado:** tudo. **Ponto fraco:** objetos hinted `sam` nascem em ENAM [S19]; 10 GB por objeto [S17]; sem SQL entre objetos; sem console SQL equivalente (Não verificado); lógica de migração dentro do objeto; modelo de programação diferente do que a v1 usava.
- **O que impede de dar certo:** objeto de uma Empresa com 1.000 requisições por segundo de limite soft (folga larga em S1/S2) [S17]; migração do esquema ao acordar; relatórios de Diretoria que precisam de agregação virariam fan-out ou exportação para outro lugar.
- **Isolamento exige:** id do objeto derivado só da Empresa do token (`idFromName(empresaId)`), nunca de entrada do cliente; nenhum RPC entre objetos fora da rota da Diretoria.

### E) Híbrido "tudo em repouso no Brasil": Workers + Hyperdrive + Postgres sa-east-1 + fotos no S3 sa-east-1 (Worker assina URLs)

- **Por que este híbrido (Inferência):** é o único dos cinco em que dado estruturado e fotos ficam em repouso no Brasil; o Worker e o Hyperdrive só transitam. O R2 deixa de ser usado para fotos (pode servir só a arquivos sem dado pessoal). Custa ~US$ 17 a 35 por mês a mais que o C por causa do S3 (US$ 0,0405 contra US$ 0,015 por GB-mês).
- **Gerenciado:** Postgres (provedor) e S3 (AWS); **o dono teria de operar:** conta AWS (IAM mínimo para presign), conta do provedor do banco, rotação das credenciais no Worker. **Ponto fraco:** dois fornecedores fora da Cloudflare, saída de dados do S3 a US$ 0,15 por GB depois dos 100 GB grátis por mês [S38] (em S1/S2 a leitura de 20% das fotos fica em ~11 e ~21 GB por mês, dentro da franquia: Inferência).
- **O que impede de dar certo:** a diretiva "Cloudflare para todo o resto" (o S3 sai dela); presign com `aws4fetch` no Worker (a doc da Cloudflare mostra isso para R2 [S41]; para S3 é padrão da AWS, não li a doc da AWS).
- **Isolamento exige:** o mesmo do desenho C para o banco; para fotos, prefixo por Empresa e o Worker só assina chave cujo prefixo bate com a Empresa do token.

## 8. Plano B curto (fora da Cloudflare)

| Necessidade | Opção | Fato (preço lido em 06/12/2026, USD) | Observação |
|---|---|---|---|
| Postgres com região no Brasil | AWS RDS sa-east-1 | db.t4g.small US$ 0,069 por hora; gp3 US$ 0,219 por GB-mês [S35] | PITR não verificado |
| | Supabase sa-east-1 | Pro a partir de US$ 25; PITR US$ 100 por mês [S33][S34] | RLS nativo |
| | Neon aws-sa-east-1 | US$ 0,106 por CU-hora; US$ 0,35 por GB-mês [S31][S32] | |
| | Azure Brazil South | B2S US$ 0,14 por hora; US$ 0,2185 por GB-mês [S36] | |
| | Fly `gru` | Managed Postgres Basic US$ 38 por mês + US$ 0,28 por GB [S105][S106] | preço regional e PITR: Não verificado |
| | Railway, Render | sem região no Brasil [S107][S108] | |
| | Oracle (Database with PostgreSQL) | US$ 0,098 por OCPU-hora (lista de preços pública) [S109] | região no Brasil: Não verificado |
| Objetos (fotos) | AWS S3 sa-east-1 | US$ 0,0405 por GB-mês; PUT US$ 0,007 por mil; saída US$ 0,15 por GB depois de 100 GB grátis [S37][S38] | URL pré-assinada nativa |
| | Azure Blob Brazil South | Hot US$ 0,0326 por GB-mês; saída "Routing Preference: Internet" US$ 0,12 por GB depois de 100 GB [S36] | |
| | Google Cloud Storage São Paulo | US$ 0,035 por GB-mês só em resultado de busca; página não renderizou [S111] | Não verificado |
| | Backblaze B2 | US$ 6,95 por TB-mês; saída grátis até 3x o armazenado; sem região no Brasil na página [S110] | |
| | Oracle Object Storage | US$ 0,0255 por GB-mês (10 GB grátis); saída de origem em América do Sul grátis até 10 TB e US$ 0,025 por GB depois (lista pública) [S109] | região no Brasil: Não verificado |

## 9. Lacunas

- **Latência real:** não medi Worker em colo brasileiro até D1, DO, R2 ou Postgres em sa-east-1. Todas as afirmações sobre latência são Inferência.
- **Onde "Automatic" cai** para D1, R2 e DO criados a partir do Brasil, e onde ficam os logs: não documentado nas páginas lidas.
- **Se o Worker roda no colo de São Paulo (GRU)** para um usuário brasileiro: a doc não afirma.
- **Smart Placement com `aws:sa-east-1`:** a doc não nomeia a região.
- **Mínimo de CU do Neon** em autoscaling; **como limitar o pool do Hyperdrive** contra Postgres pequeno; **suporte do Hyperdrive ao Postgres 19**.
- **Preço do Access** (US$ 7 e 50 usuários grátis: só resultado de busca) e **mais ferramentas de Zero Trust** não lidas.
- **GitHub Actions com Wrangler** (alternativa a Workers Builds), **exigência de domínio do Email Sending**, **KV (consistência)** e **tratamento de erro assíncrono** de Hono, Fastify, Express 5 e NestJS: não li as docs correspondentes.
- **Teto de 100.000 iterações do PBKDF2** no Workers: só resultado de busca de uma issue do workerd.
- **Cloudflare for SaaS para domínio próprio:** os termos de uso não foram lidos; **Cloudflare Registrar para `.com.br`** e **CNAME setup com Workers** não confirmados.
- **Google Cloud (Cloud Storage e Cloud SQL):** páginas dependem de JavaScript e não renderizaram; sem preços lidos.
- **PlanetScale:** região no Brasil não encontrada.
- **LGPD:** não li os ~25 mil caracteres finais da lei; a situação atual de cláusulas-padrão equivalentes vem de resultado de busca; a Cloudflare oferece ou não o Anexo II da Res. 19 não foi verificado.
- **Cobrança de impostos e IOF** sobre a fatura da Cloudflare: não verificado.

## 10. O que decide a escolha

1. **Dado em repouso no Brasil ou não.** Só os desenhos C e E têm banco em sa-east-1; só o E tem as fotos também no Brasil. D1, R2 e DO não têm região brasileira. É a pergunta que o jurídico responde (seção 6), e muda o custo de ~US$ 14 para ~US$ 37 a 250 por mês.
2. **Quem impõe o isolamento por Empresa.** RLS no banco (C, E) falha fechado e protege contra bug de aplicação; coluna `empresa_id` (A) depende de disciplina e testes; banco ou objeto por Empresa (B, D) torna o vazamento estrutural mas pulveriza migrações e fan-out.
3. **Restauração e eliminação por Empresa.** D1 único restaura só o banco inteiro e de forma destrutiva; B e D restauram por Empresa; no Postgres depende do plano (Neon 7 ou 30 dias, Supabase PITR de US$ 100 por mês).
4. **Limites de tamanho e escrita em S2.** 10 GB por D1 ou por objeto cobre S2 central (4,6 GB) e não cobre o pessimista (12,7 GB) num banco único; o Postgres não tem esse teto.
5. **Latência e operação.** Banco fora do Brasil acrescenta uma viagem intercontinental por consulta sequencial (Inferência); Postgres no Brasil acrescenta uma segunda conta e um custo fixo a operar sem time de infraestrutura.
6. **Domínio definitivo e caminho de DNS.** Worker em domínio próprio exige zona na Cloudflare; para manter o DNS do grupo fora, só Business/Enterprise ou o caminho de hostnames personalizados (Não verificado). Decidir antes da primeira instalação do PWA.

## Fontes

Tipo: P = primária (documentação ou página oficial do fornecedor, texto legal, API oficial); S = secundária. Todas lidas em 06/12/2026, salvo marcação.

| Sn | Fonte | URL | Tipo |
|---|---|---|---|
| S1 | Cloudflare, limites dos Workers | https://developers.cloudflare.com/workers/platform/limits/ | P |
| S2 | Cloudflare, preço dos Workers | https://developers.cloudflare.com/workers/platform/pricing/ | P |
| S3 | Cloudflare, Static Assets | https://developers.cloudflare.com/workers/static-assets/ | P |
| S4 | Cloudflare, Smart Placement | https://developers.cloudflare.com/workers/configuration/smart-placement/ | P |
| S5 | Cloudflare, como os Workers funcionam | https://developers.cloudflare.com/workers/reference/how-workers-works/ | P |
| S6 | Cloudflare Status, locais de rede | https://www.cloudflarestatus.com/locations | P |
| S7 | Cloudflare, Pages | https://developers.cloudflare.com/pages/ | P |
| S8 | Cloudflare, migração de Pages para Workers | https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/ | P |
| S9 | Cloudflare, limites do D1 | https://developers.cloudflare.com/d1/platform/limits/ | P |
| S10 | Cloudflare, preço do D1 | https://developers.cloudflare.com/d1/platform/pricing/ | P |
| S11 | Cloudflare, localização de dados do D1 | https://developers.cloudflare.com/d1/configuration/data-location/ | P |
| S12 | Cloudflare, réplicas de leitura do D1 | https://developers.cloudflare.com/d1/best-practices/read-replication/ | P |
| S13 | Cloudflare, Time Travel do D1 | https://developers.cloudflare.com/d1/reference/time-travel/ | P |
| S14 | Cloudflare, API do D1 no Worker | https://developers.cloudflare.com/d1/worker-api/d1-database/ | P |
| S15 | Cloudflare, D1 primeiros passos | https://developers.cloudflare.com/d1/get-started/ | P |
| S16 | Cloudflare, métricas de cobrança do D1 | https://developers.cloudflare.com/d1/platform/pricing/#billing-metrics | P |
| S17 | Cloudflare, limites dos Durable Objects | https://developers.cloudflare.com/durable-objects/platform/limits/ | P |
| S18 | Cloudflare, preço dos Durable Objects | https://developers.cloudflare.com/durable-objects/platform/pricing/ | P |
| S19 | Cloudflare, localização de dados dos Durable Objects | https://developers.cloudflare.com/durable-objects/reference/data-location/ | P |
| S20 | Cloudflare, API de armazenamento SQLite dos Durable Objects | https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/ | P |
| S21 | Cloudflare, preço do Hyperdrive | https://developers.cloudflare.com/hyperdrive/platform/pricing/ | P |
| S22 | Cloudflare, limites do Hyperdrive | https://developers.cloudflare.com/hyperdrive/platform/limits/ | P |
| S23 | Cloudflare, como o Hyperdrive funciona | https://developers.cloudflare.com/hyperdrive/concepts/how-hyperdrive-works/ | P |
| S24 | Cloudflare, cache de consultas do Hyperdrive | https://developers.cloudflare.com/hyperdrive/concepts/query-caching/ | P |
| S25 | Cloudflare, bancos e recursos suportados pelo Hyperdrive | https://developers.cloudflare.com/hyperdrive/reference/supported-databases-and-features/ | P |
| S26 | Cloudflare, bancos para Workers | https://developers.cloudflare.com/workers/databases/ | P |
| S27 | Cloudflare, changelog (25 entradas até 04/12/2026) | https://developers.cloudflare.com/changelog/ | P |
| S28 | Cloudflare, changelog PlanetScale cobrado na Cloudflare (18/06/2026) | https://developers.cloudflare.com/changelog/post/2026-06-18-planetscale-databases-cloudflare-billing/ | P |
| S29 | Cloudflare, PlanetScale com Hyperdrive | https://developers.cloudflare.com/hyperdrive/planetscale/ | P |
| S30 | Cloudflare, Basin | https://developers.cloudflare.com/basin/ | P |
| S31 | Neon, preços | https://neon.com/pricing | P |
| S32 | Neon, regiões | https://neon.com/docs/introduction/regions | P |
| S33 | Supabase, preços | https://supabase.com/pricing | P |
| S34 | Supabase, regiões | https://supabase.com/docs/guides/platform/regions | P |
| S35 | AWS, lista de preços do RDS em sa-east-1 (publicada em 02/12/2026) | https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRDS/current/sa-east-1/index.json | P |
| S36 | Azure, API pública de preços (Brazil South; PostgreSQL Flexible Server, Blob, banda) | https://prices.azure.com/api/retail/prices | P |
| S37 | AWS, lista de preços do S3 em sa-east-1 (publicada em 29/11/2026) | https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/sa-east-1/index.json | P |
| S38 | AWS, lista de preços de transferência de dados em sa-east-1 | https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSDataTransfer/current/sa-east-1/index.json | P |
| S39 | Cloudflare, preço do R2 | https://developers.cloudflare.com/r2/pricing/ | P |
| S40 | Cloudflare, localização de dados do R2 | https://developers.cloudflare.com/r2/reference/data-location/ | P |
| S41 | Cloudflare, URLs pré-assinadas do R2 | https://developers.cloudflare.com/r2/api/s3/presigned-urls/ | P |
| S42 | Cloudflare, limites do R2 | https://developers.cloudflare.com/r2/platform/limits/ | P |
| S43 | Cloudflare, ciclo de vida de objetos do R2 | https://developers.cloudflare.com/r2/buckets/object-lifecycles/ | P |
| S44 | Cloudflare, classes de armazenamento do R2 | https://developers.cloudflare.com/r2/buckets/storage-classes/ | P |
| S45 | Cloudflare, CORS do R2 | https://developers.cloudflare.com/r2/buckets/cors/ | P |
| S46 | Cloudflare, notificações de eventos do R2 | https://developers.cloudflare.com/r2/buckets/event-notifications/ | P |
| S47 | Cloudflare, compatibilidade com a API S3 do R2 | https://developers.cloudflare.com/r2/api/s3/api/ | P |
| S48 | Cloudflare, API do R2 nos Workers | https://developers.cloudflare.com/r2/api/workers/workers-api-reference/ | P |
| S49 | Cloudflare, buckets públicos do R2 | https://developers.cloudflare.com/r2/buckets/public-buckets/ | P |
| S50 | Cloudflare, Custom Domains dos Workers | https://developers.cloudflare.com/workers/configuration/routing/custom-domains/ | P |
| S51 | Cloudflare, setup parcial (CNAME) | https://developers.cloudflare.com/dns/zone-setups/partial-setup/ | P |
| S52 | Cloudflare, setup de subdomínio | https://developers.cloudflare.com/dns/zone-setups/subdomain-setup/ | P |
| S53 | Cloudflare, workers.dev | https://developers.cloudflare.com/workers/configuration/routing/workers-dev/ | P |
| S54 | Cloudflare, planos do Cloudflare for SaaS | https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/ | P |
| S55 | Cloudflare, Cloudflare for SaaS: começando | https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/getting-started/ | P |
| S56 | Cloudflare, Worker como origem no Cloudflare for SaaS | https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/advanced-settings/worker-as-origin/ | P |
| S57 | Cloudflare, planos de domínio (CDN e rede) | https://www.cloudflare.com/plans/network-cdn.md | P |
| S58 | Cloudflare, Routes dos Workers | https://developers.cloudflare.com/workers/configuration/routing/routes/ | P |
| S59 | Cloudflare, setup completo de DNS | https://developers.cloudflare.com/dns/zone-setups/full-setup/ | P |
| S60 | Cloudflare, Version URLs | https://developers.cloudflare.com/workers/configuration/previews/ | P |
| S61 | Cloudflare, TLDs do Registrar | https://developers.cloudflare.com/registrar/top-level-domains/ | P |
| S62 | Cloudflare, preço das Queues | https://developers.cloudflare.com/queues/platform/pricing/ | P |
| S63 | Cloudflare, limites das Queues | https://developers.cloudflare.com/queues/platform/limits/ | P |
| S64 | Cloudflare, preço dos Workflows | https://developers.cloudflare.com/workflows/reference/pricing/ | P |
| S65 | Cloudflare, preço do KV | https://developers.cloudflare.com/kv/platform/pricing/ | P |
| S66 | Cloudflare, Workers Logs | https://developers.cloudflare.com/workers/observability/logs/workers-logs/ | P |
| S67 | Cloudflare, preço de Observability (desde 01/12/2026) | https://developers.cloudflare.com/observability/pricing/ | P |
| S68 | Cloudflare, Logpush de eventos de Workers | https://developers.cloudflare.com/workers/observability/logs/logpush/ | P |
| S69 | Cloudflare, preço do Images | https://developers.cloudflare.com/images/pricing/ | P |
| S70 | Cloudflare, planos do Turnstile | https://developers.cloudflare.com/turnstile/plans/ | P |
| S71 | Cloudflare, regras de rate limiting | https://developers.cloudflare.com/waf/rate-limiting-rules/ | P |
| S72 | Cloudflare, binding de rate limiting dos Workers | https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/ | P |
| S73 | Cloudflare, Access: preço (só em resultado de busca; páginas não renderizaram) | https://www.cloudflare.com/sase/products/access/ | P (não lida) |
| S74 | Cloudflare, aplicação self-hosted com Access | https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/ | P |
| S75 | Cloudflare, Email Service | https://developers.cloudflare.com/email-service/ | P |
| S76 | Cloudflare, preço do Email Sending | https://developers.cloudflare.com/email-service/platform/pricing/ | P |
| S77 | Cloudflare, notificações disponíveis | https://developers.cloudflare.com/notifications/notification-available/ | P |
| S78 | Cloudflare, limites e preço do Workers Builds | https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/ | P |
| S79 | Cloudflare, Workers Builds | https://developers.cloudflare.com/workers/ci-cd/builds/ | P |
| S80 | Cloudflare, ambientes do Wrangler | https://developers.cloudflare.com/workers/wrangler/environments/ | P |
| S81 | Cloudflare, variáveis de ambiente e segredos | https://developers.cloudflare.com/workers/configuration/environment-variables/ | P |
| S82 | Cloudflare, Web Crypto | https://developers.cloudflare.com/workers/runtime-apis/web-crypto/ | P |
| S83 | Cloudflare, `nodejs_compat` | https://developers.cloudflare.com/workers/runtime-apis/nodejs/ | P |
| S84 | Cloudflare, `node:crypto` | https://developers.cloudflare.com/workers/runtime-apis/nodejs/crypto/ | P |
| S85 | Cloudflare, `node:http` | https://developers.cloudflare.com/workers/runtime-apis/nodejs/http/ | P |
| S86 | Cloudflare, guia do Hono | https://developers.cloudflare.com/workers/framework-guides/web-apps/more-web-frameworks/hono/ | P |
| S87 | Cloudflare, integrações de bancos de terceiros | https://developers.cloudflare.com/workers/databases/third-party-integrations/ | P |
| S88 | workerd, issue sobre limite de iterações do PBKDF2 (só via resultado de busca) | https://github.com/cloudflare/workerd/issues/1346 | S (não lida) |
| S89 | Registro do npm (versões consultadas em 06/12/2026) | https://registry.npmjs.org/ | P |
| S90 | Drizzle, conexão com Cloudflare D1 | https://orm.drizzle.team/docs/connect-cloudflare-d1 | P |
| S91 | Drizzle, Row Level Security | https://orm.drizzle.team/docs/rls | P |
| S92 | Prisma, implantação na Cloudflare | https://www.prisma.io/docs/orm/prisma-client/deployment/edge/deploy-to-cloudflare | P |
| S93 | Prisma, exemplo de extensão de RLS | https://github.com/prisma/prisma-client-extensions/tree/main/row-level-security | P |
| S94 | PostgreSQL 19, Row Security Policies | https://www.postgresql.org/docs/current/ddl-rowsecurity.html | P |
| S95 | PostgreSQL 19, funções `set_config` e `current_setting` | https://www.postgresql.org/docs/current/functions-admin.html | P |
| S96 | OWASP, Password Storage Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html | P |
| S97 | Better Auth, instalação | https://www.better-auth.com/docs/installation | P |
| S98 | Better Auth, bancos de dados | https://www.better-auth.com/docs/concepts/database | P |
| S99 | Lei nº 13.709/2018 (LGPD), Planalto | https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm | P |
| S100 | Resolução CD/ANPD nº 19/2024, gov.br/anpd | https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-19-de-23-de-agosto-de-2024 | P |
| S101 | ANPD, transferência internacional (só resultado de busca; página não lida) | https://www.gov.br/anpd/pt-br/assuntos/assuntos-internacionais/transferencia-internacional-de-dados | P (não lida) |
| S102 | Cloudflare, Data Localization Suite | https://developers.cloudflare.com/data-localization/ | P |
| S103 | Cloudflare, Customer DPA | https://www.cloudflare.com/cloudflare-customer-dpa/ | P |
| S104 | Banco Central do Brasil, PTAX (cotação do dólar em 04/12/2026: venda 5,6934; compra 5,6928) | https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarDia(dataCotacao=@dataCotacao)?@dataCotacao='12-04-2026'&$format=json | P |
| S105 | Fly.io, regiões | https://docs.fly.io/reference/regions | P |
| S106 | Fly.io, Managed Postgres | https://docs.fly.io/mpg | P |
| S107 | Railway, regiões | https://docs.railway.com/reference/regions | P |
| S108 | Render, regiões | https://render.com/docs/regions | P |
| S109 | Oracle, API pública de lista de preços | https://apexapps.oracle.com/pls/apex/cetools/api/v1/products/?currencyCode=USD | P |
| S110 | Backblaze, preços do B2 | https://www.backblaze.com/cloud-storage/pricing | P |
| S111 | Google Cloud Storage, preços (só trecho de resultado de busca; tabela não renderizou) | https://cloud.google.com/storage/pricing | P (não lida) |
