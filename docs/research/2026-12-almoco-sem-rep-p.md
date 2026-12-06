# Intervalo de almoço no app sem REP-P: riscos e requisitos (dez/2026)

Insumo para o ticket `02-intervalo-de-almoco-no-app-sem-rep-p`. Pesquisa feita em 06/12/2026.
**Não é parecer jurídico.** A pesquisa levanta riscos e requisitos; não decide se o almoço fica ou sai
do produto. A lista do que o jurídico/RH precisa validar está na seção 8.

Convenções: **[Fato]** = norma ou julgado lido na fonte, com citação. **[Inferência]** = conclusão
minha a partir dos fatos. **[Não verificado]** = vem de fonte secundária ou não consegui abrir a fonte.

## 1. Resumo

1. **O almoço é o menor dos problemas.** O ponto sensível é o enquadramento do Promotor no art. 62, I
   da CLT (atividade externa sem controle de jornada). A Jornada com início e fim, as horas de cada
   Visita, a Rota definida pelo escritório e o GPS que o app já registra pesam mais, na jurisprudência,
   do que o almoço. Tirar só o almoço não zera esse risco. [Inferência, com base na seção 3.2]
2. **Desde 24/03/2025 (Tema 73 do TST) o ônus é do empregador:** cabe a ele provar que era impossível
   controlar a jornada do empregado externo. [Fato]
3. **Rótulo não protege.** Não achei norma nem julgado que diga o que um controle interno precisa ter
   para "não ser ponto". A Portaria 671 só define o que torna um registro eletrônico **oficial** (REP-P).
   Na prática, juiz e fiscal olham para o que o registro faz, não para o nome. [Inferência]
4. **Se o app grava horário de entrada e saída do trabalhador, ele se aproxima do que a Portaria 671
   chama de sistema de registro eletrônico de ponto**, para o qual só existem três tipos válidos
   (REP-C, REP-A, REP-P; art. 75). O almoço é um par saída/retorno. [Fato + Inferência]
5. **Se a empresa já tem ponto oficial para esses Promotores**, o registro do app vira um segundo
   controle sobre o mesmo fato (duplicidade e risco de divergência) e prova que a empresa controla a
   jornada. Se a empresa trata os Promotores como art. 62, I, o registro contradiz o enquadramento.
6. **Mudanças em 2025-2026 que importam:** Súmula 437 do TST cancelada (Res. 225/2025); Tema 73;
   Tema 300 do TST afetado e pendente (norma coletiva e art. 62, I); Emenda Constitucional 141/2026
   (jornada cai para 42h e depois 40h). A Portaria 671 não mudou na parte do ponto eletrônico. A CLT
   (arts. 62, 71, 74) não mudou depois de 2022.

## 2. O que a v1 registra (contexto)

- Segundo `docs/research/2026-12-diagnostico-v1.md`: "ponto de almoço com GPS e bateria", numa tela
  chamada `PontoPage`. Eu não li o código da v1.
- A Jornada, pelo `GLOSSARY.md`, é o "período de trabalho do Promotor em um dia, do início ao fim
  declarados no app". A Rota é planejada pelo escritório.
- O custo por visita da v1 usa "salário ÷ 220h". 220h é a base de 44h semanais. [Inferência] Isso sugere
  que a empresa trata o Promotor como empregado com jornada normal, não como art. 62, I. Precisa de
  confirmação do RH (seção 6).
- O mapa da v2 fixa "localização só durante a Jornada". O almoço fica dentro ou fora da Jornada? O
  art. 71, § 2º da CLT diz que o intervalo não conta na duração do trabalho. Esse ponto precisa de
  decisão (seção 3.3).

## 3. Fatos e análise

### 3.1 Norma

**CLT** (texto compilado do Planalto, lido em 06/12/2026; os arts. 57 a 75 não têm alteração
posterior a 2022, quando a Lei 14.442/2022 mexeu no art. 62, III) [Fato]:

