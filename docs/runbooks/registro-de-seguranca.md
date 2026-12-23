# Registro de segurança e login do Master com autenticador

Ticket 06 de `acesso-e-termo`. Duas partes: o **registro de segurança** que o Admin lê na área Auditoria, e o **código do autenticador no login do Master**. Migration `0037` (banco de controle).

## Registro de segurança

O Admin (e o Admin Terceiro) da Empresa vê, em **Segurança › Auditoria**, duas abas:

- **Eventos**: lista paginada (25 por página, mais novos primeiro) dos últimos 12 meses, com filtro por tipo.
- **Acessos**: primeiro e último acesso de cada usuário da Empresa (data, hora e se foi no app ou no painel). Quem nunca entrou aparece como "Nunca entrou".

| Evento | Quando é gravado | Por quem |
| --- | --- | --- |
| Conta bloqueada | O 5º erro de senha ou de código da pessoa em 15 minutos (uma vez por bloqueio) | Sistema |
| Senha redefinida | O Admin redefine a senha de alguém (`POST /api/users/:id/reset-password`) | O Admin; em sessão de suporte, "Suporte Primor" |
| Autenticador reiniciado | O Master reinicia o autenticador de uma pessoa (`.../mfa/reset`) | "Suporte Primor" |
| Usuário desativado | O Admin desativa alguém (`PATCH /api/users/:id` com `active: false`); reativar ou desativar quem já está inativo não gera evento | O Admin; em sessão de suporte, "Suporte Primor" |
| Entrada com senha provisória | A pessoa abre uma sessão ainda com a senha provisória (a tela destaca em vermelho, junto do bloqueio) | Sistema |

**O que nunca é gravado:** IP, senha, código, segredo ou texto digitado. As tabelas `security_events` e `user_access` não têm coluna para isso, e um teste confere. O nome da pessoa da equipe da Central também não chega ao Admin: o ator é sempre o rótulo "Suporte Primor".

**Guarda de 12 meses:** a leitura já esconde o que passou disso; a rotina diária (a mesma que limpa os contadores de bloqueio, 03:00 em Brasília) apaga as linhas e remove os acessos de usuários que já não existem. O resultado aparece em `control` na execução das rotinas agendadas: `{ loginAttempts: { purged }, securityLog: { events, orphanAccess } }`. O disparo manual (`POST /api/master/scheduled/run`) também limpa.

**Quem lê:** `GET /api/security-log/events` e `GET /api/security-log/access`, só Admin e Admin Terceiro. A Empresa vem da sessão, nunca da URL. Supervisor, Diretoria e Promotor recebem `403`. Sem sessão, `401`. As respostas não vão para cache.

O "primeiro e último acesso" é gravado quando uma sessão abre (para quem usa autenticador, depois do código, não só da senha). Entrada recusada não conta.

## Login do Master com autenticador

Antes, a sessão do Master nascia marcada como verificada sem pedir código. Agora:

1. **Senha certa de um Master com autenticador ativo**: a resposta é só um desafio (`{ mfa: { required, challengeToken } }`), sem cookie e sem sessão. A tela pede o código de 6 dígitos ou, se perdeu o celular, um código de recuperação (`POST /api/master/login/mfa`). O desafio vale 5 minutos, 5 tentativas e uma conclusão; um código do aplicativo só vale uma vez.
2. **Senha certa de um Master sem autenticador**: a sessão nasce **restrita**. Só trocar a senha, ver `me`, configurar o autenticador e sair respondem; o resto da Central devolve `401`. Depois de confirmar o primeiro código a mesma sessão passa a valer. A tela leva o Master direto: senha provisória, senha pessoal, autenticador, Central.
3. **Sem a chave de cifra no ambiente** (`MASTER_MFA_ENCRYPTION_KEY`): o login do Master responde `503 second_factor_unavailable` e não abre só com a senha.
4. **Código de recuperação**: vale uma vez. O login mostra quantos restam, e a Central mostra "Códigos de recuperação: N de 10" no menu lateral. Cada uso fica na auditoria do Master (`master.mfa.recovery_used`, com a contagem).
5. **Trocar ou redefinir a senha não mexe no autenticador.** Quem tem a senha redefinida pelo dono da plataforma continua entrando com senha, código e só então troca a senha.
6. **Código errado conta no bloqueio de login do Master** (ticket 03: 5 erros em 15 minutos), e o limite por IP vale também para o segundo passo. O 5º erro, do Master ou de qualquer pessoa, também **apaga os desafios de código ainda abertos** dela: quem já tinha a senha não continua tentando códigos nesses desafios durante o bloqueio.

As sessões abertas antes desta migration foram **encerradas** por ela (`DELETE FROM master_sessions`, como a `0015`): cada Master entra de novo uma vez.

### Se o Master perder o celular e os códigos de recuperação

Não existe rota para isso, de propósito: nenhum Master reinicia o autenticador do outro pela Central. O dono do produto, com acesso ao banco, reinicia direto no **banco de controle** do ambiente certo. Em produção só com decisão registrada.

```sql
-- troque <ID_DO_MASTER> pelo id da conta (SELECT id,username FROM master_users)
UPDATE master_users SET mfa_enabled=0, mfa_secret_ciphertext=NULL, mfa_pending_ciphertext=NULL, last_totp_step=NULL WHERE id='<ID_DO_MASTER>';
DELETE FROM master_recovery_codes WHERE master_user_id='<ID_DO_MASTER>';
DELETE FROM master_sessions WHERE master_user_id='<ID_DO_MASTER>';
```

No próximo login a conta entra com sessão restrita e configura um autenticador novo.

## Antes de publicar

- Aplicar a migration `0037` no banco de controle **e** nos bancos das Empresas, como as anteriores. Ela encerra as sessões de Master abertas.
- O ambiente precisa de `MASTER_MFA_ENCRYPTION_KEY` (32 bytes em base64). Na homologação ela já existe. Em **produção** confirmar que existe **antes** do deploy: sem ela ninguém do Master entra (`503`).
- O mesmo vale para `USER_MFA_ENCRYPTION_KEY` dos usuários (ticket 02).

## Limites conhecidos

- O registro cobre os cinco eventos acima. Exclusão de usuário, reativação e troca de senha pela própria pessoa não entram.
- Bloqueio do **Master** não entra no registro da Empresa (não há Empresa); fica no contador de login e a auditoria do Master registra os logins.
- Não há alerta automático de bloqueio; o Admin confere na Auditoria.
- A tela Auditoria completa do painel (outros eventos, exportação) é de outra spec; esta entrega a visão mínima.
- A Diretoria tem o item Auditoria no menu, mas a tela do registro é só do Admin (a Diretoria continua vendo "em preparação").
- O Master não tem como reiniciar o próprio autenticador pela Central; ver o procedimento acima.
