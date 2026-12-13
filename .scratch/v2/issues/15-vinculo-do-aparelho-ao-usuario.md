# Vínculo do Aparelho ao usuário

Type: grilling
Status: resolved
Blocked by: 05
Map: ../map.md

## Question

Premissa já decidida pelo dono do produto (06/12/2026): por segurança, cada usuário só pode usar o app em um único Aparelho; tentar entrar de outro Aparelho exige liberação do Admin.

Falta definir os detalhes:

- A regra vale para quais perfis e canais (app Android do Promotor, Supervisor no app, painel web do Admin)?
- O primeiro Aparelho fica vinculado automaticamente no primeiro login?
- O que o usuário vê ao tentar entrar em outro Aparelho, e o que o Admin recebe (pedido de liberação com modelo do Aparelho, data e local)? Só o Admin libera, ou o Supervisor da equipe também?
- Ao liberar um Aparelho novo, o que acontece com o antigo e com os registros offline que ainda não sincronizaram nele?
- Reinstalar o app ou formatar o celular conta como Aparelho novo?
- O Admin pode desvincular um Aparelho sem pedido (perda, roubo, desligamento) e consultar o histórico de Aparelhos de cada usuário?
- Um mesmo Aparelho pode ser usado por mais de um usuário (celular compartilhado)?

Relaciona-se com "Antifraude: sinais e consequências" (10) e "Modelo de sincronização offline" (08); a forma de identificar o Aparelho depende de "Capacidades nativas do app" (01).

## Answer

Resolvido com o dono do produto em 06/12/2026 (antes do ticket 05, porque as respostas não dependem dele):

1. **Escopo:** vale para todo login no app Android (Promotor e Supervisor). O painel web do Admin fica fora; uma sessão única por vez no painel continua como opção a avaliar depois.
2. **Primeiro acesso:** o Aparelho do primeiro login é vinculado automaticamente.
3. **Outro Aparelho:** o app bloqueia e mostra "aguardando liberação". Gera um pedido de Liberação de Aparelho com usuário, modelo do Aparelho, data e localização. Só o Admin libera; o Supervisor vê os pedidos da própria equipe, sem liberar.
4. **Aparelho antigo:** perde o acesso no momento da liberação do novo, mas pode enviar registros offline pendentes por até 7 dias, sem criar nada novo.
5. **Reinstalar/formatar (refeita em 06/12/2026 pela decisão PWA):** o Aparelho é uma instalação do PWA com chave não exportável. Reinstalar, limpar os dados, trocar de navegador ou de celular, ou o sistema despejar o armazenamento conta como Aparelho novo e **exige Liberação do Admin**. Texto original, para registro: "reinstalar o app no mesmo Aparelho não exige liberação; formatar conta como Aparelho novo" (valia só para app nativo). Detalhe no ticket "Stack do PWA do Promotor".
6. **Desvincular:** o Admin pode desvincular um Aparelho a qualquer momento e consultar o histórico de Aparelhos de cada usuário.
7. **Compartilhado:** um Aparelho fica vinculado a um único usuário; outro usuário tentando entrar nele também precisa de liberação.

## Comments

- 06/12/2026: com a inclusão do iPhone, as respostas valem para o app nos dois sistemas (onde se lê "app Android", leia-se "app"). A resposta 5 (reinstalar sem nova liberação) precisa ser confirmada também no iPhone pelo ticket 01.
- 06/12/2026: a pesquisa "Capacidades nativas do app" (ticket 01) respondeu parte da resposta 5. Android: o identificador (ANDROID_ID) sobrevive à reinstalação com a mesma chave de assinatura e muda ao formatar, como se queria. iPhone: o identificador por fornecedor muda ao reinstalar se o app for o único do fornecedor; guardar o identificador no Keychain costuma sobreviver à desinstalação, mas a Apple não documenta isso nem se sobrevive à formatação ou volta ao restaurar backup de outro celular. Ou seja, "reinstalar não exige liberação" não está garantido no iPhone sem teste em aparelho real. Detalhes em `docs/research/2026-12-capacidades-nativas-do-app.md`. A decisão fica para o ticket "Stack do app mobile" (06), que também decide se vale um protótipo.
- 06/12/2026: o dono do produto decidiu que o app será um PWA (ver ticket "Stack do PWA do Promotor"). PWA não tem identificador de hardware: as respostas 2, 3 e 4 (regra de um Aparelho, pedido de liberação, Aparelho antigo) seguem como regra de negócio, mas a resposta 5 (reinstalar sem nova liberação, formatar conta como novo) **deixa de valer como escrita**, porque depende de como o PWA vincula o Aparelho (chave guardada no navegador some se o Promotor limpar os dados ou o iPhone despejar o armazenamento). O comentário anterior sobre Keychain também perde o objeto. A resposta 5 foi refeita no ticket "Stack do PWA do Promotor" (ver Answer, item 5).
- 07/12/2026 (ticket "Jornada, localização e LGPD"): o pedido de Liberação de Aparelho grava a localização (resposta 3) e fica fora da lista das quatro leituras da Jornada. Passa a seguir as mesmas regras: só depois do aceite do termo de ciência vigente e com a coordenada apagada aos 12 meses.
- 08/12/2026 (ticket "Autenticação e sessão"): o Aparelho antigo (resposta 4) envia as pendências só pela assinatura da chave dele em cada registro, sem sessão, porque ele perde o acesso na Liberação do novo (resposta 4). "Sair" no app não desvincula o Aparelho nem descarta a fila; a fila fica presa ao mesmo usuário, e outro usuário no mesmo Aparelho continua exigindo Liberação (resposta 7). O primeiro acesso vincula o Aparelho só depois da senha provisória trocada, do TOTP (Admin e Diretoria, no painel) e do termo de ciência.
- **Implementação de 12/12/2026 (homologação, migration 0031; guia em `docs/runbooks/vinculo-do-aparelho.md`).** Entregue: UUID por instalação do PWA (`localStorage`, guardado como SHA-256), vínculo no primeiro login do Promotor (com senha provisória, depois da troca), pedido de Liberação único com **código de 6 caracteres** para o Admin conferir com a pessoa, tela Cadastros > Aparelhos com histórico, desvínculo, e 7 dias de envio restrito no Aparelho antigo (opção de cortar na hora). Depois do desvínculo, qualquer Aparelho novo exige Liberação (sem revínculo automático). **Diferenças e lacunas:** só Promotor e Promotor Terceiro são vinculados (o Supervisor usa o mesmo login do painel; vinculá-lo exige separar sessões de app e painel); o Aparelho antigo envia por sessão restrita com senha e não pela assinatura da chave (item 16 do ticket 24 e ticket 08 ainda não existem), então o UUID não é prova criptográfica; o pedido não grava a localização (resposta 3, depende do termo do ticket 11); o app não tem tela de "aguardando liberação" (ticket 29) nem aviso ao Admin (ticket 25). A confirmar: o desvínculo manter 7 dias de envio por padrão (risco em celular roubado). Sessões abertas antes da migration não têm vínculo e valem no máximo 8 h. Persistência do UUID no PWA instalado em iPhone e Android: ticket 17.
