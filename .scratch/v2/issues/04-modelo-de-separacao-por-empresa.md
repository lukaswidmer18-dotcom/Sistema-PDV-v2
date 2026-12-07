# Modelo de separação por Empresa

Type: grilling
Status: resolved
Map: ../map.md

## Question

Como funciona exatamente a separação por Empresa? Um Promotor pode atender mais de uma Empresa (inclusive na mesma Rota/dia)? Um mesmo PDV pode pertencer a mais de uma Empresa, e nesse caso a Visita é uma só ou uma por Empresa? Produtos e Checklist são por Empresa? Existe alguém que enxerga todas as Empresas juntas (ex.: diretoria do grupo)?

## Answer

Resolvido em conversa com o dono do produto em 06/12/2026.

1. **Nada é compartilhado entre Empresas.** Promotor, PDV, Produto, Checklist, Rota e Visita pertencem a uma só Empresa.
2. **Mesma loja física em duas Empresas são dois PDVs independentes**, cada um com seu Clifor (o Clifor já é, por definição, o código do PDV no sistema comercial de cada Empresa). Toda Visita é de uma só Empresa, com Checklist e nota de Execução Perfeita só dela.
3. **Todo usuário (Admin, Supervisor, Promotor) pertence a uma só Empresa.** Quem atua em duas tem dois cadastros e dois logins. Como o login não pede a Empresa, o identificador de login é único em todo o sistema.
4. **Promotor que muda de Empresa:** o cadastro antigo é desativado e guarda o histórico; na outra Empresa nasce um cadastro novo, com histórico vazio. Nada atravessa Empresas.
5. **Existe uma visão do grupo, só leitura,** sobre todas as Empresas (painéis e relatórios), sem editar nem criar usuários. Nome do perfil e permissões exatas: ticket "Perfis e permissões".
6. **Empresa nova e primeiro Admin são criados fora do app** (dono do produto ou TI do grupo, por rotina técnica, sem tela e sem perfil novo). O Admin cria os demais usuários da própria Empresa.
7. **Isolamento lógico:** um banco só, toda tabela com a Empresa e filtro obrigatório em toda consulta; nenhuma Empresa exige banco separado. Como impor (aplicação ou regra no banco): ticket "Backend, banco e hospedagem". **Revisado em 06/12/2026 por esse ticket:** com a Cloudflare (o D1 não tem regra no banco por linha), o isolamento passou a ser um banco por Empresa mais um banco de controle (ADR 0004). As regras 1 a 6 não mudam.

Fica para outros tickets: qual Empresa recebe o pedido do Vendedor no portal de Degustação (Portal de Degustação v2) e pesos da Execução Perfeita por Empresa (Nota de Execução Perfeita).
