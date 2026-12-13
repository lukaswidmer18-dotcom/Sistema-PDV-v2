# Especificação técnica: tipos de item do Checklist (Sim/Não, texto e múltipla escolha)

Status: ready-for-agent

Fontes: tickets 09 (fluxo da Visita, item 3) e 12 (Nota, Pilares do Checklist), ADR 0005, `GLOSSARY.md`, spec `rotas-nota-e-importacao` (seção "Pilares do Checklist e pesos") e spec `fila-offline`.

## Problem Statement

O ticket 09 decidiu que o Checklist tem quatro tipos de item: foto, texto, Sim/Não e múltipla escolha, e que uma resposta pode exigir foto. O banco já aceita os quatro tipos, e o validador de resposta e o cálculo da Nota (que reconhece Sim/Não e múltipla escolha) também. Na prática, só a foto existe de ponta a ponta:

- O Admin só consegue criar item de foto: o seletor de tipo do editor está travado em "Foto", e o servidor grava todo item do rascunho como foto.
- Uma versão do Checklist com item de outro tipo bloqueia a edição inteira (o editor avisa que não mostra esses itens e o servidor recusa salvar com 409), para o Admin não perder o que não enxerga.
- O app do Promotor só desenha etapas de foto. Nenhum endpoint grava resposta de Checklist: a tabela de respostas só é lida no encerramento. Um item obrigatório de outro tipo, se existisse, impediria encerrar a Visita sem que o Promotor pudesse respondê-lo.
- O Admin e o Supervisor não veem resposta alguma no detalhe da Visita, porque só há fotos para mostrar.
- Os Pilares do Checklist (spec `rotas-nota-e-importacao`, ticket 05) nascem limitados a foto. Sim/Não e múltipla escolha só podem pontuar quando existirem no editor e no app.

O efeito para o usuário: o Admin não consegue perguntar "o rodízio de preços está visível?" nem "qual a situação da gôndola?", só pedir foto. Toda pergunta de produto vira foto, que o Supervisor precisa abrir para responder, e o Pilar do Checklist (por exemplo "Espaço na gôndola") não pode medir uma resposta direta.

## Solution

Fazer o Checklist suportar, ponta a ponta, os quatro tipos de item previstos no ticket 09, um tipo por vez:

- O Admin escolhe o tipo ao criar o item (Foto, Sim/Não, Texto curto ou Múltipla escolha, com suas opções), marca se é obrigatório e se a resposta exige foto, e publica a versão como já faz hoje.
- O Promotor responde cada item na Visita, também sem rede, com o item obrigatório sinalizado no "falta" do encerramento, como já acontece com a foto.
- O servidor valida toda resposta e o encerramento com as mesmas regras e uma só função, online ou ao sincronizar.
- O Admin e o Supervisor leem as respostas no detalhe da Visita, com o Checklist da época.
- Depois, Sim/Não e múltipla escolha podem pontuar como Pilar do Checklist: o Admin diz qual resposta vale ponto, e a Nota usa isso. Texto nunca pontua.

A primeira tarefa é um prefactor sem mudança de comportamento (o rascunho e o editor passam a carregar o tipo do item). Os tipos entram um a um, cada um só aparece no editor quando o app do Promotor já sabe respondê-lo, para o Admin nunca publicar um item que o Promotor não consegue responder.

## User Stories

### Admin: criar e publicar itens de cada tipo
1. Como Admin, quero escolher o tipo do item (Foto, Sim/Não, Texto curto, Múltipla escolha) ao criar um item do Checklist, para perguntar o que importa sem depender só de foto.
2. Como Admin, quero ver e editar todos os itens do rascunho, de qualquer tipo, para nunca ficar bloqueado por um item que o editor "não enxerga".
3. Como Admin, quero escrever as opções de uma múltipla escolha (de 2 a 10 opções, texto curto e sem repetição), para o Promotor escolher uma delas.
4. Como Admin, quero marcar um item de Sim/Não, Texto ou Múltipla escolha como obrigatório ou opcional, para só travar o encerramento no que é essencial.
5. Como Admin, quero marcar que a resposta de um item exige foto, para provar a resposta (por exemplo, "Sim, ponto extra montado" com foto do ponto extra).
6. Como Admin, quero que o editor avise o que cada tipo significa para o Promotor ("Sim ou Não", "texto de até 500 caracteres", "escolha uma opção"), para eu configurar sem testar no celular.
7. Como Admin, quero que só os tipos já respondíveis no app apareçam no seletor, para nunca publicar um item que o Promotor não consegue responder.
8. Como Admin, quero que uma versão publicada continue imutável (mudar tipo, opções ou obrigatoriedade exige versão nova), para o histórico das Visitas nunca mudar.
9. Como Admin, quero que mudar o tipo de um item no rascunho nunca altere Visitas já feitas, para o histórico ser lido com o Checklist da época.
10. Como Admin, quero mover, desativar e reativar itens de qualquer tipo como faço com os de foto, para o editor ter um comportamento só.
11. Como Admin, quero que o editor recuse opções repetidas, vazias ou acima do limite, antes de salvar, para não publicar uma pergunta sem sentido.

