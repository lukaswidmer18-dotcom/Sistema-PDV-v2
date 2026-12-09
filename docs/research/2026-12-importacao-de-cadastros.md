# Importação de cadastros: o que a v1 fazia e o que a plataforma permite (fatos, medições e inferências)

Pesquisa feita em 09/12/2026 para o ticket de decisão "Integração com o sistema comercial e carga inicial dos cadastros" (`.scratch/v2/issues/27-integracao-com-o-sistema-comercial.md`). Só levanta fatos, medições e inferências: **não escolhe nem recomenda** biblioteca, formato de planilha, chave de cadastro, regra de atualização nem política de desfazer; isso é decisão do dono do produto no ticket. Também **não repete** o que já está em `docs/research/2026-12-infra-backend-e-hospedagem.md` (limites gerais e preço da Cloudflare) nem a política do Nominatim do ticket "Escolher o provedor do mapa" (1 pedido por segundo); onde um fato deles é reaproveitado, o texto diz.

Legenda:

- **Fato** [Sn]: li a fonte; Sn aponta para a lista "Fontes" no fim. Para o código da v1, a fonte é o repositório no commit `0db25f9` [S1] e a referência é `arquivo:linha`.
- **Medição minha** [Mn]: rodei eu mesmo, no computador de desenvolvimento, em pasta temporária fora do repositório (seção "Como medi"); **não é produção**.
- **Inferência**: dedução minha a partir de fatos; não está escrita em nenhuma fonte.
- **Não verificado**: não achei fonte, a página não abriu, a fonte não diz, ou só vi em resultado de busca sem ler a página.

Observação de método: li o código da v1 diretamente no clone (nada executado). As páginas de documentação do D1 e do Workers foram lidas no **arquivo-fonte** do repositório de documentação da Cloudflare (sem resumo) e o PDF da GS1 em texto extraído; as demais páginas (Microsoft, OWASP, Drizzle, SQLite, Nominatim, GitHub Advisory, IETF, Stripe) foram lidas por uma ferramenta que as resume, e as citações entre aspas vieram dela; a lista "Fontes" marca cada caso. As buscas e requisições externas usaram só termos técnicos genéricos; nada do repositório da v1 foi enviado a serviço externo. Versões e datas de pacotes vêm do registro do npm em 09/12/2026 [S2].

## Resumo

1. **Importação na v1:** ExcelJS **no servidor**, só `.xlsx`, até 5 MB, sem limite de linhas; PDV reconhecido pelo **Cód. Clifor** (sem código, por nome e endereço, ignorando caixa) e Produto por **nome e marca**; existente é **atualizado**, registro que sumiu do arquivo **não é tocado**; sem conferência antes de gravar, linha por linha, sem transação (`pdvController.ts:229-318`, `productController.ts:171-237`). Colunas de PDV: Cód. Clifor, Clifor (nome), Município, Bairro, Endereço, UF, Status (e canal e rede no leitor). **Não há** Região, Classe, lat/lng, preço nem Produtos vinculados; **não há** importação de Rotas nem de Promotores; a geocodificação não ocorre na importação (item 1.1 a 1.5).
2. **"Desfazer por lote" da v1:** duas colunas (`importBatchId`, `importedAt`) na própria linha, sem tabela de lotes; o lote é carimbado também nos registros **que já existiam e só foram atualizados**, e o desfazer **exclui** (não restaura): PDV é apagado mesmo com Visita (a Visita e a Rota ficam sem PDV, `SetNull`); Produto com histórico de ruptura, preço ou validade fica protegido (item 1.4).
3. **Sistema comercial:** **nada no repositório o nomeia** e não há planilha de exemplo. Indícios: cabeçalhos `Cód. Clifor`, `Clifor`, `Município Clifor`, `Bairro Clifor`, `Endereço Clifor`, `UF Clifor`, `Canal e Atacado`, `PDV_RED`, `PDV UF`, `Cód. Item`, e um comentário que chama o Cód. Clifor de "identificador único de loja no ERP do cliente". Na v1 o cabeçalho "Clifor" sozinho é o **nome** do PDV e "Cód. Clifor" é o código (item 1.6).
4. **Problemas visíveis na v1:** `cellText` converte tudo com `String()` (zeros à esquerda perdidos se o código vier como número; texto rico e valor de erro viram `"[object Object]"` [M1]); cabeçalho do código com acento decomposto ou sem espaço não é reconhecido e a importação segue sem erro; reimportar **reativa** PDV e Produto inativos e apaga o `sku` por vazio; erro de linha vira mensagem genérica sem registro no servidor; 2 consultas por linha (item 1.7).
5. **Bibliotecas:** SheetJS no npm parou em **0.18.5 (24/03/2022)**, afetada por CVE-2023-30533 (corrigido em 0.19.3) e CVE-2024-22363 (corrigido em 0.20.2), e as versões corrigidas só existem na CDN do SheetJS (0.20.3). ExcelJS 4.4.0 (19/10/2023, MIT), `read-excel-file` 9.3.25 (07/12/2026, MIT, só `.xlsx`), PapaParse 5.7.1 e `csv-parse` 7.0.3 (corrige o CVE-2026-85063 em 7.0.2). Tamanho em brotli: `read-excel-file` 14,9 a 17,4 kB; ExcelJS 196,4 kB; SheetJS 101,7 kB (só `read` e `utils`) a 211,8 kB; PapaParse 6,1 kB; `csv-parse` 12,6 kB [M2]. Ler 5.000 linhas levou 51 a 194 ms (depois da primeira chamada) no `workerd` local nas 4 bibliotecas testadas [M4] (seção 2).
6. **Limites do Worker (plano pago):** CPU **30 s** por padrão (até 5 min), **128 MB** por isolate, corpo da requisição **100 MB** (plano Free ou Pro da zona); a documentação manda **processar em fluxo** e usar **Zod 4.5.0 ou mais** (versões antes gastam "substantially more memory per schema"); espera por D1 não conta como CPU [S21] (seção 3).
7. **Limites do D1 para escrita em massa:** **100 parâmetros** por consulta, **100.000 bytes** por instrução, 2 MB por string, **1.000 consultas por invocação** (um `batch()` conta como **uma**; exemplo de 2.000 instruções), **30 s** por chamada de `batch()`; o **máximo de instruções por `batch()` não é declarado**. O `batch()` é **uma transação**: se uma instrução falha, nenhuma mudança vale; `BEGIN` e `COMMIT` são recusados. `ON CONFLICT` e `RETURNING` aparecem nos exemplos do D1 (só `DO NOTHING`) e funcionaram no D1 local com `DO UPDATE`; um único parâmetro JSON com `json_each()` carrega a lista inteira (limite de 2 MB). O Drizzle tem `onConflictDoUpdate` e `db.batch` para D1, mas **não divide `insert` em pedaços**: a issue #2479 segue aberta [S26] (seção 4).
8. **Custo em linhas escritas (conta, não medida em produção):** plano pago inclui **50 milhões por mês** e cobra **US$ 1,00 por milhão** depois; índice soma uma linha escrita por inserção. Numa tabela de teste com 2 índices, 5.000 linhas deram **15.000** linhas escritas [M6]; importar e desfazer fica em **20.000 a 30.000** (0,04 % a 0,06 % da franquia; US$ 0,02 a 0,03 se fosse cobrado) (item 4.4).
9. **Pedaços, reenvio e lote:** a Cloudflare **não prescreve** tamanho de pedaço; o padrão de reenvio do D1 é uma coluna `idempotency_key UNIQUE` com `INSERT ... ON CONFLICT DO NOTHING` e `SELECT` no mesmo `batch()`; o D1 **pode gravar depois de um tempo esgotado**, e a API REST do D1 não aceita `Idempotency-Key`; o rascunho do IETF (revisão 09) pede 422 para chave igual com carga diferente e 409 para pedido em andamento. O `meta.changes` do upsert vale o mesmo para criar e atualizar [M6]. O **Time Travel** restaura o banco **inteiro** e é destrutivo (30 dias no plano pago) (seção 5).
10. **Injeção de fórmula:** a OWASP lista `=`, `+`, `-`, `@`, tabulação, retorno de carro, quebra de linha (e variantes de largura total) e dá três mitigações (bloquear o caractere inicial, prefixar com aspa simples e aspas, prefixar com tabulação), todas com ressalvas, e diz que **não há estratégia universal**. No Excel testado, `=1+1` num CSV aberto **virou fórmula**; latitude e longitude negativas como **texto** (`-24,9001`) casariam a regra de prefixo (PapaParse `escapeFormulae` as alterou) [M10][M11] (seção 6).
11. **Excel em português [M11]:** separador `;`, decimal `,`, milhar `.`; `CSV (Delimitado por vírgulas)` grava **Windows-1252 sem BOM**, `CSV UTF-8` grava **com BOM**; UTF-8 **sem BOM** abre corrompido; CSV com vírgula cai numa coluna só; `000123` abre como **123**; EAN de 13 dígitos como número exporta `7,89123E+12`, como texto mantém os 13 dígitos; a data `09/12/2026` é lida como 9 de dezembro. O ExcelJS devolve data à meia-noite UTC, que no Brasil (UTC-3) mostra o dia **anterior** [M1] (seção 7).
12. **EAN/GTIN (GS1, Release 26.0):** comprimentos **8, 12, 13 e 14**; dígito verificador por pesos 3 e 1 alternados (3 ao lado do dígito), complemento ao múltiplo de dez; GTIN de 8, 12 e 13 dígitos pode ser guardado com zeros à esquerda até 14 (a especificação exige consistência no campo), e os zeros de um GTIN-12 "must be preserved"; todo identificador GS1 é **texto** (seção 8).
13. **Geocodificação de endereço brasileiro:** **nenhum fato novo** em fonte primária sobre CEP ou abreviações; a documentação do Nominatim não trata do assunto e a página de convenções do OSM só fala do número da porta (seção 9).
14. **Não verificado (principais):** qual é o sistema comercial e o que ele exporta; CPU, memória e tempo reais em produção (só medição local); limite de instruções por `batch()`; contagem de linhas escritas de produção para exclusão e upsert; se a franquia de 50 milhões é por conta ou por banco; Excel fora desta configuração; Queues e Workflows. Lista completa na seção "Lacunas".

## 1. O código de importação da v1 (PDVs e Produtos por Excel)

**Pergunta:** como a v1 importa PDVs e Produtos por Excel (biblioteca, onde lê, colunas, chave, atualização, validação, mensagens, "desfazer por lote"), se importa Rotas, Promotores ou Regiões, se geocodifica na importação, que pista deixa do sistema comercial e que problemas se veem no código.

Clonei o repositório (raso) em pasta do rascunho e li os arquivos; **não executei nada de lá** nem instalei os pacotes dele [S1]. O clone está no commit `0db25f9` (14/09/2026), com 196 arquivos versionados. Onde digo "rodei", usei uma reescrita minha, à mão, da lógica lida, e uma instalação separada do ExcelJS (seção "Como medi").

### 1.1 Biblioteca, onde o arquivo é lido, colunas, tipos e limites

- **Fato [S1]:** a biblioteca é o **ExcelJS** `^4.4.0` (`backend/package.json:21`; versão travada 4.4.0 em `backend/package-lock.json`). O arquivo sobe por `multer` com `memoryStorage` e é lido **no servidor** (`backend/src/utils/pdvImport.ts:81-87` e `backend/src/utils/productImport.ts:80-89`: `workbook.xlsx.load(buffer)`). O navegador só envia o arquivo (`frontend/src/pages/admin/PDVsPage.tsx:488-505`, `frontend/src/pages/admin/ProductsPage.tsx:272-292`). Aceita só `.xlsx` (filtro pela extensão do nome, `backend/src/middleware/upload.ts:37-44`; `accept=".xlsx"` no campo, `PDVsPage.tsx:533`). **CSV não é aceito.**
- **Fato [S1]:** limite de tamanho: **5 MB** (`upload.ts:46-50`). **Não há limite de linhas** no código; o modelo traz lista suspensa de Status só até a linha 500 (PDVs, `pdvImport.ts:58-64`) e 200 (Produtos, `productImport.ts:47-53`), o que não limita a leitura.
- **Fato [S1]:** a planilha lida é a aba chamada "PDVs" (ou "Produtos"), e, se não existir, a **primeira aba** (`pdvImport.ts:87`; `productImport.ts:89`). O cabeçalho é a linha 1; a ordem das colunas não importa, porque cada coluna é achada pelo texto do cabeçalho (`pdvImport.ts:92-117`; `productImport.ts:94-103`).
- **Fato [S1]:** colunas aceitas de **PDV** (cabeçalho comparado depois de `trim` e minúsculas, `pdvImport.ts:70-72`):

| Campo | Cabeçalhos aceitos | Obrigatório |
|---|---|---|
| nome do PDV | `Clifor`, `Nome PDV`, `Nome` (`:96`) | **sim** (só esta coluna é checada; sem ela o arquivo todo é recusado, `:119-124`) |
| código do PDV | `Cód. Clifor`, `Cod. Clifor`, `Código Clifor`, `Codigo Clifor`, `Cód Clifor`, `Cod Clifor` (`:97-101`) | não |
| canal | `Canal e Atacado`, `Canal` (`:102`) | não |
| rede | `PDV_RED`, `PDV RED`, `Rede` (`:103`) | não |
| cidade | `Município Clifor`, `Municipio Clifor`, `Cidade Clifor`, `Cidade PDV`, `Município`, `Municipio`, `Cidade` (`:104-108`) | não |
| bairro | `Bairro Clifor`, `Bairro` (`:109`) | não |
| endereço | `Endereço Clifor`, `Endereco Clifor`, `Endereço PDV`, `Endereco PDV`, `Endereço`, `Endereco` (`:110-114`) | não |
| UF | `UF Clifor`, `PDV UF`, `UF`, `Estado` (`:115`) | não |
| status | `Status` (`:116`) | não |

  O modelo para baixar traz só 7 colunas, na ordem `Cód. Clifor`, `Clifor`, `Município Clifor`, `Bairro Clifor`, `Endereço Clifor`, `UF Clifor`, `Status` (`pdvImport.ts:4` e `:38-46`); canal e rede são aceitos pelo leitor, mas não aparecem no modelo. **Não há** colunas de Região, Classe, latitude, longitude, preço nem Produtos vinculados.
