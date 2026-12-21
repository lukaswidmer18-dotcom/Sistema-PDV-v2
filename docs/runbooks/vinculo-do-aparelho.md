# Vínculo do Aparelho ao usuário

Implementa o ticket 15 adaptado ao PWA (tickets 06 e 24, ADR 0003). Migration `db/migrations/0031_device_binding.sql`.

## Como funciona

- O "Aparelho" é uma instalação do PWA. No primeiro uso o cliente gera um UUID aleatório (`src/device-id.ts`), guarda no `localStorage` e o envia no login (`deviceId`). Não há fingerprinting, IMEI nem dado pessoal. O servidor guarda só o SHA-256 do UUID, mais um rótulo grosseiro vindo do User-Agent (por exemplo "Android · Chrome").
- Só o Promotor (`promotor` e `promotor_terceiro`) é vinculado (`DEVICE_BOUND_ROLES` em `src/device-binding.ts`). Admin, Admin Terceiro, Supervisor, Diretoria e Master entram sem identificador, como antes.
- **Primeiro login vincula.** Com senha provisória, o vínculo espera a troca da senha (`POST /api/change-password` vincula o Aparelho que abriu a sessão).
- **Outro Aparelho:** depois da senha correta, o login responde 403 `device_not_authorized` com mensagem em português e cria (ou atualiza) um único pedido de Liberação pendente. Senha errada não cria pedido nem revela o vínculo.
- **Mesmo Aparelho em outro usuário:** também exige Liberação, e o Admin precisa desvincular o primeiro dono antes (409 `device_in_use`).
- **Promotor sem identificador válido:** 400 `device_id_required` (cliente desatualizado).
- **Reinstalar, limpar dados, trocar de navegador ou de celular** gera outro UUID e, portanto, exige Liberação. "Sair" não apaga o UUID.
- Redefinir a senha não muda o Aparelho.

## Admin (tela Cadastros > Aparelhos, `src/device-screen.tsx`)

Endpoints (`src/device-routes.ts`, só Admin e Admin Terceiro, escopados à Empresa da sessão):

| Rota | O que faz |
| --- | --- |
| `GET /api/devices` | Promotores ativos com Aparelho, data do vínculo, último acesso, pedido pendente e prazo de envio do anterior |
| `GET /api/devices/users/:userId/history` | Histórico com quem fez e quando |
| `POST /api/devices/requests/:id/grant` | Liberação: o Aparelho do pedido vira o vínculo; o anterior fica "substituído" |
| `POST /api/devices/requests/:id/dismiss` | Recusa o pedido |
| `POST /api/devices/users/:userId/unbind` | Desvincula; `{ "keepPendingSync": false }` corta o envio de pendências (perda ou roubo) |

Depois de desvincular, qualquer Aparelho novo (inclusive o desvinculado) precisa de Liberação do Admin; só quem nunca teve Aparelho vincula no primeiro login. Cada pedido de Liberação mostra um código curto de 6 caracteres, que a pessoa também vê na mensagem de recusa: confira o código com ela antes de liberar. Um pedido pendente nunca troca de Aparelho; se o código não for o do Aparelho da pessoa, recuse o pedido. Ações do suporte Master aparecem no histórico como "Suporte Primor".

## Aparelho antigo: 7 dias só para enviar pendências

O que o servidor faz:

- Na Liberação ou no desvínculo, as sessões do usuário que não são do Aparelho vigente ganham `sessions.sync_only_until` (agora + 7 dias; `SYNC_GRACE_DAYS`). Com `keepPendingSync: false` elas são apagadas na hora.
- Sessão restrita só chama o envio de registros de Visitas que já existem: `POST /api/visits/:id/form-records`, `POST /api/visits/:id/photos`, `PATCH /api/visits/:id/finish`, `PATCH /api/visits/:id/incomplete` e `GET /api/me`. O resto responde 403 `device_sync_only`. Nada novo nasce (sem iniciar Visita nem Jornada).
- Até o prazo, o Aparelho antigo pode abrir uma sessão restrita com a senha (login devolve `device.state = "sync_only"` e `device.notice`). Depois do prazo, é bloqueado e a sessão restrita responde 401.
- A sessão normal dura 8 horas; o prazo de 7 dias vale para novas entradas restritas.

