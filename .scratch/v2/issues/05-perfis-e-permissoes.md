# Perfis e permissões

Type: grilling
Status: resolved
Blocked by: 04
Map: ../map.md

## Question

O que cada perfil vê e faz? Como um Promotor fica vinculado a um Supervisor (fixo, por região, por Empresa)? O Supervisor monta Rotas, avalia Visitas, aprova Justificativas? O Admin é por Empresa ou do grupo todo? Quem pode excluir ou corrigir uma Visita já encerrada?

Insumo do ticket resolvido "Modelo de separação por Empresa": cada usuário pertence a uma só Empresa e o login é único em todo o sistema; existe uma visão do grupo, só leitura, sobre todas as Empresas, cujo nome e permissões são decididos aqui; Empresa nova e primeiro Admin são criados fora do app.

## Answer

Resolvido em conversa com o dono do produto em 06/12/2026.

**Perfis**
1. **Admin:** por Empresa; pode haver vários, todos iguais, com acesso total à própria Empresa e nenhum às outras. Só ele cria usuários e Regiões, monta e edita Rotas, libera Aparelho, aprova Degustação e anula ou corrige Visita. Usa só o painel web.
2. **Supervisor:** só consulta e avalia, nas Regiões dele (Promotores, PDVs, Rotas, Visitas, Justificativas, pedidos de Liberação de Aparelho). Comenta, sinaliza Visita como suspeita ou a revisar e aprova ou reprova Justificativas. Não altera nota, não apaga, não monta Rota, não executa Visita nem tem Rota própria. Usa o app e o painel.
3. **Promotor:** só executa. Vê a própria Rota, Visitas, Justificativas, nota e a própria posição no ranking da Empresa, sem expor nome e nota dos colegas. Não altera a Rota. Usa só o app.
4. **Diretoria** (quarto perfil, novo): sem Empresa própria, só leitura, só painel web, vê painéis e relatórios de todas as Empresas. Criada pela rotina técnica, como a Empresa.

**Região**
5. Lista plana por Empresa, criada e editada só pelo Admin. Cada Região tem zero ou um Supervisor; um Supervisor cobre uma ou mais Regiões. Região sem Supervisor: o Admin acompanha e aprova as Justificativas. *Revisado em 06/12/2026 (ticket "Modelo de sincronização offline"):* a Região ganha um fuso horário (padrão America/Sao_Paulo), que define o dia local de PDVs e Promotores dela.
6. Todo Promotor pertence a uma só Região (definida pelo Admin) e o Supervisor dele é o da Região, sem vínculo individual. Ao mudar de Região, as Visitas antigas ficam com a Região onde foram feitas.
7. Todo PDV pertence a uma só Região, informada no cadastro ou na planilha de importação, sem cálculo por endereço ou GPS. PDV sem Região fica visível só ao Admin até receber uma.
8. Rota e Visita fora da rota só com PDVs da Região atual do Promotor. Cobrir outra Região é o Admin trocar a Região do Promotor pelo período.

**Visita encerrada e Justificativa**
9. Visita encerrada nunca é apagada, nem pelo Admin. O Admin **anula** com motivo obrigatório (sai de notas e relatórios; fica guardada com quem anulou e quando) e pode corrigir campos pontuais, com trilha de auditoria. Supervisor e Promotor não alteram Visita encerrada.
10. A Justificativa nasce pendente; o Supervisor da Região ou o Admin aprova ou reprova.

**Consequências**
- Um Supervisor novo na Região passa a ver todo o histórico dela.
- Desativar um usuário (desligamento) guarda o histórico dele, como na transferência de Promotor.

Fica para outros tickets: efeito de Justificativa e de Visita sinalizada no ranking e na nota (tickets 10 e 12); quem vê o trajeto de localização (11); como a Frequência de visita sugere a Rota (13); autenticação e sessão (sem ticket, em "Not yet specified").

## Comments