### Promotor: responder
12. Como Promotor, quero responder um item Sim/Não com dois botões grandes, para responder rápido na loja.
13. Como Promotor, quero responder um item de texto curto digitando, com contador de caracteres, para registrar uma observação objetiva.
14. Como Promotor, quero escolher uma opção de uma lista, para responder uma múltipla escolha sem digitar.
15. Como Promotor, quero tirar a foto que a resposta exige no mesmo cartão do item, para não procurar a etapa certa.
16. Como Promotor, quero corrigir minha resposta enquanto a Visita está em andamento, para refazer um engano.
17. Como Promotor, quero ver o que falta no encerramento ("falta: Ponto extra montado?"), em texto e nunca só por cor, para saber como liberar o botão "Encerrar visita".
18. Como Promotor, quero que itens opcionais nunca travem o encerramento, para não perder tempo no que não é obrigatório.
19. Como Promotor, quero responder sem sinal e ver a resposta guardada no aparelho, para não perder trabalho em loja com internet ruim.
20. Como Promotor, quero que a resposta de um item só abra depois da Foto de fachada, como as demais etapas, para o fluxo ser o mesmo.
21. Como Promotor, quero ver a pergunta e a resposta da Visita no meu Histórico depois de encerrada, para conferir o que registrei.
22. Como Promotor, quero uma mensagem clara quando a resposta é recusada (opção que não existe mais, texto longo demais), para saber o que corrigir.

### Servidor, versão e validação
23. Como sistema, quero uma única função de validação de resposta, usada pela gravação e pelo encerramento, para o app e o servidor nunca divergirem.
24. Como sistema, quero gravar cada resposta ligada à versão do Checklist fixada na Visita, para a resposta ser lida com a pergunta da época.
25. Como sistema, quero gravar a resposta de forma idempotente por identificador do cliente, para o reenvio por rede ruim não duplicar nem trocar a resposta.
26. Como sistema, quero recusar resposta de item de outra versão, de outra Empresa, de item inativo ou de Visita já encerrada, para o histórico não ser adulterado.
27. Como sistema, quero recusar Sim/Não que não seja booleano, texto vazio ou acima do limite e opção fora da lista, para nenhum dado inválido entrar.
28. Como sistema, quero exigir ao menos uma foto no item que pede foto com a resposta, para o encerramento ser consistente.
29. Como sistema, quero que o encerramento conte como obrigatório coberto só o item ativo com resposta válida, para o "Checklist obrigatório" valer para todos os tipos.
30. Como sistema, quero guardar o texto da pergunta e as opções da versão, para o histórico não depender de versão atual.

### Admin e Supervisor: ler
31. Como Admin, quero ver no detalhe da Visita cada pergunta, o tipo e a resposta dada (e a foto que a acompanha), para auditar a execução.
32. Como Supervisor, quero ver as respostas das Visitas da minha Região, para dar retorno ao Promotor.
33. Como Admin, quero ver "sem resposta" no item não respondido (opcional) em vez de um espaço vazio, para distinguir "não respondeu" de "respondeu vazio".
34. Como Diretoria, quero que as respostas nunca apareçam nos agregados, para respeitar que a Diretoria não vê Visita individual.

### Nota: pontuar Sim/Não e múltipla escolha
35. Como Admin, quero marcar um item Sim/Não como "pontua", ligado a um Pilar do Checklist, e dizer qual resposta vale ponto, para a Nota refletir minha pergunta.
36. Como Admin, quero marcar um item de múltipla escolha como "pontua" e escolher quais opções valem ponto, para aceitar mais de uma resposta certa.
37. Como Admin, quero que um item de texto nunca possa pontuar, para a Nota ser objetiva.
38. Como Admin, quero ser impedido de marcar como "pontua" uma múltipla escolha em que todas as opções valem ponto (ou nenhuma), para não criar um item que nunca discrimina.
39. Como Promotor, quero que o "o que não pontuou" da Visita cite o item errado ou sem resposta, em fato contável e sem mostrar a opção certa, para eu saber o que melhorar.
40. Como sistema, quero que a Nota use a definição "pontua" e a resposta certa da versão fixada na Visita, para a Nota de uma Visita antiga nunca mudar.
41. Como sistema, quero que item que pontua e não foi respondido valha 0 e nunca redistribua o peso, como no ticket 12.

