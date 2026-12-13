# 09: Dossiê em PDF da Visita

**What to build:** no detalhe da Visita, Admin e Supervisor (este nas Regiões dele) têm o botão "Gerar dossiê", que abre uma folha própria para imprimir ou salvar em PDF pelo navegador, sem nenhum PDF gerado no servidor. O dossiê traz: cabeçalho (Empresa, PDV, Promotor, Região, data), início e encerramento, Foto de fachada com a marca d'água, fotos do Checklist, o diagrama da posição lida e da posição de referência do PDV (em SVG, sem mapa de terceiro), sinais com valor medido e limite quando existirem, nota com Pilares e o que não pontuou, e a trilha de revisão e correções do Admin. Rodapé "gerado por fulano em dd/mm/aaaa hh:mm". Não é documento assinado nem tem carimbo de tempo. Visita anulada também gera dossiê, marcado "Anulada". Depois de 12 meses o dossiê sai com "foto e coordenada apagadas aos 12 meses". Gerar o dossiê é ver a posição individual: grava uma linha no registro de acesso (uma por pessoa, Visita e dia), que a Auditoria mostra. O Promotor e a Diretoria não geram.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] O Admin gera o dossiê de uma Visita completa com todos os blocos descritos; a folha imprime corretamente e não carrega recurso de terceiro (sem tiles).
- [ ] O Supervisor gera o dossiê de Visita das Regiões dele e recebe recusa para Visita de outra Região.
- [ ] Gerar o dossiê grava uma única linha de registro de acesso por pessoa, Visita e dia, mesmo se gerado várias vezes no mesmo dia.
- [ ] A Visita anulada gera dossiê com a marca "Anulada" e o motivo; a Visita com mais de 12 meses sai com a nota "foto e coordenada apagadas aos 12 meses" no lugar delas.
- [ ] O rodapé traz quem gerou e quando, e a folha deixa claro que não é documento assinado.
- [ ] O Promotor e a Diretoria não veem o botão nem conseguem chamar o endpoint de dados do dossiê.
- [ ] O dossiê nunca mostra o preço sugerido nem motivos de "a revisar" que são só do Admin quando gerado pelo Supervisor.
- [ ] Teste de API: Admin da Empresa A não obtém dados do dossiê de Visita da Empresa B.
