# Stack do PWA do Promotor (Android e iPhone)

Type: grilling
Status: claimed
Blocked by: 01
Map: ../map.md

## Question

Decisão do dono do produto (06/12/2026): o app do Promotor da v2 será um **PWA** (acessado por link na internet e instalado na tela inicial), no Android e no iPhone, no lugar de app nativo (Capacitor ou React Native/Expo). Sem loja de aplicativos.

Falta decidir, com base na pesquisa de capacidades do PWA:

- Quais itens do escopo o PWA não entrega nem com mitigação (rastro contínuo de localização em segundo plano, identificador de hardware do Aparelho, detecção de GPS falso, foto garantidamente ao vivo, sincronização com o app fechado) e o que a v2 faz em cada um: aceitar o limite, trocar a regra de negócio ou voltar a avaliar um app nativo só para esse recurso?
- Como o PWA identifica o Aparelho para a regra de "um Aparelho por usuário" (revisa a resposta 5 do ticket "Vínculo do Aparelho ao usuário").
- Painel do Admin/Supervisor e app do Promotor são o mesmo PWA ou dois aplicativos web no mesmo repositório?
- Escolhas de base do front-end (React, empacotador, biblioteca de service worker e de armazenamento local), sem entrar no modelo de sincronização (ticket "Modelo de sincronização offline").
- Se vale um protótipo em aparelhos reais (Android e iPhone) antes de fechar, para foto ao vivo com marca d'água, armazenamento de fotos offline e GPS com a tela bloqueada.

Insumos:
- `docs/research/2026-12-capacidades-do-pwa.md` (pesquisa em andamento em 06/12/2026).
- `docs/research/2026-12-capacidades-nativas-do-app.md`: pesquisa do ticket resolvido "Capacidades nativas do app", feita para app nativo. Vale como contraste do que o nativo faria (segundo plano, ID do Aparelho, câmera) se algum item crítico for inviável no PWA.

## Comments

- 06/12/2026: a pergunta original era "Capacitor ou React Native/Expo". O dono do produto respondeu antes da rodada de perguntas escolhendo PWA, por isso o ticket foi reescrito. As cinco perguntas da primeira rodada (Mac, iPhone na fase 1, recursos obrigatórios, reuso entre painel e app, custos) ficaram sem resposta; as de Mac, conta de loja e licença de plugin perderam o sentido, e as de recursos obrigatórios e reuso voltam reformuladas depois da pesquisa.
