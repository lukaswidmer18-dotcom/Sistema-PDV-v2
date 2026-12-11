# Levantar com a TI qual é o sistema comercial e o que ele exporta

Type: task
Status: open
Map: ../map.md

## Question

Nada no repositório diz qual é o sistema comercial das Empresas do Grupo (o glossário só define o Clifor como "código do PDV no sistema comercial da Empresa"), e o dono do produto não sabe (09/12/2026, Rodada 1 do ticket "Integração com o sistema comercial e carga inicial dos cadastros"). Levantar, junto à TI (ou a quem mantém o sistema), e registrar aqui:

1. **Qual é o sistema** (nome, fornecedor, versão, quem o mantém) e **se as três Empresas (Bello, Levo, Pluma) usam o mesmo** ou cada uma tem o seu.
2. **O que ele entrega hoje:** relatório em Excel ou CSV, consulta direta ao banco, API, arquivo agendado. Para cada um: quem gera, com que frequência, e se a TI aceita liberar acesso (e com que restrição).
3. **Quais campos saem dele** para PDV (Clifor, nome, razão social, endereço, cidade, CNPJ, volume de venda, rede ou canal, situação ativo ou inativo) e para Produto (código, EAN, nome, preço, situação).
4. **Um arquivo de exemplo** de PDVs e outro de Produtos de cada Empresa, só para ver as colunas, a codificação e os zeros à esquerda do Clifor e do EAN.

HITL: o dono do produto pergunta à TI; o Claude pode montar a lista de perguntas em linguagem de quem não é de TI. Não bloqueia o ticket "Integração com o sistema comercial e carga inicial dos cadastros" nem o protótipo: o layout das planilhas da v2 sai das necessidades da v2. Esta tarefa decide **como o Admin prepara a planilha a partir do sistema** (o mapeamento de colunas) e se uma integração automática é viável (fase futura).

**Regra do repositório público:** os arquivos de exemplo ficam **fora do repositório** e nunca entram em commit, issue ou pesquisa com dado real (Clifor, nome de loja, endereço e CNPJ de cliente são dado de negócio, e a v2 é pública). Se for preciso citar uma coluna, citar só o nome dela e um valor inventado.

Ao resolver, registrar: o nome do sistema, quem o mantém, se é um só para as três Empresas, os formatos de saída que existem, os nomes das colunas (sem dados), a frequência possível, e onde ficaram os arquivos de exemplo (sem o conteúdo).

## Rascunho para encaminhar à TI

Estamos preparando a importação de PDVs e Produtos do Primor. Podem nos ajudar com estas informações?

1. Qual sistema comercial é usado por Bello, Levo e Pluma? As três usam o mesmo sistema? Quem fornece e mantém o sistema?
2. Como hoje conseguimos tirar uma lista de PDVs e uma lista de Produtos: Excel, CSV, relatório, API ou outro meio? Quem pode gerar os arquivos e com que frequência?
3. Para PDVs, quais colunas podem ser exportadas? Precisamos saber se há Clifor, nome, endereço, cidade, CNPJ, volume, rede/canal e situação ativo/inativo.
4. Para Produtos, quais colunas podem ser exportadas? Precisamos saber se há código, EAN, nome, preço sugerido e situação ativo/inativo.
5. A TI consegue disponibilizar um exemplo de cada arquivo, sem colocar esses arquivos no GitHub? Os exemplos podem ser compartilhados diretamente com o dono do produto; no repositório público registraremos apenas os nomes das colunas, sem valores reais.
6. Há alguma restrição, aprovação ou cuidado para automatizar essa exportação no futuro?
