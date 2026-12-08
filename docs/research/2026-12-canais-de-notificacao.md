# Canais de notificação: Web Push, e-mail, WhatsApp e SMS (fatos, custo e risco)

Pesquisa feita em 08/12/2026 para o ticket de decisão do canal dos avisos ("Degustação nova", "Visita a revisar", "Liberação de Aparelho pedida", "Justificativa pendente", "fila de sincronização parada há 7 dias") para Admin, Supervisor e Promotor. Só levanta fatos, medições e consequências: **não escolhe o canal**. Não repete o que já está em `docs/research/2026-12-capacidades-do-pwa.md` (seção 6, Web Push no Android e no iPhone) nem em `docs/research/2026-12-infra-backend-e-hospedagem.md` (linha do e-mail na tabela da seção 4); onde um fato deles é reaproveitado, o texto diz. Nesses documentos: **[pwa Sn]** e **[infra Sn]** apontam para as listas de fontes deles; **[Sn]** sem prefixo aponta para a lista "Fontes" deste arquivo.

Legenda:

- **Fato** [Sn]: li a fonte; Sn aponta para a lista "Fontes" no fim.
- **Medição minha** [M1]: rodei eu mesmo, no computador de desenvolvimento (seção "Como medi"); **não é produção**.
- **Inferência**: dedução minha a partir de fatos; não está escrita em nenhuma fonte.
- **Não verificado**: não achei fonte, a fonte não abriu, ou só vi em resultado de busca sem ler a página.

Observação de método: as páginas foram lidas por uma ferramenta que as resume; as citações entre aspas foram devolvidas por ela a partir do texto da página. Para os números que sustentam contas (tabela de tarifas da Meta, versões e datas de pacotes, textos dos DPAs) baixei os arquivos e li eu mesmo. As buscas usaram só termos genéricos (nenhum dado do projeto saiu daqui). O dólar do Grupo não está confirmado: onde a fonte está em dólar, o texto mantém dólar.

Premissas de volume (as do pedido, 22 dias úteis por mês como nas outras pesquisas [infra]): **cenário A** = 300 Promotores x 1 aviso por dia útil = **6.600 avisos por mês**; **cenário B** = 50 Admins e Supervisores x 5 avisos por dia útil = **5.500 avisos por mês**; **A+B** = 12.100. Um aviso é uma mensagem por canal (um usuário com 2 aparelhos recebe 2 pushes: Inferência).

## Resumo

1. **Web Push a partir de um Worker não precisa de Node completo:** o WebCrypto do Workers tem ECDH, HKDF, AES-GCM e ECDSA P-256 [S24]. No meu teste local (não é produção), quatro bibliotecas montaram o pedido (VAPID + cifra) e o resultado decifrou certo, em cerca de 0,7 ms por envio [M1]; o `web-push` 4.0.0 (06/11/2026) também rodou com `nodejs_compat` na parte de montar o pedido [M1]. O `@pushforge/builder` 2.0.5 usa a codificação legada `aesgcm`, não a `aes128gcm` das RFCs 8291/8188 [M1][S39].
2. **O serviço de push (FCM, APNs, Mozilla) não lê o texto** (cifra de ponta a ponta), mas vê quem fala com quem, quando e o tamanho [S39]; **no iPhone o texto aparece na Tela de Bloqueio e no Apple Watch** [S44].
3. **Confiabilidade:** nenhuma fonte primária dá taxa nem atraso de entrega. Fatos: FCM de prioridade alta atravessa o Doze [S54]; no iPhone a permissão só se pede por gesto, só em PWA instalado, e push sem notificação visível faz o Safari revogar a permissão [S43][S44]; no desktop só chega com o navegador rodando (Safari no macOS é exceção) [S47][S45]. Samsung, Xiaomi, Motorola e outros aparecem como agressivos em site secundário [S55].
4. **Revogação:** o servidor só descobre ao enviar (404 ou 410) ou quando o app abre; o evento `pushsubscriptionchange` "não é Baseline" e a spec só diz que o navegador "pode" disparar [S49][S42][S46].
5. **E-mail:** Cloudflare Email Sending segue em **Beta** em 08/12/2026, sem GA anunciado [S13][S18]; 3.000 por mês incluídos no Paid e US$ 0,35 por mil extras [S14]; o domínio é escolhido entre os da conta Cloudflare [S16]. Resend Free tem teto de 100 por dia, Pro custa US$ 20 [S26]; SES custa US$ 0,10 por mil à la carte e começa em sandbox de 200 por dia [S29][S31]. **Hoje os usuários não têm e-mail:** o canal exige coletar e verificar o endereço.
6. **WhatsApp (tabela BRL da Meta, vigente desde 01/10/2026):** utilidade no Brasil R$ 0,0350 por mensagem entregue; marketing R$ 0,3217 (9,2 vezes) [S2]; template aprovado e opt-in obrigatórios; fora da janela de 24 h só template [S1][S6][S7]. Portfólio novo da Meta só pode falar com 250 números únicos por 24 h, menos que 300 Promotores [S4].
7. **SMS:** Twilio US$ 0,0599 por segmento (nov/2026) [S11]; Comtele R$ 0,09 a R$ 0,12 na rota Premium [S12]; Zenvia R$ 0,07 a R$ 0,10 por pacote [S10].
8. **Custo mensal em A+B (12.100 avisos):** push ~US$ 0 extra; e-mail US$ 1,21 (SES à la carte) a US$ 20 (Resend Pro); WhatsApp utilidade R$ 423,50; SMS R$ 847 a R$ 1.210 (provedores em reais) ou US$ 724,79 (Twilio). Tabela na seção 3.4.
9. **LGPD:** os DPAs lidos (Cloudflare, Resend, AWS, WhatsApp) não citam a LGPD nem as cláusulas-padrão da ANPD [S20][S28][S32][S8]; a Resolução CD/ANPD nº 19/2024 exige um mecanismo para transferência internacional [S36].
10. **Não verificado:** entrega real de e-mail no Brasil (Gmail, Outlook, provedores corporativos); atraso de push no Android com economia de bateria e no iPhone parado; tempo de aprovação de template; DPA de Twilio, Zenvia e Comtele; se o `aesgcm` ainda é aceito pelo APNs.

## 1. Web Push a partir de um Worker da Cloudflare

### 1.1 Protocolo: o que o Worker precisa fazer em cada envio

**Fato [S38][S39][S40][S41][S43]:**

- O pedido é um `POST` para o `endpoint` da assinatura, com cabeçalhos `TTL` (obrigatório; sem ele o serviço devolve 400), `Urgency` e `Topic` (opcionais), `Content-Encoding: aes128gcm` e `Authorization: vapid t=<JWT>, k=<chave pública>` [S38][S40].
- **VAPID (RFC 8292):** JWT assinado com ES256 (ECDSA P-256); `aud` = origem do serviço de push; `exp` no máximo 24 h; `sub` = URI de contato (`mailto:` ou `https:`), "SHOULD" pela RFC [S40]. A Apple lista como erro de JWT um `sub` que não seja URL ou `mailto:`, e um `exp` a mais de 1 dia no futuro [S43]; a Apple pede para não renovar o JWT mais de uma vez por hora [S43].
- **Cifra (RFC 8291 sobre RFC 8188):** ECDH efêmero com a chave `p256dh` do navegador, mais o segredo `auth`, HKDF e AES-128-GCM; o corpo leva um cabeçalho de 86 octetos (salt de 16, record size, id da chave efêmera). O serviço de push **não é obrigado a aceitar mais de 4.096 octetos**, o que dá no máximo **3.993 octetos de texto**; a RFC 8291 proíbe outras codificações ("MUST NOT use other content encodings") [S39][S41]. Acima de 4 KB o serviço responde 413 [S46].
- **Inferência:** o JWT vale por origem do serviço de push (FCM, APNs, Mozilla) e dura horas; dá para gerar um por origem e reaproveitar dentro da hora, em vez de assinar a cada envio. As bibliotecas que testei assinam um JWT novo por envio [M1].

