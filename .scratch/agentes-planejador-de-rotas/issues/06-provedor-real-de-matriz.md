# 06: Provedor real de matriz de distâncias (OpenRouteService com cache)

**What to build:** Uma segunda implementação de `DistanceProvider` que consulta o OpenRouteService e guarda no D1 a distância de cada par de PDVs (versionada pela coordenada de cada PDV, para refazer o par quando o PDV mudar de lugar), com limite de uso por Empresa e a linha reta como plano de reserva. Os números passam a ter origem "provedor" em vez de "estimativa". Spec: `agentes-planejador-de-rotas`, seção "Provedor de matriz"; ticket 32, decisão 14.

**Blocked by:** 02; e a resposta da HeiGIT sobre uso comercial do plano gratuito (pendência fora do código).

**Status:** ready-for-human (alguém precisa fazer a pergunta à HeiGIT; sem a resposta, esta fatia não entra)

- [ ] Resposta da HeiGIT registrada no ticket 32; se o plano gratuito não valer para produto vendido, decidir entre servidor próprio e provedor pago antes de implementar.
- [ ] Tabela de cache de pares no banco operacional, por Empresa, com a versão da coordenada de cada ponta; coordenada de PDV muda, o par é refeito.
- [ ] Implementação injetada atrás da interface; o Planejador não muda; falha ou cota esgotada caem na estimativa própria e o resultado volta com origem "estimativa".
- [ ] Limite de consultas por Empresa, para nenhuma esgotar a cota compartilhada (500 matrizes por dia na chave, 40 por minuto, valores do plano gratuito a conferir na página oficial).
- [ ] Só as coordenadas dos PDVs saem do sistema; nenhum nome, Promotor ou dado pessoal. Chave do provedor em segredo do Worker, nunca no código.
- [ ] A atribuição do OpenStreetMap exigida pelos termos aparece onde o número é mostrado.
- [ ] Testes com provedor falso: acerto de cache, par refeito quando a coordenada muda, cota esgotada cai na estimativa, limite por Empresa, isolamento do cache entre Empresas.
