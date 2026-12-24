# Conversa do Planejador de Rotas (aba Agentes)

Para quem opera o sistema: onde a conversa funciona, como ligar, o que ela lê e o que custa. Spec: `.scratch/agentes-planejador-de-rotas/spec.md`; fichas 05 e 10.

## Onde funciona

Só na **homologação**. A produção não tem o binding `AI` (`cloudflare.config.ts`), e a conversa aparece como "Indisponível" até o parecer do ticket 19 sobre dado fora do Brasil. Para ligar em produção depois do parecer: acrescentar o binding no lado de produção e publicar.

A homologação só muda por publicação manual (`publicacao-automatica.md`):

```
node scripts/migrate-d1.mjs --mode staging
npm exec cf -- deploy --mode staging
```

## Como ligar

Central Master da homologação, seção "Chaves por Empresa", coluna "Agentes de IA": **Ligar** e informar o limite diário em Neurons. Nasce desligado. Cada mudança entra na auditoria (`company.agent.route_planner.enable` ou `.disable`).

## O que o Admin faz

Menu **Agentes**, escolher "Planejador de Rotas", perguntar em texto livre. Embaixo de cada resposta aparece de onde veio cada número (o que foi consultado, "estimativa" ou "cadastro", data e hora). Essa lista é montada pelo sistema, não pelo modelo: confira por ela.

## O que o agente lê e o que ele não faz

Cinco leituras: Rotas de um Promotor no período (até 31 dias), análise de uma Rota, ordem mais curta, resumo do período (até 92 dias) e transporte de um Promotor. Nenhuma escreve.

Uma pergunta lê **um** Promotor por vez, para não haver comparação nem ranking (ADR 0007). Perguntar sobre todos só pelo resumo, que soma sem separar por pessoa. Do histórico da conversa não vai ao modelo o que fala de outro Promotor.

Para caber no limite de 50 consultas ao banco por requisição do plano gratuito, uma pergunta faz poucas leituras pesadas (cerca de três resumos). Pedindo mais, o agente responde com o que conseguiu e diz o que faltou.

## Dados que vão ao modelo

Nomes de Promotor e PDV são trocados por códigos (`PROMOTOR_1`, `PDV_3`) antes de sair, e voltam na resposta. Coordenadas e ids não são enviados. São reconhecidos o nome completo, qualquer pedaço do nome de um Promotor e pedaços de duas palavras ou mais do nome de um PDV; pedaço que serve a mais de um vai como código ambíguo e o agente pede o nome completo. **Limite conhecido:** apelido fora do cadastro, erro de digitação e uma palavra solta do nome de um PDV vão como foram digitados. O nome de Região vai como está.

## Modelo, custo e limite

- Modelo provisório: `@cf/zai-org/glm-4.7-flash`. O definitivo sai do conjunto de avaliação (`.scratch/agentes-planejador-de-rotas/conjunto-de-avaliacao.md`), ainda não rodado.
- Franquia gratuita do Workers AI: 10.000 Neurons por dia, **somando todas as Empresas** (reinicia às 00:00 UTC).
- Limite por Empresa: padrão de 3.000 por dia. A pergunta reserva 100 Neurons antes de chamar o modelo, para perguntas ao mesmo tempo não passarem juntas; a última do dia pode passar um pouco do limite.
- Registro: tabela `agent_usage_log` no banco da Empresa (pergunta, ferramentas, resposta, modelo, Neurons, nota). Ainda **não entra na retenção de 12 meses**.