- 07/12/2026 (ticket "Antifraude: sinais e consequências"): refina o Supervisor. "Sinaliza Visita como suspeita ou a revisar" vira: o Supervisor marca à mão qualquer Visita como "a revisar" ou dá o veredito "suspeita", com nota; o Admin reverte o veredito do Supervisor, e o Supervisor não reverte o do Admin. Só o Admin anula Visita e corrige a coordenada do PDV. Visita sinalizada não muda nota, Cobertura nem Ranking.
- 07/12/2026 (ticket "Jornada, localização e LGPD"): refina quem vê o quê. O Supervisor (nas Regiões dele) e o Admin veem a posição individual no mapa da Visita e da Jornada, e cada abertura de mapa gera um registro de acesso que só o Admin consulta; a Diretoria não vê posição individual nem mapa; o Promotor vê as próprias posições. Supervisor e Admin veem início e fim da Jornada como fatos do dia, sem horas trabalhadas. A opção de Almoço por Empresa é ligada só pelo dono do produto, pelo comando técnico, nunca pelo Admin; o texto do termo de ciência também é cadastrado pelo dono do produto, não pelo Admin.
- 07/12/2026 (ticket "Frequência de visita e montagem de Rotas"): refina o que o Admin faz e o que o Supervisor lê. O Admin dá a Classe do PDV, ajusta a tabela de Frequência da Empresa, monta Rotas e Repetições e marca dias sem Rota; trocar a Região do Promotor (ou do PDV) vale na hora, com uma lista de confirmação das entradas de Rotas de hoje e futuras que saem; o Admin também registra Justificativa em nome do Promotor para corrigir Rota de dia fechado. O Supervisor só lê o relatório "PDVs em atraso" das Regiões dele e as Rotas; não edita nada de Rota. O Promotor não vê o relatório de atraso.
- 07/12/2026 (ticket "Portal de Degustação v2"): o Vendedor não é perfil do sistema (sem login nem cadastro). Sobre Degustação: só o Admin aprova, reprova, corrige, troca a decisão e cancela; o Supervisor só lê as das Regiões dele (a Região do PDV), sem decidir; a Diretoria só vê nos relatórios; o Promotor não vê Degustação no app. O anexo em PDF só abre para o Admin e o Supervisor (nas Regiões dele), pelo Worker.
- 08/12/2026 (ticket "Relatórios e painéis do Admin, do Supervisor e da Diretoria"): refina quem vê e exporta o quê no painel. A Diretoria desce no máximo até a Região (nota média, Cobertura, contagens, PDVs em atraso por Classe, Degustação em contagens, Ranking de Regiões por Empresa) e nunca vê Promotor por nome, Ranking de Promotores, Visita, foto, mapa nem lista de PDVs; Região com menos de 3 Promotores entra agrupada. O Supervisor, nas Regiões dele, lê os pedidos de Liberação de Aparelho e as colunas de situação dos Promotores (só leitura), mas não vê a Calibração dos limites, o registro de acesso às posições individuais nem os envios recusados; vê só os pendentes. Se ele vê a lista das Jornadas encerradas pelo sistema, que o ticket 11 dá ao Admin, está em aberto no ticket 20. Só o Admin consulta os registros de acesso aos mapas e de exportação e exporta os dados de um Promotor a pedido dele. Admin e Supervisor (nas Regiões dele) exportam em Excel e CSV e geram o dossiê da Visita; a Diretoria exporta só as tabelas agregadas dela; o Promotor não exporta. O Admin lê o Almoço (ligado ou não) e o termo de ciência (texto, versão, quem aceitou), sem editar; o Supervisor só lê a tabela de Frequência, em Rotas, e não tem as demais configurações.
- 08/12/2026 (ticket "Autenticação e sessão"): refina quem cuida de acesso. Só o Admin cria usuário (o sistema gera a senha provisória, mostrada uma vez ao Admin) e só ele redefine a senha de Supervisor e de Promotor; o Supervisor não cria nem redefine ninguém. A senha do Admin é redefinida por outro Admin da Empresa e, se ele for o único, pelo dono do produto com o comando técnico; a da Diretoria, pelo dono do produto. Verificação em duas etapas (TOTP) obrigatória para Admin e Diretoria, opcional possível para o Supervisor depois, inexistente para o Promotor. O registro de segurança (primeiro e último acesso, bloqueio, senha redefinida, TOTP reiniciado, desativação) é só do Admin da Empresa. Desativar um usuário derruba as sessões dele na hora.
- 09/12/2026 (ticket "Integração com o sistema comercial e carga inicial dos cadastros"): a Região entra por planilha com Nome e Fuso; o Supervisor não vem na planilha e o Admin o liga à Região na tela. O item 7 vale na importação: PDV sem Região é aceito pela planilha, com aviso, e só o Admin o vê. Só Promotores entram em lote; Supervisor, Admin e Diretoria são criados na tela. Só o Admin importa.
- 22/12/2026 (conversa com o dono do produto): refina quem monta Rota. Hoje o Admin e o Admin terceiro montam; passa a ser decisão do **Admin da Empresa**. Um interruptor por Empresa, "Admin terceiro pode montar Rotas", **nasce desligado** e só o Admin da casa liga e desliga (o Admin terceiro não se libera sozinho). Desligado, o Admin terceiro só consulta Rotas e histórico: não cria, edita, copia nem apaga Rota, não define Repetição, não marca Dia sem Rota, não pede sugestão de Frequência e não importa a planilha de Rotas (403 com `route_building_blocked`). Vale na hora, para a Empresa toda, e não desfaz o que ele já montou nem a Repetição que já gera Rotas pela rotina diária. As demais telas do Admin terceiro não mudam. Código: tabela `company_policies` (migration 0051), `src/route-builder-policy.ts`; diferente das chaves por Empresa (ticket 31), que só o Master liga. Efeito colateral conhecido, ainda sem decisão: o Admin terceiro bloqueado ainda pode trocar a Região, desativar ou reativar Promotor e PDV (tela de cadastros) e subir a planilha de PDVs com movimentações; isso remove paradas futuras e regenera Rotas pela Repetição, com confirmação 409 e revisão registrada, mas sem o bloqueio de montar Rota.
- 28/12/2026 (correção de permissão na API): trocar o perfil de um usuário exige poder sobre o perfil atual e sobre o novo. O Admin terceiro não altera Admin, Admin terceiro nem Diretoria (antes conseguia rebaixar). A Diretoria só perde o perfil pelo dono do produto, também para o Admin: rebaixar, redefinir a senha e promover de volta contornava a regra da redefinição. O Admin também não exclui a conta da Diretoria (excluir e recriar com o mesmo nome entregava a senha a quem recriou). Desativar a Diretoria continua com o Admin; perfil dado por engano só o dono do produto corrige, no banco. Código: `roleChangeRefusal` em `src/access-policy.ts`.
