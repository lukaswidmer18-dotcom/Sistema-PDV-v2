# 09: Pipeline no GitHub Actions: PR barra, main sobe a homologação, produção por promoção manual

**What to build:** o código passa a chegar à produção pelos três degraus decididos no ticket 26, sem ação manual além da promoção. (1) Todo PR roda os testes e só entra em `main` com tudo verde. (2) O push em `main` migra os bancos da homologação e sobe o Worker da homologação. (3) A produção sobe só quando o dono do produto promove o mesmo commit que já está em homologação, nunca outro; a migração dos bancos roda antes do Worker, em sequência (controle e depois cada Empresa), e para na primeira falha. Voltar atrás é reverter o código; dado volta só pelo marcador do Time Travel.

O Workers Builds está descartado. O workflow atual de qualidade (testes, typecheck e build, em todo push, sem publicar) é o ponto de partida.

**Blocked by:** 05 (Suíte de testes de contrato que bloqueia o PR); ticket 18 (conta Cloudflare do Grupo, token por ambiente e segredos; decisões em .scratch/v2/issues).

**Status:** ready-for-agent

- [ ] O PR roda testes, contratos, typecheck, build e auditoria de dependências (`npm audit --omit=dev` barra severidade alta) com checks de nome único que nunca ficam "skipped"; nenhum check obrigatório usa segredo, e nada usa `pull_request_target` com checkout do fork
- [ ] O push em `main` aplica as migrations em sequência (controle e depois as Empresas da homologação, uma de cada vez), para na primeira falha, e só depois sobe o Worker; migração que falha marca o deploy como falho e avisa o dono do produto por e-mail do GitHub
- [ ] A lógica de "migrar em sequência e parar na primeira falha" é testada como função pura e pela API, sem Cloudflare real; a execução real na homologação é registrada no ticket
- [ ] A promoção para produção é um workflow manual que sobe exatamente o commit que está em homologação (artefato do build ou versão do Worker, nunca reconstruído de outro código) e recusa um commit que não passou pela homologação
- [ ] Só o dono do produto consegue promover: ambiente protegido com aprovador, ou, se o plano gratuito não cobrir em repositório público, restrição de quem dispara; a escolha e o motivo ficam no ticket
- [ ] Antes de migrar produção, o pipeline anota o marcador do Time Travel de cada banco (ticket 08) e só então migra; a promoção recusa seguir se o marcador não foi obtido
- [ ] A regra de "expandir e contrair" está no pipeline: uma migração que remove ou muda tipo de coluna é recusada se a versão anterior que a deixou de usar tem menos de 30 dias, ou está marcada para revisão manual
- [ ] Um token da Cloudflare por ambiente está nos segredos do GitHub, com o escopo mínimo (incluindo D1) confirmado no primeiro teste real; nada de segredo no repositório, e o escopo confirmado fica registrado
- [ ] O runbook diz como promover, como reverter o código com `wrangler rollback`, como o dado volta por Time Travel, e que são caminhos diferentes
- [ ] O primeiro ciclo completo (PR, `main`, homologação, promoção) foi executado ponta a ponta com uma mudança inofensiva e o resultado está registrado; o tempo de atualização do PWA no iPhone fica anotado se for medido
