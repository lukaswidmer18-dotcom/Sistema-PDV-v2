# 05: Almoço opcional por Empresa, desligado por padrão, só horário e sem GPS

**What to build:** o Promotor de uma Empresa com o Almoço ligado registra a saída e o retorno do almoço na aba Jornada; o sistema guarda só os dois instantes, sem coordenada e sem qualquer cálculo de horas. A opção nasce desligada em toda Empresa e só o dono do produto a liga, por comando técnico, depois da resposta do jurídico. O Admin vê o Almoço como fato do dia e pode comentar com trilha, sem editar. Construído e testado com a opção desligada e ligada; ligar numa Empresa real é decisão do dono do produto.

**Blocked by:** 01 (Termo de ciência versionado por Empresa e aceite antes de qualquer leitura de localização) e ticket 16 (enquadramento dos Promotores com jurídico e RH, decisões em .scratch/v2/issues) apenas para ligar a opção numa Empresa real, não para construir.

**Status:** implementado em 14/12/2026; falta o aceite do dono do produto, a conferência na homologação e em aparelho real, e o primeiro run no CI

- [x] Toda Empresa nasce com Almoço desligado; só o Master liga e desliga, e o Admin não vê o controle. Com a opção desligada o app não mostra "Almoço" e a API recusa os registros.
- [x] Com a opção ligada e Jornada aberta, o Promotor registra saída e depois retorno; o servidor grava o instante corrigido e nenhuma coordenada, bateria ou outra medida.
- [x] Sair para o almoço com Visita em andamento é recusado; iniciar Visita nova com o Almoço aberto é recusado até o retorno.
- [x] Por suposição registrada para confirmação: um Almoço por Jornada; encerrar a Jornada com Almoço aberto é recusado até o retorno; a Jornada encerrada pelo sistema deixa o Almoço sem retorno, sem inventar horário.
- [x] Nenhuma tela, relatório ou exportação soma, compara ou alerta sobre horas ou saldo; o nome na tela é "Almoço", nunca "ponto".
- [x] Ninguém edita os instantes; o Admin da Empresa pode adicionar um comentário com trilha (quem e quando) ao Almoço, e Supervisor e Diretoria só leem conforme os perfis atuais.
- [x] O detalhe da Jornada no painel mostra o Almoço como fato do dia (saída e retorno) para Admin e Supervisor da Região; isolamento entre Empresas preservado.
- [x] Testes de API cobrem: desligado por padrão, só o Master liga, registro de saída e retorno, regras com Visita, ausência de coordenada gravada, comentário com trilha, isolamento entre Empresas.

## Andamento

- Servidor: migration `0038_journey_lunch.sql` (`lunch_settings`, `journey_lunches`, `journey_lunch_comments`, com triggers que impedem editar e apagar os horários e os comentários). Módulos `src/lunch.ts` (acesso ao banco), `src/lunch-routes.ts` (rotas) e `src/lunch-panel.ts` (decisão de tela, pura). `GET /api/journeys/current` passa a devolver `lunchEnabled` e `lunch`; Visita nova e encerramento da Jornada recusam com o Almoço aberto.
- App e painel: bloco "Almoço" na Jornada ativa (`src/promoter-journey-tab.tsx`) e seção "Almoço" na tela Visitas (`src/admin-lunch-panel.tsx`). Runbook: `docs/runbooks/almoco-opcional.md`.
- Testes: `tests/lunch-api.test.ts` (26: desligado por padrão, só o Master liga, saída e retorno só com horário e sem coordenada, regras com Visita e Jornada, encerramento pelo sistema, painel por perfil e Região, comentário com trilha, isolamento entre Empresas) e `tests/lunch-panel.test.ts`.
- Conferido no navegador local (`cf dev`, D1 simulado, dados fictícios), 10 passos, sem erro de console: opção desligada sem bloco e com a API recusando; ligada, saída, "Em Almoço", encerramento bloqueado, retomada ao recarregar, Visita recusada, retorno, e o Supervisor da Região vendo o Almoço na tela Visitas. **A opção foi ligada por SQL** no banco local (a rota do Master está nos testes de API). Não conferido em aparelho real nem na homologação.
- **Decisões tomadas, a confirmar:**
  - "Instante corrigido" foi entendido como o relógio do servidor; o app não manda horário. Registrar offline exigiria regra de correção do relógio do aparelho.
  - O Almoço exige conexão (não entra na fila offline).
  - Desligar a opção com um Almoço aberto recusa o retorno e libera o encerramento da Jornada.
  - O detalhe no painel é a seção "Almoço" da tela Visitas (Admin: Empresa; Supervisor: só a Região), porque ainda não existe tela de detalhe da Jornada. Diretoria não vê individuais.
  - Um Almoço por Jornada, como a suposição do ticket.
- **Interruptor na Central do Master:** coluna "Almoço" na tabela "Empresas e suporte", com confirmação que cita o aval do jurídico (pedido do dono do produto após o PR #28). Usa a mesma API e a mesma auditoria.
- **Ficou de fora:** ligar numa Empresa real, que depende da resposta do jurídico (ticket 16).
