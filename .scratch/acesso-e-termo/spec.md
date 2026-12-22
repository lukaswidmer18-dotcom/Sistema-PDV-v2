# Especificação: Acesso seguro, Termo de ciência e primeiro acesso

Status: ready-for-agent
Origem: tickets 24 (Autenticação e sessão), 11 (Jornada, localização e LGPD), 15 (Vínculo do Aparelho), 29 (Telas e navegação do app do Promotor), 31 (Master e Central de Clientes); ADR 0007.
Tickets desta spec: `issues/01` a `issues/06`.

## Problem Statement

Hoje qualquer usuário entra só com usuário e senha, sem limite de tentativas, e o Admin e a Diretoria, que exportam dado de Promotor e do grupo, não têm verificação em duas etapas. O Master tem a configuração do autenticador, mas o login dele nunca pede o código. O Promotor liga a localização marcando uma caixa a cada Jornada, sem o Termo de ciência da Empresa, sem versão e sem registro de quem aceitou o quê. O primeiro acesso do app não é uma sequência: o Promotor cai numa tela de troca de senha e, se o Aparelho não é o vinculado, vê só uma mensagem de erro, sem tela de "aguardando liberação". Não existe registro de segurança para o Admin conferir bloqueios, redefinições de senha e entradas com senha provisória. O Almoço opcional, decidido no ticket 11, ainda não existe.

Sem isso o sistema não pode receber Promotores nem Admins reais: a localização não tem a ciência que o ADR 0007 exige, e a conta de quem exporta dados está protegida só por senha.

## Solution

Um conjunto de seis fatias que fecham o acesso de ponta a ponta:

- Cada Empresa tem um Termo de ciência versionado, cadastrado pelo dono do produto. O Promotor aceita a versão vigente antes de qualquer Leitura de localização; sem aceite a Jornada não abre. O Admin vê quem está com o termo pendente.
- Admin e Diretoria passam a ter verificação em duas etapas por aplicativo autenticador, com 10 códigos de recuperação, obrigatória no primeiro acesso e a cada login.
- O login ganha bloqueio por tentativas (5 erros em 15 minutos bloqueiam por 15 minutos), desafio Turnstile a partir da 3ª tentativa errada e limite por IP, sem revelar se o usuário existe.
- O app do Promotor (e do Supervisor) passa a ter um primeiro acesso em sequência linear de tela cheia, "Passo n de 5", mais a tela "aguardando liberação" e a tela de "só envio".
- O Almoço existe como opção por Empresa, desligada por padrão, só com horário e sem GPS, ligada pelo dono do produto depois da resposta do jurídico.
- O Admin tem um registro de segurança de 12 meses (bloqueios, redefinições, reinício de autenticador, desativações, entradas com senha provisória) e o login do Master passa a exigir o autenticador.

As respostas do jurídico (tickets 16 e 19) não mudam o que se constrói: o texto do termo, o Almoço ligado e os prazos entram como configuração depois.

## User Stories

