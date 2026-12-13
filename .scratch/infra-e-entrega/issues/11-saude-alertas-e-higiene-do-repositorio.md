# 11: `/saude`, alertas por e-mail ao dono do produto e higiene do repositório público

**What to build:** o dono do produto fica sabendo, em até cerca de 5 minutos e por e-mail, quando o sistema quebra, e o repositório público deixa de ser um risco. O sistema expõe `/saude`, sem dado pessoal e sem nome de Empresa, que responde 503 quando: (a) o banco de controle não responde; (b) o banco de alguma Empresa não responde; (c) um trabalho agendado passou do prazo (cada rotina grava "última execução"); (d) a taxa de erro 5xx dos últimos minutos passou do limite. Um monitor externo chama `/saude` e manda e-mail. O resumo diário (custo do mês acima de 80% do teto de R$ 500 e consulta ou exportação acima de 3 s) sai do próprio Worker por e-mail. O alerta nunca leva dado pessoal e identifica a Empresa pelo código.

Na mesma fatia, o repositório ganha secret scanning e push protection, Dependabot e o `main` protegido para todos, inclusive o administrador.

**Blocked by:** 09 (Pipeline no GitHub Actions).

**Status:** ready-for-agent

- [ ] `/saude` existe, responde 200 quando tudo está bem e 503 em cada uma das quatro condições, sem expor nome de Empresa, id de usuário nem detalhe interno; a decisão de cada condição é testada pela API e a lógica pura de "quando é 503" é testada à parte, com limites e prazos como constantes nomeadas
- [ ] O banco de cada Empresa ativa e provisionada é verificado; Empresa suspensa ou sem banco provisionado não derruba `/saude`
- [ ] Cada rotina agendada (encerrar esquecidas, retenção, backup do ticket 08) grava "última execução"; no ambiente sem Cron Trigger (produção hoje) a ausência é tratada como "desligado por decisão", não como falha, e passa a alertar só depois que o dono do produto ligar o Cron
- [ ] O monitor externo está configurado para chamar `/saude` e avisar por e-mail; o endereço do dono do produto fica em segredo da conta, nunca no repositório, e foi exercitado com um cron que não rodou de propósito
- [ ] O resumo diário sai do Worker com custo do mês e consultas ou exportações acima do orçamento de tempo provisório de 3 s; se o envio de e-mail do Worker (ainda beta) falhar, o caminho de reserva do ticket 26 está documentado
- [ ] Nenhum alerta ou e-mail leva nome, coordenada, foto nem CPF; um teste confere o texto do resumo com dados semeados reconhecíveis
- [ ] Secret scanning e push protection estão ligados no repositório (não só na conta); Dependabot cobre `npm` e `github-actions` (segurança sempre, versão semanal) e cada atualização passa na mesma suíte; versão `major` só entra 30 dias depois do lançamento
- [ ] O `main` está protegido para todos: PR obrigatório, checks de nome único e sem job condicional; CODEOWNERS existe e não exige revisão
- [ ] O alerta de orçamento da Cloudflare foi ligado e foi conferido se vale para Workers Paid pago com cartão; o resultado está registrado
- [ ] O runbook diz o que cada alerta significa, quem recebe e o primeiro passo de cada um
