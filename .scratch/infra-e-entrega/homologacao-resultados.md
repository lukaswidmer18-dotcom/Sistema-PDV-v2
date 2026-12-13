# Resultado da homologação (ticket 01)

Ambiente: https://sistema-pdv-v2-staging.lukaswidmer18.workers.dev. Só dados fictícios. Nunca rode isto em produção.

Roteiro de origem: `docs/runbooks/roteiro-teste-homologacao.md` (seções 6 a 10). Este arquivo só registra o resultado; os passos estão lá.

**Como marcar:** `passou`, `falhou` ou `não testado`. Quando não passou, escreva o motivo na coluna Nota. Falha vira ticket novo em `.scratch/` ou comentário no ticket 01; não corrija nada sem registro.

**Quem e quando:** preencher ao lado de cada bloco.

## Antes de começar

| Verificação | Resultado | Nota |
|---|---|---|
| `/api/health` da homologação responde 200 e banco conectado | passou (13/12/2026, por curl) | |
| `/api/me/month` responde 401 sem login (a rota do "Seu mês" existe na homologação) | passou (13/12/2026, por curl) | prova que a rota está publicada, não que a tela funciona |
| Admin da homologação consegue entrar | | senha do responsável, ou `npm run reset:admin -- --mode staging` |
| Promotor de teste criado em Promotores, com Aparelho que será usado | | entra de novo no celular que vai usar |

## Seção 6. Importar planilhas

| Passo | Resultado | Nota |
|---|---|---|
| 1. Modelo de Regiões, 2 linhas; conferência mostra Novos/Atualizados/Sem mudança/Com erro e não grava | | |
| 2. Gravar; reenviar o mesmo arquivo vira tudo "Sem mudança", sem lote novo | | |
| 3. Ordem Produtos, PDVs, Produtos por PDV, Promotores, Rotas | | |
| 3a. Clifor repetido recusa todas as linhas repetidas | | |
| 3b. Região inexistente | | |
| 3c. Coluna obrigatória ausente recusa o arquivo | | |
| 3d. Célula começando com `=` | | |
| 4. "Baixar linhas com erro" traz a coluna "Erro" | | |
| 5. Senhas provisórias aparecem uma vez; entrar com um Promotor exige trocar a senha | | apague o arquivo baixado |
| 6. Rota: erro derruba a Rota do Promotor e dia; dia passado é erro; PDV removido não volta | | |
| 7a. CSV do Excel em português (`;`, Windows-1252) | | só havia arquivos gerados por código |
| 7b. .xlsx salvo pelo Excel real | | |
| 8. 5.000 PDVs e Rota grande; 100 Promotores | | marque `não testado` se não houver como medir |

## Seção 7. Classe, Frequência e PDVs em atraso

| Passo | Resultado | Nota |
|---|---|---|
| 1. Classe A, B ou C em alguns PDVs; sem Classe vale C | | |
| 2. "PDVs em atraso": lista, filtros (Região, Classe, Promotor), tabela 7/14/30; só o Admin salva | | |
| 3. Concluir uma Visita tira o PDV da lista; "vence hoje" difere de "em atraso" | | |
| 4. Nova rota mostra "PDVs sugeridos" e adicionar não grava sozinho | | |
| 5. Supervisor vê só a Região e não edita; Diretoria só contagens; Promotor nada | | |

## Seção 8. Nota de Execução Perfeita

| Passo | Resultado | Nota |
|---|---|---|
| 1. Visita com Ruptura, Validade e Preço; nota e Pilares 50/30/20 no detalhe | | |
| 2. Desempenho: Nota média; incompleta ou anulada vira "Sem nota", não 0 | | |
| 3. "Todos disponíveis": 100 com a marca; 0 sem Ruptura e sem marca; 422 com Ruptura ou "Não encontrei produtos" | | |
| 4. Ranking (Admin): Posição e Ranking; "Sem posição" com motivo; precisa de Rota de dia fechado | | exige esperar depois das 03:00 |
| 5. "Seu mês" (Promotor): cartão na Rota, nenhum nome ou nota de colega, some sem conexão; "Ver nota" no Histórico | | |
| 6. Visita anterior à 0028 aparece como "nota pendente" | | |

## Seção 9. Vínculo do Aparelho

| Passo | Resultado | Nota |
|---|---|---|
| 1. Primeiro acesso do Promotor; Admin vê o Aparelho com rótulo grosseiro | | |
| 2. Outro navegador ou celular: 403 `device_not_authorized` com Código de 6 caracteres; Admin vê o mesmo código; senha errada não cria pedido | | |
| 3. Depois de Liberar, o Aparelho antigo só envia pendências por 7 dias (403 `device_sync_only`) | | |
| 4. Desvincular exige nova Liberação, inclusive o mesmo Aparelho | | |
| 5. Limpar dados, reinstalar o PWA ou trocar de navegador gera outro Aparelho (iPhone e Android instalados) | | |

## Seção 10. Rotinas agendadas (Cron)

| Passo | Resultado | Nota |
|---|---|---|
| 1a. `POST /api/master/scheduled/run` com `{ "companyId": "<id>" }` (sessão de Master) | | |
| 1b. `GET /api/master/scheduled/runs` mostra a execução | | |
| 1c. Segunda execução seguida devolve `closed` igual a 0 | | |
| 2. Jornada de teste vencida: `ended_by_system=1`, `end_reason='esquecida'`; Visita esquecida cai na Revisão | | |
| 3. Execução real do Cron `7 * * * *` conferida em "execuções agendadas" | | nunca foi conferida antes |

## Promotor no celular (`docs/runbooks/promotor-offline.md`)

| Item | Android real | iPhone real |
|---|---|---|
| Instalar na tela inicial | | |
| Modo avião | | |
| Botão Voltar do Android | | n/a |
| GPS negado | | |
| Sessão expirada | | |
| Tela de 360 px | | |

Aparelhos usados (modelo e versão do sistema), ou registre que faltou aparelho:

## Falhas encontradas

| Onde | O que aconteceu | Ticket ou comentário |
|---|---|---|
| | | |

## Fechamento

- [ ] Todos os passos acima têm resultado
- [ ] Cada falha virou ticket ou comentário
- [ ] Mapa e README refletem o novo estado
