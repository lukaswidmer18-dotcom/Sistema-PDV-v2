# Monitoramento de GPS em visitas e ao vivo

Type: grilling
Status: in-progress
Map: ../map.md

## Pedido do dono do produto

Em 10/12/2026, o dono do produto confirmou que considera GPS importante e quer as duas capacidades:

1. Consultar no painel as posições registradas nos momentos da Visita e da Jornada.
2. Acompanhar a localização do Promotor ao vivo durante a Jornada.

Isso amplia as decisões anteriores dos tickets 06, 11, 20, 23 e 29, que definiam leituras pontuais e excluíam rastreamento contínuo.

### Entrega por fases, confirmada em 10/12/2026

- **Fase atual:** manter o app como PWA. Implementar consulta às posições pontuais e acompanhamento ao vivo enquanto o PWA estiver aberto/visível.
- **Evolução futura:** avaliar um app móvel instalável com suporte nativo para manter as atualizações quando a tela estiver bloqueada ou o app em segundo plano.
- O PWA não garante coleta contínua com a tela bloqueada; nesse estado o painel deve mostrar a hora da última posição e indicar que o aparelho pode não estar enviando novas amostras.
- O dono do produto prefere deixar a escolha do canal de distribuição do app futuro para depois.

## Decisões anteriores que precisam ser revistas

- O ticket 06 escolheu PWA e registrou que não há localização contínua em segundo plano.
- O ticket 11 limitou as leituras a início e fim da Jornada, Foto de fachada e encerramento da Visita; o Admin e o Supervisor (nas Regiões dele) podem ver posição individual.
- Os tickets 20 e 23 reservaram telas de mapa para o painel e escolheram Leaflet com tiles públicos da OSM para mapas de PDV; mapa de posição individual ficou fora da fase 1.
- O ticket 29 definiu que o Promotor vê as próprias leituras como texto no app.

## Estado encontrado no repositório

- O painel não tem aba/tela de GPS nem mapa de posições individuais.
- O app do Promotor tem abas Rota/Jornada/Histórico/Perfil, mas ainda não coleta nem envia coordenadas pelo navegador.
- A API de Visitas aceita coordenadas de início e fim, mas o app não as envia; também não há endpoint, armazenamento ou tela para a última posição ao vivo.
- A Jornada e a captura da Foto de fachada ainda não estão implementadas no app atual; o acompanhamento ao vivo deve parar quando não houver Jornada ativa.

## Pesquisa técnica inicial

