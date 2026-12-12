# Especificação técnica: Visita completa

Status: implementação em andamento. Jornada online, vínculo da Visita à Jornada, cache do pacote e conclusão simples estão integrados. Captura de fotos, Validade, Ruptura, Pesquisa de preço, Checklist e sincronização continuam pendentes.

## Objetivo

Completar a Visita do Promotor no PWA, com funcionamento offline e validação no servidor. Uma Visita completa exige Foto de fachada, Validade ou “Não encontrei produtos”, Caixas abertas e Checklist obrigatório. Ruptura e Pesquisa de preço são opcionais.

Esta especificação cobre a primeira fatia do fluxo de campo. Não cobre Jornada, Revisão do Supervisor, Justificativas, nota, relatórios, integração comercial nem deploy de produção.

## Estado atual

- `src/index.ts` permite iniciar e encerrar Jornada online. A Jornada guarda Região, fuso e data local; iniciar outra no mesmo dia é recusado.
- `POST /visits` exige Jornada aberta e PDV ativo da Região da Jornada. A Visita guarda `journey_id`, `local_date` e `time_zone`.
- A Visita ainda conclui pelo fluxo simples de caixas e “Não encontrei produtos”. Captura de Foto de fachada, Validade, Ruptura, Pesquisa de preço e Checklist não está integrada.
- A Visita atual não guarda revisão de Rota, versão de Checklist, instante do aparelho ou estado de sincronização.
- `db/migrations/0005_field_operations.sql` define estados `IN_PROGRESS`, `COMPLETED`, `INCOMPLETE` e `NOT_ATTENDED`; não há trilha de correção nem estado de anulação.
- O app atual não implementa o PWA offline-first decidido nos tickets 06, 08 e 29.
- A migração `db/migrations/0007_visit_foundation.sql` adiciona Regiões, Jornadas, versões de Checklist, eventos idempotentes e tabelas de captura da Visita.
- `src/visit-domain.ts` contém validação de calendário/fuso, início, coordenadas, foto, Validade, Ruptura, preço, Checklist, conclusão e motivo de Visita incompleta. A API já usa coordenadas, Checklist e conclusão; os demais validadores aguardam os endpoints de captura.
- `PATCH /visits/:id/finish` ainda usa conclusão simples até a versão de Checklist ser fixada na Visita. O modo estrito já está no código, mas o PWA ainda não grava os eventos necessários.
- `PATCH /visits/:id/incomplete` guarda motivo e localização opcional; se a Visita v2 não tem Foto de fachada, grava sinal privado para Admin e Supervisor.
- A Jornada agora pede aceite explícito do aviso de localização, registra coordenadas opcionais de início/fim e tenta atualizar a última posição a cada 30 segundos enquanto aberta. A conclusão da Visita também pode registrar coordenada final. O aviso não substitui o texto aprovado pelo Jurídico: os tickets 16 e 19 continuam abertos, então não usar localização de Promotores reais até registrar a decisão e o texto aprovados. Termo de Ciência versionado e vínculo do Aparelho continuam pendentes.
- As migrações e validadores ainda não foram aplicados ao D1. O fluxo antigo não preenche as tabelas novas, portanto ainda não alcança a validação estrita de conclusão.

## Regras fixas

- A Visita começa apenas com Jornada aberta e há no máximo uma em andamento por Promotor.
- Só uma Visita completa por Promotor, PDV e dia local do PDV. A restrição deve valer no banco, inclusive para envios concorrentes e sincronização atrasada.
- O Promotor escolhe PDVs da própria Região. Visita fora da Rota exige motivo e nasce “a revisar”.
- Foto de fachada é a primeira etapa. As outras etapas ficam bloqueadas até seu registro local. Depois, as etapas podem ser preenchidas em qualquer ordem.
- Checklist guarda versão por Visita. Itens obrigatórios bloqueiam conclusão; opcionais não.
- Validade aceita uma ou mais entradas, ou “Não encontrei produtos”; as opções são mutuamente exclusivas.
- Validade exige Produto associado ao PDV, quantidade inteira positiva e vencimento real.
- Caixas abertas é inteiro maior ou igual a zero e obrigatório para concluir.
- Ruptura é uma lista de Produtos vinculados ao PDV, com observação opcional de até 500 caracteres. Não tem quantidades.
- Pesquisa de preço guarda preço observado e concorrente opcional. O preço sugerido nunca chega ao PWA.
- “Não consegui concluir” encerra como incompleta com motivo. Preserva respostas e fotos já registradas; não exige Checklist, Validade ou Caixas abertas.
- Encerrada, a Visita fica imutável para Promotor e Supervisor. Correções do Admin terão fluxo próprio, trilha e nunca alterarão fotos, horários ou localização.
- Foto é registro de fila primeiro e bytes depois. A fila usa UUID idempotente, ordem de criação e envio único por vez. Recusa de um registro não trava os seguintes.

