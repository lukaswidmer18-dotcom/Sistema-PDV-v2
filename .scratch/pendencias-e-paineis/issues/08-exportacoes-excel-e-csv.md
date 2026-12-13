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
