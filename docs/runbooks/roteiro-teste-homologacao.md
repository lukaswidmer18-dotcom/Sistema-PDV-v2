# Roteiro de teste na homologação (prontidão para teste real)

Ambiente: https://sistema-pdv-v2-staging.lukaswidmer18.workers.dev (Worker `sistema-pdv-v2-staging`). Só dados fictícios. **Nunca publique em produção a partir deste roteiro.** Desde 23/12/2026 a homologação não recebe a `main` sozinha (`docs/runbooks/publicacao-automatica.md`): o que está aqui é a última publicação manual.

Credenciais não ficam no repositório. Para entrar como Admin da homologação, use a senha do responsável ou redefina com `npm run reset:admin -- --mode staging` (`docs/runbooks/resetar-acesso-admin.md`). O Promotor de teste é criado/ajustado pelo Admin em Promotores.

## Estado aplicado na homologação

- Migrations 0001–0024 e 0026 a 0048 aplicadas nos três bancos (controle, Empresa homologação, Empresa Sabor da Terra; as 0040 a 0047 em 20/12/2026 e a 0048 em 21/12/2026). Não existe 0025. Em 12/12/2026 a D1 real confirmou as tabelas novas (`import_batches`, `score_configs`, `visit_scores`, `user_devices`, `device_release_requests`, `device_events`, `scheduled_runs`) e as colunas `pdvs.pdv_class`, `pdvs.activated_at`, `sessions.device_hash` e `sessions.sync_only_until`. A 0032 (`visits.all_available`) foi aplicada em 12/12/2026 e a coluna existe nos três bancos.
- Código publicado em homologação: versão `11f92e7c-a4e4-4a85-b3c2-a9c8d02e9f3a`, da `main` em `7eff993` (21/12/2026, publicada pelo deploy automático, com o design GALNAR; antes, a `5af3fc43…` da `main` em `45b8e5d`, a `e2d1bc31…` da `main` em `2516ccd` e a `ab1754b8…` da branch `feat/todos-disponiveis`), com o Cron Trigger `7 * * * *` ligado só aqui. A produção está na `e0f18192…`, o mesmo código da `main` em `7eff993`, publicada no mesmo run depois da aprovação no GitHub. Daqui em diante todo merge na `main` segue esse caminho (`docs/runbooks/publicacao-automatica.md`).
- Fumaça externa depois do deploy: página inicial, manifest, `sw.js` e configuração pública da Degustação respondem 200; as rotas novas (`/api/devices`, `/api/imports`, `/api/frequency/overdue`, `/api/score/config`, `/api/visits/:id/score`, `/api/master/scheduled/runs`) respondem 401 sem login. **Nenhuma tela nova foi aberta com usuário logado nem em aparelho real; o cron ainda não foi conferido.**
- `pragma_table_info` e `json_each` confirmados na D1 real (usados pela verificação de provisionamento e pelo Desempenho).
- Turnstile: chave de site configurada; o secret é um Worker secret (ver `degustacao-turnstile.md`).
- **Vínculo do Aparelho:** o Promotor passou a precisar de `deviceId` no login. Promotores de teste entram de novo no celular que vão usar; sessões abertas antes da 0031 não têm vínculo e valem no máximo 8 h.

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

## 6. Importar planilhas (Admin → Configuração)

Guia completo: `docs/runbooks/carga-inicial-por-planilha.md`. Use só dados inventados.

1. Abra "Importar planilhas", baixe o modelo .xlsx de **Regiões** e preencha 2 linhas. Escolha o arquivo: a conferência mostra Novos/Atualizados/Sem mudança/Com erro e **nada é gravado ainda**.
2. Grave. Reenvie o mesmo arquivo: tudo vira "Sem mudança", sem lote novo.
3. Repita na ordem **Produtos, PDVs, Produtos por PDV, Promotores, Rotas**. Erros de propósito: Clifor repetido no arquivo (recusa todas as linhas repetidas), Região inexistente, coluna obrigatória ausente (recusa o arquivo), célula começando com `=`.
4. "Baixar linhas com erro" devolve as recusadas com a coluna "Erro".
5. **Promotores:** as senhas provisórias aparecem uma única vez; copie ou baixe e apague o arquivo. Entre com um deles (precisa trocar a senha).
6. **Rotas:** uma linha com erro derruba a Rota inteira daquele Promotor e dia; dia passado é erro; PDV que já saiu daquela Rota não volta por planilha.
7. Abra também um CSV exportado pelo Excel em português (`;`, Windows-1252) e um .xlsx salvo pelo Excel real: só foram testados arquivos gerados por código.
8. Pendente de medir na D1 real: 5.000 PDVs e Rota grande (limite de 900 instruções por gravação), 100 Promotores (CPU do PBKDF2).