## Modelo de dados alvo

Evoluir o esquema por migrações aditivas, sem alterar migrações já aplicadas.

- `visits`: acrescentar identificador idempotente do cliente, revisão da Rota, versão do Checklist, instante informado pelo aparelho, fuso da Região, tipo de conclusão e motivo de incompleta. Manter `company_id` derivado da sessão.
- `visit_events`: registros imutáveis com UUID, Visita, sequência, tipo, instante do aparelho, versão do formato, payload validado, estado de envio e dados de assinatura do Aparelho. Tipos iniciais: início, resposta de Checklist, Validade, Ruptura, Pesquisa de preço, registro de foto, encerramento, incompleta e remoção.
- Tabelas filhas normalizadas para itens de Validade, Produtos em Ruptura, Pesquisa de preço e respostas do Checklist. Cada linha deve pertencer à Empresa da sessão e à Visita correspondente.
- `checklist_versions` e `checklist_items`: versões publicadas são imutáveis; edição cria nova versão. A Visita fixa a versão ao começar.
- `visit_photos`: metadados e chave privada do objeto R2 separados dos bytes. Estados: aguardando bytes, recebida, expirada ou rejeitada. A foto nunca pode ser substituída por uma alteração administrativa.
- Índices e chaves estrangeiras devem impedir referências cruzadas entre Visita, PDV, Produto, Rota e Checklist. A migração deve preservar dados fictícios existentes.

## API

Todos os caminhos exigem sessão, exceto saúde pública. A Empresa é sempre obtida da sessão; nunca do corpo ou da query.

- `GET /field/package`: entrega pacote do Promotor autenticado: Rotas de dois dias atrás até amanhã, estado explícito de dia sem Rota, PDVs da Região, Produtos associados, Checklist vigente, motivos e Visitas dos últimos sete dias. Exclui preço sugerido.
- `POST /visits`: cria Visita em andamento idempotente. Valida Promotor, Jornada, PDV ativo, Região, Rota baixada e existência de outra Visita ativa. Persiste o contexto/revisão usado pelo aparelho.
- `POST /visit-events/batch`: aceita lote limitado de eventos, valida Empresa, Aparelho, UUID, sequência e referências; grava o lote com `DB.batch()`. Reenvio do mesmo UUID retorna o resultado original.
- `POST /visits/:id/finish`: encerra como completa somente após validar todos os requisitos no servidor.
- `POST /visits/:id/incomplete`: encerra como incompleta com motivo obrigatório, preservando os eventos recebidos.
- `PUT /visit-photos/:id`: recebe bytes JPEG em requisição separada, valida tipo, tamanho máximo de 1,5 MB e checksum antes de gravar no R2 privado.
- Resposta por evento: aceito, já recebido, recusado com código e explicação curta. Erros de um evento não descartam o restante do lote.
- Fotos ausentes após sete dias e visitas encerradas pelo sistema são encaminhadas à fila de Revisão do Admin; implementação fica em tarefa separada.

No estado atual, criação de Jornada, pacote, eventos e upload ainda estão pendentes. O encerramento estrito só vale para Visitas que já tenham os campos v2 preenchidos. A implementação da criação deve exigir, antes de abrir a Jornada, o termo vigente e a Liberação do Aparelho, conforme tickets 11, 15 e 29.

## PWA e armazenamento local

- IndexedDB guarda pacote, Visitas, eventos, miniaturas e fila. Toda ação gera UUID no aparelho antes de atualizar a interface.
- Foto: lado maior de 1600 px, JPEG qualidade 0,75, alvo de 250–500 KB; marca d’água gravada nos pixels finais e miniatura criada no aparelho.
- Solicitar `navigator.storage.persist()` e exibir o resultado sem bloquear o uso.
- Enviar ao abrir o app, ao voltar a rede e sob ação “Enviar agora”; uma requisição por vez. Dados leves antes dos bytes de foto.
- Reenvio nunca duplica evento. Remoção antes do envio apaga o evento pendente; remoção depois do envio cria evento de remoção.
- Fila acima de 150 MB mostra aviso; acima de 300 MB bloqueia início de nova Visita. Encerrar Jornada continua permitido com pendências.
- Pacote vence após dois dias. Sem rede, permite Jornada somente se pacote válido incluir a Rota ou o estado de dia sem Rota. Visita em andamento não é interrompida quando o pacote vence.
- A UI mostra estados e recusas em “Envios”; nunca descarta fila ao sair, atualizar ou trocar de tela.

