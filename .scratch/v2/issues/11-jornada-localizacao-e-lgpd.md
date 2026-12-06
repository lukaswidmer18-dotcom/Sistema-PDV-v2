# Jornada, localização e LGPD

Type: grilling
Status: open
Blocked by: 02
Map: ../map.md

## Question

O que inicia e encerra a Jornada no app? Em quais momentos a localização é registrada durante a Jornada (já decidido: só momentos-chave, sem rastro contínuo; falta fechar a lista), por quanto tempo fica guardada, quem pode ver o trajeto, e como o Promotor dá ciência (termo no primeiro acesso)? O registro de almoço continua, à luz da pesquisa sobre o intervalo sem REP-P?

Insumos: `docs/research/2026-12-almoco-sem-rep-p.md` (ticket resolvido "Intervalo de almoço no app sem REP-P") e o ticket "Validar o enquadramento dos Promotores com jurídico e RH" (não bloqueia; o que depender dele fica registrado como pendência).

Insumo do ticket resolvido "Perfis e permissões": Supervisor (nas Regiões dele) e Admin (na Empresa) são os perfis que enxergam dados dos Promotores; a Diretoria é só de leitura em painéis e relatórios. Decidir aqui quem vê o trajeto de localização.

Insumo do ticket resolvido "Stack do PWA do Promotor" (06/12/2026): o app é um PWA e **não faz rastro contínuo em segundo plano** (a posição só chega com o app visível, nos dois sistemas). Ficou decidido que a localização é registrada só nos momentos-chave, com o app aberto: início e fim da Jornada, Foto de fachada e encerramento da Visita, com a precisão (`accuracy`) gravada junto; Wake Lock mantém a tela ligada durante a Visita. Falta fechar aqui: a lista exata de momentos (inclui saída e retorno do almoço?), por quanto tempo fica guardada, quem vê, o termo de ciência e o destino do registro de almoço. Fatos na seção 1 de `docs/research/2026-12-capacidades-do-pwa.md`.