# Escolher o provedor do mapa

Type: grilling
Status: resolved
Blocked by: 22
Map: ../map.md

## Question

Qual provedor e qual biblioteca o painel (e as telas do Supervisor no app) usam para o mapa da Visita e da Jornada (pino da posição lida, do PDV, da posição de referência e círculo de precisão)? As opções, os custos, o que cada terceiro recebe e as lacunas estão em `docs/research/2026-12-provedor-de-mapa-do-painel.md` (ticket [Provedor de mapa do painel](22-provedor-de-mapa-do-painel.md)).

A escolha pesa três coisas em tensão: custo (teto de R$ 500 por mês de infraestrutura, ticket 07), privacidade (terceiro que recebe a área consultada, LGPD, ticket 19) e esforço de construir e manter (tiles próprios no R2 são caros de montar; o mapa embutido é opcional na fase 1?). Decidir também: se a fase 1 já tem mapa embutido ou só coordenadas e distância em texto com "abrir no mapa"; e, se tiver mapa, se o registro de acesso (ticket 11) conta a abertura do mapa ou o clique no link.

Insumos: o jurídico pode responder a pergunta de LGPD dos tiles junto do ticket "Validar com o jurídico o dado fora do Brasil" (não bloqueia a escolha, mas pode mudar a opção); o protótipo do PWA (ticket "Protótipo do PWA em aparelhos reais") pode testar o MapLibre em aparelhos reais. O domínio próprio (ticket "Abrir a conta Cloudflare e registrar o domínio") é pré-requisito dos tiles próprios.

Saiu do ticket [Relatórios e painéis do Admin, do Supervisor e da Diretoria](20-relatorios-e-paineis.md) (item 13).

## Answer

Resolvido em conversa com o dono do produto, em três rodadas, entre 07 e 08/12/2026. As duas primeiras foram aceitas com "sim"; a terceira (itens 7 a 9) foi aceita ao pedir a gravação ("commit"). A pesquisa que sustenta a escolha é `docs/research/2026-12-provedor-de-mapa-do-painel.md`.

### Rodada 1: onde há mapa

1. **Detalhe da Visita e da Jornada sem mapa embutido na fase 1.** Mostram um **diagrama em SVG, em escala** (pino do PDV, da leitura e da posição de referência, e o círculo da precisão, sem ruas) e, em texto, as coordenadas, a distância até o PDV e a precisão, mais o botão **"Abrir no mapa"**. Motivo: nenhum terceiro vê posição de Promotor enquanto o jurídico (ticket 19) não responder.
2. **"Abrir no mapa"** leva só ao openstreetmap.org, com a coordenada exata e `rel="noreferrer"`: sem conta e sem mandar o endereço do painel. O Google Maps não é oferecido na fase 1. A posição lida pode estar longe do PDV, até na casa do Promotor, então ela não vai para um mapa com a conta do Supervisor logada.
3. **Registro de acesso (ticket 11).** "Abertura" é ver a posição individual na tela, seja pelo diagrama, pelas coordenadas ou por mapa; clicar em "Abrir no mapa" não grava linha extra. Os mapas de PDV (item 4) não gravam linha, porque nunca mostram a leitura de um Promotor.
4. **Mapas só de PDV, só no painel.** O pino fica sempre na coordenada cadastrada do PDV, nunca na leitura de Promotor.
   - **Cadastro de PDV:** marcar e ajustar a coordenada arrastando o pino.
   - **Editor da Rota:** pinos numerados na ordem da Rota. Sem traçado por ruas: o OSRM da v1 sai, porque o cálculo de trajeto já ficou fora da fase 1 (ticket 13).
   - **Hoje:** alternar Lista e Mapa, com pino por situação (visitado, em andamento, ainda sem Visita). Substitui o mapa da Cobertura da v1.
   - O Supervisor vê Rotas e Hoje nas Regiões dele, só leitura. O app do Promotor e o do Supervisor não têm mapa.

### Rodada 2: formulários e Ruptura

5. **"Campos dos Formulários" fora da fase 1.** A v1 deixava o Admin configurar campos de Validade, Ruptura e Preço. Na v2 os três têm campos fixos e pergunta nova vira item de Checklist (ticket 09, item 3). A tela volta só se uma Empresa usar campo extra hoje (ver "Fora do escopo" do mapa).
6. **Ruptura = lista suspensa + uma caixa de texto, sem quantidades.** Decisão do dono do produto, que trocou o desenho proposto (quantidades mais observação por Produto).
   - **Lista suspensa** com busca, só com os Produtos vinculados ao PDV (ticket 09, item 4). Cada escolha cria uma linha, há o botão "Adicionar outro", e o Produto já escolhido sai da lista.
   - **Uma única caixa de texto** para a etapa toda (não uma por Produto), opcional, até 500 caracteres, que só aparece com ao menos 1 Produto listado. Um aviso curto pede para não escrever dado pessoal.
   - A observação vai no detalhe da Visita, no relatório de Ruptura e numa coluna da exportação. Não pesa na nota e não gera Sinal. Entra na fila offline como registro próprio da Visita (ticket 08). É apagada aos 12 meses, junto das fotos (provisório até o jurídico, como a retenção do ticket 11).
   - **Somem** as quantidades de gôndola, depósito e troca. "Em ruptura" passa a ser o Produto que o Promotor listou; a conta da Disponibilidade não muda: (vinculados − listados) ÷ vinculados × 100. "Todos disponíveis" continua concluindo a etapa.
   - Os relatórios do ticket 20 (Ruptura por Produto e PDV, % de Visitas com ruptura) não usavam quantidade e seguem iguais.

### Rodada 3: coordenada do PDV, provedor e registro