## Telas do Promotor

- Aba Rota: “Agora”, PDVs de hoje, estado da Rota e ação “Visita fora da Rota”. Sem Rota, essa ação lista PDVs da Região do pacote.
- Tela Visita em andamento ocupa a tela, sem navegação inferior. Abre uma central de etapas: Foto de fachada primeiro; depois Validade, Caixas abertas, Ruptura, Preço e Checklist.
- Cada etapa abre tela própria e retorna à central. O contador considera só etapas obrigatórias.
- “Encerrar visita” fica desabilitado até concluir requisitos e lista o que falta em texto. “Não consegui concluir” fica sempre disponível.
- Câmera negada mostra instruções e opção de tentar novamente ou encerrar incompleta. Nunca oferece galeria.
- Na confirmação de visita fora da Rota ou incompleta sem Foto de fachada, informar de modo neutro que Supervisor e Admin verão a Visita.
- Localização é lida na Foto de fachada e no encerramento feito pelo Promotor. Coordenada só entra na marca d’água da Foto de fachada. Falta de permissão não bloqueia.

## Sequência de implementação

1. **Contrato e esquema:** migrações para versões de Checklist, eventos idempotentes, dados das etapas e fotos; documentar códigos de recusa.
2. **Validação de domínio:** extrair regras puras de início, conclusão e incompleta; cobrir datas por fuso da Região, versões de pacote e restrição de Visita completa única.
3. **API online:** pacote, início, eventos, conclusão, incompleta e upload privado. Aplicar validações de autorização e isolamento em cada referência.
4. **PWA local:** IndexedDB, pacote, fila e sincronização; preservar eventos e fotos entre reinícios e atualizações.
5. **Fluxo de tela:** central e formulários das etapas, câmera ao vivo e estados de envio.
6. **Revisão e nota:** integrar sinais, recálculo, comentários e anulação em tarefas próprias, depois do fluxo básico de Visita.

## Critérios de aceite

- Promotor sem Jornada não inicia Visita; outro Promotor não vê nem altera seus dados.
- Cliente não consegue criar evento, Produto ou foto para Empresa diferente da sessão.
- Repetir uma requisição com mesmo UUID não duplica dados nem arquivos.
- Encerramento completo falha se qualquer requisito obrigatório faltar, tanto online quanto ao sincronizar.
- Validade inválida, Produto não associado, quantidade fracionária, vencimento inválido e segunda Visita completa são recusados com motivo legível.
- Visita iniciada fora da Rota usa a revisão baixada, pede motivo e não aumenta Cobertura.
- Encerramento incompleto conserva o que já foi salvo e não recebe nota nem Cobertura.
- PWA reabre com Visita, eventos e fotos pendentes intactos; rede intermitente não duplica nem perde a fila.
- Fotos ficam privadas no R2; o banco mantém registro mesmo antes dos bytes chegarem.
- Tela da Pesquisa de preço não recebe nem exibe preço sugerido.

## Migração, índices e reversão

- A migração `0007_visit_foundation.sql` é aditiva e mantém os dados atuais. Registros legados podem ter Região e data local nulas; a nova API deve exigir os campos necessários para novas Jornadas e Visitas.
- Os índices cobrem leituras por Empresa e data, fila de eventos por Visita e estado de upload das fotos. A restrição parcial garante uma Visita completa por Promotor, PDV e data local; anulação libera nova conclusão.
- A migração é forward-only: não remover tabelas ou colunas automaticamente depois de escrita. Corrigir falhas com outra migração aditiva. Em produção, restauração de dados usa Time Travel conforme ticket 26; não se reverte apenas o código quando o esquema novo já recebeu dados.
- Consultas analíticas e planos de execução ficam para os endpoints do painel; esta migração atende às leituras transacionais do fluxo da Visita.

## Portas antes de produção

- Completar testes reais de câmera e fila no iPhone e Android pelo ticket 17; o teste em iPhone antigo continua pendente.
- Resolver jurídico e residência/transferência internacional de dados pelos tickets 16 e 19.
- Abrir e configurar ambiente e domínio definitivo pelo ticket 18. O Worker atual é apenas protótipo.
- Não usar dados reais antes de homologação com Empresas e cadastros fictícios.
- Seguir ticket 26: testes de isolamento, sessão, idempotência, regras de Visita e fotos precisam bloquear a promoção.