1. Como dono do produto, quero cadastrar uma versão do Termo de ciência de uma Empresa com o texto aprovado pelo jurídico, para que cada Empresa tenha o termo da própria controladora.
2. Como dono do produto, quero que cada nova versão do termo exija novo aceite de todos os Promotores da Empresa, para que a ciência acompanhe o que o termo diz.
3. Como dono do produto, quero que o Admin não consiga editar nem trocar o texto do termo, para que o texto aprovado pelo jurídico não mude por engano.
4. Como Promotor, quero ler o Termo de ciência da minha Empresa antes de qualquer leitura de localização, para saber o que é coletado, para quê, por quanto tempo, quem vê e onde os dados ficam.
5. Como Promotor, quero aceitar o termo uma vez por versão, para não ser interrompido a cada Jornada.
6. Como Promotor sem aceite da versão vigente, quero continuar entrando e vendo minha Rota e meus dados, para saber o que fazer, ainda que o app não abra Jornada nem peça permissão de localização.
7. Como Promotor, quero reler o termo que aceitei pelo meu Perfil, para conferir o que concordei.
8. Como Admin, quero ver quais Promotores estão com o termo pendente, para cobrar o aceite antes de o dia começar.
9. Como Admin, quero que o sistema registre usuário, versão, instante e Aparelho de cada aceite, para ter prova de que a ciência foi dada.
10. Como Promotor, quero que a caixa "Li e entendi" da Jornada seja substituída pelo termo, para não aceitar a mesma coisa de duas formas.
11. Como Admin, quero entrar no painel com senha e código do autenticador, para que a conta que exporta dados não dependa só da senha.
12. Como Admin recém-criado, quero configurar o autenticador no primeiro acesso, logo depois de criar minha senha, para que minha conta nasça protegida.
13. Como Admin, quero ver 10 códigos de recuperação uma única vez no primeiro acesso, para entrar se perder o celular.
14. Como Admin, quero entrar com um código de recuperação e saber quantos restam, para planejar a troca do autenticador.
15. Como Diretoria, quero a mesma proteção do Admin com login individual, para que o registro de exportação ligue cada arquivo a uma pessoa.
16. Como dono do produto, quero reiniciar o autenticador de um Admin ou da Diretoria por um comando técnico que fica registrado, para recuperar quem perdeu o celular e os códigos.
17. Como Admin, quero que o reinício do meu autenticador derrube minhas sessões, para que ninguém siga conectado com o fator antigo.
18. Como Supervisor e Promotor, quero entrar só com senha, para não ter um passo a mais que a decisão do produto não pediu.
19. Como dono da plataforma, quero que a semente do autenticador fique cifrada e nunca volte ao navegador depois do cadastro, para que um vazamento do banco não entregue o segundo fator.
20. Como dono da plataforma, quero que um código já usado seja recusado, para que um código observado não sirva de novo.
21. Como usuário, quero que 5 senhas erradas em 15 minutos bloqueiem a conta por 15 minutos e ela destrave sozinha, para que adivinhar senha não compense.
22. Como usuário, quero ver o desafio Turnstile a partir da 3ª tentativa errada, para que robôs não insistam sem atrapalhar quem errou uma vez.
23. Como dono da plataforma, quero um limite de tentativas por IP no login, para que um mesmo endereço não teste muitas contas.
24. Como pessoa digitando, quero a mesma mensagem para usuário inexistente e senha errada, para que ninguém descubra quais usuários existem.
25. Como Admin, quero que redefinir a senha de alguém destrave a conta dele, para que o Promotor volte a trabalhar na hora.
26. Como Promotor, quero uma sequência de primeiro acesso em tela cheia, com "Passo n de 5", para saber onde estou e o que falta.
27. Como Promotor, quero criar minha senha logo depois de entrar com a senha provisória, para que a provisória não sirva mais para nada.
28. Como Promotor, quero a tela "aguardando liberação" com um código curto de conferência quando entro num Aparelho novo, para dizer ao Admin qual pedido é o meu.
29. Como Promotor, quero que a tela "aguardando liberação" diga que reinstalar, limpar dados ou trocar de navegador conta como Aparelho novo e que meus registros não se apagam, para não entrar em pânico.
30. Como Promotor com Liberação decidida, quero tocar em "Tentar de novo" para seguir, sem refazer a sequência desde o começo.
31. Como Promotor no Aparelho antigo depois da Liberação do novo, quero uma tela de "só envio" com o prazo, para saber que só posso enviar o que ficou pendente.
32. Como Promotor, quero a opção "Agora não" ao ativar avisos, para que recusar não me bloqueie.
33. Como Promotor, quero ver "Baixando sua Rota" no fim da sequência, para saber que o app está pronto quando abrir.
34. Como Supervisor, quero usar a mesma sequência de primeiro acesso, sem o passo de Aparelho, para entrar no app com a mesma experiência.
35. Como dono do produto, quero ligar o Almoço por Empresa só depois da resposta do jurídico, para que o risco de enquadramento não nasça ligado.
36. Como Promotor de uma Empresa com Almoço ligado, quero registrar saída e retorno do almoço, para ter a pausa declarada.
37. Como Promotor, quero que o sistema recuse sair para o almoço com uma Visita em andamento, para que a duração da Visita não inclua o almoço.
38. Como Promotor, quero que Visita nova só comece depois do retorno do Almoço, para que o dia fique consistente.
39. Como Admin, quero ver o Almoço como fato do dia, sem horas somadas, saldo nem alerta, para não criar controle de horário.
40. Como Admin, quero comentar um Almoço com trilha, sem editar o instante, para registrar uma observação sem alterar o fato.
41. Como Admin, quero consultar no painel um registro de segurança da minha Empresa, para ver bloqueios, redefinições e entradas com senha provisória.
42. Como Admin, quero ver primeiro e último acesso de cada usuário, para notar se alguém entrou antes do dono da conta.
43. Como dono do produto, quero que o registro de segurança não guarde IP nem senha e acabe aos 12 meses, para respeitar a retenção decidida.
44. Como dono da plataforma, quero que o login do Master peça o código do autenticador, para que a Central só abra com o segundo fator.
45. Como Master, quero poder usar um código de recuperação quando perder o celular, para voltar à Central sem depender de outro Master.
46. Como Admin Terceiro, quero o mesmo tratamento de Admin no autenticador, para que o perfil não vire a porta lateral mais fraca.

