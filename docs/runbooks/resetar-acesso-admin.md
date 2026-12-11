# Redefinir acesso do Admin inicial

Use este procedimento somente quando o Admin inicial não consegue entrar. Ele opera no D1 indicado pelo binding `DB` de `cloudflare.config.ts`; não cria uma rota pública nem altera dados de Visitas.

## Preparar

1. Confirme que `cloudflare.config.ts` aponta para o ambiente que deve ser alterado.
2. Confirme que o `cf` CLI está autenticado na conta que contém esse D1: `npm exec cf -- auth whoami`.
3. Instale as dependências do repositório se necessário: `npm ci`.

## Executar

Rode `npm run reset:admin` e informe o nome exato do Admin. O comando mostra a Empresa encontrada e exige a confirmação literal `RESET <nome>` antes de gravar.

Se confirmado, o comando:

- gera uma senha provisória aleatória de 10 caracteres;
- grava apenas o hash, compatível com o login atualmente publicado;
- exige uma senha pessoal no próximo login e define validade de 7 dias;
- invalida as sessões atuais do Admin;
- mostra a senha provisória uma única vez no terminal, sem salvá-la em arquivo.

Entregue a senha ao Admin por um canal privado. Se a senha se perder, rode o procedimento novamente. Não a coloque em ticket, Git, log ou mensagem pública.

## Limites

O comando só redefine um usuário ativo com perfil `admin` e exige exatamente um resultado pelo identificador de login. Se o binding `DB` deixar de apontar para um único D1, o comando precisa ser atualizado antes de uso.

O hash acompanha o algoritmo validado pelo Worker que está publicado (`PBKDF2-SHA256`, 100.000 iterações). O ticket de autenticação especifica `scrypt`; alinhar a implementação futura exige atualizar o Worker e este comando juntos.
