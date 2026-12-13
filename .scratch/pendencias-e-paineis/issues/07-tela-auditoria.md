# 07: Tela Auditoria

**What to build:** o Admin abre a área Auditoria (hoje "em preparação") e vê, em abas, o registro de acesso à posição individual (quem abriu a posição de qual Promotor, quando, com a sessão de suporte do Master identificada quando for o caso) e o registro de exportações de 12 meses. As duas listas são paginadas (50 por página), filtráveis por período e pessoa, e só o Admin as lê. A fonte do registro de acesso já existe (a tabela "Registro de acessos" do painel de GPS e o registro gravado no servidor); este ticket a leva para a Auditoria. O registro de exportações nasce no ticket 08; aqui a aba lê o que existir e mostra "nenhuma exportação registrada" enquanto isso. O relatório de calibração dos limites do antifraude é de outra spec e ganha a aba dele quando existir. A tela mostra "dados até hh:mm" e a política de retenção de 12 meses.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] A área Auditoria deixa de mostrar "em preparação" para o Admin e mostra a aba "Acesso à posição".
- [ ] A aba lista quem, de quem, quando e em que contexto (inclusive sessão de suporte do Master), paginada e filtrável por período e pessoa.
- [ ] A aba "Exportações" existe e mostra o estado vazio enquanto o ticket 08 não gravar registros.
- [ ] Supervisor, Diretoria e Promotor não veem a área nem conseguem chamar os endpoints dela.
- [ ] A lista nunca mostra coordenada, apenas o fato do acesso.
- [ ] Admin da Empresa A não vê registros da Empresa B (teste de API).
- [ ] O texto da tela informa a retenção de 12 meses e que a limpeza não roda em consulta de leitura.