**Fato [S24]:** o WebCrypto do Workers lista ECDH (`deriveBits`), HKDF, AES-GCM e ECDSA (P-256 incluído). **Fato [S23]:** a página de `node:crypto` diz que "todas as APIs de `node:crypto` são totalmente suportadas", com exceções (DSA/DH, Argon2, `randomUUIDv7`, curvas ed448/x448); com data de compatibilidade a partir de 04/08/2026, `nodejs_compat` já vem ligado.

### 1.2 Bibliotecas

Versões e datas lidas no registro do npm em 08/12/2026 [S56]; "Em Workers" é o que o README diz, salvo onde a coluna cita o meu teste [M1].

| Pacote | `latest` (data) | Licença e dependências | Codificação | Em Workers | Meu teste local [M1] |
|---|---|---|---|---|---|
| `web-push` | 4.0.0 (06/11/2026; a página de releases do GitHub mostra "10 Nov", sem ano) [S56][S58] | MPL-2.0; `jws`, `asn1.js`, `http_ece`, `https-proxy-agent` | `aes128gcm` | O README do PushForge o marca como **não suportado** em Workers, com issue ligada [S57]; a issue #718 pede suporte a Workers (não vi a data nem se segue aberta: só o resultado de busca [S67]); a Cloudflare hoje diz que `node:crypto` é "totalmente suportado" [S23] | `generateRequestDetails` **rodou** com `nodejs_compat` e passou na verificação; `sendNotification` (usa `node:https`) **não testei** |
| `@pushforge/builder` | 2.0.5 (23/04/2026) | MIT; zero dependências | **`aesgcm` (legado)**, achado no código (`dist/lib/payload.js`, `dist/lib/vapid.js`) | README lista Workers, Vercel Edge, Deno, Bun [S57]; 67 estrelas, 47 commits (leitura de 08/12/2026) [S57] | montou; decifrou como `aesgcm`, **não** como `aes128gcm`; JWT VAPID com `exp` de 1 h |
| `web-push-neo` | 0.1.2 (27/03/2026; pacote criado em 26/03/2026) | MPL-2.0; dependência `jose` | `aes128gcm` só | README lista Workers | OK (decifrou e JWT válido, `exp` de 12 h). Fork de 8 meses de vida: **Inferência**, pouca história de uso |
| `@block65/webcrypto-web-push` | 2.0.0 (03/09/2026; pacote criado em 22/04/2023) | MIT; dependência `uint8array-extras` | `aes128gcm` | README: "Node, Cloudflare Workers, Bun, Deno" | OK (decifrou e JWT válido, `exp` de 12 h). **O corpo é sempre 4.096 B** (preenche para esconder o tamanho) |
| `web-push-browser` | 1.4.2 (18/08/2025) | ISC; zero dependências | `aes128gcm`; `aesgcm` só parcial (resultado de busca) | README lista Workers | não testei |
| `webpush-webcrypto` | 1.0.5 (22/04/2025) | MIT; sem dependências | `aes128gcm` | o README não cita Workers e o autor diz que não testou lá (resultado de busca) | não testei |

**Relato de uso em Workers.** **Fato [S59]:** um autor descreve ter pulado o `web-push` ("depende dos módulos `crypto` e `https` do Node") e escrito "umas cem linhas" de WebCrypto num Worker, validando a cifra com o exemplo resolvido da RFC; avisa que "um byte errado na cifra não dá erro" (o serviço pode responder 201 e o navegador descarta a mensagem em silêncio) e que assinatura morta responde 404 ou 410. Relato de produção das outras bibliotecas em Workers: **Não verificado** (só os READMEs).

**Consequência (Inferência):** a escolha real é entre (a) uma biblioteca WebCrypto com `aes128gcm` (`@block65`, `web-push-neo`), (b) o `web-push` com `nodejs_compat` (só a montagem do pedido foi testada) e (c) uma implementação própria curta. O `@pushforge/builder` só serviria depois de provar em aparelho que FCM, APNs e Mozilla aceitam `aesgcm` (seção 5), porque a RFC 8291 manda `aes128gcm`.

### 1.3 Custo de CPU por envio

**Medição minha [M1]:** 300 montagens seguidas por requisição, medidas pelo relógio de fora, deram **0,67 a 0,75 ms por envio** nas quatro bibliotecas (inclui assinar o JWT ES256, o ECDH, o HKDF e o AES-GCM; inclui 1 requisição HTTP local por lote). Não mede a espera pela resposta do serviço de push (tempo de relógio, não de CPU: Inferência).

**Fato [S21][S22]:** Workers Paid cobra US$ 5 por mês, com 10 milhões de requisições e **30 milhões de ms de CPU incluídos** (US$ 0,02 por milhão de ms extra); **subrequisições (`fetch`) não são cobradas**; o limite é de 10.000 subrequisições por invocação no Paid (50 no Free); CPU por requisição: padrão 30 s, até 5 min; Cron Trigger de intervalo menor que 1 h: 30 s; consumidor de Queue: sem limite de CPU na página, só 15 min de relógio.

**Inferência:** A+B (12.100 envios por mês) gasta cerca de 9 s de CPU local, ou 0,03% dos 30 milhões de ms incluídos; um envio em lote de 300 Promotores cabe numa invocação (300 de 10.000 subrequisições). Produção não medida.

### 1.4 Onde guardar a assinatura e como tratar expiração

- **O que guardar (Fato [S43][S39]):** o `endpoint` e as chaves `p256dh` e `auth` da `PushSubscription`, "junto com a conta do usuário" (a Apple usa essa frase). Uma linha por aparelho e navegador. **Inferência:** a tabela em D1 teria usuário, Aparelho, endpoint, `p256dh`, `auth`, data do último sucesso e contador de falhas; endpoint e chaves não devem ir para log (a regra do projeto é dado pessoal fora de logs).
- **Códigos de resposta (Fato):** 404 = assinatura expirada, "apague e espere o cliente assinar de novo"; 410 = "não é mais válida, remova do servidor" [S46]; a RFC 8030 usa 404 para assinatura expirada e 410 só para o recibo que não chegou [S38]; a Apple documenta **410 "o token do aparelho expirou"**, 403 para erro de autenticação (JWT), 413 para corpo acima de 4 KB e 429 para excesso de requisições ao mesmo destino [S43]. 429 pode trazer `Retry-After` e a RFC pede que o serviço limite o ritmo por aparelho [S38]. **Inferência:** remover a assinatura em 404 e 410; tentar de novo (com espera) em 429 e 5xx.
- **`expirationTime`** da assinatura pode ser `null`; a propriedade é Baseline desde março de 2023 [S50]. **`pushsubscriptionchange`** avisa mudança fora do controle do app (renovação, revogação, perda), mas **não é Baseline** [S49]; o próprio MDN avisa que reenviar a assinatura com `fetch()` falha se o app estiver offline.
- **Aviso do Safari (Fato [S43]):** "Safari não suporta notificações invisíveis"; mostre a notificação assim que o service worker receber, ou o Safari revoga a permissão do site.

### 1.5 Entrega e confiabilidade por plataforma

