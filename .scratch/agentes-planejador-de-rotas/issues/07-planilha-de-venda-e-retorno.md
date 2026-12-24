# 07: Planilha de venda por PDV e retorno financeiro

**What to build:** O Admin carrega uma planilha de venda por PDV, no mesmo padrão das planilhas de importação existentes, e o Planejador passa a cruzar distância, Frequência e venda para medir o retorno do PDV, além da Classe. A integração automática com o sistema comercial continua no ticket 27. Spec: `agentes-planejador-de-rotas`; ticket 32, decisão 9.

**Blocked by:** 03; e a definição do layout da planilha (período, valor, chave do PDV).

**Status:** needs-info (layout da planilha ainda não definido)

- [ ] Layout definido e registrado no ticket 32: período, valor, chave do PDV (CLIFOR, como na importação de PDVs), regra para PDV desconhecido e linha repetida.
- [ ] Importação com validação por linha, relatório de erros e desfazer, no padrão das importações existentes; só `admin`; isolada por Empresa.
- [ ] O retorno por PDV passa a combinar venda no período, km de chegada e Visitas; enquanto um PDV não tiver venda, continua "pela Classe".
- [ ] O agente nunca mistura retorno financeiro com horas, salário ou custo de pessoal (ADR 0007).
- [ ] Testes: planilha válida, com erro, repetida, PDV desconhecido, isolamento entre Empresas, retorno com e sem venda.
