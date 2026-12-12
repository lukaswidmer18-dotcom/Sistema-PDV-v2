# Roteiro de teste na homologação (prontidão para teste real)

Ambiente: https://sistema-pdv-v2-staging.lukaswidmer18.workers.dev (Worker `sistema-pdv-v2-staging`). Só dados fictícios. **Nunca publique em produção a partir deste roteiro.**

Credenciais não ficam no repositório. Para entrar como Admin da homologação, use a senha do responsável ou redefina com `npm run reset:admin -- --mode staging` (`docs/runbooks/resetar-acesso-admin.md`). O Promotor de teste é criado/ajustado pelo Admin em Promotores.

## Estado aplicado na homologação

- Migrations 0001–0024 e 0026 aplicadas nos três bancos (controle, Empresa homologação, Empresa Sabor da Terra). Não existe 0025.
- Código publicado em homologação (versão `947536fb-a1f4-48a4-8616-d28b84d3c702`).
- `pragma_table_info` e `json_each` confirmados na D1 real (usados pela verificação de provisionamento e pelo Desempenho).
- Turnstile: chave de site configurada; o secret é um Worker secret (ver `degustacao-turnstile.md`).

## 1. Degustação (prioridade)

Link público por Empresa: `/solicitar-degustacao/<id-da-empresa>` (o Admin vê o link pronto na aba Degustações) (id da homologação: `9bb6d24f-17ab-4d23-b28f-c9655b1d79c1`).

1. Abra o link num navegador normal (o widget Turnstile não passa em navegador automatizado, de propósito).
2. Preencha supervisor, data do evento, início/fim, cidade, endereço, loja, Clifor, produto/evento, vendedor, promotor e justificativa (mínimo 50 caracteres).
3. Anexe um PDF dos pedidos do PDV (obrigatório, até 5 MB). Envie. Anote o código `XXXXX-XXXXX-XXXXX-XXXXX` (aparece uma vez e é salvo neste aparelho).
4. Em "Consultar", digite o código: deve mostrar "Pendente". Código errado: "Solicitação não encontrada".
5. Entre como Admin → aba Degustações: a solicitação aparece; abra o PDF (baixa só com sessão); aprove ou rejeite com justificativa (confirmação antes). O vendedor vê a decisão pelo código.
6. Depois de decidida: "Excluir PDF" remove o anexo (o registro e a decisão ficam).
7. Isolamento: um Admin da outra Empresa não vê a solicitação nem o PDF.

Casos negativos: PDF acima de 5 MB (413), arquivo que não é PDF, PDF com JavaScript embutido, justificativa curta, reenvio do mesmo formulário (devolve o mesmo código, não duplica).

## 2. Checklist de fotos

Admin → Checklist: criar/editar/ordenar/ativar itens, definir mínimo de fotos por item e **Publicar** a versão. Promotor: ao iniciar a Visita vê o checklist publicado, tira as fotos (fachada obrigatória), e Finalizar só habilita com tudo atendido. Fotos ficam na D1 (piloto; ADR 0009).

## 3. Campos dos Formulários

Admin → Campos dos Formulários: campos obrigatórios do núcleo são protegidos; campos configuráveis aparecem nos formulários do Promotor e nos detalhes da Visita. Teste: criar campo, preencher como Promotor, conferir em Visitas → Detalhes.

## 4. Desempenho, Revisão, GPS

- Desempenho: dados reais por período e filtros; Supervisor/Promotor não acessam.
- Revisão: fila, decisão com justificativa, trilha de auditoria.
- GPS: mapa com Promotores e PDVs (identificação, hora, precisão), filtros Ao vivo/Histórico, tabela de acessos. PDV só aparece no mapa com coordenada cadastrada (`docs/runbooks/mapa-gps.md`). Os tiles vêm do OpenStreetMap (terceiro).

## 5. Promotor no celular

Lista em `docs/runbooks/promotor-offline.md` (instalar na tela inicial, modo avião, Voltar do Android, GPS negado, sessão expirada, 360 px).

## O que ainda bloqueia teste com dados reais

- Tickets jurídicos 16 e 19 (enquadramento dos promotores e localização) sem aprovação registrada.
- Fotos na D1 é piloto: habilitar R2 antes de uso real (ADR 0009). Linha de foto de 1,4 MB não foi exercitada numa D1 real; se falhar, usar fragmentos como na Degustação.
- Provedor de tiles OSM é terceiro: aprovar ou trocar antes de exibir posições reais.
- Limite de CPU do plano Workers Free com PDF de 5 MiB: confirmar o plano e medir em homologação.
- Sem limite por IP (sem WAF/DO) nem CSP; há limite por Empresa (pendentes, bytes, 60/hora).
- Retenção de 12 meses: existe a exclusão manual do PDF; não há rotina agendada.
- Telas React testadas por testes de lógica e fumaça local, não em aparelhos reais (ticket 17).
- Resíduo de teste em homologação: solicitação `00000000-0000-4000-8000-0000000d1d1d` ("LOJA TESTE LIMITE D1") no banco da Empresa homologação; apague com `DELETE FROM degustation_requests WHERE id='00000000-0000-4000-8000-0000000d1d1d'`.
