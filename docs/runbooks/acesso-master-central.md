# Ativar a Central Master

## Configuração inicial

1. Configure `MASTER_BOOTSTRAP_SECRET` como segredo do Worker no ambiente escolhido. Gere um valor aleatório forte e não o salve no Git. Para desenvolvimento local, use o arquivo ignorado `.dev.vars`.
2. Aplique a migration `0010_master_customer_center.sql` no D1 desse ambiente.
3. Publique a versão do Worker e abra o login; selecione **Acesso interno · equipe Primor**.
4. Use a chave de bootstrap uma única vez para criar a conta Master inicial. Ela escolhe o próprio nome, e-mail e senha. Depois desse primeiro cadastro, a chave deixa de habilitar outro Master inicial.
5. Remova ou rotacione o segredo de bootstrap depois de criar a primeira conta. Criar novas contas Master passa a ser tarefa de uma conta Master autenticada.

Com `MASTER_BOOTSTRAP_SECRET` presente, o cadastro público inicial de Empresa fica desativado. Clientes e Empresas são criados pela Central.

## Acesso de suporte

Na lista de Empresas, selecione **Entrar em suporte** e descreva o motivo. O suporte dura 30 minutos, usa uma identidade de operação separada e pode executar as funções do Admin daquela Empresa. Cada requisição fica na Auditoria Master com ação, caminho, método, status, responsável e motivo da sessão. O registro não copia corpo de requisição, coordenadas ou fotos.

Encerre o suporte pelo botão fixo no topo da operação. O logout Master também encerra sessões de suporte ativas. Suspender uma conta Master revoga suas sessões autenticadas.

## Limites antes de produção comercial

- O Master ainda autentica com senha, sem segundo fator. Não habilite acesso a dados reais até adicionar e exigir MFA.
- O código atual usa o D1 configurado para os dados de operação. O isolamento por um D1 distinto para cada Empresa, previsto na ADR 0004, ainda precisa ser concluído antes de cadastrar empresas de clientes independentes em produção.
- O primeiro Master tem uma chave de bootstrap; guarde-a fora do navegador e remova-a do Worker depois da configuração inicial.
- Cobrança é registro manual de estado, plano, observações e data prevista. Não há gateway nem livro razão de faturas/pagamentos.
