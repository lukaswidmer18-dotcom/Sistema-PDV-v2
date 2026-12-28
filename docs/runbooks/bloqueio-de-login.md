# Bloqueio por tentativas, Turnstile e limite por IP no login

Ticket 03 de `acesso-e-termo`. Vale para o login das pessoas (`POST /api/login`) e para o login do Master (`POST /api/master/login`).

## Como funciona

| Situação | O que acontece |
| --- | --- |
| 1º e 2º erro de senha | Recusa de sempre: `401` "Usuário ou senha inválidos" (Master: "Nome ou senha invalidos"). |
| 3º erro na janela de 15 min | A **próxima** tentativa só segue com Turnstile válido. Sem o token: `403 turnstile_required`, com a chave do widget; a tela mostra o widget. Essa tentativa não conta como erro (a senha nem foi conferida). |
| 5º erro na janela | A conta fica **bloqueada por 15 minutos**. Durante o bloqueio até a senha certa recebe o mesmo `401` genérico, sem cookie. O bloqueio expira sozinho. |
| Login correto | O contador volta a zero. |
| Admin redefine a senha de alguém | Destrava na hora e derruba as sessões (já fazia). Para o Master, o dono da plataforma redefine a senha dele. |
| Usuário desativado | As sessões caem (já fazia, ao sincronizar a conta). |
| Mais de 30 tentativas por minuto do mesmo IP | `429 too_many_requests` com `Retry-After: 60`, antes de olhar nome ou senha. |

- O contador é **por nome digitado, exista a conta ou não**. Por isso nome inexistente, senha errada e conta bloqueada têm a mesma resposta, e o pedido de Turnstile também é igual para quem existe e para quem não existe.
- **Código do aplicativo errado** no segundo passo também conta como erro. Assim as 5 tentativas por desafio não se renovam trocando de desafio: a senha certa sozinha **não** zera o contador de quem ainda precisa do código; ele só zera quando a sessão abre de verdade.
- Nome que não é nome de pessoa (vazio, com símbolos, mais de 80 caracteres) recebe a mesma recusa e **não cria contador**.
- Telas: o widget só aparece quando o servidor pede. O botão "Entrar" espera o widget resolver. Cada token vale uma conferência; a tela renova o widget depois de cada tentativa.

## O que fica guardado (banco de controle, migration `0036`)

`login_attempts`: o **hash** de "escopo:nome em minúsculas" (nunca o nome), número de erros, início da janela, fim do bloqueio. Uma rotina diária (03:00 de Brasília, dentro do Cron de hora em hora, ou disparo manual em `POST /api/master/scheduled/run`) apaga o que está parado há mais de 24 horas; o resultado aparece em `run.control.loginAttempts.purged`.

## Turnstile: configuração por ambiente

| Ambiente | Chave do widget (`TURNSTILE_SITE_KEY`) | Segredo (`TURNSTILE_SECRET`) |
| --- | --- | --- |
| Homologação | Já está em `cloudflare.config.ts` | Já gravado no Worker (ver `degustacao-turnstile.md`) |
| Produção | **Ainda não existe** | **Ainda não existe** |

O widget da homologação precisa aceitar o domínio do Worker e as duas ações do login: `login` e `master_login` (o Turnstile confere a ação e o host do token).

**Atenção, produção:** sem a chave e o segredo, quem errar a senha 3 vezes recebe `503 turnstile_unavailable` até a janela de 15 minutos passar (falha fechada; o bloqueio de 5 erros e o limite por IP continuam valendo). Quem não errou 3 vezes não é afetado. **Antes de publicar em produção**, crie o widget de produção (domínio do Grupo, ticket 18), coloque a chave pública no `cloudflare.config.ts` de produção e grave o segredo com `cf workers secrets update TURNSTILE_SECRET --worker sistema-pdv-v2 --type secret_text ...` (mesmo procedimento do `degustacao-turnstile.md`).

Turnstile fora do ar (a Cloudflare não responde) tem o mesmo efeito para quem já errou 3 vezes: `503 turnstile_unavailable`, nunca abre sem a verificação.

## Limite por IP

- No Worker: binding Rate Limiting `LOGIN_RATE_LIMIT` (`cloudflare.config.ts`), 30 tentativas por minuto por IP, contadas separadas para pessoas (`user-login:<ip>`) e Master (`master-login:<ip>`). O `namespace` (`2001` homologação, `2002` produção) é um número da conta Cloudflare, um por ambiente.
- É uma camada a mais: sem o binding ou se ele falhar, o login segue e o bloqueio por nome continua sendo o freio.
- Cuidado: muitos Promotores atrás do mesmo IP (rede de operadora, Wi-Fi de loja) dividem esse limite. 30 por minuto foi escolhido para não atrapalhar o uso normal; se aparecer `429` em uso legítimo, suba o `limit` (a Cloudflare aceita período de 10 ou 60 segundos).
- **Regra equivalente na zona** (WAF, Rate limiting rules): só pode ser ligada com a conta e o domínio do Grupo (ticket 18). Quando existir: regra em `/api/login`, `/api/master/login` e nas rotas de entrada por rosto, método POST, contando por IP, ação Bloquear por 1 minuto. Registrar aqui o limite escolhido quando ligar.

## Quando alguém reclama que não consegue entrar

1. Peça para aguardar 15 minutos (o bloqueio expira sozinho) **ou** o Admin redefine a senha dela (destrava na hora). Para o Master, o dono da plataforma redefine.
2. A mensagem na tela é a mesma de senha errada, de propósito.
3. Se aparecer "A verificação de segurança está indisponível", é Turnstile fora do ar ou não configurado no ambiente (ver acima).
4. Não existe tela nem rota só para destravar; redefinir a senha é o caminho.

## Limites conhecidos

- Quem sabe o nome de uma pessoa consegue bloqueá-la por 15 minutos errando a senha de propósito (efeito inevitável de qualquer bloqueio por conta). A mitigação é o limite por IP e a redefinição de senha pelo Admin. O Turnstile a partir do 3º erro encarece o ataque.
- A janela é fixa: começa no primeiro erro e dura 15 minutos.
- Não há alerta automático de contas bloqueadas. O bloqueio de uma pessoa da Empresa aparece no registro de segurança do Admin (`registro-de-seguranca.md`); o do Master não, porque o Master não pertence a uma Empresa.
- A entrada por rosto ou digital passa só pelo limite por IP: não há senha para adivinhar, e uma conta bloqueada por senha errada continua entrando por ela.