## Implementation Decisions

### Modelo do item e do rascunho
- **Quatro tipos, os que o banco já aceita:** foto, Sim/Não, texto curto e múltipla escolha. Nenhum tipo novo. O banco já exige mínimo e máximo de fotos só para o item de foto, e a lista de opções só para a múltipla escolha; isso continua.
- **Resposta que exige foto:** é uma opção de item dos tipos não foto (o banco já tem a marca). A foto fica ligada ao item como hoje as fotos de Checklist ficam; o limite é de 1 foto por padrão (a leitura de limites do servidor já trata item sem máximo como 1). O tipo foto não usa essa marca (a foto é a própria resposta).
- **O rascunho passa a guardar o tipo, as opções e a marca "exige foto" de cada item.** A gravação do rascunho deixa de assumir foto, e o bloqueio "o checklist tem itens que o editor não suporta" desaparece para os tipos já liberados. O servidor continua a repetir toda a validação do editor.
- **Limites propostos:** texto curto de 1 a 500 caracteres depois de remover espaços das pontas; múltipla escolha com 2 a 10 opções, cada opção com 1 a 80 caracteres, sem repetição ignorando caixa e acento; descrição do item mantém o limite atual de 240. Os números são iniciais e ajustáveis. São suposições a confirmar (ver "Further Notes").
- **Resposta única:** a múltipla escolha aceita exatamente uma opção, como o validador existente. "Mais de uma opção certa" é uma propriedade do item que pontua (quais opções valem ponto), não uma resposta múltipla.
- **Versão imutável:** continua como está (a publicação cria a versão vigente; itens e versão publicados não mudam, por gatilho do banco). Mudar o tipo de um item significa um item novo numa versão nova.
- **Identidade do item:** salvar o rascunho recria os itens com identificadores novos. As respostas apontam para o item da versão fixada na Visita, então não são afetadas. Qualquer ligação entre versões (por exemplo, "mesma pergunta") fica fora de escopo.

### Resposta do Promotor
- **Gravação:** um endpoint grava a resposta de um item da Visita em andamento do próprio Promotor, ligado a um registro de evento `checklist_answered` (tipo e tabela já existem), seguindo o padrão dos formulários de Validade, Ruptura e Preço: identificador do cliente para idempotência, reenvio do mesmo identificador devolve o resultado original, Visita encerrada responde "não encontrada ou encerrada".
- **Refazer:** responder de novo o mesmo item substitui a resposta anterior (como o Promotor "apaga e refaz" no ticket 09). A anterior sai com um registro de remoção, e as duas ficam na trilha de eventos. Existe uma só resposta ativa por item e Visita (restrição do banco).
- **Quem responde:** só o Promotor dono da Visita. Admin e Supervisor não respondem pelo Promotor (a correção do Admin é um fluxo à parte, fora de escopo).
- **Validação única:** a função de validação que o encerramento usa passa a ser a mesma da gravação; o encerramento revalida todas as respostas ao concluir (o que o código já faz). O encerramento conta "coberto" só o item ativo com resposta válida (e foto, se a resposta a exige).
- **Estado do código que se mantém:** respostas de item inativo ou de outra versão são recusadas; a resposta guarda a versão do item.
- **Offline:** a resposta nasce no aparelho como qualquer registro de formulário. Enquanto a fila única de `fila-offline` não existir, a resposta usa a caixa de envio atual (rascunho local mais reenvio idempotente); quando `fila-offline/01` e `/02` entrarem, a resposta de Checklist é um dos tipos de registro da fila, sem mudar o contrato de validação. O servidor nunca confia no que o aparelho validou.
- **App:** cada item não foto é uma etapa da central, travada até a Foto de fachada e ordenada pela posição do Checklist. O "falta" do encerramento lista os itens obrigatórios pendentes em texto, como as fotos. Sim/Não são dois botões, o texto tem contador, a múltipla escolha é uma lista de opções.

### Leitura (Admin, Supervisor e Promotor)
- O painel de fotos e checklist da Visita (Revisão e Visitas) passa a mostrar também a pergunta, o tipo e a resposta, na versão do Checklist da época, e "sem resposta" para o que não foi respondido. A foto que acompanha a resposta aparece no mesmo cartão.
- O Supervisor lê só das Regiões dele; o Promotor lê só das próprias; a Diretoria não recebe linha individual (regras de permissão atuais, sem mudança).
- O histórico do Promotor mostra pergunta e resposta depois do encerramento. Nenhum campo de pontuação aparece aqui (a Nota é da tela "Ver nota").

