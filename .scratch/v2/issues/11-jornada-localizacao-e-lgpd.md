# Jornada, localização e LGPD

Type: grilling
Status: claimed
Blocked by: 02
Map: ../map.md

## Question

O que inicia e encerra a Jornada no app? Em quais momentos a localização é registrada durante a Jornada (já decidido: só momentos-chave, sem rastro contínuo; falta fechar a lista), por quanto tempo fica guardada, quem pode ver o trajeto, e como o Promotor dá ciência (termo no primeiro acesso)? O registro de almoço continua, à luz da pesquisa sobre o intervalo sem REP-P?

Insumos: `docs/research/2026-12-almoco-sem-rep-p.md` (ticket resolvido "Intervalo de almoço no app sem REP-P") e o ticket "Validar o enquadramento dos Promotores com jurídico e RH" (não bloqueia; o que depender dele fica registrado como pendência).

Insumo do ticket resolvido "Perfis e permissões": Supervisor (nas Regiões dele) e Admin (na Empresa) são os perfis que enxergam dados dos Promotores; a Diretoria é só de leitura em painéis e relatórios. Decidir aqui quem vê o trajeto de localização.

Insumo do ticket resolvido "Stack do PWA do Promotor" (06/12/2026): o app é um PWA e **não faz rastro contínuo em segundo plano** (a posição só chega com o app visível, nos dois sistemas). Ficou decidido que a localização é registrada só nos momentos-chave, com o app aberto: início e fim da Jornada, Foto de fachada e encerramento da Visita, com a precisão (`accuracy`) gravada junto; Wake Lock mantém a tela ligada durante a Visita. Falta fechar aqui: a lista exata de momentos (inclui saída e retorno do almoço?), por quanto tempo fica guardada, quem vê, o termo de ciência e o destino do registro de almoço. Fatos na seção 1 de `docs/research/2026-12-capacidades-do-pwa.md`.

Insumo do ticket resolvido "Backend, banco e hospedagem" (06/12/2026): os dados ficam no D1 e no R2, que não têm região no Brasil (decisão condicionada ao ticket "Validar com o jurídico o dado fora do Brasil"). Coordenadas ficam fora dos logs (que guardam só ids, rota, status e tempo, por 7 dias) e entram nas exportações semanais de backup, guardadas 90 dias. A retenção da localização decidida aqui precisa ser compatível com esses 90 dias de backup, ou o prazo do backup muda.

Insumo do ticket resolvido "Fluxo da Visita na v2" (06/12/2026): a Visita só começa com a Jornada aberta, e encerrar a Jornada exige encerrar antes a Visita em andamento (o Promotor encerra como completa ou incompleta). A Visita esquecida é encerrada pelo sistema na virada do dia, então a Jornada esquecida em aberto precisa de regra parecida, a decidir aqui. Na v1 era possível almoçar com Visita aberta e iniciar Visita durante o almoço, e a duração da Visita incluía o almoço; decidir aqui se isso continua. Os momentos de localização da Visita já definidos são o início, a Foto de fachada e o encerramento; falta decidir se a Visita incompleta encerrada pelo sistema ou pelo Admin grava localização (não deve, pois ninguém está com o app aberto).

Insumo do ticket resolvido "Modelo de sincronização offline" (06/12/2026): a Jornada pertence ao dia no fuso da Região (campo novo da Região, ticket 05). Encerrar a Jornada **não** exige fila vazia (offline em loja é comum); se houver pendência, o app avisa quantos itens e pede para abrir com internet. O instante de cada registro é o do aparelho corrigido pelo relógio do servidor, então início e fim da Jornada e localização seguem esse instante. A Visita esquecida é encerrada pelo sistema às 03:00 locais do dia seguinte; decidir aqui se a Jornada esquecida em aberto segue a mesma regra (seria coerente) e o que o Admin vê.

Insumo do ticket resolvido "Antifraude: sinais e consequências" (07/12/2026): (1) na v1 houve muito problema com "Promotor no local e GPS em outro lugar", então falso positivo pesa mais que fraude não detectada. Pedido ao ticket: o app colhe a leitura de localização da Foto de fachada e do encerramento nova, sem cache, esperando até cerca de 20 s pela melhor precisão, sem nunca travar o Promotor. (2) Leitura sem precisão (pior que 500 m, mais velha que 2 min no instante da foto, ou sem posição) só é registrada e nunca dispara sinal; decidir aqui se o app exige a permissão de localização para abrir a Jornada ou a Visita (o ticket 10 supõe que nada bloqueia, como no ticket 06). (3) Se a Jornada registrar posição no início e no fim, ela entra na comparação do sinal de salto impossível (acima de 200 km/h e 10 km líquidos). (4) Sinais e trilha de revisão ficam enquanto a Visita ficar; a retenção das coordenadas decidida aqui vale também para o valor medido guardado em cada sinal.