# Relatórios e painéis do Admin, do Supervisor e da Diretoria

Type: grilling
Status: open
Map: ../map.md

## Question

Quais telas de indicadores, exportações (Excel/PDF) e filtros a v2 precisa ter para o Admin, o Supervisor e a Diretoria, e o que cada um lê no painel em vez de no app? Inclui como a Diretoria lê a nota e o Ranking de todas as Empresas.

Saiu do mapa como névoa ("Relatórios e painéis") quando as duas dependências fecharam: perfis (ticket 05) e nota de Execução Perfeita (ticket 12).

Insumo do ticket resolvido "Nota de Execução Perfeita" (07/12/2026): a nota é por Visita completa, com valor por Pilar; a de PDV, Promotor, Região ou Empresa é a média simples das Visitas do período (padrão: mês corrente). O Ranking dos Promotores usa Nota média e Cobertura. O Supervisor já vê, nas Regiões dele: nota de cada Visita com Pilares e itens que não pontuaram, notas médias por Promotor, PDV e Região, o Ranking completo e as Justificativas pendentes. O Promotor vê só o que é dele. Falta decidir aqui o que a Diretoria lê da nota e se vê o Ranking por nome, e como um relatório de período se comporta quando os pesos mudaram dentro do período (a nota de cada Visita guarda a configuração da época e a média mistura configurações; ver `docs/adr/0005-nota-por-visita-com-configuracao-versionada.md`).

Insumo do ticket resolvido "Backend, banco e hospedagem": cada Empresa tem seu banco, então a Diretoria lê somando os bancos no código (sem junção em SQL entre Empresas); exportações grandes pesam no limite de CPU do Worker.

Insumo do ticket resolvido "Modelo de sincronização offline": o Admin precisa de uma visão de pendências por Promotor (itens a enviar e último contato) e do registro de recusas da Empresa, que guarda cópia do que o servidor recusou.

Insumo do ticket resolvido "Fluxo da Visita na v2": o Admin tem lista de revisão (Visitas encerradas pelo sistema ou por ele à força), Visita fora da rota e incompleta sem Foto de fachada nascem sinalizadas, e a anulação e a correção deixam trilha.

Insumo do ticket resolvido "Antifraude: sinais e consequências" (07/12/2026): o painel precisa de (1) a lista "a revisar", única, com filtro por motivo e por Região (Supervisor nas Regiões dele, Admin na Empresa), com os sinais de distância do mesmo PDV agrupados numa linha; (2) o detalhe da Visita com mapa, Foto de fachada, sinais com valor medido e referência usada, e a trilha de revisão; (3) o indicador de reincidência por Promotor nos últimos 30 dias (Visitas com sinal por tipo, parte fechada como "sem problema", suspeitas e anuladas, com destaque acima de 3 suspeitas e para leitura de localização ruim recorrente); (4) a lista de PDVs sem coordenada e a dos PDVs com referência aprendida longe do cadastro; (5) "suspeita" como filtro nos relatórios; (6) o relatório de calibração dos limites por Empresa (distribuição dos valores medidos e parte fechada como "sem problema" por tipo de sinal); (7) a exportação do dossiê da Visita. Falta decidir aqui em quais telas e para quais perfis.
