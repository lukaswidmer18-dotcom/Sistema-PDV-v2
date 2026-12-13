# 06: Relatório de calibração e reincidência do Promotor

**What to build:** duas visões só de leitura, sem nenhuma consequência automática. (1) Relatório de calibração por Empresa, só do Admin: para cada tipo de Sinal, a distribuição dos valores medidos e a parte que a revisão fechou como "sem problema", para o dono do produto saber se um limite está apertado demais e trocá-lo por versão do sistema, nunca por tela. (2) Indicador de reincidência por Promotor para o Supervisor (Regiões dele) e o Admin: nos últimos 30 dias, Visitas com Sinal por tipo, parte fechada como "sem problema", suspeitas e anuladas; destaque quando passa de 3 suspeitas; e destaque "pode ser problema do aparelho" quando metade ou mais das últimas 10 Visitas tiveram leitura sem precisão. Nada vai ao Promotor, nada muda na nota, no Ranking nem no acesso.

**Blocked by:** `revisao-e-antifraude/05`.

**Status:** ready-for-agent

- [ ] O relatório de calibração lista cada tipo de Sinal com o número de ocorrências, a distribuição dos valores medidos (por faixas) e a parte fechada como "sem problema"; é só do Admin da Empresa, Supervisor e Diretoria recebem recusa.
- [ ] O relatório mostra o limite que valia na época de cada Sinal, para o histórico ser lido com o limite certo.
- [ ] O indicador de reincidência traz, por Promotor, os Sinais dos últimos 30 dias por tipo, a parte "sem problema", as suspeitas e as anuladas; a janela de 30 dias é calculada pelo dia local.
- [ ] Passar de 3 suspeitas em 30 dias mostra o destaque; 3 ou menos não mostra.
- [ ] Metade ou mais das últimas 10 Visitas com leitura sem precisão mostra "pode ser problema do aparelho" e não é contado como Sinal de fraude.
- [ ] O Supervisor só vê Promotores das Regiões dele; o Promotor e a Diretoria não recebem esses dados em nenhuma resposta.
- [ ] Nada neste ticket altera nota, Cobertura, Ranking, acesso nem cria aviso ao Promotor; não existe tela para mudar limites.
- [ ] Testes pelo seam da API cobrem os cálculos de janela, o destaque nos limites exatos, o escopo por perfil e o isolamento entre Empresas.
