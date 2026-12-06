# Separação por Empresa desde o início

A v2 isola os dados por Empresa (Bello, Levo, Pluma...) desde o primeiro dia: PDVs, produtos, Promotores, Rotas, Visitas e relatórios pertencem a uma Empresa. Na v1 o campo `company` existia, mas não isolava nada. Acrescentar essa separação depois de o sistema estar em uso exigiria mexer em todas as consultas e migrar todos os dados, então pagamos esse custo agora. As regras exatas (um Promotor pode atender mais de uma Empresa? um PDV pode ser compartilhado?) estão no ticket "Modelo de separação por Empresa" do mapa da v2.
