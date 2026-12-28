# Autenticação e sessão

Type: grilling
Status: resolved
Map: ../map.md

## Question

Como o usuário entra e continua entrando, no app e no painel? Decidir: o identificador de login; a senha (regra, hash e recuperação); a duração e a renovação da sessão; o bloqueio por tentativas; a verificação em duas etapas; e se a passkey (entrar com biometria) entra na fase 1. Decidir também, com a pesquisa `docs/research/2026-12-autenticacao-em-workers.md`, o hash de senha e a biblioteca de sessão nos Workers.

O que já está decidido e limita as respostas:

- Todo usuário pertence a uma só Empresa; o login não pede a Empresa e o identificador é único no sistema todo; quem atua em duas Empresas tem dois cadastros e dois logins (ticket "Modelo de separação por Empresa").
- A Empresa vem só da sessão assinada; o login consulta o banco de controle (ticket "Backend, banco e hospedagem", item 8). A senha provisória do comando que cria Empresa é guardada só em hash e trocada no primeiro acesso (item 11).
- O Aparelho é uma chave não exportável mais a Liberação do Admin; a passkey identifica o usuário, não o Aparelho (tickets "Stack do PWA do Promotor" e "Vínculo do Aparelho ao usuário"). O Aparelho antigo envia pendências por 7 dias depois da Liberação do novo, então o envio da fila não pode depender de sessão viva.
- A fila offline nunca é descartada (ticket "Modelo de sincronização offline"). A v1 tinha JWT de 12 h sem refresh, que vencia no meio da sincronização (diagnóstico da v1, item 17).
- O termo de ciência aparece depois do login e da troca da senha provisória (ticket "Jornada, localização e LGPD").
- O Supervisor usa o mesmo login no app e no painel; a Diretoria é a única sessão sem Empresa e o login dela é individual (ticket "Relatórios e painéis").

## Insumos que estavam na névoa do mapa

login por e-mail ou usuário curto (o identificador é único no sistema todo), recuperação de senha, tempo de sessão, bloqueio por tentativas, e se o painel web do Admin precisa de verificação em duas etapas. Inclui passkey (biometria) como forma de entrar no app; a pesquisa do PWA mostrou que ela identifica o usuário, não o aparelho. Surgiu nos tickets "Modelo de separação por Empresa" e "Perfis e permissões". Insumo do ticket "Backend, banco e hospedagem": a sessão assinada carrega a Empresa (é ela que escolhe o banco) e o login consulta o banco de controle; a senha provisória do comando que cria Empresa é trocada no primeiro acesso. Falta escolher o hash de senha nos Workers (o PBKDF2 do WebCrypto tem limite de iterações não verificado; `hash-wasm` é alternativa) e a biblioteca de sessão e passkey (Better Auth, `jose` e `@simplewebauthn/server` foram listadas, nenhuma testada em Workers com D1). Insumo do ticket "Jornada, localização e LGPD": o termo de ciência (por Empresa, versionado) aparece depois do login e da troca da senha provisória e antes de a Jornada abrir ou de qualquer leitura de localização; o aceite é por usuário e por versão. Insumo do ticket "Relatórios e painéis" (08/12/2026): a Diretoria é a única sessão sem Empresa e lê todas, e o registro de exportação liga cada arquivo a um usuário, então o login precisa ser individual, sem conta compartilhada; a verificação em duas etapas pesa mais para Admin e Diretoria, que exportam dado de Promotor ou de grupo.

## Answer

Resolvido em conversa com o dono do produto, em 08/12/2026, em três rodadas. Cada rodada foi aceita com "sim"; o item 7 nasceu de uma proposta dele. A Rodada 3 usou a pesquisa `docs/research/2026-12-autenticacao-em-workers.md`.

### Rodada 1: o que o usuário digita e quando entra