| Dispositivo | Conteúdo |
|---|---|
| Art. 62, I | Não estão no regime do Capítulo II (duração do trabalho) "os empregados que exercem atividade externa incompatível com a fixação de horário de trabalho", condição que deve "ser anotada na Carteira de Trabalho e Previdência Social e no registro de empregados" (inciso inserido pela Lei 8.966/1994). |
| Art. 71, caput | Trabalho contínuo acima de 6h: intervalo de no mínimo 1h (salvo acordo escrito ou contrato coletivo, máximo de 2h). |
| Art. 71, § 1º | Jornada de até 6h: 15 min se passar de 4h. |
| Art. 71, § 2º | "Os intervalos de descanso não serão computados na duração do trabalho." |
| Art. 71, § 4º | Intervalo não concedido ou concedido em parte: paga-se, com natureza indenizatória, só o período suprimido, com 50% de acréscimo (redação da Lei 13.467/2017). |
| Art. 74, caput | "O horário de trabalho será anotado em registro de empregados" (Lei 13.874/2019; § 1º revogado). |
| Art. 74, § 2º | Estabelecimento com mais de 20 trabalhadores: anotação obrigatória de entrada e saída, em registro manual, mecânico ou eletrônico; **permitida a pré-assinalação do período de repouso**. |
| Art. 74, § 3º | Trabalho fora do estabelecimento: o horário consta do registro manual, mecânico ou eletrônico em poder do empregado, sem prejuízo do caput. |
| Art. 74, § 4º | Permitido registro de ponto por exceção à jornada regular, por acordo individual, convenção ou acordo coletivo. |

Os arts. 62, 71 e 74 ficam todos no Capítulo II. Pela letra do art. 62, quem é enquadrado no inciso I
fica fora também do art. 71 e do art. 74. [Inferência] A jurisprudência trata o intervalo do externo
caso a caso (seção 3.2).

**Portaria MTP 671/2021**, texto compilado pelo MTE, cuja folha de rosto lista alterações até a
Portaria MTE 1.316, de 21/07/2026 [Fato]:

- **Art. 72 e 73:** regem a anotação de entrada e saída prevista no art. 74 da CLT. Sistema de
  registro eletrônico de ponto é o conjunto de equipamentos e programas "destinados à anotação da hora
  de entrada e de saída dos trabalhadores em registro eletrônico".
- **Art. 74 (redação da Portaria 1.486/2022):** o sistema "deve registrar fielmente as marcações
  efetuadas, não sendo permitida qualquer ação que desvirtue os fins legais", tais como: (I) restrições
  de horário à marcação; (II) marcação automática com horários predeterminados ou o horário contratual;
  (III) exigência de autorização prévia para marcar sobrejornada; (IV) qualquer dispositivo que permita
  alterar os dados registrados pelo empregado.
- **Art. 75:** "No caso de opção de anotação do horário de trabalho em registro eletrônico, é
  obrigatório o uso de um dos seguintes tipos": REP-C, REP-A ou REP-P. Parágrafo único: coletores de
  marcações podem ser "programas (softwares) capazes de receber e transmitir para o REP-P" as marcações.
  O leiaute do Arquivo Fonte de Dados prevê o coletor "aplicativo mobile".
- **Art. 78 e 91:** o REP-P é programa executado em servidor dedicado ou nuvem, "utilizado
  exclusivamente para o registro de jornada", e precisa de certificado de registro de programa de
  computador no INPI e de atender ao Anexo IX.
- **Art. 79 e 80:** o REP-P emite ou dá acesso ao "Comprovante de Registro de Ponto do Trabalhador"
  (NSR, CPF, data e hora, número de registro no INPI, hash SHA-256), em PDF assinado, disponível após
  cada marcação.
- **Art. 81 a 89:** Arquivo Fonte de Dados, Arquivo Eletrônico de Jornada, Espelho de Ponto, assinatura
  ICP-Brasil. Art. 89, § 4º: o empregador só pode usar o sistema se tiver o Atestado Técnico e Termo de
  Responsabilidade do desenvolvedor.
- **Anexo IX (REP-P):** identificação inequívoca do trabalhador; relógio sincronizado com a Hora Legal
  Brasileira (variação máxima de 30 s); armazenamento (ARP) que não permite apagar nem alterar dados;
  marcação off-line só excepcional e enviada depois; geração do AFD.
- **Art. 93 a 95:** registro manual e mecânico; art. 93 veda "a mera assinalação do horário
  contratual", salvo a pré-assinalação do repouso.
- **Art. 98:** comprovada adulteração ou dispositivo que permita adulterar dados, o Auditor-Fiscal
  apreende documentos, equipamentos e programas.
- **Art. 100:** "O empregador deve fornecer os dados constantes em sistemas eletrônicos admitidos pela
  legislação que possibilitem a aferição da jornada de trabalho dos empregados, a exemplo dos sistemas
  de rastreamento via satélite, quando solicitados pelo Auditor-Fiscal do Trabalho."
- **Art. 101:** empregador e empresas que tratam os dados devem observar a LGPD.
- **Não há exigência de geolocalização no texto.** A busca por "geolocaliza", "latitude", "longitude" e
  "GPS" no texto compilado não encontra nada relevante. Fontes secundárias (blogs e imprensa) dizem que
  o REP-P por celular exige "geolocalização automática"; **não confirmei isso na norma**. [Não verificado
  nas fontes secundárias; ausente do texto oficial]

