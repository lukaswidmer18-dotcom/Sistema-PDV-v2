# 09: Cobertura e Ranking tratam a Justificativa aprovada como neutra

**What to build:** a Cobertura passa a levar em conta a Justificativa: a entrada de Rota com Justificativa aprovada sai da conta (nem visitada, nem falta), e reprovada, pendente e sem Justificativa contam como não visitada; Visita completa que chega depois conta como visitada e deixa a Justificativa sem efeito; Visita anulada conta como não visitada, salvo Justificativa aprovada. A Justificativa não entra na nota por Visita nem vira componente do Ranking, que segue com Nota média 50 e Cobertura 50. O Promotor cujo único item é Justificativa aprovada fica "Sem posição" com o motivo. O efeito aparece em todos os lugares onde a Cobertura aparece: Desempenho (Admin e Supervisor), Ranking, cartão "Seu mês" e "PDVs não visitados" do Promotor, e os agregados da Diretoria por Região e Empresa. Aprovar depois faz a Cobertura subir; justificar nunca a piora.

**Blocked by:** `revisao-e-antifraude/08`.

**Status:** ready-for-agent

- [ ] Entrada de Rota fechada com Justificativa aprovada sai do denominador da Cobertura do Promotor; reprovada, pendente e sem Justificativa continuam contando como não visitada.
- [ ] Aprovar uma Justificativa pendente depois do fechamento aumenta a Cobertura e o Ranking correspondentes; reprovar não muda nada em relação ao estado pendente.
- [ ] Visita completa no PDV conta como visitada mesmo que haja Justificativa aprovada anterior; a Justificativa fica sem efeito.
- [ ] Visita anulada com Justificativa aprovada fica neutra; anulada sem Justificativa conta como não visitada.
- [ ] Promotor sem entrada fora da Justificativa aprovada, ou sem Rota fechada, fica "Sem posição" com o motivo, nunca 0 nem 100.
- [ ] A Cobertura de Região e de Empresa soma entradas (não faz média de médias) já com a Justificativa aprovada neutra; a Diretoria continua recebendo só agregados sem Promotor, Visita ou PDV.
- [ ] O "Seu mês" e o "PDVs não visitados" do Promotor deixam de listar entradas com Justificativa aprovada; o Promotor continua sem ver nome nem nota de colegas.
- [ ] A conta do Ranking (Nota média 50 e Cobertura 50, empate divide a posição) não muda; Sinal, "a revisar" e "suspeita" continuam sem efeito nos números.
- [ ] Testes pelo seam da API cobrem os casos acima com relógio fixado, os totais de Região e Empresa e as telas de Desempenho e "Seu mês"; os testes de Ranking e Cobertura existentes continuam verdes.
