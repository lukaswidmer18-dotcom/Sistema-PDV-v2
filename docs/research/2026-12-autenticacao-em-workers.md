# Autenticação em Workers: hash de senha, sessão, bibliotecas, passkey, TOTP e bloqueio por tentativas

Pesquisa feita em 08/12/2026 para a decisão de autenticação da v2 (Workers + Hono + Zod + Drizzle, D1 um banco por Empresa mais um banco de controle, R2; `app.` offline-first e `painel.` só online no mesmo domínio). Só levanta fatos, medições e consequências: **não escolhe o desenho**. Não repete o que já está em `docs/research/2026-12-infra-backend-e-hospedagem.md` (seções 1.1, 5.3 e 5.4) nem em `docs/research/2026-12-capacidades-do-pwa.md` (seção 7, passkey como prova de aparelho); onde um fato dessas pesquisas é reaproveitado, o texto diz.

Legenda:

- **Fato** [Sn]: li a fonte; Sn aponta para a lista "Fontes" no fim.
- **Medição minha** [Mn]: rodei eu mesmo, no computador de desenvolvimento (seção "Como medi"); **não é produção**.
- **Inferência**: dedução minha a partir de fatos; não está escrita em nenhuma fonte.
- **Não verificado**: não achei fonte, a página falhou, ou só vi em resultado de busca sem ler a página.

Observação de método: as páginas foram lidas por uma ferramenta que as resume; as citações entre aspas foram devolvidas por ela a partir do texto da página. Os números que sustentam conclusões (limites, parâmetros, prazos) foram anotados como a ferramenta os devolveu. As buscas na web usaram só termos genéricos. Versões de pacotes lidas no registro do npm em 08/12/2026 [S54].

## Resumo

1. **PBKDF2 do WebCrypto no Workers:** a issue aberta do workerd descreve teto de 100.000 iterações em produção, aberta desde 25/10/2023, com relato de erro em 210.000 em 26/01/2026 [S5]; a OWASP pede 600.000 para HMAC-SHA256 [S30]. O teto é ~17% do recomendado (Inferência); não testei em produção.
2. **scrypt via `node:crypto` funciona em Workers** [S4][S6]. Local (não produção): N=2^15, r=8, p=3 (32 MiB, opção da OWASP) levou ~148 ms [M1]. **Argon2id em JS puro** (`@noble/hashes`) com m=19 MiB, t=2, p=1 levou 64 a 88 ms [M1]. **`hash-wasm` falha no Workers**: `WebAssembly.compile` é proibido [S7] e confirmei o erro no workerd local [M1].
3. **CPU por requisição:** Free 10 ms (nenhuma das opções cabe); Paid 30 s por padrão, até 5 min [S1]. Um login de ~150 ms, em ~2.600 logins por mês (estimativa da pesquisa de infra), usa ~1% dos 30 milhões de ms incluídos [S2] (Inferência).
4. **Sessão:** para app de negócio no navegador, o IETF (RFC 10017) recomenda fortemente o padrão BFF com cookie HttpOnly/Secure e sessão no servidor [S42]; JWT exige mecanismo de revogação (ASVS 7.4.1) [S38]; KV não serve para sessão revogável (consistência eventual de 60 s ou mais, sem operações atômicas) [S20][S56].
5. **`app.` e `painel.` são do mesmo site e de origens diferentes** [S52]: SameSite não protege um do outro [S33]; cookie `__Host-` proíbe `Domain` (sessões separadas) [S49]; o middleware `csrf` do Hono só confere requisições de tipo formulário [S86].
6. **Better Auth 1.7.30** roda em Workers com D1 (guia da Cloudflare, `database: env.DB`) e tem adaptador Drizzle, scrypt padrão trocável, plugins de passkey, 2FA/TOTP e username [S56][S59][S60][S61][S62][S63]; mas o cadastro exige e-mail [S64], o CLI não acessa o D1 [S59], multi-banco não está documentado [S59], houve 12 avisos de segurança corrigidos de uma vez em 03/11/2026 (1 crítico) [S69], e foi comprado pela Vercel em 07/07/2026 [S67].
7. **À mão:** `jose` 6.3.1, `@simplewebauthn/server` 14.1.0, `otpauth` 9.6.0 e Hono 5.0.0 (lançado hoje) rodaram no workerd local [M3]; Lucia está obsoleto desde 03/2025 [S83].
8. **Passkey:** RP ID no domínio pai (`exemplo.com.br`) vale para `app.` e `painel.` pela regra do W3C, sem Related Origin Requests [S43]; passkeys de Apple e Google sincronizam (flag BE), então identificam o usuário, não o aparelho [S39][S47]; no iPhone em Tela de Início há relato de falhas em fórum da Apple e nenhuma fonte oficial [S48].
9. **TOTP:** `otpauth` roda em Workers [M3]; OWASP manda cifrar a semente, nunca devolvê-la, aceitar janela de ±1 passo e rejeitar reuso [S34]; códigos de recuperação com menos de 112 bits devem ser guardados com hash de senha (ASVS 6.5.2) [S37].
10. **Tentativas:** regra nativa de rate limiting conta por data center, só por IP nos planos Free, Pro e Business (1, 2 e 5 regras) [S14][S15]; o binding de Workers é por local, permissivo e só tem janelas de 10 ou 60 s [S12]; só Durable Object (um por conta) dá contagem forte [S12][S18]; Turnstile é gratuito, token de 300 s e uso único [S27][S28].
11. **NIST SP 800-63B-4 (final, 31/07/2025):** senha de no mínimo 15 caracteres sem MFA e 8 com MFA, aceitar 64 ou mais, sem regras de composição, sem troca periódica, lista de bloqueio, no máximo 100 falhas consecutivas; AAL2: reautenticação em 24 h e inatividade de 1 h [S39][S40].
12. **Lacunas principais:** nenhum custo de CPU em produção medido por mim; teto de PBKDF2 em produção; passkey no iPhone em Tela de Início; Better Auth com banco de controle mais banco por Empresa; latência do D1 para ler a sessão.

## Versões atuais (npm, 08/12/2026) e estado de manutenção

Fato [S54] para versão e data; "manutenção" é Inferência a partir da data, salvo onde a coluna cita outra fonte.

| Pacote | `latest` (data) | Observação |
|---|---|---|
| better-auth | 1.7.30 (07/12/2026) | tags: `beta` 1.8.0-beta.13, `rc` 1.7.0-rc.6, `release-1.6` 1.6.35; 32 versões estáveis entre 10/09 e 07/12/2026; MIT; 31 mil estrelas [S66] |
| @better-auth/passkey, /drizzle-adapter, /kysely-adapter | 1.7.30 (07/12/2026) | o plugin de passkey depende de `@simplewebauthn/server` ^13.3.2; o pacote `better-auth` depende de `jose`, `kysely`, `@noble/hashes` e `@noble/ciphers` |
| @better-auth/utils | 0.5.3 (07/12/2026) | contém o módulo de senha (scrypt) [S73] |
| @better-auth/cli | 1.4.21 (01/03/2026) | marcado como obsoleto no registro; a doc atual usa `npx auth@latest generate` [S60] |
| hono | **5.0.0 (08/12/2026, hoje)** | a pesquisa de infra leu 4.13.23 com `next` 5.0.0-rc.1; cookies assinados da v4 não validam na v5 [S88] |
| jose | 6.3.1 (08/12/2026) | [S75] |
| @simplewebauthn/server / browser | 14.1.0 (06/11/2026) / 14.0.0 (02/09/2026) | [S76][S77] |
| otpauth / otplib | 9.6.0 (02/11/2026) / 13.6.0 (31/10/2026) | [S78]; `otplib` não testado |
| hash-wasm | 4.13.0 (07/11/2026) | [S79] |
| @noble/hashes | 2.5.0 (06/12/2026) | [S81] |
| @node-rs/argon2 | 2.2.2 (06/10/2026) | nativo; é o exemplo da doc do Better Auth [S64] |
| argon2-wasm-edge | 1.0.23 (02/04/2024) | sem versão em ~20 meses |
| lucia | 3.2.2 (20/10/2024) | obsoleto: "Lucia was deprecated in March 2025" [S83] |
| oslo, @oslojs/crypto, @oslojs/otp, @oslojs/webauthn | 1.2.1 (06/2024), 1.0.1, 1.1.0, 1.0.0 (2024) | todos com selo de obsoleto no registro ("no longer supported"); motivo: Não verificado |
| @auth/core / next-auth | 0.41.3 / 4.24.15 (20/07/2026) | mantidos pela equipe do Better Auth desde 22/09/2025 [S68] |
| hono-rate-limiter | 0.5.4 (06/09/2026) | o README diz "still in development"; suporte a Workers: Não verificado [S91] |
| drizzle-orm | 0.45.4 (08/10/2026) | peer do adaptador do Better Auth: `^0.45.2 \|\| >=1.0.0-rc.1 <2.0.0` |

## 1. Hash de senha em Workers

**Conclusão curta.** (a) O PBKDF2 do WebCrypto não alcança a recomendação da OWASP em produção, se a issue do workerd ainda descreve o estado real (Fato sobre a issue; o estado de produção é Não verificado por mim). (b) `scrypt` de `node:crypto` e Argon2id em JS puro cabem no Worker Paid com parâmetros listados pela OWASP, a ~65 a ~230 ms de CPU local. (c) `hash-wasm` não roda no Workers do jeito que vem empacotado. (d) No plano Free nenhuma opção cabe. As escolhas de algoritmo e parâmetro continuam sendo do dono do produto.

### 1.1 Limites do Worker que importam ao hash

