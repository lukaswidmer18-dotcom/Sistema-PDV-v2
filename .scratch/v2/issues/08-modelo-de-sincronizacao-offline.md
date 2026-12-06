# Modelo de sincronização offline

Type: grilling
Status: open
Blocked by: 06
Map: ../map.md

## Question

Como o app trabalha sem internet? O que é baixado para o aparelho antes da Jornada (Rota, PDVs, produtos, Checklist), por quanto tempo vale, como cada registro é enviado (fila por item, chave contra duplicidade, horário do aparelho), o que acontece quando o servidor recusa um registro, como o Promotor vê o estado de cada item e quando o app exige sincronizar.

Insumo da decisão PWA (06/12/2026): o app é um PWA, e o armazenamento local do navegador (sobretudo no iPhone) pode ser limpo pelo sistema, e a sincronização em segundo plano com o app fechado não é garantida. Isso pesa em "o que acontece com fotos ainda não sincronizadas" e em "quando o app exige sincronizar". Ver `docs/research/2026-12-capacidades-do-pwa.md` quando pronta.
