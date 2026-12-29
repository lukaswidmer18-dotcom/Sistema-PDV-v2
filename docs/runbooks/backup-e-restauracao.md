# Backup e restauração

Como voltar o dado (ou o código) depois de um erro. Ficha `.scratch/infra-e-entrega/issues/08-backup-e-ensaio-de-restauracao.md`.

## O que existe hoje

| Rede | Situação |
|---|---|
| Time Travel da D1 | Ligado sempre, sem configuração. Volta um banco a qualquer minuto dos últimos **30 dias no plano pago** do Workers, **7 no gratuito**. |
| Marcador anotado a cada publicação | `scripts/migrate-d1.mjs` anota o marcador de todos os bancos antes de migrar. Sem todos os marcadores, nada é migrado e o Worker não é publicado. |
| Backup semanal em bucket R2 | **Não existe ainda.** O R2 não está habilitado na conta (ADR 0009). Erro percebido depois da janela do Time Travel, ou perda da conta, não tem volta. |
| Ensaio de restauração | **Ainda não foi feito.** Enquanto não for, trate os passos abaixo como não provados. |

## Onde achar o marcador

GitHub, *Actions > deploy*, a execução da publicação, *Summary*: tabela "Pontos de restauração (Time Travel)". A mesma tabela sai no log do passo *Migrate D1 databases*. Cada linha é o estado do banco **antes** daquela publicação.

O repositório é público: a tabela mostra nome e id dos bancos (que já estão em `db/company-databases.json`) e o marcador, que não serve para nada sem a credencial da conta Cloudflare.

Marcador mais velho que a janela do Time Travel (7 ou 30 dias, conforme o plano) não serve mais, e o GitHub também apaga log e resumo de execuções antigas.

Fora de uma publicação, o marcador atual de um banco sai com `npm exec cf -- d1 time-travel get-bookmark <D1_ID>`.

## Qual caminho usar

| O que aconteceu | Caminho |
|---|---|
| Versão nova com defeito, dado intacto | Voltar só o código: `publicacao-automatica.md`, "Desfazer uma versão ruim". Não mexe no banco. |
| Dado apagado ou estragado, código bom | Restaurar o banco pelo Time Travel. |
| Código que estragou dado | Primeiro volte o código (para parar o estrago), depois restaure o banco. |
| Um cadastro errado, ou pouco dado | Corrija pela tela. Restaurar apagaria o trabalho de todos desde o ponto escolhido. |

## Restaurar um banco pelo Time Travel

> **Atenção:** restaurar sobrescreve o banco inteiro no lugar. Tudo que foi gravado depois do ponto escolhido se perde (Jornadas, Visitas, fotos, cadastros), e as consultas em andamento são canceladas. Confira ambiente, banco e ponto antes de confirmar.

1. Avise quem usa a Empresa: o que for gravado a partir de agora se perde.
2. Descubra o banco em `db/company-databases.json` (Empresa) ou `cloudflare.config.ts` (controle). Homologação e produção têm ids diferentes.
3. Faça `npm exec cf -- auth login`.
4. Escolha o ponto: o marcador da publicação (acima) ou um instante em ISO-8601 UTC, anterior ao erro. Por instante, a D1 usa o marcador mais próximo **até** ele.
5. Restaure com um dos dois comandos, sem `--force`, e confira o id do banco no aviso antes de confirmar:

   ```
   npm exec cf -- d1 time-travel restore <D1_ID> --bookmark <marcador>
   npm exec cf -- d1 time-travel restore <D1_ID> --timestamp <AAAA-MM-DDThh:mm:ssZ>
   ```

6. **Guarde o marcador anterior que o comando devolve.** Restaurar para ele desfaz a restauração.
7. Se o ponto é anterior a uma migration, o banco voltou ao esquema antigo. Volte o código junto, ou, se a migration não foi a causa, reaplique com `node scripts/migrate-d1.mjs --mode <ambiente>` a partir da `main` atualizada. O script passa por todos os bancos do ambiente e aplica o que estiver pendente em cada um.
8. Entre no sistema e confira o dado que motivou a restauração.

### Banco de controle

Guarda Empresas, usuários e Masters, então restaurá-lo atinge **todas** as Empresas: quem foi criado depois do ponto some, e senha trocada depois volta a ser a antiga. Restaure o controle só se o erro for nele.

## Proibido

Nunca copie dado de produção para a homologação, para a máquina de desenvolvimento nem para o repositório (ticket 26, ADR 0007). Restauração é sempre no próprio banco.

## Ensaio (a fazer, na homologação, com Empresa fictícia)

1. Anote o marcador do banco da Empresa fictícia.
2. Apague de propósito algumas linhas de teste.
3. Restaure pelo marcador e confira que voltaram.
4. Registre na ficha 08: resultado, quanto tempo levou e o que deu errado.