- **Fato [S1]:** colunas aceitas de **Produto** (`productImport.ts:5`, `:94-103`): `Item` ou `SKU` (nome; obrigatório), `Marca`, `Cód. Item` / `Cod. Item` / `Código` / `Codigo` (campo `sku`), `PDVs` (nomes de PDV separados por vírgula) e `Status`. Note que o cabeçalho `SKU` é lido como **nome** e `Código` como `sku` (`:98` e `:100`).
- **Fato [S1]:** **normalização de cabeçalho:** só `String(valor).trim().toLowerCase()` (`pdvImport.ts:70-72`; igual em `productImport.ts:69-71`). **Não remove acento**; por isso o código lista as variantes com e sem acento uma a uma. **Medição minha [M1]:** `Cód. Clifor` escrito com o acento decomposto (Unicode NFD, como alguns exportadores geram), `Cód.Clifor` (sem espaço) e `Cód.` + espaço inseparável **não casam** com a lista; `COD. CLIFOR` casa. **Inferência:** se a coluna do código não for reconhecida, a importação segue sem erro e sem código (o arquivo só é recusado quando falta a coluna do nome, `:119`), e cai na chave por nome e endereço (item 1.2).
- **Fato [S1]:** **tipos:** toda célula vira texto por `cellText` (`pdvImport.ts:74-79`): `String(valor).trim()`, com tratamento de objeto que tem `text` (hiperlink) ou `result` (fórmula). Não há coluna numérica em PDV nem em Produto (não importa lat/lng nem preço).
- **Fato [S1]:** respostas: o PDV não-lido por falta de cabeçalho devolve `row: 1` com "Cabeçalho não reconhecido. Use uma planilha com as colunas: ..." (`pdvImport.ts:119-124`); arquivo ilegível devolve 400 "Não foi possível ler o arquivo. Confirme que é um .xlsx válido." (`pdvController.ts:235-241`).

### 1.2 Chave de reconhecimento e o que acontece com existente, duplicado e sumido

- **Fato [S1]:** **PDV:** se a linha tem Cód. Clifor, procura o primeiro PDV com **o mesmo `cliforCode`** (igualdade exata, sem ignorar caixa); se não tem, procura **nome e endereço iguais, ignorando caixa** (`pdvController.ts:254-261`). O comentário explica: o Clifor é "o identificador único de loja no ERP do cliente" e várias lojas da mesma rede podem ter nome e endereço iguais ou vazios (`:251-253`). **No banco o `cliforCode` não é único**: é `String @default("")` sem `@@unique` (`schema.prisma:47`, `:44-69`); a busca é `findFirst`.
- **Fato [S1]:** **Produto:** procura nome **e** marca iguais, ignorando caixa (`productController.ts:195-200`). O `sku` (Cód. Item) não entra na chave.
- **Fato [S1]:** **existente é atualizado:**
  - PDV (`pdvController.ts:263-282`): cód. Clifor, endereço, bairro, cidade, UF, canal e rede só mudam quando a linha traz valor (`fillIfBlank`, `:16-18`); `name` **não é atualizado** de propósito (`:264-267`: pode ter sido corrigido à mão); `active` é **sempre** substituído pelo da planilha, e a leitura dá `true` quando a coluna Status falta ou está vazia (`pdvController.ts:277`; `pdvImport.ts:155-160`); latitude, longitude e raio não são tocados.
  - Produto (`productController.ts:202-213`): `sku` e `active` são sempre substituídos (**inclusive por vazio**: `sku: row.sku`, `:206`), e os PDVs da planilha são **acrescentados** (`connect`, `:208`), nunca retirados.
  - **Novo** é criado (`pdvController.ts:285-300`; `productController.ts:215-226`); o PDV novo ganha raio de 150 m (`pdvController.ts:9`, `:296`).
- **Fato [S1]:** **duplicado dentro do arquivo:** não há deduplicação; as linhas são processadas uma a uma (`pdvController.ts:249-306`). **Inferência (leitura do código):** a segunda linha com o mesmo Clifor acha o PDV que a primeira acabou de criar e o atualiza (e conta como "atualizado"), com as regras de `fillIfBlank`; os contadores "criados" e "atualizados" somam linhas, não registros distintos. Não há aviso de duplicidade. **Não rodei** isso (exigiria executar o código da v1).
- **Fato [S1]:** **registro que sumiu do arquivo:** nenhum caminho do código o toca; o laço só percorre as linhas do arquivo (`pdvController.ts:249`; `productController.ts:193`). Não desativa nem apaga.
- **Fato [S1]:** PDV por nome em Produto: o nome do PDV na coluna `PDVs` é procurado entre os PDVs **ativos** (`productController.ts:177`), em minúsculas, num mapa por nome (`productImport.ts:112`, `:144`); dois PDVs com o mesmo nome se fundem no mapa (o último vence); nome que não casa vira **aviso** "PDV ... não encontrado, ignorado." e o Produto é gravado mesmo assim (`productImport.ts:141-147`). A célula é separada por vírgula (`:142`).

### 1.3 Validação, mensagens e gravação

- **Fato [S1]:** a validação é **por linha**, com lista de mensagens `{ row, type: 'error' | 'warning', text }` (`pdvImport.ts:10-14`). Erros: "Clifor é obrigatório." quando falta a coluna do **nome** (`pdvImport.ts:145-148`; o texto chama de "Clifor" o campo que é o nome, enquanto "Cód. Clifor" é o código), "Item é obrigatório." (`productImport.ts:129-132`). Avisos: UF fora das 27 siglas ("salva do jeito que veio", `pdvImport.ts:150-153`), Status que não é Ativo nem Inativo ("considerado Ativo", `pdvImport.ts:155-160`; `productImport.ts:134-139`) e PDV não encontrado (acima). Linha totalmente vazia é pulada em silêncio (`pdvImport.ts:142-143`).
- **Fato [S1]:** **grava só as linhas válidas, uma a uma, sem transação**: para cada linha, uma busca e uma gravação em sequência, com `try/catch` por linha (`pdvController.ts:249-306`; `productController.ts:193-231`). Não há "tudo ou nada". Se a gravação de uma linha falha, o erro vira a mensagem genérica "Erro ao salvar essa linha. Tente novamente." (`pdvController.ts:303-305`), **sem registrar a exceção** (o `catch` não loga) e sem dizer o motivo.
- **Fato [S1]:** a resposta é sempre `success: true` com `totalRows` (**só as linhas válidas**, `pdvController.ts:311`, e a tela chama de "Linhas lidas"), `created`, `updated`, `messages` e, no PDV, uma nota dizendo que coordenadas não são calculadas no import em massa "(evita estourar o tempo do servidor)" e que PDVs novos entram com raio de 150 m "Sem área" (`pdvController.ts:308-317`). A tela mostra "Importação concluída" com erros e avisos em listas de altura limitada (`frontend/src/components/ui/ImportResultModal.tsx:26`, `:50-66`).
- **Fato [S1]:** **não há conferência antes de gravar**: o arquivo vai ao servidor e já grava; não existe pré-visualização nem simulação (`PDVsPage.tsx:488-505`). **Não há andamento**: a requisição fica aberta até o fim.
- **Fato [S1]:** na tela de PDVs o envio tem `try/finally` **sem `catch`** (`PDVsPage.tsx:493-504`): erro de envio (arquivo grande demais, extensão errada, 400) não gera mensagem; a tela de Produtos tem `catch` e mostra o erro (`ProductsPage.tsx:287-289`). **Inferência:** erro de `multer` (tamanho, extensão) chega ao tratador de erros do `server.ts` com status 500 e a mensagem em inglês do `multer` no caso do tamanho (`server.ts:22-28`); não testei.

### 1.4 "Desfazer por lote"

- **Fato [S1]:** **modelo de dados:** duas colunas em cada tabela, `importBatchId` (texto, UUID gerado a cada importação, `pdvController.ts:246`) e `importedAt` (data), mais um índice em `importBatchId`; **não existe tabela de lotes** (`schema.prisma:58-59`, `:67`, `:77-78`, `:87`; migração `20260825120000_add_import_batch_tracking/migration.sql:1-9`). A lista de lotes é um `groupBy importBatchId` com contagem e a maior data (`pdvController.ts:188-205`; `productController.ts:118-135`). A tela se chama "Excluir importados" (`PDVsPage.tsx:534-536`) e avisa que só aparecem importações em massa, "cadastros manuais não entram nessa lista" (`ImportBatchesModal.tsx:77-79`).
- **Fato [S1]:** **o que o "desfazer" faz é excluir, não restaurar:** `deleteMany where importBatchId = lote` para PDV (`pdvController.ts:207-220`) e, para Produto, `deleteMany` dos que não têm histórico (`productController.ts:137-156`). A confirmação diz "excluir permanentemente ... Essa ação não pode ser desfeita" (`ImportBatchesModal.tsx:117`). Nenhum valor anterior é guardado.
- **Fato [S1]:** **o lote é carimbado também nos registros que já existiam e só foram atualizados** (`pdvController.ts:279-280`; `productController.ts:209-210`), sobrescrevendo o lote anterior. **Inferência (leitura do código):** desfazer um lote apaga os PDVs e Produtos que **existiam antes** (cadastrados à mão ou por importação anterior) e foram apenas atualizados por ele; e a importação anterior deixa de alcançá-los. Não rodei.
- **Fato [S1]:** **limites do desfazer em PDV:** não é bloqueado por uso. Visita e Rota apontam para o PDV com `onDelete: SetNull` (`schema.prisma:128` e `:224-225`), então apagar o PDV **desvincula** as Visitas e Rotas, que continuam existindo sem PDV; o código conta quantas foram afetadas e a tela avisa depois (`pdvController.ts:210-219`; `PDVsPage.tsx:507-511`). **Em Produto:** é bloqueado por histórico de ruptura, de preço ou de validade (o mesmo critério da exclusão individual, `productController.ts:100-111` e `:142-151`); os protegidos ficam e a tela informa "ficaram protegidos" (`ProductsPage.tsx:294-300`).
- **Fato [S1]:** não há prazo para desfazer nem limite por idade do lote.

### 1.5 Rotas, Promotores, Regiões e geocodificação

- **Fato [S1]:** **não há importação em lote de Rotas nem de Promotores.** Rota entra uma a uma por `POST /routes` (`routeController.ts:39-81`: promotor, PDV e data `AAAA-MM-DD`; PDV precisa estar ativo; 409 se o PDV já está na Rota daquele dia; a ordem é a contagem do dia) e usuário por `createUser` (`userController.ts:28-62`: nome, e-mail e **senha** vêm no corpo; a senha vai para `bcrypt`). As rotas registradas no `routes/index.ts` com `import` são só as de PDV e Produto (`routes/index.ts:53-57` e `:65-69`).
- **Fato [S1]:** **a v1 não tem Região** (nenhuma ocorrência de região, `region` ou zona em `backend/src`, `schema.prisma` ou `frontend/src`).
- **Fato [S1]:** **geocodificação:** não ocorre na importação (nota em `pdvController.ts:315`); ocorre ao criar e ao editar um PDV (`pdvController.ts:66` e `:115-153`) por `geocodeAddress` (`utils/geocoding.ts:53-68`): pedido `?format=json&limit=1&q=<endereço, cidade, UF, Brasil>` ao Nominatim público (`:12`, `:32`, `:58`), com `User-Agent` fixo (`:36`), **sem fila nem espera entre pedidos**, e, se não acha, repete sem o número da porta e marca o resultado como aproximado (`stripHouseNumber`, `:19-27`, `:62-67`). Erro de rede vira "não achou" (`:48-50`).

### 1.6 Pistas do sistema comercial

**Não achei nada que nomeie o sistema comercial.** Busquei em todo o repositório (código, migrações, schema, seed, `.env.example`, `docker-compose.yml`, `INICIAR.bat`, `.claude/settings.local.json`) por `erp`, `clifor`, `cnpj`, `razão social` e nomes de ERP comuns (TOTVS, Protheus, Winthor, Sankhya, SAP, Senior): **não há** README, planilha de exemplo (`.xlsx`, `.xls`, `.csv`), nem documentação no repositório, e o `seed.ts` cria dois PDVs de exemplo sem Clifor (`seed.ts`, PDVs "Supermercado Central" e "Mercado Bom Preço"). O que há, e que é indício e não prova:

- A única menção a "ERP" é o comentário que diz que o Cód. Clifor é "o identificador único de loja no ERP do cliente" (`pdvController.ts:251-253`).
- Os **cabeçalhos** do modelo e os apelidos aceitos parecem nomes de colunas de um relatório externo e não palavras do aplicativo: `Cód. Clifor`, `Clifor`, `Município Clifor`, `Bairro Clifor`, `Endereço Clifor`, `UF Clifor`, `Status` (`pdvImport.ts:4`); `Canal e Atacado`, `PDV_RED`, `PDV UF` (`pdvImport.ts:102-103`, `:115`); no Produto, `Item`, `Marca`, `Cód. Item` (`productImport.ts:5`). **Inferência:** a planilha que o Admin da v1 usava veio de uma exportação do sistema comercial com esses nomes; não há como confirmar sem o arquivo.
- **Na v1, "Clifor" sozinho é o nome do PDV** e "Cód. Clifor" é o código (a tela de cadastro rotula o nome como "Clifor *" e o código como "Cód. Clifor", `PDVsPage.tsx:241-245`). O glossário da v2 define Clifor como o código do PDV. **Inferência:** se a exportação do sistema comercial usa o mesmo cabeçalho "Clifor" para o nome, a coluna do código teria outro título ("Cód. Clifor").
- Exemplos nos modelos (valores omitidos aqui de propósito, porque o repositório da v2 não leva dado real da Empresa): um código de 5 dígitos, um nome de PDV com a palavra "EXEMPLO", uma cidade e uma UF (`pdvImport.ts:48-56`); um produto congelado com a marca do grupo (`productImport.ts:39-45`). O código de exemplo é gravado como texto no arquivo gerado (`pdvImport.ts:49`).
- O formulário público de Degustação pede o `clifor` digitado pelo Vendedor (`degustacaoController.ts:14-19`; migração `20260716140000_add_clifor_to_degustacao`).
- O arquivo `.claude/settings.local.json` está **versionado** no repositório público (configuração local de uma máquina de desenvolvimento, com comandos de teste e caminhos locais); não tem informação sobre o sistema comercial. **Registro de higiene, sem juízo:** não repito o conteúdo aqui.

### 1.7 Problemas visíveis no código de importação

Fatos de leitura do código [S1], salvo onde marco medição:

1. **Zeros à esquerda:** `cellText` converte qualquer valor com `String(valor)` (`pdvImport.ts:74-79`). Se a célula do código foi gravada como texto, o zero fica; se foi digitada como número, o zero já se perdeu no Excel e o código converte o número sem zero. O modelo gerado grava o código de exemplo como texto (`pdvImport.ts:49`), mas **não formata a coluna como texto** nas linhas em branco (`:38-46`), então o código digitado numa linha nova vira número. **Medição minha [M3]:** célula numérica com formato `000000` volta do ExcelJS como o número 1, e `String(1)` dá `"1"`; o mesmo arquivo com a célula de texto volta `"000001"`. Não há aviso de código curto.
2. **Célula de texto formatado e de erro:** **Medição minha [M1]** (reescrita à mão de `cellText`, não o arquivo da v1): texto rico (`richText`, quando parte da célula tem negrito, por exemplo) vira `"[object Object]"`; valor de erro de fórmula (`#N/A`) também; célula de data vira o texto longo `Tue Dec 08 2026 21:00:00 GMT-0300` para uma data gravada como 09/12/2026 à meia-noite UTC. Hiperlink, fórmula com resultado, texto e número se comportam bem.
3. **Chave sem unicidade e com fallback frágil:** `cliforCode` não é único no banco (`schema.prisma:47`); duas lojas com nome igual e endereço vazio, sem código, se fundem em uma (`pdvController.ts:254-261`, como o próprio comentário admite).
4. **Atualização que reativa:** `active: row.active` com padrão `true` reativa PDV que o Admin desativou, quando a planilha não traz a coluna Status ou a traz vazia (`pdvController.ts:277`; `pdvImport.ts:155`). Idem Produto (`productController.ts:206-207`).
5. **`sku` apagado por vazio** na reimportação de Produto (`productController.ts:206`), ao contrário dos campos do PDV, que usam `fillIfBlank`.
6. **Desfazer que apaga o que já existia** (item 1.4).
7. **Erro de uma linha não derruba o lote**, mas **some**: mensagem genérica e nenhum registro no servidor (`pdvController.ts:303-305`); a resposta é `success: true` mesmo se todas as linhas falharem (`:308-317`).
8. **Duas consultas por linha, em série** (`findFirst` e `create`/`update`): 5.000 linhas são cerca de 10.000 idas ao banco. **Inferência:** no D1 isso estouraria o limite de 1.000 consultas por invocação (seção 4); o próprio código removeu a geocodificação do import "para não estourar o tempo do servidor" (`pdvController.ts:315`).
9. **Cabeçalho do código não reconhecido não é erro** (item 1.1) e cai na chave por nome e endereço.
10. **Fuso:** a importação de PDV e Produto não tem coluna de data; só grava `importedAt = new Date()` no horário do servidor (`pdvController.ts:247`). O problema de fuso aparece para colunas de data (seção 7) e a v1 não tinha importação de Rotas.
11. **Sem tratamento de nome de PDV com vírgula** na coluna `PDVs` do Produto: a célula é dividida por vírgula (`productImport.ts:142`), então um PDV cujo nome tem vírgula nunca casa.

**Lacunas desta seção:** não executei a v1, então os comportamentos "duplicado no arquivo", "desfazer apaga o que já existia" e "erro do `multer` com status 500" são leitura de código, não observação; não vi arquivo real do sistema comercial; o histórico do Git está raso (um commit), então não sei desde quando cada regra existe.

## 2. Bibliotecas de planilha e de CSV

**Pergunta:** que bibliotecas leem Excel (`.xlsx`) e CSV no navegador e/ou em Workers, e qual é a situação de cada uma (pacote no npm, licença, tamanho, manutenção, vulnerabilidades conhecidas e versão que corrige).

Versões, datas e licenças vêm do registro do npm em 09/12/2026 [S2]; avisos de segurança vêm da base OSV, conferidos nas páginas do GitHub Advisory Database quando aparecem como "Fato" [S4][S5][S6][S7]; tamanhos e tempos são **medição minha** em computador de desenvolvimento (M2, M3, M4; "Como medi"); a saída do `npm audit` é M9.

### 2.1 Quadro comparativo

| | SheetJS (`xlsx`) | ExcelJS | `read-excel-file` | PapaParse | `csv-parse` |
|---|---|---|---|---|---|
| Lê | muitos formatos de planilha; README: "almost any complex spreadsheet" [S9] | XLSX e CSV (README: "to XLSX and JSON") [S9] | só `.xlsx` (README: "Read `.xlsx` files in a browser or Node.js") [S9] | CSV (texto) | CSV (texto) |
| `latest` no npm [S2] | **0.18.5, de 24/03/2022**; distribuição própria na CDN: 0.20.3 | 4.4.0, de 19/10/2023 (existe `4.4.1-prerelease.0` de 20/12/2024) | 9.3.25, de 07/12/2026 | 5.7.1, de 11/11/2026 | 7.0.3, de 25/09/2026 |
| Licença [S2] | Apache-2.0 | MIT | MIT | MIT | MIT |
| Tamanho minificado / gzip / brotli [M2] | 0.20.3, pacote só com `read` e `utils`: 362,1 / 121,4 / 101,7 kB; arquivo `xlsx.full.min.js`: 929,6 / 327,2 / 211,8 kB (0.18.5: 861,1 / 308,4 / 196,3 kB); `xlsx.mini.min.js`: 273,0 / 84,6 / 72,7 kB | `dist/exceljs.min.js` (campo `browser` do pacote): 925,5 / 250,1 / 196,4 kB | `/browser`: 68,4 / 19,9 / 17,4 kB; `/universal-single-thread`: 61,2 / 17,1 / 14,9 kB; `/universal`: 64,4 / 18,3 / 16,0 kB | `papaparse.min.js`: 18,6 / 6,7 / 6,1 kB | `browser/esm/sync`: 50,8 / 13,9 / 12,6 kB |
| Roda em Worker (teste local) [M4] | sim (0.20.3) | sim (bundle do navegador, com `nodejs_compat`) | sim (`/universal-single-thread`) | sim | não testei (só Node) |
| Aviso de segurança conhecido [S7] | CVE-2023-30533 (prototype pollution ao ler arquivo preparado; corrigido em 0.19.3) e CVE-2024-22363 (ReDoS; corrigido em 0.20.2); **as duas versões corrigidas só existem na CDN do SheetJS**, não no npm | CVE-2018-16459 (XSS, corrigido em 1.6.0; antigo); o `npm audit` marca o 4.4.0 por dependências (M9) | nenhum na base OSV | CVE-2020-36649 (ReDoS, corrigido em 5.2.0) | CVE-2019-17592 (ReDoS, corrigido em 4.4.6) e CVE-2026-85063 (corrigido em 7.0.2) |

### 2.2 SheetJS: npm contra distribuição própria

- **Fato [S3]:** a documentação do SheetJS diz que o registro do npm "is out of date", que a versão mais nova lá é a 0.18.5 e que a **CDN do SheetJS é "the authoritative source"**; o comando de instalação mostrado é `npm i --save https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`, e quem já tem o pacote deve antes rodar `npm rm --save xlsx`. A página diz também que o aviso de prototype pollution do Snyk contra o `xlsx` é um falso positivo para a versão 0.19.3 ou mais ("a bug in the Snyk tooling").
- **Fato [S4]:** CVE-2023-30533 (GHSA-4r6h-8v6p-xvw6), "Prototype Pollution in sheetJS", gravidade alta (CVSS 7,8), versões abaixo da 0.19.3, "when reading specially crafted files"; exportar não é afetado; publicado em 24/04/2023. O aviso lista "Patched versions: None", porque o npm não é atualizado; diz que a 0.19.3 sai da CDN.
- **Fato [S5]:** CVE-2024-22363 (GHSA-5pgg-2g8v-p4x9), ReDoS, gravidade alta (CVSS 7,5, só disponibilidade), versões abaixo da 0.20.2; publicado em 05/04/2024; correção pela CDN. **Fato [S8]:** o CHANGELOG do pacote 0.20.3 diz, na 0.20.2, "Reworked parsing methods to avoid slow regexes (CVE-2024-22363)".
- **Fato [S2][S7]:** o `npm install xlsx` entrega a 0.18.5, que está dentro das duas faixas afetadas. **Medição minha [M9]:** o `npm audit` de 09/12/2026 marca o `xlsx@0.18.5` com as duas, como "high".
- **Fato [S9]:** licença Apache-2.0 no `package.json` do tarball 0.20.3 (repositório em `git.sheetjs.com`). **Fato [S10]:** o espelho no GitHub (`SheetJS/sheetjs`) não está arquivado; o último envio foi em 18/04/2024. **Não verificado:** a data de lançamento da 0.20.3 (a CDN não devolve `Last-Modified` e a página de listagem não mostra datas).
- **Medição minha [M2]:** o mesmo código `read` + `utils` pesa 362,1 kB minificado com o `esbuild`, contra 929,6 kB do arquivo `xlsx.full.min.js`.

### 2.3 ExcelJS

- **Fato [S2][S10]:** última versão no `latest`, 4.4.0 (19/10/2023); a tag `prerelease` aponta para 4.4.1-prerelease.0 (20/12/2024). No GitHub (09/12/2026): repositório não arquivado, 837 issues abertas, `pushed_at` de 21/01/2025, último commit na ramificação padrão de 12/01/2024.
- **Fato [S9]:** o README diz que o pacote publica "two browserified bundles" em `dist/`; o `package.json` aponta `browser` para `./dist/exceljs.min.js` (medido em M2: 925,5 kB minificado, 250,1 kB gzip). A v1 usa ExcelJS no servidor (item 1.1).
- **Fato [S7][M9]:** a base OSV lista só CVE-2018-16459 (XSS, corrigido em 1.6.0). O `npm audit` de 09/12/2026 marca o `exceljs@4.4.0` como "high" **por dependências transitivas**: `unzipper` (aviso "Zip Slip", faixa até 0.12.3, "high"), `archiver` e `glob` (moderado) e `uuid` abaixo de 11.1.1 (moderado). O `package.json` do ExcelJS pede `unzipper ^0.10.11`, `uuid ^8.3.0` e `archiver ^5.0.0` [S2]. **Não avaliei** se o caminho de leitura de um `.xlsx` em memória toca o código afetado; é só o resultado da auditoria.

### 2.4 `read-excel-file` e leitores de CSV

- **Fato [S2][S9]:** `read-excel-file` 9.3.25 (07/12/2026), MIT, só `.xlsx`; caminhos de importação `browser` (usa Web Workers, segundo o README), `node`, `universal`, `universal-single-thread` e `web-worker`; dependências `saxen`, `fflate`, `worker-f`, `unzipper-esm`. O README traz notas de migração com mudanças que quebram a API (função padrão renomeada para `readSheet`, `schema` separado em `parseData()` e depois devolvido a `readSheet()` na série 9). **Não verificado:** a atividade do repositório (fica no GitLab, que não consultei).
- **Fato [S2][S7]:** PapaParse 5.7.1 (11/11/2026), MIT; GitHub com último envio em 12/11/2026 e 235 issues abertas [S10]; CVE-2020-36649 (ReDoS) corrigido em 5.2.0. `csv-parse` 7.0.3 (25/09/2026), MIT, do projeto `node-csv`; último envio em 07/12/2026, 92 issues abertas [S10].
- **Fato [S6]:** CVE-2026-85063 (GHSA-8cw4-87c7-c6xx), "node-csv: Prototype replacement still reachable via columns path", gravidade moderada (CVSS v4 6,9), faixa abaixo de 7.0.2, corrigido em 7.0.2: com `columns: true` **e** `group_columns_by_name: true`, um cabeçalho `__proto__` duplicado troca o protótipo do registro; contorno do aviso: desligar as duas opções; publicado em 02/08/2026.
- **Medição minha [M5]:** com o texto lido por `TextDecoder`, o PapaParse detectou sozinho o `;` como delimitador no arquivo de teste e tirou o BOM; o `csv-parse` precisou de `delimiter: ';'` e de `bom: true` (sem `bom: true`, o primeiro caractere do cabeçalho ficou `U+FEFF`). Não testei detecção automática de delimitador no `csv-parse`.

### 2.5 Tempo e memória para ler 5.000 linhas (medição local, não é produção)

Arquivo de teste de 5.000 linhas e 9 colunas (252 kB como `.xlsx`; 525 kB como CSV) [M3][M4]:

| Biblioteca | Primeira leitura (Node) | Leituras seguintes, mediana (Node) | Pico de memória do processo (Node) | 20.000 linhas, mediana (Node) | Dentro do `workerd` local, 1ª / seguintes |
|---|---|---|---|---|---|
| `read-excel-file` 9.3.25 | 332 ms | 82 ms | 123 MB | 343 ms (pico 207 MB) | 305 ms / 51 a 95 ms |
| ExcelJS 4.4.0 | 1.128 ms | 164 ms | 261 MB | 571 ms (pico 286 MB) | 541 ms / 76 a 104 ms |
| SheetJS 0.20.3 | 315 ms | 194 ms | 164 MB | 948 ms (pico 406 MB) | 360 ms / 122 a 194 ms |
| SheetJS 0.18.5 (npm) | 439 ms | 166 ms | 214 MB | não medi | não medi |
| PapaParse (CSV `;`) | 20 ms | 8 ms | 62 MB | não medi | 94 ms / 8 a 28 ms |
| `csv-parse` (CSV `;`) | 42 ms | 19 a 26 ms | 57 MB | não medi | não testei |

O processo do Node parte de 35 MB de memória residente; o pico inclui o buffer do arquivo e a biblioteca. **Consequência (Inferência):** com os limites da seção 3 (CPU de 30 s por padrão no plano pago e 128 MB por isolate), a leitura de 5.000 linhas não chega perto do limite de CPU nas medições locais; a memória é a medida menos comparável, porque o Node tem coleta de lixo e carga de módulos diferentes do isolate do Worker. **Não medi** memória nem CPU dentro do Worker de produção.

**Lacunas desta seção:** versões mais novas do SheetJS na CDN que a 0.20.3 (o endereço `xlsx-latest` instalou a 0.20.3, mas não achei página de versões com datas); atividade do `read-excel-file`; se algum caminho de leitura do ExcelJS toca o código marcado pela auditoria; comportamento das bibliotecas com arquivos malformados ou muito grandes (bomba de compressão): não testei.

## 3. Onde ler o arquivo: limites do Worker

**Pergunta:** que limites do Worker pesam para ler uma planilha de alguns milhares de linhas (CPU, memória, corpo da requisição, duração) e o que a documentação diz sobre processar arquivo grande dentro do Worker.

Texto lido no arquivo-fonte da página "Workers limits" do repositório `cloudflare-docs` [S21] (não numa página resumida). Os valores de CPU, memória e corpo da requisição coincidem com os já levantados em `docs/research/2026-12-infra-backend-e-hospedagem.md` (que não repito além do necessário).

### 3.1 Limites que pesam (plano Workers Paid)

| Limite | Valor | Observação |
|---|---|---|
| CPU por requisição HTTP | padrão de **30 s**, até **5 min** (`cpu_ms` na configuração) | no plano gratuito, 10 ms [S21] |
| Memória | **128 MB por isolate** (heap de JavaScript mais alocações de WebAssembly) | o limite é do isolate, que atende várias requisições; passar dele devolve o erro 1102 "Worker exceeded resource limits" [S21] |
| Corpo da requisição de entrada | **100 MB** (zona Free ou Pro), 200 MB (Business), até 5 GB (Enterprise, autoconfigurável) | depende do plano **da zona** (domínio), não do plano do Worker; acima disso a resposta é 413 [S21] |
| Subrequisições por invocação | 10.000 (Paid), 50 (Free) | [S21] |
| Conexões simultâneas | até 6 por invocação | [S21] |
| Duração de relógio | sem limite rígido para Worker acionado por HTTP; `ctx.waitUntil()` estende por até 30 s depois da resposta; Cron Triggers, alarmes e consumidores de fila, 15 min | [S21] |
| Consultas D1 por invocação | 1.000 (Paid), 50 (Free); `db.batch()` conta como **uma** | [S11] (seção 4) |
| Duração de uma consulta D1 | 30 s, e o limite vale para a chamada de `batch()` inteira | nota de rodapé da página de limites do D1 [S11] |

### 3.2 O que a documentação diz sobre arquivo grande e sobre CPU

- **Fato [S21]:** "CPU time measures how long the CPU spends executing your Worker code. Waiting on network requests (such as `fetch()` calls, KV reads, or database queries) does **not** count toward CPU time." A página diz que o Worker médio usa cerca de 2,2 ms por requisição e que cargas que fazem autenticação, renderização no servidor ou "parse large payloads" costumam usar 10 a 20 ms. **Consequência (Inferência):** o tempo de espera das gravações no D1 não conta como CPU; conta o tempo de ler a planilha, validar e montar as instruções.
- **Fato [S21]:** quando o isolate passa de 128 MB, o ambiente deixa as requisições em andamento terminarem e cria outro isolate; sob carga extrema pode cancelar requisições. Para resolver erro de memória a página manda: (1) "Stream request and response bodies" com `TransformStream` ou `node:stream`, em vez de guardar o corpo inteiro em memória; (2) "Avoid large in-memory objects" (guardar dado grande em KV, R2 ou D1); (3) usar **Zod 4.5.0 ou mais** (versões antes "use substantially more memory per schema"); (4) perfilar memória com o DevTools. Cita também o erro "Memory limit would be exceeded before EOF" ao tentar guardar na memória um corpo de resposta maior que o limite.
- **Fato [S22]:** a API de `Request` do Worker oferece `body` (um `ReadableStream`), `arrayBuffer()`, `formData()`, `json()` e `text()`; as três últimas devolvem o corpo inteiro. A página não diz quanta memória cada uma usa. **Inferência:** ler a planilha com `arrayBuffer()` ou `formData()` mantém o arquivo inteiro na memória do isolate; as bibliotecas da seção 2 recebem o arquivo inteiro (`Blob`, `ArrayBuffer` ou `Uint8Array`), então o caminho por fluxo não se aplica a elas.
- **Não verificado:** limite de tamanho do pacote do Worker para o peso dos leitores da seção 2 (o ExcelJS pesa 925 kB minificado, M2); o documento de infraestrutura trata de limites de tamanho do Worker [infra S1] e não o repito.

### 3.3 Dois lugares possíveis para a leitura (só fatos)

- **No navegador (painel do Admin):** o arquivo é lido no computador do Admin; o Worker recebe só as linhas já extraídas. **Fato [S9]:** `read-excel-file/browser` e o pacote do navegador do ExcelJS existem; o README do `read-excel-file` diz que a leitura usa Web Workers para não travar a tela e que o caminho `web-worker` existe para quem prefere rodá-lo no próprio Web Worker. **Medição minha [M2][M3]:** as linhas de teste (5.000 linhas, 7 campos) em JSON têm cerca de 597 kB, contra 252 kB do `.xlsx`; ambos ficam muito abaixo de 100 MB. Os leitores pesam de 14,9 kB (`read-excel-file/universal-single-thread`, brotli) a 211,8 kB (`xlsx.full.min.js` do SheetJS, brotli) no pacote do painel (seção 2).
- **No Worker:** o arquivo sobe inteiro (corpo da requisição até 100 MB) e é lido no isolate. **Medição minha [M4]:** as quatro bibliotecas testadas leram o arquivo de 5.000 linhas dentro do `workerd` local em 51 a 194 ms depois da primeira chamada (305 a 541 ms na primeira), sem erro, com `nodejs_compat` ligado em todos os testes (não testei sem ele). Não é CPU de produção. **Inferência:** a CPU de leitura de 5.000 linhas fica ordens de grandeza abaixo dos 30 s do plano pago.
- **Fato [S1]:** a v1 lia no servidor, com limite de 5 MB e arquivo em memória (item 1.1).

**Lacunas desta seção:** CPU e memória de leitura em Worker de produção; se o plano da zona usado em produção (domínio da Empresa ou `workers.dev`) aplica o limite de 100 MB; peso do pacote do Worker com cada leitor; desempenho com arquivos maiores que alguns milhares de linhas no isolate.

## 4. Escrita em massa no D1

**Pergunta:** quais são os limites do D1 para gravar milhares de linhas por Worker (parâmetros, instruções, comprimento, `batch()`, transação, upsert, `RETURNING`, consultas por invocação), quanto custa em linhas escritas importar 5.000 linhas e desfazer, e o que o Drizzle oferece para upsert em lote.

Páginas do D1 lidas no arquivo-fonte do repositório `cloudflare-docs` [S11][S12][S13][S14][S15][S16][S17][S18][S19][S20] (não em resumo). O SQL e a contagem de linhas escritas foram também exercitados num D1 **local** do Miniflare [M6][M7]; **não é o D1 de produção**: não tem rede até o banco nem o custo de gravação durável, e a versão do SQLite não pôde ser lida (`sqlite_version()` é bloqueada: "not authorized to use function").

### 4.1 Limites documentados

| Item | Valor | Fonte |
|---|---|---|
| Parâmetros ligados por consulta | **100** | [S11][S14] |
| Comprimento de uma instrução SQL | **100.000 bytes** (vale para cada instrução dentro de um `batch()`) | [S11] |
| Tamanho de string, BLOB ou linha | 2.000.000 bytes (2 MB) | [S11] |
| Consultas por invocação do Worker | **1.000** (Paid), 50 (Free); **um `batch()` conta como uma só**, e a página dá o exemplo de um lote de 2.000 instruções numa invocação, enquanto 2.000 consultas avulsas falham com "Too many API requests by single Worker invocation" | [S11] |
| Máximo de instruções por `batch()` | **a página de limites e a de API não declaram** | [S11][S13] |
| Duração | 30 s por consulta; "this duration limit also applies to the entire batch call" | [S11] |
| Banco | 10 GB (Paid) por banco, 500 MB (Free) | [S11] |
| Compostos (`UNION` etc.) | 5 termos | [S11] |

Aritmética (**Inferência**): com 100 parâmetros por consulta e C colunas, cabem `floor(100 / C)` linhas num `INSERT` de várias linhas: 14 linhas com 7 colunas (98 parâmetros), 10 com 10 colunas, 7 com 14 colunas. Para 5.000 linhas de 7 colunas isso dá 358 instruções.

**Fato [S18]:** a página de importação do D1 diz, sobre o erro "Statement too long", para trocar um `INSERT` de 1.000 linhas por várias instruções menores (exemplo: quatro grupos de 250), e que, se **um** valor grande sozinho estoura os 100.000 bytes, dividir as linhas não ajuda e é preciso **ligar o valor como parâmetro** em vez de escrevê-lo no SQL. **Fato [S18]:** importação por `wrangler d1 execute --file` ou pelo endpoint `/import` da API REST tem teto de 5 GiB.

**Medição minha [M6]:** no D1 local, uma consulta com 101 parâmetros falhou com "variable number must be between ?1 and ?100"; com 100 passou; um `INSERT` de 100 linhas por 7 colunas (700 parâmetros) falhou com "too many SQL variables"; um literal de 150.000 bytes escrito dentro da instrução falhou com "statement too long: SQLITE_TOOBIG", mas o mesmo conteúdo ligado como parâmetro passou. **O simulador local aplica, portanto, os mesmos limites de 100 parâmetros e de 100.000 bytes.**

### 4.2 `batch()`: transação e falha

- **Fato [S13]:** "D1 runs the statements in order in one SQLite transaction and commits them together. If a statement fails or D1 cannot commit the transaction, none of the changes in the batch take effect." O argumento é uma lista de instruções preparadas; o retorno é uma lista de `D1Result` na mesma ordem. "D1 manages the transaction for you. Do not include SQL transaction control statements in a batch." Um `UPDATE` que não acha linha **não** desfaz o lote.
- **Fato [S15]:** o D1 **recusa** `BEGIN`, `COMMIT`, `END`, `ROLLBACK`, `SAVEPOINT`, `RELEASE` e `ROLLBACK TO` quando executados pelo binding do Worker ou pela API REST; para gravar várias instruções juntas, a página aponta `env.DB.batch([...])`.
- **Medição minha [M6]:** num lote de 4 instruções em que a 3ª violava `NOT NULL`, o `batch()` lançou o erro e **nenhuma** das 4 linhas ficou gravada (D1 local).
- **Consequência (Inferência):** cada `batch()` é "tudo ou nada" **dentro dele**; uma importação de 5.000 linhas em vários `batch()` só é "tudo ou nada" se couber num único `batch()` (limite de instruções não declarado; 100 parâmetros por instrução; 30 s por chamada) ou se o desenho tratar a falha parcial (item 5).
- **Fato [S16][S19]:** o D1 pode gravar mesmo depois de a aplicação expirar o tempo ou abortar ("A write may commit after a timeout"); um erro 5xx ou queda de conexão também pode deixar a dúvida; o reenvio só é seguro se a gravação for idempotente. A API REST do D1 **não** aceita `Idempotency-Key` nos endpoints `/query` e `/raw` [S16]. Erros transitórios listados incluem "D1 DB is overloaded. Too many requests queued" e "D1 DB storage operation exceeded timeout" (consulta que escreve muita informação de uma vez) [S19].

### 4.3 Upsert (`ON CONFLICT DO UPDATE`) e `RETURNING`