O que NÃO está feito e depende de cliente ou de outros tickets:

- A decisão do ticket 24 (item 16) é que o Aparelho antigo envie a fila só pela assinatura da chave dele em cada registro, sem sessão. O PWA ainda não tem chave não exportável nem assinatura por registro (ticket 08). Hoje a autenticação é por senha, e o vínculo usa o UUID, que não é segredo forte: quem copia o `localStorage` copia o Aparelho. Limite já aceito no ticket 06 (celular emprestado), mas não é prova criptográfica.
- O servidor não recusa o que "veio depois da Liberação" pelo instante do fato (ticket 08); aceita qualquer envio permitido acima até o prazo.
- As telas "aguardando liberação" e "só envio" existem desde o ticket 04 de acesso-e-termo (ver `docs/runbooks/primeiro-acesso-do-app.md`). O login recusado devolve `deviceCode` (6 caracteres, o mesmo que o Admin vê no pedido) e o `/api/me` devolve `deviceState`.
- O pedido não grava a localização do Promotor (ticket 15, resposta 3): depende do termo de ciência (ticket 11), que não existe ainda, e de pedir a posição antes do login.
- O Supervisor ver os pedidos da própria equipe (sem liberar) não foi feito.
- O registro de segurança do ticket 24 (item 12) e o aviso ao Admin sobre pedidos novos (ticket 25) não existem; o Admin vê o pedido ao abrir a tela.

## Chave de assinatura do Aparelho (spec fila-offline, tarefa 03)

O vínculo por UUID não prova nada sozinho: quem soubesse o UUID poderia se passar pelo Aparelho. A tarefa 03 soma uma prova criptográfica.

- **Chave.** O app gera, na instalação, um par ECDSA P-256 cuja chave privada **não é exportável** e fica no IndexedDB do PWA (`src/device-key-store.ts`, banco `primor-device-key`). Limpar os dados do site, reinstalar ou trocar de navegador apaga a chave e leva a "Aparelho não reconhecido", que só a Liberação do Admin resolve.
- **Registro.** `PUT /api/device/key` (`src/device-key-routes.ts`) grava a chave pública (JWK) no vínculo vigente (`user_devices.public_key`, `key_id`, migration 0048). Só o Promotor, no Aparelho vinculado à sessão, e só uma vez: a mesma chave de novo é repetição (200), outra chave é recusada (409 `device_key_mismatch`) e a chave de outro usuário também (409 `device_key_taken`). O banco de controle guarda só `device_key_index` (chave para Empresa e usuário) e `signed_send_limits`.
- **Assinatura.** Cada registro da fila é assinado no envio (`src/device-signer.ts`) sobre uma forma canônica (`src/device-signature.ts`): marca da forma, identificador da chave, UUID, tipo, Visita, número do fato, versão do formato, instante bruto e corrigido e o conteúdo, com as chaves em ordem. Registros que já estavam na fila antes da chave são assinados na primeira oportunidade, sem migração.
- **Julgamento** (`src/queue-signature.ts`): com chave, o registro precisa de assinatura válida; sem assinatura vale só o formato antigo (versão 1) e só até **01/02/2027** (`UNSIGNED_ACCEPTED_UNTIL`), o período de transição. Sem chave no vínculo, o servidor aceita como antes. Recusas: `signature_invalid`, `signature_missing`, `device_replaced`, `user_deactivated`, todas com cópia em `queue_refusals` (a cópia do envio sem sessão guarda só o essencial, sem o conteúdo).
- **Envio sem sessão** (`POST /api/queue/signed-batch`). Com a sessão vencida o app manda a fila por este caminho, sem token: o corpo traz a chave (`keyId`) e os registros assinados. A Empresa e o usuário saem do índice de controle, nunca do corpo. Vale para o Aparelho vigente; para o substituído, por 7 dias e só para o que aconteceu antes da Liberação; para o usuário desativado, por 7 dias e só para o que aconteceu antes da desativação (o banco da Empresa manda, o espelho de controle pode estar atrasado). Chave desconhecida, Aparelho sem prazo e usuário fora do prazo respondem igual (401 `device_not_recognized`). Limite de 40 pedidos por chave a cada 10 minutos (429) e corpo de até 2 MB. A rota do fato roda por dentro do Worker como o dono da chave, com um segredo que só existe na memória do Worker.
- **Sessão restrita do Aparelho substituído.** Continua valendo. Se o Aparelho substituído tem chave, o lote também só aceita o que veio antes da Liberação; sem chave, segue como antes.