| Item | Valor | Rótulo |
|---|---|---|
| CPU por requisição HTTP | Free 10 ms; Paid 5 min, padrão 30 s (configurável até 300.000 ms) | Fato [S1][S2] |
| Memória por isolate | 128 MB (inclui heap JS e alocações WebAssembly) | Fato [S1] |
| Tamanho do Worker | 64 MiB descomprimido, nos dois planos, sem limite comprimido | Fato [S1] |
| Tempo de partida | 1 s | Fato [S1] |
| Paid, CPU incluída e excedente | 30 milhões de ms por mês; US$ 0,02 por milhão de ms a mais | Fato [S2] |
| O que conta como CPU | não inclui espera de I/O; o log de invocação traz `$workers.cpuTimeMs` em ms inteiros (abaixo de 1 ms vira 0) | Fato [S10] |
| `performance.now()` e `Date.now()` em produção | só avançam após I/O (mitigação de Spectre); para medir código de CPU a doc manda rodar local com Wrangler (mesmo workerd) ou usar profiling em produção | Fato [S9] |

### 1.2 PBKDF2 (WebCrypto)

- **Fato [S3]:** a página de Web Crypto lista PBKDF2 e HKDF (`deriveBits`/`deriveKey`, `importKey`) sem nota de limite e não menciona teto de iterações.
- **Fato [S5]:** a issue `cloudflare/workerd#1346` ("100,000 iterations of PBKDF2 is insecure") está **aberta** (rótulos "feature request" e "workers-runtime", sem responsável, sem milestone). O teto é de 100.000. Resumo da conversa: quem abriu pediu ao menos 400.000 (25/10/2023); um mantenedor explicou que o limite vem da época dos 50 ms de CPU e que o BoringSSL não pode ser interrompido, então o limite é imposto antes (30/10/2023); outro disse em 03/01/2024 que o máximo passou a ser configurável no workerd e o padrão foi removido **lá**, mas a produção mantém o limite; a última resposta de funcionário listada é de 19/04/2024 (ainda precisavam decidir como subir o limite em produção). Em 26/01/2026 um usuário relatou erro no Workers com 210.000 iterações (sem o texto do erro); entre julho e outubro de 2026 repositórios de terceiros referenciaram a issue ao limitar PBKDF2 a 100.000; última atividade vista: 27/10/2026.
- **Fato [S30]:** OWASP: PBKDF2-HMAC-SHA256 com 600.000 iterações; HMAC-SHA512 com 220.000; HMAC-SHA1 com 1.400.000 (só legado); PBKDF2 é a escolha "quando FIPS-140 é exigido".
- **Inferência:** 100.000 / 600.000 = ~17% do valor da OWASP; mesmo a variante SHA-512 (220.000) fica acima do teto.
- **Evidência conflitante, não confirmada:** um tutorial de autenticação em Workers usa 600.000 iterações (PBKDF2-SHA256 com pepper) sem relatar teste nem medição [S89]; outro texto de 02/2024 usa 100.000 por ser "o máximo permitido" [S90].
- **Medição minha [M1]:** no workerd local o `deriveBits` aceitou 100.000, 210.000 e 600.000 sem erro (35, 70 e 201 ms). Isso é coerente com a issue (o padrão foi removido no workerd, não na produção) e **não prova nada sobre produção**.
- **Não verificado:** se `crypto.pbkdf2` de `node:crypto` tem o mesmo teto em produção.
- **Inferência:** encadear várias chamadas de 100.000 para simular 600.000 seria construção própria fora das recomendações; não encontrei fonte que a endosse.

### 1.3 scrypt via `node:crypto` com `nodejs_compat`

- **Fato [S4]:** "All `node:crypto` APIs are fully supported in Workers with the following exceptions": só `argon2` e `argon2Sync` não são suportadas. **Fato [S6]:** `scrypt` e `scryptSync` entraram no `node:crypto` do Workers em 03/07/2024. **Fato [S56]:** `nodejs_compat` fica ligado por padrão a partir da data de compatibilidade 04/08/2026 (a pesquisa de infra já registrou o mesmo).
- **Fato [S30]:** OWASP lista scrypt para quando Argon2id não está disponível: (N, r, p) = (2^17, 8, 1) com 128 MiB; (2^16, 8, 2) com 64 MiB; (2^15, 8, 3) com 32 MiB; (2^14, 8, 5) com 16 MiB; (2^13, 8, 10) com 8 MiB.
- **Inferência:** a opção de 128 MiB não cabe com folga no isolate de 128 MB [S1]; as de 32 MiB e 16 MiB cabem. O workerd local não impôs o limite de memória, então minha medição de 2^17 não prova que cabe em produção.
- **Custo de CPU:** nenhuma fonte publica medição de scrypt no Workers (busca feita, nada achado). Ver tabela 1.5 [M1].

### 1.4 Argon2id via WASM

- **Tamanho:** o `hash-wasm` informa ~11 kB comprimido para a família Argon2 [S79]; o Worker aceita 64 MiB [S1]. Tamanho não é problema.
- **Fato [S7]:** no Workers "the following are not allowed": `eval()`, `new Function`, `WebAssembly.compile`, `WebAssembly.compileStreaming`, `WebAssembly.instantiate` com buffer e `WebAssembly.instantiateStreaming`. **Fato [S8]:** "`WebAssembly.instantiate()` only supports pre-compiled modules".
- **Fato [S79]:** o `hash-wasm` embute o WASM como string base64 e não cita Workers. **Fato [S80]:** a issue #58 do `hash-wasm` (aberta em 07/12/2023, ainda aberta) diz que o pacote compila o WASM em tempo de execução; o mantenedor respondeu que Cloudflare e Vercel precisam de carregamento não padrão e que a correção cabe a elas; um usuário disse que funcionou no Cloudflare Pages com wrangler 4.30.0 (sem detalhes); existe um fork "hacky" (`argon2-wasm-edge`, última versão em 02/04/2024).
- **Medição minha [M1]:** `hash-wasm` 4.13.0 `argon2id` no workerd local (wrangler 4.172.0) falhou com `CompileError: WebAssembly.compile(): Wasm code generation disallowed by embedder`.
- **Alternativas que cabem (nenhuma testada em produção):**
  - `@noble/hashes` 2.5.0, JS puro, zero dependências, exporta `argon2id` e `scrypt`; auditoria da Cure53 na v1.0.0 (01/2022) **excluiu** o argon2; o README diz que Argon2 em JS é ~5 vezes mais lento que nativo e sugere scrypt [S81]. Rodou no workerd local [M1].
  - WASM pré-compilado importado como módulo (Rust): o exemplo achado (`glotlabs/argon2-cloudflare`) é um Worker separado chamado por service binding, 8 commits, 67 estrelas, sem releases visíveis [S82]. Maturidade baixa (Inferência).
  - `@node-rs/argon2` (nativo) é o exemplo da doc do Better Auth [S64]; Inferência: módulo nativo não roda no Workers (a pesquisa de infra chegou à mesma conclusão sem teste).

### 1.5 Custo de CPU medido (local; não é produção)

[M1] = workerd local via `wrangler dev` (wrangler 4.172.0, `nodejs_compat`), Windows 11, 12 threads, mediana ou faixa de 2 a 5 execuções. [M2] = Node 24.12.0 na mesma máquina. Tempo de relógio com a CPU ocupada, que localmente é um bom proxy de CPU [S9]; a CPU dos servidores da Cloudflare é outra.

| Opção (parâmetros) | Na tabela da OWASP? | Memória | Node [M2] | workerd local [M1] |
|---|---|---|---|---|
| PBKDF2-SHA256, 100.000 (WebCrypto) | não (17% de 600.000) | desprezível | 12 ms | 34 a 35 ms |
| PBKDF2-SHA256, 210.000 | não | | n/d | 70 ms |
| PBKDF2-SHA256, 600.000 | sim (mas o teto de produção é 100.000) | | 74 ms | 201 ms |
| scrypt N=2^14, r=8, p=1 | não | 16 MiB | 29 ms | 28 a 29 ms |
| scrypt N=2^14, r=16, p=1 (padrão do Better Auth [S73]) | não (N·r·p = 262.144; as opções da OWASP vão de 655.360 a 1.048.576) | 32 MiB | 51 ms (nativo), 59 ms (noble) | não medido |
| scrypt N=2^15, r=8, p=3 | sim | 32 MiB | 144 ms | **148 ms** (`node:crypto`); 171 ms (noble, JS) |
| scrypt N=2^16, r=8, p=2 | sim | 64 MiB | 199 ms | 198 ms |
| scrypt N=2^17, r=8, p=1 | sim | 128 MiB | 219 ms | 228 ms (`node:crypto`); 262 ms (noble) |
| Argon2id m=19 MiB, t=2, p=1 (noble, JS) | sim (base da OWASP) | 19 MiB | 74 ms | **64 a 88 ms** |
| Argon2id m=46 MiB, t=1, p=1 (noble, JS) | sim | 46 MiB | 93 ms | 89 ms |
| Argon2id via `hash-wasm` 4.13.0 | n/a | n/a | n/a | **falha** (`CompileError`) |

Notas: a doc do Better Auth diz que o scrypt foi escolhido por ser nativo no Node e que a OWASP o recomenda quando o Argon2id não está disponível [S64]; o módulo de senha dele faz `normalize("NFKC")` na senha antes do hash [S73].

### 1.6 Quanto custa e qual a opção mais segura que cabe