## Implementation Decisions

**Termo de ciência**

- Um termo por Empresa, versionado e imutável depois de publicado. Cadastro só pelo Master da plataforma (comando técnico ou Central); o Admin lê e não edita (ticket 11, item 8; ticket 05).
- O aceite guarda usuário, versão, instante corrigido pelo relógio do servidor e Aparelho. Mora no banco da Empresa, junto da Jornada; a versão vigente e o texto moram no banco de controle ou no da Empresa conforme o isolamento já feito (ADR 0004), sempre com a Empresa vindo da sessão.
- Quem precisa aceitar: quem tem localização lida, isto é, o Promotor. A ambiguidade C18 do ticket 29 (Supervisor e Admin) fica registrada em Further Notes; a regra implementada é "papéis cuja posição o app lê".
- Sem aceite da versão vigente, o servidor recusa abrir Jornada e qualquer registro de Leitura de localização, com motivo legível; login e leitura dos próprios dados continuam (ticket 11, item 8). A recusa vale no servidor, não só na tela.
- O Admin ganha "termo pendente" por Promotor na lista de usuários.
- O termo aparece antes do pedido de permissão do navegador. O texto fornecido pelo sistema traz finalidade, os quatro momentos de leitura, a precisão, os prazos, quem vê, onde os dados ficam e como pedir acesso; o conteúdo final é do jurídico.
- A caixa de aceite atual da Jornada e o campo de aceite que a API recebe hoje são substituídos pela verificação do aceite da versão vigente. Jornadas já gravadas mantêm o campo antigo como histórico.

**Verificação em duas etapas de Admin e Diretoria**

- Papéis cobertos: Admin, Admin Terceiro e Diretoria. Supervisor e Promotor não têm (ticket 24, item 5).
- Aplicativo autenticador (TOTP), com tolerância de um passo e recusa de código já usado. Semente cifrada com AES-256-GCM, chave em segredo do Worker por ambiente, com identificador de chave para rotação; nunca volta ao cliente depois do cadastro.
- 10 códigos de recuperação de uso único, com 64 bits ou mais, guardados só com hash; usar um mostra quantos restam.
- O login de papel coberto vira dois passos: senha correta devolve um desafio de segundo fator em vez de sessão completa; a sessão só nasce com o código. Sem autenticador configurado, a sessão nasce restrita à tela de configuração.
- Reiniciar o autenticador é operação técnica do dono do produto, fica registrada e derruba as sessões. Trocar a senha não invalida o autenticador. Não existe reinício feito por outro Admin pela tela.
- A sessão de suporte do Master não herda nem exige o autenticador do Admin; o Master tem o dele (ver abaixo).
- A lógica de autenticador do Master (configurar, confirmar, códigos) é a base; extrai-se um serviço comum para Master e usuários da Empresa em vez de duplicá-la.

**Bloqueio, Turnstile e limite por IP**

- Contador por usuário digitado, existente ou não, no banco de controle: 5 erros em 15 minutos bloqueiam por 15 minutos e a conta destrava sozinha; a partir da 3ª tentativa errada o login exige Turnstile; limpeza diária dos contadores.
- Resposta idêntica para usuário inexistente, senha errada e conta bloqueada, sem diferença observável de texto nem de tempo além do esperado.
- Limite por IP no login: regra de rate limiting da zona, e como fallback o binding de Rate Limiting dos Workers. A regra da zona depende de domínio e conta definitivos (ticket 18); o contador por usuário e o Turnstile não dependem.
- Redefinir a senha e desativar o usuário derrubam as sessões; redefinir também destrava.
- O mesmo mecanismo cobre o login do Master.

**Primeiro acesso em etapas (app)**

