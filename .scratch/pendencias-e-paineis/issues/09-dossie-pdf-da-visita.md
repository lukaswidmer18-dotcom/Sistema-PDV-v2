# 09: Dossiê em PDF da Visita

**What to build:** no detalhe da Visita, Admin e Supervisor (este nas Regiões dele) têm o botão "Gerar dossiê", que abre uma folha própria para imprimir ou salvar em PDF pelo navegador, sem nenhum PDF gerado no servidor. O dossiê traz: cabeçalho (Empresa, PDV, Promotor, Região, data), início e encerramento, Foto de fachada com a marca d'água, fotos do Checklist, o diagrama da posição lida e da posição de referência do PDV (em SVG, sem mapa de terceiro), sinais com valor medido e limite quando existirem, nota com Pilares e o que não pontuou, e a trilha de revisão e correções do Admin. Rodapé "gerado por fulano em dd/mm/aaaa hh:mm". Não é documento assinado nem tem carimbo de tempo. Visita anulada também gera dossiê, marcado "Anulada". Depois de 12 meses o dossiê sai com "foto e coordenada apagadas aos 12 meses". Gerar o dossiê é ver a posição individual: grava uma linha no registro de acesso (uma por pessoa, Visita e dia), que a Auditoria mostra. O Promotor e a Diretoria não geram.

**Blocked by:** None (can start immediately).

**Status:** implementado em 28/12/2026; falta o aceite do dono do produto e a conferência da tela e da impressão no navegador

- [ ] O Admin gera o dossiê de uma Visita completa com todos os blocos descritos; a folha imprime corretamente e não carrega recurso de terceiro (sem tiles).
- [ ] O Supervisor gera o dossiê de Visita das Regiões dele e recebe recusa para Visita de outra Região.
- [ ] Gerar o dossiê grava uma única linha de registro de acesso por pessoa, Visita e dia, mesmo se gerado várias vezes no mesmo dia.
- [ ] A Visita anulada gera dossiê com a marca "Anulada" e o motivo; a Visita com mais de 12 meses sai com a nota "foto e coordenada apagadas aos 12 meses" no lugar delas.
- [ ] O rodapé traz quem gerou e quando, e a folha deixa claro que não é documento assinado.
- [ ] O Promotor e a Diretoria não veem o botão nem conseguem chamar o endpoint de dados do dossiê.
- [ ] O dossiê nunca mostra o preço sugerido nem motivos de "a revisar" que são só do Admin quando gerado pelo Supervisor.
- [ ] Teste de API: Admin da Empresa A não obtém dados do dossiê de Visita da Empresa B.

## Implementação (28/12/2026)

- Endpoint novo `GET /api/visits/:id/dossier` (Admin, e Supervisor na Região dele); fotos e nota vêm das rotas que já existiam. Sem migration.
- **Revisão do critério 3:** a linha de acesso segue a regra do detalhe da Visita (ticket 12): uma por pessoa, Promotor e dia. Duas Visitas do mesmo Promotor no mesmo dia dão uma linha só.
- **Posição para o Supervisor:** o dossiê entrega a posição a ele, como a spec pede; a tela de detalhe continua sem coordenada para o Supervisor (ticket 12).
- **Nome na tela (decisão do dono do produto, 28/12/2026):** o botão se chama "Exportar" e a folha, "Relatório da Visita". "Dossiê" fica só nos nomes internos e nesta ficha.
- **Marca d'água (decisão do dono do produto, 28/12/2026):** é o logotipo da empresa. O dossiê desenha o símbolo oficial da GALNAR no canto da Foto de fachada, na tela e na impressão. O arquivo guardado não muda: a captura continua sem gravar nada nos pixels (`src/photo-domain.ts`, `PHOTO_WATERMARK_VERSION = 1`).
- A referência do diagrama é a coordenada do cadastro do PDV: a Posição de referência ajustada pelas Visitas ainda não existe.
- Os Sinais com valor medido e limite ainda não existem (spec `revisao-e-antifraude`); o bloco entra quando existirem.