- **Conta (Inferência):** ~150 a ~250 ms de CPU por login, vezes ~2.600 logins por mês (estimativa da pesquisa de infra, seção 5.3) = ~0,39 a ~0,65 milhão de ms, 1,3% a 2,2% dos 30 milhões incluídos [S2]. Espera de D1 é I/O e não conta [S10].
- **Free:** 10 ms de CPU [S1] é menos que o mais barato que medi (~29 ms). Relatos de comunidade de "exceeded CPU" no cadastro com hash forte existem, mas só os vi em resultado de busca e não li as páginas (Não verificado).
- **Ordem da OWASP:** Argon2id primeiro, scrypt se não houver Argon2id, bcrypt só para legado, PBKDF2 para quem precisa de FIPS-140 [S30]. **Inferência:** com o que foi lido, as duas opções que combinam "configuração listada pela OWASP" e "roda no Workers Paid" são Argon2id em JS (m=19 MiB, t=2, p=1) e scrypt de `node:crypto` (N=2^15, r=8, p=3, ou N=2^14, r=8, p=5). Qual usar depende de quanto o dono pesa a auditoria do `@noble/hashes` (que excluiu o argon2 [S81]) contra o scrypt nativo.
- **Boas práticas que valem para qualquer uma:** guardar algoritmo e custo junto de cada hash (formato PHC) e rehash no próximo login com sucesso [S30]; NIST: sal de no mínimo 32 bits, custo "tão alto quanto prático", e uma iteração extra de hash com chave guardada à parte (pepper) como SHOULD [S39].

## 2. Sessão

**Conclusão curta.** Não existe um padrão único para "offline até um dia com fila": as fontes dão (a) cookie de sessão opaco com estado no servidor (o mais recomendado por OWASP e IETF para navegador), (b) cookie assinado/cifrado de vida curta (sem ida ao banco, mas a revogação atrasa) e (c) JWT de acesso curto mais refresh rotativo (padrão OAuth; no navegador exige onde guardar o refresh). O que muda no Workers é onde mora o estado e quanto custa lê-lo a cada requisição.

### 2.1 Os padrões e o que implicam em Workers

| Padrão | O que dizem as fontes | Implicação em Workers |
|---|---|---|
| **A. Cookie HttpOnly + sessão opaca no D1** | OWASP: ID de sessão com no mínimo 64 bits de entropia, CSPRNG de 128 bits recomendado [S32]; ASVS 7.2.3: token de referência com 128 bits [S38]; ASVS 7.4.1: encerrar invalida no backend [S38]. IETF RFC 10017: BFF "strongly recommended" para aplicações de negócio, com cookie `Secure`, `HttpOnly`, `SameSite=Strict` e prefixo `__Host-Http-` [S42]. Better Auth: padrão de 7 dias, renova a cada `updateAge` de 1 dia, estado no banco [S55][S57] | Uma leitura no D1 por requisição autenticada; D1 tem limite de 1.000 consultas por invocação no Paid [S24] e 25 bilhões de linhas lidas incluídas por mês [S23]; réplicas de leitura só com a API de Sessions e **sem réplica na América do Sul** (ENAM, WNAM, WEUR, EEUR, APAC, OC) [S26]; latência do D1 a partir do Brasil: Não verificado. Inferência: com banco de controle, são dois saltos (sessão no controle, depois o D1 da Empresa) |
| **B. Cookie assinado ou cifrado, sem ida ao banco (cache de sessão)** | Better Auth `cookieCache`: `compact` (HMAC-SHA256), `jwt` (HS256) ou `jwe` (A256CBC-HS512), com `maxAge`; "revoked sessions may remain active on other devices until the cookie cache expires" [S57]. Aviso de segurança do Better Auth (Médio): sessões revogadas continuavam válidas com armazenamento secundário ou cache de cookie, corrigido na 1.7.16 [S69]. ASVS 7.4.1: token autocontido precisa de lista de revogados, data de corte por usuário ou rotação de chave por usuário [S38] | Zero leituras no D1 enquanto o cache vale; revogação (Admin desativa usuário) só vale no fim do `maxAge` |
| **C. JWT de acesso curto + refresh token rotativo** | RFC 9700 §2.2.2: refresh token de cliente público "MUST be sender-constrained or use refresh token rotation"; na rotação cada refresh emite novo token, o anterior é invalidado, e a apresentação de um token já usado revoga o ativo [S41]. OWASP: não guardar tokens de sessão em localStorage nem IndexedDB (XSS lê tudo) [S36]. RFC 10017: token mantido no navegador é o padrão "vulnerable to all attack scenarios" [S42] | Onde guardar o refresh no PWA: em cookie HttpOnly (volta ao padrão A/B) ou em IndexedDB (contra a recomendação da OWASP). Inferência: em rede móvel ruim, a resposta do refresh pode se perder e o reenvio do token já consumido parece reuso e derruba a sessão inteira (nenhuma fonte lida trata de tolerância a reenvio); o RFC 9700 é para OAuth de terceiros, aqui seria analogia |
| **D. KV como armazenamento de sessão** | KV é "eventually-consistent"; mudanças podem levar "up to 60 seconds or more" para outros locais; "not ideal" onde se precisa de operações atômicas [S20]; escrita na mesma chave 1 por segundo [S22]; Paid: 10 milhões de leituras e 1 milhão de escritas incluídas por mês, US$ 5 por milhão de escritas a mais [S21]. Better Auth: KV "can't meet the `secondaryStorage` contract" (eventual, TTL mínimo de 60 s, sem atomicidade) [S56] | Serve para dado que tolera atraso (configuração por Empresa), não para sessão com logout imediato (Inferência) |
| **E. Sessão em Durable Object (um por usuário)** | DO tem armazenamento "strongly consistent" junto do objeto e nome único global [S18]; a doc manda dividir por fronteira natural (por usuário) e não usar um DO global [S19]; preço: 1 milhão de requisições e 400.000 GB-s por mês incluídos, US$ 0,15 por milhão a mais [S17] | Não pesquisei a fundo; Inferência: dá revogação forte, mas é um salto a mais e um objeto por usuário |

### 2.2 App que trabalha offline até um dia e envia uma fila depois

- **Fato [S39]:** NIST SP 800-63B-4 reautenticação: AAL1, total de no máximo 30 dias (SHOULD) e inatividade opcional; AAL2, total de no máximo 24 h e inatividade de no máximo 1 h (SHOULD); AAL3, total de no máximo 12 h (SHALL) e inatividade de 15 min (SHOULD). No AAL2, vencida a inatividade e não o total, o verificador pode aceitar só senha ou biometria para reautenticar. Cookie "lembrar de mim" não substitui autenticação, salvo esse caso do AAL2. Segredo de sessão persistente: "SHOULD NOT". O vencimento do cookie não pode ser o que impõe o timeout.
- **Fato [S32]:** OWASP: ociosidade de 2 a 5 min para alto valor e 15 a 30 min para baixo risco; para absoluto, "between 4 and 8 hours" no exemplo de usuário de escritório de dia inteiro; expiração imposta no servidor; ID de sessão renovado após mudança de privilégio. **Fato [S38]:** ASVS exige timeouts documentados e justificativa de desvio do NIST (7.1.1, 7.3.1, 7.3.2, nível 2); não dá números.
- **Inferência (tensão):** o servidor não vê a ociosidade enquanto o app está offline; então o timeout de ociosidade só pode ser aplicado quando a fila sobe. Um registro criado com sessão válida pode chegar depois com a sessão vencida. As alternativas que as fontes permitem montar, sem decidir: (1) vida absoluta da sessão maior que o dia offline mais margem; (2) ao receber 401 no envio, pedir novo login sem apagar a fila (a fila não guarda token); (3) assinar cada item da fila com a chave de aparelho da pesquisa de PWA (seção 7 dela) para o servidor validar o item e exigir só a reautenticação do usuário. Cada uma troca segurança por conveniência de forma diferente.
- **Fato [S53]:** o ITP do Safari apaga IndexedDB, localStorage, cache e service workers (e cookies criados em JavaScript) após 7 dias sem interação, mas "the first-party domain of home screen web applications is exempt"; o dado de web app da Tela de Início "is kept isolated from Safari". **Fato [S84]:** o helper de cookie do Hono rejeita `maxAge` acima de 400 dias. **Inferência:** no iPhone o login acontece dentro do app instalado, não no Safari; cookie `Set-Cookie` HttpOnly do servidor não é "criado em JavaScript".

### 2.3 `app.` e `painel.` no mesmo domínio: cookie, CSRF e CORS

