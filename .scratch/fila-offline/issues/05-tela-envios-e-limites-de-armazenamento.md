# 05: Tela "Envios" e limites de armazenamento

**What to build:** O Promotor passa a ver, no app, o que ainda não chegou ao servidor e por quê. O chip "N a enviar" do cabeçalho abre a tela "Envios", que lista cada item com o ícone do estado (relógio, nuvem, check, alerta), o último envio às hh:mm, o motivo da recusa em português e os botões "Enviar agora" e dispensar aviso. A Visita só aparece como enviada quando tudo, inclusive as fotos, está confirmado. O armazenamento da fila é vigiado: aviso aos 150 MB a enviar e bloqueio de nova Visita aos 300 MB, com a explicação do que fazer. Quem vê o efeito: o Promotor offline por vários dias vê o aviso de espaço crescer e, com internet, vê a fila diminuir.

**Blocked by:** 02 (Envio FIFO idempotente, com recusa que não trava a fila)

**Status:** implementado na branch `feat/fila-tela-envios-e-limites` (ainda sem PR). Tela "Envios" (`PendingSheet`) com ícone, texto e motivo por item, "Enviar agora", "Dispensar aviso" e último envio; coluna "Envio" no Histórico; limites de 150 e 300 MB em `src/queue-status.ts`; aviso ao encerrar a Jornada com pendência. Detalhes no runbook `docs/runbooks/promotor-offline.md`. O registro confirmado sai da fila, então a lista só mostra o que falta; "enviando" é mostrado enquanto um ciclo roda (a fila não grava esse estado). Falta a prova em navegador e aparelho reais, e medir os limites (ticket 17).

- [x] O chip "N a enviar" abre a tela "Envios"; sem pendência, a tela mostra o último envio e "tudo enviado".
- [x] Cada item mostra o estado (salvo no aparelho, enviando, confirmado, recusado), um texto curto do que é ("Validade · Leite 1 L") e, se recusado, o motivo em português.
- [x] O Promotor dispensa um aviso de recusa depois de lido; a cópia no servidor continua com o Admin.
- [x] "Enviar agora" dispara um ciclo de envio imediato, desabilitado enquanto um ciclo já está rodando.
- [x] A Visita no Histórico só aparece como "enviada" quando todos os registros e as fotos estão confirmados; antes disso mostra "N itens a enviar" e, para foto atrasada, "N fotos a chegar".
- [x] Aos 150 MB a enviar o app mostra um aviso; aos 300 MB bloqueia iniciar nova Visita com a explicação, e continua enviando e registrando na Visita em andamento.
- [x] O tamanho da fila é calculado a partir do que está guardado de fato (bytes de foto e registros), não de estimativa fixa.
- [x] Ao encerrar a Jornada com pendência, o app diz quantos itens e pede para abrir com internet; não exige fila vazia.
- [x] A tela funciona offline e não depende de chamada ao servidor para listar a fila.
- [x] Testes de lógica pura: soma dos bytes, limites de 150 e 300 MB, estado agregado da Visita ("enviada", "N itens a enviar", "N fotos a chegar") e o texto de cada estado; os limites são constantes únicas, fáceis de ajustar depois do ticket 17 (decisões em .scratch/v2/issues).
