# Diagnóstico da v1 (SISTEMA-CONTROLE-DE-PDV)

Leitura do código do commit `0db25f9` (dez/2026). O sistema não foi executado.

## O que a v1 faz

- **Stack:** Express 4 + Prisma + PostgreSQL; React 18 + Vite + Tailwind; Capacitor (APK Android);
  Vercel Blob para fotos/PDFs; deploy Vercel ou Docker Compose.
- **Promotor (app):** rota do dia/semana; visita a PDV com checklist ordenado (1ª foto = fachada,
  antifraude de presença); validade, ruptura (gôndola/depósito/troca), pesquisa de preço vs.
  concorrente; encerramento com caixas abertas; justificativa de PDV não visitado; ponto de almoço
  com GPS e bateria; fila offline em IndexedDB.
- **Admin (web):** usuários, PDVs e produtos (import Excel com desfazer por lote), rotas,
  checklist configurável (FOTO, TEXTO, SIM_NAO, MULTIPLA_ESCOLHA, foto condicionada à resposta),
  campos extras de formulário, mapa ao vivo com rastro, cobertura do dia, PDVs não visitados,
  ranking (50% nota, 30% cobertura, 20% justificativa), alertas de ruptura, preços, custo por
  visita/caixa (salário ÷ 220h).
- **Portal público de degustação:** solicitação sem login, aprovação pelo admin.

## Problemas encontrados

### Bugs de dados / operação
1. Nenhum controller tem `try/catch`; Express 4 não captura erro de handler `async` → requisição pendurada e risco de derrubar o processo.
2. `deleteVisitAdmin` e `deleteRouteEntry` não apagam `ChecklistResponse` → a FK bloqueia a exclusão.
3. Remover um PDV da rota apaga as visitas executadas daquele dia (fotos, preços, rupturas).
4. Fila offline: erro não-rede (ex.: 422) trava toda a fila atrás dele.
5. Ações offline usam o horário de sincronização, não o real → duração e custo distorcidos.
6. Fusos misturados (hora local do servidor vs. "data como UTC") → visitas após 21h BRT caem no dia seguinte.

### Segurança
7. Consulta pública "minhas degustações" com busca `contains` por nome expõe pedidos de terceiros.
8. `JWT_SECRET` com fallback fixo; seed com senhas `admin123`/`promotor123` divulgadas no `INICIAR.bat`.
9. `.claude/settings.local.json` versionado.
10. Fotos públicas no Blob; upload validado só pela extensão.
11. `AndroidManifest` sem permissões de localização/câmera.

### Estrutura
12. Regra de negócio nos controllers, sem camada de serviço nem validação de schema.
13. Zero testes automatizados.
14. Telas gigantes (`PontoPage` 1.300 linhas, `RoutesPage` 790).
15. Listagens sem paginação.
16. Status/papéis como `String`; campo `company` sem isolamento por empresa.
17. Sem refresh token (JWT 12h expira no meio da sincronização offline).