**Decreto 10.854/2021, arts. 31 e 32** (Planalto): o registro eletrônico segue requisitos técnicos
fixados em ato ministerial; veda dispositivo que permita alterar os dados registrados, restrição de
horário de marcação e marcação automática;
permite pré-assinalação do repouso e ponto por exceção. [Fato]

**Perguntas e Respostas do MTE sobre a Portaria 671** (gov.br, atualizado em 28/04/2025) [Fato]:
Q12 e Q14: o REP-P não exige homologação, só registro no INPI; Q1 cita "marcação de ponto mobile";
Q38: só o REP gera o AFD "para efeitos fiscais e legais"; Q54: se a empresa usa pré-assinalação do
intervalo, as marcações de entrada e saída do intervalo "devem constar" do AEJ e do Espelho de Ponto;
nota de cabeçalho "não sendo suficiente"; Q24 e Q25: ponto por exceção não é um tipo de REP e depende de
instrumento coletivo ou acordo individual.

### 3.2 Jurisprudência e o ponto-chave: art. 62, I

**Tema 73 (IRR) do TST** [Fato, página oficial do TST]. Processo RRAg-0000113-77.2023.5.05.0035,
Tribunal Pleno, relator Min. Aloysio Corrêa da Veiga, julgado em 24/03/2025, acórdão publicado em
08/04/2025. Questão: "É do empregado ou do empregador o ônus de comprovar a impossibilidade de controle
da jornada externa de trabalho?" Tese: "É do empregador o ônus de comprovar a impossibilidade de
controle da jornada de trabalho externo, por se tratar de fato impeditivo do direito do trabalhador."
Referência: arts. 62, I, e 818, II, da CLT. Comentaristas criticam que a tese troca "incompatível" (art.
62, I) por "impossibilidade" [S, Migalhas 20/08/2026, opinião]. Um portal de precedentes aponta recurso
extraordinário pendente [Não verificado].

**Tema 300 (IRR) do TST** [Fato, página oficial, documento de 17/03/2026]. Situação: **Afetado**
(afetação em 25/08/2025), Tribunal Pleno, relatora Min. Maria Helena Mallmann. Perguntas: (a) é válida
norma coletiva que exclui a obrigação de controlar a jornada de quem trabalha externamente para o art.
62, I? (b) a possibilidade de controle indireto afasta a norma coletiva e o art. 62, I? Não achei
julgamento de mérito; **conferir o status atual no site do TST**.

Decisões que mostram como os tribunais tratam app, GPS, rota e check-in:

| Decisão | O que decidiu | Fonte |
|---|---|---|
| TST 2ª Turma, ARR-1010-15.2016.5.06.0103, rel. Min. Delaíde Miranda Arantes, 12/05/2021 | Trabalho externo, por si, não basta. Basta a **possibilidade** de controle, ainda que indireto. Rotas diárias pré-definidas, com monitoramento por telefone e computador, afastaram o art. 62, I; horas extras devidas. | TST, inteiro teor [Fato] |
| TST 3ª Turma, AIRR-1000735-81.2022.5.02.0028, rel. Min. Alberto Bastos Balazeiro, 05/02/2025 | Vendedora externa com rota "previamente estabelecida pela empresa", ponto de encontro no início e fim do dia e celular corporativo. Cláusula coletiva que enquadrava todos os externos no art. 62, I foi mantida **inválida**: limite de jornada é matéria de saúde e segurança. | Notícia do TST [Fato] |
| TST 8ª Turma, Ag-RRAg-1001084-68.2018.5.02.0014, 06/08/2025 | Sentido contrário: validou norma coletiva que reconhecia autonomia plena de rota e horário e afastou horas extras e intervalo, com base no Tema 1.046 do STF. | Notícia da CNI [S, reporta o TST] |
| TST 1ª Turma, RR-1001476-35.2019.5.02.0026, rel. Min. Dezena da Silva, por maioria (divergiu o Min. Hugo Scheuermann), 2025 | Propagandista com iPad e GPS: **sem controle**. A empregada traçava a própria rota, o aparelho não registrava visitas por dia nem duração, ela não se apresentava na sede. Exceção mantida. | Notícia do TST (06/08/2025) e CNI (cita DEJT 05/06/2025; as datas divergem) [Fato] |
| TST 8ª Turma, RRAg-1001040-70.2018.5.02.0007, rel. Min. Dora Maria da Costa, 2021 | Entrevistador com tablet e GPS: relatório preenchido à mão e GPS ligado pelo usuário; controle não demonstrado; arts. 62, I e 74, § 3º não violados. | Notícia do TST [Fato] |
| TRT-18 (GO), 2ª Turma, 0000766-91.2025.5.18.0053, relatora Desa. Kathia Albuquerque, notícia de 15/07/2026 | App com GPS, **check-in e check-out** nas visitas e rotas definidas pela empresa: jornada podia ser acompanhada; horas extras mantidas. "A evolução tecnológica exige uma releitura da exceção do art. 62." | Notícia do TRT-18 [Fato, tribunal regional] |

