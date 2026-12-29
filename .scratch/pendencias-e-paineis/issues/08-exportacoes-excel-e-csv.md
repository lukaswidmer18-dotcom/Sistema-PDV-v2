# 08: Exportações em Excel e CSV com registro

**What to build:** Admin e Supervisor ganham um botão "Exportar" nas listas e relatórios em tabela, que gera Excel (.xlsx) ou CSV no navegador com as mesmas colunas, filtros e escopo da tela, mais uma aba "Filtros" (período, filtros ativos, data e hora da geração, "dados até hh:mm" e o aviso de troca de pesos). A Diretoria exporta só os agregados da visão dela; o Promotor nunca exporta. Antes de gerar o arquivo, o cliente pede ao servidor, que grava o registro de exportação (quem, perfil, relatório, filtros, número de linhas, instante, sem o conteúdo) e devolve as linhas que o perfil pode levar. Célula que começa com `=`, `+`, `-` ou `@` sai com prefixo para nunca virar fórmula. Coordenada e posição individual nunca saem em lista. O registro fica 12 meses; o Admin lê o da Empresa dele (inclusive o que o Supervisor exportou) na aba "Exportações" da Auditoria; o da Diretoria fica no banco de controle, sem tela. O registro mostra que a exportação foi pedida, não que o arquivo foi salvo. O limite de linhas por arquivo sai de um teste de carga feito neste ticket.

**Blocked by:** 05 (Resumo do Supervisor e da Diretoria: define os agregados que a Diretoria exporta).

**Status:** ready-for-agent

- [ ] O Admin exporta a lista de Visitas em Excel e em CSV com as colunas e filtros da tela, e o arquivo tem a aba "Filtros" com os campos descritos.
- [ ] O Supervisor exporta só as Regiões dele; um teste confirma que linhas de outra Região nunca chegam ao arquivo.
- [ ] A Diretoria exporta só agregados (sem linha de Promotor nem de Visita); o Promotor recebe recusa ao pedir exportação.
- [ ] Toda exportação grava um registro (quem, perfil, relatório, filtros, linhas, instante), sem conteúdo do arquivo; o Admin o lê na aba "Exportações" da Auditoria, inclusive o que o Supervisor exportou.
- [ ] Um valor de célula começando com `=`, `+`, `-` ou `@` sai com prefixo; teste lê o arquivo gerado de volta e confirma.
- [ ] Nenhum arquivo contém coordenada nem posição individual em lista.
- [ ] O registro de exportação tem retenção de 12 meses (coberta pela rotina agendada de retenção ou documentada como pendência explícita para ela).
- [ ] Um teste de carga com cerca de 42 mil linhas registra o limite de linhas por arquivo que o navegador aguenta e a decisão resultante (limite aplicado na tela ou aviso), sem gerar arquivo no servidor.
- [ ] Admin da Empresa A nunca exporta nem lê registro da Empresa B.

## Implementação (29/12/2026)

Branch `feat/exportacoes-e-auditoria`, migration `0059_export_log.sql` (só cria tabelas: `export_log` no banco da Empresa, `directorate_export_log` no de controle).

- **Telas com "Exportar":** Visitas; Conteúdo (Caixas abertas, Validade, Ruptura, Preço); PDVs em atraso; Desempenho (por Promotor, Nota por PDV, Nota por Região); Usuários, PDVs, Produtos e Regiões (só Admin, respeitando a busca); Justificativas e Revisão (a aba escolhida); Pendências (a lista do contador aberto, inteira). Diretoria: Desempenho por Região e PDVs em atraso por Classe.
- **Sem "Exportar":** Aparelhos, Rotas, Degustação, Planejador, Resumo e as telas de configuração. GPS e os registros da Auditoria e da Segurança não entram (posição individual nunca sai em lista).
- **Cadastros:** a exportação de PDVs não leva a coordenada que a tela mostra; a de Usuários leva o e-mail, como a tela.
- **CSV:** não tem abas; os filtros vão depois dos dados, após uma linha vazia.
- **Diretoria:** exporta os agregados das telas que existem hoje. O Resumo dela (ticket 05) não está pronto e fica sem exportação. A limpeza dos 12 meses do registro dela acontece quando ela exporta, não na rotina agendada.
- **Aviso de pesos:** nas exportações do Desempenho, quando há versão nova dos pesos criada dentro do período.

### Teste de carga (29/12/2026)

Edge sem tela, linhas fictícias de Visita, computador de desenvolvimento:

| Linhas | CPU | .xlsx | CSV |
| --- | --- | --- | --- |
| 20 mil | normal | 0,4 s, 14,6 MB | 0,1 s, 2,8 MB |
| 42 mil | normal | 0,4 s, 30,7 MB | 0,2 s, 5,8 MB |
| 20 mil | 6x mais lenta | 1,4 s | 1,0 s |
| 42 mil | 6x mais lenta | 3,3 s | 2,3 s |

A primeira rodada não terminou em 2 minutos: um formatador de data e número era criado a cada célula. Corrigido em `formatDate` e no CSV.

**Decisão:** teto de 20 mil linhas por arquivo; acima disso o servidor recusa e pede um período menor. O navegador aguenta 42 mil, mas o servidor não foi medido nesse volume (20 mil Visitas: cerca de 0,2 s e 5 MB de resposta, em SQLite local).

**Não verificado:** baixar o arquivo em celular real; tempo de CPU do Worker e limites do D1 em produção com 20 mil linhas. Botões de Admin, Supervisor e Diretoria conferidos no Edge sem tela, com dados fictícios.