- Sequência linear de tela cheia, sem barra inferior, com "Passo n de 5": Entrar, Criar senha, Termo de ciência, Aparelho, Ativar avisos; depois "Baixando sua Rota" (ticket 29, item 4). Vale para Promotor e Supervisor; o passo de Aparelho é pulado para quem não é vinculado.
- Entrando com a senha provisória a sessão é restrita: só a tela de criar senha abre. Primeiro login e Liberação exigem conexão.
- "Ativar avisos" tem botão e "Agora não"; recusar não bloqueia. A assinatura de push em si pertence à spec de notificações; aqui o passo apenas existe, é pulável e chama a assinatura quando ela estiver disponível.
- Tela cheia "aguardando liberação": mostra o código de conferência de 6 caracteres do pedido, explica que reinstalar, limpar dados ou trocar de navegador é Aparelho novo, diz que a fila pausa e nada se apaga, e oferece "Tentar de novo". Também aceita "Ativar avisos" (ticket 29, item 4).
- Tela de "só envio" para o Aparelho antigo dentro do prazo de 7 dias, com o prazo visível.
- O servidor já devolve o estado do Aparelho no login e o código do pedido; a spec acrescenta a leitura de estado necessária para "Tentar de novo" sem exigir nova senha onde isso não enfraquece o vínculo.

**Almoço**

- Opção por Empresa, desligada por padrão, ligada só pelo dono do produto por comando técnico depois da resposta do ticket 16; o Admin não liga nem desliga. Implementável e testável desligado.
- Registra só o instante de saída e de retorno, corrigido pelo servidor, sem coordenada e sem bateria. Sem cálculo de horas, saldo ou hora extra; nenhuma tela soma, compara ou alerta.
- Regras: só com Jornada aberta e sem Visita em andamento; Visita nova só começa depois do retorno. O nome na tela é "Almoço", nunca "ponto".
- Sem edição do instante; o Admin pode comentar com trilha.
- Suposições registradas para confirmação: um Almoço por Jornada; encerrar a Jornada com Almoço aberto é recusado até o retorno; a Jornada encerrada pelo sistema deixa o Almoço sem retorno, sem inventar horário.

**Registro de segurança e MFA do Master**

- Tabela no banco de controle, por usuário e Empresa: primeiro e último acesso (data, hora, app ou painel) e os eventos conta bloqueada, senha redefinida (por quem), autenticador reiniciado (por quem), usuário desativado e entrada com senha provisória. Não grava IP nem senha. Guarda 12 meses a partir do evento; limpeza junto da dos contadores.
- Só o Admin da Empresa lê, filtrado pela Empresa dele; Supervisor e Diretoria não. A leitura entra na área Auditoria do painel.
- O login do Master passa a exigir o código do autenticador ou de recuperação; sem autenticador a sessão fica restrita à configuração. O Master tem códigos de recuperação próprios, já previstos no esquema atual.

**Interfaces e módulos**

- Serviço de segundo fator comum (Master e usuários), serviço de bloqueio por tentativas, serviço de Termo de ciência (versões, aceites, verificação de vigência), serviço de Almoço e serviço de registro de segurança, todos atrás da API do Worker.
- Mudança de contrato de login: resposta com estado de desafio (segundo fator, Turnstile, conta bloqueada tratada como erro genérico), campos de estado do Termo e do Aparelho para o app montar a sequência.
- Migrações aditivas, sem alterar as já aplicadas: termo e aceite, autenticador e códigos de recuperação dos usuários, contador de tentativas, registro de segurança, opção e registros de Almoço, marcação de sessão com segundo fator verificado.

## Testing Decisions

- Um bom teste aqui fala com o Worker como o navegador falaria e confere o que o usuário observa: status, mensagem, estado devolvido, o que ficou gravado por perfil. Não confere SQL nem estrutura interna.
- Seam único: API do Worker via `createAppHarness` e `app.request`, com os dois bancos SQLite de teste. Para o que roda no aparelho (a sequência de primeiro acesso, a decisão de qual tela abrir a partir do estado devolvido), testes de lógica pura, como já se faz para o app do Promotor.
- Prior art: os testes de vínculo do Aparelho (regra pura, login, pedido, prazo de 7 dias, isolamento entre Empresas), os de autenticação por perfil, os de rotinas agendadas (retenção e limpeza) e os de Turnstile da Degustação.
- Módulos e cenários obrigatórios: Termo (aceite por versão, nova versão derruba o aceite, Jornada e localização recusadas sem aceite, Admin de outra Empresa não vê nem aceita, Admin não edita); autenticador (configurar, entrar, código repetido recusado, recuperação de uso único, reinício derruba sessões, Supervisor e Promotor sem o passo); bloqueio (5 erros, desbloqueio por tempo e por redefinição, Turnstile a partir da 3ª, resposta igual para usuário inexistente); Almoço (desligado por padrão, regras com Jornada e Visita, sem coordenada gravada, comentário com trilha); registro de segurança (eventos corretos, sem IP e sem senha, só o Admin da Empresa lê, retenção de 12 meses); Master (login exige o código).
- Ficam fora da suíte automática e entram no roteiro de aparelho real: instalação, permissão de localização do navegador, push, retomada da sequência de primeiro acesso depois de fechar o app.

