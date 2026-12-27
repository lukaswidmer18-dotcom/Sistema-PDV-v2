# 05: Busca de Fotos do Checklist

**What to build:** Na área Conteúdo, uma nova aba **Fotos** deixa o Admin e o Supervisor (nas Regiões dele) achar as fotos do Checklist por PDV, Região, Promotor, pergunta do Checklist e período, em vez de abrir Visita por Visita. O resultado é uma galeria paginada, da mais recente para a mais antiga, com data, PDV, Promotor, pergunta e link para a Visita. As imagens abrem pelo Worker, com sessão válida, sem link público. Foto expirada (mais de 12 meses) aparece com o aviso "foto apagada aos 12 meses". A Foto de fachada fica fora da busca padrão e, se o usuário a pedir, a consulta entra no registro de acesso à posição, porque a coordenada vem impressa nela.

**Blocked by:** conteudo-do-painel/01 (estrutura comum, filtros, paginação e escopo). Não depende de infra-e-entrega/06: a busca lê pelo mesmo contrato de armazenamento de fotos e funciona com as fotos na D1 do piloto e depois no R2.

**Status:** implementado em 27/12/2026; falta o aceite do dono do produto e a conferência da tela no navegador

- [ ] A aba Fotos aparece na área Conteúdo para Admin e Supervisor, e não para Diretoria nem Promotor.
- [ ] Filtros por PDV (nome ou Clifor), Região, Promotor, pergunta do Checklist e período (até 12 meses); a lista de perguntas agrupa as versões do Checklist que têm o mesmo texto.
- [ ] A galeria é paginada em páginas de 24, da mais recente para a mais antiga, e cada imagem carrega sob demanda.
- [ ] Cada foto mostra data, PDV, Promotor, pergunta e um link para o detalhe da Visita.
- [ ] A busca devolve só fotos recebidas e válidas do Checklist: foto removida pelo Promotor, rejeitada ou ainda sem os bytes recebidos nunca aparece.
- [ ] Foto expirada aparece com legenda e o aviso "foto apagada aos 12 meses", sem quebrar a página nem oferecer ação sobre ela.
- [ ] Os bytes saem só pela rota autenticada de leitura de foto, com os mesmos cabeçalhos privados e sem cache compartilhado; não existe link público nem miniatura própria.
- [ ] Não há download em lote, exclusão nem substituição de foto na tela.
- [ ] A Foto de fachada não aparece no padrão; ao pedi-la explicitamente, a tela avisa que a coordenada vem impressa na foto, e cada consulta grava uma linha no registro de acesso à posição (uma por pessoa, Promotor e dia) antes de devolver a imagem; se a gravação falhar, a imagem não é devolvida.
- [ ] Supervisor só vê fotos das Regiões dele (pedir outra Região ou foto de outra Visita devolve "não encontrado" ou 403, como na rota atual); Admin da Empresa A nunca vê foto da Empresa B.
- [ ] Testes cobrem foto removida, rejeitada e aguardando bytes fora da busca, foto expirada com aviso, agrupamento de versões do Checklist pelo texto, escopo do Supervisor, recusa de Diretoria, Promotor e anônimo, e a Foto de fachada gravando o registro de acesso e falhando fechada.
- [ ] A galeria de Fotos não é exportável; a lista de metadados não traz coordenada.

## Notas da implementação

- A Foto de fachada é uma opção de "Tipo de foto": a busca traz só fotos do Checklist ou só fachadas, nunca as duas juntas.
- O registro de acesso à posição é gravado na consulta, para os Promotores da página devolvida. A rota de bytes da foto (`src/photo-routes.ts`) continua entregando a fachada a Admin e Supervisor sem registrar, como antes deste ticket.
- **Revisão do texto do aviso:** a spec e este ticket dizem que a coordenada vem impressa na foto, mas a marca d'água atual (versão 1) não grava nada na imagem. A tela diz que a Foto de fachada mostra o lugar onde o Promotor esteve; o registro de acesso continua obrigatório, para valer quando a coordenada passar a ser impressa.
- Aparece como apagada a foto já expirada e a que passou de 12 meses antes de a rotina de retenção rodar.
- As perguntas são agrupadas pelo texto exato, sem os espaços das pontas.
- A consulta parte das Visitas do período (índice de Empresa e data) e só então abre as fotos delas.