O `watchPosition()` do navegador atualiza a posição enquanto a página pode executar, mas navegadores podem suspender localização quando a página fica em segundo plano. No iOS, atualizações confiáveis com o app em segundo plano exigem suporte nativo do sistema. Portanto, um mapa ao vivo no PWA aberto não garante continuidade com tela bloqueada ou app minimizado. Fontes: [MDN Geolocation.watchPosition](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/watchPosition), [Chrome for Developers: permissões de localização](https://developer.chrome.com/blog/one-time-permissions), [Apple: atualizações de localização em segundo plano](https://developer.apple.com/documentation/corelocation/handling-location-updates-in-the-background).

Em 10/12/2026, o dono do produto inicialmente pediu atualizações ao vivo com a tela bloqueada, e depois esclareceu a prioridade de entrega: manter o PWA por enquanto e deixar um app para baixar no celular como evolução. Portanto, captura com tela bloqueada fica fora da fase atual. Se essa capacidade entrar na versão futura, Android exige permissão de localização em segundo plano e serviço de localização apropriado; a Apple exige configuração de atualizações de localização em segundo plano. Mesmo com suporte nativo, sistema operacional, economia de bateria, permissões e fabricante podem interromper ou atrasar amostras.

Opções encontradas para uma futura versão instalável, ainda sem escolha: plugin comunitário de geolocalização em segundo plano para Capacitor, ou SDK nativo comercial da Transistor Software com wrapper Capacitor. O plugin oficial `@capacitor/geolocation` declara que não oferece geolocalização em segundo plano diretamente. Fontes: [Capacitor Geolocation](https://next.capacitorjs.com/docs/apis/geolocation), [plugin comunitário](https://github.com/capacitor-community/background-geolocation), [Transistor Software: SDK e licença](https://docs.transistorsoft.com/purchase/?platform=capacitor), [Android: permissões de localização](https://developer.android.com/develop/sensors-and-location/location/permissions), [Android: serviços de localização](https://developer.android.com/about/versions/14/changes/fgs-types-required).

## A decidir antes de implementar

- Canal de distribuição do app instalável futuro em Android e iPhone e eventual necessidade de publicação nas lojas; o dono do produto ainda não sabe e decidirá depois de comparar as opções. O painel continua web.
- Intervalo e precisão de atualização, limites de bateria/dados móveis e indicador visível de localização ativa.
- Quem vê o mapa ao vivo, se o Promotor vê o próprio mapa, e se todo acesso individual gera auditoria.
- Comportamento sem sinal, quanto tempo a última posição fica visível e retenção de pontos históricos.
- Quando iniciar e parar (Jornada aberta, almoço, encerramento manual e Jornada fechada automaticamente), e como informar o Promotor e registrar sua ciência.
- Limites de finalidade, retenção e acesso a validar com Jurídico/RH, relacionados aos tickets 16 e 19.

## Escopo de implementação depois das decisões

- PWA atual: mapa ao vivo com última atualização/precisão e estado de conexão enquanto o app está visível, além de consulta às posições pontuais da Jornada e da Visita.
- API e banco: fluxo separado para amostras de rastreamento, acesso restrito por Empresa e Região e auditoria de visualização individual.
- App: consentimento/ciência antes de iniciar, estado claro de captura ativa e envio resiliente sem descartar amostras pendentes.
- Homologação da fase PWA: teste em Android e iPhone reais, incluindo primeiro plano, troca de app/tela bloqueada, sem rede e permissão negada; confirmar que a interface informa quando a posição fica desatualizada.
- Homologação da futura versão instalável: adicionar testes de localização em segundo plano e consumo de bateria em Android e iPhone reais.

## Incremento de código em andamento

- Migration `0007_gps_tracking.sql`: Jornada com início/fim e precisão, última posição ao vivo (uma linha por Promotor) e registro de quem consultou posições.
- PWA do Promotor: aviso e aceite registrado ao iniciar a Jornada, botões de início/fim, coleta imediata e a cada 30 s enquanto visível, pausa ao ir para segundo plano e retomada quando volta. A Jornada continua funcionando se a permissão de GPS for negada; a posição fica ausente.
- Painel Admin: abas Ao vivo e Histórico, atualização ao vivo a cada 15 s, status desatualizado após 2 min, precisão e links opcionais para abrir a posição no OpenStreetMap. Admin também vê a posição final da Visita; o acesso é registrado em Auditoria.
- Segurança/retensão: consulta isolada por Empresa, sessão encerrada ao desativar Promotor, posição ao vivo removida ao encerrar Jornada e limpeza de coordenadas/registros com mais de 12 meses ao abrir o Histórico GPS.
- Limite desta entrega: GPS no painel é Admin-only até o sistema ter associação a Regiões para restringir o Supervisor. O PWA não mantém coleta em segundo plano e não armazena amostras sem rede.
- Pré-requisito de execução: aplicar a migration 0007 ao D1 antes de publicar o Worker que contém estas rotas.

### Estado atualizado do código — 11/12/2026

- Os campos de precisão e as tabelas de posição ao vivo foram consolidados em `db/migrations/0009_gps_tracking.sql`; os endpoints de captura, consulta ao vivo e histórico e a tela GPS do Admin estão integrados a `src/index.ts` e `src/main.tsx`.
- A tela do Promotor pede aceite explícito do aviso antes da Jornada, coleta a posição inicial/final quando o navegador permite e tenta enviar a última posição a cada 30 segundos. O navegador pode limitar o envio em segundo plano; não existe fila offline de amostras.
- A tela Admin registra as consultas e mostra coordenadas sem encaminhá-las a um serviço de mapas externo. A posição final da Visita também aparece na lista após consulta auditada.
- O aceite atual é uma barreira técnica provisória, não um texto jurídico aprovado. Os tickets 16 e 19 seguem abertos; GPS com Promotores reais continua bloqueado até registrar base legal, finalidade, retenção e aviso aprovados.
- Antes de publicação, conferir se `0009_gps_tracking.sql` está aplicada no D1 correto e verificar o backup/rollback. Não usar este branch para dados reais até as validações jurídicas e a migração remota estarem confirmadas.
