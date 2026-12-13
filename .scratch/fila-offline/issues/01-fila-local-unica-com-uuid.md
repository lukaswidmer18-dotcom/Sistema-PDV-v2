# 01: Fila local única com UUID que sobrevive à reabertura

**What to build:** Todo registro que o Promotor cria (Validade, Ruptura, Preço, resposta de Checklist, registro de foto, encerramento, encerramento incompleto e remoção) passa a ir para uma fila única e durável no aparelho, por usuário, com UUID próprio, UUID da Visita, número de sequência dentro da Visita, instante corrigido e bruto, versão do formato e estado (salvo no aparelho, enviando, confirmado, recusado). As duas caixas de hoje (a de texto e a de fotos) deixam de existir: a nova as substitui e converte o que houver nelas. O Promotor fecha o app, recarrega, reinicia o celular e a fila continua igual; em sessão de teste ele vê os itens guardados com o chip "N a enviar". O envio automático ainda é o de hoje (manual ou a cada ação); o novo envio é o ticket 02.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Existe um único armazenamento durável da fila, por usuário, com um registro por fato e UUID gerado no aparelho; cada registro guarda Visita, sequência, instante corrigido, instante bruto, versão do formato, conteúdo e estado.
- [ ] O instante corrigido usa a diferença medida contra o relógio do servidor no último contato; sem contato ainda, o app guarda só o bruto e marca que não há correção.
- [ ] Fotos guardam os bytes num armazenamento próprio ligado ao registro; o registro da foto leva metadados e hash, e a foto confirmada sai do aparelho.
- [ ] Na primeira abertura depois da atualização, os itens da caixa de texto e da caixa de fotos são convertidos para a fila nova sem perda; o original só é apagado depois de a leitura do novo conferir.
- [ ] Toda gravação é conferida por leitura depois de escrever; se a conferência falhar, o app avisa o Promotor e não finge que guardou.
- [ ] O app pede armazenamento persistente ao instalar e mostra se o pedido foi negado.
- [ ] Apagar e refazer um registro ainda na fila elimina o item antes do envio; se o item já foi enviado, a fila cria um registro de remoção.
- [ ] Reabrir o app depois de fechar, recarregar ou reiniciar mantém todos os itens, a ordem e os estados; o chip "N a enviar" reflete a fila nova.
- [ ] O "Sair" não apaga a fila.
- [ ] Testes de lógica pura cobrem criação, ordem, remoção, conversão das caixas antigas e leitura corrompida (item inválido é ignorado e reportado, os outros ficam); o teste de que fechar e reabrir não perde item usa o armazenamento injetado.
