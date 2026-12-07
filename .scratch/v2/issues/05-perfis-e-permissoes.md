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