### Pontuação (depende de `rotas-nota-e-importacao/05`)
- O cálculo da Nota já reconhece Sim/Não (resposta igual à certa) e múltipla escolha (a resposta está entre as certas); falta guardar a marca "pontua", o Pilar e a resposta certa no item e alimentar o cálculo com as respostas reais. O ticket `rotas-nota-e-importacao/05` entrega a marca, o Pilar e a tela para foto; este spec estende a mesma marca a Sim/Não e múltipla escolha.
- **Resposta que vale ponto:** Sim/Não guarda "Sim" ou "Não". Múltipla escolha guarda um subconjunto das opções (ao menos uma e ao menos uma que não vale), para o item poder discriminar (suposição a confirmar).
- **Texto não pontua** (ticket 12, item 2): o editor desabilita a marca e o servidor recusa.
- **Congelamento:** a definição "pontua", o Pilar e a resposta certa fazem parte do item publicado e portanto da versão fixada na Visita. A Nota usa isso, e a configuração de pesos continua congelada na Visita (ADR 0005). Visitas antigas nunca são recalculadas.
- **Resposta que não existe vale 0:** item que pontua sem resposta vale 0 e o peso nunca é redistribuído (ticket 12).
- **Privacidade:** o app nunca recebe qual é a resposta certa. O pacote do dia entrega o tipo, a pergunta e as opções, e nunca a marca "pontua" nem a resposta certa. "O que não pontuou" cita o item, nunca a resposta certa.

### Cadastro e permissões
- Só o Admin edita o Checklist (permissão atual). O Admin Terceiro segue o que o roteiro decidir (decisão pendente 4).
- Nenhuma tabela nova de respostas: as tabelas de versão, item e resposta do esquema inicial bastam. As mudanças de esquema são aditivas: a marca "pontua", o Pilar e a resposta certa por item (feitas por `rotas-nota-e-importacao/05`, estendidas aqui para os outros tipos) e, se necessário, índices de leitura. Não alterar migrations já aplicadas.

## Testing Decisions

- **O que é um bom teste aqui:** exercitar o comportamento externo pela API (criar rascunho de itens de cada tipo, publicar, iniciar Visita, responder, encerrar, ler o detalhe) e conferir o que o Promotor, o Admin e o Supervisor veem e o que o banco guarda como consequência. Nada de testar nomes de função nem formato interno do estado do React.
- **Seam único:** a API do Worker pelo `createAppHarness` com `app.request`. Os testes de checklist existentes usam o mundo de teste de fotos (`photo-fixture`), que monta o mesmo Worker real; os novos testes seguem esse padrão. Cobrem: rascunho com cada tipo e limites; publicação e imutabilidade; pacote entregue ao Promotor sem a marca "pontua" nem resposta certa; resposta válida e inválida por tipo; idempotência por identificador do cliente; refazer a resposta; recusa de item inativo, de outra versão, de outra Empresa e de Visita encerrada; encerramento 422 com "falta" por tipo e 200 quando tudo está coberto; resposta que exige foto; leitura por perfil (Admin, Supervisor da Região, outro Supervisor recebe "não encontrado", Diretoria sem acesso).
- **Testes de lógica pura (no aparelho):** o modelo do editor (validação do item por tipo, opções, limites) e o modelo de progresso do app (o que falta por tipo), no estilo dos testes `checklist-editor-model` e `visit-photos-model`. A validação de resposta já tem testes de domínio em `visit-domain.test`, que passam a cobrir o limite de texto e as opções.
- **Pontuação:** o cálculo da Nota tem testes de domínio (`execution-score.test`) com Sim/Não e múltipla escolha; os novos testes de API conferem a Nota de uma Visita real com Pilar do Checklist (exemplo: dois itens Sim/Não, um certo e um errado dão 50 no Pilar) e que uma versão posterior do Checklist não muda a Nota da Visita antiga.
- **Prior art:** `checklist-publish.test` (rascunho, publicação, imutabilidade), `checklist-editor-model.test`, `visit-finish-strict.test` (encerramento estrito e a lista do que falta), `photo-routes.test`, `execution-score.test` e `execution-score-api.test`.
- **Fora dos testes automáticos:** a usabilidade dos controles no celular (botões grandes, teclado) fica no roteiro de aparelho real do ticket 17 e no E2E de `infra-e-entrega/10`.

## Out of Scope

