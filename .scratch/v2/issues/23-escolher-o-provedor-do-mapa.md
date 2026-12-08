# Escolher o provedor do mapa

Type: grilling
Status: open
Blocked by: 22
Map: ../map.md

## Question

Qual provedor e qual biblioteca o painel (e as telas do Supervisor no app) usam para o mapa da Visita e da Jornada (pino da posição lida, do PDV, da posição de referência e círculo de precisão)? As opções, os custos, o que cada terceiro recebe e as lacunas estão em `docs/research/2026-12-provedor-de-mapa-do-painel.md` (ticket [Provedor de mapa do painel](22-provedor-de-mapa-do-painel.md)).

A escolha pesa três coisas em tensão: custo (teto de R$ 500 por mês de infraestrutura, ticket 07), privacidade (terceiro que recebe a área consultada, LGPD, ticket 19) e esforço de construir e manter (tiles próprios no R2 são caros de montar; o mapa embutido é opcional na fase 1?). Decidir também: se a fase 1 já tem mapa embutido ou só coordenadas e distância em texto com "abrir no mapa"; e, se tiver mapa, se o registro de acesso (ticket 11) conta a abertura do mapa ou o clique no link.

Insumos: o jurídico pode responder a pergunta de LGPD dos tiles junto do ticket "Validar com o jurídico o dado fora do Brasil" (não bloqueia a escolha, mas pode mudar a opção); o protótipo do PWA (ticket "Protótipo do PWA em aparelhos reais") pode testar o MapLibre em aparelhos reais. O domínio próprio (ticket "Abrir a conta Cloudflare e registrar o domínio") é pré-requisito dos tiles próprios.

Saiu do ticket [Relatórios e painéis do Admin, do Supervisor e da Diretoria](20-relatorios-e-paineis.md) (item 13).