### Riscos aceitos e limites

- O instante do fato (`correctedAt` ou `rawAt`) vem do aparelho e é assinado por ele: quem tem a chave de um Aparelho substituído ou de um usuário desativado, dentro dos 7 dias, pode assinar um instante anterior à Liberação ou à desativação. A assinatura prova o Aparelho, não a hora; a divergência de relógio é Sinal (ticket 10), não bloqueio.
- Quem conhece o `keyId` (o hash da chave pública, que só passa pelo próprio app e pelo servidor) pode gastar o limite de pedidos daquele Aparelho no envio sem sessão. Não há limite por IP nesse caminho; vale acrescentar um (por exemplo com o `LOGIN_RATE_LIMIT`) se aparecer abuso.
- Aparelho compartilhado entre dois usuários com a mesma instalação: a chave é do primeiro; o segundo recebe `device_key_taken` e envia sem chave (como antes) até limpar os dados do site.
- O envio sem sessão acontece no ciclo que descobre o vencimento e segue até esvaziar a fila; com a tela já no login o envio automático não roda até o próximo acesso. Fotos (bytes) ainda esperam a sessão.
- **Implantação:** aplicar a migration 0048 no banco de controle e em todos os bancos de Empresa **antes** de publicar o Worker (`users.deactivated_at` é gravada ao desativar um usuário).
- **Pendência do ticket 17:** chave não exportável em iPhone/Safari (PWA instalado) ainda não foi provada em aparelho real. Se falhar, a decisão do ticket 06 reabre.

## Decisões a confirmar com o dono do produto

1. O ticket 15 diz "Promotor e Supervisor no app". Como o Supervisor usa o mesmo login no painel e no app e o sistema ainda não separa os dois canais, vincular o Supervisor prenderia o computador do painel. Hoje só o Promotor é vinculado; incluir o Supervisor é trocar `DEVICE_BOUND_ROLES`, depois de separar as sessões de app e painel (ticket 24, item 10).
2. Desvincular por perda ou roubo mantém, por padrão, os 7 dias de envio; o Admin marca a opção para cortar. Confirmar o padrão.
3. O Aparelho desvinculado não revincula sozinho (exige Liberação).

## Dados e privacidade

- `user_devices`, `device_release_requests` e `device_events` ficam no banco da Empresa, sempre com `company_id`. As duas colunas novas de `sessions` ficam no banco de controle.
- Nenhuma tabela guarda o UUID, IP, modelo exato, IMEI ou coordenada. Os eventos guardam o rótulo grosseiro e quem agiu.
- A migration roda nos dois bancos (controle e Empresa); as tabelas de vínculo do banco de controle ficam sem uso.

## Verificação

Cobertos por testes (`tests/device-binding.test.ts`, `tests/device-api.test.ts`, `tests/device-id.test.ts`; a chave e a assinatura em `tests/device-signature.test.ts`, `tests/queue-signature.test.ts`, `tests/queue-signature-api.test.ts`, `tests/device-signer.test.ts` e `tests/queue-sender.test.ts`): regra pura, login, vínculo, bloqueio, pedido único, senha provisória, Liberação, prazo de 7 dias, desvínculo com e sem envio, histórico, permissões e isolamento entre Empresas. Não verificado: D1 real (os testes usam SQLite com as migrations), navegador e aparelho reais (persistência do `localStorage` no PWA instalado no iPhone e no Android, tela do Admin renderizada).
