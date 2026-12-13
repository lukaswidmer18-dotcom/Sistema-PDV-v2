# Portal de Degustação v2

Type: grilling
Status: resolved
Blocked by: 04
Map: ../map.md

## Question

Como fica o pedido de Degustação na v2: campos obrigatórios, Código de acompanhamento no lugar da busca por nome, anexo de pedido, antecedência mínima, quem aprova (Admin da Empresa ou Supervisor) e se a Degustação aprovada vira algo na Rota de um Promotor.

Insumo do ticket resolvido "Modelo de separação por Empresa": PDV e Produto são por Empresa e a mesma loja física em duas Empresas são dois PDVs. Decidir aqui como o Vendedor indica a Empresa do pedido (um link por Empresa ou escolha no formulário).

## Answer

Resolvido em 07/12/2026, em 2 rodadas, com o dono do produto. Todas as recomendações foram aceitas, sem correção. A v1 (formulário público com campos "Supervisor", "Vendedor" e "Promotor", busca por nome, exclusão de pedido e aprovação só do Admin) serviu de base; o que muda está abaixo.

### Rodada 1: quem pede, como acompanha, aprovação e abuso

1. **Quem pede e como indica a Empresa.** O Vendedor pede **sem login e sem cadastro** e informa só o próprio nome; o campo "Supervisor" da v1 sai (confundia com o perfil Supervisor). Há **um link por Empresa**, com endereço fixo criado pelo comando técnico que cria a Empresa; o Vendedor não escolhe a Empresa, e link inválido mostra erro. Esta é a **única exceção** à regra de que a Empresa vem só da sessão (ADR 0004): o portal público lê a Empresa do endereço, nunca de campo do formulário. O **Código de acompanhamento** é gerado pelo servidor, com 10 caracteres aleatórios sem letras que se confundem (como 0/O e 1/l), aparece ao enviar com botão de copiar, nunca expira e **não tem recuperação** (quem perde o Código pede ao escritório, e o Admin acha o pedido). A consulta é pelo Código e mostra **só aquele pedido**: dados, situação e o motivo da reprovação. A busca por nome da v1 acaba (qualquer pessoa lia os pedidos de um nome).
2. **A Degustação não é Visita nem entrada de Rota.** Não entra em Cobertura, Frequência nem Ranking, e o app do Promotor não a mostra. O painel mostra a agenda da semana das aprovadas. Ligar a Degustação a um Promotor (aviso no app, Visita própria) fica como melhoria futura, em "Out of scope" do mapa; se um Promotor do sistema for executá-la, o dono do produto avisa e o assunto reabre.
3. **Antecedência e data.** A antecedência mínima é **configuração por Empresa, em dias, com padrão 0** (a v1 tinha 10 dias mas desligada por pedido do dono do produto, 14/07/2026, então 0 mantém o comportamento real). A data vale de hoje em diante, no **dia local da Região do PDV**; para hoje, o início tem de ser futuro; o fim é depois do início, no mesmo dia; não há data máxima. Com antecedência acima de 0, o formulário bloqueia datas anteriores e mostra a data mínima.
4. **Quem aprova.** **Só o Admin** aprova ou reprova. O Supervisor lê as Degustações dos PDVs das Regiões dele; a Diretoria só as vê nos relatórios (ticket 20). Fluxo: **pendente → aprovada ou reprovada**. Reprovar exige **motivo**, que o Vendedor vê; aprovar aceita observação opcional, também visível. O Admin pode **trocar a decisão** com motivo, mas nunca volta a pendente; cada decisão guarda quem e quando, e a troca vai para a trilha. O sistema **nunca muda a situação sozinho**: pedido pendente com data vencida fica destacado no painel.
5. **Abuso, anexo e privacidade.** O envio e a consulta por Código têm **Cloudflare Turnstile** mais limite de tentativas por IP e por Código; Código errado responde igual a Código que não existe. O anexo é **um PDF opcional de até 10 MB**, conferido pelo conteúdo do arquivo (não pela extensão), **privado no R2**, aberto só pelo Admin e pelo Supervisor (nas Regiões dele) **pelo Worker**, nunca por link público. **Retenção:** o anexo e o nome do Vendedor são apagados **12 meses depois da data da Degustação**; o pedido, a decisão e o PDV ficam. O formulário traz **um aviso de privacidade de uma linha, sem aceite**, com o texto cadastrado por Empresa pelo dono do produto. Prazos e texto são provisórios até o jurídico (ticket "Validar com o jurídico o dado fora do Brasil").

### Rodada 2: campos, correção, painel e onde mora o portal

