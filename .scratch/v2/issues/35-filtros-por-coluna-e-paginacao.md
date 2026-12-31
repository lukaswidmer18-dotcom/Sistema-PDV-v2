# Filtro por coluna, ordem pelo título e paginação nas tabelas

Type: task
Status: ready-for-human
Map: ../map.md

## Pedido do dono do produto

Em 31/12/2026: faltava paginação em algumas tabelas e filtros dinâmicos como os do Excel, em todos os níveis.

## Decidido em 31/12/2026

1. **Campo sob o título**: uma linha de campos sempre visível, um por coluna, que filtra enquanto a pessoa digita. Não há a lista de valores do Excel.
2. **Tudo de uma vez**: todas as telas com tabela, de todos os perfis, num PR só.
3. Clicar no título ordena: crescente, decrescente e de volta à ordem da tela.

## Como vale

- Texto procura o trecho, sem diferenciar acento nem maiúscula. Número aceita `10`, `>10`, `>=10`, `<10` e `<=10`. Data escolhe um dia. Situações e cadastros viram lista.
- O filtro vale para a **lista inteira**, nunca só para a página aberta. Nas listas paginadas no servidor, a lista é lida inteira quando há filtro (teto de 20.000 linhas nos cadastros e 5.000 nas que só crescem, com aviso na tela quando o teto corta).
- A exportação sai com o mesmo filtro e a mesma ordem da tela, e o arquivo diz quais foram. Acima do teto da tela (5.000 linhas), o arquivo olha até 20.000 e pode trazer mais linhas do que a tela mostrou.
- No celular, onde a tabela vira cartão, os campos ficam atrás do botão "Filtrar e ordenar".
- O filtro por coluna não é guardado entre uma visita e outra à tela.

## Fora

Editores em que a ordem das linhas importa (Campos dos Formulários, Pesos da Nota, Checklist), resumos de uma a cinco linhas, listas em cartão que não são tabela (Revisão, Pendências, Degustação, Almoço, Fotos) e o dossiê de impressão.
