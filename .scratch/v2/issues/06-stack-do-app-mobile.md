# Stack do PWA do Promotor (Android e iPhone)

Type: grilling
Status: resolved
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
- `docs/research/2026-12-capacidades-do-pwa.md` (pesquisa de 06/12/2026, lida pelo dono do produto na conversa).
- `docs/research/2026-12-capacidades-nativas-do-app.md`: pesquisa do ticket resolvido "Capacidades nativas do app", feita para app nativo. Vale como contraste do que o nativo faria (segundo plano, ID do Aparelho, câmera) se algum item crítico for inviável no PWA.

## Answer

Resolvido com o dono do produto em 06/12/2026, sobre a pesquisa `docs/research/2026-12-capacidades-do-pwa.md`. O app do Promotor é um PWA instalado, e o que o navegador não entrega foi aceito ou trocado por regra de negócio, sem voltar ao app nativo.

1. **Sem rastro contínuo.** O PWA só recebe posição com o app visível (especificação do W3C; o WebKit não oferece localização em segundo plano). A localização é registrada só nos momentos-chave, com o app aberto: início e fim da Jornada, Foto de fachada e encerramento da Visita, com a precisão (`accuracy`) gravada junto. Wake Lock mantém a tela ligada durante a Visita. A lista exata de momentos, a retenção e quem vê ficam no ticket "Jornada, localização e LGPD". Rastro contínuo só existiria em app nativo e está fora de escopo.
2. **GPS falso sem detecção direta.** O navegador não informa localização simulada nem integridade do aparelho. Só heurística no servidor (salto impossível, precisão perfeita demais, IP longe do GPS, horário divergente). O resultado é Visita **marcada como suspeita**, nunca bloqueio automático. QR code no PDV como prova de presença fica fora da fase 1. O que cada sinal dispara é do ticket "Antifraude: sinais e consequências".
3. **Foto ao vivo sem galeria.** A foto entra só por câmera aberta dentro do PWA (`getUserMedia` e canvas), sem campo de arquivo. Marca d'água (data, hora, GPS, loja) queimada nos pixels; metadados assinados pela chave do Aparelho. Aceito que o navegador não prova que a câmera é real; o servidor detecta foto repetida por hash.
4. **Aparelho é uma instalação por usuário.** O vínculo é uma chave criptográfica não exportável, criada no primeiro uso, com a parte pública no servidor. Perder a chave (limpar dados, reinstalar, trocar de navegador ou de celular, ou o iPhone despejar o armazenamento) vira "Aparelho não reconhecido" e **exige Liberação do Admin**. Isso refaz a resposta 5 do ticket "Vínculo do Aparelho ao usuário". Limite aceito: o Promotor pode emprestar o celular desbloqueado e a chave continua valendo. Passkey fica para o ticket de login (entrar com biometria, não prova de aparelho).
5. **PWA instalado é obrigatório**, no Android e no iPhone. Fora do modo instalado (aba comum, ou iPhone com "Abrir como app" desligado), o app mostra só a tela de instalação com o passo a passo e não deixa iniciar Jornada. Motivo: no iPhone, fora da Tela de Início valem a regra de 7 dias que apaga dados e a falta de push. O Admin acompanha quem ainda não instalou.
6. **Dois aplicativos web no mesmo repositório**, com lógica TypeScript compartilhada (tipos, validação, cliente da API, regras): o app (Promotor e Supervisor; celular, offline, câmera) e o painel (Admin, Diretoria e Supervisor; tela grande, sempre online). O Supervisor usa os dois com o mesmo login. O painel não tem service worker nem fila offline.
7. **Base do front-end:** React, TypeScript e Vite (continuidade com a v1), service worker pelo Workbox e fila offline em IndexedDB. Biblioteca exata de IndexedDB e versões são conferidas ao montar o projeto. O formato da fila é do ticket "Modelo de sincronização offline".
8. **Protótipo em aparelhos reais antes de desenvolver o app:** ticket "Protótipo do PWA em aparelhos reais". Se um teste de gravidade alta falhar nos critérios dele, este ticket reabre. O dono do produto não confirmou se tem iPhone e Android intermediário para os testes; sem iPhone, o iPhone fica "não garantido" até alguém testar.

Consequências que outros tickets herdam: sem sincronização com o app fechado no iPhone (e sem garantia no Android), o armazenamento local pode ser despejado, e a Liberação do Admin cobre também perda de dados do navegador. Se um dia a Pluma quiser Play Store, o mesmo PWA vira TWA no Android com Bubblewrap; na App Store exigiria embrulho em WebView e teria risco de rejeição pela regra 4.2 (fora de escopo agora).

## Comments

- 06/12/2026: a pergunta original era "Capacitor ou React Native/Expo". O dono do produto escolheu PWA antes da primeira rodada de perguntas, por isso o ticket foi reescrito. As perguntas sobre Mac, conta de loja e licença de plugin caíram; as de recursos obrigatórios e reuso entre painel e app voltaram reformuladas depois da pesquisa do PWA e foram respondidas na rodada que fechou este ticket.
- 07/12/2026 (ticket "Antifraude: sinais e consequências"): onde este ticket diz que o servidor deixa a Visita "marcada como suspeita", leia "a revisar". O sistema nunca atribui "suspeita": é veredito humano do Supervisor ou do Admin. As heurísticas "IP longe do GPS" e "precisão perfeita demais" ficaram só como registro, sem disparar nada; salto impossível e distância disparam, com limites frouxos (ticket 10).
- 07/12/2026 (ticket "Jornada, localização e LGPD"): fecha a lista de momentos do item 1: quatro leituras (início da Jornada, Foto de fachada, encerramento da Visita pelo Promotor e fim da Jornada), cada uma com a precisão. **Ajusta o item 3:** a coordenada vai na marca d'água só da Foto de fachada; as outras fotos levam data, hora e loja. Sem permissão de localização o app não bloqueia nada: a leitura fica "sem posição".
- 09/12/2026 (ticket "Telas e navegação do app do Promotor", item 22): o app fora do modo instalado mostra uma tela de instalação por plataforma (iPhone: Compartilhar, Adicionar à Tela de Início, com "Abrir como app" ligado; Android: botão Instalar ou o passo a passo), sem login e sem botão de seguir sem instalar.
