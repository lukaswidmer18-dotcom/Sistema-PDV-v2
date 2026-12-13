# 03: Foto repetida e foto não recebida

**What to build:** o servidor marca "a revisar" a Visita posterior quando uma foto tem o mesmo checksum de outra foto da mesma Empresa (sem janela de tempo), e marca a Visita quando uma foto registrada não chegou em 7 dias. No detalhe das duas Visitas, o Admin e o Supervisor veem "mesma foto da Visita X", mesmo que só a posterior ganhe o Sinal. Reenviar a mesma foto pelo mesmo registro (mesmo UUID, retry da fila) nunca conta como repetida. "Foto não recebida" é motivo só do Admin. Um Sinal tardio (por exemplo foto que chega dias depois e repete outra) devolve a Visita a "a revisar" quando ela já estava em "sem problema" e só acrescenta o Sinal quando estava em "suspeita" (a regra completa de reabertura é validada pelo ticket 04).

**Blocked by:** `revisao-e-antifraude/01` e `infra-e-entrega/06`.

**Status:** ready-for-agent

- [ ] Duas Visitas da mesma Empresa com fotos de mesmo checksum: a posterior (instante corrigido) ganha "foto repetida" com o valor da Visita de origem; a anterior não ganha Sinal mas o detalhe mostra "mesma foto da Visita X" nas duas.
- [ ] A comparação vale para qualquer foto, de qualquer Visita da Empresa, sem janela de tempo, e nunca atravessa Empresas.
- [ ] Reenvio da mesma foto pelo mesmo registro e a mesma foto repetida dentro da mesma Visita pelo mesmo UUID não geram Sinal.
- [ ] Foto registrada e não recebida em 7 dias marca a Visita com "foto não recebida", visível só ao Admin; o registro e a foto esperada continuam guardados.
- [ ] O avaliador roda ao receber a foto e na rotina agendada para a verificação dos 7 dias; cada avaliação acontece uma vez por foto e por Sinal.
- [ ] O Promotor nunca vê o Sinal e não é bloqueado nem tem a nota alterada.
- [ ] Testes pelo seam da API cobrem: repetida entre Visitas, mesma Visita com mesmo UUID, isolamento entre Empresas, audiência Admin do motivo "foto não recebida" e o avanço do relógio para 7 dias.
