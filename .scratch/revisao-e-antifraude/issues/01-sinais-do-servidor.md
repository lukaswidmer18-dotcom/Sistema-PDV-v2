# 01: Sinais do servidor põem a Visita "a revisar"

**What to build:** o servidor passa a calcular, ao receber cada registro, cinco Sinais (distância até o PDV na Foto de fachada e no encerramento, salto impossível, Visita curta, envio com atraso e Visita duplicada) e a pôr a Visita na lista "a revisar" com o tipo, o valor medido, o limite da época e a referência usada. O Promotor nunca é bloqueado, a nota, a Cobertura e o Ranking não mudam, e ele nunca vê nenhum Sinal. Supervisor (Regiões dele) e Admin veem a Visita na Revisão existente, com os Sinais e valores no detalhe, e podem filtrar por motivo. Para a distância, a leitura de localização da Foto de fachada passa a ser guardada com precisão e instante (hoje só há posição de início e fim). Os limites são constantes do sistema: 1 km descontada a precisão; 200 km/h com pelo menos 10 km líquidos; 30% da mediana do PDV com piso de 1 min (ou 3 min com menos de 5 Visitas); 48 h de atraso. Leitura ruim (precisão pior que 500 m, leitura com mais de 2 min ou sem posição) e PDV sem coordenada só registram o dado.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Visita com Foto de fachada a mais de 1 km do PDV (já descontada a precisão) entra "a revisar" com o motivo de distância e mostra o valor medido, o limite e a referência usada; a 900 m ou com precisão que cubra a diferença não dispara e o valor fica no detalhe.
- [ ] O encerramento da Visita gera um Sinal de distância separado do da Foto de fachada.
- [ ] Leitura com precisão pior que 500 m, leitura com mais de 2 min ou ausente (permissão negada) nunca dispara; o detalhe mostra "leitura sem precisão". PDV sem coordenada não dispara e apenas registra.
- [ ] Duas posições boas do mesmo Promotor no mesmo dia local com velocidade implícita acima de 200 km/h e pelo menos 10 km líquidos disparam o salto impossível na Visita posterior; as leituras de início e fim da Jornada entram na comparação; leituras com precisão pior que 500 m não entram.
- [ ] Visita completa abaixo de 30% da mediana do PDV (com piso de 1 min), ou abaixo de 3 min quando o PDV tem menos de 5 Visitas de histórico, dispara Visita curta; Visita incompleta nunca dispara e não existe Sinal de Visita longa.
- [ ] Recebimento mais de 48 h depois do instante corrigido do fato dispara envio com atraso.
- [ ] A segunda Visita completa do mesmo Promotor, PDV e dia local (recusada pelo banco) marca a primeira Visita com "duplicada", motivo só do Admin; a cópia continua guardada para o Admin.
- [ ] Há no máximo um Sinal por tipo por Visita, com o pior valor; reenviar o mesmo registro não duplica nem recalcula; mudar a coordenada do PDV depois não reescreve Sinal antigo.
- [ ] Nenhum Sinal bloqueia a ação, muda nota, Cobertura ou Ranking, nem aparece em qualquer resposta de API para o Promotor.
- [ ] Os motivos já existentes (fora da Rota, incompleta sem fachada, encerrada pelo sistema) continuam funcionando; a lista filtra por motivo e o Supervisor só vê as Regiões dele; motivos só do Admin (duplicada) não aparecem para o Supervisor.
- [ ] Testes pelo seam da API (relógio fixado) cobrem cada Sinal, o caso "não dispara", o isolamento entre Empresas e o escopo de Supervisor; limites e conversões geográficas têm testes de lógica pura.