6. **Campos do formulário.** **Obrigatórios:** nome do Vendedor; PDV; data, início e fim do evento (item 3); Produto/Evento em texto livre de até 120 caracteres, sem ligação com o cadastro de Produtos (produto novo pode não estar cadastrado); Justificativa de **50 a 1.000 caracteres** (o mínimo é o da v1). **Opcional:** o anexo em PDF. **Saem:** Supervisor, Loja, Cidade, Endereço e Promotor (Loja, Cidade e Endereço vêm do PDV; o executor fica fora do sistema, item 2). O **PDV é escolhido pelo Clifor**: o Vendedor digita, o sistema mostra nome e cidade para ele conferir, e **não há lista pública de PDVs**; o PDV precisa estar cadastrado e ativo na Empresa do link, senão o formulário diz "peça ao escritório para cadastrar". **Um PDV por pedido.** PDV com Degustação só se desativa, nunca se apaga. Risco aceito: alguém pode adivinhar Clifor e ver nome e cidade de uma loja; o Turnstile e o limite do item 5 seguram isso.
7. **Edição, cancelamento e exclusão.** O Vendedor **não edita** depois de enviar; ele pode **cancelar pelo Código**, em pedido pendente ou aprovado, até o início do evento, com motivo opcional (nova situação **cancelada**). Para corrigir, cancela e pede de novo. O **Admin corrige** data, horário, PDV, produto e justificativa, com **trilha** (campo, valor anterior e novo, quem, quando); não muda o nome do Vendedor nem o Código; a decisão não volta a pendente e o Vendedor vê o dado corrigido. O **Admin também cancela**, com motivo que o Vendedor vê. **Ninguém exclui pedido** (a v1 excluía, com o anexo): só cancela; o anexo e o nome seguem a retenção do item 5.
8. **Painel e avisos.** **Admin:** agenda da semana (como na v1) mais uma lista com filtros (período, situação, Região, PDV, Vendedor, texto); abre o pedido com o anexo e decide ali. **Supervisor:** a mesma lista, só leitura, nas Regiões dele. Exportação e telas finais ficam no ticket 20. **Aviso ao Admin** de pedido novo e de pedido pendente a até 2 dias da data (o canal vem da névoa "Notificações"). **Sem aviso ao Vendedor na fase 1**: o formulário não pede e-mail nem telefone, e ele consulta pelo Código; se o dono do produto quiser aviso depois, entra como e-mail opcional, apagado junto com o nome (12 meses).
9. **Onde o portal mora.** Um **aplicativo web mínimo e separado**, no mesmo repositório, **sem login, service worker, instalação nem IndexedDB**. Fica no domínio `painel.`, na rota `/degustacao/<empresa>`, e **não** no `app.` (o app do Promotor é PWA instalado; misturar traria cache e instalação indesejados); não cria subdomínio novo. **Exige internet**: sem conexão mostra aviso e não guarda rascunho (offline-first vale só para o app do Promotor). O envio é **idempotente**: o navegador gera um identificador do formulário, então duplo clique ou reenvio não cria pedido duplicado. O visual por Empresa (marca, cores) fica na névoa "Identidade visual".

### O que não foi perguntado e eu preenchi (o dono do produto muda se discordar)

- **(a)** O identificador do formulário (item 9) fica guardado junto do pedido; um reenvio com o mesmo identificador devolve o mesmo Código, sem criar outro pedido.
- **(b)** A Região que decide a visão do Supervisor e o dia local (item 3) é a **Região atual do PDV**; se o PDV mudar de Região, a Degustação o acompanha. PDV desativado depois do pedido não cancela nem altera a Degustação: o Admin decide.
- **(c)** O Admin pode cancelar a qualquer momento (inclusive depois do evento, por exemplo se ele não aconteceu); o Vendedor só até o início. **Cancelada é final**: nunca volta, e o Admin não decide pedido cancelado.
- **(d)** Na correção do Admin (item 7) valem só as regras de coerência (fim depois do início, no mesmo dia); a antecedência mínima e o "de hoje em diante" **não** se aplicam, para ele poder registrar o que de fato aconteceu.
- **(e)** A agenda da semana mostra só as **aprovadas**; pendentes ficam na lista com destaque quando vencidas; reprovadas e canceladas só na lista, com filtro.
- **(f)** Depois dos 12 meses (item 5) a consulta pelo Código continua mostrando o pedido e a decisão, sem nome do Vendedor nem anexo.
- **(g)** Os limites do item 5 (tentativas por IP e por Código) são **constantes do sistema** a calibrar; a v1 limitava 5 pedidos por minuto por IP e não tinha limite de consulta.

## Pendências e riscos registrados

- **Prazos e texto de privacidade provisórios:** o nome do Vendedor é dado pessoal e o aviso sem aceite assume que a finalidade basta; retenção de 12 meses e texto dependem do jurídico (ticket "Validar com o jurídico o dado fora do Brasil"). O Vendedor não é Promotor, então o ticket do enquadramento dos Promotores não cobre este caso.
- **Clifor adivinhável:** o portal revela nome e cidade do PDV a quem acerta um Clifor. Se isso incomodar, o recuo é mostrar só o nome, ou só a cidade, sem mexer no resto.
- **Turnstile:** exige conta e chave na Cloudflare (ticket "Abrir a conta Cloudflare e registrar o domínio") e um segredo por ambiente; sem a conta, o desenvolvimento usa as chaves de teste da própria Cloudflare.
- **Antecedência padrão 0:** reflete o comportamento atual da v1; o dono do produto sobe o número por Empresa quando quiser.
- **Quem executa a Degustação** continua fora do sistema; a agenda é só informação para o escritório.