| Plataforma | O que as fontes dizem | Classe |
|---|---|---|
| **Android, PWA instalada (Chrome)** | O navegador é acordado quando chega o push e acorda o service worker [S47]. Em Doze, o FCM entrega mensagem de prioridade alta na hora e guarda a de prioridade normal até o aparelho sair do Doze [S54]; a documentação de Doze trata o novo tipo `RemoteNotification` (notificação visível) como o que atravessa Doze e `BackgroundSync` como "intencionalmente de baixa prioridade" [S53]. **O mapeamento do cabeçalho `Urgency` do Web Push para a prioridade do FCM não está na página do FCM** (só um exemplo `"Urgency": "high"` em `webpush.headers`) [S54]. Fabricantes: o site dontkillmyapp dá nota 5 de 5 a Huawei, Xiaomi, OnePlus e Samsung e 3 de 5 à Motorola [S55]; Samsung "põe apps sem uso para dormir" e Xiaomi (MIUI) tem autostart e "App Battery Saver" [S55]. O WebAPK recebe as notificações do Chrome [pwa S35]. | Fato (docs do Android e do FCM); fabricantes: fonte **secundária**; efeito sobre push de PWA/WebAPK: **Não verificado** |
| **iPhone, PWA instalada (iOS 16.4+)** | Só web app da Tela de Início; a permissão só se pede em resposta a gesto, e `subscribe` deve ser chamado dentro do tratador do gesto [S43][S44]; sem push silencioso [S43]; o APNs guarda a mensagem por até 30 dias, conforme o TTL, e o número de mensagens guardadas offline é limitado [S43]; integra com Focus e o usuário controla por web app em Ajustes > Notificações [S44]; Declarative Web Push desde o iOS 18.4 [pwa S37]. Relato de 2022 de resposta 400 `BadUrgency` do APNs para `Urgency: normal`, encerrado como INVALID no WebKit (o serviço da Apple não é parte do WebKit), com contorno de usar `high` [S61]. Relato de 403 `BadJwtToken` resolvido só reinstalando a PWA e assinando de novo; o mantenedor da biblioteca diz que push é "best effort" [S62]. | Fato (docs Apple e WebKit); relatos de fórum: **S**; se o `BadUrgency` ainda ocorre: **Não verificado** |
| **Safari no macOS (13+)** | "O Safari nem precisa estar rodando para a mensagem ser entregue" (daemon `webpushd` e APNs) [S45]. | Fato |
| **Chrome e Edge no computador (painel)** | Recebe enquanto o navegador estiver **rodando**, mesmo sem janelas; só não recebe com o navegador totalmente fechado [S47]. A opção "Continuar executando aplicativos em segundo plano quando o Google Chrome for fechado" mantém o processo vivo (vi só em resposta de fórum do Chromium e em resultado de busca; houve relato de versão 116 sem a opção) [S68]. Mensagens ficam guardadas no serviço até o TTL e saem quando o navegador volta [S38]. Edge: **Não verificado** (é Chromium; mesma lógica: Inferência). | Fato (S47); Chrome em segundo plano: S; Edge: Não verificado |
| **Firefox no computador** | Resultado de busca de support.mozilla.org: só mostra a notificação com o Firefox aberto; no Windows existiria um programa auxiliar ("Firefox Web Notifications") para receber com o navegador fechado, que não existe no macOS nem no Linux [S60]. A página do Mozilla não abriu para mim. | **Não verificado** |
| **Chrome revoga permissão de site pouco usado** | O Chrome revoga notificação de sites com pouco engajamento e alto volume, mas **não** de web app instalado (10/10/2025) [pwa S19]. | Fato (documento anterior) |

### 1.6 TTL, urgência e tópico

**Fato [S38][S46][S43]:**

- **TTL** é obrigatório; TTL 0 entrega na hora se o aparelho estiver disponível e descarta se não estiver; o serviço pode encurtar o TTL (confira o cabeçalho `TTL` da resposta); a Apple guarda até 30 dias.
- **Urgency:** `very-low`, `low`, `normal` (padrão), `high`; o serviço de push pode usar para poupar bateria (só acordar o aparelho por mensagem importante com bateria baixa). A RFC exemplifica `high` para "chamada ou alerta sensível ao tempo". A Apple: "para tentar entregar na hora, use `high`" [S43].
- **Topic** (até 32 caracteres) substitui a mensagem pendente de mesmo tópico, útil quando o aparelho está offline e só a última importa; o `Topic` não é cifrado nem autenticado [S38].

**Consequência (Inferência):** o produto precisa definir TTL e urgência por tipo de aviso (por exemplo, "Liberação de Aparelho pedida" perde valor em horas; "fila parada há 7 dias" pode esperar) e quais tipos substituem o anterior (tópico).

### 1.7 Tela de bloqueio, privacidade e o que o serviço de push enxerga

- **O texto é cifrado de ponta a ponta** entre o Worker e o navegador: "ao cifrar o conteúdo, o serviço de push não pode ler os dados" [S46]; a RFC 8291 visa proteger contra "inspeção, modificação e falsificação" pelo serviço [S39]. A RFC 8030 diz que, sem salvaguardas, o serviço de push poderia inspecionar o conteúdo, e por isso exige cifra de ponta a ponta [S38].
- **O que o serviço enxerga (Fato [S39][S38][S40]):** qual servidor de aplicação fala com qual aparelho e a assinatura usada; "o horário e o tamanho da comunicação não podem ser escondidos" (o tamanho só é mascarado se houver preenchimento); os cabeçalhos `TTL`, `Urgency` e `Topic` não são cifrados; o JWT VAPID, com a chave pública do servidor e o contato `sub`, vai ao serviço (a RFC chama a chave pública de "identificador estável").
- **Tela de bloqueio (iPhone, Fato [S44]):** notificações de web app "aparecem na Tela de Bloqueio, na Central de Notificações e em um Apple Watch pareado". Android e navegadores de computador: **Não verificado** (depende da configuração do aparelho, que não li).
- **Consequência (Inferência):** título e corpo ficam legíveis para quem vê a tela. Nome de loja, de Promotor ou de justificativa, se forem no texto, saem do app; um texto genérico ("1 aviso novo") com o detalhe só ao abrir o app reduz a exposição. Isso é decisão de produto; não há fonte nesta pesquisa que fixe o que a LGPD considera exposição aqui.

## 2. E-mail

### 2.1 Cloudflare Email Sending (estado em 08/12/2026)

| Item | O que as fontes dizem |
|---|---|
| **Estado** | **Beta.** A página de visão geral (modificada em 24/11/2026) rotula "Email Sending Beta" [S13]. O changelog traz: beta público em 16/04/2026; SMTP autenticado em beta em 08/06/2026; envio no plano Free (só para endereços verificados) em 24/11/2026; **nenhuma entrada de disponibilidade geral (GA)** [S18]. O post de lançamento diz "público beta hoje" e não fala de GA [S19]. |
| **Preço** | Workers Paid: 3.000 e-mails por mês incluídos, depois US$ 0,35 por mil; os 3.000 são por conta e por ciclo de cobrança; e-mail que dá hard bounce conta; recusado na borda (inclusive por lista de supressão) não conta. Free: só para destinatários verificados. Beta sem ressalva de preço na página [S14]. Já registrado em [infra S76]. |
| **Limites** | 50 destinatários por e-mail; 25 MiB; assunto até 998 caracteres; conta nova começa com **cota diária "conservadora" sem número publicado**, que cresce com comportamento e entrega; excedido: SMTP `451 4.7.1`, binding `E_DAILY_LIMIT_EXCEEDED`, REST `429`; limite de taxa e rajada por zona sem valor publicado; formulário para pedir aumento; 30 domínios por zona (Routing e Sending somados) [S15]. |
| **Domínio** | O fluxo de adesão manda "escolher um domínio da sua conta Cloudflare" [S16]; subdomínios são "da mesma zona" [S25]; registros criados sozinhos: MX e SPF em `cf-bounce.<domínio>`, DKIM em `cf-bounce._domainkey.<domínio>`, e DMARC `v=DMARC1; p=reject;` em `_dmarc.<domínio>` **só se ainda não existir DMARC** [S16]. A página **não afirma** que a zona precise usar o DNS da Cloudflare, mas o fluxo parte de domínio da conta: **Não verificado** se um setup parcial funciona (o documento de infra trata o domínio em 4.1 [infra]). |
| **Entregabilidade** | SPF, DKIM e DMARC automáticos; "infraestrutura gerenciada"; hard bounce nunca é reenviado, soft bounce tem retentativa com recuo exponencial; supressão de 24 h a 7 dias, ou sem prazo se a caixa ou o domínio não existe [S17]. IPs compartilhados ou dedicados, reputação por IP: a página não diz (**Não verificado**). |
| **Dados e contrato** | DPA padrão da Cloudflare versão 6.4, efetiva em 03/04/2026: cláusulas-padrão da UE, adendo do Reino Unido, Suíça, Data Privacy Framework e CBPR; "não menciona a LGPD nem o Brasil"; processamento fora do EEE sem lista de países na cláusula [S20]. |

