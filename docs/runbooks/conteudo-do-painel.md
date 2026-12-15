# Conteúdo do painel (relatórios do que o Promotor registra)

Área "Conteúdo" do painel, para Admin (Empresa inteira) e Supervisor (só a Região dele). A Diretoria e o Promotor não têm a área. Spec: `.scratch/conteudo-do-painel/spec.md`.

Hoje só a aba **Caixas abertas** existe. As abas Validade, Ruptura, Preço e Fotos aparecem quando seus tickets forem entregues e reaproveitam a estrutura descrita aqui.

## Endpoints

| Rota | Quem | O que devolve |
| --- | --- | --- |
| `GET /api/content/filters` | Admin, Supervisor | Regiões e Promotores que o perfil pode escolher. O Supervisor recebe só a Região dele e os Promotores dela. |
| `GET /api/content/boxes` | Admin, Supervisor | Relatório Caixas abertas, já paginado. |

Diretoria e Promotor recebem 403; sem sessão, 401. A Empresa vem sempre da sessão. Região, Promotor ou PDV de outra Empresa (e Região que não é a do Supervisor) devolvem 404 "não encontrado". Respostas com `cache-control: private, no-store`.

## Filtros comuns (valem para as cinco abas)

Query string do endpoint, e também o endereço da tela (`?tela=conteudo&...`; só o que difere do padrão aparece):

| Parâmetro | Padrão | Regra |
| --- | --- | --- |
| `from`, `to` | mês corrente até hoje (dia local da Empresa) | datas reais, início não depois do fim, no máximo 12 meses (12 meses e um dia é recusado) |
| `regionId`, `promoterId`, `pdvId` | todos | precisam existir na Empresa |
| `q` | vazio | nome ou Clifor do PDV, até 80 caracteres; `%` e `_` valem como texto |
| `situation` | `all` | `all` conta Visitas completas e incompletas; `completed` só as completas |
| `view` | `promoters` | `promoters`, `pdvs` ou `visits` |
| `sort`, `dir` | coluna padrão da visão | só colunas da lista da visão; qualquer outra dá 400 |
| `page` | 1 | 50 linhas por página; `hasMore` diz se há a próxima |

A tela escolhe o período por atalhos (hoje, ontem, 7 dias, mês corrente, mês anterior) ou por intervalo livre. Quem muda a data na mão aperta "Aplicar".

Toda resposta traz `generatedAt` (a tela escreve "dados até hh:mm", porque Visita ainda na fila do celular não conta), `totals`, `columns` (as mesmas colunas da tela, prontas para a exportação do painel, `pendencias-e-paineis/08`) e `rows`.

## Caixas abertas

- Fonte: `visits.boxes_generated`, a mesma que o Desempenho soma. Para o mesmo recorte de Visitas completas, o total por Promotor e o geral são iguais aos do Desempenho (há teste que confere).
- Entram Visitas **completas** e **incompletas** (ou só completas) com a quantidade preenchida. Nunca entram Visita anulada, em andamento, não atendida ou sem a quantidade.
- O dia é o `local_date` da Visita (fuso da Região dela). A Região é a da Jornada da Visita e, sem Jornada, a do Promotor: o mesmo critério do Desempenho e da Revisão.
- Só contagem: sem média por hora, sem produtividade entre Promotores, sem duração da Visita (ADR 0007). A ordem padrão é pelo nome, não por quantidade.
- Nenhuma consulta seleciona coordenada ou posição; a suite confere que a resposta não traz nada disso.
- Clicar no nome de um Promotor ou de um PDV abre a lista de Visitas daquele recorte; "Ver Visita" abre o detalhe da Visita existente (registros, Nota e fotos).

## Perfis no menu

O Supervisor passa a ver "Conteúdo" (grupo Configuração); a Diretoria continua sem. A regra mora em `visibleNavItems` (`src/admin-nav.ts`), com teste.

## Lacunas conhecidas

- O Supervisor continua com uma Região só (critério já usado nas listas existentes; ticket 05 fala em uma ou mais).
- O aviso "Promotores com envio pendente" da spec ainda não existe: não há essa informação no servidor.
- A exportação em Excel e CSV não existe (`pendencias-e-paineis/08`); a resposta já traz as colunas.
