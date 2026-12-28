# 06: Registro de segurança de 12 meses para o Admin e verificação em duas etapas no login do Master

**What to build:** o Admin vê, na área Auditoria da Empresa dele, o registro de segurança: primeiro e último acesso de cada usuário e os eventos de conta bloqueada, senha redefinida (por quem), autenticador reiniciado (por quem), usuário desativado e entrada com senha provisória. Sem IP e sem senha, com 12 meses de guarda. No mesmo corte, o login do Master passa a exigir o código do autenticador (ou de recuperação), fechando a pendência de MFA antes de a Central operar com dados reais.

**Blocked by:** 02 (Verificação em duas etapas obrigatória para Admin e Diretoria, com 10 códigos de recuperação), porque o login do Master reaproveita o serviço de segundo fator e o reinício do autenticador é um dos eventos registrados.

**Status:** implementado em 14/12/2026; falta o aceite do dono do produto, a conferência na homologação (migration 0037 aplicada, Auditoria e login do Master com um autenticador de verdade num celular) e o primeiro run no CI

- [x] Os eventos listados são gravados no banco de controle com usuário, Empresa, tipo, quem agiu (quando houver) e instante; nenhuma linha guarda IP, senha, código ou segredo.
- [x] O primeiro e o último acesso de cada usuário (data, hora, app ou painel) ficam disponíveis, e o painel destaca quando a entrada com senha provisória aconteceu.
- [x] O Admin lê o registro filtrado pela própria Empresa na área Auditoria, com lista paginada; Supervisor, Diretoria e Promotor não têm acesso, e um Admin de outra Empresa não vê nada. Se a tela Auditoria completa ainda não existir, esta fatia entrega uma visão mínima dentro dela.
- [x] Eventos de bloqueio vêm do ticket 03, de redefinição e desativação vêm das ações do Admin, e de reinício do autenticador vêm do ticket 02; cada um aparece no registro com o ator correto.
- [x] A limpeza diária apaga eventos com mais de 12 meses, junto da limpeza de contadores de bloqueio, e fica visível nas rotinas agendadas.
- [x] O login do Master exige o código do autenticador ou um código de recuperação; sem autenticador configurado a sessão fica restrita à configuração. A sessão deixa de nascer marcada como verificada sem o código.
- [x] O Master usa um código de recuperação uma única vez e vê quantos restam; trocar a senha não desativa o autenticador.
- [x] Testes de API cobrem: cada evento gravado com o ator certo, ausência de IP e senha, leitura só pelo Admin da Empresa, retenção de 12 meses, login do Master sem código recusado e com código aceito.

## Andamento

- Migration `0037_security_log_and_master_second_factor.sql` (banco de controle): `security_events`, `user_access` e `master_login_challenges`; encerra as sessões de Master abertas (a sessão deixa de nascer verificada). Registro em `src/security-log.ts`, rotas de leitura em `src/security-log-routes.ts`, rótulos da tela em `src/security-log-model.ts`, tela em `src/security-log-screen.tsx`. Segundo fator do Master em `src/master-second-factor.ts`, ligado em `src/index.ts` (`/master/login`, `/master/login/mfa`, `/master/me`, sessão restrita em `requireMaster`). Roteiro: `docs/runbooks/registro-de-seguranca.md`.
- Eventos: bloqueio sai do ticket 03 (`noteLoginFailure`, também para código de autenticador errado), redefinição de senha e desativação saem das rotas do Admin, reinício de autenticador sai da rota do Master (ticket 02), entrada com senha provisória e primeiro/último acesso saem da abertura de sessão.
- Testes: `tests/security-log-api.test.ts` (cada evento com o ator certo, sessão de suporte, ausência de IP e senha, leitura só pelo Admin da própria Empresa, paginação, guarda de 12 meses e limpeza), `tests/master-login-second-factor-api.test.ts` (login do Master sem código recusado e com código aceito, sessão restrita, recuperação de uso único com contagem, troca de senha mantém o autenticador, bloqueio e limite por IP) e `tests/security-log-model.test.ts`. Os testes do Master que já existiam foram ajustados ao novo login.
- Conferido no navegador local (`cf dev`, dados fictícios): primeiro acesso do Master (senha provisória, senha pessoal, autenticador, Central), código errado recusado, código certo entra, código de recuperação entra uma vez e mostra "restam 9", o mesmo código de recuperação não entra de novo; Auditoria do Admin com os eventos, destaque da entrada provisória e do bloqueio, filtro e aba de acessos. Os eventos de bloqueio, reinício de autenticador e desativação foram semeados no banco local para ver a tela (os caminhos reais estão nos testes de API).
- **Decisões tomadas, a confirmar:**
  - O ator "Suporte Primor" substitui o nome do Master nos eventos que ele causa (reinício de autenticador e ações em sessão de suporte): o cliente não vê quem da equipe agiu. O nome fica só na auditoria do Master.
  - Os nomes das pessoas ficam copiados no evento, para o registro continuar legível se a conta for apagada ou renomeada; somem com o evento aos 12 meses.
  - Master sem a chave de cifra no ambiente não entra (`503`), como as pessoas de papel coberto.
  - Sem autenticador, a sessão do Master é restrita à troca de senha e à configuração; antes ela abria a Central inteira.
  - Se o Master perder o celular e os códigos, o reinício é por SQL no banco de controle, pelo dono do produto (procedimento no runbook). Não há rota para um Master reiniciar o do outro.
  - Bloqueio do próprio Master não entra no registro da Empresa.
- **Antes de publicar:** aplicar a migration `0037` no banco de controle e nos bancos das Empresas; confirmar `MASTER_MFA_ENCRYPTION_KEY` em produção (na homologação já existe), senão o Master não entra lá. Cada Master precisa entrar de novo (as sessões antigas caem) e configurar o autenticador.
- **Ficou de fora:** tela Auditoria completa (outra spec); evento de exclusão de usuário; alerta automático de bloqueio; a Diretoria continua sem a tela.

> 28/12/2026: a parte do código do autenticador deste ticket foi retirada por decisão do dono do produto (`.scratch/v2/issues/33-passkey.md`).