### 2.2 Resend e Amazon SES, lado a lado

| | Cloudflare Email Sending | Resend | Amazon SES |
|---|---|---|---|
| Plano grátis | Free: só destinatário verificado [S14] | US$ 0: 3.000 por mês, **100 por dia**, 3 domínios, retenção de 30 dias [S26] | A página lista créditos de até US$ 200 para cliente novo (usar em 12 meses; o plano grátis dura 6 meses); **não** mostra franquia de 3.000 mensagens [S29] |
| Preço por mil | 3.000 incluídos no Paid, depois US$ 0,35 [S14] | Pro US$ 20 por mês com 50.000 incluídos, extra US$ 0,90 por mil, sem limite diário; Scale US$ 90 com 100.000; IP dedicado US$ 30 (Scale, para mais de 3.000 por dia) [S26] | À la carte US$ 0,10 por mil (+ US$ 0,12 por GB de anexo); planos Essentials US$ 0,16 por mil, Pro US$ 0,22 + US$ 105 fixos por conta e região, Enterprise US$ 0,23 + US$ 500; **novas contas começam no Essentials a partir de 21/07/2026** e podem trocar para à la carte [S29] |
| Entrada | Domínio da conta Cloudflare [S16] | Verificar domínio; região por domínio [S27] | **Sandbox:** só destinatário verificado, 200 mensagens por 24 h, 1 por segundo; sair exige pedido, com resposta inicial em até 96 h [S31] |
| Região | Sem região publicada na leitura (**Não verificado**) | Envio de `us-east-1`, `eu-west-1`, **`sa-east-1`** ou `ap-northeast-1`; **dados da conta (metadados, logs, API) ficam nos EUA** seja qual for a região de envio [S27] | **`sa-east-1` (São Paulo)** tem endpoint de API e de SMTP [S30]; "os dados do cliente ficam na região escolhida", com pequenas exceções [S33]; preço específico de `sa-east-1`: a página não menciona (**Não verificado**) |
| Contrato de dados | DPA v6.4: SCCs da UE, UK, Suíça, DPF; sem LGPD [S20] | DPA assinado: SCCs da UE (Decisão 2021/914) e adendo do Reino Unido, DPF; **sem as palavras "LGPD" nem "Brazil" no texto** [S28]; lista de suboperadores em resend.com/legal/subprocessors (não li) | DPA da AWS: SCCs da UE por referência; "Applicable Data Protection Law" = leis aplicáveis "incluindo, conforme o caso, o GDPR"; **sem menção à LGPD nem ao Brasil no texto** [S32] |

### 2.3 Entrega no Brasil

- **Fato [S34]:** o Gmail exige SPF **ou** DKIM de qualquer remetente, TLS, DNS reverso válido e taxa de spam abaixo de 0,3% no Postmaster Tools (0,10% como meta); **só quem envia mais de 5.000 por dia** ao Gmail precisa de SPF, DKIM **e** DMARC, e de cancelamento em um clique para e-mail de marketing. **Fato [S35]:** o Outlook.com exige SPF, DKIM e DMARC de quem envia mais de 5.000 por dia, desde 05/05/2025 (visto no resultado de busca de um post de 02/04/2025 do blog de Microsoft; a página não foi lida).
- **Inferência:** 300 a 550 e-mails por dia (A, B ou A+B) ficam abaixo desses limiares; os três provedores autenticam o domínio de qualquer forma (SPF, DKIM e DMARC automáticos no Cloudflare [S17]).
- **Não verificado:** taxa de entrega dos três serviços para Gmail, Outlook.com e para servidores corporativos do Grupo ou de terceiros no Brasil; nenhum publica esse dado por país nas páginas que li.

### 2.4 O que o canal exige do produto

**Fato (contexto do pedido):** os usuários não têm e-mail no cadastro hoje. **Inferência:** exige campo novo, confirmação do endereço (para não enviar aviso a terceiro) e definição de quem é o dono do endereço (pessoal do Promotor ou corporativo); aviso por e-mail não aparece na tela do aparelho com o app fechado como o push, e a leitura depende de o usuário abrir a caixa. A pesquisa de autenticação registrou que o cadastro do Better Auth exige e-mail [auth S64] (documento `2026-12-autenticacao-em-workers.md`).

## 3. WhatsApp e SMS no Brasil

### 3.1 WhatsApp Business Platform (Meta)

**Modelo de cobrança (Fato [S1]):**

- Cobrança **por mensagem entregue** ("não enviada"), desde 01/07/2025 (a cobrança por conversa foi aposentada). Categorias de modelo (template): marketing, utilidade (utility), autenticação; sem template (só na janela): serviço (service) e Meta Business Agent.
- **Utilidade enviada dentro de janela de atendimento aberta era grátis (desde 01/07/2025) e passou a ser cobrada em 01/10/2026** (o tipo de preço mudou de `free_customer_service` para `regular`).
- **Serviço:** os primeiros 1.000 por mês por número de telefone comercial são grátis; depois cobra, com isenção a organizações governamentais e sem fins lucrativos elegíveis até 31/12/2027.
- **Faixas de volume** (só utilidade e autenticação): por mercado e categoria, somadas no portfólio da empresa, zeradas todo mês. Para o Brasil, a primeira faixa vai até 250.000 mensagens de utilidade, então **nenhuma faixa de desconto se aplica** a A, B ou A+B [S3].
- **BRL para o Brasil:** contas em reais desde 01/07/2026; desde 16/07/2026 todo cliente elegível (com "Sold-To" Brasil no Billing Hub) pode criar conta em BRL; cobrança faturada pela entidade local, a Facebook Brasil; a moeda não muda depois de escolhida; contas em outra moeda precisam migrar até 30/06/2027 e a Meta deixa de entregar as de moeda diferente em 01/07/2027 [S1].

**Tarifa do Brasil (Fato; tabela em BRL baixada da página de preços [S2][S3]; vigente em 01/10/2026):**

| Categoria | R$ por mensagem entregue |
|---|---|
| Marketing | 0,3217 |
| **Utilidade** | **0,0350** |
| Autenticação | 0,0350 |
| Serviço | 0,0350 (primeiros 1.000 por mês e por número são grátis) |

A página em inglês dá o mesmo mercado em dólar: "0,68 ¢ por mensagem" para utilidade e autenticação no Brasil [S1], ou US$ 0,0068; a razão entre as duas tabelas é de ~R$ 5,15 por dólar (Inferência; não é câmbio de mercado). A tabela de 01/01/2027 mantém os mesmos valores do Brasil [S2b]; as mudanças anunciadas para essa data na página citam Índia, Indonésia e Colômbia, não o Brasil [S1].

**Regras de uso (Fato):**

