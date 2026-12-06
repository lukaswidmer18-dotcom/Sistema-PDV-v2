# Jornada, localização e LGPD

Type: grilling
Status: open
Blocked by: 02
Map: ../map.md

## Question

O que inicia e encerra a Jornada no app? Com que frequência a localização é coletada durante a Jornada, por quanto tempo fica guardada, quem pode ver o trajeto, e como o Promotor dá ciência (termo no primeiro acesso)? O registro de almoço continua, à luz da pesquisa sobre o intervalo sem REP-P?

Insumos: `docs/research/2026-12-almoco-sem-rep-p.md` (ticket resolvido "Intervalo de almoço no app sem REP-P") e o ticket "Validar o enquadramento dos Promotores com jurídico e RH" (não bloqueia; o que depender dele fica registrado como pendência).

Insumo do ticket resolvido "Perfis e permissões": Supervisor (nas Regiões dele) e Admin (na Empresa) são os perfis que enxergam dados dos Promotores; a Diretoria é só de leitura em painéis e relatórios. Decidir aqui quem vê o trajeto de localização.

Insumo da decisão PWA (06/12/2026): o app é um PWA, e PWA não coleta localização em segundo plano (a posição só vem com o app aberto e a tela ligada). A pergunta "com que frequência a localização é coletada durante a Jornada" passa a ser "a v2 precisa de rastro contínuo, ou basta localização nos momentos-chave (início da Jornada, Foto de fachada, encerramento da Visita)?". Ver `docs/research/2026-12-capacidades-do-pwa.md` quando pronta.