1. **Identificador:** usuário curto (3 a 30 caracteres, minúsculas, números e ponto), criado pelo Admin e único no sistema todo. Se já existir, o painel diz só "indisponível", sem dizer em qual Empresa. O cadastro não guarda e-mail na fase 1; ele só entra se o ticket de Notificações escolher e-mail como canal.
2. **Sessão:** no app (Promotor e Supervisor) dura 30 dias e renova a cada uso; depois de 30 dias sem abrir, entra de novo com a senha. No painel, sai após 1 h sem uso e no máximo 12 h depois do login. Com a sessão vencida e sem sinal, o app continua registrando; a fila só sai depois de entrar de novo e nunca se descarta.
3. **Senha:** mínimo de 8 caracteres, sem regra de maiúscula, número ou símbolo, sem troca periódica forçada; o sistema recusa senhas comuns (lista embutida) e a senha igual ao usuário.
4. **Bloqueio:** 5 senhas erradas em 15 minutos bloqueiam a conta por 15 minutos, e ela destrava sozinha; da 3ª tentativa errada em diante o login pede Turnstile; há limite por IP; a mensagem é a mesma para usuário inexistente e senha errada.
5. **Verificação em duas etapas:** obrigatória para Admin e Diretoria, no painel, por aplicativo autenticador (TOTP), com 10 códigos de recuperação de uso único. Supervisor e Promotor não têm; ligar a opção para o Supervisor fica possível depois, porque ele abre o painel de qualquer computador só com senha.
6. **Passkey:** fora da fase 1. Com sessão de 30 dias a senha é digitada poucas vezes, a passkey sincroniza entre aparelhos e não prova Aparelho, e ela exigiria decidir o domínio da credencial entre `app.` e `painel.`. Vira ticket novo se a senha incomodar na prática.
7. **Primeiro acesso com senha provisória** (proposta do dono do produto, estendida de "Backend, banco e hospedagem", item 11, a todo usuário criado):
   - Só o Admin cria usuário. O sistema gera uma senha provisória aleatória de 10 caracteres, sem letras que se confundem (`0`/`O`, `1`/`l`).
   - Ela aparece uma única vez, na tela do Admin, com botão de copiar; o sistema guarda só o hash e nunca a mostra de novo nem a grava em log.
   - O Admin envia usuário e senha por fora do sistema (WhatsApp ou pessoalmente); o sistema não envia nada, porque não há canal de e-mail.
   - Vale 7 dias e uma vez; vencida, o Admin gera outra.
   - Entrando com a provisória, a sessão é restrita: só a tela "criar sua senha" abre. A nova senha segue a regra do item 3 e não pode ser igual à provisória.
   - Ordem do primeiro acesso: senha provisória, senha nova, configurar o TOTP e ver os códigos de recuperação (só Admin e Diretoria), termo de ciência (ticket "Jornada, localização e LGPD") e, no app, vínculo automático do Aparelho (ticket "Vínculo do Aparelho ao usuário").
   - Risco aceito: quem criou a conta conhece a provisória e poderia entrar antes; no app, vincularia o aparelho dele como o do Promotor, e o Promotor real precisaria de Liberação. O painel mostra "primeiro acesso em data e hora" e o Aparelho vinculado, então o desvio aparece.

### Rodada 2: recuperação, sessões e registro

8. **"Esqueci a senha" de Promotor e Supervisor:** não há e-mail, então a tela de login diz "peça ao seu Admin". O Admin, em Cadastros, usa "Redefinir senha": o sistema gera outra provisória (mecânica do item 7), derruba todas as sessões da pessoa e destrava a conta se estava bloqueada. O Aparelho não muda; a Liberação continua separada.
9. **Admin e Diretoria:** a senha do Admin é redefinida por outro Admin da mesma Empresa; se ele for o único, pelo dono do produto, com o comando técnico que cria a Empresa (ticket 07). A da Diretoria, pelo dono do produto, com o mesmo comando. Perdeu o celular do TOTP: usa um dos 10 códigos de recuperação; sem código, o dono do produto reinicia o TOTP pelo comando, e o ato fica registrado no banco de controle. A spec recomenda dois Admins por Empresa, mas o sistema não obriga.
10. **Sessões simultâneas:** o painel aceita várias sessões do mesmo usuário; o app tem uma só, porque o Aparelho é um só. App e painel têm sessões separadas (o Supervisor entra nos dois). Caem na hora todas as sessões da pessoa quando a senha é redefinida ou o usuário é desativado; trocar a própria senha derruba as outras e mantém a atual. Usuário desativado com registros offline pendentes: o Aparelho dele envia por até 7 dias, como o Aparelho antigo do ticket 15; o servidor aceita o que aconteceu antes da desativação, pelo instante do fato (ticket 08), e recusa o resto com o motivo "usuário desativado".
11. **"Sair" no app:** existe e mostra quantos registros pendentes há. Sair não descarta a fila nem desvincula o Aparelho: a fila fica guardada no aparelho, presa ao mesmo usuário, que a retoma ao entrar de novo; outro usuário precisa de Liberação (ticket 15).
12. **Registro de segurança:** o sistema grava, por usuário, o primeiro e o último acesso (data, hora, app ou painel) e os eventos de segurança: conta bloqueada, senha redefinida (por quem), TOTP reiniciado (por quem), usuário desativado e entrada com a provisória. Não grava IP nem senha. Guarda 12 meses. O Admin vê na área Auditoria da Empresa dele (o ticket 20 ganha esse item); o Supervisor e a Diretoria não veem.

### Rodada 3: o que se constrói nos Workers (com a pesquisa)

