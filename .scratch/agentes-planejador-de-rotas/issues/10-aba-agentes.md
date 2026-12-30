# 10: Aba Agentes (catálogo, conversa e movimento)

**What to build:** Entrada **Agentes** no menu do Admin, com o catálogo, a conversa com o Planejador de Rotas (ficha 05) e a chave na Central Master. Spec: `agentes-planejador-de-rotas`, seção "Aba Agentes"; ticket 32, decisões 16 e 17; histórias 29 a 31.

**Blocked by:** 05.

**Status:** ready-for-human (falta ver em navegador, na homologação)

- [x] Item "Agentes" no menu, só para o perfil `admin`.
- [x] Catálogo com nome, o que o agente faz e o estado: disponível, desligado, indisponível neste ambiente ou limite do dia. Agente sem conversa aparece com o motivo (desde 30/12/2026 abre com as perguntas prontas).
- [x] Conversa: exemplos de pergunta, campo de texto (Enter envia), mensagens, "pensando", fontes com data e hora de cada número, nota boa ou ruim e aviso de que é IA e pode errar.
- [x] Central Master: ligar, desligar, limite diário e uso medido por Empresa.
- [x] Movimento só nesta aba, registrado no `design/DESIGN.md`; "reduzir movimento" desliga tudo.
- [ ] Ver o app de verdade em navegador, com o movimento. Conferido só o desenho parado (claro, escuro e celular) por captura de tela.
- [x] Personagem do agente (ticket 32, decisão sobre personagens por função): a tecla do Primor com rosto, escolhida pelo dono do produto entre três opções em 25/12/2026. O desenho do Analista de dados entra junto com o agente.
- [x] Destino da tela **Planejador** do menu Indicadores: decidido em 30/12/2026, sai do menu e vira perguntas do agente e perguntas prontas dentro da conversa (ticket 32, decisão 19).
- [ ] A conversa não é guardada na tela: sair do agente começa outra. O que o Admin informa fica salvo. O registro de uso fica no banco.