- **Janela de 24 horas** abre e reinicia a cada mensagem do usuário; **sem janela, só mensagem de template** [S1]. Aviso gerado pelo sistema (o usuário não escreveu antes) é, portanto, mensagem de template (Inferência).
- **Template aprovado:** estados `PENDING`, `APPROVED`, `REJECTED`; a página **não informa o tempo de revisão** [S6]. Utilidade "tipicamente disparada por ação ou pedido do usuário", "não promocional", específica do usuário ou essencial a ele; conteúdo misto ou pouco claro vira **marketing**; a mudança automática de categoria costuma vir com 1 dia de aviso e é imediata para quem já foi alertado [S6]. **Inferência:** "Visita a revisar", "Justificativa pendente" e "fila de sincronização parada" parecem utilidade; "Degustação nova" pode ser lido como oferta, e a diferença de preço é de **9,2 vezes**.
- **Opt-in:** só se pode falar com quem forneceu o número e **concordou em receber mensagens**; o método é responsabilidade da empresa; a Meta recomenda opt-in separado por categoria; é preciso respeitar todo pedido de parar, dentro e fora do WhatsApp (política atualizada em 23/09/2026) [S7].
- **Limite de mensagens por 24 h:** portfólio novo tem **250** números únicos por 24 h fora das janelas; sobe para 2.000 com verificação do negócio, com verificação feita pelo parceiro, ou com 2.000 entregas de alta qualidade em 30 dias; depois, 10.000, 100.000 e ilimitado, com aumento em até 6 h [S4]. **Inferência:** o cenário A (300 Promotores diferentes por dia) passa de 250 no primeiro dia; precisa de verificação do negócio.

**Acesso e abertura de conta:**

- **API direta ou parceiro:** o guia de início da Meta é autoatendimento (conta de desenvolvedor, portfólio empresarial, conta de mensagens, número, token permanente de usuário de sistema); a página **não diz que parceiro (BSP) seja obrigatório** [S9]. Há ainda os caminhos "Tech Provider" e "parceiro" [S9]. Um parceiro (Zenvia) cobra à parte e a página dele diz que a Meta exige CNPJ para usar o canal [S10].
- **Custo de abrir:** a página de preços da Meta não lista taxa de abertura, só cobrança por mensagem [S1] (ausência; **Não verificado** fora dela). Parceiro Zenvia: plano Starter com R$ 0 de software e "habilitação" de R$ 649 no primeiro mês se houver WhatsApp ou RCS; planos de R$ 600, R$ 1.800 e R$ 3.900 por mês com habilitação de até R$ 3.999 (o mapeamento exato plano para valor não ficou claro na leitura) [S10].
- **Número:** precisa ser do negócio, receber SMS ou ligação de voz para o código, ter código de país e DDD; **número já usado no app WhatsApp só entra se for apagado de lá**; exige nome de exibição aprovado; portfólio novo registra no máximo 2 números (20 depois da verificação) [S5].
- **Verificação do negócio:** a página de verificação da Meta não abriu: documentos e prazo, **Não verificado**.

### 3.2 SMS

| Provedor | Preço lido | Data da tabela | Observações |
|---|---|---|---|
| **Twilio** | **US$ 0,0599 por segmento** para o Brasil ("números internacionais"); número US$ 1,15 por mês; taxa de mensagem falha US$ 0,001; "taxas adicionais de operadora podem se aplicar" (valores não lidos); proteção contra SMS pumping US$ 0,025 [S11] | "preços atualizados em novembro de 2026" | A página não distingue operadoras nem tipo de remetente (alfanumérico, curto) para o Brasil |
| **Comtele** | Rota **Premium** (alertas e códigos): R$ 0,12 (a partir de 500), 0,11 (1.000), 0,10 (2.500), 0,095 (5.000), 0,09 (10.000), 0,087 (100.000). Rota **Marketing** (mais barata, sem a mesma prioridade): R$ 0,10, 0,09, 0,08, 0,075, 0,07, 0,067. Recarga mínima R$ 50; saldo não expira; mensagens acima de 160 caracteres são divididas e cada parte conta [S12] | sem data (rodapé "2025-2026") | |
| **Zenvia** | SMS por disparo: R$ 0,10 (pacote de R$ 100), 0,085 (R$ 250), 0,080 (R$ 500), 0,075 (R$ 1.000), 0,070 (R$ 2.000); software de R$ 0 a R$ 3.900 por mês conforme o plano; a partir de 01/01/2027 entram IBS e CBS nos valores [S10] | sem data | pacotes pré-pagos; validade do saldo: **Não verificado** |

**Inferência:** a mensagem em português com acento pode cair em codificação de 70 caracteres por segmento em vez de 160, o que dobra o custo de textos longos; **Não verificado** nas operadoras do Brasil. Regras de remetente (registro de identificador alfanumérico) no Brasil em 2026: **Não verificado**.

### 3.3 LGPD: guardar telefone e passar a mensagem por terceiro

**Fato [S37]:** telefone é "informação relacionada a pessoa natural identificada ou identificável", portanto dado pessoal (art. 5º, I). Princípios: finalidade ("propósitos legítimos, específicos, explícitos e informados ao titular"), necessidade ("limitação ao mínimo necessário") e segurança (art. 6º). Hipóteses de tratamento citadas: consentimento, execução de contrato e legítimo interesse (art. 7º, I, V e IX). Operador trata "segundo as instruções do controlador" (art. 39). **Transferência internacional** só nos casos do art. 33 (país adequado, autorização da autoridade e outros).

**Fato [S36]:** a Resolução CD/ANPD nº 19/2024 (23/08/2024) admite cinco mecanismos (decisão de adequação, cláusulas-padrão, cláusulas equivalentes, cláusulas específicas, normas corporativas globais); as cláusulas-padrão da ANPD devem ser adotadas "sem modificação"; a página cita a Resolução nº 32/2026 como adequação da UE e diz que a ANPD ainda não aprovou cláusulas equivalentes, específicas nem normas corporativas; o prazo de 12 meses para adotar as cláusulas-padrão vence por volta de agosto de 2025 (conta minha, não está escrito na página).

**Fato sobre os contratos lidos:** WhatsApp é operador, com suboperadores "outras empresas Meta e terceiros" no exterior e adendo global de transferência; a página não cita LGPD nem Brasil [S8]. Cloudflare, Resend e AWS: ver 2.1 e 2.2 (nenhuma cita a LGPD ou as cláusulas-padrão da ANPD no texto) [S20][S28][S32]. Twilio, Zenvia e Comtele: DPA **não lido** (Não verificado).

**Inferência:** em cada canal que usa terceiro, a pergunta jurídica é a mesma: base legal para guardar o número e para enviar, e mecanismo do art. 33 e da Resolução 19/2024 para o terceiro no exterior (Meta, Twilio, Cloudflare, Resend; AWS só se a região for fora do Brasil). Web Push: o serviço de push (Google, Apple, Mozilla) recebe o endereço da assinatura (identificador sem nome) e metadados, não o texto (seção 1.7); se isso conta como transferência de dado pessoal fica para o encarregado do Grupo (**Não verificado**). A escolha da base legal não é desta pesquisa.

### 3.4 Custo por canal nos dois cenários (por mês)

Contas simples: volume x preço unitário, 22 dias úteis; sem imposto, sem câmbio de mercado e sem taxas não lidas.

