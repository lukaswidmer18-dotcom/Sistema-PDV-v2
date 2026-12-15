# Controle de PDV

Gestão da execução no ponto de venda: o escritório planeja onde os promotores vão, os promotores executam e registram as visitas, e a gestão mede a qualidade dessa execução.

## Organização e pessoas

**Empresa**:
Unidade de negócio do grupo (ex.: Bello, Levo, Pluma) dona dos seus PDVs, Produtos, Checklists, Promotores, Rotas, Visitas e relatórios. Nada é compartilhado entre Empresas.
_Avoid_: Cliente, tenant, marca

**Cliente do Primor**:
Organização que contrata o Primor e pode reunir uma ou mais Empresas. Cada Empresa pertence a um Cliente do Primor.
_Avoid_: Cliente sem contexto, tenant

**Master da plataforma**:
Pessoa da equipe Primor que administra Clientes, Empresas, cobranças manuais e contas da equipe. Pode acessar a operação de uma Empresa por uma sessão de suporte temporária e auditada; não é um perfil operacional da Empresa.
_Avoid_: Diretoria, super admin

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
Representante comercial que pede Degustações pelo link da Empresa, sem login nem cadastro; informa só o próprio nome.
_Avoid_: Solicitante, requerente

**Aparelho**:
Celular, na prática uma instalação do app, em que um usuário está autorizado a entrar; cada usuário tem um só por vez. Reinstalar o app, limpar os dados ou trocar de navegador conta como Aparelho novo.
_Avoid_: Dispositivo, device, celular

**Liberação de Aparelho**:
Autorização do Admin para que um usuário passe a usar um Aparelho novo no lugar do anterior.
_Avoid_: Desbloqueio, troca de device

**Termo de ciência**:
Texto de cada Empresa, com versão, que o usuário aceita antes de o app ler a localização, dizendo o que é coletado, para quê, por quanto tempo, quem vê e onde fica. É ciência, não consentimento.
_Avoid_: Termo de consentimento

**Senha provisória**:
Senha aleatória que o sistema gera quando o Admin cria o usuário ou redefine a senha. Aparece uma só vez para o Admin, vale 7 dias e uma única entrada, e só serve para o usuário criar a senha verdadeira.
_Avoid_: Senha padrão, senha inicial

## Planejamento

**PDV**:
Ponto de venda (loja do varejo) onde a Empresa quer presença dos seus produtos. A mesma loja física atendida por duas Empresas são dois PDVs, cada um com seu Clifor.
_Avoid_: Loja, cliente, estabelecimento

**Clifor**:
Código do PDV no sistema comercial da Empresa.
_Avoid_: Código do cliente

**Importação**:
Carga de cadastros (Regiões, Produtos, PDVs, Produtos por PDV, Promotores ou Rotas) por planilha, que o Admin confere antes de gravar. Cada importação é um lote, que o Admin pode desfazer por 7 dias enquanto for o último lote daquele cadastro.
_Avoid_: Upload, migração, sincronização

**Classe**:
Letra A, B ou C que o Admin dá a um PDV para dizer a importância dele. Define a Frequência de visita.
_Avoid_: Curva ABC, prioridade

**Rota**:
Lista ordenada de PDVs que um Promotor deve visitar em uma data, montada pelo Admin à mão ou criada pela Repetição. O Promotor segue a ordem; iniciar outro PDV exige justificativa e a Visita fica "a revisar". A ordem não pesa na Cobertura nem na Nota.
_Avoid_: Roteiro, agenda, itinerário

**Revisão da Rota**:
Cada versão de uma Rota, criada a cada edição do Admin. O Promotor é julgado pela revisão que o app dele recebeu.

**Repetição**:
Grade de um a quatro semanas, de segunda a domingo, que o Admin monta para um Promotor e que o sistema usa para criar as Rotas dos dias seguintes. A Rota que o Admin edita à mão deixa de seguir a Repetição.
_Avoid_: Rota padrão, Rota modelo, recorrência

**Dia sem Rota**:
Data em que um Promotor, ou todos os de uma Região, não têm Rota por folga, férias ou feriado. Marcado pelo Admin; não pesa na Cobertura.
_Avoid_: Folga (é um dos motivos, não o termo)

**Frequência de visita**:
Intervalo máximo, em dias, entre Visitas completas de um PDV, definido pela Classe dele.
_Avoid_: Periodicidade, cadência

**PDV em atraso**:
PDV que passou do intervalo da Frequência de visita sem receber Visita completa.

## Execução

**Jornada**:
Período do dia em que o Promotor declara estar em campo, do início ao fim declarados no app. Não é registro de ponto: o sistema não calcula horas nem saldo.
_Avoid_: Expediente, turno, ponto

**Almoço**:
Intervalo que o Promotor declara no app, só com o horário de saída e o de retorno, nas Empresas que ligaram essa opção. Não é registro de ponto.
_Avoid_: Ponto

**Leitura de localização**:
Posição do Promotor, com a precisão do aparelho, colhida só em quatro momentos: início da Jornada, Foto de fachada, encerramento da Visita pelo Promotor e fim da Jornada. Não existe rastro contínuo.
_Avoid_: Rastreamento, rastro

**Visita**:
Presença de um Promotor em um PDV, do início ao encerramento, com tudo o que foi registrado nela.
_Avoid_: Atendimento, check-in

**Visita fora da rota**:
Visita a um PDV que não estava na Rota do Promotor naquela data.

**Visita fora de ordem**:
Visita a um PDV que estava na Rota do Promotor, mas não era o próximo da ordem. Pede justificativa ao iniciar e fica "a revisar".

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
Registro de que um Produto do PDV está sem unidades na gôndola, indicado pelo Promotor, com uma observação de texto livre opcional para a etapa toda. Não registra quantidades.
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
Ordem dos Promotores de uma Empresa em um período, pela combinação da média das notas de Execução Perfeita com a Cobertura. O Promotor vê só a própria posição. Há também o Ranking de Regiões de uma Empresa, com a mesma conta, que é o que a Diretoria lê.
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

**Dossiê da Visita**:
Documento em PDF de uma Visita para quem precisa decidir sobre ela: fotos, Sinais com o valor medido e a referência usada, diagrama da posição e trilha de revisão. Gerado pelo Admin ou pelo Supervisor; não é documento assinado nem tem carimbo de tempo. É o que o sistema entrega; confirmar uma fraude e agir sobre o Promotor é decisão de gestão, fora dele.
_Avoid_: Prova, laudo, relatório da Visita

## Degustação

**Degustação**:
Ação promocional em um PDV, pedida por um Vendedor e aprovada ou reprovada pelo Admin. Fica pendente, aprovada, reprovada ou cancelada. Não é Visita nem entra na Rota, na Cobertura ou no Ranking.

**Código de acompanhamento**:
Código entregue ao Vendedor ao pedir uma Degustação, que permite consultar só aquele pedido (o cancelamento pelo Código ainda não existe). Tem 20 letras e números aleatórios, em grupos de cinco (sem 0, 1, I e O). Não expira nem se recupera: se for perdido, só o Admin acha o pedido.