- **Correção de resposta pelo Admin** depois do encerramento (ticket 09, item 6) e a anulação da Visita: fluxos próprios, ainda sem código; quando existirem, recalculam a Nota com a configuração da época.
- **Mais tipos de item** (número, data, assinatura, código de barras) e **múltipla escolha com várias respostas**: não decididos.
- **Lógica condicional** (mostrar um item só se outro tiver certa resposta) e **ramificação**.
- **Importação do Checklist por planilha** e **cópia do Checklist entre Empresas** (nada é compartilhado entre Empresas).
- **Relatórios por pergunta** (a área Conteúdo do painel, ticket 20 item 6): hoje sem spec.
- **Pilar de Checklist com item de texto** avaliado por pessoa (o ticket 09 o deixou para o ticket 12, que decidiu que texto não pontua).
- **Fila offline, assinatura do Aparelho e registro de recusas:** são de `fila-offline`. Esta spec só garante que a resposta de Checklist siga o contrato de registro idempotente.
- **A tela de pesos e os Pilares do Checklist** para foto: são de `rotas-nota-e-importacao/05`.

## Further Notes

### Divergências entre tickets e código (confirmadas)
1. **O ticket 09 diz que o Checklist tem quatro tipos; o editor só cria foto.** O seletor de tipo está desativado e a gravação do rascunho escreve sempre "foto".
2. **Bloqueio de edição por item "não suportado":** hoje, se uma versão tem item de outro tipo (criado por SQL ou API), o editor avisa e o servidor recusa salvar (409). Isso protege contra perda de item, mas impede qualquer evolução; a tarefa 01 troca o bloqueio por suporte.
3. **Ninguém grava resposta de Checklist.** A tabela de respostas e o evento `checklist_answered` existem desde o esquema inicial, mas nenhum endpoint os grava; o encerramento só os lê. Por isso, hoje, um item obrigatório de texto, Sim/Não ou escolha nunca poderia ser coberto.
4. **A resposta é uma só por item.** O banco permite uma resposta por item e Visita; "refazer" precisa de uma remoção (como o formulário), não de uma segunda linha.
5. **O pacote do dia já entrega** tipo, opções, "exige foto" e limites de cada item ativo. A tela do app e o modelo de progresso só consideram os itens de foto.
6. **O cálculo da Nota está pronto para Sim/Não e escolha** (testado), mas a leitura dos fatos da Visita passa uma lista vazia de itens que pontuam, e a API de pesos recusa Pilares do Checklist. Isso é entregue em `rotas-nota-e-importacao/05` (foto) e, para os outros tipos, aqui.
7. **Salvar o rascunho recria os itens com identificadores novos.** Não afeta Visitas (elas apontam para a versão publicada), mas qualquer ligação de Pilar ao item precisa ser regravada junto com o item.

### Suposições a confirmar (não decididas em ticket)
- **Limite do texto curto:** 500 caracteres. O ticket 09 só fixou 10 caracteres para a Justificativa, que é outra coisa; para o Checklist não há mínimo (só não vazio).
- **Limites da múltipla escolha:** de 2 a 10 opções, de 1 a 80 caracteres cada.
- **Múltipla escolha que pontua:** exigir ao menos uma opção certa e ao menos uma errada; o ticket 12 só diz que "as opções certas" valem ponto.
- **Resposta que exige foto:** uma foto, sem mínimo e máximo configuráveis, e a mesma regra de câmera ao vivo e armazenamento das demais fotos (ADR 0009, fotos na D1 até habilitar o R2).
- **Quem lê as respostas:** a mesma regra de quem lê fotos e Visitas (Admin, Supervisor da Região e o próprio Promotor).
- **Item Sim/Não opcional que pontua e não foi respondido:** vale 0 (regra do ticket 12, item 11, aplicada a item opcional).

### Interação com outras specs
- **`rotas-nota-e-importacao/05`** e as tarefas 01 a 05 desta spec alteram o mesmo editor e a mesma gravação de rascunho. Não há bloqueio entre elas (cada uma entrega valor sozinha), mas a segunda a entrar precisa integrar com a primeira; a ordem recomendada é a tarefa 01 desta spec primeiro, porque o prefactor já deixa o rascunho preparado para as colunas de pontuação. A tarefa 06 só começa depois do ticket 05 de `rotas-nota-e-importacao`.
- **`fila-offline`:** a resposta de Checklist é um dos tipos de registro da fila; o contrato de validação não muda.
- **`pendencias-e-paineis`:** o detalhe da Visita no app do Supervisor (ticket 11) reutiliza a leitura de respostas aqui definida.
- **Esquema de migrations:** a próxima migration livre depois da 0032 é a 0033; as migrations de pontuação do outro spec e as desta spec devem ser numeradas em sequência no momento da implementação, sem reutilizar número.
