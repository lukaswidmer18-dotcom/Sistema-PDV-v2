# Verificação em duas etapas de Admin, Admin Terceiro e Diretoria

Ticket 02 de `acesso-e-termo`. Quem exporta dados de Promotores entra com **senha mais código de aplicativo autenticador**. Supervisor e Promotor seguem só com senha. O Master tem o próprio autenticador (ver `acesso-master-central.md`); o login dele passa a exigir o código no ticket 06.

## O que o usuário vê

1. **Primeiro acesso:** senha provisória, depois a senha pessoal, depois a tela "Proteja sua conta": o aplicativo autenticador lê a chave (digitada ou pelo botão "Abrir no aplicativo"), a pessoa confirma com um código de 6 dígitos e vê **uma única vez** os 10 códigos de recuperação. Até concluir, a sessão só alcança essa tela (`403 mfa_setup_required` em qualquer outra rota).
2. **Entradas seguintes:** senha, depois o código de 6 dígitos. Quem perdeu o celular usa um código de recuperação; cada um vale uma vez e a tela avisa quantos restam.
3. **Código repetido** é recusado: cada código só vale se o passo de 30 s for maior que o último aceito. O passo atual e o vizinho de cada lado são aceitos, para tolerar relógio de celular fora do ponto.
4. **5 códigos errados** inutilizam o desafio (vale 5 minutos e uma única conclusão); a pessoa informa usuário e senha de novo. Esses erros também contam no bloqueio de login (5 erros em 15 minutos bloqueiam a conta por 15 minutos; ver `bloqueio-de-login.md`).

## Segredo do Worker (obrigatório antes de publicar)

| Nome | Para quê |
| --- | --- |
| `USER_MFA_ENCRYPTION_KEY` | Chave AES-256 em base64 (32 bytes) que cifra a semente de cada autenticador. Uma por ambiente. |
| `USER_MFA_KEY_ID` | Identificador da chave (opcional, padrão `k1`). Vai junto do texto cifrado. |

Gere a chave sem gravá-la em arquivo do repositório: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Grave como segredo do Worker (mesmo comando de `degustacao-turnstile.md`, trocando o nome e o valor) e guarde uma cópia no cofre do dono do produto. **Perder a chave inutiliza todos os autenticadores do ambiente**; nesse caso o dono do produto reinicia um a um (abaixo).

**Sem a chave o login de Admin e de Diretoria falha fechado** (`503 second_factor_unavailable`): nunca abre só com a senha. Por isso, **publique o segredo antes** de publicar esta versão do Worker, ou Admin e Diretoria ficam sem entrar. Supervisor e Promotor não são afetados.

Trocar a chave: a semente guarda o identificador de quem a cifrou. Com outro `USER_MFA_KEY_ID` o Worker recusa decifrar (`503`) em vez de tentar a chave errada. A rotação completa (recifrar com a chave nova) ainda não existe; até lá, trocar de chave exige reiniciar os autenticadores.

## Reiniciar o autenticador de quem perdeu celular e códigos

Só o dono do produto, pela API do Master (não existe tela nem rota para outro Admin):

```
POST /api/master/companies/<idDaEmpresa>/users/<idDoUsuario>/mfa/reset
```

Efeito: apaga autenticador, códigos de recuperação e desafios da pessoa, **derruba todas as sessões dela** e grava na auditoria do Master `user.mfa.reset` (quem, quando, Empresa e nome da pessoa; nunca a semente). Na próxima entrada a pessoa configura de novo, com semente nova. Trocar ou redefinir a senha **não** mexe no autenticador.

Perfis sem autenticador (Supervisor, Promotor) respondem `409`; usuário de outra Empresa responde `404`.

## O que fica guardado (banco de controle, migration `0035`)

- `user_second_factor`: semente cifrada (AES-256-GCM, IV novo a cada cifra, dono da conta como dado autenticado: a semente de uma conta não abre a de outra), último passo aceito, data de ativação.
- `user_recovery_codes`: só o hash SHA-256 de cada código (80 bits). O texto aparece uma única vez, na ativação.
- `login_challenges`: só o hash do token do desafio.
- `sessions.mfa_setup_pending`: marca a sessão restrita à configuração.

Nenhuma resposta da API devolve a semente depois da configuração.

## Limites conhecidos

- A tela mostra o QR code, a chave para digitar e um link `otpauth://` (revisto em 27/12/2026, a pedido do dono do produto; antes não desenhava o QR). O QR é montado no próprio navegador (`src/qr-code.ts`, biblioteca `qrcode-generator`): a chave não vai para serviço externo. No computador a pessoa lê o QR com o celular; no próprio celular, o link abre o aplicativo.
- O bloqueio por tentativas, o Turnstile e o limite por IP do login (ticket 03) estão em `bloqueio-de-login.md`. Código do aplicativo errado conta no mesmo bloqueio de 5 erros em 15 minutos, então trocar de desafio não renova as tentativas.
- A sessão continua em 8 horas fixas (decisão do ticket 24 de 1 h sem uso no painel ainda não aplicada).
- O Master também entra com senha mais código (ticket 06, `registro-de-seguranca.md`); o serviço de cifra, TOTP e códigos é o mesmo (`src/second-factor.ts`). Semente e códigos do Master gravados antes continuam legíveis (formato antigo aceito).
- Não conferido em aparelho real com aplicativo autenticador de verdade; os testes calculam o código como o aplicativo calcularia (RFC 6238).
