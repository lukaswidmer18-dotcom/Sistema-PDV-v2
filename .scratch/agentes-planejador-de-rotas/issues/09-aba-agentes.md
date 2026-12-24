# 09: Aba Agentes (catálogo, conversa e movimento)

**What to build:** Entrada **Agentes** no menu do Admin. Mostra o catálogo de agentes da Empresa; escolher um abre a tela de conversa (campo de texto, mensagens, indicador de "pensando", resposta com a fonte e a data de cada número, nota boa ou ruim). A interface nasce **antes** do modelo: sem a ficha 05, a conversa abre desabilitada com o aviso de que o agente ainda não está ligado. O movimento desta aba é mais rico que o do resto do sistema, por decisão do dono do produto (24/12/2026). Spec: `agentes-planejador-de-rotas`, seção "Aba Agentes"; ticket 32, decisões 5, 6, 16 e 17.

**Blocked by:** nada para a interface. A conversa de verdade é a ficha 05.

**Status:** ready-for-agent

- [ ] Item **Agentes** no menu do Admin, só para `admin` (Supervisor, Diretoria, Promotor e `admin_terceiro` não veem o item; a rota recusa); o item **Planejador** do menu Indicadores continua até a decisão sobre o destino dele (ver "Decisões a registrar").
- [ ] Catálogo com um cartão por agente: nome, personagem, o que sabe fazer e estado (disponível; desligado pelo Master, com o motivo; limite do dia). Começa com o Planejador de Rotas; o Analista de dados aparece como "em breve" só se o dono do produto quiser (ver decisões).
- [ ] Tela de conversa: campo de texto, lista de mensagens, estado "pensando", estado de erro com texto em português, mensagem de agente desligado; navegação de volta ao catálogo. Sem chamar modelo: a resposta vem de uma interface (`AgentChat`) que a ficha 05 implementa; nos testes, uma implementação falsa.
- [ ] Cada resposta mostra a fonte e a data dos números e dois botões de nota (boa e ruim); a nota só chama a API quando a ficha 05 existir, e fica desabilitada antes.
- [ ] **Movimento (exceção à regra seca):** transição do catálogo para a conversa; entrada das mensagens; indicador de "pensando"; escrita da resposta. Tempos e tokens `--pdv-motion-*` novos definidos aqui e **registrados em `design/DESIGN.md`** (tabela de Movimento e a nota de exceção). Só `transform` e `opacity` se movem; nada de animação em lista longa; "Reduzir movimento" desliga tudo e mantém o estado final.
- [ ] Só tokens `--pdv-*`, sem hex; paleta GALNAR e Neobrutalismo (contorno, sombra dura, Geist); leitura de `DESIGN_SYSTEM.md` e `design/DESIGN.md` antes de desenhar.
- [ ] Acessibilidade: a conversa é uma região viva (`aria-live`) que anuncia a resposta; o foco volta ao campo depois de enviar; navegável por teclado; contraste conferido nos dois temas.
- [ ] Testes: renderização do catálogo por estado; recusa por perfil; conversa desabilitada sem a ficha 05; `prefers-reduced-motion` sem animação; ausência de hex nos estilos novos.

**Decisões a registrar antes de começar (perguntar ao dono do produto)**

1. O destino da tela Planejador do menu Indicadores: sai quando a aba Agentes existir, ou fica como "ver detalhes" aberta de dentro do agente?
2. O catálogo mostra o Analista de dados como "em breve" ou só o que existe?
3. Nome e personagem do Planejador de Rotas (ticket 32, decisão 6: persona com nome, tom e avatar).