Leitura [Inferência]: o resultado depende de fatos como quem define a rota, se o sistema registra
horário de início e fim de cada visita, se há ponto de encontro, se o empregador cobra horário. O caso
do Promotor com a v1/v2 tem **vários dos fatos que pesaram contra o empregador**: Rota definida pelo
escritório, início e encerramento de cada Visita com data e hora, Foto de fachada com hora, GPS, Jornada
declarada no app. Os casos favoráveis ao empregador (1ª e 8ª Turmas) tinham rota própria, aparelho que
não registrava visitas ou relatório manual. Não achei decisão do TST sobre registro específico do
intervalo de almoço de empregado externo. Não achei decisão do TST sobre "controle paralelo" convivendo
com ponto oficial.

**Súmula 338 do TST** (livro oficial do TST, edição 2025) [Fato]:

- I: é ônus do empregador com mais de 10 empregados o registro da jornada na forma do art. 74, § 2º; a
  "não-apresentação injustificada dos controles de frequência gera presunção relativa de veracidade da
  jornada de trabalho", que pode ser elidida por prova em contrário.
- II: a presunção, mesmo prevista em norma coletiva, pode ser elidida por prova em contrário.
- III: cartões com "horários de entrada e saída uniformes são inválidos como meio de prova", invertendo o
  ônus das horas extras para o empregador.
- A súmula diz "mais de 10 empregados"; o art. 74, § 2º vigente (Lei 13.874/2019) diz "mais de 20". A
  súmula não foi atualizada nesse ponto. Qual limite os tribunais aplicam hoje: [Não verificado].

**Súmula 437 do TST (intervalo intrajornada) foi cancelada** pela Resolução 225, de 30/06/2025 (DEJT de
30/06, 01 e 02/07/2025), "por perda de eficácia a partir de 11/11/2017, pela Lei 13.467/2017" [Fato,
resolução e livro do TST]. Quem lê material anterior a julho/2025 e cita a 437 está citando súmula
cancelada. O parâmetro atual é o art. 71, § 4º: indenização só do período suprimido, mais 50%.

**STF, Tema 1.046** (ARE 1.121.633, 02/06/2022): são constitucionais acordos e convenções coletivas que
limitam direitos trabalhistas pela adequação setorial negociada, "desde que respeitados os direitos
absolutamente indisponíveis" (texto citado no Tema 300 do TST). [Fato]

### 3.3 LGPD e geolocalização