| Ponto | O que vale | Rótulo |
|---|---|---|
| Origem x site | `app.exemplo.com.br` e `painel.exemplo.com.br` são **mesmo site** (mesmo esquema e mesmo eTLD+1) e **origens diferentes** (hostname diferente) | Fato [S52] |
| Atributo `Domain` | sem `Domain` o cookie é "host-only"; com `Domain` vale para o domínio e todos os subdomínios | Fato [S49] |
| Recomendação de escopo | OWASP: deixar `Domain` sem definir; valor permissivo expõe sessão entre hosts; não misturar aplicações de níveis de segurança diferentes no mesmo domínio [S32]. NIST: cookie acessível ao mínimo de hosts e caminhos, `__Host-` e `Path=/` (SHOULD), `Secure` (SHALL), `HttpOnly` e `SameSite=Lax` ou `Strict` (SHOULD) [S39]. Better Auth: cookies são host-only por padrão e cada domínio tem sessão própria; `crossSubDomainCookies` é opcional [S55] | Fato |
| `__Host-` | exige `Secure`, `Path=/` e **sem `Domain`**; OWASP: o cookie `__Host-` "cannot be (over)written from another subdomain" [S33]; existe também `__Host-Http-` [S49][S42] | Fato |
| Consequência de `__Host-` | `app.` e `painel.` terão sessões separadas; quem usar os dois (por exemplo um Supervisor) faz dois logins ou precisa de um fluxo de troca de token | Inferência |
| SameSite | é escopado ao domínio registrável, "not the origin"; hosts irmãos são "same-site"; SameSite é defesa em profundidade, "does not replace a proper CSRF defense in most deployments" [S33]; `Lax` padrão permite POST nos 2 primeiros minutos após o cookie ser definido em alguns navegadores [S49] | Fato |
| CSRF | conferir `Origin` por igualdade com a origem esperada (cuidado com `exemplo.com.br.atacante.com`); `Sec-Fetch-Site` é o sinal mais útil, `same-origin` passa e `same-site` só se a ameaça confiar em subdomínios irmãos; a conferência de `Origin` é obrigatória como reserva; CORS com regex de todos os subdomínios é menos seguro (tomada de subdomínio) [S33]. Valores de `Sec-Fetch-Site`: `cross-site`, `same-origin`, `same-site`, `none`; cabeçalho que o navegador define e o script não altera [S51] | Fato |
| Middleware `csrf` do Hono | confere `Origin` e `Sec-Fetch-Site` (basta um passar), **só** em métodos inseguros com tipo `application/x-www-form-urlencoded`, `multipart/form-data` ou `text/plain`; padrão de `secFetchSite` é só `same-origin` [S86]. Inferência: um POST JSON não passa por essa checagem; ele depende de preflight/CORS ou de cabeçalho próprio | Fato / Inferência |
| CORS | se cada app só chama a própria origem, não há CORS (Inferência). Se chamar a outra: `Access-Control-Allow-Origin` explícito (sem `*` com credenciais), `Access-Control-Allow-Credentials: true`, `Vary: Origin`; preflight nunca leva credenciais e pode ser guardado por `Access-Control-Max-Age` (padrão 5 s; cada navegador tem teto) [S50]. O middleware `cors` do Hono tem `origin` padrão `*` [S87] | Fato |
| Better Auth | confere `Origin` de toda requisição, bloqueia navegação cross-site sem cookie no primeiro login (Fetch Metadata), `trustedOrigins` aceita `https://*.exemplo.com.br`; chamadas diretas a `auth.api` pulam essas checagens [S55] | Fato |
| Hono 5.0.0 (hoje) | cookies assinados passam a incluir o nome do cookie na assinatura; os da v4 "fail verification in v5" [S88] | Fato |

## 3. Bibliotecas

**Conclusão curta.** O Better Auth cobre quase tudo que se pediu (D1, Drizzle, hash trocável, passkey, TOTP, username, rate limit) e está muito ativo, mas tem quatro pontos que só teste fecha: e-mail obrigatório no cadastro, transações no D1, multi-banco e a superfície de avisos de segurança. A opção à mão (`jose`, `@simplewebauthn/server`, `otpauth`, helpers do Hono) roda no workerd local; o que se ganha em controle se paga em código de sessão, bloqueio e recuperação para escrever e manter.

### 3.1 Better Auth 1.7.30

| Pergunta | Resposta | Rótulo |
|---|---|---|
| Roda em Workers com D1? | Sim. O guia da Cloudflare: `nodejs_compat` por padrão desde 04/08/2026; `process.env` desde a data 01/04/2025; Workers "don't allow I/O across requests", então conexão em escopo de módulo (pool) não funciona; passar `waitUntil` como `advanced.backgroundTasks.handler` [S56]. `database: env.DB` direto; o adaptador Kysely embutido cobre "SQLite/D1" [S59]. O exemplo Hono monta o Better Auth **por requisição** (`auth(env).handler(c.req.raw)`), mas com Neon/Postgres, não D1 [S65] | Fato |
| Migração do D1 | "Cloudflare D1 can only be queried through a Cloudflare Worker, so the CLI cannot access it directly"; rodar `getMigrations`/`runMigrations` num endpoint do Worker e "Protect or remove this endpoint in production"; com Drizzle, `npx auth@latest generate` e `drizzle-kit` [S59][S60] | Fato |
| Hash de senha padrão | scrypt [S55][S64]. No código de `@better-auth/utils` 0.5.3: N=16384, r=16, p=1, dkLen=64, `normalize("NFKC")`; versão padrão usa `@noble/hashes` (JS), a condição de exportação `node` usa `node:crypto` [S73][S71]; o issue #8456 foi fechado em 09/03/2026 [S72] | Fato |
| Dá para trocar? | Sim: `emailAndPassword.password.hash` e `verify`; a doc dá exemplo com `@node-rs/argon2` (Argon2id, 64 MiB, t=3, p=4) [S64]. Tamanho padrão da senha: mínimo 8, máximo 128 [S64]. Inferência: o exemplo nativo não serve para Workers; seria preciso um hasher em JS ou WASM pré-compilado | Fato / Inferência |
| Passkey | pacote `@better-auth/passkey`, "powered by SimpleWebAuthn"; `rpID`, `rpName`, `origin` (lista); com `rpID` compartilhado entre subdomínios as origens precisam estar listadas exatamente, curinga não conta; tabela `passkey`; `userVerification` padrão `preferred` [S61]. Aviso de segurança (Baixo): a verificação não impunha origem nem `userVerification` sem `origin` explícito, corrigido na 1.7.16 [S69] | Fato |
| Passkey como 2º fator | a doc do plugin descreve passkey como login sem senha e **não diz** se serve de segundo fator [S61]; o plugin de 2FA lista TOTP, OTP por e-mail/SMS e códigos de backup, sem passkey [S62] | Fato (silêncio da doc) |
| TOTP / 2FA | TOTP é o método padrão, passo de 30 s; códigos de backup "stored in the database", removidos após o uso (se são cifrados ou com hash: não dito); `trustDevice` lembra o aparelho por 30 dias; ativar 2FA exige a senha; trava por falhas repetidas com 429 `ACCOUNT_TEMPORARILY_LOCKED` (limiares não aparecem na página); `/two-factor/*` limitado a 3 requisições em 10 s [S62][S58] | Fato |
| Limite de tentativas | padrão 100 requisições em 10 s por rota; `/sign-in/email` 3 em 10 s; armazenamento padrão em **memória** ("may not be suitable... in serverless"); alternativas: banco, armazenamento secundário e `customStorage.consume` (verifica e incrementa numa operação) [S58]. No Workers o IP não vem em `X-Forwarded-For`: sem `advanced.ipAddress.ipAddressHeaders: ["cf-connecting-ip"]` há "one shared bucket per path" [S56]. Aviso GHSA-p6v2-xcpg-h6xw (Alto, 7,3; publicado em 15/05/2026): IPv6 contado por endereço permitia contornar o limite; corrigido na 1.4.17, e hoje IPv6 é agrupado por /64 [S70][S58]. Bloqueio **por conta** no login com senha: não achei na doc lida | Fato / Não verificado |
| Login por nome de usuário | plugin `username`: `signIn.username`, minúsculas por padrão, 3 a 30 caracteres, só letras, números, `_` e `.`, `displayUsername`, `immutableUsername`, endpoint de disponibilidade que pode ser desligado contra enumeração [S63]. **Mas** `signUp.email` exige `name`, `email` e `password` [S64]; se dá para cadastrar sem e-mail real (e-mail sintético): a doc não diz | Fato / Não verificado |
| Funciona com Drizzle? | Sim: `@better-auth/drizzle-adapter` com `provider: "sqlite"`; junções a partir da 1.4.0 com opção; peer `drizzle-orm ^0.45.2 \|\| >=1.0.0-rc.1 <2` [S60][S54] | Fato |
| Transações no D1 | o D1 rejeita comandos de controle de transação; `batch()` roda tudo "in one SQLite transaction" [S25]; no Drizzle, `db.transaction()` no D1 (emite `BEGIN`) é a issue #4212, **aberta** com rótulo de prioridade, último comentário de mantenedor em 30/08/2025 [S74]. A doc do Better Auth não trata de transações no D1 [S59][S60]; o efeito em fluxos de várias escritas: Não verificado | Fato / Não verificado |
| Banco de controle + banco por Empresa | a doc **não cobre** multi-tenant nem banco dinâmico (a página de multi-tenant retornou 404; a de banco só mostra uma instância passada em `betterAuth({ database })`) [S59]. `user` e `session` aceitam `additionalFields` [S59]. **Inferência:** as tabelas de autenticação (user, session, account, verification, passkey, twoFactor, rateLimit) poderiam morar no D1 de controle, com a Empresa em um campo extra da sessão, e o banco da Empresa seria resolvido depois; nada nas fontes confirma nem nega. Também: usuário/e-mail único em todas as Empresas, já que o login não pergunta a Empresa | Não verificado |
| Manutenção | 1.7.30 em 07/12/2026, 32 versões estáveis em ~90 dias [S54]; MIT, 31 mil estrelas [S66]; "Better Auth is joining Vercel" em 07/07/2026, com a frase de que a Vercel "shares our commitment to keeping auth open source" (o texto não fala de licença nem de compromisso específico de suporte) [S67]; mantém o Auth.js desde 22/09/2025, com "security patches and urgent issues" [S68]. Boletim de 03/11/2026: **12 avisos** corrigidos na 1.7.16 e 1.8.0-beta.5 (1 crítico em `@better-auth/expo`, 2 altos, 8 médios, 1 baixo em passkey); entre os médios, revogação de sessão com cache de cookie ou armazenamento secundário, limite de tentativas de OTP e IDs do MySQL [S69] | Fato |
| Leitura da Inferência | Release e correção rápidas, e superfície grande; fixar versão e ler os avisos a cada atualização | Inferência |

### 3.2 À mão: `jose`, `@simplewebauthn/server`, `otpauth`, helpers do Hono

