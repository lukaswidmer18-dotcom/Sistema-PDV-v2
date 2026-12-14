# Chaves por Empresa (política de cada Empresa)

Como não sabemos a política de cada Empresa (jurídico e RH), o que depende dela liga e desliga **por Empresa**, e só o **Master** mexe. Migration `db/migrations/0039_company_switches.sql`. Código em `src/company-switches.ts` (valores), `src/company-switch-catalog.ts` (nomes, padrão e textos) e `src/company-switch-routes.ts` (rotas).

## As quatro chaves

| Chave | Nasce | Desligada, o que muda |
| --- | --- | --- |
| **Almoço** (`lunch`) | desligada | O app não mostra o Almoço e a API recusa (`lunch_disabled`). Ver `docs/runbooks/almoco-opcional.md`. |
| **Localização (GPS)** (`location`) | ligada | O app não pede a posição ao aparelho e não envia. O servidor não grava coordenada de Jornada, Visita nem Ao vivo (`POST /api/journeys/location` responde 409 `location_disabled`; coordenadas que o app ainda mande são descartadas). O painel de GPS (Ao vivo e Histórico) volta vazio e avisa. A lista de Visitas deixa de mostrar coordenadas, **inclusive as já guardadas** (continuam no banco até o apagamento aos 12 meses). |
| **Mapa de fundo (terceiro)** (`third_party_map`) | ligada | O painel de GPS não busca o mapa da OpenStreetMap: os pontos aparecem sobre fundo em branco. Nada sai do navegador para fora do sistema. |
| **Início e fim da Jornada no painel** (`journey_times`) | ligada | O Histórico do painel não traz os eventos "Início da Jornada" e "Fim da Jornada" e o Ao vivo não informa a hora em que a Jornada começou. O registro continua no banco, porque o app depende dele. |

"Ligada" é o comportamento de antes: sem linha em `company_switches` vale o padrão da tabela acima.

## Onde ligar e desligar

Na Central de Clientes (Master), seção **Chaves por Empresa**: uma linha por Empresa, uma coluna por chave, com o estado e o botão **Ligar** / **Desligar**. Toda mudança pede confirmação que diz o efeito, e entra na auditoria Master (`company.switch.<chave>.enable|disable`; o Almoço mantém `company.lunch.enable|disable`). A seção só atua em Empresa com banco validado.

Pela API, com a sessão do Master:

```
GET /api/master/companies/<id da Empresa>/switches
PUT /api/master/companies/<id da Empresa>/switches/<chave>
{ "enabled": false }
```

`<chave>` é uma de `lunch`, `location`, `third_party_map`, `journey_times`. O Admin, o Supervisor e o Promotor só **leem** (`GET /api/company/switches`, para o app e o painel saberem o que desenhar); qualquer escrita deles responde 403.

## Antes de publicar

- Aplicar a migration `0039` no banco de controle e nos bancos das Empresas (a mesma regra das anteriores: as migrations rodam nos dois), depois redeployar a homologação. Nenhum segredo novo.
- Sem a migration, o painel e o app quebram ao ler as chaves. Aplique primeiro, publique depois.

## O que as chaves não cobrem

- O **Termo de ciência** continua exigido para abrir a Jornada, mesmo com a Localização desligada. Se uma Empresa não quiser o termo, é decisão à parte (hoje o Master precisa publicar um termo para qualquer Empresa abrir Jornada).
- Fotos, Visitas e a Nota seguem normais. As fotos continuam guardadas fora do Brasil (ticket 19 do jurídico).
- O botão **Abrir no mapa** do cadastro de PDV abre a OpenStreetMap só quando a pessoa clica, com a coordenada do **PDV** (nunca do Promotor). Não é controlado por chave.
- Desligar uma chave **não apaga** nada já guardado. O apagamento por prazo é outro assunto (ticket 19).
- Ligar o Almoço ou manter a Localização numa Empresa real continua sendo decisão do dono do produto, depois do jurídico (tickets 16 e 19).
