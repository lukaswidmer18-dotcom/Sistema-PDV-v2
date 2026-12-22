# Termo de ciência

Implementa o ticket `acesso-e-termo/01` (ADR 0007, tickets 11 e 24). Migration `db/migrations/0034_consent_terms.sql`. Sem aceite da versão vigente, o Promotor não abre Jornada e o servidor não grava posição dele.

## Como funciona

- Cada Empresa tem versões numeradas do termo (`consent_terms`). A **vigente é a de maior número**. Uma versão publicada não muda nem se apaga (triggers no banco); só uma versão mais nova a substitui.
- Quem publica é o **Master**. O Admin lê (`GET /api/consent-terms`) e não edita: `POST`, `PUT`, `PATCH` e `DELETE` em `/api/consent-terms` respondem 403.
- O **Promotor** (`promotor` e `promotor_terceiro`) lê o termo da própria Empresa (`GET /api/consent-term`) e aceita a vigente (`POST /api/consent-term/accept`, corpo `{ "version": <n> }`). O aceite (`consent_acceptances`) guarda usuário, versão, instante do **servidor** (o corpo não escolhe a hora) e o Aparelho da sessão. Aceitar de novo a mesma versão devolve o aceite original, sem duplicar.
- Publicar uma versão nova faz todo Promotor da Empresa voltar a **pendente**. Aceitar uma versão que já não é a vigente dá 409 `consent_term_stale`.
- Empresa **sem nenhum termo publicado**: ninguém consegue aceitar e a Jornada fica fechada (409 `consent_term_missing`). Publique a primeira versão antes de pôr Promotores para trabalhar.

## O que o servidor recusa sem aceite

| Ação | Sem aceite da versão vigente |
| --- | --- |
| `POST /api/journeys` (abrir Jornada) | 403 `consent_term_required` (ou 409 `consent_term_missing` sem termo publicado) |
| `POST /api/journeys/location` (posição) | 403 `consent_term_required` |
| Encerrar Jornada, concluir ou encerrar Visita como incompleta | o trabalho **segue**, mas a posição do corpo é descartada: nenhuma coordenada é gravada |
| Login, `/api/me`, Rota, histórico, Jornada atual | funcionam normalmente |

O caso do meio existe para uma versão nova do termo no meio do dia não prender o Promotor com uma Visita aberta: ele encerra o que estava fazendo, sem posição, e aceita na próxima Jornada.

A caixa "Li e entendi" da Jornada saiu do app e o campo `locationNoticeAccepted` do corpo de `POST /api/journeys` é ignorado. A coluna `journeys.location_notice_accepted_at` continua sendo gravada (Jornadas antigas seguem legíveis).

## Publicar uma versão (Master)

**Pela Central** (Master logado): seção **Termo de ciência**, uma linha por Empresa com o termo vigente (versão, título, quem publicou e quando). **Publicar termo** (ou **Publicar nova versão**) abre um formulário com título e texto; a confirmação avisa o efeito (sem termo ninguém abre Jornada; versão nova põe todo Promotor da Empresa de volta em "termo pendente"). A seção só atua em Empresa com banco validado.

**Pela API**, com a sessão do Master (`master-session`), como o `photos/migrate` (é o que a Central chama):

```
POST /api/master/companies/<id da Empresa>/consent-terms
{ "title": "Termo de ciência de localização", "body": "<texto aprovado pelo jurídico>" }
```

- Título de 1 a 160 caracteres, texto de 1 a 20.000. O texto é exibido como veio, com quebras de linha.
- Responde 201 com `versionNumber`. A publicação entra na trilha do Master (`company.consent_term.publish`) **sem o texto**, só "Versão 2 substitui a 1".
- `GET /api/master/companies/<id>/consent-terms` lista as versões (sem o texto).
- **Em homologação e na prévia, use texto de teste.** O texto jurídico só entra depois da resposta dos tickets 16 e 19 do `.scratch/v2`; até lá nenhum dado real de Promotor pode ser usado.

## No app e no painel

- **Jornada:** com o termo pendente o botão vira "Ler o Termo de ciência" e abre o texto em **tela cheia**; "Li e aceito o termo" grava o aceite. Só depois aparece "Iniciar Jornada", e é nesse toque que o navegador pede a localização. Sem termo publicado ou sem conexão para conferir, o app explica e a Jornada fica fechada.
- **Perfil:** mostra a versão aceita e a data, e "Reler o termo" abre o texto só para leitura.
- **Cadastros > Usuários (Admin):** um selo "Termo pendente" aparece nos Promotores ativos que não aceitaram a versão vigente. Sem termo publicado ninguém aparece como pendente (não há o que aceitar).

## Limites e pendências

- **Decisão de 22/12/2026 (C18 do ticket 29):** o texto é **por Empresa** e o aceite é **por Promotor**. Não há texto por Promotor, Região ou Cliente. Quem aceita hoje é só o Promotor ("papéis cuja posição o app lê"); Admin e Supervisor poderão aceitar depois, mas isso não bloqueia as Rotas. Ampliar é ajuste de configuração, a fazer quando o dono do produto pedir.
- A Central publica a versão seguinte, mas não lê o texto de versões antigas nem mostra o texto vigente (a lista do Master vem sem o corpo, por desenho). Para conferir o texto, abra o app como Promotor ou o Perfil.
- O aceite não está na fila offline: precisa de conexão.
- O texto fornecido pelo sistema como modelo (finalidade, os quatro momentos de leitura, precisão, prazos, quem vê, onde ficam os dados, como pedir acesso) ainda **não foi escrito**: o conteúdo é do jurídico e o ticket pede só texto de teste.
