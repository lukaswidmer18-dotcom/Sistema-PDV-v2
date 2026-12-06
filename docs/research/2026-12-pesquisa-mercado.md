# Pesquisa de mercado e boas práticas (dez/2026)

Insumo para o wayfinder da v2. Resumo próprio das fontes listadas ao fim.

## 1. Nota de Execução Perfeita (Perfect Store)
Indicador composto por PDV: média ponderada de pilares (disponibilidade, preço, share de
gôndola, ponto extra, material de PDV), cada um de 0 a 100. Sugestão de pesos usada no mercado:
30/20/20/15/15. A nota aparece no app do promotor e a queda é comunicada no mesmo dia. Agrupar
por rede, região e promotor para achar padrões. Priorizar lojas de alto volume com nota baixa.

## 2. Roteirização inteligente
Otimizar a ordem para mais tempo na loja e menos deslocamento. Frequência por importância:
PDVs estratégicos (top 20% em volume) semanalmente; demais quinzenal ou mensal.

## 3. Reconhecimento de imagem
Concorrentes extraem share de gôndola, ruptura, conformidade de planograma e presença de material
de PDV direto das fotos, com resultado ainda durante a visita. Fase futura; padronizar a captura
de fotos já pensando nisso.

## 4. Offline-first
- Gravar localmente antes de enviar; a sincronização é um efeito assíncrono.
- Estado visível por item: na fila, sincronizando, sincronizado, falhou.
- Idempotência para que a nova tentativa não duplique registros.
- Avisar quando o aparelho ficou muito tempo sem sincronizar.
- Eventos de negócio aditivos (visita, foto, ruptura) não combinam com "último que grava vence".

## 5. Antifraude de localização
Apps de GPS falso têm dezenas de milhões de downloads e são usados por equipes de campo. No
Android é possível detectar localização simulada (`Location.isFromMockProvider()` / provedor mock
ativo). Combinar com foto só pela câmera, marca d'água de hora/GPS e distância ao PDV como sinal
de risco.

## 6. LGPD e trabalhista
Rastreamento durante a jornada é aceito quando ligado ao trabalho, transparente e com ciência do
empregado; monitorar fora do expediente é risco (LGPD e desconexão). Encerrar o monitoramento ao
fim da jornada.

## 7. Ponto eletrônico
Se o ponto do app for registro oficial de jornada, enquadra-se como REP-P (Portaria 671/2021):
comprovante de registro, assinaturas eletrônicas, arquivos fiscais (AFD/AEJ). Decidir se continua
apenas como controle interno de almoço ou se integra a um sistema homologado.

## 8. Gamificação
Ranking visível no app, pontuando comportamentos (insumos) e não só resultados, com normalização
por dificuldade de território. O maior ganho está no meio da distribuição. Depende de offline-first
para que nenhuma ação deixe de ser contada.

## 9. Outros recursos recorrentes no mercado
Tarefas/campanhas enviadas pelo backoffice ao app; controle de despesas e quilometragem; ponto
eletrônico integrado; relatório de visita imediato.

## Fontes
- Involves Stage — https://involves.com/en/stage ; https://involves.com/stage/?p=590 ; https://involves.com/en/stage/smart-router/
- Agile Promoter (ABES) — https://abes.org.br/en/?p=2256
- Perfect Store — https://beatroute.io/kpi/perfect-store-score-kpi/ ; https://d2gjr3pywvy5gc.cloudfront.net/en/blog/perfect-execution-pos/
- Image recognition — https://apps.apple.com/us/app/shelfwatch/id1498946973 ; https://sourceforge.net/software/product/Sterison-Image-Recognition/
- Offline-first — https://www.educba.com/offline-first/ ; https://developers.google.com/open-health-stack/design/offline-sync-guideline ; https://dzone.com/articles/offline-first-sync-conflict-resolution
- Mock location — https://stories.hypertrack.com/hypertrack-detects-mock-locations-android/ ; https://airpinpoint.com/blog/fake-gps-spoofing-fleet-detection
- LGPD/GPS — https://revistaoeste.com/variedades/empresa-pode-rastrear-funcionario-pelo-celular/ ; https://lopescastelo.adv.br/?p=33430
- Portaria 671 — https://www.deel.com/pt/blog/ponto-eletronico/
- Gamificação — https://spotio.com/features/sales-gamification/ ; https://beatroute.io/resources/blog/gamification-the-next-big-thing-in-field-sales-operation/
