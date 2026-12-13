# 06: Registro de segurança de 12 meses para o Admin e verificação em duas etapas no login do Master

**What to build:** o Admin vê, na área Auditoria da Empresa dele, o registro de segurança: primeiro e último acesso de cada usuário e os eventos de conta bloqueada, senha redefinida (por quem), autenticador reiniciado (por quem), usuário desativado e entrada com senha provisória. Sem IP e sem senha, com 12 meses de guarda. No mesmo corte, o login do Master passa a exigir o código do autenticador (ou de recuperação), fechando a pendência de MFA antes de a Central operar com dados reais.

**Blocked by:** 02 (Verificação em duas etapas obrigatória para Admin e Diretoria, com 10 códigos de recuperação), porque o login do Master reaproveita o serviço de segundo fator e o reinício do autenticador é um dos eventos registrados.

**Status:** ready-for-agent

- [ ] Os eventos listados são gravados no banco de controle com usuário, Empresa, tipo, quem agiu (quando houver) e instante; nenhuma linha guarda IP, senha, código ou segredo.
- [ ] O primeiro e o último acesso de cada usuário (data, hora, app ou painel) ficam disponíveis, e o painel destaca quando a entrada com senha provisória aconteceu.
- [ ] O Admin lê o registro filtrado pela própria Empresa na área Auditoria, com lista paginada; Supervisor, Diretoria e Promotor não têm acesso, e um Admin de outra Empresa não vê nada. Se a tela Auditoria completa ainda não existir, esta fatia entrega uma visão mínima dentro dela.
- [ ] Eventos de bloqueio vêm do ticket 03, de redefinição e desativação vêm das ações do Admin, e de reinício do autenticador vêm do ticket 02; cada um aparece no registro com o ator correto.
- [ ] A limpeza diária apaga eventos com mais de 12 meses, junto da limpeza de contadores de bloqueio, e fica visível nas rotinas agendadas.
- [ ] O login do Master exige o código do autenticador ou um código de recuperação; sem autenticador configurado a sessão fica restrita à configuração. A sessão deixa de nascer marcada como verificada sem o código.
- [ ] O Master usa um código de recuperação uma única vez e vê quantos restam; trocar a senha não desativa o autenticador.
- [ ] Testes de API cobrem: cada evento gravado com o ator certo, ausência de IP e senha, leitura só pelo Admin da Empresa, retenção de 12 meses, login do Master sem código recusado e com código aceito.
