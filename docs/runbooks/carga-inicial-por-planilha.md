# Carga inicial dos cadastros por planilha

Implementa o ticket 27 ("Integração com o sistema comercial e carga inicial dos cadastros") na fase 1: o Admin da Empresa carrega Regiões, Produtos, PDVs, vínculos Produto-PDV, Promotores e Rotas por planilha (`.xlsx` ou CSV), com conferência antes de gravar. A integração automática com o sistema comercial continua fora (depende da tarefa 28).

Tela: Admin, menu Configuração, "Importar planilhas". API: `GET /api/imports`, `POST /api/imports/preview`, `POST /api/imports/commit` (`src/import-routes.ts`). Migration: `db/migrations/0027_import_batches.sql`.

## Procedimento do Admin

1. Entre como Admin da Empresa (ou, para suporte, o Master numa sessão de suporte da Empresa). Abra Configuração, "Importar planilhas".
2. Siga a ordem das etapas: **Regiões, Produtos, PDVs, Produtos por PDV, Promotores, Rotas**. Cada etapa só referencia o que a anterior já gravou: Região que não existe, PDV ou Produto inexistente é **erro** (a importação nunca cria o cadastro referido).
3. Em cada etapa, baixe o **modelo .xlsx** (aba "Dados" com o cabeçalho, uma **linha de exemplo inventada** e as colunas de código em formato Texto; aba "Instruções" com a etapa, o que fazer antes, a descrição de cada coluna e **de qual outra planilha vem a mesma informação**, por exemplo "Região" de PDVs é a coluna "Nome" de Regiões). Preencha a aba "Dados" (escreva por cima do exemplo ou apague-o; a conferência ignora a linha de exemplo e avisa) ou exporte o seu sistema para CSV. O cabeçalho fica na linha 1; a ordem das colunas é livre; caixa e acento do cabeçalho não importam. Só a primeira aba é lida.
4. Escolha o arquivo. A tela lê o arquivo no navegador e mostra a **conferência**, sem gravar nada: contagens (Novos, Atualizados, Sem mudança, Com erro, Avisos) e a lista de problemas com linha, coluna, valor lido e o que fazer.
5. Corrija o que for erro. "Baixar linhas com erro" entrega as linhas recusadas no mesmo layout, com a coluna "Erro", para corrigir e reenviar. Linhas válidas gravam; as com erro ficam de fora (exceção: Rotas, abaixo).
6. Se a conferência listar paradas de Rota de hoje em diante afetadas (mudar a Região ou desativar um PDV por planilha), marque a confirmação. Sem ela, o servidor recusa a gravação.
7. Clique em **Gravar**. A gravação é uma só transação: ou grava tudo, ou nada.
8. **Promotores**: a lista das senhas provisórias aparece **uma única vez** (copiar ou baixar CSV uma vez). Envie as senhas e apague o arquivo baixado. A senha vale 7 dias e uma entrada. Quem perder a senha: "Redefinir senha" em Usuários. O servidor guarda só o hash; a senha não vai para log, histórico nem auditoria.
9. O histórico "Importações" lista quem importou, quando, o arquivo (só o nome) e as contagens.

Reenviar a mesma planilha não duplica nada e não cria lote ("Sem mudança" em todas as linhas).

## Regras por planilha

| Planilha | Chave | Observações |
|---|---|---|
| Regiões | Nome (sem caixa, acento nem espaço extra) | Fuso opcional (padrão America/Sao_Paulo). O Supervisor é ligado à Região na tela. |
| Produtos | Código (texto; compara sem diferença de caixa) | Preço sugerido com vírgula ou ponto. Nome obrigatório só para criar. |
| PDVs | Clifor (texto; compara sem diferença de caixa) | Região por nome (inexistente ou inativa é erro; vazia grava com aviso "só o Admin verá"). UF das 27 siglas; Latitude e Longitude juntas e em faixa; coordenada fora do Brasil é aviso. |
| Produtos por PDV | par Clifor + Código do Produto | Ação: Vincular (padrão) ou Desvincular. Não desvincula par com Validade, Ruptura ou Preço de Visita registrados. |
| Promotores | login (Usuário, ou o Nome se vazio) | Só cria. "Já existe" (mesmo login e Região) e "indisponível" (login ocupado em qualquer Empresa, sem dizer onde) são erros. |
| Rotas | par Promotor (login) + data | Ver abaixo. |

Regras comuns (ticket 27, itens 10 e 11): atualiza só as colunas **preenchidas**; célula vazia não apaga e coluna ausente não mexe; registro que sumiu do arquivo nunca é tocado; **nada é excluído**; desativar só com Situação = Inativo explícita; chave repetida no arquivo recusa **todas** as linhas repetidas, com os números delas; valor fora do conjunto (UF, Situação, Ação, coordenadas) é erro; coluna obrigatória ausente recusa o arquivo inteiro; coluna desconhecida é ignorada com aviso; metade ou mais das linhas com erro gera o aviso "arquivo errado?" sem bloquear.

