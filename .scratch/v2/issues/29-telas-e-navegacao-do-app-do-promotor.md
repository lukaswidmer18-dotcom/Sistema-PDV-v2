# Telas e navegação do app do Promotor

Type: grilling
Status: claimed
Map: ../map.md

## Question

Quais telas o app do Promotor (PWA) tem, como o Promotor navega entre elas e em que ordem aparecem na primeira abertura, no dia a dia e nos estados de exceção? As regras de negócio já estão decididas nos tickets da Visita, da Jornada, do Vínculo do Aparelho, da nota, da sincronização, das notificações e da autenticação; o que falta é o desenho da estrutura: o mapa de telas, a barra de navegação, o fluxo da Visita tela a tela, onde o Promotor vê a fila de envio, a nota e a Justificativa, e como o app se comporta sem rede, sem permissão e com o Aparelho sem Liberação.

Entra aqui também o que o Supervisor vê no app (só online, ticket "Relatórios e painéis"), porque divide a navegação com o Promotor.

Não entra: identidade visual, cores, tipografia e componentes (já em `design/`, ticket "Identidade visual e padrões de tela"); o painel do Admin; regras de negócio já decididas (esta conversa não as reabre, só as organiza em telas).

O que limita as respostas:
- A identidade visual e os componentes vêm de `design/` (a barra inferior Rota, Jornada e Perfil, o cartão "Agora", a Visita em andamento com itens em sequência). A pasta mostra duas telas do app como referência, não o app inteiro.
- A v1 tinha três áreas: Início, Jornada (ponto) e Histórico (com o detalhe da Visita). As regras novas estão nos tickets da Visita, da Jornada e da nota (o Promotor vê a nota e o que não pontuou) e a Ruptura agora é lista de Produtos mais observação.
- Insumo do ticket "Notificações" (08/12/2026): o app do Promotor ganha a tela "Ativar avisos" (depois do vínculo do Aparelho; recusar não bloqueia), o estado "avisos desligados" com a instrução de reativar no Perfil e os três avisos do Promotor (Liberação de Aparelho decidida, Justificativa decidida, Rota de hoje mudou), que abrem a tela correspondente; o Supervisor ganha "Minhas notificações" no app.
- **Contradição a resolver:** a tela de referência "Rota de hoje" em `design/` tem um botão "Ver mapa", mas o ticket "Escolher o provedor do mapa" (item 4) decidiu que o app do Promotor e o do Supervisor não têm mapa.

## Answer

(a preencher)

## Comments

- 09/12/2026: a névoa "Telas e navegação do app do Promotor" do mapa graduou para este ticket. Antes de perguntar, um levantamento dos tickets já decididos lista o que cada um exige de tela.
