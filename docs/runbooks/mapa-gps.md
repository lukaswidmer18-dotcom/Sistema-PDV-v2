# Mapa do GPS (Leaflet + OpenStreetMap)

Tela GPS do Admin: mapa com Promotores (posição ao vivo e histórico) e PDVs. Código: `src/gps-map.tsx`, `src/gps-map-config.ts`, `src/gps-screen.tsx`.

## Quem recebe o quê (terceiros)

- Os **servidores de tiles do OpenStreetMap** (`tile.openstreetmap.org`) recebem do navegador do Admin: IP, User-Agent, `Referer` (só a origem, por `referrerPolicy: strict-origin-when-cross-origin`) e a **área vista no mapa** (os tiles pedidos por zoom/x/y).
- Eles **não** recebem nome, ID nem coordenadas dos Promotores como dado. Em zoom alto o conjunto de tiles pode revelar a área aproximada que o Admin está olhando.
- Nenhuma coordenada é enviada a geocodificador. PDV não usa busca de endereço: a coordenada é colada pelo Admin.
- O `Referer` é exigido pela política do OSM; não troque por `no-referrer`.
- Políticas: https://operations.osmfoundation.org/policies/tiles/ e https://osmfoundation.org/wiki/Privacy_Policy
- A política de tiles do OSM é para uso leve e sem garantia. Para volume alto ou SLA, trocar de provedor.

## Trocar o provedor de tiles

Editar só `TILE_URL_TEMPLATE` e `TILE_ATTRIBUTION` em `src/gps-map-config.ts` e fazer novo build.
Provedores com chave (MapTiler, Stadia, etc.) exigem restringir a chave ao domínio. Stadia não permite proxy por Worker.
Não existe CSP hoje; quando o ticket 23 criar, liberar `img-src` para o host do tile.

## Auditoria e retenção

- Cada consulta de `/api/gps/live` e `/api/gps/history` grava no servidor uma linha em `location_access_log` por Admin, Promotor e dia (UTC), só para Promotores realmente retornados. `context` = `gps` ou `gps:suporte:<id do Master>` (sessão de suporte). Falha ao gravar a auditoria bloqueia a resposta (fail-closed).
- `GET /api/gps/access-log` (Admin, paginado) alimenta a tabela "Registro de acessos".
- Retenção provisória de 12 meses. A limpeza roda ao finalizar Jornada (lote limitado, `purgeExpiredLocationData`), nunca em GET. Para cobrir a Empresa sem finalização de Jornada, o Cron Trigger da homologação também chama a função a cada hora (ver `docs/runbooks/rotinas-agendadas.md`).

## Risco a revisar

Esta tela mostra posição de Promotores em mapa embutido, o que revisa a decisão do ticket 23 ("sem mapa embutido para posições"). Registrar a revisão no mapa/ADR (`.scratch/`, não alterado aqui) e validar com os tickets jurídicos 16 e 19 (base legal, aviso ao Promotor, retenção e exposição do nome do Master no registro de acessos da Empresa).