- **Fato [S15]:** "D1 is compatible with most SQLite's SQL convention since it leverages SQLite's query engine." **Fato [S16]:** a página de reenvio do D1 traz exemplos de `INSERT ... ON CONFLICT(chave) DO NOTHING` dentro de `batch()` e de `INSERT ... ON CONFLICT ... DO NOTHING RETURNING chave` (a chave só volta quando a linha foi inserida); a página de boas práticas traz `UPDATE ... WHERE ... RETURNING`. **Não achei nas páginas do D1 um exemplo de `DO UPDATE`**, nem a versão do SQLite do D1.
- **Fato [S27]:** o upsert entrou no SQLite 3.24.0 (04/06/2018); `excluded.coluna` é o valor que seria inserido; em `INSERT ... SELECT` a consulta deve ter `WHERE true` para evitar ambiguidade com o `ON` de junção; em inserção de várias linhas a decisão é tomada "separately for each row". **Fato [S28]:** o `RETURNING` entrou na 3.35.0 (12/03/2021); no upsert devolve linhas inseridas **e** atualizadas; as linhas voltam em ordem arbitrária; mudanças feitas por gatilhos não aparecem.
- **Medição minha [M6]:** no D1 local funcionaram: `INSERT ... ON CONFLICT(clifor) DO UPDATE SET ... = excluded....`, com `RETURNING` dentro de `batch()`; **chave repetida no mesmo `VALUES`** com `ON CONFLICT DO UPDATE` não deu erro e a segunda linha atualizou a primeira (ficou o valor da segunda); **sem** `ON CONFLICT`, a mesma repetição deu "UNIQUE constraint failed" e **nenhuma** linha da instrução ficou gravada.
- **Fato [S14][S20]:** um **único** parâmetro pode carregar uma lista inteira: "The JSON string counts as one bound parameter", expandida com `json_each()`; vale o limite de 2 MB da string. **Medição minha [M6][M7]:** um upsert `INSERT ... SELECT json_extract(...) FROM json_each(?1) WHERE true ON CONFLICT(clifor) DO UPDATE ...` com 5.000 objetos (597 kB de JSON) rodou como **uma** instrução no D1 local e gravou 5.000 linhas. **Inferência:** nesse formato o limite que pesa é o de bytes da string (2 MB), não o de parâmetros: as linhas de teste, curtas, têm cerca de 122 bytes cada em JSON (597 kB para 5.000), o que daria da ordem de 16.000 linhas por 2 MB; com endereços e nomes mais longos cabem menos.

### 4.4 Custo de linhas escritas: importar 5.000 linhas e desfazer

**Fato [S12]:** plano pago: 50 milhões de linhas escritas por mês incluídas, depois **US$ 1,00 por milhão**; 25 bilhões de linhas lidas por mês, depois US$ 0,001 por milhão; armazenamento 5 GB incluídos, depois US$ 0,75 por GB-mês. Plano gratuito: 100.000 linhas escritas e 5 milhões lidas por dia. "Rows written" conta cada linha afetada por `INSERT`, `UPDATE` ou `DELETE` (10 linhas inseridas = 10 escritas); o tamanho da linha e o número de colunas não mudam a contagem; "Indexes will add an additional written row when writes include the indexed column"; instruções DDL podem somar leituras e escritas; não há cobrança de saída de dados nem de largura de banda; réplicas de leitura não custam a mais.

**Medição minha [M6][M7]:** numa tabela com chave primária e **dois índices** (um único em `clifor` e outro em `lote`), o `meta.rows_written` do D1 local foi: **15.000** para inserir 5.000 linhas (3 por linha); **10.000** para reenviar as 5.000 mudando só o `lote` (2 por linha: a linha e o índice de `lote`); **5.000** para `DELETE ... WHERE lote = ...` das 5.000 (1 por linha; o simulador não contou as entradas de índice na exclusão). **Não verificado** como a produção conta as exclusões com índice.

Estimativa (**Inferência**, preço e franquia de [S12], contagem de [M6]):

| Cenário (5.000 linhas, tabela com 2 índices secundários) | Linhas escritas | Contra os 50 milhões incluídos | Se fosse cobrado a US$ 1,00 por milhão |
|---|---|---|---|
| importar | 15.000 | 0,03 % | US$ 0,015 |
| reenviar a mesma planilha (upsert) | 10.000 a 15.000 | 0,02 % a 0,03 % | US$ 0,010 a 0,015 |
| desfazer por lote | 5.000 a 15.000 | 0,01 % a 0,03 % | US$ 0,005 a 0,015 |
| importar e desfazer | 20.000 a 30.000 | 0,04 % a 0,06 % | US$ 0,02 a 0,03 |

Sem índices secundários a regra de [S12] dá 1 linha escrita por linha (5.000 por importação). Com um banco por Empresa, os números acima valem **por banco**; a página [S12] diz que o armazenamento é somado "in your account" e que a franquia mensal reinicia pela data de renovação da assinatura, mas **não diz com todas as letras** se os 50 milhões de linhas escritas são da conta ou de cada banco (Não verificado; pela redação, da conta). O `DELETE` por um `lote` sem índice lê a tabela inteira (linhas lidas = tamanho da tabela [S12]), custo desprezível nesse tamanho (US$ 0,001 por milhão de linhas lidas).

### 4.5 Tempo de gravação (medição local, não é produção)

**Medição minha [M7]:** dentro de um Worker no Miniflare, gravar 5.000 linhas com upsert levou: **22 a 38 ms** com 1 a 10 instruções `json_each` (lotes de 5.000 a 500 linhas); **76 a 112 ms** com `INSERT` de 14 linhas (98 parâmetros) em 15 a 36 `batch()`; **132 a 264 ms** com `INSERT` de uma linha em 5 a 50 `batch()` (lotes de 1.000 a 100 instruções). **Armadilha de medição:** chamando o `D1Database` de **fora** do Worker, pelo proxy do Miniflare no Node, as mesmas 5.000 instruções levaram 76 s (cada `bind()` atravessa o proxy); por isso só uso os tempos de dentro do Worker. A diferença entre o simulador local e o D1 de produção (ida e volta, gravação durável, uma consulta por vez por banco) **não foi medida**; `docs/research/2026-12-infra-backend-e-hospedagem.md` traz a estimativa de vazão do D1 que não repito.

### 4.6 Drizzle: upsert e lote no D1

- **Fato [S24]:** `.values([...])` aceita um vetor de linhas; `.onConflictDoNothing({ target })`; `.onConflictDoUpdate({ target, set, targetWhere?, setWhere? })`, com alvo composto por vetor de colunas; `.returning()`. A página de `insert` é escrita com exemplos de PostgreSQL e **não** traz exemplo de SQLite nem avisa de limite de linhas ou de parâmetros.
- **Fato [S25]:** o guia de upsert, na parte de SQLite, mostra o upsert de **várias linhas** com `set: { coluna: sql.raw("excluded.coluna") }` e um ajudante `buildConflictUpdateColumns(tabela, colunas)` que aceita tabelas `SQLiteTable`; também `setWhere` e o alvo composto.
- **Fato [S23]:** a página de `batch` de SQLite diz que o Drizzle "supports running SQL statements in a batch" com os drivers libSQL e **Cloudflare D1**; o retorno é uma lista, uma entrada por instrução, na ordem; aceita `insert`, `update`, `delete`, `select`, `db.query...findMany`; **não lista limite** de instruções; sobre transação, só cita a do libSQL e diz que **para o D1 a página não afirma** se o lote é transacional (a garantia vem da documentação do D1, item 4.2).
- **Fato [S26]:** a issue `drizzle-team/drizzle-orm#2479` ("D1 too many SQL variables at offset"), aberta em 09/06/2024 e **ainda aberta** em 09/12/2026, com rótulos `driver/d1` e `enhancement`: um `insert()` com mais de 32 valores lança o erro; uma pessoa colaboradora respondeu em 22/10/2024 que dividir em pedaços ("chunking") **fica por conta de quem usa**, porque o Drizzle quer ficar "o mais perto possível do SQL"; sem correção ligada.
- **Consequência (Inferência):** `db.insert(tabela).values(vetor)` com mais de `floor(100 / colunas)` linhas falha no D1; o pedaço e a ordem do `batch()` ficam para o código do projeto.

**Lacunas desta seção:** limite de instruções por `batch()` em produção (não declarado); versão do SQLite do D1; contagem de linhas escritas da produção para exclusões e para o upsert que não muda valor; tempo de gravação em produção; comportamento do `onConflictDoUpdate` do Drizzle com várias linhas e alvo composto no D1 (só li a documentação, não rodei o Drizzle).

## 5. Importação em pedaços, reenvio seguro e identificador de lote

**Pergunta:** o que as fontes primárias dizem sobre fatiar o envio (tamanho do lote), reenviar com segurança (chave de idempotência) e guardar um identificador de lote em cada linha para poder desfazer. Só fatos e opções; sem escolher.

### 5.1 Fatiar o envio: o que fixa o tamanho do pedaço

Nenhuma página da Cloudflare que li **prescreve** um tamanho de pedaço para importação pelo Worker. O que existe são os limites (seções 3 e 4) e dois exemplos: dividir um `INSERT` de 1.000 linhas em instruções menores, por exemplo quatro de 250, quando a instrução fica longa demais [S18], e um `batch()` de 2.000 instruções numa invocação [S11].

| Limite | Efeito sobre o pedaço | Fonte |
|---|---|---|
| 100 parâmetros por instrução | linhas por `INSERT` = `floor(100 / colunas)`; ou 1 parâmetro com `json_each` | [S11][S14][S20] |
| 100.000 bytes por instrução; 2 MB por string | teto da instrução e do JSON de um pedaço `json_each` | [S11] |
| instruções por `batch()` | não declarado; exemplo de 2.000 | [S11][S13] |
| 1.000 consultas por invocação; `batch()` = 1 | um pedido HTTP pode conter muitos `batch()` | [S11] |
| 30 s por chamada de `batch()` | tempo máximo de um pedaço | [S11] |
| corpo da requisição 100 MB; CPU 30 s | tamanho de cada pedido HTTP e tempo de CPU por pedido | [S21] |

**Medição minha [M7]:** 5.000 linhas gravaram sem erro no D1 local em 1, 5, 10, 15, 36 e 50 chamadas, a depender do formato (seção 4.5); não achei no simulador um tamanho de lote que falhe abaixo dos limites documentados. **Fato [S1]:** a v1 não fatia: um pedido, até 5 MB, uma linha por vez (item 1.3).

Formas de fatiar (**opções**, com o que cada uma exige, sem ordem de preferência):

1. **Pedido único com o arquivo; o Worker fatia em vários `batch()`.** Cada `batch()` é atômico, o conjunto não é (item 4.2). O pedido fica aberto até o fim; o andamento só aparece se o painel consultar outro endpoint. Vale o limite de 30 s por chamada e de CPU por pedido [S11][S21].
2. **O navegador lê o arquivo e envia pedaços de N linhas, cada um com o identificador da importação e o número do pedaço.** O painel tem o andamento natural e cada pedido é pequeno; exige que o reenvio de um pedaço seja seguro (item 5.2) e que a conferência valha para o conjunto.
3. **Gravação assíncrona** (fila ou tarefa agendada). **Fato [S21]:** Cron Triggers, alarmes e consumidores de fila têm limite de duração de 15 minutos por execução. **Não pesquisei** Queues nem Workflows nesta pesquisa; a geocodificação em fila de 1 por segundo já está decidida no ticket do mapa.

### 5.2 Reenvio seguro (idempotência)

- **Fato [S16]:** a página de reenvio do D1 manda gerar **uma chave por gravação lógica** e reenviar a mesma chave e os mesmos parâmetros; guardar a chave no banco "for as long as you accept retries"; se a chave vier de usuários, **escopá-la ao usuário ou conta autenticada** e **rejeitar a reutilização com parâmetros diferentes**. O padrão de exemplo é uma coluna `idempotency_key TEXT NOT NULL UNIQUE` e `INSERT ... ON CONFLICT(idempotency_key) DO NOTHING` seguido de um `SELECT` pela chave, **dentro do mesmo `batch()`**, e `meta.changes === 1` para saber se inseriu. A mesma página avisa que o D1 **pode gravar depois de a aplicação expirar o tempo** e que reenviar `INSERT` sem chave única pode aplicar a mudança duas vezes.
- **Fato [S36]:** o rascunho do IETF para o cabeçalho `Idempotency-Key` (revisão 09, de 21/11/2026, expira em 25/05/2027, **ainda não aprovado**) define o valor como um *Structured Field* do tipo texto, opaco (sugere UUID); a mesma chave com **carga diferente** não deve ser aceita e o servidor deve responder 422; pedido igual ainda em andamento deve receber 409; o rascunho não fixa prazo de retenção e manda publicar a política.
- **Fato [S37]:** a documentação da Stripe (API v1) descreve chaves de até 255 caracteres; guarda o código e o corpo da **primeira** resposta (inclusive 500) e devolve o mesmo nos reenvios; compara os parâmetros e dá erro se forem diferentes; permite remover as chaves com 24 horas ou mais; só `POST` aceita chave.
- **Medição minha [M6]:** reenviar o mesmo conjunto de 5.000 linhas com `INSERT ... ON CONFLICT(clifor) DO UPDATE` deixou 5.000 linhas distintas (sem duplicar) e o `meta.changes` valeu 5.000 **nas duas vezes**, ou seja, não distingue "criou" de "atualizou". **Fato [S28]:** o `RETURNING` do upsert devolve as linhas inseridas **e** as atualizadas, sem marcar qual é qual. **Inferência:** para contar "novos" e "atualizados" (conferência antes de gravar, relatório depois), é preciso **ler as chaves existentes antes**, por exemplo com `SELECT ... WHERE chave IN (SELECT value FROM json_each(?1))` [S20]; custo em linhas lidas: US$ 0,001 por milhão [S12].
- **Consequência (Inferência):** com chave natural única (Clifor, e-mail) e upsert, reenviar o mesmo pedaço é idempotente no **estado final** dos dados; o que muda a cada reenvio é o carimbo de lote e a contagem. A chave de idempotência serve para não contar nem registrar duas vezes o **pedaço**.

### 5.3 Identificador de lote em cada linha e "desfazer" (opções)

