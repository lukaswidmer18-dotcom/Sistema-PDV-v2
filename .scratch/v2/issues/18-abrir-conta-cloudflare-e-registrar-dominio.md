# Abrir a conta Cloudflare e registrar o domínio

Type: task
Status: open
Map: ../map.md

## Question

O ticket "Backend, banco e hospedagem" decidiu que a v2 roda na Cloudflare, numa conta no nome do Grupo, com domínio próprio e definitivo. Nada disso existe ainda. Fazer, na ordem:

1. Abrir a conta Cloudflare no nome do Grupo Pluma, com e-mail do Grupo e verificação em duas etapas. O dono é o dono do produto.
2. Cadastrar a forma de pagamento. A cobrança é em dólar; **não está confirmado** que o Grupo tem cartão ou outra forma de pagamento em dólar. Se não tiver, registrar aqui o que a TI ou o financeiro disseram.
3. Assinar o Workers Paid (US$ 5 por mês).
4. Escolher o nome do domínio e registrar no Registro.br. O nome é definitivo: o PWA instalado fica preso ao endereço `app.<domínio>`, e trocar o domínio derruba as instalações e exige Liberação de todos os Promotores.
5. Delegar o DNS do domínio à Cloudflare (servidores de nome da zona) e confirmar que a zona está ativa.
6. Criar um token de API da Cloudflare com as permissões mínimas para o comando que cria Empresa e para o deploy, e guardá-lo fora do repositório.

HITL: o dono do produto faz, porque envolve cartão e dados do Grupo; o Claude pode montar o passo a passo na tela da Cloudflare e do Registro.br. Não bloqueia nenhuma decisão do mapa nem o protótipo (que usa `workers.dev`); bloqueia o primeiro deploy real.

Ao resolver, registrar: o domínio escolhido, a data, se a zona ficou ativa, a forma de pagamento usada (sem número de cartão) e onde o token foi guardado (sem o token).

Insumo do ticket resolvido "Portal de Degustação v2" (07/12/2026): o portal público usa o **Cloudflare Turnstile** (envio e consulta por Código), que exige um widget na conta com o domínio `painel.<domínio>`, uma chave pública e um segredo por ambiente (homologação e produção). Criar o widget entra neste passo a passo depois do item 5; antes disso o desenvolvimento usa as chaves de teste da própria Cloudflare. Guardar o segredo fora do repositório, como o token do item 6.

Insumo do ticket "Identidade visual e padrões de tela" (08/12/2026): o dono do produto escolheu o nome **Primor**. Em 08/12/2026, no RDAP do Registro.br, `primor.app.br` estava livre e `primor.com.br` ocupado. Antes de registrar, conferir o INPI (busca manual) e decidir a forma do endereço: com `.app.br`, `app.primor.app.br` e `painel.primor.app.br` repetem o "app"; avaliar outra terminação disponível. Se o INPI apontar conflito, o ticket de identidade reabre o nome (alternativas já testadas em `.app.br`: Estive, Campeiro, Tropeiro).