7. **Como o PDV ganha coordenada.** A v1 geocodificava o endereço no servidor e aceitava "lat, lng" colado como saída manual.
   - Ao salvar o PDV ou importar a planilha, o Worker geocodifica o endereço **uma vez**, em fila de 1 por segundo, com User-Agent que identifica o sistema, e grava a coordenada no PDV (a coordenada gravada é o cache). Nunca regeocodifica sozinho.
   - Sem autocompletar no formulário.
   - Saídas manuais sempre abertas: arrastar o pino ou colar "lat, lng". A planilha aceita endereço ou lat/lng.
   - Para a OSM sai só o endereço do PDV, nunca dado de Promotor.
   - Política pública do Nominatim, lida em 08/12/2026: máximo de 1 pedido por segundo; carga em lote "não é encorajada", mas uma importação pontual, em fila única e com resultado guardado, "pode ser permitida"; autocompletar é proibido; o User-Agent precisa identificar o app; o acesso pode ser retirado sem aviso. Por isso o serviço de geocodificação troca-se por configuração, e a importação de centenas de PDVs leva minutos (a tela mostra o andamento).
8. **Provedor e biblioteca dos mapas de PDV: tiles públicos da OSM com Leaflet 1.9.4** (~46 kB, raster), só no painel.
   - A URL do tile fica em configuração; a atribuição à OSM é visível; o painel envia o `Referer` (a OSM exige); a CSP libera só `img-src tile.openstreetmap.org`.
   - O mapa nunca é o único caminho: o cadastro aceita coordenada digitada, a Rota se edita pela lista e o Hoje tem Lista. Se a OSM bloquear, ninguém para de trabalhar.
   - Custo: R$ 0; a infraestrutura continua em R$ 82 a R$ 136 por mês (ticket 07).
   - **Gatilho de troca** (a OSM bloquear ou o dono do produto pedir SLA): trocar a URL do tile por Stadia Starter (US$ 20 = R$ 113,87 por mês; aceita Leaflet; proíbe proxy pelo Worker) ou MapTiler Flex (US$ 30 = R$ 170,80; raster com Leaflet a confirmar). A infraestrutura iria a R$ 196 a R$ 307, abaixo do teto de R$ 500.
   - MapLibre e PMTiles no R2 ficam fora da fase 1: são pesados, pedem domínio próprio e só se justificam com mapa de Visita (item 9).
   - Volume: a conta da pesquisa (900 a 3.000 aberturas por mês, 14 mil a 150 mil pedidos de tile) vale como ordem de grandeza também para os mapas de PDV; é hipótese, não medida.
9. **Mapa embutido no detalhe da Visita e da Jornada sai da fase 1** (ver "Fora do escopo" do mapa). Volta, como ticket novo, se o jurídico (ticket 19) aceitar que um terceiro receba a área consultada, ou se os Admins pedirem. A pesquisa do ticket 22 é o insumo desse dia; o MapLibre com PMTiles próprio é o caminho que não manda nada a terceiro.

## Consequências que outros tickets herdam

- **Ticket 09 (Fluxo da Visita):** o Admin passa a corrigir a **lista** de Ruptura (inclui ou tira Produto) em vez de quantidade (item 6); Ruptura continua opcional e escolhida entre os Produtos vinculados ao PDV (item 4); "campos fixos" do item 3 fica confirmado.
- **Ticket 10 (Antifraude):** o detalhe da Visita mostra o diagrama (item 1) em vez do mapa, e o dossiê leva o diagrama. Na correção em lote, o Admin lê as posições nos diagramas e as coordenadas, e ajusta a coordenada do PDV no mapa do cadastro (item 4).
- **Ticket 11 (Jornada, localização e LGPD):** "abertura" no registro de acesso é ver a posição individual (item 3). "O Promotor vê as próprias" posições: no app, só como diagrama e texto, sem tiles (inferência minha, a confirmar na spec).
- **Ticket 12 (Nota):** o item 5 ("gôndola zero, mesmo com estoque no depósito") vira "Produto listado pelo Promotor"; a fórmula não muda (item 6).
- **Ticket 17 (Protótipo do PWA):** nada de mapa a testar; o insumo do MapLibre cai, porque o app não tem mapa.
- **Ticket 19 (Jurídico):** a pergunta dos tiles diminui. Os tiles da OSM só recebem o IP do Admin ou do Supervisor e a área em volta de PDVs, nunca posição de Promotor; a OSM recebe também o endereço do PDV na geocodificação. A pergunta original (a área consultada em torno da posição do Promotor é dado pessoal?) só volta se o mapa da Visita voltar (item 9).
- **Ticket 20 (Relatórios e painéis):** o item 9 ("mapa, com registro de acesso") é o diagrama com registro de acesso; o item 13 fica resolvido por este ticket; Hoje, Rotas e Cadastros ganham os mapas de PDV do item 4; Auditoria lista o registro de acesso às posições individuais.
- **Integração com o sistema comercial (névoa):** a planilha de PDVs aceita endereço ou lat/lng (item 7).
- **Glossário:** **Ruptura** passa a ser o Produto que o Promotor listou como em falta, sem quantidades.
- **Spec e tickets:** a geocodificação em fila de 1 por segundo, a tela de andamento da importação e a troca do serviço por configuração são decisões de implementação.
- **Integração com o sistema comercial (resolvida em 09/12/2026):** a geocodificação do PDV roda **depois** de gravar a importação; o PDV fica "aguardando coordenada" até a fila (1 pedido por segundo) chegar nele, com andamento "x de y" na tela de Importações e uma lista dos não achados, para o Admin digitar latitude e longitude.