- **Fato [S1]:** a v1 guarda `importBatchId` e `importedAt` **na própria linha**, com um índice, e carimba também as linhas já existentes que o lote atualizou (item 1.4); o desfazer apaga por lote.
- **Fato [S12][M6]:** o índice sobre a coluna do lote custa **uma linha escrita a mais** por inserção (3 contra 2 por linha na tabela de teste, 15.000 contra 10.000 para 5.000 linhas) e as atualizações que mudam só o lote também escrevem a entrada do índice (10.000 para 5.000 linhas). Sem índice, o `DELETE ... WHERE lote = ?` lê a tabela inteira [S12].
- **Fato [S41]:** o **Time Travel** do D1 restaura o banco a qualquer minuto dos últimos 30 dias (plano pago; 7 no gratuito); a restauração é "a _destructive_ operation" que "overwrites the database in place"; é do **banco inteiro**; o limite é de 10 restaurações por 10 minutos por banco [S11]. **Consequência (Inferência):** desfazer uma importação por Time Travel descarta também tudo o que foi gravado no mesmo banco depois do ponto (por exemplo, Visitas).
- **Fato [S42]:** o D1 **faz valer chaves estrangeiras por padrão** em todas as consultas e migrações; as ações `ON DELETE` disponíveis são cinco, entre elas `CASCADE`, `RESTRICT` e `SET NULL` (a v1 usava `SET NULL` para Visita e Rota, item 1.4). **Inferência:** excluir um PDV referenciado por uma Visita **falha** (`FOREIGN KEY constraint failed`, que a página cita) se a chave estrangeira não tiver ação que o permita; não rodei esse caso.

Desenhos de "desfazer" que as fontes e as medições sustentam (**opções**, não ordenadas):

| Desenho | O que registra | Efeito do desfazer | Custo extra em linhas escritas (Inferência a partir de [S12][M6]) |
|---|---|---|---|
| Coluna de lote na linha (como a v1) | só o último lote que tocou o registro | apagar o que o lote tocou, inclusive o que já existia, ou apagar só o que ele criou se a coluna só for preenchida na criação | 1 a mais por inserção, se a coluna tiver índice |
| Tabela de lotes mais coluna de lote na linha | lote com quem, quando, arquivo e contagens; o último lote por registro | idem; a lista de lotes não exige `GROUP BY` na tabela de dados | 1 linha por lote, mais o índice |
| Tabela de itens do lote (lote, registro, criou ou atualizou, valores anteriores) | o histórico completo de cada registro tocado | permite restaurar valores anteriores dos atualizados e apagar só os criados | 1 linha por registro tocado (mais o tamanho dos valores anteriores, que não muda a contagem [S12]) |
| Time Travel do banco | nenhum registro por linha | restaura o banco inteiro ao ponto anterior | nenhum por registro; restauração destrutiva do banco inteiro |

**Lacunas desta seção:** não li Queues nem Workflows; não achei fonte da Cloudflare que recomende um tamanho de pedaço; o rascunho do IETF pode mudar; a contagem de linhas escritas de produção para a coluna de lote.

## 6. Injeção de fórmula em planilha (CSV e Excel)

**Pergunta:** o que a OWASP diz sobre valores que começam com `=`, `+`, `-`, `@` ao importar e ao exportar, e que mitigações cita.

Página lida: "CSV Injection" da OWASP Community [S29], por ferramenta que a resume (as citações entre aspas vieram dela). A página não traz data de publicação nem de atualização; lista as pessoas autoras e o rodapé de 2026.

- **Fato [S29]:** definição: "CSV Injection, also known as Formula Injection, occurs when websites embed untrusted input inside CSV files"; o programa de planilha trata certos conteúdos como fórmulas. **Caracteres iniciais que disparam:** `=`, `+`, `-`, `@`, tabulação (0x09), retorno de carro (0x0D), quebra de linha (0x0A) e variantes de largura total (`＝`, `＋`, `－`, `＠`), que "may act as formulas in some locales".
- **Fato [S29]:** impactos citados: comprometer o computador explorando falhas do programa de planilha (cita CVE-2014-3524); explorar o hábito de ignorar avisos de segurança em planilhas baixadas de um site confiável; extrair dados da planilha aberta ou de outras planilhas abertas.
- **Fato [S29]:** mitigações citadas, com as ressalvas da própria página:
  1. **Bloquear o caractere inicial** em cada célula; a página diz que isso **não basta sozinho**, porque separadores (`,` ou `;`) e aspas precisam ser tratados também, ou a pessoa atacante abre uma nova célula e põe o caractere perigoso no começo dela.
  2. **Sanitizar o campo:** envolver cada campo em aspas duplas, **prefixar com uma aspa simples** e escapar cada aspa dupla com outra aspa dupla. Ressalva da página: essas técnicas "are not reliable in Microsoft Excel after saving and re-opening the CSV file".
  3. **Método resistente no Excel:** prefixar com **tabulação**, dentro do campo entre aspas, as células que começam com `=`, `+`, `-` ou `@`; a página diz que isso foi observado no Excel e pode se comportar diferente em outros programas, e que a tabulação **fica nos dados** e pode atrapalhar importações programáticas, por isso serve para arquivos feitos para leitura humana.
  4. A página afirma que **não há estratégia universal** de sanitização de CSV que seja segura para todos os programas de planilha e todos os consumidores.
- **Fato [S29]:** a página **não usa os termos "importação" e "exportação"**: o quadro é um site que gera CSV com entrada não confiável, aberto depois num programa de planilha. A página também registra que o Excel pode alterar aspas e escapes quando o arquivo é salvo e reaberto.
- **Medição minha [M10]:** (a) o PapaParse tem a opção `escapeFormulae` em `unparse` (`papaparse.js:296-299`, `:384-385`): ligada, prefixa com `'` e põe entre aspas todo campo **texto** que casa `/^[=+\-@\t\r].*$/`, e **não** mexe em campo do tipo número; desligada (padrão), não faz nada. No teste, a **string** `-24,9001` (latitude escrita com vírgula decimal) ganhou o prefixo `'`, e o telefone `+55 45 99999-0000` também; um número de verdade, não. (b) No `.xlsx` gerado pelo ExcelJS, uma célula de **texto** `=1+1` é gravada como texto compartilhado (`t="s"`), e uma fórmula verdadeira, como `<f>`; ou seja, no Excel o texto continua texto. (c) Na leitura, o ExcelJS entrega célula de fórmula como objeto com `formula` e `result` (item 1.7 e M1).
- **Consequência (Inferência):** os valores que mais começam com `-` ou `+` num cadastro de PDV são **legítimos**: latitude e longitude do Brasil são negativas (`-24,9001`) e telefones podem começar com `+`. Qualquer regra que prefixe todo valor que comece com esses caracteres altera esses campos se eles forem tratados como texto. A OWASP não distingue campo numérico de campo de texto.
- **Inferência (aplicada ao v2):** na importação, o valor que começa com `=` entra como texto comum no banco (um leitor de CSV devolve a string; um leitor de `.xlsx` devolve o resultado cacheado da fórmula, ou o objeto com a fórmula, a depender da biblioteca); o risco aparece **depois**, quando esse texto sai de novo num CSV (relatórios, "modelo de planilha com os dados atuais"). O quadro da OWASP é o da **saída**; a página não trata de validar na entrada.

**Lacunas desta seção:** data de publicação da página; se o Excel em português recebe um aviso diferente ao abrir CSV com fórmula (não testei o Excel); se o Google Planilhas e o LibreOffice tratam o prefixo `'` do mesmo modo (a página fala só em "Microsoft Excel" e "other applications").

## 7. Dialetos de CSV e Excel no Brasil

**Pergunta:** como se comportam o separador (`;` ou `,`), a codificação (UTF-8 com e sem BOM, Windows-1252), a vírgula decimal, as datas `dd/mm/aaaa` e os zeros à esquerda (código de loja, EAN) quando a planilha é salva em CSV ou aberta no Excel em português.

Fontes primárias: páginas de suporte da Microsoft [S30][S31][S32][S33] e o RFC 4180 [S34], lidos por ferramenta que os resume. Como as páginas da Microsoft deixam várias respostas em aberto, **medi o comportamento do Excel instalado neste computador** (Excel 16.0, Windows 11 em português do Brasil, separadores do sistema ligados) por automação COM, salvando e abrindo arquivos de teste numa pasta do rascunho [M11]. **O resultado vale para essa configuração regional**; outra máquina com outra configuração pode dar outro.

### 7.1 Separador de campos

- **Fato [S30]:** "the default list separator (delimiter) is a comma"; o separador vem da configuração regional do Windows ("List separator", em Formatos, Configurações adicionais) e mudar isso afeta "all applications" do computador. A página **não** diz qual é o separador do Windows em português; sugere, para usar ponto e vírgula só no Excel, desmarcar "Use system separators" e trocar o separador decimal por vírgula e o de milhar por ponto.
- **Fato [S34]:** o RFC 4180 (outubro de 2005, **Informational**; "does not specify an Internet standard of any kind") define registros separados por CRLF, cabeçalho opcional, campos separados por **vírgula**, campos com vírgula, aspas ou quebra de linha entre aspas, e aspa dentro do campo escrita como duas aspas; diz que a ausência de especificação formal "allows for a wide variety of interpretations" e que há "considerable differences among implementations".
- **Medição minha [M11]:** neste Excel, `Application.International` devolve separador de lista `;`, decimal `,` e milhar `.`. Salvar como "CSV (Delimitado por vírgulas)" (formato `xlCSV`) gerou **`;`** como separador, `,` como decimal, CRLF no fim de linha e aspas duplas dobradas dentro do campo (consistente com o RFC, exceto pelo separador). **Medição minha [M8]:** o .NET informa, para `pt-BR`, separador de lista `;`, decimal `,` e data curta `dd/MM/yyyy` (para `en-US`: `,`, `.`, `M/d/yyyy`).
- **Medição minha [M11]:** um CSV separado por **vírgula** (`000123,Mercado,1234.56,2026-12-09`), aberto nesse Excel, caiu **inteiro na coluna A** (uma célula só).
- **Medição minha [M5]:** o PapaParse detectou `;` sozinho no arquivo de teste; o `csv-parse` exigiu `delimiter: ';'` (seção 2.4).

### 7.2 Codificação

- **Fato [S34]:** o RFC diz que o uso comum do CSV é US-ASCII e admite o parâmetro `charset` do tipo `text/csv`; **não fixa** uma codificação padrão. **Fato [S32]:** a página de formatos de arquivo do Excel que li **não** descreve a codificação de cada variante de CSV (só nomeia "Unicode Text") e diz que, "If you save a workbook in any text format, all formatting is lost". Não consegui ler uma página da Microsoft sobre o formato "CSV UTF-8" (a de "Save a worksheet as a CSV file" devolveu 404, e a pesquisa só achou fóruns e sites de terceiros, que não usei como fato).
- **Medição minha [M11]:** o que cada formato de "Salvar como" gravou (arquivo de teste com `Ótimo` e `Ação`):

| Formato do Excel | Codificação medida | BOM | Separador |
|---|---|---|---|
| CSV (Delimitado por vírgulas), `xlCSV` | ANSI, Windows-1252 (`Ó` = `D3`, `ç` = `E7`) | não | `;` |
| CSV UTF-8, `xlCSVUTF8` | UTF-8 | **sim** (`EF BB BF`) | `;` |
| CSV (MS-DOS), `xlCSVMSDOS` | página de código OEM (`Ó` saiu como byte `E0`, coerente com CP850) | não | `;` |

- **Medição minha [M11]:** ao **abrir** CSV de 3 codificações com o mesmo conteúdo: UTF-8 **sem** BOM foi lido como ANSI e saiu corrompido (`Ã“timo`); UTF-8 **com** BOM e Windows-1252 saíram corretos.
- **Medição minha [M5]:** `TextDecoder('utf-8')` tira o BOM por padrão (com `ignoreBOM: true` ele fica); ler um arquivo Windows-1252 como UTF-8 produz `U+FFFD` no lugar dos acentos (`C�d. Clifor`), e `TextDecoder('utf-8', { fatal: true })` **lança `TypeError`** nesse caso, o que permite detectar e tentar `TextDecoder('windows-1252')`, que decodificou o arquivo certo. **Medição minha [M4]:** `TextDecoder('windows-1252')` também funcionou dentro do `workerd` local (o PapaParse leu o CSV Windows-1252 com acento correto). O `csv-parse` precisa de `bom: true` para o BOM; o PapaParse remove o BOM sozinho [M5].

### 7.3 Vírgula decimal e milhar

- **Medição minha [M11]:** ao salvar em CSV, o Excel grava o **texto exibido** na célula: `1234,56` com formato Geral; `1.234,56` com formato `#.##0,00` (ponto de milhar dentro do campo); latitude `-24,9001` com vírgula. Ao abrir `1234,56` e `-24,9001` num CSV, ambos viraram **números** (`Double`); `+5` virou o número 5.
- **Medição minha [M5]:** os leitores de CSV devolvem texto (`"-24,9001"`); a conversão de `,` para `.` e a remoção do ponto de milhar ficam para o código de importação. **Fato [S30]:** a página só trata do decimal ao sugerir o contorno de separadores do Excel.

### 7.4 Datas

- **Fato [S33]:** o Excel guarda a data como **número de série** (dias desde uma data de início); o sistema 1900 (Excel para Windows) conta a partir de 1º de janeiro de 1900 e o 1904 era o padrão do Excel antigo para Mac; **cada pasta de trabalho** usa um dos dois, e o número de série de 1900 é sempre **1.462 dias** maior que o de 1904 para a mesma data. **Fato [S30]:** a página dá como exemplo de erro de leitura uma coluna que "may be MDY, but Excel's default data format is YMD".
- **Medição minha [M11]:** no CSV `09/12/2026`, o Excel pt-BR leu **9 de dezembro** (série 46365, formato `dd/mm/aaaa`); ao salvar uma data com o formato `dd/mm/aaaa`, o CSV saiu `09/12/2026`.
- **Medição minha [M1]:** o ExcelJS devolve célula de data como `Date` à **meia-noite UTC**; formatar com o fuso local do navegador do Brasil (UTC-3) mostrou o dia **anterior** (`Tue Dec 08 2026 21:00:00 GMT-0300` para 09/12/2026). **Medição minha [M3]:** o SheetJS com `raw: false` devolve o texto formatado da célula. **Não testei** pastas de trabalho no sistema 1904 nas bibliotecas.

