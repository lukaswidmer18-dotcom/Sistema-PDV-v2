# Degustação: Turnstile e anexos

O formulário público de Degustação (`/solicitar-degustacao/<empresa>`) só envia com o Turnstile resolvido, e o Worker valida o token na Cloudflare (ação `degustation_request` e host do pedido). Sem o segredo no Worker, o formulário mostra "O envio está em preparação" e a API responde 503; nada é gravado.

## O que cada ambiente precisa

| Item | Onde fica | Sensível? |
|---|---|---|
| Site key do widget | `cloudflare.config.ts` (`TURNSTILE_SITE_KEY`, só em homologação) | Não, a chave de site é pública |
| Segredo (`TURNSTILE_SECRET`) | Secret do Worker, nunca no Git | Sim |
| Domínio permitido no widget | Widget do Turnstile | Deve ser o host exato do Worker |

Homologação: widget `Primor Degustacao Staging`, domínio `sistema-pdv-v2-staging.lukaswidmer18.workers.dev`. Produção ainda não tem widget: crie outro (não reaproveite o da homologação), com o domínio de produção, e só então coloque a site key no bloco de produção do `cloudflare.config.ts`.

## Gravar ou trocar o segredo (procedimento seguro)

Faça no seu terminal, sem colar o segredo em chat, ticket, log nem arquivo versionado.

1. Autentique e confirme a conta: `npm exec cf -- auth whoami`.
2. Grave o segredo lendo-o de um arquivo local fora do Git (os `*.tmp` de `.scratch/` já estão no `.gitignore`):

   ```
   cf workers secrets update TURNSTILE_SECRET --worker sistema-pdv-v2-staging --type secret_text --text "$(tr -d '\r\n' < caminho/do/segredo.tmp)" --quiet
   ```

   Para outro ambiente troque `--worker` (`sistema-pdv-v2` é produção).
3. Apague o arquivo local depois de gravar.
4. Confirme sem ver o valor: `GET /api/public/degustation/<empresa>/config` deve devolver `"available": true`.
5. Se o segredo vazou, apague o widget ou gire o segredo no painel do Turnstile e repita o passo 2.

Se a revisão automática do ambiente bloquear a gravação (por exemplo, por falta de créditos), não tente contornar: rode o comando acima você mesmo, ou grave pelo painel da Cloudflare em Workers e Pages, Configurações, Variáveis e segredos.

## Verificar depois de publicar

- `cf deploy --mode staging` não deve apagar o segredo; confirme com o passo 4 depois de cada publicação.
- Envie uma solicitação de teste com dados fictícios (loja "TESTE", PDF pequeno) e consulte-a pelo código em `/minhas`.
- A tela Degustação do Admin deve listá-la; aprove ou recuse com motivo e confira o registro de quem decidiu.

## Limites do armazenamento dos PDFs (provisório)

O R2 não está habilitado na conta, então o PDF fica em partes de ~700 KB na D1 da própria Empresa (`degustation_pdf_chunks`), com tamanho e SHA-256 conferidos na leitura. Limites no código (`src/degustation-domain.ts`):

- 5 MB por PDF; 300 pedidos pendentes e 150 MB de PDFs por Empresa. Ao chegar no limite o envio é recusado com mensagem clara; nunca se grava truncado.
- É adequado para homologação e piloto com poucos pedidos por mês. Em volume de produção, habilite o R2, guarde o PDF lá e mantenha só a chave na D1 (a leitura passa por `readDegustationPdf` em `src/degustation-storage.ts`, único ponto a trocar).
- A retenção de 12 meses do ticket 14 (apagar anexo e nome do Vendedor) ainda não está automatizada.