| Canal e preço usado | A: 6.600 avisos | B: 5.500 avisos | A+B: 12.100 |
|---|---|---|---|
| **Web Push** no Worker (CPU ~0,7 ms local; 30 milhões de ms incluídos) [S21][M1] | ~US$ 0 além dos US$ 5 do plano (~5 s de CPU) | ~US$ 0 (~4 s) | ~US$ 0 (~9 s) |
| **E-mail, Cloudflare** (3.000 incluídos + US$ 0,35 por mil) [S14] | US$ 1,26 | US$ 0,88 | US$ 3,19 |
| **E-mail, SES à la carte** (US$ 0,10 por mil) [S29] | US$ 0,66 | US$ 0,55 | US$ 1,21 |
| **E-mail, SES Essentials** (US$ 0,16 por mil) [S29] | US$ 1,06 | US$ 0,88 | US$ 1,94 |
| **E-mail, Resend**: o Free tem teto de 100 por dia e A (300 por dia) e B (250 por dia) passam; Pro US$ 20 [S26] | US$ 20 | US$ 20 | US$ 20 |
| **WhatsApp, Meta direta, utilidade** (R$ 0,0350) [S2] | **R$ 231,00** (US$ 44,88 a US$ 0,0068) | **R$ 192,50** (US$ 37,40) | **R$ 423,50** (US$ 82,28) |
| WhatsApp se a Meta reclassificar como marketing (R$ 0,3217) [S2] | R$ 2.123,22 | R$ 1.769,35 | R$ 3.892,57 |
| **WhatsApp via Zenvia** (R$ 0,47 a R$ 0,55 "por template"; a página não diz a categoria; mais plano e habilitação) [S10] | R$ 3.102 a R$ 3.630 | R$ 2.585 a R$ 3.025 | R$ 5.687 a R$ 6.655 |
| **SMS Twilio** (US$ 0,0599 por segmento, 1 segmento; sem taxa de operadora) [S11] | US$ 395,34 | US$ 329,45 | US$ 724,79 |
| **SMS Comtele Premium** (R$ 0,095 na faixa de 5.000; R$ 0,09 na de 10.000) [S12] | R$ 627,00 | R$ 522,50 | R$ 1.089,00 |
| SMS Comtele Marketing (R$ 0,075 e R$ 0,07) [S12] | R$ 495,00 | R$ 412,50 | R$ 847,00 |
| **SMS Zenvia** (R$ 0,07 a R$ 0,10 conforme o pacote) [S10] | R$ 462 a R$ 660 | R$ 385 a R$ 550 | R$ 847 a R$ 1.210 |

Notas: (1) O teto de infraestrutura do projeto é de R$ 500 por mês; ao R$ 5,15 por dólar implícito na tabela da Meta (Inferência), o SMS da Twilio em A+B dá cerca de R$ 3.730. (2) Os preços de pacote (Zenvia, Comtele) são pré-pagos e a tabela multiplica o preço unitário pelo volume. (3) Se um Promotor tiver 2 aparelhos, o push dobra (custo ~0); WhatsApp, e-mail e SMS cobram por mensagem para o número ou endereço cadastrado.

## 4. Mais de um canal e controle do usuário

### 4.1 Agrupar avisos (resumo em horário fixo)

- **Fato [S65] (fontes secundárias, de fornecedor e de revista):** a prática recomendada é juntar eventos parecidos em um aviso só, deixar o usuário escolher os tipos e a frequência do resumo, abrir o resumo com o mais importante e **fazer o urgente furar o resumo**. **Fato [S64] (Microsoft Learn, atualizado em 21/04/2026):** "interrupções demais levam o usuário a desligar esse canal"; suprimir o aviso (vai para a Central de Notificações sem alerta) é uma saída; no Windows 11 o app pode detectar a sessão de foco e se comportar de outro jeito.
- **Como entra no produto (Inferência):** um Cron Trigger do Worker (1.000 no Paid [infra]; 30 s de CPU abaixo de 1 hora de intervalo [S22]) lê os avisos pendentes e emite um resumo no horário escolhido. Para push, o cabeçalho `Topic` substitui o aviso pendente do mesmo tópico quando o aparelho está offline [S38]. Para WhatsApp e SMS, resumir diminui a conta, que é por mensagem entregue [S1][S12].

### 4.2 Silenciar por tipo

- **Fato [S63]:** no Android nativo, o app cria **um canal por tipo de notificação** e o usuário decide, em Configurações, o que pode incomodar; depois de criado, o app não muda o comportamento do canal. Fica de fora do navegador: a pesquisa não encontrou controle por tipo no sistema para Web Push (**Não verificado**; Inferência: o app guarda as preferências por tipo e o **servidor filtra antes de enviar**, em vez de confiar no cliente).
- **Fato [S48] (Chrome):** pedir permissão com benefício claro, "nunca logo ao abrir o site", com um painel próprio antes do pedido real; quem bloqueia não pode ser perguntado de novo, e só reverte pelo navegador; o site "deve explicar como desativar o push"; um interruptor em configurações é "forma confiável de ativar e desativar". **Fato [S44]:** no iPhone o controle por web app fica em Ajustes > Notificações.
- **WhatsApp (Fato [S7]):** opt-in separado por categoria é a melhor prática; todo pedido de parar deve ser respeitado. **E-mail (Fato [S34]):** cancelamento em um clique é exigência para marketing de quem passa de 5.000 por dia; para aviso transacional de baixo volume a página não exige.

### 4.3 Revogação e como saber

- **Fato [S42] (rascunho de trabalho do W3C, 21/11/2026):** ao revogar a permissão, o navegador "DEVE desativar" as assinaturas afetadas; o navegador "PODE" disparar `pushsubscriptionchange`; mensagens para assinatura desativada "NÃO DEVEM ser entregues"; o endereço de uma assinatura desativada não é reutilizado. A spec **não diz** o que o serviço de push responde ao servidor que envia para uma assinatura desfeita.
- **Fato [S46][S43][S38]:** a resposta prática é 404 ou 410 no envio seguinte (a Apple: 410 "token expirou"); o `unsubscribe()` reproduz o 410 em teste [S46].
- **Fato [S51][S52]:** a Permissions API lista `notifications` e `push` como nomes consultáveis, e `PermissionStatus` tem evento `change`; o `change` e o `pushsubscriptionchange` **não são Baseline** [S52][S49]; a página do `change` só traz exemplo com `geolocation`.
- **O que dá para saber (Inferência):** (a) o servidor descobre ao enviar (404 ou 410) e deve marcar o canal como inativo; (b) o app, ao abrir, compara `Notification.permission` e `pushManager.getSubscription()` com o que o servidor tem e avisa o servidor; (c) enquanto o app não abre e nada é enviado, o servidor não sabe. No iPhone, o efeito de desligar as notificações em Ajustes sobre a assinatura: o WebKit não diz (**Não verificado**).

### 4.4 Quadro lado a lado (sem recomendação)

| | Web Push | E-mail | WhatsApp | SMS |
|---|---|---|---|---|
| Dado novo no cadastro | assinatura por aparelho (endpoint e chaves) | endereço de e-mail (hoje não há), com confirmação | número de WhatsApp com opt-in por categoria | número de celular |
| Conta ou habilitação | chave VAPID; nenhum cadastro externo | domínio na Cloudflare (Beta) ou conta Resend ou AWS (SES sai do sandbox em até 96 h) | conta Meta com CNPJ, número dedicado, templates aprovados, verificação do negócio (250 por dia sem ela) | conta no provedor, saldo pré-pago |
| Chega com o app fechado | Android e iPhone instalado: sim; desktop: navegador rodando (Safari macOS: sim) | só quando o usuário abre a caixa | sim | sim |
| Custo em A+B | ~US$ 0 | US$ 1,21 a US$ 20 | R$ 423,50 (utilidade); R$ 3.892,57 se virar marketing | R$ 847 a R$ 1.210 (reais) ou US$ 724,79 (Twilio) |
| Risco principal | atraso por economia de bateria e Focus (não medido); revogação silenciosa; texto na Tela de Bloqueio | Beta (Cloudflare); entrega para provedores corporativos (não medida); exige coletar e-mail | categoria do template (9,2x), limite de 250, dependência de conta Meta | custo; remetente e codificação (não verificados) |
| Contrato de dados lido | metadados para Google, Apple e Mozilla | DPAs sem LGPD (Cloudflare, Resend, AWS) | DPA da Meta sem LGPD | Twilio, Zenvia e Comtele: não lidos |

## 5. Lacunas que só teste resolve

