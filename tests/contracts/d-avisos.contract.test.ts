import { contract, pendingFeature } from "./contract";

contract("d", "o aviso respeita preferências e nunca leva dado pessoal", () => {
  pendingFeature("o aviso só sai para quem ligou aquele tipo de aviso nas preferências", {
    criterion: "com o tipo desligado nas preferências do usuário, nenhuma notificação é enviada para ele; com o tipo ligado, é enviada",
    dependsOn: "ticket 25 (avisos) e acesso-e-termo (preferências de aviso)",
  });
  pendingFeature("o texto do aviso nunca leva nome, PDV, Região, coordenada nem nota", {
    criterion: "o corpo e o título enviados ao serviço de push, para cada tipo de aviso, não contêm nome de pessoa, nome de PDV, nome de Região, latitude, longitude nem nota semeados",
    dependsOn: "ticket 25 (avisos)",
  });
});
