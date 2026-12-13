import { contract, pendingFeature } from "./contract";

contract("e", "a fila offline nunca descarta registro", () => {
  pendingFeature("registro que o servidor recusa por erro passageiro continua na fila e é reenviado", {
    criterion: "com rede caindo, resposta 5xx e timeout, o registro permanece na fila com o mesmo identificador e sai só depois de confirmado pelo servidor",
    dependsOn: "fila-offline (spec .scratch/fila-offline)",
  });
  pendingFeature("registro recusado em definitivo fica visível para o Promotor, nunca some em silêncio", {
    criterion: "resposta 4xx de validação move o registro para 'precisa de atenção', com o motivo, e ele continua contado em 'N a enviar'",
    dependsOn: "fila-offline (spec .scratch/fila-offline)",
  });
  pendingFeature("fechar e reabrir o app, ou limpar o cache do service worker, não perde registro da fila", {
    criterion: "com registros na fila, recarregar o app e trocar a versão do service worker mantém todos eles, na mesma ordem",
    dependsOn: "fila-offline (spec .scratch/fila-offline)",
  });
});