1. **Push no Android com economia de bateria:** PWA instalada (WebAPK) em Samsung, Xiaomi e Motorola com o Chrome fechado, aparelho parado por horas e por dias; medir o tempo do envio até a notificação aparecer (p50 e p95) e a taxa de perda. Nenhuma fonte primária dá isso.
2. **Push no iPhone depois de dias sem abrir o app:** com Focus ligado, modo de pouca energia e mais de 7 dias sem uso; a assinatura continua válida? A notificação chega? E depois de uma atualização do iOS?
3. **Urgência no APNs:** se `Urgency: normal` e `high` são aceitos hoje (relato de 2022, resposta 400 `BadUrgency` [S61]); se o APNs aceita `aesgcm` (relevante para o `@pushforge/builder`) e se FCM e Mozilla também aceitam.
4. **CPU real em produção** de um envio e de um lote de 300 na mesma invocação; taxa de 429 dos serviços de push; o `web-push` 4.0.0 com `sendNotification` (usa `node:https`) dentro do Workers.
5. **Painel com o navegador fechado:** Chrome e Edge no Windows com e sem "continuar executando em segundo plano"; Firefox; quanto tempo depois de abrir o navegador chegam as mensagens guardadas (TTL).
6. **Revogação:** o que o servidor vê no próximo envio depois de o usuário bloquear no Chrome do Android, em Ajustes > Notificações do iPhone e no Safari do macOS (201 ou 404 ou 410?); se `pushsubscriptionchange` dispara; se `Notification.permission` muda sozinho.
7. **Tela de bloqueio:** configuração padrão no Android (Chrome e WebAPK) mostra título e corpo? Como se comporta com a tela travada e perfil de trabalho.
8. **Cloudflare Email Sending com o domínio real:** se exige a zona na Cloudflare; cota diária inicial de conta nova; caixa de entrada ou spam em Gmail, Outlook.com e nos servidores de e-mail do Grupo; resposta a bounce; o `p=reject` de DMARC criado automaticamente quando não há DMARC.
9. **WhatsApp:** tempo de aprovação de template; categoria que a Meta dá a "Degustação nova"; verificação do negócio com CNPJ (documentos e prazo); o limite de 250 números por dia na prática; se a Meta entrega a quem não abriu a janela; custo de linha e chip dedicados.
10. **SMS:** regra de remetente no Brasil, codificação com acento, taxas de operadora da Twilio, entrega por operadora e tempo até chegar.
11. **Contratos:** DPA de Twilio, Zenvia e Comtele; lista de suboperadores da Resend; as cláusulas-padrão da ANPD em cada contrato; parecer do encarregado do Grupo sobre assinatura de Web Push como dado pessoal.

## Como medi

**Medição M1 (local, fora do repositório).** Ambiente: Windows 11, Node v24.12.0, Wrangler 4.172.0 (`wrangler dev`, workerd local), `compatibility_date` 2026-12-01 com `nodejs_compat`. Um Worker de teste montou o pedido de Web Push com cada biblioteca (`web-push` 4.0.0, `@pushforge/builder` 2.0.5, `web-push-neo` 0.1.2, `@block65/webcrypto-web-push` 2.0.0) para uma assinatura **simulada** (par de chaves P-256 e segredo `auth` gerados em Node; endpoint fictício `https://fcm.googleapis.com/fcm/send/...`; nenhum serviço de push real foi contatado). O script do lado do Node decifrou o corpo com o pacote `http_ece` (`aes128gcm`; para o PushForge, `aesgcm` com `salt` e `dh` lidos dos cabeçalhos) e comparou com o texto original (JSON de uns 100 bytes), e validou o JWT VAPID com `jose` (assinatura, `aud`, `sub`, `exp`). Resultado: texto igual e JWT válido nas quatro; `Content-Encoding` `aes128gcm` em três e `aesgcm` no PushForge; corpo de 193 a 200 B, exceto 4.096 B no `@block65`; `exp` do JWT de 1 h (PushForge) e 12 h (demais). Tempo: 300 montagens em sequência dentro de uma requisição, medidas pelo relógio do cliente (o relógio dentro do Workers só avança com E/S), 201 a 224 ms por lote, ou 0,67 a 0,75 ms por envio; **não é CPU de produção**, inclui uma requisição HTTP local por lote e assina o JWT a cada envio. Não testei `sendNotification` do `web-push` (usa `node:https`). O Worker, os scripts e os arquivos baixados ficaram na pasta temporária da sessão, fora do repositório; o servidor local foi encerrado.

**Outras leituras minhas (não via resumo).** Tabela de tarifas da Meta: baixei os arquivos de "Taxas de lista em BRL", "Níveis de volume em BRL" e "Tarifas em BRL em vigor a partir de 1º de janeiro de 2027" a partir dos links da página de preços (os arquivos vêm com extensão `.csv`, mas são planilhas `.xlsx`; os links são assinados e expiram) e li a linha do Brasil. DPAs de Resend (PDF) e AWS (PDF): convertidos em texto com `pdftotext` e pesquisados por "LGPD", "Brazil" e "Lei Geral" (nenhuma ocorrência). Versões e datas de pacotes: registro do npm via `curl`. Os códigos-fonte de `@pushforge/builder` e das bibliotecas instaladas foram lidos nas pastas do teste.

**Limites desta pesquisa.** Preços de SMS e de pacotes de parceiros estão em páginas sem data (Comtele, Zenvia). O câmbio não foi usado, exceto a razão implícita das tabelas da Meta. Fontes de busca sem leitura (S35, S60, S65, S66, S67, S68) estão marcadas na lista.

## Fontes

Todas lidas em 08/12/2026, salvo onde dito. P = primária; S = secundária. Referências a outros documentos do repositório: [pwa S19][pwa S35][pwa S37] em `docs/research/2026-12-capacidades-do-pwa.md`; [infra S76] em `docs/research/2026-12-infra-backend-e-hospedagem.md`; [auth S64] em `docs/research/2026-12-autenticacao-em-workers.md`.