## Consequências que outros tickets herdam

- **Backend, banco e hospedagem** (ticket 07): o portal público é a exceção à regra de a Empresa vir só da sessão (ADR 0004), lida do endereço; o PDF fica no R2 sob a retenção de 12 meses, aberto só pelo Worker.
- **Perfis e permissões** (ticket 05): o Admin decide, corrige e cancela Degustação; o Supervisor só lê as das Regiões dele; a Diretoria só nos relatórios.
- **Relatórios e painéis** (ticket 20): agenda da semana das aprovadas; lista com filtros e destaque de pendente vencida; detalhe do pedido com anexo e trilha; exportação.
- **Notificações** (névoa): avisar o Admin de pedido novo e de pendente a até 2 dias da data; e-mail opcional ao Vendedor só se o dono do produto quiser.
- **Identidade visual** (névoa): o portal precisa de marca por Empresa (ou da identidade única do grupo), na tela do formulário e na da consulta.
- **Integração com o sistema comercial** (névoa): o portal busca o PDV pelo Clifor, então o Clifor precisa estar no cadastro e na importação dos PDVs.
- **Jurídico** (ticket "Validar com o jurídico o dado fora do Brasil"): o nome do Vendedor e o PDF anexo entram na lista de dados a validar (guarda de 12 meses, aviso de privacidade sem aceite, dado nos EUA).

## Comments

- 07/12/2026: glossário atualizado: **Degustação**, **Vendedor** e **Código de acompanhamento** ajustados.
- Não ofereci ADR: o link por Empresa como exceção à regra da sessão já estava prevista na ADR 0004, e o resto (campos, estados, retenção, antecedência) se refaz sem perda de dado.
- Registrado em "Out of scope" do mapa: Degustação ligada ao Promotor.
- Insumos deixados nos tickets "Perfis e permissões", "Relatórios e painéis do Admin, do Supervisor e da Diretoria", "Abrir a conta Cloudflare e registrar o domínio" (widget do Turnstile) e "Validar com o jurídico o dado fora do Brasil" (retenção e aviso do Vendedor), e nas névoas "Notificações", "Identidade visual" e "Integração com o sistema comercial".
- 09/12/2026 (ticket "Integração com o sistema comercial e carga inicial dos cadastros"): na planilha de PDVs o Clifor é texto, obrigatório e único na Empresa, e o portal o compara como texto. Se o Clifor do sistema comercial tiver zeros à esquerda, o Vendedor precisa digitar igual ao cadastro; a tarefa "Levantar com a TI qual é o sistema comercial e o que ele exporta" mostra se isso acontece, e a spec decide se a busca ignora zeros à esquerda (sem juntar dois PDVs).
- **Revisão de 12/12/2026 (dono do produto, para os testes reais).** O formulário público volta a reproduzir o formulário antigo da v1, com os campos Supervisor, Data, Início e Fim do evento, Cidade, Endereço, Loja, Clifor, Produto/Evento, Vendedor, Promotor e Justificativa de pelo menos 50 caracteres. Isso substitui o item 6 (campos) e a escolha do PDV só pelo Clifor: Loja, Cidade e Endereço voltam a ser digitados e o Clifor é texto livre, sem busca no cadastro de PDVs. O **PDF dos pedidos ao PDV passa a ser obrigatório, de até 5 MB** (item 5: era opcional e de 10 MB). O Código de acompanhamento passa a ter 20 caracteres (100 bits, formato `XXXXX-XXXXX-XXXXX-XXXXX`, sem 0, 1, I e O) e a consulta é só por ele. O PDF fica em partes na D1 da Empresa enquanto o R2 não está habilitado ([ADR 0008](../../../docs/adr/0008-anexos-da-degustacao-na-d1-ate-habilitar-o-r2.md)). Só o Admin vê a lista, baixa o PDF e decide (o Supervisor e a Diretoria não leem pedidos, porque o pedido ainda não liga ao PDV e à Região), com motivo obrigatório; a decisão grava quem decidiu e quando, e a sessão de suporte aparece como "Suporte Primor". Cancelar pelo Código, corrigir com trilha, antecedência mínima, retenção de 12 meses, limite de tentativas por IP e avisos continuam pendentes. Turnstile validado no servidor (ação e host); procedimento em `docs/runbooks/degustacao-turnstile.md`.
- **Implementação de 12/12/2026 (rotina agendada, migration 0030).** O descarte do PDF decidido aos 12 meses existe como etapa do Cron da homologação (`degustation`): só Degustação já aprovada ou reprovada, contada a partir da **data do evento** (talvez devesse ser a data da decisão; é uma linha), nunca a pendente, e o pedido e a decisão ficam. **Pendente:** o nome do Vendedor não é apagado (a coluna `seller` é `NOT NULL` e falta migration).
