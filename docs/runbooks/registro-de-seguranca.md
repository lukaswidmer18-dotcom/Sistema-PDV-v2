# Registro de segurança

Ticket 06 de `acesso-e-termo`. O **registro de segurança** que o Admin lê na área Auditoria. Migration `0037` (banco de controle). O login do Master com código de autenticador, que fazia parte do mesmo ticket, saiu em 28/12/2026 (`entrar-com-rosto-ou-digital.md`).

## Registro de segurança

O Admin (e o Admin Terceiro) da Empresa vê, em **Segurança › Auditoria**, duas abas:

- **Eventos**: lista paginada (25 por página, mais novos primeiro) dos últimos 12 meses, com filtro por tipo.
- **Acessos**: primeiro e último acesso de cada usuário da Empresa (data, hora e se foi no app ou no painel). Quem nunca entrou aparece como "Nunca entrou".

| Evento | Quando é gravado | Por quem |
| --- | --- | --- |
| Conta bloqueada | O 5º erro de senha da pessoa em 15 minutos (uma vez por bloqueio) | Sistema |
| Senha redefinida | O Admin redefine a senha de alguém (`POST /api/users/:id/reset-password`) | O Admin; em sessão de suporte, "Suporte Primor" |
| Autenticador reiniciado | Só registros antigos, de quando havia autenticador | "Suporte Primor" |
| Usuário desativado | O Admin desativa alguém (`PATCH /api/users/:id` com `active: false`); reativar ou desativar quem já está inativo não gera evento | O Admin; em sessão de suporte, "Suporte Primor" |
| Entrada com senha provisória | A pessoa abre uma sessão ainda com a senha provisória (a tela destaca em vermelho, junto do bloqueio) | Sistema |

**O que nunca é gravado:** IP, senha, código, segredo ou texto digitado. As tabelas `security_events` e `user_access` não têm coluna para isso, e um teste confere. O nome da pessoa da equipe da Central também não chega ao Admin: o ator é sempre o rótulo "Suporte Primor".

**Guarda de 12 meses:** a leitura já esconde o que passou disso; a rotina diária (a mesma que limpa os contadores de bloqueio, 03:00 em Brasília) apaga as linhas e remove os acessos de usuários que já não existem. O resultado aparece em `control` na execução das rotinas agendadas: `{ loginAttempts: { purged }, securityLog: { events, orphanAccess } }`. O disparo manual (`POST /api/master/scheduled/run`) também limpa.

**Quem lê:** `GET /api/security-log/events` e `GET /api/security-log/access`, só Admin e Admin Terceiro. A Empresa vem da sessão, nunca da URL. Supervisor, Diretoria e Promotor recebem `403`. Sem sessão, `401`. As respostas não vão para cache.

O "primeiro e último acesso" é gravado quando uma sessão abre, por senha ou por rosto ou digital. Entrada recusada não conta.

## Reinícios de autenticador feitos em produção (histórico)

- 28/12/2026: conta do dono da plataforma, a pedido do próprio dono, que não entrava com o código do aplicativo. A chave não tinha mudado desde a ativação (22/12). Apagados o autenticador, os 10 códigos de recuperação e 2 sessões. Ponto de restauração anterior (time travel do D1 de controle): `000000eb-00000000-0000514f-400562c5fb3b20b6b5e178bd8603a9f6`.

## Limites conhecidos

- O registro cobre os cinco eventos acima. Exclusão de usuário, reativação e troca de senha pela própria pessoa não entram.
- Bloqueio do **Master** não entra no registro da Empresa (não há Empresa); fica no contador de login e a auditoria do Master registra os logins.
- Não há alerta automático de bloqueio; o Admin confere na Auditoria.
- A tela Auditoria completa do painel (outros eventos, exportação) é de outra spec; esta entrega a visão mínima.
- A Diretoria tem o item Auditoria no menu, mas a tela do registro é só do Admin (a Diretoria continua vendo "em preparação").