### 7.5 Zeros à esquerda perdidos

- **Fato [S31]:** "Excel automatically removes leading zeros" (a página lista "Removing leading zeros from numerical text and converting to a number" entre as conversões automáticas de dados, que podem ser desligadas nas configurações do Microsoft 365 e do Excel 2024). O formato **Texto** só afeta números digitados **depois** de aplicado; o formato personalizado `00000` serve para códigos com menos de 16 dígitos e "will not restore leading zeros that were removed"; a precisão máxima é de **15 dígitos significativos** (do 16º em diante vira zero); para importar texto ou CSV a página recomenda o Power Query (Dados > De Texto/CSV) com o tipo Texto na coluna. **Fato [S30]:** o Assistente de Importação de Texto serve para "convert a column of numbers that contains leading zeros to text" e, para rodá-lo num `.csv`, a página manda renomear para `.txt`.
- **Medição minha [M11]:** abrir o CSV com `000123` fez a célula virar o número **123** (`Double`); `0007` virou 7. Salvar em CSV: o texto `000123` ficou com os zeros; um número 5 com formato `000000` saiu `000005` (o CSV grava o que a célula mostra).
- **Medição minha [M11]:** um número de **13 dígitos** em formato Geral (`7891234567895`) é exibido como `7,89E+12` e, salvo em CSV, saiu **`7,89123E+12`** (perda de dígitos no arquivo); como **texto**, saiu `7891234567895`. Um número de 18 dígitos guardado como número ficou `123456789012346000` (15 dígitos significativos) e foi exportado como `1,23457E+17`.
- **Medição minha [M3]:** num `.xlsx`, a célula de código gravada como **texto** (`000001`) volta com zeros em ExcelJS, SheetJS e `read-excel-file`; a gravada como **número com formato `000000`** volta como o número 1 no ExcelJS (`cell.value`; `cell.text` também `"1"`) e no `read-excel-file`, e como `"000001"` no SheetJS **só com `raw: false`** (com `raw: true` volta o número 1).
- **Consequência (Inferência):** se o código de loja ou o EAN chegar como número, a importação já recebe o valor **sem** zeros e, no caso do EAN em formato Geral, possivelmente **truncado** em 15 dígitos significativos; se a planilha for salva em CSV, o que vale é o texto que a célula exibia. **Não verificado:** se os Clifors do sistema comercial têm zeros à esquerda (nenhuma fonte diz).

### 7.6 Fórmulas na abertura (ligação com a seção 6)

**Medição minha [M11]:** no CSV aberto, a célula `=1+1` virou **fórmula** (`HasFormula = True`, valor 2). Salvando uma célula **de texto** `=1+1` (formato Texto) em CSV, o arquivo saiu com `=1+1` **sem aspas nem prefixo**.

**Lacunas desta seção:** uma página da Microsoft sobre o CSV UTF-8 (só medição); o comportamento em outras versões do Excel, no Excel para Mac e na versão web; Google Planilhas e LibreOffice; se o Excel com separadores personalizados (desmarcando "Use system separators") muda o separador do CSV; o sistema de datas 1904 nas bibliotecas.

## 8. EAN e GTIN

**Pergunta:** quais comprimentos são válidos (8, 12, 13, 14) e como se calcula o dígito verificador, segundo a GS1, para eventualmente servir de chave de Produto.

Fonte: GS1 General Specifications, **Release 26.0, ratificada em janeiro de 2026** (579 páginas), obtida em `ref.gs1.org/standards/genspecs/` e lida no texto extraído do PDF [S35]. As páginas de `gs1.org` sobre GTIN e dígito verificador devolveram 403 para a ferramenta de leitura e não foram usadas.

- **Fato [S35]** (seção 2.1.1.10, p. 80): "A GTIN may be an eight, twelve, thirteen or fourteen-digit string" (GTIN-8, GTIN-12, GTIN-13 e GTIN-14); as cadeias são únicas quando incorporam um prefixo GS1 e "if they are always treated as a data string of digits plus a final check digit".
- **Fato [S35]** (seção 7.9.1, p. 544, Tabela 7-8): o algoritmo é **idêntico** para todas as estruturas numéricas de comprimento fixo com dígito verificador: multiplica-se cada posição alternadamente por 3 e por 1, com o 3 na posição ao lado do dígito verificador, soma-se, e o dígito verificador é a diferença entre a soma e o **múltiplo de dez igual ou imediatamente maior**. Exemplo da própria tabela: o número sem dígito `37610425002123456` dá soma 101, múltiplo 110, dígito **9** (`376104250021234569`). **Medição minha [M12]:** uma função minha que aplica essa regra reproduziu o dígito 9 do exemplo.
- **Fato [S35]** (2.1.1.10, p. 80, Tabelas 2-2 e 2-3; 1.3.1, p. 36, Tabela 1-9): quando o GTIN vai para um campo de **14 dígitos**, os de 8, 12 e 13 dígitos recebem **zeros à esquerda** que são só preenchimento ("The presence or lack of these leading zeroes does not change the GTIN concerned"). Há duas notas: GTINs "may be stored with or without leading zeroes in the same database field, depending on the requirements of the particular application" e, na seção 1.3.1, "there SHALL be consistency within the database field about whether these leading zeroes are present or not".
- **Fato [S35]** (2.1.1.10 e 1.3.1): um **GTIN-12 pode começar com um, dois ou três zeros**, que "are meaningful since they are part of the U.P.C. Company prefix" e "must be preserved when storing the GTIN-12 in a database field".
- **Fato [S35]** (seção 1.2.4.5, p. 34, sobre identificadores GS1): "every GS1 identifier ... is a string, even when it is composed only of digit characters, all characters including leading zeroes are significant".
- **Medição minha [M12]:** o mesmo GTIN-13 com um zero à esquerda (14 dígitos) mantém o dígito verificador válido pela função; um dígito trocado a invalida; `Number("0012345678905")` vira `12345678905` (zeros perdidos), ligando com a seção 7.5.
- **Não verificado:** se os produtos do sistema comercial da Empresa têm EAN/GTIN cadastrado, em qual coluna, e se o `Cód. Item` da v1 é o EAN (a v1 só tem `sku` em texto livre, item 1.1). **Não li** nada da GS1 sobre quando um novo GTIN é exigido (variação de embalagem, por exemplo); só os pontos acima.

**Lacunas desta seção:** as páginas web da GS1 (403); regras de atribuição de GTIN a variações do produto; GTIN de peso variável (prefixos 2) e códigos internos de loja, que a especificação trata em outras seções e que não li.

## 9. Geocodificação de endereço brasileiro

**Pergunta:** há algum fato novo e relevante, em fonte primária, sobre geocodificar endereço brasileiro (CEP, abreviações) além da política de 1 pedido por segundo já medida no ticket do mapa?

A política do Nominatim (1 pedido por segundo, importação pontual) **não é repetida** aqui. Li a documentação da busca do Nominatim [S38], a página de CEPs/postcodes dele [S39] e uma página de convenções de endereço do Brasil no wiki do OpenStreetMap [S40], todas por ferramenta que as resume. **Não consultei o serviço público do Nominatim** nesta pesquisa (nenhum pedido de teste), para não somar carga à política de uso.

- **Fato [S38]:** a busca estruturada aceita `amenity`, `street` ("housenumber and streetname"), `city`, `county`, `state`, `country` e `postalcode`, todos opcionais; os parâmetros estruturados **não podem ser combinados com `q`** (versões novas devolvem erro). `countrycodes` (ISO 3166-1 alfa-2, por exemplo `br`) é um **filtro rígido**, ao contrário de `country`, que é termo de busca "handled with some fuzziness". `limit` padrão 10, máximo 40. A busca livre é processada "left-to-right, then right-to-left", com vírgulas opcionais. A página **não** diz como o `postalcode` é casado, nem fala de abreviações ou normalização de endereço, nem do Brasil.
- **Fato [S39]:** o Nominatim mantém uma tabela de centroides de CEP/postcode "mainly computed from the OSM data itself", que pode ser complementada por arquivos CSV por país (`<CC>_postcodes.csv`, com `postcode`, `lat` e `lon`); os arquivos só são carregados quando há dados daquele país no banco; **o Brasil não é citado**.
- **Fato [S40]:** a página de convenções de endereço do Brasil no wiki do OSM trata de conceitos de endereço e de complementos: o número da porta pode ser "numeração oficial" ou "numeração praticada", e pode combinar letras ou dois números (exemplo: o sistema de "quadra e casa" de Bauru); **não** define regra para abreviações (os exemplos misturam "rua Mariana 220" e "al. das flores 91" com "Alameda das Flores, 91") nem trata de `addr:postcode`.
- **Fato [S1]:** a v1 usava busca livre (`q=endereço, cidade, UF, Brasil`) e, quando não achava, repetia sem o número da porta e marcava o resultado como aproximado (item 1.5). Isso é comportamento da v1, não fato sobre o Nominatim.
- **Conclusão da busca:** **não achei fato novo relevante em fonte primária** sobre CEP ou abreviações de endereço brasileiro para o Nominatim: a documentação do próprio Nominatim e a página de convenções do OSM não tratam do assunto. O que há são discussões de comunidade que só vi como resultado de busca, sem ler a página (por exemplo, sobre como o `addr:postcode` é atribuído no Brasil); **Não verificado**.
- **Consequência (Inferência):** o efeito de CEP e de abreviação (`R.`, `Av.`, `Rod.`) sobre a taxa de acerto só pode ser conhecido por **medição** com uma amostra de endereços reais, que não existe no repositório (item 1.6) e que esta pesquisa não fez.

**Lacunas desta seção:** taxa de acerto por tipo de endereço; se o parâmetro `postalcode` ajuda no Brasil; se outro serviço de geocodificação trata melhor endereço brasileiro (fora do escopo desta pesquisa, ligado ao ticket do mapa).

## Lacunas

1. **O sistema comercial continua sem nome e sem arquivo de exemplo.** Não há, no repositório da v1 nem no da v2, uma exportação real dele. Sem ela não se sabe: os títulos das colunas, a codificação e o separador do arquivo, se o Clifor tem zeros à esquerda, se existe EAN/GTIN de Produto, nem se há campo de Região, Classe, rede ou preço (itens 1.6, 7.5 e 8).
2. **A v1 não foi executada.** O comportamento de duplicado dentro do arquivo, de "desfazer" que apaga o que já existia, de erro do `multer` e de cabeçalho não reconhecido é leitura de código (item 1.7). O histórico do Git do clone está raso (um commit).
3. **Data de lançamento do SheetJS 0.20.3 e versões mais novas na CDN do SheetJS:** a CDN não mostra datas e o `xlsx-latest` instalou a 0.20.3 (seção 2.2).
4. **Atividade do `read-excel-file`** (repositório no GitLab, não consultado) e **se algum caminho de leitura do ExcelJS toca o código** marcado pelo `npm audit` (`unzipper`, `uuid`, `glob`) (seção 2.3).
5. **CPU e memória de leitura de planilha em Worker de produção:** só há medição local no `workerd` e no Node (seções 2.5 e 3.3). Também não medi arquivos maiores que 20.000 linhas, arquivo malformado nem "bomba de compressão" (`.xlsx` que expande muito).
6. **Limite de instruções por `batch()` do D1 em produção** (a documentação não declara), **versão do SQLite do D1**, e **contagem de linhas escritas da produção** para exclusão com índice e para upsert que não muda valor (seção 4).
7. **Tempo de gravação no D1 de produção:** as medições são do simulador local, sem rede e sem gravação durável (seção 4.5).
8. **Drizzle:** não rodei `onConflictDoUpdate` com várias linhas nem `db.batch` no D1; só li a documentação e a issue #2479 (seção 4.6).
9. **Tamanho de pedaço recomendado pela Cloudflare:** não achei fonte; também **não li Queues nem Workflows** (seção 5.1).
10. **Franquia de 50 milhões de linhas escritas:** a página do D1 não diz com todas as letras se é por conta ou por banco; com um banco por Empresa isso muda a conta (seção 4.4).
11. **Peso do pacote do Worker com cada leitor** de planilha e **limite de corpo de 100 MB** conforme o plano da zona usada (domínio da Empresa ou `workers.dev`) (seção 3).
12. **Excel:** o comportamento medido é de **uma** instalação (Excel 16.0, Windows 11, português do Brasil, separadores do sistema). Não testei Excel para Mac, Excel na web, versões antigas, Google Planilhas nem LibreOffice, nem a configuração com "Use system separators" desligado; a Microsoft não tem, entre as páginas que consegui ler, uma sobre CSV UTF-8 (a de "Save a worksheet as a CSV file" devolveu 404) (seção 7).
13. **Sistema de datas 1904** nas bibliotecas de planilha; e a OWASP sem data de publicação (seções 6 e 7.4).
14. **GS1:** as páginas web de GTIN e dígito verificador devolveram 403; não li as regras de atribuição de GTIN por variação de embalagem nem sobre GTIN de peso variável (seção 8).
15. **Geocodificação de endereço brasileiro:** nenhuma fonte primária trata de CEP ou abreviação no Nominatim; não há amostra de endereços reais para medir taxa de acerto, e não consultei o Nominatim (seção 9).
16. **Rascunho do IETF do `Idempotency-Key`** pode mudar antes de virar padrão; a API REST do D1 não aceita essa chave (seção 5.2).
17. **Várias páginas foram lidas por ferramenta que as resume** (marcadas em "Fontes"): as citações curtas entre aspas vieram dela a partir do texto da página; os pontos que sustentam números e limites do D1 e do Workers foram conferidos no arquivo-fonte da documentação.