13. **Hash de senha:** scrypt do `node:crypto`, com N=2^15, r=8, p=3 (32 MiB), configuração da tabela da OWASP, que roda em Workers. A medição local foi de cerca de 150 ms (não é produção), 1 a 2% da CPU incluída no Workers Paid. O hash é guardado em formato que leva o algoritmo e o custo junto e é refeito no próximo login se os parâmetros mudarem. Ficam de fora: PBKDF2 do WebCrypto (teto de 100.000 iterações em produção, 17% das 600.000 da OWASP, por uma issue aberta do workerd não testada em produção), Argon2id em WASM (`hash-wasm` falha em Workers) e Argon2id em JavaScript puro (`@noble/hashes`, cujo Argon2 a auditoria excluiu). A CPU real se confere num Worker Paid antes de fechar os parâmetros.
14. **Sessão:** cookie com sessão opaca guardada no banco de controle. O cookie é `__Host-`, `HttpOnly`, `Secure` e `SameSite=Strict`, com ID aleatório de 128 bits; o banco guarda só o hash do ID. JWT, cookie assinado com cache e KV ficam de fora, porque a revogação atrasa e o item 10 exige queda na hora. O `__Host-` prende o cookie ao endereço, então `app.` e `painel.` têm sessões separadas, como o item 10 já dizia. Contra CSRF, cada aplicativo chama só a própria origem (sem CORS) e o servidor confere `Origin` e `Sec-Fetch-Site`; o middleware `csrf` do Hono sozinho não cobre POST em JSON. Custo: uma leitura no banco de controle por requisição; a latência do Brasil até o D1 não foi medida e o D1 não tem réplica na América do Sul, então vira medição no protótipo.
15. **Biblioteca:** sem Better Auth. A autenticação é feita à mão, com `node:crypto` (hash), tabelas próprias no banco de controle (usuário, sessão, bloqueio, TOTP) e `otpauth` (TOTP). Motivos: o Better Auth exige e-mail no cadastro (o item 1 não tem e-mail), a documentação não cobre banco de controle mais um banco por Empresa, teve 12 avisos de segurança em 03/11/2026 e o hash padrão dele é fraco; com a passkey fora da fase 1 (item 6) o ganho cai. O custo é nosso: escrever e testar sessão, bloqueio e recuperação. Lucia e oslo estão obsoletos.
16. **Fila offline com sessão vencida:** cada registro já leva a assinatura da chave do Aparelho (ticket "Modelo de sincronização offline"). Com a sessão vencida, o envio recebe 401; o app pede a senha e a fila fica intacta (nunca guarda token). O Aparelho antigo (ticket "Vínculo do Aparelho ao usuário") e o usuário desativado (item 10) enviam por até 7 dias só pela assinatura do registro, sem sessão. Nos dois casos o servidor recusa o que veio depois da Liberação ou da desativação.
17. **TOTP e códigos de recuperação:** a semente fica cifrada com AES-256-GCM, com a chave num segredo do Worker e um identificador de chave para poder rotacionar; ela nunca volta ao cliente depois do cadastro. O servidor aceita o passo atual e o anterior (±30 s) e rejeita código já usado. Os 10 códigos de recuperação têm 64 bits ou mais, são de uso único e ficam guardados com hash; usar um mostra quantos restam. Trocar a senha não invalida o TOTP; reiniciar o TOTP derruba as sessões. Risco aceito: o banco e a chave de cifra ficam na mesma conta Cloudflare; KMS ou HSM não foram avaliados.
18. **Como se aplica o bloqueio do item 4**, em duas camadas e sem Durable Object. Na borda, uma regra de rate limiting da zona por IP no `/login` (o plano Free permite 1 regra, só por IP); se a regra não valer para o domínio do Worker, o fallback é o binding de Rate Limiting dos Workers. Na conta, um contador no banco de controle por usuário digitado, existente ou não, para a resposta ser igual; ele segue os números do item 4 (5 erros em 15 minutos bloqueiam por 15 minutos, Turnstile da 3ª) e tem limpeza diária. Risco aceito: quem digita errado de propósito pode bloquear a conta de outro por 15 minutos, e ela destrava sozinha.

## Pendências e riscos registrados

- A CPU real do scrypt (N=2^15, r=8, p=3) num Worker Paid não foi medida; os ~150 ms são de máquina local. Medir no protótipo (ticket "Protótipo do PWA em aparelhos reais") antes de fechar os parâmetros.
- A latência da leitura de sessão no banco de controle a partir do Brasil não foi medida (o D1 não tem réplica na América do Sul).
- Se a regra de rate limiting da zona vale para o domínio do Worker: não verificado; o fallback é o binding de Rate Limiting.
- O limite de 10 ms de CPU do plano Free torna o Workers Paid obrigatório; ele já está no custo do ticket "Backend, banco e hospedagem" (US$ 5 por mês), e a assinatura é do ticket 18.
- Banco e chave de cifra do TOTP na mesma conta Cloudflare (item 17).
- Bloqueio de conta por terceiro por 15 minutos (item 18).
- Autenticação feita à mão: sessão, bloqueio e recuperação são código e teste nossos (item 15). Os testes automáticos estão listados em "Qualidade e entrega" no mapa.
- A pesquisa tem 15 lacunas que só teste resolve (seção "Lacunas que só teste resolve"); as que tocam estas decisões são a CPU do scrypt, a latência da sessão e o rate limiting da zona.

