# 08: Geocodificação do endereço do PDV depois de salvar ou importar

**What to build:** O PDV salvo ou importado sem coordenada ganha latitude e longitude a partir do endereço, uma única vez, em fila de 1 pedido por segundo, com o andamento visível. Hoje a importação só avisa que o PDV novo fica sem coordenada e o Admin digita latitude e longitude. O pino arrastado e o "lat, lng" colado continuam como saída manual sempre aberta. Spec: `rotas-nota-e-importacao`, seção "Geocodificação"; ticket 23, item 7.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Ao salvar um PDV sem coordenada, ou ao gravar uma importação de PDVs, os PDVs sem coordenada entram numa fila; cada um é geocodificado uma vez, no máximo 1 pedido por segundo ao serviço externo.
- [ ] A coordenada obtida é gravada no PDV e vale como cache: PDV que já tem coordenada (informada ou obtida) nunca entra na fila nem é regeocodificado sozinho.
- [ ] Cada PDV mostra o estado da geocodificação (pendente, encontrada, não encontrada, falhou); a tela mostra o andamento e o que falta, e o Admin pode tentar de novo um PDV "não encontrado" ou "falhou".
- [ ] Quando o endereço não é encontrado, o Admin usa o pino arrastado ou cola "latitude, longitude"; a planilha de PDVs continua aceitando endereço ou latitude e longitude.
- [ ] Só o endereço do PDV sai para o serviço externo, nunca dado de Promotor; o pedido leva um User-Agent que identifica o sistema sem dado pessoal; o serviço (URL e User-Agent) é configuração, trocável sem mudar código.
- [ ] O aviso da importação sobre "PDV novo fica sem coordenada" é atualizado para refletir a geocodificação.
- [ ] Falha do serviço externo (indisponível, limite, resposta ruim) não impede salvar o PDV nem a importação; fica registrada sem dado pessoal e o PDV continua pendente ou "falhou".
- [ ] O mecanismo de execução da fila é documentado no runbook da carga por planilha, com a restrição de que a rotina agendada só existe na homologação.
- [ ] Só o Admin dispara e vê a geocodificação; Supervisor lê a coordenada na Região dele; Admin de outra Empresa recebe "não encontrado".
- [ ] Testes pela API, com o serviço externo simulado, cobrem fila de 1 por segundo, cache, estados por PDV, PDV com coordenada fora da fila, falha do serviço e endereço não encontrado.