- LGPD (Lei 13.709/2018, texto compilado do Planalto até a Lei 15.352/2026) [Fato]: localização não está
  entre os dados sensíveis do art. 5º, II. Princípios do art. 6º: finalidade ("propósitos legítimos,
  específicos, explícitos e informados ao titular"), adequação, necessidade ("mínimo necessário"),
  transparência. Bases do art. 7º: obrigação legal (II), execução de contrato (V), legítimo interesse
  (IX). Art. 9º: acesso facilitado às informações. Art. 10: legítimo interesse só para finalidades
  legítimas, dados "estritamente necessários" (§ 1º), com medidas de transparência (§ 2º). Art. 18, II:
  acesso do titular. Art. 37: registro das operações de tratamento. Art. 42: reparação de dano.
- **Portaria 671, art. 101:** os dados do ponto eletrônico devem seguir a LGPD. [Fato]
- **ANPD:** o Guia Orientativo sobre Legítimo Interesse (02/02/2024) traz teste de balanceamento em três
  etapas (finalidade, necessidade, balanceamento e salvaguardas). A página da ANPD não menciona
  empregados. Um resumo secundário diz que o guia aponta a vulnerabilidade do empregado; **não conferi
  isso no guia** [Não verificado]. Não achei guia da ANPD específico sobre monitoramento de empregados;
  a regulamentação de dados na relação de trabalho aparece só como item de agenda regulatória
  [Não verificado, fonte secundária].
- **Almoço é o ponto mais delicado para localização** [Inferência]: pelo art. 71, § 2º, o intervalo não
  conta como trabalho; coletar GPS nesse período é difícil de justificar por "necessidade" se o objetivo
  é registrar a Visita. A v1 coleta GPS e bateria no almoço.
- Geolocalização como prova: o TST tem admitido geolocalização como prova digital de jornada, em
  decisões de 2024 e 2025, restrita aos horários alegados [Não verificado: li só notícias e resumos, sem
  número de processo]. Efeito prático: o dado que o app guarda pode ser pedido em juízo, a favor ou
  contra a empresa.

### 3.4 Mudanças de lei e norma verificadas em 2025-2026

| Item | Situação | Relevância |
|---|---|---|
| CLT, arts. 62, 71, 74 | Sem alteração depois de 2022 (Planalto) [Fato] | Texto estável |
| Portaria 671, capítulo do ponto eletrônico (arts. 72 a 101, Anexo IX) | Última alteração relevante: Portarias MTP 1.486/2022 e 4.198/2022 [Fato] | Requisitos do REP-P estáveis |
| Portaria Consolidada MTE nº 1, 17/12/2025, e Portarias MTE 547/2025 e 1.316/2026 | Tratam de CTPS, trabalho aos domingos no comércio e outros temas; no texto compilado, nenhuma nota de alteração depois de 2022 nos arts. 72 a 101 nem nos Anexos do REP [Fato, conferido no texto] | Nenhuma |
| Súmula 437 TST | Cancelada em 30/06/2025 [Fato] | Muda o cálculo do risco do intervalo |
| Tema 73 TST | Julgado em 24/03/2025 [Fato] | Ônus no empregador |
| Tema 300 TST | Afetado, sem tese [Fato, documento de 03/2026] | Pode mudar o jogo da norma coletiva |
| Emenda Constitucional 141, de 16/10/2026 | Art. 7º, XIII: 40h semanais. Art. 6º: 42h dois meses após a publicação (cerca de 16/12/2026, cálculo meu) e 40h um ano depois; contratos vigentes sem redução salarial; art. 8º: exceção de controle de jornada para empregado com diploma de nível superior e salário a partir de 2,5 vezes o teto do RGPS [Fato, texto do Planalto lido por resumo; confirmar no DOU] | Jornada menor aumenta o custo de erro no controle de horas. O divisor 220h da v1 muda (44h x 5 = 220; 42h x 5 = 210; 40h x 5 = 200) [Inferência]. A exceção do art. 8º dificilmente alcança Promotor [Inferência] |
| PEC do fim da escala 6x1 | A EC 141 parece ser essa PEC promulgada (repouso de 2 dias, art. 7º, XV, 2 meses após a publicação) [Inferência; as notícias que li divergem em datas] | Ver linha anterior |

## 4. Riscos de manter o registro de almoço como controle interno

A ordem é minha, do que mais pesa para o menos.

1. **Descaracterizar o art. 62, I** (ou reforçar a prova de que a empresa controla a jornada).
   Base: Tema 73, casos do TST e do TRT-18 da seção 3.2. Efeito: horas extras e pagamento de
   intervalo eventualmente devidos, sobre todo o período não prescrito. O almoço soma ao que o app já
   registra. [Fato nos precedentes; efeito no caso: Inferência]
2. **Ser tratado como registro de ponto sem ser REP.** O par saída/retorno do almoço é "hora de entrada
   e de saída" do trabalho em registro eletrônico (arts. 72, 73 e 75 da Portaria 671). Se o fiscal ou
   o juiz o ler assim, ele não atende art. 74, art. 79, art. 91 e Anexo IX. [Inferência. Não verifiquei
   a tabela de infrações nem as multas aplicáveis.]
3. **Registro contra a empresa.** Se o dado diz que o almoço durou 20 minutos, serve de prova de
   intervalo reduzido, com indenização de 50% sobre o período suprimido (art. 71, § 4º). O mesmo dado,
   se mostrar a hora cheia, protege a empresa. O risco é de qualquer controle, oficial ou não. [Fato na
   regra; efeito: Inferência]
4. **Súmula 338.** Controle de frequência mantido e não apresentado em juízo sem justificativa gera
   presunção de veracidade da jornada alegada (item I). Registros com horário uniforme ou preenchido
   automaticamente não valem como prova (item III). Vale para qualquer "controle de frequência"
   que a empresa tenha, o do app inclusive. [Inferência de aplicação ao app; a súmula só fala em
   "controles de frequência"]
5. **Divergência com outro registro.** Ponto oficial diz uma coisa e o app outra. Não achei julgado
   sobre isso [lacuna]. [Inferência]
6. **LGPD:** base legal, finalidade e transparência do GPS no intervalo (seção 3.3); responsabilidade
   por dano (art. 42); e o art. 101 da Portaria 671 reforça o dever. [Fato nas normas]
7. **Fiscalização:** o art. 100 da Portaria 671 obriga o empregador a entregar ao Auditor-Fiscal dados de
   sistemas que permitam aferir jornada, "a exemplo dos sistemas de rastreamento via satélite". O app
   cabe nessa descrição. [Fato no texto; enquadramento do app: Inferência]
8. **Nome e tela.** A tela da v1 se chama `PontoPage`. "Ponto" no nome e na interface reforça a
   confusão com ponto oficial. [Inferência]

## 5. O que precisa ter e o que não pode ter

### 5.1 O que torna um registro eletrônico **oficial** (fato)

Para ser REP-P, o app teria de cumprir: registro no INPI (art. 91); Atestado Técnico e Termo de
Responsabilidade (art. 89); comprovante ao trabalhador após cada marcação (art. 79 e 80); NSR, hash
SHA-256; relógio sincronizado com a Hora Legal (Anexo IX); armazenamento que impede apagar ou alterar;
AFD e AEJ (arts. 81 e 83); assinatura ICP-Brasil (art. 88); sem as quatro práticas vedadas pelo art.
74. É isso que o ticket chama de "REP-P"; o mapa deixa o REP-P fora de escopo.

### 5.2 O que um controle interno precisa ter e não pode ter

Não existe norma que defina isso. O que segue é derivado da seção 3, **não vem da lei**
[Inferência]:

**Não pode (para reduzir a confusão com ponto oficial):**
- Usar "ponto", "bater ponto", "Comprovante de Registro de Ponto do Trabalhador" ou NSR na interface e
  nos documentos.
- Calcular a partir dele horas trabalhadas, saldo, banco de horas, horas extras ou emitir "espelho".
- Exigir autorização, restringir horário de marcação ou preencher o horário automaticamente (as
  práticas vedadas ao REP pelo art. 74 também derrubariam o valor de prova).
- Registrar horário fixo ou "britânico" (Súmula 338, III).
- Permitir edição silenciosa por Admin ou Supervisor (art. 74, IV e art. 98 tratam o dispositivo de
  alteração como indício de fraude no ponto).
- Coletar localização durante o intervalo sem necessidade demonstrada.

**Precisa ter:**
- Finalidade declarada **e verdadeira** (a finalidade real, não a escrita, é o que vale). Quem decide é
  o dono do produto com jurídico/RH.
- Ciência do Promotor sobre o que é coletado, para quê, por quanto tempo e quem vê (LGPD arts. 6º, I e
  VI, e 9º), e base legal registrada, com teste de balanceamento se for legítimo interesse (art. 7º,
  IX; Guia da ANPD; art. 37).
- Coleta mínima (art. 6º, III e art. 10, § 1º): horário de saída e retorno; sem GPS e bateria no
  intervalo, salvo justificativa.
- Trilha de auditoria de qualquer correção (quem, quando, por quê), em vez de edição silenciosa.
- Acesso do Promotor aos próprios registros (LGPD art. 18, II).
- Prazo de retenção definido pelo jurídico. A prescrição trabalhista é de 5 anos durante o contrato e 2
  anos após o fim (CF, art. 7º, XXIX, citado no Tema 300 do TST). [Retenção: Inferência]
- Capacidade de exportar os dados se um Auditor-Fiscal pedir (Portaria 671, art. 100).

Tensão: trilha de auditoria e dados imutáveis são também o que dá valor de prova e o que lembra um REP.
Quem decidir pelo almoço opcional ou por nada deve pesar esse efeito.

## 6. O que muda se a empresa já usa outro sistema de ponto

**Cenário A. Os Promotores já batem ponto oficial** (REP-C, REP-A, REP-P, manual ou mecânico).
- A empresa já controla a jornada e dificilmente sustenta art. 62, I para esse grupo. [Inferência]
- O intervalo já tem como ser tratado no ponto oficial: o art. 74, § 2º da CLT permite pré-assinalar o
  repouso, e o MTE (Q54) diz que, se houver pré-assinalação, as marcações precisam constar do AEJ e do
  Espelho. Um registro do almoço no app vira **segundo controle do mesmo fato**, com risco de
  divergência e de aplicar Súmula 338 sobre qual dos dois a empresa apresenta.
- A Portaria 671 aceita que o coletor de marcações seja um programa (art. 75, parágrafo único) e prevê
  "aplicativo mobile" como identificador de coletor. **Se** o fornecedor do ponto oficial for um REP-P
  que aceite coletor de terceiros, o app poderia ser coletor dele. Depende do fornecedor e traria o
  escopo de REP-P que o mapa exclui. [Fato na norma; viabilidade: Não verificado]
- Base legal: ponto oficial é obrigação legal (LGPD art. 7º, II); o registro do app seria outro
  tratamento, com outro teste (provavelmente legítimo interesse, art. 7º, IX). [Inferência]

**Cenário B. A empresa usa ponto oficial para outros empregados, mas enquadra Promotores no art. 62,
I.** O registro de almoço (e Jornada, Visitas, Rota) contradiz o enquadramento declarado na CTPS e no
registro de empregados. É o cenário de maior risco do item 1. [Inferência]

**Cenário C. Ponto por exceção** (art. 74, § 4º da CLT; arts. 93 e 94, parágrafo único da Portaria 671;
Decreto 10.854, art. 31, § 2º, III). Exige acordo individual escrito, convenção ou acordo coletivo.
Se existir, o app teria que se alinhar ao que o acordo define como exceção. Uma fonte secundária diz que
decisões recentes do TST não reconheceram ponto por exceção; **não verifiquei**.

**Cenário D. Não há nenhum controle de jornada para Promotores** (art. 62, I assumido). Vale o que está
na seção 4, em particular o item 1. Também vale conferir a anotação do art. 62, I na CTPS e no registro
de empregados, exigida pelo texto do inciso. Efeito jurídico da falta de anotação: [Não verificado].

## 7. Opções possíveis (neutras)

| Opção | Efeito sobre os riscos | Observação |
|---|---|---|
| Remover o almoço do app (manter só Jornada e Visitas) | Reduz o risco 2 e a coleta de GPS no intervalo | Riscos 1 e 4 permanecem pelo que sobra no app |
| Manter como controle interno com as salvaguardas de 5.2 | Mantém o dado de defesa (prova de intervalo) e as exposições 1 a 4 | Exige decisão de finalidade e retenção |
| Manter só a hora, sem GPS e bateria | Reduz o risco 6 | Não resolve 1 a 3 |
| Fazer o app coletor de um REP-P de fornecedor | Passa o registro a oficial, com todos os requisitos de 5.1 | Contradiz o "fora de escopo" do mapa; muda o enquadramento do grupo |
| Deixar o intervalo no ponto da empresa e não replicar no app (se houver ponto) | Evita duplicidade (cenário A) | Depende de integração ou de processo do RH |
| Tratar por norma coletiva | Pode reconhecer autonomia (art. 62, I) | Resultado incerto: 3ª e 8ª Turmas decidiram em sentidos opostos em 2025; Tema 300 pendente |

## 8. O que o jurídico e o RH precisam validar

1. **Como a empresa enquadra hoje os Promotores:** art. 62, I (anotado na CTPS e no registro de
   empregados) ou jornada controlada? Há ponto oficial para eles? Qual tipo? A base de 220h na v1 sugere
   jornada controlada.
2. **Quem são os Promotores:** empregados do Grupo (CLT) ou de empresa terceirizada ou agência?
3. **O que a empresa quer provar com o almoço** e se isso é compatível com o enquadramento do item 1.
4. **Se o registro de almoço, como está na v1, seria visto como "anotação do horário de trabalho em
   registro eletrônico"** (art. 75 da Portaria 671) e qual a exposição a auto de infração.
5. **Norma coletiva da categoria** sobre jornada de externos, intervalo e ponto, e a situação do Tema 300
   do TST à época da decisão.
6. **Base legal e RIPD** para tratar horário e GPS: legítimo interesse, obrigação legal ou outra; se o
   intervalo está dentro ou fora da Jornada para fins de localização; prazo de retenção.
7. **Efeito da EC 141/2026** sobre as jornadas, o divisor de custo e a escala dos Promotores (data de
   início das 42h, regime de compensação).
8. **Limite de empregados do art. 74, § 2º** (20) versus a Súmula 338 (10) e como os tribunais da
   região aplicam hoje.
9. **Se o fornecedor do ponto oficial (quando existir) aceita o app como coletor** e se isso interessa.
10. **Confirmar fontes marcadas como [Não verificado]** (seções 3.2 a 3.4 e 6).

## 9. Limites desta pesquisa

- Li o texto compilado da Portaria 671 (PDF do MTE com folha de rosto até a Portaria MTE 1.316/2026),
  a Res. TST 225/2025, o livro de súmulas do TST (2025), a ficha do Tema 73 e a do Tema 300, o texto
  da LGPD e da EC 141 no Planalto (este último por resumo extraído) e o inteiro teor de uma decisão do
  TST. As demais decisões foram lidas por notícias dos tribunais ou da CNI.
- Os sites `tst.jus.br` (backend de jurisprudência), `trt3.jus.br` e `trt5.jus.br` responderam 403 ou 503
  para parte dos documentos. Não li o acórdão do Tema 73 na íntegra.
- Não pesquisei multas e tabela de infrações da Portaria 671 nem o regime de intervalo por norma coletiva
  (art. 611-A, III da CLT).
- Não li o código da v1; só o diagnóstico.
- Jurisprudência de promotor de vendas e repositor de PDV específica sobre registro de intervalo: não
  achei. A analogia vem de vendedores externos.

## Fontes

Primárias (norma e tribunais):
- CLT, Decreto-Lei 5.452/1943 (compilado): https://www.planalto.gov.br/ccivil_03/decreto-lei/del5452.htm
- Decreto 10.854/2021, arts. 31 e 32: https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2021/decreto/d10854.htm
- Portaria MTP 671/2021, texto compilado (MTE, folha de rosto até a Portaria MTE 1.316/2026):
  https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/legislacao/portarias-1/portarias-vigentes-3/WORDPortarian671de8denovembrode2021compilada21.07.2026.pdf
- Portaria MTP 1.486/2022 (DOU 06/06/2022, seção 1, p. 252): https://www.in.gov.br/en/web/dou/-/portaria-mtp-n-1.486-de-3-de-junho-de-2022-405577190
- MTE, Registro Eletrônico de Ponto e Perguntas e Respostas:
  https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/fiscalizacao-do-trabalho/rep e
  https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/fiscalizacao-do-trabalho/Perguntas%20e%20Respostas%20REP
- TST, Tema 73 (IRR): https://www.tst.jus.br/documents/10157/0/IRR073+(1).pdf/92892d2f-e962-520f-4459-8b8571ab0f4f?t=1744139134281
- TST, Tema 300 (IRR): https://www.tst.jus.br/documents/d/guest/irr300-2-pdf
- TST, Resolução 225/2025: https://juslaboris.tst.jus.br/handle/20.500.12178/251919
- TST, livro de súmulas e OJs (2025): https://www.tst.jus.br/documents/d/guest/livrointernet-12-pdf
- TST, ARR-1010-15.2016.5.06.0103 (2ª Turma): https://jurisprudencia-backend.tst.jus.br/rest/documentos/479b3edb907b932182f5e7b7342cbe76
- TST, notícia sobre AIRR-1000735-81.2022.5.02.0028 (3ª Turma): https://www.tst.jus.br/-/vendedora-externa-de-cigarros-tem-reconhecido-direito-a-horas-extras
- TST, notícia sobre RR-1001476-35.2019.5.02.0026 (1ª Turma): https://www.tst.jus.br/-/vendedora-de-rem%C3%A9dios-n%C3%A3o-comprova-controle-de-jornada-por-tablet
- TST, notícia sobre RRAg-1001040-70.2018.5.02.0007 (8ª Turma): https://www.tst.jus.br/en/-/entrevistador-de-m%C3%ADdia-que-usava-tablet-com-gps-n%C3%A3o-comprova-controle-de-jornada
- TRT-18, 0000766-91.2025.5.18.0053: https://www.trt18.jus.br/portal/aplicativo-com-gps-e-registro-de-check-in-em-visitas-comprova-controle-de-jornada-e-garante-horas-extras-a-trabalhador-externo/
- STF, Tema 1.046: https://portal.stf.jus.br/jurisprudenciaRepercussao/verAndamentoProcesso.asp?incidente=5415427&numeroProcesso=1121633&classeProcesso=RE&numeroTema=1046
- Emenda Constitucional 141/2026: https://www.planalto.gov.br/ccivil_03/constituicao/emendas/emc/emc141.htm
- LGPD, Lei 13.709/2018 (compilada): https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm
- ANPD, Guia de Legítimo Interesse (notícia de 02/02/2024): https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-lanca-guia-orientativo-sobre-legitimo-interesse

Secundárias (usadas só onde marcado):
- CNI, 8ª Turma, norma coletiva e trabalho externo: https://conexaotrabalho.portaldaindustria.com.br/noticias/detalhe/trabalhista/-geral/tst-valida-norma-coletiva-que-reconhece-autonomia-em-trabalho-externo-e-dispensa-controle-de-horario/
- CNI, 1ª Turma, tablet e GPS: https://conexaotrabalho.portaldaindustria.com.br/noticias/detalhe/trabalhista/-geral/1-turmatst-uso-de-tablet-e-gps-nao-e-suficiente-para-comprovar-controle-de-jornada-de-trabalho-externo/
- Migalhas, "Jornada do art. 62, I, da CLT" (20/08/2026, opinião): https://www.migalhas.com.br/depeso/462774/jornada-do-art-62-i-da-clt-excecao-que-a-tecnologia-ja-enterrou
- Migalhas, TST e geolocalização como prova: https://www.migalhas.com.br/depeso/410020/tst-autoriza-uso-de-geolocalizacao-como-prova-de-jornada