### Rotas

Cada par (Promotor, data) do arquivo **substitui a lista inteira** daquela Rota (Rota nova se não existe). A parada que sai é marcada como removida (mesmo mecanismo da edição à mão; motivo `import_replace`), nunca apagada, e nenhuma Visita é tocada. Decisões conservadoras desta implementação:

- Uma linha com erro **derruba a Rota inteira** (as outras linhas dela ficam de fora, com o motivo): gravar só parte das linhas trocaria a Rota por uma lista incompleta.
- Erros de linha: dia fechado (só vale de hoje em diante, no dia local da Região do Promotor), Promotor inexistente ou inativo, PDV inexistente, inativo ou fora da Região do Promotor, PDV repetido na Rota, Ordem inválida, Ordem preenchida em só algumas linhas da Rota, Ordem repetida.
- PDV que **já foi removido** daquela Rota antes **não volta por planilha** (a tabela `route_stops` tem unicidade por Rota e PDV e o gatilho de remoção é imutável): erro com a orientação de incluir pela tela de Rotas.
- PDV que sairia da Rota mas **já tem Visita** é erro: mantenha-o na lista.
- Aviso (e grava): PDV já está na Rota de outro Promotor no mesmo dia.
- O "dia marcado como sem Rota" e a "exceção da Repetição" do ticket 13 ainda não existem no código; quando existirem, a planilha de Rotas precisa respeitá-los. Também não há "revisão de Rota" (quem, quando, o que mudou) ainda: o registro é o do lote.

## Limites e gravação

| Limite | Valor | Motivo |
|---|---|---|
| Linhas com dados por arquivo | 5.000 | O ticket diz 10.000, provisório. 5.000 foi o medido localmente e cabe com folga numa gravação atômica única. Rever com o tamanho real que a tarefa 28 trouxer. |
| Tamanho do arquivo | 5 MB | Ticket 27. |
| Colunas / tamanho da célula | 30 / 500 caracteres | Defesa contra arquivo malformado. |
| Corpo da requisição | 6 MB | Recusado com 413. |
| Instruções por gravação | 900 | O máximo de instruções por `batch()` do D1 não é documentado e o D1 limita as consultas por invocação. Passou disso, a importação falha com a mensagem "divida o arquivo". Cargas iniciais (só criação) usam instruções de várias linhas (até 100 parâmetros) e cabem; reimportações que **atualizam** centenas de registros gastam uma instrução por registro. |
| Promotores por arquivo | 100 | Cada senha provisória custa um PBKDF2 (100 mil iterações) na CPU do Worker. |

Todos os `INSERT` são de várias linhas respeitando os **100 parâmetros por statement** do D1; todo SQL é parametrizado; tudo é escopado pela Empresa da sessão (`company_id`); a Empresa nunca vem do corpo.

**Atomicidade:** a confirmação recalcula o plano com o estado atual do banco e executa **uma única `batch()`** (transação do D1) com os cadastros e o registro do lote. O lote usa um identificador (UUID) enviado pelo navegador: reenviar a mesma confirmação devolve o resultado guardado (`alreadyApplied`) em vez de gravar de novo. Falha de gravação devolve 409 sem detalhes do banco, desfaz tudo e registra o motivo no servidor sem dado pessoal. Isso difere do ticket (pedaços com andamento na tela): optou-se pela transação única porque garante "tudo ou nada" e o limite de 5.000 linhas a permite.

**Promotores** gravam em dois bancos (Empresa e controle de login), que não compartilham transação. A gravação na Empresa vai primeiro; depois as linhas do login são inseridas numa `batch()` do banco de controle. Se esta falhar, os Promotores recém-criados são removidos e o lote fica `failed`; a tela pede para tentar de novo (novo identificador de lote). Só se também a limpeza falhar (dois erros seguidos) aparece a mensagem para redefinir a senha de cada um em Usuários.

## Leitura de .xlsx e CSV: escolha e motivo

O arquivo é lido **no navegador do Admin**; só a grade de texto vai ao servidor, que **interpreta e revalida tudo** (nomes de coluna, números, datas, códigos, referências, permissões). Motivos: uma zip bomb só pode esgotar a memória da aba de quem escolheu o arquivo, nunca o Worker; e o servidor continua sendo a única autoridade sobre o que grava.

