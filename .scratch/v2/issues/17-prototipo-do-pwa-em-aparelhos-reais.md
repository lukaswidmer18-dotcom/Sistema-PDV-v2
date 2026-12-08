# Protótipo do PWA em aparelhos reais

Type: prototype
Status: open
Map: ../map.md

## Question

A decisão PWA (ticket "Stack do PWA do Promotor") se apoia em fatos de especificação e em relatos de tracker, e a pesquisa `docs/research/2026-12-capacidades-do-pwa.md` listou treze lacunas que só aparelho real resolve. Montar um PWA descartável, o menor possível, e rodar nele os sete testes abaixo em um iPhone e em um Android intermediário. O resultado confirma a decisão ou reabre o ticket "Stack do PWA do Promotor".

O que o protótipo tem: HTTPS, manifesto, service worker, uma tela com botão de câmera ao vivo (`getUserMedia` e canvas, com marca d'água de data, hora e posição), uma fila de fotos em IndexedDB e um botão de envio para um endpoint de teste. Como a v2 roda na Cloudflare (ticket "Backend, banco e hospedagem"), o protótipo sobe num Worker em `workers.dev`, com um D1 e um bucket R2 de teste atrás do endpoint, para o teste 7 medir o caminho real. Código descartável, fora do repositório da v2 ou numa pasta que não vira produto.

| # | Teste | Aparelho | Reabre o ticket "Stack do PWA" se... | Alimenta |
|---|---|---|---|---|
| 1 | Posição com a tela bloqueada e o app em segundo plano, com economia de bateria ligada (Samsung, Xiaomi ou Motorola); ver se a posição volta sozinha ao reabrir | Android | a posição não voltar ao reabrir o app no início da Visita | Jornada, localização e LGPD |
| 2 | Prompt de permissão de câmera e de localização a cada abertura do app instalado; trocar de rota e bloquear a tela com a câmera ativa | iPhone (iOS 26 ou 27) | o prompt aparecer mais de uma vez dentro de uma Visita, mesmo com o fluxo de fotos em uma tela só | Fluxo da Visita |
| 3 | Fila em IndexedDB parada por mais de 7 dias, com o app instalado e sem abrir | iPhone | os dados forem apagados com o app instalado | Modelo de sincronização offline |
| 4 | Envio de 20 fotos com o app fechado logo depois de enfileirar | iPhone e Android | (só informa) o esperado é não enviar no iPhone; medir quanto o Android conclui com Background Sync | Modelo de sincronização offline |
| 5 | Fluxo de 30 a 40 fotos seguidas com marca d'água, em um iPhone mais antigo da frota | iPhone antigo | a página cair ou a foto sair sem marca d'água, mesmo reduzindo a resolução | Fluxo da Visita |
| 6 | Restaurar backup do iCloud ou do Google em aparelho novo e ver se a chave do Aparelho volta | iPhone e Android | (só informa) define quantos pedidos de Liberação esperar na troca de celular | Vínculo do Aparelho (regra de Liberação) |
| 7 | Latência do Brasil até o Worker, o D1 e o R2 da Cloudflare: gravar um registro de Visita e enviar uma foto de ~500 KB, em wi-fi e em 4G de campo, de pelo menos duas cidades; anotar onde a Cloudflare colocou o D1 | Android e iPhone | (só informa) os números vão ao dono do produto; se o tempo de gravar ou de enviar a foto inviabilizar o uso em campo, reabre o ticket "Backend, banco e hospedagem". O limite aceitável é definido com o dono do produto ao ver os números | Backend, banco e hospedagem; Modelo de sincronização offline |

Valores iniciais do ticket "Modelo de sincronização offline" (06/12/2026) que os testes informam: foto de lado maior 1600 px, JPEG 0,75, alvo de 250 a 500 KB (o teste 7 e o teste 4 usam esse tamanho); aviso da fila aos 150 MB e bloqueio de nova Visita aos 300 MB (o teste 3 mostra se o IndexedDB aguenta e quanto sobrevive); `persist()` pedido ao instalar (lacuna 7 da pesquisa); envio a cada 60 s com o app aberto. Se o teste 4 mostrar que o Background Sync do Android envia pouco, o ticket não reabre: só reforça o aviso de pendência.

Pendências para começar:
- O dono do produto **não confirmou** se tem acesso a um iPhone (iOS 26 ou 27), a um iPhone mais antigo e a um Android intermediário com economia de bateria de fabricante. Sem iPhone, os testes 2, 3 e 5 ficam "não garantidos" e a decisão PWA no iPhone segue com o risco registrado.
- O dev é Windows, sem Mac: depurar o iPhone é limitado (o Web Inspector do Safari está no Mac). O Android depura pelo Chrome remoto, por cabo.

Insumo do ticket resolvido "Jornada, localização e LGPD" (07/12/2026): (1) a posição é lida no início e no fim da Jornada, na Foto de fachada e no encerramento da Visita, e **não** no início da Visita; no teste 1, "reabrir o app no início da Visita" vale como "reabrir o app para a Foto de fachada". (2) Só a Foto de fachada leva coordenada na marca d'água; as outras levam data, hora e loja, então nos testes 5 e na tela de câmera do protótipo a posição só precisa aparecer na foto de fachada. (3) Sugestão, sem decisão do dono do produto: anotar nos testes de posição a `accuracy` e o tempo até a melhor leitura, esperando até cerca de 20 s dentro de uma loja, porque os limites do ticket "Antifraude" (1 km, 500 m e 100 m) dependem disso; os sete testes atuais não medem isso.

Quando resolvido, o ticket registra o resultado de cada teste (passou, falhou, não testado e por quê) e linka o protótipo como asset.

Insumo do ticket resolvido "Provedor de mapa do painel" (07/12/2026): se a escolha for MapLibre (mapa vetorial por WebGL, ~467 kB), vale testar a abertura do mapa no Android de entrada e no iPhone do Supervisor (WebGL, memória, tempo de abertura) e se o service worker (Workbox) deixa os tiles de terceiro passarem sem cache indevido. Só entra se o ticket "Escolher o provedor do mapa" ainda não tiver descartado o mapa embutido.

Atualização de 08/12/2026 (ticket "Escolher o provedor do mapa"): o insumo do MapLibre acima **cai**. O app do Promotor e o do Supervisor não têm mapa na fase 1 (a Visita usa um diagrama em SVG), e o mapa dos PDVs é Leaflet com tiles da OSM só no painel. Nada de mapa a testar neste protótipo.

Insumo do ticket resolvido "Autenticação e sessão" (08/12/2026): (1) o Worker de teste precisa estar em conta com Workers Paid, porque o hash de senha (scrypt do `node:crypto`, N=2^15, r=8, p=3) passa dos 10 ms de CPU do plano Free; medir o tempo de CPU real de um login (a medição local foi de ~150 ms) antes de fechar os parâmetros. (2) No teste 7, medir também a leitura de sessão no D1 de controle a partir do Brasil, porque cada requisição lê uma vez. (3) Verificar se a regra de rate limiting da zona vale para o domínio do Worker; se não valer, o fallback é o binding de Rate Limiting. Os três só informam; nenhum reabre o ticket "Stack do PWA do Promotor".

Insumo do ticket resolvido "Notificações" (08/12/2026): o canal dos avisos é Web Push, e o protótipo ganha um teste 8, que **só informa** (o item reabre a decisão do canal, não a do PWA). Montar o aviso no Worker com `@block65/webcrypto-web-push` (cifra `aes128gcm`) e, se não aceitar, `web-push-neo`. Em um Android intermediário com economia de bateria de fabricante (Samsung, Xiaomi ou Motorola) e em um iPhone com o app instalado, medir: (a) o aviso chega com a tela bloqueada e o app fechado, e em quanto tempo, com urgência alta e com normal; (b) chega depois de dias sem abrir o app; (c) a Tela de Bloqueio do iPhone mostra o texto como esperado e a permissão não é revogada por aviso sem notificação visível; (d) um byte errado na cifra faz o serviço responder 201 e o navegador descartar, então conferir que o aviso apareceu e não só o código de resposta; (e) 404 ou 410 aparecem ao revogar a permissão. No computador, conferir que o painel recebe com o navegador aberto em Chrome e Edge (Firefox só se o Admin o usar). Se o Android com economia de bateria perder avisos com frequência, o item 7 da decisão de Notificações reabre.
