# Desempenho do Primor

## Melhorias aplicadas

- O cliente HTTP compartilha GETs idênticos enquanto a requisição está em andamento. Não guarda respostas concluídas, e não junta mutações nem chamadas canceláveis.
- A grade semanal de Rotas consulta os sete dias numa chamada por intervalo. O banco já tem índice em `(company_id, route_date)`. A tela monta os grupos por dia e usa busca O(1) para o status mais recente de cada PDV.
- A lista de Visitas carrega 50 registros por página e a API aceita páginas de até 100. O endpoint seleciona apenas as colunas usadas; o índice `(company_id, started_at)` já cobre a ordenação paginada.
- Dashboard, Rotas, Visitas e carregamento de módulos mostram skeletons. Rotas e Central Master são chunks sob demanda.
- O bundle principal medido caiu de 315,33 KiB (91,96 KiB gzip) para 295,94 KiB (88,54 KiB gzip). Rotas (10,76 KiB) e Central Master (13,50 KiB) são carregados separadamente.
- Os assets são servidos pelo Cloudflare. Brotli está ativo para JavaScript/CSS e os arquivos em `/assets/*`, que têm hash no nome, usam cache de navegador por um ano. O HTML continua revalidável para apontar para os bundles atuais.
- O Worker já tem observabilidade e traces habilitados. A fonte Geist é um arquivo local variável, sem fonte de terceiros.

## Decisões por arquitetura

- Não há campos de busca ou autocomplete no produto atual; não há digitação de busca a debounciar.
- Não há API externa, integração de IA, imagem remota nem script de terceiro. As fotos são capturadas como JPEG para o fluxo de visita e não são servidas como assets estáticos; conversão para WebP/AVIF mudaria o contrato de upload sem reduzir o carregamento atual da interface.
- Workers usa bindings D1 gerenciados, então não existe pool de conexões de aplicação para configurar. Redis acrescentaria uma chamada de rede e risco de dado operacional desatualizado. A deduplicação em voo e os índices existentes atendem as consultas atuais.
- O app é autenticado e monta dados por sessão no cliente; a entrega estática já é feita no build e edge. SSR não evita as chamadas autenticadas ao D1.
- Não há tarefa longa que justifique fila. Escritas de rotas e visitas precisam confirmar consistência antes de mostrar sucesso.
- Listas de Rotas são limitadas a uma janela de até 90 dias; Visitas tem paginação. As tabelas de cadastros são pequenas e permanecem em uma chamada até haver medição que justifique paginação nelas.

## Validação e próximos passos

Typecheck, testes e build passaram. Em staging, o login Master, a consulta semanal por intervalo, paginação e colunas reduzidas foram exercitados. O bundle de staging foi transferido com Brotli por Cloudflare; com limite de 400 KB/s, levou 0,15 s (TTFB 0,13 s, 87.491 bytes comprimidos).

Não havia navegador móvel ou ferramenta de automação de navegador neste ambiente. A renderização responsiva foi conferida pelo build/CSS, mas falta validar em aparelho real e numa rede móvel controlada. O próximo teste manual deve cobrir login, navegação semanal, cadastro e uma visita completa em um aparelho Android/iOS com rede lenta. Métricas de usuários reais exigem ativar Cloudflare Web Analytics ou uma solução de RUM, com a política de privacidade do produto definida.