**Sem dependência nova.** O ticket sugeria `read-excel-file` e PapaParse. Em 12/12/2026 o `read-excel-file` 9.3.26 (publicado em 11/12) tem 4 dependências (`saxen`, `fflate`, `worker-f`, `unzipper-esm`) e 2,8 MB; o PapaParse 5.7.1 tem 270 kB. Para ler a primeira aba de texto e números bastam cerca de 350 linhas próprias, que ficam sob nosso controle e testáveis sem navegador, então foram escritas à mão em vez de ampliar a cadeia de suprimentos:

- `src/import-zip.ts`: leitor mínimo de ZIP com **defesa contra zip bomb** (arquivo de até 5 MB; no máximo 200 entradas; tamanho declarado por entrada de até 30 MB e 60 MB no total; descompressão em fluxo via `DecompressionStream` cortada quando passa do declarado; CRC conferido; ZIP64, criptografia e métodos além de armazenado e deflate recusados; só as entradas necessárias são descomprimidas). Escreve também o ZIP "armazenado" do modelo.
- `src/import-xlsx.ts`: lê a primeira aba do workbook (textos compartilhados, texto em linha, números, booleanos; linhas puladas preservadas para manter a numeração dos erros) e escreve o modelo. **Nunca avalia fórmulas**: de uma célula com fórmula lê-se só o valor que o programa já guardou, como texto; sem valor guardado, vira vazio. No modelo gerado, todo texto é gravado como texto (`inlineStr`), mesmo se começar com `=`.
- `src/import-csv.ts`: CSV com `;`, `,` ou tabulação, aspas duplicadas, quebra de linha dentro de aspas, UTF-8 com ou sem BOM ou Windows-1252.
- Data lida de célula do Excel chega como número de série e é convertida no servidor (dia de calendário, sem fuso), ao lado de `dd/mm/aaaa` e `aaaa-mm-dd`.

**Injeção de fórmula na saída:** os arquivos que o sistema gera (linhas com erro, senhas dos Promotores) são CSV e passam por `neutralizeFormula` (`src/import-domain.ts`): texto que começa com `=`, `+`, `-`, `@`, tabulação ou retorno de carro leva um apóstrofo, **exceto número puro** (latitude negativa não é alterada). Na entrada, valor que começa com `=` é texto comum e nunca é avaliado.

## Auditoria e privacidade

`import_batches` (por Empresa) guarda: id, tipo, nome do arquivo, quem importou (id e nome no momento), `support_master_id` quando foi o Master em sessão de suporte, contagens (linhas, novos, atualizados, sem mudança, linhas com erro, avisos), status (`completed` ou `failed`), observação curta e data. **Não guarda a planilha, valores de célula nem senhas.** Não há "valores anteriores" para desfazer (ver abaixo). Na sessão de suporte, o middleware já registra a requisição na auditoria do Master.

## O que a primeira versão NÃO faz

- **Desfazer por lote** (ticket 27, item 12): não implementado. Por isso o lote não guarda valores anteriores. O Time Travel do D1 segue como emergência técnica, fora da tela.
- **Geocodificação** de PDV que só traz endereço (fila de 1 por segundo, "aguardando coordenada"): não implementada. A conferência avisa quantos PDVs novos ficam sem coordenada; o Admin digita latitude e longitude na tela de PDVs.
- **Classe do PDV**: a coluna grava A, B ou C (maiúscula ou minúscula). Célula vazia cria o PDV com C e nunca muda a Classe de um PDV que já existe. A conferência lista quem muda de Classe antes de gravar, e o histórico do lote guarda quantos mudaram. Valor fora de A, B e C é erro só daquela linha.
- **Baixar o cadastro atual** no layout do modelo para editar e reimportar: não implementado.
- **Gravação em pedaços com andamento** e fila assíncrona: não há (ver Limites).
- Promotor Terceiro, Supervisor, Admin e Diretoria não entram por planilha (a planilha cria só `promotor`).
- Rota: itens da seção "Rotas" marcados como inexistentes no código.

## Verificação que depende de ambiente real

Rodou só em testes locais (D1 simulado por `node:sqlite`, Worker real via `app.request`). Falta, em homologação: gravação de 5.000 PDVs e de uma Rota grande no **D1 real** (tempo, limite de instruções por `batch()`, CPU do PBKDF2 com 100 Promotores); abrir um `.xlsx` salvo por **Excel** (Windows e Mac), LibreOffice e Google Planilhas (os testes usam arquivos gerados por este código, por openpyxl e à mão, com textos compartilhados e em linha); CSV exportado por Excel em português (`;`, Windows-1252); a tela em navegador e aparelho reais (baixar modelo, escolher arquivo, baixar CSV de senhas, copiar). Zeros à esquerda do Clifor dependem do arquivo chegar em texto: o modelo vem em formato Texto, mas uma planilha antiga com Clifor numérico já perdeu os zeros antes de chegar aqui.
