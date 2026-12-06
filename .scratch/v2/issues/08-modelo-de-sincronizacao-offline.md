# Modelo de sincronização offline

Type: grilling
Status: open
Blocked by: 06
Map: ../map.md

## Question

Como o app trabalha sem internet? O que é baixado para o aparelho antes da Jornada (Rota, PDVs, produtos, Checklist), por quanto tempo vale, como cada registro é enviado (fila por item, chave contra duplicidade, horário do aparelho), o que acontece quando o servidor recusa um registro, como o Promotor vê o estado de cada item e quando o app exige sincronizar.

Insumo do ticket resolvido "Stack do PWA do Promotor" (06/12/2026): o app é um PWA instalado (obrigatório nos dois sistemas) com fila offline em IndexedDB e service worker pelo Workbox. No iPhone não há sincronização com o app fechado (nem Background Sync, nem push silencioso); no Android o Background Sync do Chromium ajuda mas não tem garantia de tempo. O armazenamento local pode ser despejado pelo sistema (tudo ou nada por origem; regra de 7 dias do Safari fora da Tela de Início), e perder a chave do Aparelho exige Liberação do Admin. Cabe decidir aqui: o que acontece com fotos pendentes, se "Encerrar Jornada" espera ou exige a fila vazia, tamanho das fotos (reduzir antes de guardar), pedir `persist()` e reenvio ao abrir ou ao voltar a rede. Fatos nas seções 3 e 4 de `docs/research/2026-12-capacidades-do-pwa.md`. O ticket "Protótipo do PWA em aparelhos reais" mede despejo de 7 dias e envio com o app fechado.