## 7. Classe, Frequência e PDVs em atraso

Guia: `docs/runbooks/frequencia-de-visita.md`.

1. Admin → PDVs: dê Classe A, B ou C a alguns PDVs (PDV sem Classe vale C).
2. Indicadores → "PDVs em atraso": confira a lista, os filtros (Região, Classe, Promotor) e a tabela "Frequência de visita por Classe" (padrão 7/14/30; só o Admin salva).
3. Conclua uma Visita num PDV e veja-o sair da lista; "vence hoje" é diferente de "em atraso". PDV nunca visitado conta desde o cadastro.
4. Rotas → Nova rota: "PDVs sugeridos" da Região do Promotor; adicionar com um clique não grava nada sozinho.
5. Supervisor vê só a Região dele e não edita; Diretoria recebe só contagens por Classe; Promotor não vê nada disso.

## 8. Nota de Execução Perfeita

Guia: `docs/runbooks/nota-de-execucao-perfeita.md`.

1. Como Promotor, conclua uma Visita com Ruptura, Validade e Preço registrados. Como Admin, abra Visitas → Detalhes: aparece a nota e a decomposição por Pilar (peso padrão 50/30/20).
2. Desempenho: "Nota média" e a coluna por Promotor, por PDV e por Região. Visita incompleta ou anulada fica "Sem nota", que é diferente de 0.
3. **"Todos disponíveis":** na tela de encerramento da Visita, marque "Todos disponíveis" sem listar Ruptura: Disponibilidade 100. Sem Ruptura listada e sem a marca, 0 (o app avisa). A marca não vale junto com "Não encontrei produtos" nem com Ruptura registrada (o app a desliga; o servidor recusa com 422). Exige a migration 0032 (já aplicada na homologação).
4. **Ranking (Admin):** Desempenho → aba por Promotor: colunas Posição e Ranking (50% Nota média + 50% Cobertura). Promotor sem Rota fechada no período aparece "Sem posição" com o motivo, nunca 0. Para ver posição é preciso Rota de dia já fechado (depois das 03:00 do dia seguinte).
5. **"Seu mês" (Promotor):** aba Rota → cartão no topo com Nota média, Cobertura, posição ("2º de 5") e "Ver N PDV(s) não visitado(s)". Não pode aparecer nome nem nota de colega. Sem conexão o cartão some e a Rota funciona. Aba Histórico → "Ver nota" numa Visita completa mostra os Pilares.
6. Mudar pesos só pela API (`PUT /api/score/config`, soma 100); não há tela. Visitas anteriores à 0028 aparecem como "nota pendente" até o Admin recalcular uma a uma.

## 9. Vínculo do Aparelho (Admin → Cadastros → Aparelhos)

Guia: `docs/runbooks/vinculo-do-aparelho.md`.

1. Promotor entra pela primeira vez (com senha provisória o vínculo espera a troca da senha). Admin → Aparelhos mostra o Aparelho com um rótulo grosseiro (por exemplo "Android · Chrome").
2. Entre com o mesmo Promotor em **outro navegador ou celular**: o login recusa (403 `device_not_authorized`) e mostra um **Código de 6 caracteres**. O Admin vê o pedido com o mesmo código: confira com a pessoa antes de **Liberar** ou **Recusar**. Senha errada não cria pedido.
3. Depois de Liberar, o Aparelho antigo só envia pendências por 7 dias (sessão restrita: o resto responde 403 `device_sync_only`).
4. **Desvincular:** qualquer Aparelho novo, inclusive o mesmo, passa a exigir Liberação. A opção de cortar o envio de pendências na hora é para perda ou roubo; o padrão mantém os 7 dias (decisão pendente).
5. Limpar dados do navegador, reinstalar o PWA ou trocar de navegador gera outro Aparelho. Confirmar no iPhone e no Android instalados (ticket 17); o vínculo é um UUID em `localStorage`, não prova criptográfica.
6. O app do Promotor não tem tela própria de "aguardando liberação": mostra a mensagem do servidor.

