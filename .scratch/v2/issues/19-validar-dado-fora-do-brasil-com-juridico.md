# Validar com o jurídico o dado fora do Brasil

Type: task
Status: open
Map: ../map.md

## Question

O ticket "Backend, banco e hospedagem" decidiu a Cloudflare, cujo D1 (banco) e R2 (fotos) não têm região no Brasil: os dados dos Promotores, incluindo localização e fotos, ficam fora do país (EUA). A pesquisa `docs/research/2026-12-infra-backend-e-hospedagem.md` (seção da LGPD) leu os arts. 3, 5 XV, 33 a 36 e 42 da lei e não achou obrigação de guardar dado no Brasil, mas parte do fim do texto da lei não foi lida, e a leitura é de quem não é advogado. Levar ao jurídico do Grupo Pluma:

- Guardar dado de Promotor em servidor nos EUA é transferência internacional de dados? Qual base do art. 33 da LGPD o Grupo usaria?
- O contrato (DPA) da Cloudflare cita as cláusulas da UE, do Reino Unido e da Suíça e o DPF dos EUA, não a LGPD. A Cloudflare oferece as cláusulas-padrão da Resolução ANPD 19/2024, que devem ser adotadas sem alteração? O jurídico aceita o contrato como está?
- Plano de incidente: o prazo de 3 dias úteis para comunicar à ANPD e aos titulares, e quem no Grupo avisa e como a Cloudflare avisa o Grupo.
- Prazos de guarda: fotos (12 meses, depois apagadas), backups com dado pessoal (90 dias), logs (7 dias, sem dado pessoal) e coordenadas de localização. Esses prazos servem, ou o jurídico pede outros? (A guarda legal de dados de jornada é do ticket "Validar o enquadramento dos Promotores com jurídico e RH".)
- Precisa de aviso ou termo de ciência ao Promotor sobre o local do armazenamento? (Cruza com o termo do ticket "Jornada, localização e LGPD".)

HITL: o dono do produto leva as perguntas ao jurídico e registra as respostas, de preferência junto com o ticket "Validar o enquadramento dos Promotores com jurídico e RH".

Efeito no mapa: se o jurídico aceitar, nada muda. **Se exigir dado no Brasil, o ticket "Backend, banco e hospedagem" reabre**: a stack passa a Postgres em sa-east-1 (Neon, Supabase, AWS ou Azure) via Hyperdrive, com fotos no S3 (R$ 310 a 1.250 por mês na estimativa, podendo passar do teto de R$ 500), o ADR 0004 é substituído e o desenho de um banco por Empresa é revisto. Não bloqueia o protótipo nem o planejamento; **bloqueia colocar dado real de Promotor em produção**.

Insumo do ticket resolvido "Jornada, localização e LGPD" (07/12/2026): (1) as coordenadas do Promotor (leituras da Jornada e da Visita, a do pedido de Liberação de Aparelho e a guardada em cada Sinal) são apagadas aos 12 meses, o mesmo prazo da foto; a coordenada impressa na Foto de fachada some com a foto; a Visita, a precisão, a distância em metros e a velocidade ficam. (2) O backup de 90 dias não muda: a coordenada vencida sai dos backups em até 90 dias depois, então a vida máxima dela é 12 meses mais 90 dias. (3) O registro de acesso aos mapas (quem abriu a posição de quem, sem coordenada) fica 12 meses. (4) O termo de ciência, um por Empresa, precisa dizer onde os dados ficam; o texto é do jurídico. O jurídico confirma esses prazos ou pede outros?

Insumo do ticket resolvido "Portal de Degustação v2" (07/12/2026): o portal público do Vendedor (sem login) guarda dado de pessoa que não é Promotor. (1) O **nome do Vendedor** e o **PDF anexo** do pedido são apagados **12 meses depois da data da Degustação**; o pedido, a decisão e o PDV ficam, e o backup de 90 dias não muda (a vida máxima é 12 meses mais 90 dias). O jurídico confirma o prazo ou pede outro? (2) O formulário traz um **aviso de privacidade de uma linha, sem aceite**, com texto cadastrado por Empresa pelo dono do produto; basta, ou a base legal pede aceite? Qual é a finalidade a declarar (analisar e decidir o pedido de Degustação)? (3) O PDF vai para o R2, nos EUA, e o Vendedor não tem termo de ciência como o Promotor: o aviso precisa dizer onde o arquivo fica? (4) Bello, Levo e Pluma são controladoras diferentes, então o texto do aviso é um por Empresa. Não bloqueia o planejamento; bloqueia abrir o portal ao público.

Insumo do ticket resolvido "Provedor de mapa do painel" (07/12/2026): se o mapa do painel buscar tiles em terceiro, o terceiro recebe o IP do Admin ou do Supervisor e a área consultada (de ~300 m a ~1,2 km em volta da posição). Pergunta para o jurídico: essa área, junto do IP, é dado pessoal do Promotor, e a regra de terceiro fora do Brasil vale para isso? Se vale, as opções de tiles de terceiro caem e sobram tiles próprios (PMTiles no R2) ou mapa sem terceiro.

Atualização de 08/12/2026 (ticket "Escolher o provedor do mapa"): a pergunta dos tiles **diminui**. Na fase 1 os tiles da OSM (só no painel) recebem o IP do Admin ou do Supervisor e a área em volta de **PDVs**, nunca posição de Promotor; o detalhe da Visita usa um diagrama sem terceiro, e o botão "Abrir no mapa" só envia a coordenada quando a pessoa clica. A OSM recebe também o **endereço do PDV** na geocodificação (Nominatim). A pergunta original (a área consultada em torno da posição do Promotor, junto do IP, é dado pessoal?) só volta se o mapa embutido da Visita voltar ao escopo.

Insumo do ticket resolvido "Notificações" (08/12/2026): o aviso por Web Push passa pelo serviço de push do navegador (Google no Chrome e no Android, Apple no iPhone, Mozilla no Firefox). Esse serviço recebe o endereço da assinatura do aparelho (um identificador sem nome), a hora, o tamanho e os cabeçalhos de urgência e tópico; o texto vai cifrado de ponta a ponta e ele não o lê, e o texto do aviso só traz tipo e quantidade. Pergunta para o jurídico: o endereço da assinatura mais os metadados contam como transferência internacional de dado pessoal do usuário? Os contratos de tratamento de dados (DPA) lidos na pesquisa `docs/research/2026-12-canais-de-notificacao.md` (Cloudflare, Resend, AWS e WhatsApp) não citam a LGPD nem as cláusulas-padrão da ANPD (Resolução CD/ANPD nº 19/2024). Se a resposta for sim, o push precisa de base legal e de mecanismo de transferência, ou os avisos ficam só na página Pendências.


## Comments

- **10/12/2026:** O plano de execução registra que as validações já foram confirmadas pelo dono do produto. As respostas do Jurídico sobre transferência internacional, DPA, incidentes, retenção e avisos, porém, não foram transcritas neste ticket. Mantido aberto; não inferir parecer ou condição aprovada.
