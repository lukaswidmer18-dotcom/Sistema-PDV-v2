# 05: Almoço opcional por Empresa, desligado por padrão, só horário e sem GPS

**What to build:** o Promotor de uma Empresa com o Almoço ligado registra a saída e o retorno do almoço na aba Jornada; o sistema guarda só os dois instantes, sem coordenada e sem qualquer cálculo de horas. A opção nasce desligada em toda Empresa e só o dono do produto a liga, por comando técnico, depois da resposta do jurídico. O Admin vê o Almoço como fato do dia e pode comentar com trilha, sem editar. Construído e testado com a opção desligada e ligada; ligar numa Empresa real é decisão do dono do produto.

**Blocked by:** 01 (Termo de ciência versionado por Empresa e aceite antes de qualquer leitura de localização) e ticket 16 (enquadramento dos Promotores com jurídico e RH, decisões em .scratch/v2/issues) apenas para ligar a opção numa Empresa real, não para construir.

**Status:** ready-for-agent

- [ ] Toda Empresa nasce com Almoço desligado; só o Master liga e desliga, e o Admin não vê o controle. Com a opção desligada o app não mostra "Almoço" e a API recusa os registros.
- [ ] Com a opção ligada e Jornada aberta, o Promotor registra saída e depois retorno; o servidor grava o instante corrigido e nenhuma coordenada, bateria ou outra medida.
- [ ] Sair para o almoço com Visita em andamento é recusado; iniciar Visita nova com o Almoço aberto é recusado até o retorno.
- [ ] Por suposição registrada para confirmação: um Almoço por Jornada; encerrar a Jornada com Almoço aberto é recusado até o retorno; a Jornada encerrada pelo sistema deixa o Almoço sem retorno, sem inventar horário.
- [ ] Nenhuma tela, relatório ou exportação soma, compara ou alerta sobre horas ou saldo; o nome na tela é "Almoço", nunca "ponto".
- [ ] Ninguém edita os instantes; o Admin da Empresa pode adicionar um comentário com trilha (quem e quando) ao Almoço, e Supervisor e Diretoria só leem conforme os perfis atuais.
- [ ] O detalhe da Jornada no painel mostra o Almoço como fato do dia (saída e retorno) para Admin e Supervisor da Região; isolamento entre Empresas preservado.
- [ ] Testes de API cobrem: desligado por padrão, só o Master liga, registro de saída e retorno, regras com Visita, ausência de coordenada gravada, comentário com trilha, isolamento entre Empresas.
