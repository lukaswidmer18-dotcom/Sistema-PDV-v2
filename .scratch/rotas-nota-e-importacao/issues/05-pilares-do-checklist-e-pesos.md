# 05: Pilares do Checklist e tela de pesos da Nota

**What to build:** O Admin cria Pilares do Checklist, marca quais itens do Checklist pontuam e liga cada um a um Pilar, e ajusta os pesos de todos os Pilares numa tela com a soma de 100 conferida na hora. Cada mudança cria uma versão de configuração, e as Visitas completas seguintes passam a ter a nota calculada com ela. O cálculo dos Pilares do Checklist já existe e é testado; faltam o cadastro, a publicação e a tela (hoje os pesos só mudam pela API, que recusa Pilares do Checklist). Spec: `rotas-nota-e-importacao`, seção "Pilares do Checklist e pesos".

**Blocked by:** None (can start immediately).

**Status:** implementado em 15/12/2026; falta o aceite do dono do produto, a conferência no navegador (tela Pesos da Nota e o editor com a marca "pontua") e o primeiro run no CI.

- [x] O Admin cria, renomeia e desliga Pilares do Checklist com nome livre.
- [x] Na edição do Checklist, o Admin marca um item como "pontua", escolhe o Pilar e a resposta que vale ponto; para item de foto vale a presença da foto. Item de texto não pontua. A marca entra numa nova versão publicada do Checklist; a Visita usa a versão fixada ao começar.
- [x] A tela de pesos lista os três Pilares do sistema (Disponibilidade, Validade, Preço) e os Pilares do Checklist, com peso inteiro de 0 a 100, soma exibida em tempo real, e só salva com soma 100. Peso 0 desliga o Pilar.
- [x] Pilar do Checklist com peso maior que 0 exige ao menos um item que pontua; o painel recusa salvar sem isso, com mensagem clara.
- [x] Salvar cria uma nova versão de configuração; sem nenhuma linha anterior, a primeira gravação cria a versão 1 (o padrão 50/30/20 continua valendo como versão 0 implícita até lá). Visitas já completas nunca são recalculadas com a configuração nova.
- [x] A tela diz a partir de quando a nova configuração vale; o texto reflete a regra realmente aplicada pelo código (configuração congelada quando a Visita termina) e a divergência com o ticket 12 ("começam depois") fica anotada no ticket de decisão.
- [x] A API de configuração aceita e devolve os Pilares do Checklist, mantém a soma 100 e recusa pesos fracionados ou fora de 0 a 100.
- [x] A nota de uma Visita nova com Pilar do Checklist sai conforme os exemplos do runbook da Nota (por exemplo, dois Pilares de pesos 60 e 40 com 50 e 100 resultam em 70).
- [x] Só o Admin edita; Supervisor lê o valor de cada Pilar nos detalhes da Visita e as médias da Região dele; Diretoria só lê agregados; Admin de outra Empresa recebe "não encontrado".
- [x] Sim/Não e múltipla escolha como item que pontua só são ligados se esses tipos já existirem no editor e no app; caso contrário ficam registrados como pendência no runbook da Nota.
- [x] Testes pela API cobrem criar Pilar, publicar versão com item que pontua, salvar pesos, recusar soma errada e Pilar sem item, e a nota de uma Visita nova.

## Andamento (15/12/2026)

Branch `feat/pilares-do-checklist-e-pesos`, migration `0040_checklist_item_scoring.sql` (colunas `scoring_pillar_id` e `scoring_correct_json` em `checklist_items`). Guia: seção "Pilares do Checklist e tela Pesos da Nota" do runbook da Nota.

- **Pilares:** vivem na configuração versionada da Nota (`score_configs`). A API aceita e devolve `checklistPillars` (Pilar novo vai sem `id`; o servidor o cria), mantém soma 100 e inteiros de 0 a 100, recusa nome repetido ou de Pilar do sistema, Pilar removido e Pilar com peso sem item que pontua na versão do Checklist em uso. Pilar novo nasce com peso 0; para desligar, peso 0.
- **Marca "pontua" no editor:** Foto (presença), Sim/Não (Sim ou Não vale ponto) e múltipla escolha (uma ou mais opções, nunca nenhuma nem todas); Texto fica com a marca desabilitada e o servidor a recusa (422). Os tipos Sim/Não e múltipla escolha já existiam no editor e no app, então a pendência do runbook da Nota saiu.
- **Nota:** item que pontua e não foi respondido vale 0, mesmo opcional; a definição vem da versão do Checklist fixada na Visita. Exemplo do runbook (60 e 40 com 50 e 100 = 70) conferido por teste de API.
- **Publicação do Checklist:** recusa a versão que deixaria um Pilar com peso sem item ativo que pontua.
- **Tela "Pesos da Nota"** (menu Indicadores, só Admin): pesos, soma em tempo real, criação e renomeação de Pilares, texto de "a partir de quando vale". A divergência com o ticket 12 ("começam depois" contra "terminam depois") ficou anotada no ticket 12.
- **Resposta certa:** nunca sai do painel do Admin (pacote do dia, app e `GET /visits/:id/score` não a trazem; teste confere).
- **Testes:** `tests/checklist-scoring-api.test.ts` (21), `tests/checklist-scoring.test.ts`, `tests/score-weights-model.test.ts` e novos casos em `tests/checklist-editor-model.test.ts`.
- **Não verificado:** a tela de pesos e o editor com a marca no navegador; o primeiro run no CI; a migration 0040 na homologação (o usuário aplica).
- **Fora do escopo:** histórico das versões de pesos na tela; carga em lote das Visitas antigas; congelar a configuração ao começar a Visita (decisão pendente do dono do produto).
