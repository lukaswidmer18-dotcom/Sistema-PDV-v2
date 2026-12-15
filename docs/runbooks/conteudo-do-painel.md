# Conteúdo do painel (relatórios do que o Promotor registra)

Área "Conteúdo" do painel, para Admin (Empresa inteira) e Supervisor (só a Região dele). A Diretoria e o Promotor não têm a área. Spec: `.scratch/conteudo-do-painel/spec.md`.

Hoje existem as abas **Caixas abertas** e **Validade**. Ruptura, Preço e Fotos aparecem quando seus tickets forem entregues e reaproveitam a estrutura descrita aqui (filtros comuns, paginação, escopo, "dados até hh:mm").

## Endpoints

| Rota | Quem | O que devolve |
| --- | --- | --- |
| `GET /api/content/filters` | Admin, Supervisor | Regiões, Promotores e Produtos ativos que o perfil pode escolher. O Supervisor recebe só a Região dele e os Promotores dela; o catálogo de Produtos é da Empresa. |
| `GET /api/content/boxes` | Admin, Supervisor | Relatório Caixas abertas, já paginado. |
| `GET /api/content/validity` | Admin, Supervisor | Relatório de Validade, já paginado. |

Diretoria e Promotor recebem 403; sem sessão, 401. A Empresa vem sempre da sessão. Região, Promotor ou PDV de outra Empresa (e Região que não é a do Supervisor) devolvem 404 "não encontrado". Respostas com `cache-control: private, no-store`.

## Filtros comuns (valem para as cinco abas)

Query string do endpoint, e também o endereço da tela (`?tela=conteudo&...`; só o que difere do padrão aparece):

| Parâmetro | Padrão | Regra |
| --- | --- | --- |
| `from`, `to` | mês corrente até hoje (dia local da Empresa) | datas reais, início não depois do fim, no máximo 12 meses (12 meses e um dia é recusado) |
| `regionId`, `promoterId`, `pdvId`, `productId` | todos | precisam existir na Empresa (`productId` só vale na Validade) |
| `q` | vazio | nome ou Clifor do PDV, até 80 caracteres; `%` e `_` valem como texto |
| `situation` | `all` | `all` conta Visitas completas e incompletas; `completed` só as completas |
| `view` | a visão de abertura da aba | Caixas abertas: `promoters`, `pdvs` ou `visits`; Validade: `products`, `pdvs` ou `records` |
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

## Validade

Endereço da aba: `?tela=conteudo&aba=validade&...`. Parâmetro próprio: `expiry` (`all` padrão, `expired`, `soon`, `later`).

- Cada registro é o par Produto e PDV com a data de vencimento e a quantidade vistas numa Visita (`visit_validities`). O período filtra o **dia da Visita** em que o registro foi colhido, não a data de vencimento.
- Situação de cada registro, contra o dia de hoje **no fuso da Região do PDV** (PDV sem Região usa o "hoje" da Empresa): **vencido** = vencimento antes de hoje (vence hoje não é vencido); **até 30 dias** = de hoje até hoje + 30 (o dia 30 conta, o 31 não); **depois** = além disso. A situação é calculada na consulta, então muda sozinha à meia-noite local, sem reprocessar nada.
- A janela de 30 dias é `VALIDITY_WARNING_DAYS` (`src/execution-score.ts`), a mesma do Pilar de Validade da Nota. `validityBounds` e `validitySituation` (`src/content-validity-domain.ts`) são a regra de referência, e um teste confere que a consulta dá a mesma resposta.
- Visões: **Por Produto** (quantidade vencida, a vencer e depois, e PDVs afetados), **Por PDV** (os mesmos números por PDV e Produtos afetados) e **Registros** (Produto, PDV, Clifor, vencimento, quantidade, situação, data da Visita, Promotor e um "Ver Visita"). "Afetado" é registro vencido ou a vencer em até 30 dias. A ordem padrão é pelo nome nas visões agregadas e pelo vencimento mais próximo nos registros.
- Campos extras: os campos de Validade que a Empresa criou em "Campos dos Formulários" e estão ativos viram colunas `extra:<chave>` na lista de Registros (Sim/Não já escrito por extenso). Campo desativado depois não aparece, mesmo em registro antigo que o tenha preenchido.
- Entram Visitas completas e incompletas (ou só completas); anulada e em andamento nunca entram. A Região é a da Jornada da Visita e, sem Jornada, a do Promotor. O preço sugerido do Produto e qualquer coordenada nunca saem nesta resposta.

## Perfis no menu

O Supervisor passa a ver "Conteúdo" (grupo Configuração); a Diretoria continua sem. A regra mora em `visibleNavItems` (`src/admin-nav.ts`), com teste.

## Lacunas conhecidas

- O Supervisor continua com uma Região só (critério já usado nas listas existentes; ticket 05 fala em uma ou mais).
- O aviso "Promotores com envio pendente" da spec ainda não existe: não há essa informação no servidor.
- A exportação em Excel e CSV não existe (`pendencias-e-paineis/08`); a resposta já traz as colunas.
