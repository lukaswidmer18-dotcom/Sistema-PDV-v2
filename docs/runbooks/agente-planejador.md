# Conversa do Planejador de Rotas (aba Agentes)

Para quem opera o sistema: onde a conversa funciona, como ligar, o que ela lê e o que custa. Spec: `.scratch/agentes-planejador-de-rotas/spec.md`; fichas 05 e 10.

## Onde funciona

Publicado, só na **homologação** (para testar sem publicar, veja "Testar na própria máquina"). A produção não tem o binding `AI` (`cloudflare.config.ts`), e a conversa aparece como "Indisponível" até o parecer do ticket 19 sobre dado fora do Brasil. Para ligar em produção depois do parecer: acrescentar o binding no lado de produção e publicar.

A homologação só muda por publicação manual (`publicacao-automatica.md`):

```
node scripts/migrate-d1.mjs --mode staging
npm exec cf -- deploy --mode staging
```

## Testar na própria máquina (Groq)

Serve para ver a conversa funcionando sem publicar nada. **Só com dado fictício:** a pergunta e os números saem do Brasil para a Groq (ticket 19). Não copie dado de Empresa para o banco local.

1. `node scripts/seed-agente-local.mjs`. Cria no banco **local** uma Empresa fictícia (um Admin, as Regiões Campinas e Sorocaba, cinco Promotores, quinze PDVs, um mês de Rotas com Visitas feitas e cadastro incompleto de propósito), já com o agente ligado. Mostra a senha do Admin. Para só completar os dados sem trocar senha nem rosto cadastrado, use `--manter-acesso`.
2. Crie uma chave em https://console.groq.com/keys e acrescente ao `.dev.vars` a linha `GROQ_API_KEY=a-sua-chave`. O arquivo está no `.gitignore`; a chave não vai em chat, commit nem print.
3. `npm run dev` e entre como `Teste Admin`. Depois: menu **Agentes**.

Se o script falhar numa migration, o banco local é de uma versão antiga: renomeie a pasta `.cloudflare/state` e rode de novo.

Como funciona: a configuração declara `AGENT_TEST_PROVIDER` e `GROQ_API_KEY` só no `npm run dev` sem `--mode` (`cloudflare.config.ts`). Produção e homologação ignoram a chave, mesmo que alguém a grave como segredo do Worker (`src/agent-model.ts`). Por isso **nunca publique com `--mode development`**: esse modo aponta para o Worker e os bancos de produção e ligaria a Groq lá. O deploy automático só aceita `staging` ou `production`.

- Modelo: `openai/gpt-oss-120b`, fixo em `src/groq-model.ts`. O plano gratuito tem limite de pedidos por minuto e por dia; confira os números da conta em https://console.groq.com/settings/limits. No limite, a tela pede para esperar.
- Os Neurons registrados nesse teste são um equivalente (preço do glm), só para o limite diário funcionar.
- O resultado não escolhe o modelo definitivo: o conjunto de avaliação precisa rodar no modelo que for para produção.

## Como ligar

Central Master da homologação, seção "Chaves por Empresa", coluna "Agentes de IA": **Ligar** e informar o limite diário em Neurons. Nasce desligado. Cada mudança entra na auditoria (`company.agent.route_planner.enable` ou `.disable`).

## O que o Admin faz

Menu **Agentes**, escolher "Planejador de Rotas". É uma conversa só, sem abas:

