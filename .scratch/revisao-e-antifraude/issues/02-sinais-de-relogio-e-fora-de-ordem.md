# 02: Sinais de relógio do aparelho e de registro fora de ordem

**What to build:** quando a sincronização offline entrega registros com instante bruto do aparelho, o servidor compara com o instante corrigido pelo relógio dele e com o de recebimento, e marca a Visita "a revisar" em três situações: relógio divergente (instante bruto e corrigido diferem em mais de 5 min), instante no futuro (instante corrigido mais de 2 min depois do recebimento) e registro fora de ordem (anterior à Foto de fachada ou sem fachada). O servidor continua gravando tudo e nunca recusa por Sinal; o Promotor não vê nada. O Supervisor e o Admin veem os três motivos com o valor medido e o limite da época; vários registros com o mesmo problema viram um Sinal por tipo por Visita, com o pior valor.

**Blocked by:** fila-offline/06 e 01 (neste mesmo diretório `revisao-e-antifraude/01`).

**Status:** ready-for-agent

- [ ] Registro com instante bruto 6 min distante do corrigido marca a Visita com "relógio divergente" e mostra os dois instantes e a diferença; com 4 min não dispara.
- [ ] Registro cujo instante corrigido cai mais de 2 min depois do recebimento marca a Visita com "instante no futuro".
- [ ] Registro anterior à Foto de fachada da Visita, ou Visita com registros e sem Foto de fachada, marca "fora de ordem"; o servidor aceita e grava o registro mesmo assim.
- [ ] Dez registros com relógio errado na mesma Visita geram um Sinal por tipo, com o pior valor medido.
- [ ] O Sinal guarda o limite da época; os três instantes (bruto, corrigido e de recebimento) em UTC ficam visíveis no detalhe para Admin e Supervisor da Região.
- [ ] Nada disso muda nota, Cobertura ou Ranking nem aparece na API do Promotor; o Promotor não é bloqueado e a fila não trava.
- [ ] Visita que estava "a revisar" por outro motivo apenas acumula o Sinal; os motivos novos respeitam a audiência (Supervisor e Admin).
- [ ] Testes pelo seam da API cobrem os três Sinais com e sem disparo, a gravação mesmo com Sinal e o isolamento entre Empresas; contas de tempo têm testes de lógica pura.
