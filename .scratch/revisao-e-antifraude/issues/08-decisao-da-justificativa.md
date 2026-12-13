# 08: Aprovação ou recusa da Justificativa

**What to build:** o Supervisor da Região do Promotor ou o Admin vê as Justificativas pendentes no painel e as aprova ou reprova. O Supervisor decide só as das Regiões dele; o Admin decide todas e é quem decide as de Região sem Supervisor. A decisão grava quem decidiu, quando e a nota opcional, não muda depois de tomada e deixa trilha. O Promotor vê o novo estado no Histórico. Esta fatia entrega a API e a tela de Justificativas do painel (Admin e Supervisor); a aba equivalente no app do Supervisor e os avisos ficam com outras specs.

**Blocked by:** `revisao-e-antifraude/07`.

**Status:** ready-for-agent

- [ ] Admin e Supervisor listam Justificativas pendentes e decididas com Promotor, PDV, data da Rota, texto, motivo da Visita incompleta (se houver) e estado; filtro por Região e por estado.
- [ ] Supervisor só vê e decide Justificativas de Promotores das Regiões dele; tentar decidir fora delas é recusado com "não encontrado".
- [ ] Justificativa de Região sem Supervisor só é decidida pelo Admin; o Admin decide qualquer Justificativa da Empresa.
- [ ] A decisão (aprovar ou reprovar) grava autor, instante e nota opcional; decisão feita em sessão de suporte aparece como "Suporte Primor".
- [ ] Justificativa decidida é imutável: ninguém reabre, reescreve nem apaga; segunda decisão é recusada com conflito.
- [ ] Justificativa que ficou sem efeito (Visita completa chegou depois) aparece como tal e não pode mais ser decidida.
- [ ] O Promotor vê o estado novo no Histórico, sem ver quem decidiu nem a nota interna; outras Empresas e outros Promotores não acessam.
- [ ] Testes pelo seam da API cobrem escopo do Supervisor, Região sem Supervisor, decisão única, imutabilidade, Suporte Primor e isolamento entre Empresas.
