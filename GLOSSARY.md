# Controle de PDV

Gestão da execução no ponto de venda: o escritório planeja onde os promotores vão, os promotores executam e registram as visitas, e a gestão mede a qualidade dessa execução.

## Organização e pessoas

**Empresa**:
Unidade de negócio do grupo (ex.: Bello, Levo, Pluma) dona dos seus PDVs, Produtos, Checklists, Promotores, Rotas, Visitas e relatórios. Nada é compartilhado entre Empresas.
_Avoid_: Cliente, tenant, marca

**Admin**:
Usuário do escritório que configura e acompanha toda a operação de uma Empresa.
_Avoid_: Backoffice, gestor

**Supervisor**:
Gestor regional que acompanha e avalia somente os Promotores das Regiões sob sua responsabilidade.
_Avoid_: Coordenador, líder

**Região**:
Divisão da Empresa em áreas de atuação sem sobreposição, às quais pertencem PDVs e Promotores; tem no máximo um Supervisor e um fuso horário, que define o dia local de tudo o que acontece nela.
_Avoid_: Território, praça, área, equipe

**Diretoria**:
Perfil do grupo, sem Empresa própria, que apenas consulta painéis e relatórios de todas as Empresas.
_Avoid_: Visão do grupo, super admin

**Promotor**:
Funcionário de campo de uma única Empresa, que executa as Visitas aos PDVs dela.
_Avoid_: Repositor, merchandiser, vendedor

**Vendedor**:
Representante comercial que pede Degustações pelo portal, sem login no sistema.
_Avoid_: Solicitante, requerente

**Aparelho**:
Celular, na prática uma instalação do app, em que um usuário está autorizado a entrar; cada usuário tem um só por vez. Reinstalar o app, limpar os dados ou trocar de navegador conta como Aparelho novo.
_Avoid_: Dispositivo, device, celular

**Liberação de Aparelho**:
Autorização do Admin para que um usuário passe a usar um Aparelho novo no lugar do anterior.
_Avoid_: Desbloqueio, troca de device

## Planejamento

**PDV**:
Ponto de venda (loja do varejo) onde a Empresa quer presença dos seus produtos. A mesma loja física atendida por duas Empresas são dois PDVs, cada um com seu Clifor.
_Avoid_: Loja, cliente, estabelecimento

**Clifor**:
Código do PDV no sistema comercial da Empresa.
_Avoid_: Código do cliente

**Rota**:
Lista ordenada de PDVs que um Promotor deve visitar em uma data.
_Avoid_: Roteiro, agenda, itinerário

**Frequência de visita**:
Com que regularidade um PDV deve receber Visitas, definida pela importância dele.
_Avoid_: Periodicidade, cadência

## Execução

**Jornada**:
Período de trabalho do Promotor em um dia, do início ao fim declarados no app.
_Avoid_: Expediente, turno

**Visita**:
Presença de um Promotor em um PDV, do início ao encerramento, com tudo o que foi registrado nela.
_Avoid_: Atendimento, check-in

**Visita fora da rota**:
Visita a um PDV que não estava na Rota do Promotor naquela data.

**Visita incompleta**:
Visita encerrada sem cumprir o que a Empresa exige: pelo Promotor, com motivo (loja fechada, sem acesso), pelo sistema quando esquecida em aberto, ou pelo Admin à força. Não conta como visitada; a Visita que cumpre tudo é a completa.
_Avoid_: Visita cancelada, Visita abandonada

**Justificativa**:
Explicação do Promotor para um PDV da Rota que não recebeu Visita completa, aprovada ou reprovada pelo Supervisor ou pelo Admin.

**Visita anulada**:
Visita encerrada que o Admin, com motivo, tirou das notas e relatórios sem apagá-la.
_Avoid_: Visita excluída, Visita removida

**Checklist**:
Sequência ordenada de perguntas e fotos, configurada pelo Admin da Empresa, que o Promotor cumpre em toda Visita, depois da Foto de fachada.
_Avoid_: Formulário, questionário

**Foto de fachada**:
Primeiro registro de toda Visita, fixo e fora do Checklist, que comprova a presença do Promotor no PDV e libera o resto da Visita.

**Validade**:
Registro da data de vencimento e quantidade de um Produto encontrado no PDV.

**Ruptura**:
Registro das quantidades de um Produto na gôndola, no depósito e separadas para troca.
_Avoid_: Falta, estoque

**Pesquisa de preço**:
Registro do preço de um Produto no PDV, opcionalmente comparado ao de um concorrente.

**Preço sugerido**:
Preço de venda ao consumidor que a Empresa espera ver no PDV para um Produto, cadastrado pelo Admin. Só o Produto que o tem entra na pontuação de Preço.

**Caixas abertas**:
Quantidade de caixas de produto que o Promotor abriu para abastecer o PDV na Visita.

## Medição

**Execução Perfeita**:
Nota de 0 a 100 da qualidade da execução em uma Visita completa, composta por Pilares ponderados. A de um PDV, Promotor, Região ou Empresa em um período é a média das Visitas completas.
_Avoid_: Perfect Store, score da loja

**Pilar**:
Dimensão avaliada na Execução Perfeita. Três são do sistema (Disponibilidade, Validade e Preço); os demais o Admin da Empresa cria a partir do Checklist (ex.: espaço na gôndola, ponto extra).

**Cobertura**:
Proporção das entradas de Rota já encerradas de um Promotor que tiveram Visita completa, sem contar as com Justificativa aprovada. Visita fora da rota não a aumenta.
_Avoid_: Aderência à rota

**Ranking**:
Ordem dos Promotores de uma Empresa em um período, pela combinação da média das notas de Execução Perfeita com a Cobertura. O Promotor vê só a própria posição.
_Avoid_: Placar, leaderboard

## Antifraude

**Sinal**:
Indício automático, calculado pelo servidor, de que algo numa Visita merece um olhar humano (ex.: foto longe do PDV, Visita curta demais, foto repetida). Nunca impede o registro nem muda a nota.

**A revisar**:
Estado da Visita que tem ao menos um Sinal, ou que nasceu sinalizada (fora da rota, incompleta sem Foto de fachada, encerrada pelo sistema ou pelo Admin), à espera de Supervisor ou Admin. Não é acusação, e o Promotor não a vê. A revisão termina em "sem problema", "suspeita" ou anulação.
_Avoid_: Sinalizada

**Suspeita**:
Veredito do Supervisor ou do Admin, depois de olhar uma Visita a revisar, de que há indício real de fraude. O sistema nunca a atribui.

**Posição de referência**:
Ponto que o sistema usa como o lugar do PDV para medir a distância de uma Visita. Começa igual à coordenada do cadastro e se ajusta com as Visitas confirmadas; a coordenada que o Admin cadastrou nunca é sobrescrita por ela.

## Degustação

**Degustação**:
Ação promocional em um PDV, pedida por um Vendedor e aprovada ou reprovada pelo Admin.

**Código de acompanhamento**:
Código entregue ao Vendedor ao pedir uma Degustação, que permite consultar só aquele pedido.
