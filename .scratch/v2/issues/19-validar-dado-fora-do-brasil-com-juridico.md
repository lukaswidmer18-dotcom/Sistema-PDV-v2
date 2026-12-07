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
