# Backend, banco e hospedagem

Type: grilling
Status: open
Map: ../map.md

## Question

Qual a arquitetura do servidor da v2: linguagem e framework, banco (PostgreSQL continua?), onde ficam as fotos (privadas, com link temporário), e onde hospedar (serverless como na Vercel, contêiner gerenciado ou servidor próprio)? Dimensionar por estimativa da v2 (número de Promotores e Empresas, Visitas por dia, fotos por Visita), já que não há migração de dados da v1; considerar o custo mensal aceitável e quem mantém a infraestrutura.

Insumo do ticket resolvido "Modelo de separação por Empresa": isolamento lógico (um banco só, Empresa em toda tabela, filtro obrigatório); decidir aqui como impor (aplicação ou regra no banco) e a rotina técnica que cria Empresa e primeiro Admin.
