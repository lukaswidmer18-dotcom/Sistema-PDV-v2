# 10: E2E com Playwright em Chromium e WebKit nos fluxos PWA e Worker

**What to build:** uma suíte de ponta a ponta que abre o app e o painel num navegador de verdade e percorre os fluxos críticos contra o Worker, para pegar regressão de service worker, IndexedDB, offline e geolocalização antes do aparelho real. Cobre Chromium e WebKit (que não é o Safari, mas é o motor mais próximo disponível), com câmera falsa só no Chromium. Instalação na Tela de Início e push não são testáveis aqui e ficam com o roteiro de 15 minutos em aparelho.

Escopo inicial, com o que existe hoje: login do Promotor e do Admin, baixar o pacote do dia, abrir a Rota salva sem rede, iniciar e encerrar a Jornada, iniciar uma Visita, registrar Validade, Caixas abertas e Ruptura, tirar foto com câmera falsa, concluir ou encerrar como incompleta, e recuperar depois de recarregar. Quando a fila offline existir (spec `fila-offline`), a suíte ganha os cenários de modo avião, rede intermitente, reenvio idempotente e sessão vencida.

**Blocked by:** fila-offline/01 (fila local com UUID que sobrevive à reabertura); 09 (Pipeline no GitHub Actions).

**Status:** ready-for-agent

- [ ] A suíte roda em Chromium e em WebKit, em execução única (sem modo `watch`, por causa do Windows), a partir de um comando documentado
- [ ] Os fluxos do escopo inicial passam nos dois motores contra o Worker local com bancos de teste e dados fictícios gerados por script
- [ ] O cenário "sem rede" abre o app já instalado em cache, mostra a Rota salva e mostra de forma visível o que não funciona offline; depois de a fila offline existir, os cenários de modo avião e reenvio entram sem mudar a estrutura da suíte
- [ ] A câmera falsa funciona no Chromium; no WebKit o cenário de foto é marcado como não coberto, com o motivo escrito, e nunca como verde
- [ ] Um E2E contra a homologação roda somente depois do merge em `main`, nunca em PR, e nunca usa segredo em PR de fork
- [ ] Falha de E2E gera trace e captura de tela como artefato do job, sem dado pessoal
- [ ] A suíte não tenta testar push nem instalação na Tela de Início; o roteiro em aparelho lista esses itens como responsabilidade dele
- [ ] O tempo da suíte fica dentro de um orçamento razoável (alguns minutos) e o tempo está registrado no ticket