| Sn | Fonte | URL | Tipo |
|---|---|---|---|
| S1 | Meta, preços da WhatsApp Business Platform (cobrança por mensagem, BRL, janela, faixas) | https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing | P |
| S2 | Meta, "Taxas de lista em BRL", vigente em 01/10/2026 (planilha ligada na S1; S2b: "Tarifas em BRL em vigor a partir de 1º de janeiro de 2027") | links da seção "Rate cards" da S1 (assinados, expiram) | P |
| S3 | Meta, "Níveis de volume em BRL" (planilha ligada na S1) | idem | P |
| S4 | Meta, limites de mensagens | https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits | P |
| S5 | Meta, números de telefone comerciais | https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/phone-numbers | P |
| S6 | Meta, categorização de templates | https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization | P |
| S7 | WhatsApp, Política de Mensagens para Empresas (atualizada em 23/09/2026) | https://whatsappbusiness.com/policy/ | P |
| S8 | WhatsApp, Termos de Processamento de Dados da Empresa (atualizados em 22/08/2025) | https://www.whatsapp.com/legal/business-data-processing-terms | P |
| S9 | Meta, primeiros passos da Cloud API | https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started | P |
| S10 | Zenvia, preços (SMS, WhatsApp, planos) | https://zenvia.com/precos/ | P (fornecedor) |
| S11 | Twilio, preço de SMS para o Brasil (nov/2026) | https://www.twilio.com/pt-br/sms/pricing/br | P (fornecedor) |
| S12 | Comtele, preços de SMS | https://www.comtele.com.br/precos-comtele/ | P (fornecedor) |
| S13 | Cloudflare, Email Service (visão geral) | https://developers.cloudflare.com/email-service/ | P |
| S14 | Cloudflare, preço do Email Sending | https://developers.cloudflare.com/email-service/platform/pricing/ | P |
| S15 | Cloudflare, limites do Email Service | https://developers.cloudflare.com/email-service/platform/limits/ | P |
| S16 | Cloudflare, domínios de envio | https://developers.cloudflare.com/email-service/configuration/domains/ | P |
| S17 | Cloudflare, entregabilidade | https://developers.cloudflare.com/email-service/concepts/deliverability/ | P |
| S18 | Cloudflare, changelog do Email Service | https://developers.cloudflare.com/changelog/product/email-service/ | P |
| S19 | Cloudflare, "Email Service: now in public beta" | https://blog.cloudflare.com/email-for-agents | P |
| S20 | Cloudflare, DPA de clientes v6.4 (03/04/2026) | https://www.cloudflare.com/cloudflare-customer-dpa/ | P |
| S21 | Cloudflare, preço dos Workers | https://developers.cloudflare.com/workers/platform/pricing/ | P |
| S22 | Cloudflare, limites dos Workers | https://developers.cloudflare.com/workers/platform/limits/ | P |
| S23 | Cloudflare, `node:crypto` em Workers | https://developers.cloudflare.com/workers/runtime-apis/nodejs/crypto/ | P |
| S24 | Cloudflare, Web Crypto em Workers | https://developers.cloudflare.com/workers/runtime-apis/web-crypto/ | P |
| S25 | Cloudflare, subdomínios do Email Service (texto do `llms-full.txt` do Email Service) | https://developers.cloudflare.com/email-service/configuration/subdomains/ | P |
| S26 | Resend, preços | https://resend.com/pricing | P (fornecedor) |
| S27 | Resend, regiões de envio | https://resend.com/docs/dashboard/domains/regions | P |
| S28 | Resend, DPA assinado (PDF) | https://resend.com/static/documents/resend-dpa-signed.pdf | P |
| S29 | AWS, preços do SES | https://aws.amazon.com/ses/pricing/ | P |
| S30 | AWS, regiões e endpoints do SES (inclui `sa-east-1`) | https://docs.aws.amazon.com/ses/latest/dg/regions.html e https://docs.aws.amazon.com/general/latest/gr/ses.html | P |
| S31 | AWS, sair do sandbox do SES | https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html | P |
| S32 | AWS, Data Processing Addendum (PDF) | https://d1.awsstatic.com/legal/aws-dpa/aws-dpa.pdf | P |
| S33 | AWS, proteção de dados e região escolhida | https://aws.amazon.com/compliance/data-protection/ | P |
| S34 | Google, requisitos para remetentes (Gmail) | https://support.google.com/a/answer/81126 | P |
| S35 | Microsoft, requisitos do Outlook para remetentes de alto volume (post de 02/04/2025; só vi o resultado de busca) | https://techcommunity.microsoft.com/blog/exchange/exchange-online-to-require-authentication-for-high-volume-senders/4399730 | P (não lida) |
| S36 | ANPD, transferência internacional (Resolução CD/ANPD nº 19/2024) | https://www.gov.br/anpd/pt-br/assuntos/assuntos-internacionais/transferencia-internacional-de-dados/international-affairs | P |
| S37 | Lei nº 13.709/2018 (LGPD), texto no Planalto | https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm | P |
| S38 | IETF, RFC 8030 (Generic Event Delivery Using HTTP Push) | https://www.rfc-editor.org/rfc/rfc8030 | P |
| S39 | IETF, RFC 8291 (Message Encryption for Web Push) | https://www.rfc-editor.org/rfc/rfc8291 | P |
| S40 | IETF, RFC 8292 (VAPID) | https://www.rfc-editor.org/rfc/rfc8292 | P |
| S41 | IETF, RFC 8188 (Encrypted Content-Encoding, `aes128gcm`) | https://www.rfc-editor.org/rfc/rfc8188 | P |
| S42 | W3C, Push API (rascunho de trabalho de 21/11/2026) | https://www.w3.org/TR/push-api/ | P |
| S43 | Apple, "Sending web push notifications in web apps and browsers" (lido pelo JSON da documentação) | https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers | P |
| S44 | WebKit, Web Push para web apps no iOS e iPadOS (igual a [pwa S36]) | https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ | P |
| S45 | WebKit, Meet Web Push (Safari no macOS) | https://webkit.org/blog/12945/meet-web-push/ | P |
| S46 | web.dev, The Web Push Protocol | https://web.dev/articles/push-notifications-web-push-protocol | P |
| S47 | web.dev, FAQ de push (navegador fechado) | https://web.dev/articles/push-notifications-faq | P |
| S48 | web.dev, UX da permissão de push | https://web.dev/articles/push-notifications-permissions-ux | P |
| S49 | MDN, evento `pushsubscriptionchange` | https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/pushsubscriptionchange_event | P |
| S50 | MDN, `PushSubscription.expirationTime` | https://developer.mozilla.org/en-US/docs/Web/API/PushSubscription/expirationTime | P |
| S51 | MDN, Permissions API | https://developer.mozilla.org/en-US/docs/Web/API/Permissions_API | P |
| S52 | MDN, `PermissionStatus` evento `change` | https://developer.mozilla.org/en-US/docs/Web/API/PermissionStatus/change_event | P |
| S53 | Android, Doze e App Standby | https://developer.android.com/training/monitoring-device-state/doze-standby | P |
| S54 | Firebase, prioridade de mensagem (FCM) | https://firebase.google.com/docs/cloud-messaging/customize-messages/setting-message-priority | P |
| S55 | dontkillmyapp (ranking; páginas Samsung e Xiaomi; Samsung com data de 07/2024; Xiaomi sem data) | https://dontkillmyapp.com/ , https://dontkillmyapp.com/samsung , https://dontkillmyapp.com/xiaomi | S |
| S56 | Registro do npm (versões e datas de `web-push`, `@pushforge/builder`, `web-push-neo`, `@block65/webcrypto-web-push`, `web-push-browser`, `webpush-webcrypto`) | https://registry.npmjs.org/ | P |
| S57 | PushForge, README no GitHub (quadro de comparação com `web-push`) | https://github.com/draphy/pushforge | P (do autor) |
| S58 | `web-push`, releases no GitHub | https://github.com/web-push-libs/web-push/releases | P |
| S59 | "Waking a dead service worker with Web Push from a Cloudflare Worker" (relato) | https://dev.to/mfauveau/waking-a-dead-service-worker-with-web-push-from-a-cloudflare-worker-1jnm | S |
| S60 | Mozilla, Web Push no Firefox (só vi no resultado de busca; a página não abriu) | https://support.mozilla.org/kb/push-notifications-firefox | P (não lida) |
| S61 | WebKit Bugzilla 247128 (400 `BadUrgency` do APNs, 2022) | https://bugs.webkit.org/show_bug.cgi?id=247128 | S |
| S62 | `pywebpush` issue 175 (403 `BadJwtToken` no iOS) | https://github.com/web-push-libs/pywebpush/issues/175 | S |
| S63 | Android, canais de notificação | https://developer.android.com/develop/ui/views/notifications/channels | P |
| S64 | Microsoft Learn, notificações de apps do Windows (atualizado em 21/04/2026) | https://learn.microsoft.com/en-us/windows/apps/develop/notifications/app-notifications/app-notifications-ux-guidance | P |
| S65 | SuprSend, boas práticas de agrupamento e resumo; Smashing Magazine, "Design Guidelines For Better Notifications UX" (07/2025). Só vi resultados de busca | https://docs.suprsend.com/docs/best-practises-for-batching-digest , https://www.smashingmagazine.com/2025/07/design-guidelines-better-notifications-ux/ | S (não lidas) |
| S66 | Chromium push-notifications-dev, "High priority push notification can't wake up android phone while in doze" (2017; só o resultado de busca) | https://groups.google.com/a/chromium.org/g/push-notifications-dev/c/gWsM4Hg2JZE | S (não lida) |
| S67 | `web-push` issue 718 (suporte a Cloudflare Workers; só o resultado de busca) | https://github.com/web-push-libs/web-push/issues/718 | S (não lida) |
| S68 | Chromium, resposta sobre "Continuar executando aplicativos em segundo plano" e web.dev (resultado de busca) | https://groups.google.com/a/chromium.org/g/chromium-dev/c/jqrtJCPMb-k | S (não lida) |
