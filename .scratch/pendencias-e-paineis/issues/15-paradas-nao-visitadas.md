# 15: Parada sem Visita aparece como "Não visitada" na tela Visitas

**What to build:** a tela Visitas do painel passa a listar as paradas de Rota já encerradas em que não houve Visita. O filtro "Não visitada" existia e vinha sempre vazio, porque nada grava essa situação.

**Blocked by:** None (can start immediately).

**Status:** implementado em 27/12/2026; o dono do produto testou na máquina local e disse que ficou bom

- [x] Admin e Supervisor (só a Região dele) veem a parada sem Visita como "Não visitada", com Promotor, PDV e dia da Rota.
- [x] Só entra parada de dia já encerrado (03:00 locais do dia seguinte), pela mesma Rota que a Cobertura usa. Hoje, futuro, Rota apagada e Dia sem Rota ficam de fora.
- [x] Parada com Visita em andamento, concluída ou incompleta não repete como "Não visitada". Visita anulada não conta.
- [x] A coluna Motivo mostra a Justificativa e a situação dela, ou "Sem justificativa". Parada com Justificativa aprovada continua listada: o PDV não foi visitado, embora saia da Cobertura.
- [x] Os filtros de período (dia da Rota), Promotor e PDV valem para essas linhas; os demais filtros de Situação não as trazem.
- [x] A paginação conta Visitas e paradas juntas.

Nada é gravado: a linha é calculada na leitura, sem migration. O Resumo, a tela Rotas e o app do Promotor não mudam.

Fora deste ticket: justificar ou decidir a Justificativa por esta tela, e exportar a lista.

## Notas da implementação

- A tela pede `missedStops=1` em `GET /api/visits`; sem isso a resposta é a de antes (o Resumo não muda).
- As Visitas do dia da parada são buscadas em três consultas separadas (vínculo com a parada, data local, data do início das antigas), para cada uma usar índice.
- Com a lista de Visitas cheia, só são lidas as paradas a partir do dia da última Visita lida. O histórico inteiro é percorrido quando o filtro deixa menos Visitas que a página, como em Situação "Não visitada".
- Limite conhecido: as Visitas são lidas pela hora de início e intercaladas pela data local. Com Regiões em fusos diferentes e Visitas perto da meia-noite, uma linha poderia repetir ou faltar na virada de página.
