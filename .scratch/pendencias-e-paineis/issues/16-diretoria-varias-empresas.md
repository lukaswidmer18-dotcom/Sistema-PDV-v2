# 16: Diretoria soma várias Empresas

**What to build:** a Diretoria passa a ver uma linha por Empresa no Resumo e a abrir cada uma por Região, somando os bancos das Empresas em paralelo; se uma não responde, as outras aparecem e a linha dela oferece "tentar de novo".

**Blocked by:** decisão do dono do produto sobre quem cria a Diretoria e quais Empresas ela enxerga.

**Status:** needs-info

Saiu do ticket 05 em 27/12/2026, por escolha do dono do produto ("Uma Empresa agora").

## Por que não foi feito junto

- Hoje cada usuário Diretoria pertence a uma Empresa (`auth_users.company_id`) e é criado pelo Admin dela.
- Liberar várias Empresas só pelo perfil deixaria o Admin de um Cliente criar alguém que lê os dados de outro Cliente.
- O `GLOSSARY.md`, a ADR 0004 e o ticket `v2/issues/05-perfis-e-permissoes.md` descrevem a Diretoria sem Empresa própria, criada por rotina técnica. O código não faz isso.

## A decidir

- A Diretoria soma as Empresas de um mesmo Cliente (`companies.customer_id`) ou outra lista?
- Quem a cria: só o Master?