## 10. Rotinas agendadas (só homologação)

Guia: `docs/runbooks/rotinas-agendadas.md`. Cron `7 * * * *`: encerra Jornada e Visita esquecidas depois das 03:00 locais (sem inventar horário), apaga coordenadas e registro de acesso com mais de 12 meses, descarta PDF de Degustação já decidida com mais de 12 meses e expira fotos com mais de 12 meses.

1. Como Master (sessão de Master, nunca pública): `POST /api/master/scheduled/run` com `{ "companyId": "<id>" }` e depois `GET /api/master/scheduled/runs`. Rodar duas vezes seguidas: `closed` volta 0.
2. Teste com Jornada de teste aberta e vencida: fica `ended_by_system=1`, `end_reason='esquecida'`, fim igual ao último registro. A Visita esquecida vira incompleta e cai na Revisão do Admin ("encerrada pelo sistema").
3. Retenção só tem o que apagar com dado de mais de 12 meses: em homologação exige semear linha antiga no banco de teste. Nunca em dado real.
4. Produção **não** tem Cron Trigger. O cron em homologação nunca foi conferido em execução real do Cloudflare.

## Decisões pendentes do dono do produto (levantadas ao construir)

1. **Desvincular Aparelho** mantém 7 dias de envio por padrão; inverter para cortar na hora?
2. **Supervisor** não é vinculado a Aparelho (usa o mesmo login do painel); separar sessões de app e painel antes.
3. **Retenção** não percorre Empresa suspensa; o nome do Vendedor da Degustação ainda não é apagado; o PDF da Degustação conta 12 meses da data do evento (talvez da decisão).
4. **Admin Terceiro** pode liberar Aparelho, importar planilha e mexer em pesos: intencional (ticket 05)?
5. **Importação:** limite de 5.000 linhas (ticket dizia 10.000); Rota tudo-ou-nada por Promotor e dia; login "indisponível" revela que o nome existe em outra Empresa.
6. **Frequência:** filtro de Promotor (última Visita dele ou Rota dele de hoje em diante); PDVs já existentes ficam Classe C (30 dias) até o Admin classificar.

## O que ainda bloqueia teste com dados reais

- Tickets jurídicos 16 e 19 (enquadramento dos promotores e localização) sem aprovação registrada.
- Fotos na D1 é piloto: habilitar R2 antes de uso real (ADR 0009). Linha de foto de 1,4 MB não foi exercitada numa D1 real; se falhar, usar fragmentos como na Degustação.
- Provedor de tiles OSM é terceiro: aprovar ou trocar antes de exibir posições reais.
- Limite de CPU do plano Workers Free com PDF de 5 MiB: confirmar o plano e medir em homologação. O Cron com várias Empresas também não cabe nas 50 subrequisições do plano gratuito.
- Sem limite por IP (sem WAF/DO) nem CSP; há limite por Empresa (pendentes, bytes, 60/hora).
- Retenção de 12 meses: a rotina existe só na homologação e nunca rodou em dado vencido; produção não tem Cron e o jurídico ainda não validou os prazos.
- Antifraude (ticket 10), Pendências e Web Push (ticket 25, precisa de chaves VAPID), fila offline completa com assinatura por registro (ticket 08), Cobertura com Justificativa (a Justificativa não existe) e as telas de resultado e de "nota ao sincronizar" do Promotor para a nota, desfazer da importação e geocodificação continuam sem código.
- Telas React testadas por testes de lógica e fumaça local, não em aparelhos reais (ticket 17). As telas novas (Importar planilhas, PDVs em atraso, Aparelhos, nota no detalhe da Visita) nem foram abertas num navegador.
