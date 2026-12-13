# 07: PDF da Degustação passa da D1 para o R2 privado

**What to build:** o PDF dos pedidos ao PDV que o Vendedor anexa à Degustação (obrigatório, até 5 MB) hoje é guardado em partes de ~700 KB em base64 na D1 da Empresa (ADR 0008). Esta fatia leva os bytes para o R2 privado, na mesma linha do que a fatia das fotos faz. Para o Vendedor e o Admin nada muda: o envio público continua idempotente e protegido por Turnstile, o Admin abre o PDF só com sessão, e pode excluir o PDF de um pedido já decidido sem perder a decisão. Muda o armazenamento: o registro do pedido (nome do arquivo, tamanho, SHA-256) continua na D1, os bytes vão para o R2.

Inclui migrar os PDFs que já existem e retirar as partes da D1 ao final. Revisa a ADR 0008.

**Blocked by:** 06 (Fotos da Visita passam da D1 para o R2 privado), que habilita o R2 e fixa o contrato de armazenamento.

**Status:** ready-for-agent

- [ ] O envio público grava o pedido na D1 e os bytes no R2; se a gravação do R2 falhar, o pedido não fica "sem anexo": o envio é recusado ou refeito de forma consistente, e o reenvio com o mesmo identificador devolve o mesmo código sem duplicar objeto
- [ ] Tamanho (até 5 MB), tipo PDF, ausência de JavaScript embutido e SHA-256 continuam conferidos antes de gravar, e na leitura o tamanho e o checksum são conferidos de novo
- [ ] O Admin da Empresa baixa o PDF só com sessão, com `private, no-store`; Supervisor lê o pedido, mas a regra de quem baixa o PDF continua a mesma de hoje; Admin de outra Empresa recebe "não encontrado"
- [ ] "Excluir PDF" num pedido decidido apaga o objeto do R2, grava `pdf_purged_at` e mantém o pedido e a decisão; pedido pendente nunca perde o PDF
- [ ] A rotina de retenção da Degustação (12 meses, só pedidos decididos) apaga o objeto do R2 em vez das partes da D1; a regra de contagem segue a decisão registrada no ticket 02
- [ ] Migração dos PDFs existentes: reúne as partes, confere tamanho e SHA-256, grava no R2, e só então marca como migrado; reexecutável; PDF com checksum divergente fica listado e não é descartado
- [ ] Os testes de armazenamento e API da Degustação existentes passam contra a implementação em R2, com duas Empresas, e a migração de "contrair" que retira as partes da D1 só roda 30 dias depois
- [ ] A ADR 0008 e o runbook da Degustação registram a revisão, inclusive o que acontece se o R2 estiver indisponível
