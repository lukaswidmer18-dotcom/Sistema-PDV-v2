# Classe do PDV, Frequência de visita e PDVs em atraso

Decisões de origem: ticket 13 (rodadas 1 e 2), ticket 20 (relatório) e ticket 05 (permissões). Migration `0029_pdv_class_and_frequency.sql`.

## O que existe

- **Classe A, B ou C** em cada PDV, dada pelo Admin no cadastro, na lista de PDVs ou pela planilha de PDVs. PDV sem Classe vale C (padrão da coluna `pdvs.pdv_class`). Só o Admin muda.
- **Frequência de visita**: intervalo máximo, em dias corridos, entre Visitas completas. Padrão **A 7, B 14, C 30**, ajustável por Empresa na seção "Frequência de visita por Classe" da tela **PDVs em atraso** (só o Admin salva; o Supervisor lê). Sem ajuste, não há linha em `frequency_settings` e valem os padrões do código (`DEFAULT_FREQUENCY` em `src/visit-frequency.ts`). Valores aceitos: inteiros de 1 a 365.
- **Relatório "PDVs em atraso"** (menu Indicadores): lista os PDVs ativos em atraso, do mais atrasado ao menos atrasado, com filtros de Região, Classe e Promotor (Admin) e paginação de 50.
- **Sugestão de PDVs na montagem da Rota**: ao montar uma Rota (Rotas > Nova rota), o Admin vê "PDVs sugeridos" e adiciona com um clique. Só sugestão: nada é gravado, a ordem continua manual.

## Regra de cálculo (`src/visit-frequency.ts`, domínio puro)

- Conta **Visita completa e não anulada**, de qualquer Promotor, dentro ou fora da Rota. Incompleta, "não atendido" e anulada não contam.
- **Dias desde** = dias corridos entre a data local da última Visita completa e a data de referência. **Em atraso** quando dias desde > intervalo da Classe; **vence** quando for igual (ainda não é atraso); **Atraso** = dias acima do intervalo.
- **PDV nunca visitado** conta desde a data de cadastro (`pdvs.created_at`) e aparece como "Nunca visitado".
- **PDV reativado** (PATCH `active: true` num PDV inativo grava `pdvs.activated_at`) conta do maior entre a última Visita completa e a reativação, para não voltar "em atraso" por ter ficado parado.
- A data de referência é **hoje no fuso da Região do PDV** (cada PDV usa o fuso da própria Região; sem Região válida, UTC). Na sugestão, é a **data da Rota**.
- Usa sempre a Classe de hoje; não guarda histórico de Classe nem de atraso.
- Não entra em nota nem no Ranking, não bloqueia nada e o Promotor não vê.

## Sugestão na Rota

`GET /api/frequency/suggestions?promoterId=&date=` (só Admin): PDVs **ativos da Região atual do Promotor** cujo vencimento (última Visita completa + intervalo) chega até a data da Rota, do mais atrasado ao menos atrasado. PDV que já está em Rota de **hoje em diante** de qualquer Promotor sai da lista principal e vem em `alreadyScheduled` com a data dessa Rota (a tela mostra num bloco recolhido). Rota de dia passado e parada retirada não contam. Máximo de 500 itens, com `truncated`.

## Permissões

| Perfil | Relatório | Tabela de Frequência | Sugestão | Classe do PDV |
|---|---|---|---|---|
| Admin (e Admin terceiro) | Empresa inteira | lê e edita | sim | edita |
| Supervisor | só a Região dele | só lê | não | não |
| Diretoria | só contagens por Classe (`/frequency/summary`), sem lista nem nomes | não | não | não |
| Promotor | não | não | não | não |

## Endpoints (`src/frequency-routes.ts`)

- `GET /api/frequency/settings`, `PUT /api/frequency/settings` (`{ A, B, C }`).
- `GET /api/frequency/overdue?regionId=&pdvClass=&promoterId=&situation=overdue|all&page=`.
- `GET /api/frequency/summary`.
- `GET /api/frequency/suggestions?promoterId=&date=AAAA-MM-DD`.
- `POST /api/pdvs` e `PATCH /api/pdvs/:id` aceitam `pdvClass` (A, B ou C; outro valor volta 422).

## Operação

1. Aplicar a migration `0029` em cada banco operacional (ela só acrescenta; PDVs existentes ficam com Classe C). Em D1 real: o provisionamento confere `pdvs.pdv_class`, `pdvs.activated_at` e `frequency_settings`.
2. Antes de confiar no relatório, o Admin deve dar a Classe aos PDVs importantes: com tudo em C, o intervalo é de 30 dias.
3. Os padrões 7/14/30 vêm de material de fornecedor, não de medição nossa; o próprio relatório mostra se são realistas. Ajuste a tabela sem mudar código.

## Interpretações a confirmar com o dono do produto

- **Filtro de Promotor** no relatório: o ticket não define. Está implementado como "PDVs cuja última Visita completa foi dele ou que estão em Rota dele de hoje em diante".
- **Diretoria**: recebe só contagens por Classe da Empresa. A quebra por Região (com a regra de agrupar Região com menos de 3 Promotores) ficou de fora.
- **Supervisor** vê apenas a Região dele. Se mandar `promoterId` de Promotor de outra Região, a API responde 404 (revisão de segurança de 12/12/2026).
- A Classe também vem pela planilha de PDVs (`docs/runbooks/carga-inicial-por-planilha.md`), para classificar muitos PDVs de uma vez.