## O que não foi perguntado e este registro assumiu (o dono do produto muda se discordar)

- O registro de segurança (item 12) nasce no banco de controle, onde o login roda, e a Auditoria da Empresa o lê de lá filtrando pela Empresa. Os eventos de login, bloqueio, reset e TOTP não passam por um banco de Empresa.
- Os 12 meses de guarda do registro de segurança contam do evento, e a limpeza roda junto com a limpeza diária dos contadores de bloqueio.

## Consequências que outros tickets herdam

- "Backend, banco e hospedagem": a pendência do hash e do PBKDF2 está fechada (scrypt); o banco de controle ganha as tabelas de usuário, sessão, bloqueio, TOTP e registro de segurança, e o Worker ganha um segredo para a chave do TOTP, por ambiente.
- "Modelo de sincronização offline" e "Vínculo do Aparelho ao usuário": o envio da fila aceita a assinatura do Aparelho sem sessão para o Aparelho antigo e para o usuário desativado, por até 7 dias (item 16).
- "Protótipo do PWA em aparelhos reais": medir a CPU do scrypt num Worker Paid e a latência da leitura de sessão a partir do Brasil.
- "Relatórios e painéis" e "Perfis e permissões": já atualizados nas Rodadas 1 e 2 (Cadastros > Usuários, Auditoria com o registro de segurança, TOTP no primeiro acesso).
- "Notificações" e "Qualidade e entrega" (mapa): insumos já registrados lá.

## Comments

- 27/12/2026: os itens 1, 8 e 9 foram revistos pelo ticket [Recuperação de senha por e-mail](34-recuperacao-de-senha-por-email.md): e-mail obrigatório para Admin, Diretoria e Supervisor, e recuperação por link para quem tem e-mail.

- 10/12/2026: O Worker publicado em `src/index.ts` valida hashes `PBKDF2-SHA256` com 100.000 iterações, embora esta decisão especifique `scrypt`. O runbook de redefinição acompanha o algoritmo efetivamente publicado para não gerar uma senha que o login rejeite; alinhar Worker, migração e operação antes de trocar o algoritmo.
- 08/12/2026: ticket criado a partir da névoa "Autenticação e sessão" do mapa (a névoa saiu de lá) e reivindicado na mesma sessão. A pesquisa de fatos sobre hash de senha, sessão e passkey nos Workers foi disparada em paralelo; só as perguntas que dependem dela esperam.
- 08/12/2026: a pesquisa chegou e a Rodada 3 (itens 13 a 18) foi aceita com "sim". Ticket resolvido; o hash, a sessão e a biblioteca saíram da lista de pendências do ticket "Backend, banco e hospedagem".
- 08/12/2026 (ticket "Notificações"): o canal dos avisos é Web Push mais a página Pendências, sem e-mail nem telefone no cadastro (item 1 segue valendo). A ordem do primeiro acesso (item 7) ganha, depois do vínculo do Aparelho no app e depois do termo no painel, a tela "Ativar avisos", que pode ser recusada sem bloquear. O Admin é avisado de conta bloqueada (aviso "na hora"), com o registro de segurança do item 12 como fonte.
- 09/12/2026 (ticket "Integração com o sistema comercial e carga inicial dos cadastros"): num lote de Promotores o sistema gera uma senha provisória por Promotor e mostra a lista uma vez, com botão de copiar e de baixar (o item 7 ganha "baixar" só para lote); o servidor guarda só o hash, e a tela avisa para apagar o arquivo baixado depois de enviar as senhas. O usuário curto é proposto pelo sistema a partir do nome, ou vem da planilha se o Admin o preencher; "indisponível" vale como no item 1.
- 09/12/2026 (ticket "Telas e navegação do app do Promotor", itens 4, 17 e 20): o primeiro acesso é uma sequência linear em tela cheia, sem barra inferior e com "Passo n de 5" (Entrar, Criar senha, Termo de ciência, Aparelho, Ativar avisos), seguida de "Baixando sua Rota"; vale para todo usuário do app, inclusive o Supervisor.

- 28/12/2026: os itens 5 (verificação em duas etapas), 6 (passkey fora da fase 1), 9 (reinício do TOTP) e 17 (TOTP) foram revistos pelo ticket [Passkey](33-passkey.md): o código do autenticador saiu e a passkey entrou, como alternativa à senha.