| Peça | Roda no Workers? | Evidência |
|---|---|---|
| `jose` 6.3.1 | Sim | README lista "Cloudflare Workers", zero dependências, usa Web Crypto e Fetch [S75]; no workerd local, HS256, ES256 e EdDSA assinaram e verificaram [M3] |
| `@simplewebauthn/server` 14.1.0 | Provável | README: "other compatible runtimes (Cloudflare Workers, Bun, etc...)" [S77]; a página de docs do pacote lista só Node 22+ e Deno 2.4+ [S76]; no workerd local, `generateRegistrationOptions` e `generateAuthenticationOptions` funcionaram [M3]; **a verificação com credencial real não foi testada**. `expectedOrigin` e `expectedRPID` aceitam arrays; o contador "should only ever increment", mas alguns autenticadores (Touch ID no macOS) informam sempre 0; o projeto "is not currently open to external contributions" [S76][S77] |
| `otpauth` 9.6.0 | Sim | README cita Node, Deno, Bun e navegadores (Workers não citado) [S78]; no workerd local gerou e validou TOTP (SHA1, 6 dígitos, 30 s) [M3] |
| Hono 5.0.0: `hono/cookie`, `hono/jwt`, `csrf`, `cors` | Sim (é o framework de Workers) | cookie assinado = HMAC SHA-256 por Web Crypto, opção `prefix: 'host' \| 'secure'` que lança erro se `__Host-` for usado com `Domain` ou `Path` diferente de `/`, teto de 400 dias [S84]; `hono/jwt` exige `alg` (HS, RS, PS, ES e EdDSA), `iss` **não** é conferido se não for informado, `aud`, `exp`, `nbf` e `iat` conferidos [S85]; `csrf` e `cors` na seção 2.3 |

