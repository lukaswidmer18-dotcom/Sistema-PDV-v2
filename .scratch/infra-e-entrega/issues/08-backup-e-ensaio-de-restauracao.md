# 08: Backup semanal e ensaio de restauração com marcador do Time Travel

**What to build:** o dono do produto passa a ter duas redes de proteção para o dado e a prova de que funcionam. A primeira é o Time Travel do D1 (30 dias, restaura o banco inteiro), com o marcador de restauração anotado antes de cada deploy de produção. A segunda é uma exportação semanal de cada banco (controle e Empresas) para um bucket R2 privado, separado das fotos, guardada 90 dias. Um ensaio de restauração, feito com uma Empresa fictícia na homologação, prova que dá para voltar.

A restauração volta dado; reverter só o código é outro caminho (`wrangler rollback`), e o runbook explica a diferença para ninguém apagar dado ao desfazer um deploy.

**Blocked by:** 04 (D1 por Empresa provado por teste de isolamento); ticket 18 (conta Cloudflare do Grupo; decisões em .scratch/v2/issues).

**Status:** ready-for-agent

- [ ] Existe uma exportação semanal de cada banco (controle e todas as Empresas ativas) para um bucket R2 privado, separado do das fotos, executada sem intervenção; o arquivo traz Empresa por código, data e checksum
- [ ] Backups com mais de 90 dias são apagados por regra do bucket; o prazo é provisório até o parecer do ticket 19 e está escrito como tal no runbook
- [ ] O backup nunca é copiado para homologação, para a máquina de desenvolvimento nem para o repositório; o runbook proíbe e o ensaio usa só Empresa fictícia
- [ ] O pipeline de produção (ticket 09) anota, antes de migrar, o marcador do Time Travel de cada banco e o guarda onde o dono do produto consegue achar; este ticket entrega o comando ou a rotina que o obtém e o teste da parte que decide o que anotar
- [ ] O runbook de restauração descreve passo a passo: restaurar um banco de Empresa por marcador, restaurar a partir do backup semanal, e reverter só o código; cada caminho diz quando usar e quando não usar
- [ ] O ensaio de restauração foi executado na homologação com uma Empresa fictícia (apagar linhas de propósito, restaurar, conferir) e o resultado, o tempo e o que deu errado estão registrados no ticket
- [ ] O backup não rodar na semana esperada é detectável: a execução grava "última execução" para o `/saude` do ticket 11 poder alertar
- [ ] Os limites do plano (subrequisições do Cron, tamanho do banco exportável) foram conferidos e o que não couber está escrito como risco no ticket

## Implementação parcial (29/12/2026)

Branch `feat/marcador-do-time-travel`.

- **Feito:** `scripts/migrate-d1.mjs` anota o marcador de todos os bancos antes de migrar, em toda publicação; falha em qualquer um interrompe sem migrar. Testes em `tests/migrate-d1-lib.test.ts`. Runbook `docs/runbooks/backup-e-restauracao.md` (marcador e reverter código).
- **Conferido:** a coleta nos três bancos da homologação, só leitura. **Não conferido:** a execução dentro do GitHub Actions, que acontece na primeira publicação depois do merge.
- **Parado no R2:** o backup semanal, a regra de 90 dias, a "última execução" e o caminho de restauração pelo backup dependem de habilitar o R2 na conta (ticket 18). Cron em produção também segue desligado (`docs/runbooks/rotinas-agendadas.md`).
- **Falta:** o ensaio de restauração na homologação.
