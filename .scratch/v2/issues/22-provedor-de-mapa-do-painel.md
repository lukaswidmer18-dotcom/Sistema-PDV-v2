# Provedor de mapa do painel

Type: research
Status: resolved
Map: ../map.md

## Question

Qual biblioteca e qual provedor de mapa o painel (e as telas do Supervisor no app) devem usar para mostrar a posição de uma Visita e de uma Jornada: pino da posição lida, pino do PDV, pino da posição de referência e círculo de precisão?

Restrições vindas dos tickets resolvidos:

- Quem abre o mapa: só o Admin e o Supervisor (nas Regiões dele), sempre online; cada abertura gera registro de acesso (ticket "Jornada, localização e LGPD"). Volume esperado baixo (dezenas de aberturas por dia no total).
- Custo: a infraestrutura inteira tem teto de R$ 500 por mês, com estimativa de R$ 82 a R$ 136 no mês 12 (ticket "Backend, banco e hospedagem"). Tudo roda na Cloudflare (Workers, R2); `app.` e `painel.` são servidos por um Worker só, sem CORS.
- LGPD: pedir tiles a um terceiro revela ao terceiro a área consultada (e, conforme o desenho, pode revelar coordenada). O dado já está sob condição do jurídico (ticket "Validar com o jurídico o dado fora do Brasil").
- A política de uso do servidor público de tiles do OpenStreetMap restringe uso intenso e comercial; verificar o que vale para o uso descrito.

Opções a comparar (não exaustivo):

- Biblioteca (MapLibre GL, Leaflet) com tiles de provedor pago ou com plano gratuito (MapTiler, Stadia, Mapbox, Google Maps): custo no volume descrito, termos de uso, o que o provedor recebe de cada pedido.
- Tiles próprios: arquivo PMTiles (Protomaps) no R2 servido pelo Worker, sem terceiro; tamanho do recorte do Brasil, custo de armazenamento e de leitura, esforço de atualização.
- Sem mapa embutido: coordenadas e distância medida em texto, com link "abrir no mapa" só quando a pessoa clicar.

Para cada opção: custo mensal no volume descrito, o que o terceiro recebe, compatibilidade com a CSP e com o Worker, esforço de implementação e limitações. Levanta fatos; a escolha é do dono do produto.

Saiu do ticket [Relatórios e painéis do Admin, do Supervisor e da Diretoria](20-relatorios-e-paineis.md) (item 13 da Rodada 2). Não bloqueia o fechamento dele.

## Answer

Pesquisa completa em `docs/research/2026-12-provedor-de-mapa-do-painel.md` (cada afirmação marcada como fato verificado, inferência ou lacuna, com fonte e data de 07/12/2026). Levanta fatos; **não escolhe** provedor nem biblioteca (isso é do ticket [Escolher o provedor do mapa](23-escolher-o-provedor-do-mapa.md)). Volume usado na conta: 900 a 3.000 aberturas de mapa por mês, 14 mil a 150 mil pedidos de tile (hipótese da pesquisa, não medida).

| Opção | Custo por mês no volume | O que o terceiro recebe | Limite principal |
|---|---|---|---|
| OSM público | R$ 0 | URL do tile, IP e `Referer` obrigatório | sem SLA, acesso pode ser retirado a qualquer momento |
| MapTiler | Free só para uso não comercial; Flex US$ 30 (R$ 170,80) | chave na URL, IP, origem | termos do Free ambíguos para empresa |
| Stadia | Free proíbe uso comercial; Starter US$ 20 (R$ 113,87) | chave ou `Origin`/`Referer`, logs de 7 a 14 dias | proxy pelo Worker proibido |
| Mapbox | R$ 0 (cota grátis) | token e telemetria no GL JS | licença comercial para "gestão de desempenho de vendas" a confirmar |
| Google | R$ 0 (cota grátis), exige cobrança ativa | IP, termos de busca e latitude/longitude | só mapa do Google, CSP com `'unsafe-eval'` |
| PMTiles no R2 | ~R$ 0,17 a R$ 11,97 (armazenamento) | nada (bibliotecas, fontes e sprites próprios) | esforço alto, zoom 15, sem satélite, exige domínio próprio |
| Sem mapa embutido | R$ 0 | nada até o clique; no clique, a coordenada na URL | sem contexto visual |

Biblioteca: MapLibre GL JS 6.21.0 (~467 kB, WebGL, vetorial, caminho recomendado para PMTiles; círculo de precisão em metros por polígono) ou Leaflet 1.9.4 (~46 kB, raster, círculo em metros pronto; vetor PMTiles só por plugin em manutenção).

**Lacunas** (só teste real ou resposta do provedor resolve): tamanho do recorte do Brasil em PMTiles; qualidade do mapa em PDVs reais; MapLibre no PWA em Android de entrada e no iPhone do Supervisor; CSP de `worker-src` da 6.21.0; licença comercial do Mapbox e do Free da MapTiler; retenção de logs de tile do OSM; latência do R2 a partir do Brasil; e a pergunta de LGPD (a área consultada nos tiles é dado pessoal do Promotor?), que vai ao jurídico junto do ticket 19.

Nada na pesquisa é parecer jurídico.