Outras bibliotecas (estado hoje): **Lucia** obsoleto desde 03/2025, o site foi atualizado em 07/2026 e indica o livro "Auth Book" e um arquivo de código único como substituto [S83]; **oslo** e **@oslojs/*** com selo de obsoleto no npm [S54]; **Auth.js** mantido pela equipe do Better Auth, que recomenda Better Auth para projetos novos [S68] (suporte do Auth.js a Workers e D1: não pesquisei); **hono-rate-limiter** existe, mas o README lido não fala de Workers [S91]. Cloudflare Access para o painel e bibliotecas OAuth como Arctic: não pesquisei.

### 3.3 Comparação (sem decidir)

| | Better Auth | À mão (`jose` + SimpleWebAuthn + `otpauth` + Hono) |
|---|---|---|
| Sessão, cookies, CSRF por origem | prontos e configuráveis [S55][S57] | escrever (sessão opaca no D1 é pouco código; revogação, renovação e logout também) |
| Hash de senha | scrypt fraco por padrão (N·r·p = 262.144, medido a ~51 ms local) [S73][M2]; trocável, mas o exemplo oficial é nativo | escolha livre (seção 1) |
| Passkey, TOTP, recuperação | plugins prontos; 2º fator por passkey não documentado [S61][S62] | escrever o fluxo (SimpleWebAuthn já cobre a criptografia) |
| Limite de tentativas | por IP e rota, com armazenamento a escolher; por conta: não visto [S58] | escrever (seção 6) |
| Banco de controle + por Empresa | não documentado [S59] | sob controle total |
| Risco | vários avisos de segurança por mês de vida do projeto [S69][S70]; dono mudou em 07/2026 [S67] | o risco é do código próprio |
| E-mail obrigatório | sim no cadastro [S64] | não |

## 4. Passkey (WebAuthn) em PWA

**Conclusão curta.** No Android (Chrome) é suportado; no iPhone em Tela de Início provavelmente funciona, mas só achei relatos de falha e nenhuma fonte oficial. O RP ID no domínio pai já vale para `app.` e `painel.`; Related Origin Requests é para domínios registráveis diferentes. A passkey sincroniza entre aparelhos do mesmo usuário e, com verificação do usuário, pode ser o segundo fator (ou o login inteiro).

- **Android, Chrome:** **Fato [S47]:** "Chrome on Android OS 9 or higher supports passkeys"; criadas no Google Password Manager por padrão, que sincroniza e cifra de ponta a ponta; no Android 14 ou superior o usuário pode escolher outro gerenciador. A página não fala de WebAPK ou PWA. **Inferência:** o WebAPK abre o site no Chrome (a pesquisa de PWA lista a fonte), então o WebAuthn do Chrome vale; confirmar em aparelho.
- **iPhone, Safari, modo standalone:** **Fato [S46]:** o Apple Passwords (padrão de plataforma) existe no iOS 16 e superior. A página de suporte da Apple lida não trata de web app da Tela de Início [falha, ver Fontes]. **Fato [S48]:** tópico do fórum de desenvolvedores da Apple (fev/2026, iPhone SE, iOS 18.6.2, sem resposta da Apple) relata, ao abrir páginas de login com passkey por atalho da Tela de Início: diálogo de passkey duplicado, login que não avança até tocar no campo, e segunda tentativa em que só aparece o preenchimento de senha; o autor diz que ocorre também no Safari comum, com menos frequência. Um demo de PWA de terceiros afirma criar passkey na Tela de Início (resultado de busca, não li): Não verificado.
- **RP ID para `app.` e `painel.`:** **Fato [S43]:** o RP ID "must be equal to the origin's effective domain, or a registrable domain suffix"; logo, `exemplo.com.br` vale para os dois subdomínios, sem configuração extra. **Fato [S43][S44][S45]:** Related Origin Requests (ROR): arquivo JSON em `https://{RP ID}/.well-known/webauthn` com `origins`; clientes "MUST support at least five registrable origin labels"; o limite é contado em rótulos (eTLD+1), não em origens; Chrome e Safari suportam, Firefox "still considering" em 01/2026; origens que já casam com o RP ID não entram na lista; detectar por `getClientCapabilities()` (`relatedOrigins`). **Inferência:** ROR só entra se um dia houver um domínio registrável diferente.
- **Consequências do RP ID no domínio pai (Inferência):** qualquer subdomínio entra no escopo da credencial, então o servidor precisa conferir a origem contra uma lista (o `@simplewebauthn/server` aceita array em `expectedOrigin` [S76]; o aviso do Better Auth sobre origem não imposta [S69] mostra o risco); a credencial fica presa ao RP ID (a fonte diz que a credencial é escopada ao RP ID [S43]), então trocar de domínio depois perde as passkeys, salvo ROR ou novo cadastro, o que amarra esta decisão à do domínio definitivo (pesquisa de infra, seção 4.1).
- **Sincronização e prender a um aparelho:** **Fato [S43]:** BE (elegível a backup) é propriedade permanente da credencial e define a "multi-device credential"; BS (estado de backup) muda. **Fato [S47]:** Google Password Manager sincroniza passkeys; a pesquisa de PWA já registrou iCloud Keychain (Apple) e o fato de BE não mudar. **Fato [S39]:** NIST: syncable authenticators valem até o AAL2 e não no AAL3; o verificador "MAY use the Backup Eligible flag to restrict syncable authenticators"; não basear aceitação no BS em aplicação pública; "assume any syncable authenticator may be shared" em contexto público; sem atestado não deve bloquear uso amplo. **Inferência:** passkey de plataforma identifica o usuário, não o aparelho; só dá para exigir "uma credencial por aparelho" rejeitando BE=1 (o que na prática deixa só chaves de hardware, a confirmar) ou usando a chave WebCrypto de aparelho da pesquisa de PWA (seção 7). Se Android e iPhone criam credencial com BE=0: Não verificado (lacuna 11 da pesquisa de PWA).
- **Passkey como segundo fator no painel:** **Fato [S34]:** OWASP: preferir autenticadores resistentes a phishing (FIDO2/WebAuthn); a passkey "can provide phishing-resistant MFA" combinando posse da chave privada e verificação local; exigir verificação do usuário e conferir o flag no servidor; "a touch confirming user presence alone is not a second factor". **Fato [S39]:** NIST: com o flag UV falso o autenticador deve ser tratado como de fator único; o verificador deve pedir UV como "preferred" e conferir o flag. **Fato [S43]:** o UV só pode ser tratado como fator quando `uvInitialized` for verdadeiro. **Inferência:** há dois desenhos possíveis: passkey com UV como o login inteiro (posse + biometria/PIN) ou senha + passkey com `userVerification: 'required'` como segundo passo; o primeiro é nativo no Better Auth, o segundo a doc não descreve e à mão é só um estado a mais.

## 5. Segundo fator (TOTP)

**Conclusão curta.** `otpauth` roda em Workers. O que a OWASP e o ASVS pedem para TOTP e recuperação é concreto e dá para seguir no D1 com AES-GCM e um segredo do Worker; o ponto fraco é que a chave de cifra e o banco ficam na mesma conta Cloudflare. TOTP é phishable e exige recuperação; passkey com UV é resistente a phishing, mas sincroniza.

- **Bibliotecas:** `otpauth` 9.6.0 (SHA1/256/512 e SHA3; exemplos com 6 dígitos e 30 s; `validate({ window: 1 })` devolve o delta ou `null`; builds `slim` e `bare`; menciona que janela pequena limita força bruta) [S78], rodou no workerd [M3]; `otplib` 13.6.0 existe e não foi testado [S54]; Better Auth traz TOTP pronto [S62].
- **Regras para TOTP (Fato [S34][S37]):** semente cifrada, "ideally with a key held in a hardware security module (HSM)", decifrada só na verificação, nunca devolvida ao cliente depois do cadastro; passo de 30 s (RFC 6238); aceitar o passo atual e no máximo um anterior; rejeitar código já aceito para o usuário mesmo dentro da janela; semente exposta exige novo cadastro, trocar senha não invalida; ASVS: TOTP de uso único (6.5.1), semente por CSPRNG (6.5.3), vida máxima de 30 s (6.5.5), tempo vindo de fonte confiável (6.5.8, nível 3).
- **Guardar o segredo no D1 (Fato + Inferência):** OWASP Cryptographic Storage: AES com chave de 128 bits ou mais (ideal 256), modos autenticados primeiro (GCM, CCM), chave guardada longe do dado, envelope (KEK cifra DEK), rotação [S35]. O WebCrypto do Workers tem AES-GCM com `encrypt`, `decrypt`, `generateKey` e `importKey` [S3]. Segredos do Worker são variáveis cifradas, não aparecem mais no Wrangler nem no painel depois de definidos, e `wrangler secret put` cria uma versão nova e a publica na hora; o Secrets Store é beta [S11]. **Inferência:** o desenho mínimo é AES-256-GCM com IV único por cifragem, a chave num segredo do Worker e um identificador de chave junto do texto cifrado para rotacionar; quem leva o D1 e o segredo leva todas as sementes (a OWASP sugere KMS/HSM, que esta pesquisa não avaliou). O Better Auth manda cifrar sementes importadas "with your auth secret" [S62] e depende de `@noble/ciphers` [S54] (Inferência: é o que ele faz com as geradas).
- **Códigos de recuperação:** **Fato [S34]:** emitir "single-use recovery codes" no cadastro do MFA; quantidade não especificada. **Fato [S37]:** ASVS 6.5.2: segredos de consulta com menos de 112 bits de entropia (19 caracteres alfanuméricos) devem ser guardados com hash de senha aprovado e sal de 32 bits; com 112 bits ou mais, hash comum; 6.5.4: ao menos 20 bits; uso único (6.5.1). **Fato [S39]:** NIST 4.2: código de recuperação com ao menos 64 bits de gerador aprovado, notificação ao assinante em toda recuperação, ao menos dois endereços de recuperação. **Fato [S62]:** no Better Auth os códigos ficam no banco e são removidos ao usar; formato, quantidade e hash não aparecem.
- **Quando o usuário perde o celular:** **Fato [S34]:** oferecer outro fator; código de recuperação por canal registrado, ou contato com o suporte com "rigorous identity verification"; exigir reautenticação com fator já cadastrado antes de trocar fator; avisar o usuário. **Fato [S39]:** NIST 4.3: autenticador perdido deve ser tratado como roubado e invalidado "promptly"; NIST: vincular mais de um autenticador a partir do AAL2 para recuperação. **Fato [S38][S37]:** ASVS 7.4.3 e 7.4.5: oferecer encerrar as outras sessões após mudar fator e permitir ao administrador encerrar sessões; 6.5.6: qualquer fator deve poder ser revogado. Não fiz levantamento de práticas de fornecedores específicos; o que li são recomendações de OWASP, NIST e ASVS.
- **Passkey como único segundo fator, comparação (Inferência a partir dos fatos acima):** a passkey com UV resiste a phishing e dispensa guardar semente; mas sincroniza (a segurança da conta passa a depender do iCloud ou da conta Google) e a recuperação vira "cadastrar outra passkey" (NIST recomenda ao menos dois autenticadores). O TOTP funciona em qualquer celular, mas um site falso consegue repassar o código, e exige semente cifrada e códigos de recuperação. Ter os dois cobre a perda de um.

## 6. Bloqueio por tentativas e abuso

**Conclusão curta.** Nenhuma opção nativa faz bloqueio forte por conta sozinha: a regra nativa conta por IP e por data center; o binding conta por local e só tem janelas de 10 e 60 s; contagem forte por conta exige Durable Object (um por conta) ou contador no D1. Um desenho em camadas é possível (borda por IP, binding como amortecedor, DO ou D1 para a conta), a combinação cabe ao dono.

| Opção | Como conta | Consistência | Limites | Preço | Rótulo |
|---|---|---|---|---|---|
| **Regra de rate limiting (WAF) da zona** | por combinação de características; "Each data center maintains its own counters"; só os data centers do mesmo local geográfico compartilham; "Cloudflare does not support global rate limiting counters" [S15] | aproximada: "not designed to allow a precise number of requests", atraso de alguns segundos [S14] | Free: 1 regra, só IP, período de 10 s, bloqueio de 10 s; Pro: 2 regras, até 1 min, bloqueio até 1 h; Business: 5 regras, até 10 min, até 1 dia, "IP com suporte a NAT"; cabeçalho, cookie, corpo e conta só Enterprise [S14] | incluída no plano da zona: Free US$ 0, Pro US$ 20 a 25, Business US$ 200 a 250 por mês [S16] | Fato |
| **Binding de Rate Limiting dos Workers** | `limit({ key })`, chave qualquer (a doc recomenda IDs estáveis como usuário em vez de IP); `limit` por período de **10 ou 60 s**; contagem por local da Cloudflare [S12] | "eventually consistent", "permissive"; "for a strict global limit" usar Durable Objects [S12] | Wrangler 4.36.0 ou superior; GA em 19/09/2025 [S13]; máximo de bindings: não dito | **não consta** na doc nem no changelog: Não verificado [S12][S13] | Fato / Não verificado |
| **Durable Object, um por conta** | um objeto por login normalizado: contador no armazenamento do objeto | forte ("strongly consistent", nome único global) [S18] | soft limit de 1.000 req/s por objeto; a doc chama de "common mistake" usar um DO global [S19] | 1 milhão de requisições e 400.000 GB-s por mês incluídos; US$ 0,15 por milhão a mais; SQLite: linhas lidas, escritas e armazenadas [S17] | Fato |
| **Contador no D1 de controle** | linhas por conta e janela; `batch()` é uma transação [S25] | escrita vai ao primário [S26]; atomicidade por `batch()` [S25] | US$ 1,00 por milhão de linhas escritas acima de 50 milhões por mês [S23] | | Fato |
| **KV** | | eventual, 60 s ou mais; uma escrita por segundo na mesma chave [S20][S22] | | | Fato: não serve para contador |
| **Rate limit do Better Auth** | por IP e rota; chave por conta não vista | depende do armazenamento escolhido [S58] | seção 3.1 | | Fato |

- **Inferência:** a regra de borda por IP protege o Worker antes de gastar CPU de hash (a Free permite 1 regra de 10 s); contar falhas por conta exige DO ou D1; o binding de 10 ou 60 s não faz bloqueio de minutos. Um DO por nome de usuário inexistente também é criado se o servidor aceitar qualquer nome; deixar isso fora da conta é decisão de desenho. Não li fonte que confirme se a regra da zona vale para Worker em Custom Domain (só resultado de busca): Não verificado.
- **Regras de referência:** OWASP: contador de falhas associado à **conta** e não ao IP; bloqueio exponencial (começa em um segundo e dobra); o controle "máx. 2-3" listado na página trata do tempo de espera entre bloqueios e termina em bloqueio permanente (a página não dá número de tentativas); bloqueio pode virar negação de serviço contra a conta de outro, e a página sugere liberar o login pelo fluxo de "esqueci a senha"; mensagem de erro igual para todos os casos [S31]. NIST: rate limiting obrigatório, no máximo 100 falhas consecutivas por autenticador e conta, "upper bound" que o provedor pode reduzir [S39]. ASVS 6.3.1 (nível 1): controles contra força bruta e credential stuffing documentados [S37].
- **Turnstile no login:** **Fato [S29][S28][S27]:** carregar `https://challenges.cloudflare.com/turnstile/v0/api.js`, renderizar implícito (classe `cf-turnstile` e chave do site) ou explícito (`turnstile.render`); o token vai no campo `cf-turnstile-response`; o servidor valida com `POST https://challenges.cloudflare.com/turnstile/v0/siteverify` (`secret` e `response` obrigatórios, `remoteip` e `idempotency_key` opcionais); resposta traz `success`, `hostname`, `action`, `cdata`; token válido por 300 s e de uso único, com a ressalva de que validações simultâneas podem passar antes do estado propagar; timeout sugerido de 10 s; sem chamar o `siteverify` a análise mostra zeros. Plano gratuito: 20 widgets por conta, 10 hostnames por widget, verificações ilimitadas, 7 dias de análise. **Fato [S31]:** OWASP trata CAPTCHA como defesa em profundidade e sugere exigir depois de poucas falhas. **Inferência:** exigir Turnstile só após N falhas ainda precisa do contador por conta; Turnstile dentro do PWA em modo standalone no iPhone: Não verificado.

## 7. Recomendações de referência (números)

NIST SP 800-63B-4 é a revisão 4 **final**, de 31/07/2025, e substitui a SP 800-63B de 02/03/2020 [S40]. Números do texto [S39], da OWASP [S30][S31][S32], do ASVS 5.0 [S37][S38] e do padrão do Better Auth [S64].

| Tema | OWASP (cheat sheets) | NIST SP 800-63B-4 | ASVS 5.0 | Better Auth |
|---|---|---|---|---|
| Tamanho mínimo | "shorter than 8 ... weak" com MFA; "shorter than 15 ... weak" sem MFA | senha de fator único: no mínimo **15** (SHALL); com MFA: no mínimo **8** (SHALL) | 6.2.1 (nível 1): no mínimo 8, "15 strongly recommended" | mínimo 8 |
| Tamanho máximo | no mínimo 64 | permitir no mínimo **64** (SHOULD); cada ponto de código Unicode conta 1 | 6.2.9 (nível 2): permitir 64 ou mais | máximo 128 |
| Composição | nenhuma exigência de maiúscula, número ou símbolo | "SHALL NOT impose other composition rules" | | |
| Senhas comuns | bloquear comuns e vazadas (Pwned Passwords, SecLists) | comparar a senha inteira com lista de bloqueio de valores comuns, esperados ou vazados (SHALL) | 6.2.4 (nível 1): as 3.000 mais comuns; 6.2.12 (nível 2): vazadas | |
| Troca periódica | evitar; trocar só em vazamento | "SHALL NOT require subscribers to change passwords periodically" | 6.2.10 (nível 2): não exigir | |
| Tentativas | contador por conta; bloqueio exponencial; sem números | rate limiting (SHALL); no máximo **100** falhas consecutivas | 6.3.1: documentado | 3 em 10 s no login; 100 em 10 s no geral |
| Armazenamento | Argon2id m=19 MiB, t=2, p=1 (ou m=46 MiB, t=1; 12 MiB, t=3; 9 MiB, t=4; 7 MiB, t=5); scrypt e PBKDF2 na seção 1; bcrypt fator mínimo 10, 72 bytes | com sal de ao menos 32 bits e custo "as high as practical"; pepper com chave guardada à parte (SHOULD) | | scrypt N=16384, r=16, p=1 [S73] |
| Sessão: identificador | no mínimo 64 bits de entropia; CSPRNG de 128 bits recomendado | segredo de sessão de ao menos 64 bits | 7.2.3: 128 bits | |
| Sessão: ociosidade | 2 a 5 min (alto valor), 15 a 30 min (baixo risco) | AAL1: opcional; AAL2: no máximo 1 h; AAL3: 15 min | 7.3.1: existir, por análise de risco | |
| Sessão: duração absoluta | exemplo de 4 a 8 h para usuário de dia inteiro | AAL1: 30 dias; AAL2: 24 h; AAL3: 12 h | 7.3.2: existir, por análise de risco | 7 dias, renova a cada 1 dia [S55][S57] |
| Cookie de sessão | `HttpOnly` obrigatório; `Secure`; `SameSite=Strict` (preferido) ou `Lax`; `__Host-` recomendado; `Domain` sem definir | `Secure` (SHALL), `HttpOnly`, `__Host-`, `SameSite` (SHOULD); sem dado pessoal em claro | | `HttpOnly`, `Secure` em https, `SameSite=Lax` por padrão |
| Renovação | renovar o ID após mudança de privilégio (obrigatório) | atividade zera a ociosidade; vencido qualquer um, a sessão termina | 7.2.4: novo token a cada autenticação | |

## Como medi (local, fora do repositório)

- **[M1]** Worker de teste em pasta temporária, `wrangler dev --local` (wrangler 4.172.0, `nodejs_compat`), endpoints que chamam `crypto.subtle.deriveBits` (PBKDF2), `scryptSync` de `node:crypto`, `@noble/hashes` 2.5.0 (`scrypt`, `argon2id`) e `hash-wasm` 4.13.0, cronometrando com `performance.now()` (em dev local os timers avançam [S9]). Windows 11, 12 threads. Uma ou duas execuções por ponto no workerd; sem repetição estatística.
- **[M2]** Script Node 24.12.0 na mesma máquina, mediana de 3 a 5 execuções (e `@noble/hashes`).
- **[M3]** Worker de teste com Hono 5.0.0, `jose` 6.3.1, `otpauth` 9.6.0 e `@simplewebauthn/server` 14.1.0; sem `nodejs_compat` (data de compatibilidade 2026-01-01) e com ele. Passou: `jose` HS256, ES256 e EdDSA; `otpauth` gerar e validar; `@simplewebauthn/server` gerar opções de registro e de autenticação. Não testado: verificação WebAuthn com credencial real.
- Nenhum arquivo dessas medições foi para o repositório; os processos locais foram encerrados.

## Lacunas que só teste resolve

| # | Lacuna | O que testar | Severidade |
|---|---|---|---|
| 1 | CPU real de cada opção de hash em Worker **Paid**, com memória | Implantar o Worker de teste e ler `$workers.cpuTimeMs` [S10] de scrypt (N=2^15, r=8, p=3 e N=2^14, r=8, p=5) e Argon2id JS (m=19 MiB, t=2); confirmar que 32 e 46 MiB não estouram o isolate de 128 MB (o workerd local não impõe) | Alta |
| 2 | Teto de PBKDF2 em produção hoje | Em Worker implantado, `deriveBits` com 100.001, 210.000 e 600.000; repetir com `crypto.pbkdf2` de `node:crypto` | Alta |
| 3 | Better Auth + D1: migração por endpoint, cadastro (cria user e account em mais de uma escrita) sem transação | Criar usuário, derrubar no meio, ver se sobra registro parcial; checar `batch()` | Alta |
| 4 | Better Auth com banco de controle + banco por Empresa; Empresa na sessão (`additionalFields`); cadastro por nome de usuário sem e-mail real | Protótipo com um D1 de controle, uma instância por requisição e o D1 da Empresa resolvido depois | Alta |
| 5 | Latência do D1 de controle a partir do Brasil, por requisição, e custo de dois saltos | Medir p50 e p95 de uma leitura de sessão em Worker implantado, com e sem cache de cookie | Média a Alta |
| 6 | Passkey no iPhone em Tela de Início e no Android instalado (WebAPK): registro, login, prompt duplicado, BE/BS, atestado | Aparelhos reais com iOS 26 ou 27 e Android; `userVerification: 'required'` | Alta |
| 7 | `@simplewebauthn/server` verificar credencial real no Workers, com RP ID pai e duas origens | Registrar em `app.` e autenticar em `painel.` | Média |
| 8 | Preço do binding de Rate Limiting; se a regra de borda vale para Custom Domain de Worker; contagem por local em colo brasileiro | Ler fatura/painel; teste de carga com 429 | Média |
| 9 | Refresh rotativo com resposta perdida (rede móvel ruim) | Simular perda da resposta e reenvio; ver se derruba a família | Média |
| 10 | Fila offline com sessão vencida: envio após 24 h, 401, reautenticação sem perder a fila | Teste de ponta a ponta no PWA | Alta |
| 11 | Revogação com `cookieCache` do Better Auth em versão 1.7.16 ou superior | Desativar usuário e medir quanto tempo a sessão ainda vale | Média |
| 12 | Hono 5.0.0 com `@hono/zod-validator` 0.9.1 e Drizzle; cookies assinados da v4 | Atualizar um esqueleto e rodar testes | Média |
| 13 | Turnstile no login dentro do PWA instalado (iPhone e Android); latência do `siteverify` no Brasil | Teste em aparelho | Média |
| 14 | TOTP: deriva de relógio em aparelhos reais; cifra AES-GCM da semente e rotação de chave | Teste com autenticadores reais e rotação simulada | Baixa a Média |
| 15 | Durable Object por conta: objetos criados para nomes inexistentes, custo e limpeza | Teste de carga com nomes aleatórios | Média |

## Fontes

Classificação: **P** = primária (documentação oficial, especificação, código do pacote, tracker do projeto); **S** = secundária (blog, fórum); **B** = resultado de busca que não li na íntegra (aparece no texto como Não verificado). Todas as páginas abaixo foram lidas em 08/12/2026.

Falhas e limites de leitura: a página de suporte da Apple sobre passkeys e a página da MDN sobre a API WebAuthn não trazem regras de `rp.id` nem de web app na Tela de Início; a página de multi-tenant do Better Auth, o exemplo de rate limiter com Durable Objects da Cloudflare e `cloudflare.com/plans` (preços) vieram 404 ou sem os dados (usei `cloudflare.com/plans/network-cdn.md`); o README do `hono-rate-limiter` não fala de Workers; o tópico 815784 do fórum da Apple respondeu 429 nas duas primeiras tentativas e abriu na terceira; os textos longos (WebAuthn Level 3 com ~500 mil caracteres, NIST SP 800-63B-4 com ~289 mil) foram lidos em partes; a seção 5.11.1 do W3C chegou completa, e a regra do RP ID veio em duas passagens diferentes do texto. O GitHub MCP estava fora do ar, então as páginas do GitHub foram lidas pela web.

| Id | Fonte | URL | Tipo |
|---|---|---|---|
| S1 | Cloudflare, limites dos Workers (modificada em 25/11/2026) | https://developers.cloudflare.com/workers/platform/limits/ | P |
| S2 | Cloudflare, preço dos Workers | https://developers.cloudflare.com/workers/platform/pricing/ | P |
| S3 | Cloudflare, Web Crypto | https://developers.cloudflare.com/workers/runtime-apis/web-crypto/ | P |
| S4 | Cloudflare, `node:crypto` | https://developers.cloudflare.com/workers/runtime-apis/nodejs/crypto/ | P |
| S5 | workerd, issue #1346 (teto de PBKDF2), última atividade 27/10/2026 | https://github.com/cloudflare/workerd/issues/1346 | P |
| S6 | Cloudflare, changelog dos Workers (scrypt em 03/07/2024) | https://developers.cloudflare.com/workers/platform/changelog/ | P |
| S7 | Cloudflare, padrões web (proibições de `eval` e WebAssembly) | https://developers.cloudflare.com/workers/runtime-apis/web-standards/ | P |
| S8 | Cloudflare, WebAssembly em Workers | https://developers.cloudflare.com/workers/runtime-apis/webassembly/ | P |
| S9 | Cloudflare, `performance` e timers | https://developers.cloudflare.com/workers/runtime-apis/performance/ | P |
| S10 | Cloudflare, Workers Logs (`$workers.cpuTimeMs`) | https://developers.cloudflare.com/workers/observability/logs/workers-logs/ | P |
| S11 | Cloudflare, segredos dos Workers | https://developers.cloudflare.com/workers/configuration/secrets/ | P |
| S12 | Cloudflare, binding de Rate Limiting | https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/ | P |
| S13 | Cloudflare, changelog "Rate Limiting in Workers is now GA" (19/09/2025) | https://developers.cloudflare.com/changelog/2025-09-19-ratelimit-workers-ga/ | P |
| S14 | Cloudflare, regras de rate limiting do WAF | https://developers.cloudflare.com/waf/rate-limiting-rules/ | P |
| S15 | Cloudflare, cálculo da taxa de requisições (contagem por data center) | https://developers.cloudflare.com/waf/rate-limiting-rules/request-rate/ | P |
| S16 | Cloudflare, planos de rede e CDN (preços Free, Pro e Business) | https://www.cloudflare.com/plans/network-cdn.md | P |
| S17 | Cloudflare, preço dos Durable Objects | https://developers.cloudflare.com/durable-objects/platform/pricing/ | P |
| S18 | Cloudflare, o que são Durable Objects | https://developers.cloudflare.com/durable-objects/concepts/what-are-durable-objects/ | P |
| S19 | Cloudflare, regras dos Durable Objects | https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/ | P |
| S20 | Cloudflare, como o KV funciona | https://developers.cloudflare.com/kv/concepts/how-kv-works/ | P |
| S21 | Cloudflare, preço do KV | https://developers.cloudflare.com/kv/platform/pricing/ | P |
| S22 | Cloudflare, limites do KV | https://developers.cloudflare.com/kv/platform/limits/ | P |
| S23 | Cloudflare, preço do D1 | https://developers.cloudflare.com/d1/platform/pricing/ | P |
| S24 | Cloudflare, limites do D1 | https://developers.cloudflare.com/d1/platform/limits/ | P |
| S25 | Cloudflare, API de Workers do D1 (`batch`, transações, Sessions) | https://developers.cloudflare.com/d1/worker-api/d1-database/ | P |
| S26 | Cloudflare, réplicas de leitura do D1 | https://developers.cloudflare.com/d1/best-practices/read-replication/ | P |
| S27 | Cloudflare, planos do Turnstile | https://developers.cloudflare.com/turnstile/plans/ | P |
| S28 | Cloudflare, validação do Turnstile no servidor (`siteverify`) | https://developers.cloudflare.com/turnstile/get-started/server-side-validation/ | P |
| S29 | Cloudflare, Turnstile no cliente | https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/ | P |
| S30 | OWASP, Password Storage Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html | P |
| S31 | OWASP, Authentication Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html | P |
| S32 | OWASP, Session Management Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html | P |
| S33 | OWASP, CSRF Prevention Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html | P |
| S34 | OWASP, Multifactor Authentication Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html | P |
| S35 | OWASP, Cryptographic Storage Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html | P |
| S36 | OWASP, HTML5 Security Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html | P |
| S37 | OWASP ASVS 5.0, V6 Autenticação | https://github.com/OWASP/ASVS/blob/master/5.0/en/0x15-V6-Authentication.md | P |
| S38 | OWASP ASVS 5.0, V7 Gestão de sessão | https://github.com/OWASP/ASVS/blob/master/5.0/en/0x16-V7-Session-Management.md | P |
| S39 | NIST SP 800-63B-4, texto | https://pages.nist.gov/800-63-4/sp800-63b.html | P |
| S40 | NIST CSRC, página da SP 800-63B-4 (final em 31/07/2025) | https://csrc.nist.gov/pubs/sp/800/63/b/4/final | P |
| S41 | IETF, RFC 9700 (OAuth 2.0 Security BCP) | https://www.rfc-editor.org/rfc/rfc9700.html | P |
| S42 | IETF, RFC 10017 (OAuth 2.0 para apps em navegador, BCP 212, 08/2026) | https://datatracker.ietf.org/doc/draft-ietf-oauth-browser-based-apps/ | P |
| S43 | W3C, Web Authentication Level 3 | https://www.w3.org/TR/webauthn-3/ | P |
| S44 | web.dev, Related Origin Requests | https://web.dev/articles/webauthn-related-origin-requests | P |
| S45 | passkeys.dev, Related Origins | https://passkeys.dev/docs/advanced/related-origins/ | P |
| S46 | passkeys.dev, passkeys no iOS e iPadOS | https://passkeys.dev/docs/reference/ios | P |
| S47 | Google, ambientes com suporte a passkeys | https://developers.google.com/identity/passkeys/supported-environments | P |
| S48 | Apple Developer Forums, tópico 815784 (passkey em atalho da Tela de Início, fev/2026) | https://developer.apple.com/forums/thread/815784 | S |
| S49 | MDN, `Set-Cookie` | https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie | P |
| S50 | MDN, CORS | https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS | P |
| S51 | MDN, `Sec-Fetch-Site` | https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Sec-Fetch-Site | P |
| S52 | web.dev, same-site e same-origin | https://web.dev/articles/same-site-same-origin | P |
| S53 | WebKit, Tracking Prevention | https://webkit.org/tracking-prevention/ | P |
| S54 | Registro do npm (versões e datas consultadas em 08/12/2026; dependências do `better-auth` e do `@better-auth/passkey`) | https://registry.npmjs.org/ | P |
| S55 | Better Auth, referência de segurança | https://better-auth.com/docs/reference/security | P |
| S56 | Better Auth, guia da Cloudflare | https://better-auth.com/docs/guides/cloudflare | P |
| S57 | Better Auth, gestão de sessão | https://better-auth.com/docs/concepts/session-management | P |
| S58 | Better Auth, rate limit | https://better-auth.com/docs/concepts/rate-limit | P |
| S59 | Better Auth, banco de dados | https://better-auth.com/docs/concepts/database | P |
| S60 | Better Auth, adaptador Drizzle | https://better-auth.com/docs/adapters/drizzle | P |
| S61 | Better Auth, plugin de passkey | https://better-auth.com/docs/plugins/passkey | P |
| S62 | Better Auth, plugin de 2FA | https://better-auth.com/docs/plugins/2fa | P |
| S63 | Better Auth, plugin de username | https://better-auth.com/docs/plugins/username | P |
| S64 | Better Auth, e-mail e senha | https://better-auth.com/docs/authentication/email-password | P |
| S65 | Hono, exemplo de Better Auth no Cloudflare | https://hono.dev/examples/better-auth-on-cloudflare | P |
| S66 | Repositório do Better Auth | https://github.com/better-auth/better-auth | P |
| S67 | Better Auth, "Better Auth joins Vercel" (07/07/2026) | https://better-auth.com/blog/better-auth-joins-vercel | P |
| S68 | Better Auth, "Auth.js is now part of Better Auth" (22/09/2025) | https://better-auth.com/blog/authjs-joins-better-auth | P |
| S69 | Vercel, boletim "Better Auth November 2026 security release" (03/11/2026) | https://vercel.com/kb/bulletin/better-auth-november-2026-security-release | P |
| S70 | OSV, GHSA-p6v2-xcpg-h6xw (rate limiter e IPv6, 15/05/2026) | https://osv.dev/vulnerability/GHSA-p6v2-xcpg-h6xw | P |
| S71 | better-auth/utils, PR #16 (módulo de senha com scrypt nativo, 09/03/2026) | https://github.com/better-auth/utils/pull/16 | P |
| S72 | better-auth, issue #8456 | https://github.com/better-auth/better-auth/issues/8456 | P |
| S73 | Pacote `@better-auth/utils` 0.5.3, arquivos `dist/password.mjs` e `dist/password.node.mjs` (tarball do npm, lido sem executar) | https://registry.npmjs.org/@better-auth/utils/0.5.3 | P |
| S74 | Drizzle, issue #4212 (transações no D1) | https://github.com/drizzle-team/drizzle-orm/issues/4212 | P |
| S75 | `jose`, repositório | https://github.com/panva/jose | P |
| S76 | SimpleWebAuthn, documentação do pacote de servidor | https://simplewebauthn.dev/docs/packages/server | P |
| S77 | SimpleWebAuthn, repositório | https://github.com/MasterKale/SimpleWebAuthn | P |
| S78 | `otpauth`, repositório | https://github.com/hectorm/otpauth | P |
| S79 | `hash-wasm`, repositório | https://github.com/Daninet/hash-wasm | P |
| S80 | `hash-wasm`, issue #58 (Edge e Workers) | https://github.com/Daninet/hash-wasm/issues/58 | P |
| S81 | `@noble/hashes`, repositório | https://github.com/paulmillr/noble-hashes | P |
| S82 | `argon2-cloudflare`, repositório | https://github.com/glotlabs/argon2-cloudflare | P |
| S83 | Lucia, site | https://lucia-auth.com/ | P |
| S84 | Hono, helper de cookie | https://hono.dev/docs/helpers/cookie | P |
| S85 | Hono, middleware JWT | https://hono.dev/docs/middleware/builtin/jwt | P |
| S86 | Hono, middleware CSRF | https://hono.dev/docs/middleware/builtin/csrf | P |
| S87 | Hono, middleware CORS | https://hono.dev/docs/middleware/builtin/cors | P |
| S88 | Hono, release v5.0.0 (08/12/2026) | https://github.com/honojs/hono/releases/tag/v5.0.0 | P |
| S89 | Flavio Copes, autenticação nativa por e-mail e senha em Workers (PBKDF2 com 600.000 iterações, sem medição) | https://flaviocopes.com/native-email-password-authentication-cloudflare-workers/ | S |
| S90 | Blog "lord.technology", hash de senha em Workers (02/2024, PBKDF2 com 100.000) | https://lord.technology/2024/02/21/hashing-passwords-on-cloudflare-workers.html | S |
| S91 | `hono-rate-limiter`, repositório | https://github.com/rhinobase/hono-rate-limiter | P |
