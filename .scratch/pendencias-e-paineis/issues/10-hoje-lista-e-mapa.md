# 10: "Hoje" com Lista e Mapa de PDVs

**What to build:** uma área "Hoje" no painel mostra a Rota de hoje por Promotor, com as entradas visitadas, em andamento e ainda sem Visita, a Jornada como fato (aberta ou fechada), os itens na fila e o último contato. O usuário alterna entre Lista e Mapa. No Mapa (Leaflet, tiles públicos da OSM com URL trocável por Stadia ou MapTiler), cada PDV é um pino colorido pela situação (visitado, em andamento, ainda sem Visita), sempre na coordenada cadastrada do PDV e nunca na leitura de posição do Promotor. PDV sem coordenada aparece só na Lista e conta nas pendências de PDV sem coordenada. O mapa nunca é o único caminho: a Lista mostra tudo e continua funcionando se os tiles forem bloqueados. A tela nunca mostra horário de entrada, atraso nem rastro. Admin vê a Empresa; Supervisor vê as Regiões dele, só leitura. O dia local segue o fuso da Região.

**Blocked by:** None (can start immediately). A coluna "itens na fila" mostra zero com o texto explicativo até a spec `fila-offline` entregar o estado de envio.

**Status:** ready-for-agent

- [ ] O Admin abre "Hoje" e vê, por Promotor, a Rota do dia com a contagem de visitadas, em andamento e sem Visita, e a Jornada como "aberta" ou "fechada".
- [ ] O botão Lista e Mapa alterna a visão; no Mapa o pino de cada PDV muda de cor conforme a situação e segue a coordenada cadastrada do PDV.
- [ ] Nenhuma posição de Promotor aparece no Mapa e a tela não mostra hora de entrada, atraso nem rastro.
- [ ] PDV sem coordenada aparece na Lista com a marca "sem coordenada" e fica fora do Mapa.
- [ ] Com o provedor de tiles bloqueado ou fora do ar, a Lista continua funcionando e o Mapa mostra um aviso, sem erro que trave a tela.
- [ ] O Supervisor vê só as Regiões dele e não edita nada; o dia usado é o dia local da Região.
- [ ] A Diretoria e o Promotor recebem recusa ao chamar o endpoint.
- [ ] Teste de API: a Empresa A não vê Rota nem Jornada da Empresa B; o Supervisor não vê Promotor de Região alheia.
- [ ] O mapa só carrega depois que o usuário o abre (não há pedido a terceiro ao abrir a área) e a troca de provedor continua sendo só uma URL de configuração.