## Out of Scope

- Passkey (fora da fase 1, ticket 24 item 6).
- Texto jurídico do termo, escolha da base legal e prazos: dependem dos tickets 16 e 19.
- Mudança do hash de senha de PBKDF2 para scrypt e a duração de sessão de 30 dias no app e 1 h sem uso no painel: decisões do ticket 24 que o código ainda não segue, fora desta spec; ver Further Notes.
- Assinatura da chave do Aparelho por registro e envio da fila sem sessão (spec de fila offline).
- Assinatura de Web Push, página Pendências e os avisos (spec de notificações).
- Tela Auditoria completa do painel (a spec de painéis a entrega); esta spec só fornece os dados do registro de segurança e uma visão mínima deles.
- Separar sessões de app e painel para o Supervisor e vincular o Supervisor a Aparelho (decisão pendente do dono do produto).
- Leitura de localização no pedido de Liberação (ticket 15, resposta 3): só vale depois do termo e fica com a spec do Aparelho.
- Almoço pela fila offline (a spec de fila offline o carrega).
- Envio de e-mail: o sistema não tem canal de e-mail na fase 1.

## Further Notes

- **Jurídico não bloqueia a implementação.** As respostas dos tickets 16 e 19 (enquadramento, base legal, texto do termo, prazos, dado fora do Brasil) bloqueiam o **uso com dados reais**, não o desenvolvimento: tudo aqui é construído com texto de teste e Almoço desligado. Ligar o Almoço e cadastrar o texto aprovado são atos do dono do produto depois da resposta.
- **Divergências entre os tickets e o código, confirmadas na leitura:**
  - O ticket 24 pede hash `scrypt`; o código usa PBKDF2 com 100.000 iterações (já anotado no ticket). Não trocar nesta spec.
  - O ticket 24 pede sessão de 30 dias no app e 1 h sem uso (máximo 12 h) no painel; o código dá 8 horas fixas para tudo. O cookie já é `__Host-`, `HttpOnly`, `Secure` e `SameSite=Strict`.
  - O Master já tem configurar e confirmar autenticador e códigos de recuperação, mas o login cria a sessão já marcada como verificada e não existe verificação do código no login: na prática o MFA do Master não é exigido. O ticket 06 desta spec corrige isso.
  - Para usuários da Empresa não existe TOTP nem tabela de códigos; só o Master.
  - Não há bloqueio por tentativas nem Turnstile no login (o Turnstile existe só na Degustação).
  - A Jornada guarda `location_notice_accepted_at` e o app usa uma caixa de seleção por Jornada; não há termo versionado.
  - Não existe registro de segurança nem a tela de Almoço.
  - O app não tem tela de "aguardando liberação" nem de "só envio" (já registrado no runbook do vínculo).
- **C18 (ticket 29), decidida em 22/12/2026:** texto por Empresa, aceite por Promotor; por enquanto só o Promotor aceita, e Admin e Supervisor poderão aceitar depois. A spec já implementa assim. Pergunta original: o Termo vale para o Supervisor e o Admin, que veem posição mas não têm a própria posição lida? O ticket 24 coloca o termo no primeiro acesso de todo usuário; o ticket 11 o limita a quem tem posição lida. A spec implementa "quem tem posição lida" (Promotor) e deixa a ampliação como ajuste de configuração.
- **Admin Terceiro** é tratado como Admin no autenticador; confirmar com a decisão pendente 4 do roteiro de homologação.
- **Dependências de infraestrutura:** a regra de limite por IP da zona precisa de conta e domínio do Grupo (ticket 18); a CPU real do hash e a latência de sessão são medidas do ticket 17.
- **Ordem sugerida:** 01, 02 e 03 podem começar juntos; 04 espera 01; 06 espera 02; 05 espera 01 e a decisão do ticket 16 para ser ligado, não para ser construído.
- **Segredos locais:** a pasta de rascunhos do repositório guarda arquivos de acesso e segredos de produção e homologação; o `.gitignore` já os cobre (conferido). Os novos segredos desta spec (chave de cifra do autenticador dos usuários, por ambiente) seguem a mesma regra: Worker secret, nunca no Git.
