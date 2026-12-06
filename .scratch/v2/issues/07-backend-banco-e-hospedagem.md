# Backend, banco e hospedagem

Type: grilling
Status: claimed
Map: ../map.md

## Question

Qual a arquitetura do servidor da v2: linguagem e framework, banco (PostgreSQL continua?), onde ficam as fotos (privadas, com link temporário), e onde hospedar (serverless como na Vercel, contêiner gerenciado ou servidor próprio)? Dimensionar por estimativa da v2 (número de Promotores e Empresas, Visitas por dia, fotos por Visita), já que não há migração de dados da v1; considerar o custo mensal aceitável e quem mantém a infraestrutura.

Insumo do ticket resolvido "Modelo de separação por Empresa": isolamento lógico (um banco só, Empresa em toda tabela, filtro obrigatório); decidir aqui como impor (aplicação ou regra no banco) e a rotina técnica que cria Empresa e primeiro Admin.

Restrição do dono do produto (06/12/2026): hospedagem, deploy e "todo o resto" na Cloudflare. A pergunta de hospedagem deixa de ser "qual fornecedor" e vira "como montar a stack dentro da Cloudflare" (Workers, banco, R2, DNS, CI/CD). A pesquisa foi reorientada para isso.

## Progresso (não é a resposta final)

Rodada 1, confirmada pelo dono do produto em 06/12/2026 ("concordo com tudo"):

1. Dimensionamento: 3 Empresas, 60 Promotores, 8 Visitas por Promotor por dia útil, 10 fotos de ~500 KB por Visita, 22 dias úteis por mês (~53 GB novos por mês, ~630 GB em 12 meses); calcular também o cenário com o dobro.
2. Conta Cloudflare no nome do Grupo, dono é o dono do produto, cobrança em dólar paga pelo Grupo, sem aprovação da TI. Ainda não confirmado que existe cartão ou forma de pagamento do Grupo em dólar; tratar como pendência de quem abre a conta.
3. Teto de custo de R$ 500 por mês de infraestrutura na fase 1 (Workers, banco, fotos).
4. Domínio próprio e dedicado, definitivo desde o dia 1 (trocar o domínio derruba as instalações do PWA e exige Liberação para todos os Promotores). Registrado no Registro.br com o DNS na Cloudflare. Nada de `workers.dev` em produção nem de subdomínio de domínio corporativo; a pesquisa confere se essas duas restrições são reais.
5. Fotos privadas no R2, vistas por link temporário gerado só para quem tem direito (Empresa e Região), tipo do arquivo validado pelo conteúdo, guardadas por 12 meses (depois, classe fria ou apagadas). Prazo legal de guarda vai para o jurídico (ticket "Validar o enquadramento dos Promotores").
6. Back-end em TypeScript nos Workers, no mesmo repositório do app e do painel, com validação por schema em todo corpo de requisição, regra de negócio em camada de serviço e erro assíncrono tratado. Empresa nova nasce por um comando técnico (sem tela de super-admin) que cria a Empresa, o primeiro Admin e a Diretoria, com senha provisória trocada no primeiro acesso, e registra cada execução.

Falta decidir (rodada 2, depois da pesquisa): D1 ou PostgreSQL externo via Hyperdrive; como impor o isolamento por Empresa (uma coluna com camada de acesso obrigatória ou um banco por Empresa; D1 não tem Row Level Security); o que fazer se a Cloudflare não tiver região no Brasil (LGPD, art. 33); framework e acesso a dados; ambientes e entrega.