## Como medi

Tudo foi feito em 09/12/2026, no computador de desenvolvimento (Windows 11 Pro 10.0.26300, Node v24.12.0, configuração regional português do Brasil), em pastas do diretório de rascunho da sessão, **fora do repositório** (pasta temporária da sessão do assistente): `v1-importacao\repo` (clone raso da v1, só leitura), `medicao` (projeto npm descartável com os pacotes e os scripts de teste), `fontes` (arquivos-fonte da documentação e o PDF da GS1), `scripts` e `excel-teste` (automação do Excel). Nada foi instalado globalmente; os pacotes foram instalados com `--ignore-scripts`. **Nada do código da v1 foi executado**; onde reproduzi a lógica dela, reescrevi à mão. Nenhum dado real foi usado: as planilhas de teste são sintéticas (nomes e códigos inventados). Nenhum pedido foi enviado ao Nominatim.

- **M1, `cellText` e cabeçalhos:** reescrevi à mão a lógica de `pdvImport.ts:70-79` e gravei com o ExcelJS 4.4.0 uma planilha com células de texto rico, fórmula, erro, data, hiperlink, booleano, número, número com formato `00000`, número de 20 dígitos e texto com espaços; li de volta e apliquei a função. Comparei os cabeçalhos com e sem acento decomposto.
- **M2, tamanhos:** `esbuild` 0.28.2 (`bundle`, `minify`, ESM, `platform: browser`) sobre um arquivo de uma linha que importa a biblioteca, mais os arquivos já minificados dos pacotes; gzip nível 9 e brotli qualidade 11 do Node.
- **M3, tempo e memória de leitura:** arquivos gerados pelo ExcelJS com 9 colunas e 5.000 e 20.000 linhas (código como texto com zeros e como número com formato `000000`). Cada biblioteca roda em **processo Node novo**, 5 leituras seguidas do arquivo já em memória; "primeira leitura" inclui o carregamento do módulo; "mediana" é a 3ª das 5 ordenadas; "pico" é o maior `rss` visto entre as leituras (o processo vazio parte de 35 MB). Versões: ExcelJS 4.4.0, SheetJS 0.18.5 (npm) e 0.20.3 (tarball da CDN, instalado com apelido), `read-excel-file` 9.3.25, PapaParse 5.7.1, `csv-parse` 7.0.3.
- **M4, leitura dentro do `workerd`:** o mesmo arquivo de 5.000 linhas enviado por `POST` a um Worker empacotado (`esbuild`, `platform: neutral`) e rodado no Miniflare 4.20260730.0 (data de compatibilidade 2026-08-01, `nodejs_compat`); 4 pedidos seguidos; o tempo é o de relógio medido **fora**, em volta do `dispatchFetch` (o relógio dentro do Worker não avança durante cálculo). O Miniflare 5.20261207.1 também foi instalado, mas a forma de configuração dele mudou e não a usei.
- **M5, CSV:** `bom.mjs` leu arquivos CSV de teste (5.000 linhas, `;`, vírgula decimal) em três codificações (UTF-8, UTF-8 com BOM, Windows-1252) com `TextDecoder`, PapaParse e `csv-parse`.
- **M6 e M7, D1 local:** Miniflare 4.20260730.0 com um D1 local. **M6** chamou o D1 a partir do Node (limites, upsert, `RETURNING`, atomicidade, `rows_written`); **M7** chamou o D1 de **dentro** de um Worker (tabela com chave primária inteira, índice único em `clifor` e índice em `lote`; 5.000 linhas de 7 colunas). Tempos de relógio medidos fora, pelo `dispatchFetch`. A tabela e as linhas são inventadas. O D1 local é uma simulação: **não** mede rede nem gravação durável do D1 de produção.
- **M8, .NET:** `CultureInfo` de `pt-BR` e `en-US` no PowerShell 5.1.
- **M9, `npm audit`:** no projeto de medição, em 09/12/2026 (13 avisos no total, 6 moderados e 7 altos; os de `miniflare`, `sharp`, `undici` e `ws` são do ambiente de teste e **não** são citados como achado sobre as bibliotecas de planilha).
- **M10, injeção de fórmula:** `unparse` do PapaParse com e sem `escapeFormulae`; ExcelJS gravando `=1+1` como texto e como fórmula, e leitura do XML da planilha.
- **M11, Excel:** Excel 16.0 por automação COM (PowerShell), invisível, sem alertas, com pastas de trabalho novas e arquivos CSV sintéticos: salvar como `xlCSV`, `xlCSVUTF8` e `xlCSVMSDOS`; abrir CSV (`;`) em UTF-8 sem BOM, UTF-8 com BOM e Windows-1252; abrir CSV separado por vírgula; ler `Value2`, `Text`, `NumberFormat` e `HasFormula`; testar número de 13 e de 18 dígitos e texto `=1+1`. As pastas de trabalho foram fechadas sem salvar e o Excel foi encerrado.
- **M12, GTIN:** função minha de dígito verificador sobre o exemplo da Tabela 7-9 da GS1 e sobre um GTIN-13 de teste.

## Fontes

Tipo **P** = fonte primária (documentação, código-fonte, norma ou registro do próprio projeto ou da organização). "Resumida" marca página lida por ferramenta que a resume; "arquivo-fonte" marca texto lido sem resumo.

**v1 e registros**

- **S1** — Repositório da v1, commit `0db25f9` (14/09/2026), clone raso lido sem executar nada: `https://github.com/lukaswidmer18-dotcom/SISTEMA-CONTROLE-DE-PDV`. Tipo P.
- **S2** — Registro do npm, `npm view` e `https://registry.npmjs.org/<pacote>` para `xlsx`, `exceljs`, `read-excel-file`, `papaparse` e `csv-parse`, em 09/12/2026 (versão, datas, licença, dependências). Tipo P.
- **S7** — OSV (`https://api.osv.dev/v1/query`, consulta por pacote npm), em 09/12/2026; agregador de avisos, lido direto. Tipo P para a base; cada aviso foi conferido em S4 a S6 quando citado como fato.
- **S10** — API pública do GitHub (`https://api.github.com/repos/exceljs/exceljs`, `SheetJS/sheetjs`, `mholt/PapaParse`, `adaltas/node-csv`): arquivado, `pushed_at`, issues abertas, licença, último commit, em 09/12/2026. Tipo P.

**Bibliotecas e avisos de segurança**

- **S3** — SheetJS, instalação no Node: `https://docs.sheetjs.com/docs/getting-started/installation/nodejs`. Tipo P. Resumida.
- **S4** — GitHub Advisory GHSA-4r6h-8v6p-xvw6 (CVE-2023-30533): `https://github.com/advisories/GHSA-4r6h-8v6p-xvw6`. Tipo P. Resumida.
- **S5** — GitHub Advisory GHSA-5pgg-2g8v-p4x9 (CVE-2024-22363): `https://github.com/advisories/GHSA-5pgg-2g8v-p4x9`. Tipo P. Resumida.
- **S6** — GitHub Advisory GHSA-8cw4-87c7-c6xx (CVE-2026-85063, `csv-parse`): `https://github.com/advisories/GHSA-8cw4-87c7-c6xx`. Tipo P. Resumida.
- **S8** — `CHANGELOG.md` dentro do tarball do SheetJS 0.20.3 (`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`), lido no arquivo. Tipo P.
- **S9** — `README.md` e `package.json` dos pacotes instalados (ExcelJS, SheetJS, `read-excel-file`) e `papaparse.js`, lidos nos arquivos. Tipo P.

**Cloudflare (lidos no arquivo-fonte do repositório de documentação, `https://raw.githubusercontent.com/cloudflare/cloudflare-docs/production/src/content/docs/...`; páginas publicadas em `developers.cloudflare.com`)**

- **S11** — D1, Limits: `https://developers.cloudflare.com/d1/platform/limits/`. Tipo P. Arquivo-fonte.
- **S12** — D1, Pricing, e o trecho compartilhado `d1-pricing`: `https://developers.cloudflare.com/d1/platform/pricing/`. Tipo P. Arquivo-fonte.
- **S13** — D1, Workers Binding API (`batch()`): `https://developers.cloudflare.com/d1/worker-api/d1-database/`. Tipo P. Arquivo-fonte.
- **S14** — D1, Prepared statements (`bind`, 100 parâmetros): `https://developers.cloudflare.com/d1/worker-api/prepared-statements/`. Tipo P. Arquivo-fonte.
- **S15** — D1, SQL statements (transações e compatibilidade com SQLite): `https://developers.cloudflare.com/d1/sql-api/sql-statements/`. Tipo P. Arquivo-fonte.
- **S16** — D1, Retry queries (idempotência): `https://developers.cloudflare.com/d1/best-practices/retry-queries/`. Tipo P. Arquivo-fonte.
- **S17** — D1, Return objects (`meta.rows_written`): `https://developers.cloudflare.com/d1/worker-api/return-object/`. Tipo P. Arquivo-fonte.
- **S18** — D1, Import and export data ("Statement too long"): `https://developers.cloudflare.com/d1/best-practices/import-export-data/`. Tipo P. Arquivo-fonte.
- **S19** — D1, Debug D1 (lista de erros): `https://developers.cloudflare.com/d1/observability/debug-d1/`. Tipo P. Arquivo-fonte.
- **S20** — D1, Query JSON (`json_each`): `https://developers.cloudflare.com/d1/sql-api/query-json/`. Tipo P. Arquivo-fonte.
- **S21** — Workers, Limits: `https://developers.cloudflare.com/workers/platform/limits/`. Tipo P. Arquivo-fonte (também lida resumida).
- **S22** — Workers, Request API: `https://developers.cloudflare.com/workers/runtime-apis/request/`. Tipo P. Arquivo-fonte.
- **S41** — D1, Time Travel: `https://developers.cloudflare.com/d1/reference/time-travel/`. Tipo P. Arquivo-fonte.
- **S42** — D1, Foreign keys: `https://developers.cloudflare.com/d1/sql-api/foreign-keys/`. Tipo P. Arquivo-fonte.

**Drizzle e SQLite**

- **S23** — Drizzle, Batch API (SQLite): `https://orm.drizzle.team/docs/sqlite/batch-api`. Tipo P. Resumida. (A página `https://orm.drizzle.team/docs/batch-api` trata só de PostgreSQL.)
- **S24** — Drizzle, Insert (upsert, `onConflictDoUpdate`, `returning`): `https://orm.drizzle.team/docs/insert`. Tipo P. Resumida.
- **S25** — Drizzle, guia de Upsert: `https://orm.drizzle.team/docs/guides/upsert`. Tipo P. Resumida.
- **S26** — Drizzle, issue #2479 (D1 "too many SQL variables"): `https://github.com/drizzle-team/drizzle-orm/issues/2479`. Tipo P. Resumida.
- **S27** — SQLite, UPSERT: `https://sqlite.org/lang_upsert.html`. Tipo P. Resumida.
- **S28** — SQLite, RETURNING: `https://sqlite.org/lang_returning.html`. Tipo P. Resumida.

**Idempotência**

- **S36** — IETF, rascunho `draft-ietf-httpapi-idempotency-key-header` (revisão 09): `https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/`. Tipo P. Resumida.
- **S37** — Stripe, Idempotent requests: `https://docs.stripe.com/api/idempotent_requests`. Tipo P (documentação do fornecedor). Lida no texto devolvido.

**Planilha injetada, CSV e Excel**

- **S29** — OWASP Community, CSV Injection: `https://community.owasp.org/attacks/CSV_Injection` (redirecionada de `owasp.org/www-community/attacks/CSV_Injection`). Tipo P. Resumida.
- **S30** — Microsoft, Import or export text (.txt or .csv) files: `https://support.microsoft.com/en-us/office/import-or-export-text-txt-or-csv-files-5250ac4c-663c-47ce-937b-339e391393ba`. Tipo P. Resumida.
- **S31** — Microsoft, Keep leading zeros and large numbers: `https://support.microsoft.com/en-us/office/keep-leading-zeros-and-large-numbers-1bf7b935-36e1-4985-842f-5dfa51f85fe7`. Tipo P. Resumida.
- **S32** — Microsoft, File formats that are supported in Excel: `https://support.microsoft.com/en-us/office/file-formats-that-are-supported-in-excel-0943ff2c-6014-4e8d-aaea-b83d51d46247`. Tipo P. Resumida.
- **S33** — Microsoft, Date systems in Excel: `https://support.microsoft.com/en-us/office/date-systems-in-excel-e7fe7167-48a9-4b96-bb53-5612a800b487`. Tipo P. Resumida.
- **S34** — RFC 4180, Common Format and MIME Type for CSV Files: `https://www.rfc-editor.org/rfc/rfc4180`. Tipo P. Resumida.

**GS1**

- **S35** — GS1 General Specifications, Release 26.0, ratificada em jan/2026 (PDF de 579 páginas, texto extraído com `pdftotext`): `https://ref.gs1.org/standards/genspecs/`. Tipo P. Arquivo-fonte.

**Geocodificação**

- **S38** — Nominatim, Search API: `https://nominatim.org/release-docs/latest/api/Search/`. Tipo P. Resumida.
- **S39** — Nominatim, Postcodes: `https://nominatim.org/release-docs/latest/customize/Postcodes/`. Tipo P. Resumida.
- **S40** — Wiki do OpenStreetMap, "Pt:Key:addr:*/Convenções Brasil": `https://wiki.openstreetmap.org/wiki/Pt:Key:addr:*/Conven%C3%A7%C3%B5es_Brasil`. Tipo P. Resumida.

**Não li (só apareceram em resultado de busca):** páginas de terceiros e fóruns sobre "CSV UTF-8" no Excel, sobre limite de parâmetros do D1 com Drizzle e sobre CEP no OpenStreetMap do Brasil; não foram usadas como fato.
