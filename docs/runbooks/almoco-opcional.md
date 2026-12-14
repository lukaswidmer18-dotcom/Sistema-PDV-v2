# Almoço opcional por Empresa

Implementa o ticket `acesso-e-termo/05` (ADR 0007). Migration `db/migrations/0038_journey_lunch.sql`. O Almoço é **só o horário** de saída e o de retorno, declarados pelo Promotor. Não é ponto: nada soma, compara nem alerta sobre horas ou saldo, e nenhuma coordenada é gravada.

## Como funciona

- Toda Empresa **nasce com o Almoço desligado** (sem linha em `lunch_settings` vale desligado). Só o **Master** liga e desliga; o Admin não vê o controle e qualquer escrita dele em `/api/lunch` responde 403.
- Com a opção ligada e a Jornada aberta, o Promotor registra **saída** (`POST /api/journeys/lunch/leave`) e depois **retorno** (`POST /api/journeys/lunch/return`). O corpo é ignorado: o servidor grava o **próprio relógio** (UTC, `AAAA-MM-DD HH:MM:SS`). A tabela `journey_lunches` só tem Jornada, Promotor, saída e retorno.
- **Um Almoço por Jornada** (`UNIQUE` em `journey_id`). Segunda saída: 409 `lunch_already_taken`.
- Os horários **não se editam nem se apagam**, nem por SQL direto (triggers). O retorno só se preenche uma vez.

## O que o servidor recusa

| Ação | Resposta |
| --- | --- |
| Registrar com a opção desligada | 409 `lunch_disabled` |
| Sair sem Jornada aberta | 409 `lunch_no_journey` |
| Sair com Visita em andamento | 409 `lunch_visit_in_progress` |
| Iniciar Visita com o Almoço aberto | 409 `lunch_open` (a condição está dentro do próprio `INSERT`, então uma saída feita no meio do pedido não coexiste com a Visita) |
| Encerrar a Jornada com o Almoço aberto | 409 `lunch_open` |
| Retorno sem Almoço aberto | 409 `lunch_not_open` |

- **Jornada encerrada pelo sistema** (esquecida, rotina das 03:00) deixa o Almoço **sem retorno**: o sistema não inventa horário.
- Se o Master **desliga a opção com um Almoço aberto**, o retorno passa a ser recusado (`lunch_disabled`) e a Jornada pode ser encerrada normalmente. A guarda de encerramento só vale com a opção ligada.

## Ligar e desligar (Master)

Na Central de Clientes (tela do Master), seção **Chaves por Empresa**, coluna **Almoço**: mostra *Ligado* ou *Desligado* e o botão **Ligar** / **Desligar**. Ligar pede confirmação que lembra do aval do jurídico. A seção só mostra o estado de Empresa com banco validado. As outras chaves da Empresa estão em `docs/runbooks/chaves-por-empresa.md`.

O mesmo comando existe por API, com a sessão do Master (`master-session`):

```
PUT /api/master/companies/<id da Empresa>/lunch
{ "enabled": true }
```

- `GET /api/master/companies/<id>/lunch` devolve o estado. A Empresa precisa ter banco operacional provisionado.
- Cada mudança entra na trilha do Master (`company.lunch.enable` ou `company.lunch.disable`).
- **Ligar numa Empresa real é decisão do dono do produto**, depois da resposta do jurídico (ticket 16 de `.scratch/v2/issues`). Em homologação e na prévia, só com dados de teste.
- A tela chama exatamente esta API; não há outro caminho para ligar.

## No app e no painel

- **App do Promotor (aba Jornada, Jornada ativa):** com a opção ligada aparece o bloco "Almoço": "Sair para o Almoço", depois "Em Almoço desde ..." com "Voltar do Almoço", e por fim "Saída ... · Retorno ...". Com o Almoço aberto o app avisa e desabilita "Encerrar Jornada". Com a opção desligada o bloco não existe. Precisa de conexão (não entra na fila offline).
- **Painel (tela Visitas):** a seção "Almoço" lista Promotor, dia, saída e retorno ("sem retorno" quando ficou aberto). Admin vê a Empresa inteira; **Supervisor só a própria Região** e só lê. Diretoria não vê individuais, como nas Visitas. A seção some quando a Empresa nunca ligou o Almoço e não há registro.
- **Comentário:** o Admin acrescenta um comentário de até 500 caracteres (`POST /api/lunches/:id/comments`). Fica com quem, quando e, se foi em sessão de suporte, a marca "(suporte)". Comentário não se edita nem se apaga.

## Limites e pendências

- A suposição "um Almoço por Jornada" está registrada no ticket para confirmação do dono do produto.
- "Instante corrigido" do ticket foi entendido como **relógio do servidor**, sem aceitar horário do aparelho. Se o dono do produto quiser registrar offline, o horário do aparelho entra na fila e precisa de regra de correção.
- O painel mostra o Almoço na tela Visitas porque ainda não existe uma tela de detalhe da Jornada.
- Falta conferir em aparelho real e na homologação. A migration 0038 precisa estar aplicada nos bancos de controle e das Empresas antes do deploy.
