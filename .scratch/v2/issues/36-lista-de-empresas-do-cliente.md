# Lista de Empresas do Cliente

Type: task
Status: ready-for-agent
Map: ../map.md

## Pedido do dono do produto (31/12/2026)

Cliente com mais de uma Empresa navega entre elas por uma lista suspensa, com um login só.

## Decidido

- Têm a lista a **Diretoria** e o **Admin**. A Diretoria só consulta as Empresas do Cliente. O Admin opera apenas nas Empresas que o Master marcar para a conta dele.
- Supervisor e Promotor continuam em uma Empresa.
- A lista nunca mostra Empresa de outro Cliente. A regra é conferida no servidor, não só na tela.

## Como está hoje

- `auth_users` liga cada conta a um único `company_id`, e o usuário também existe no banco dessa Empresa.
- A visão da Diretoria lê só o banco da Empresa da conta, embora o glossário e a ADR 0004 falem em todas as Empresas.

## A resolver no desenho

- Onde fica a marcação de Empresas por conta e qual é a Empresa ativa na sessão.
- O Admin precisa de cadastro espelho no banco de cada Empresa marcada (autoria de ações e auditoria).
- Testes de isolamento: trocar de Empresa não pode alcançar uma não marcada nem de outro Cliente (ADR 0004).
- Cada Empresa da lista precisa do banco validado.