- **Sobre quem?** Antes de tudo o Admin escolhe um Promotor ou "Todos os Promotores (varredura geral)". As perguntas do agente, as perguntas prontas e a pergunta digitada seguem a escolha (na digitada, o modelo recebe só o código do Promotor, e citar outro nome vale mais que a escolha). Ao trocar a escolha, a conversa anterior continua na tela, mas não vai mais ao modelo, para o número de um não passar por número de outro.
- **Perguntas do agente:** o sistema pergunta, uma por vez e sem IA, o que falta: como o Promotor escolhido se desloca, o preço e o consumo de reserva e as regras da Empresa. Com "Todos" ele não pergunta de uma pessoa só: o transporte que falta aparece na varredura e em "O que o agente já sabe". A resposta é gravada no cadastro. "Perguntar depois" vale só enquanto o agente está aberto.
- **O que o agente já sabe:** tudo o que foi respondido, com edição.
- **Perguntas prontas:** "Resumo dos últimos 30 dias" e "Analisar uma Rota", calculadas pelo sistema, sem IA. Funcionam sempre, depois da escolha. Com "Todos", a segunda vira **"Varrer as Rotas do dia"**: cada Rota com parada sem coordenada, parada fora do caminho, ordem mais curta e transporte que falta, quem está sem Rota e, à parte, quem tem Dia sem Rota marcado. Em ordem alfabética, sem km total por Promotor (ADR 0007).
- **Pergunta livre:** só onde a conversa está disponível. Desligada, sem modelo ou no limite do dia, o campo dá lugar ao motivo.

**Informações importantes:** texto de até 2.000 caracteres que o Admin escreve uma vez por Empresa ("Rota acima de 120 km por dia é alta") e que o modelo lê em toda conversa (tabela `company_agent_notes`, migration `0061`). Guarda quem alterou e quando. O agente nunca grava nesse texto.

Na conversa, embaixo de cada resposta aparece de onde veio cada número (o que foi consultado, "estimativa" ou "cadastro", data e hora). Essa lista é montada pelo sistema, não pelo modelo: confira por ela.

## O que o agente lê e o que ele não faz

Cinco leituras: Rotas de um Promotor no período (até 31 dias), análise de uma Rota, ordem mais curta, resumo do período (até 92 dias) e transporte de um Promotor. Nenhuma escreve.

Uma pergunta lê **um** Promotor por vez, para não haver comparação nem ranking (ADR 0007). Perguntar sobre todos só pelo resumo, que soma sem separar por pessoa. Do histórico da conversa não vai ao modelo o que fala de outro Promotor.

Para caber no limite de 50 consultas ao banco por requisição do plano gratuito, uma pergunta faz poucas leituras pesadas (cerca de três resumos). Pedindo mais, o agente responde com o que conseguiu e diz o que faltou.

## Dados que vão ao modelo

Nomes de Promotor e PDV são trocados por códigos (`PROMOTOR_1`, `PDV_3`) antes de sair, e voltam na resposta. Coordenadas e ids não são enviados. São reconhecidos o nome completo, qualquer pedaço do nome de um Promotor e pedaços de duas palavras ou mais do nome de um PDV; pedaço que serve a mais de um vai como código ambíguo e o agente pede o nome completo. Sobrenome que também é palavra comum (Branco, Campos, Dias, Luz, Monte, Paz, Porto, Serra, Vale), sozinho e escrito em minúscula, não é trocado, para "a cada 15 dias" não virar código. **Limite conhecido:** apelido fora do cadastro, erro de digitação e uma palavra solta do nome de um PDV vão como foram digitados. O nome de Região vai como está. As informações importantes vão junto com cada pergunta, com a mesma troca de nomes e o mesmo limite conhecido: não escreva dado pessoal ali.

## Modelo, custo e limite

- Modelo provisório: `@cf/zai-org/glm-4.7-flash`. O definitivo sai do conjunto de avaliação (`.scratch/agentes-planejador-de-rotas/conjunto-de-avaliacao.md`), ainda não rodado.
- Franquia gratuita do Workers AI: 10.000 Neurons por dia, **somando todas as Empresas** (reinicia às 00:00 UTC).
- Limite por Empresa: padrão de 3.000 por dia. A pergunta reserva 100 Neurons antes de chamar o modelo, para perguntas ao mesmo tempo não passarem juntas; a última do dia pode passar um pouco do limite.
- Registro: tabela `agent_usage_log` no banco da Empresa (pergunta, ferramentas, resposta, modelo, Neurons, nota). Ainda **não entra na retenção de 12 meses**.
