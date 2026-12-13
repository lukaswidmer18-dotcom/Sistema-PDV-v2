# 05: Pilares do Checklist e tela de pesos da Nota

**What to build:** O Admin cria Pilares do Checklist, marca quais itens do Checklist pontuam e liga cada um a um Pilar, e ajusta os pesos de todos os Pilares numa tela com a soma de 100 conferida na hora. Cada mudança cria uma versão de configuração, e as Visitas completas seguintes passam a ter a nota calculada com ela. O cálculo dos Pilares do Checklist já existe e é testado; faltam o cadastro, a publicação e a tela (hoje os pesos só mudam pela API, que recusa Pilares do Checklist). Spec: `rotas-nota-e-importacao`, seção "Pilares do Checklist e pesos".

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] O Admin cria, renomeia e desliga Pilares do Checklist com nome livre.
- [ ] Na edição do Checklist, o Admin marca um item como "pontua", escolhe o Pilar e a resposta que vale ponto; para item de foto vale a presença da foto. Item de texto não pontua. A marca entra numa nova versão publicada do Checklist; a Visita usa a versão fixada ao começar.
- [ ] A tela de pesos lista os três Pilares do sistema (Disponibilidade, Validade, Preço) e os Pilares do Checklist, com peso inteiro de 0 a 100, soma exibida em tempo real, e só salva com soma 100. Peso 0 desliga o Pilar.
- [ ] Pilar do Checklist com peso maior que 0 exige ao menos um item que pontua; o painel recusa salvar sem isso, com mensagem clara.
- [ ] Salvar cria uma nova versão de configuração; sem nenhuma linha anterior, a primeira gravação cria a versão 1 (o padrão 50/30/20 continua valendo como versão 0 implícita até lá). Visitas já completas nunca são recalculadas com a configuração nova.
- [ ] A tela diz a partir de quando a nova configuração vale; o texto reflete a regra realmente aplicada pelo código (configuração congelada quando a Visita termina) e a divergência com o ticket 12 ("começam depois") fica anotada no ticket de decisão.
- [ ] A API de configuração aceita e devolve os Pilares do Checklist, mantém a soma 100 e recusa pesos fracionados ou fora de 0 a 100.
- [ ] A nota de uma Visita nova com Pilar do Checklist sai conforme os exemplos do runbook da Nota (por exemplo, dois Pilares de pesos 60 e 40 com 50 e 100 resultam em 70).
- [ ] Só o Admin edita; Supervisor lê o valor de cada Pilar nos detalhes da Visita e as médias da Região dele; Diretoria só lê agregados; Admin de outra Empresa recebe "não encontrado".
- [ ] Sim/Não e múltipla escolha como item que pontua só são ligados se esses tipos já existirem no editor e no app; caso contrário ficam registrados como pendência no runbook da Nota.
- [ ] Testes pela API cobrem criar Pilar, publicar versão com item que pontua, salvar pesos, recusar soma errada e Pilar sem item, e a nota de uma Visita nova.
