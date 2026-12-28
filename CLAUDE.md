# Sistema Juventus Vôlei — Documento do projeto

> **Para o Claude Code:** este é o documento-mestre do projeto. Leia-o inteiro antes de escrever qualquer código e volte a ele sempre que houver dúvida. Ele reúne todas as decisões tomadas com o dono do projeto, os motivos de cada uma e o que ainda está pendente. Quando algo aqui for ambíguo ou contraditório, **pergunte antes de supor**.

---

## 0. Como trabalhar neste projeto

- **Quem conduz:** Prof. Dr. Carlos Leandro Tiggemann, preparador físico da Juventus Vôlei. Ele conhece PostgreSQL e Supabase, mas **não é desenvolvedor profissional**. Explique decisões técnicas em português claro, sem jargão desnecessário.
- **Idioma:** toda a conversa, a interface, as mensagens de erro e os comentários de código voltados ao usuário são em **português do Brasil**. Nomes de variáveis, tabelas e funções podem ser em português ou inglês, desde que de forma consistente (sugestão: tabelas e colunas em português, sem acento, em `snake_case`).
- **Uma etapa por vez** (seção 14). Ao fim de cada etapa:
  - diga o que foi feito;
  - diga como testar, com passos que ele consiga seguir;
  - diga qual é a próxima etapa;
  - espere a confirmação para seguir.
- **Antes de decisões difíceis de desfazer** (estrutura do banco, autenticação, exclusão de dados, bibliotecas centrais), apresente as opções com prós e contras e **pergunte**.
- **Comandos:** quando ele precisar rodar algo, diga exatamente o comando e em que pasta.
- **Nunca use dados reais no desenvolvimento.** Use apenas dados fictícios (seed). Os arquivos reais de exemplo (relatório do banco, planilhas de respostas) contêm dados de menores: **ficam fora do git** (ver 12.3).
- **Referência visual:** o arquivo `referencia/Juventus_sistema_demonstracao.html` é uma demonstração navegável, feita só em HTML e JavaScript e sem banco, que mostra as telas e o visual esperados. Use-o como referência de layout, linguagem e fluxo, **não como código-base**.

- **Next.js 16:** esta versão mudou bastante (ex.: `middleware` agora se chama `proxy`, Cache Components ligado). Antes de escrever código do Next, leia `AGENTS.md` e a documentação em `node_modules/next/dist/docs/`.
- **Decisões tomadas depois deste documento** estão na seção 16 e valem por cima das seções anteriores.

---

## 1. Contexto

A **Juventus Vôlei** (Teutônia, RS) mantém uma escolinha de vôlei **mista** (meninas e meninos), com cerca de **800 atletas** distribuídas em **núcleos**: escolas parceiras, um programa formativo e as equipes competitivas. Cada núcleo tem suas turmas e seu valor de mensalidade.

**Como funciona hoje:**
- As matrículas chegam por **um Google Forms para cada núcleo (escola)**. As respostas viram planilhas, e os dados são passados à mão.
- As listas de atletas (transporte para jogos, inscrições, chamadas) são montadas à mão.
- As mensalidades são cobradas por **boleto no Sicoob**. O financeiro confere o relatório do banco linha por linha para saber quem pagou. Quem paga atrasado por **Pix** é controlado à parte.
- Isso dá muito trabalho e gera erros.

**O que o sistema resolve:**
1. A matrícula anual passa a ser **importar a planilha do formulário**, e o sistema preenche ou atualiza todas as atletas de uma vez.
2. Qualquer lista de atletas sai em PDF em segundos, com os campos que a pessoa escolher.
3. O relatório de boletos do banco é importado e o sistema **dá baixa sozinho** nas mensalidades pagas. Só os casos duvidosos ficam para conferência, e os pagamentos por Pix são marcados à mão.

---

## 2. Escopo da primeira versão

**Dentro:**
1. Cadastro de atletas e responsáveis: importação dos formulários do Google, cadastro manual avulso e edição
2. Campos do cadastro configuráveis pelo admin
3. Gerador de listas em PDF ("Listagem de Atletas") com registro de quem gerou
4. Mensalidades: tabela de preços por núcleo e temporada, cobranças mensais esperadas, importação do relatório de boletos do Sicoob, conciliação automática, fila de revisão, baixa manual (Pix e outros) e painel
5. Administração: campos, núcleos, turmas e preços, usuários e registro de listas
6. Login com três perfis (admin, financeiro, treinador)

**Fora (não implementar agora):**
- Treinamentos e testes físicos, gráficos de evolução e laudos. Podem voltar numa versão futura, então **não feche a porta** no modelo de dados, mas não construa nada disso.
- Dados de saúde (ver 6.3)
- Fotos: nem da atleta, nem de documentos (ver 6.3)
- Acesso de pais e atletas ao sistema
- Geração de boletos e cobrança Pix integrada ao banco
- Envio automático de mensagens (WhatsApp, e-mail, SMS)
- Controle de presença ou frequência
- Reforço avançado de login: dois fatores, bloqueio por tentativas etc. Fica para uma etapa posterior, **com a estrutura preparada**.

---

## 3. Stack

| Parte | Escolha | Observação |
|---|---|---|
| Banco, autenticação e arquivos | **Supabase** (Postgres + Auth + Storage) | **RLS em todas as tabelas desde a primeira migração** |
| Front-end | **Next.js + TypeScript** (App Router) | Sugestão; proponha alternativa só com motivo forte |
| Hospedagem | **Vercel** | |
| Comparação de nomes | extensão **`pg_trgm`** do Postgres | `similarity()` e índices GIN |
| Leitura de planilhas | biblioteca à sua escolha (ex.: SheetJS/`xlsx`, `papaparse`) | justifique |
| Leitura de PDF | à sua escolha (ex.: `pdfjs-dist`, `pdf-parse`) | só como formato de reserva |
| Geração de PDF | à sua escolha (ex.: `@react-pdf/renderer`, ou HTML para PDF no servidor) | justifique |
| Migrações | **Supabase CLI**, versionadas no repositório | nada de alteração manual sem migração |

**Plano do Supabase:** o desenvolvimento acontece no plano **Free**, numa **organização exclusiva da Juventus**. Antes de entrarem dados reais, a organização passa ao plano **Pro**, por causa do backup diário. O código não pode depender do plano.

**Variáveis de ambiente:** a URL do Supabase e a chave pública (anon) vão no front-end. A **service role key nunca vai para o navegador**: é usada só no servidor (Route Handlers ou Server Actions) e fica fora do git (`.env.local` no `.gitignore`).

---

## 4. Usuários, perfis e permissões

| Perfil | Atletas e responsáveis | Importar formulários | Listas em PDF | Mensalidades | Administração |
|---|---|---|---|---|---|
| **Admin** | ver, criar, editar | sim | gerar | ver e editar tudo | acesso total |
| **Financeiro** | ver dados básicos e responsáveis | não | não | ver e editar tudo, importar relatório, baixa manual | não |
| **Treinador** | **ver** (somente leitura, todos os núcleos) | não | gerar | não | não |

Regras:
- As permissões são garantidas **no banco (RLS)**, não só escondidas na interface. Um treinador que chame a API direto não pode ver valores de mensalidade nem editar nada.
- O treinador **não vê** a situação da mensalidade de ninguém.
- Pais e atletas não têm acesso.
- **Login:** e-mail e senha pelo Supabase Auth. O perfil fica numa tabela `perfis` ligada a `auth.users`. Não há cadastro público: os usuários são criados pelo admin. A estrutura deve permitir, depois, dois fatores, política de senha, bloqueio por tentativas e expiração de sessão.

---

## 5. Núcleos, turmas e preços

### 5.1 Estrutura
- **Cada atleta pertence a uma única turma.** Não existe atleta em duas turmas ao mesmo tempo: isso foi decidido explicitamente.
- Cada turma pertence a um **núcleo**.
- O preço da mensalidade é definido **por núcleo e por temporada**.

### 5.2 Dados iniciais (seed de produção)

| Núcleo (sigla) | Turmas | 2026 | 2027 |
|---|---|---|---|
| Colégio Madre Bárbara (CMB) | Mini manhã, Mini baby, Mini tarde 1, Mini tarde 2, Pré mirim, Mirim, Infantil | R$ 165,00 | R$ 185,00 |
| Colégio Martin Luther (CML) | Mini baby, Mini, Mirim/infantil | R$ 110,00 | R$ 125,00 |
| Colégio Gustavo Adolfo (GA) | Mini, Mirim feminino, Mirim/infantil masculino, Infantil/infanto feminino | R$ 130,00 | R$ 145,00 |
| Colégio Teutônia (Coteu) | Mini/mirim | R$ 80,00 | R$ 95,00 |
| APDL formativo | Mirim manhã, Mini manhã, Mini tarde | **pendente** | **pendente** |
| Competitivo feminino | Pré mirim, Mirim A, Mirim B, Infantil A (G2), Infantil B (G1), Infanto | R$ 120,00 | R$ 135,00 |
| Competitivo masculino | Mirim masculino, Infantil masculino | R$ 85,00 | R$ 95,00 |

### 5.3 Regras de preço
- **A temporada vira em janeiro:** as competências de janeiro a dezembro de 2027 usam os valores de 2027.
- O Pré mirim do Madre Bárbara paga o valor do CMB. O valor de R$ 85/95 vale para o Pré mirim do competitivo e para o competitivo masculino (*confirmar*).
- A mensalidade da atleta é **calculada** a partir da tabela (núcleo da turma + temporada da competência). O cadastro **não** guarda o valor, só as **exceções**: desconto ou bolsa (percentual **ou** valor fixo) e motivo.
- Núcleos, turmas e preços são editáveis na administração. Uma temporada nova é cadastrada uma vez, sem mexer nas 800 atletas.
- Preço "pendente" (APDL): o sistema deve aceitar núcleo sem preço definido e mostrar "a definir", sem gerar cobrança até o valor ser cadastrado.

### 5.4 Treinadores por turma

| Treinador | Turmas |
|---|---|
| Matheus | Colégio Teutônia: Mini/mirim · Madre Bárbara: Pré mirim, Mirim, Infantil, Mini manhã, Mini tarde 2 |
| Angela | Martin Luther: todas as turmas · Madre Bárbara: Mini baby, Mini tarde 1 |
| Marlon | Gustavo Adolfo: Mini, Mirim feminino, Mirim/infantil masculino · Competitivo feminino: Infanto |
| Savio | APDL formativo: todas as turmas · Competitivo feminino: Pré mirim, Mirim B, Infantil A (G2), Infantil B (G1) |
| Augusto | Competitivo feminino: Mirim A |
| João | Gustavo Adolfo: Infantil/infanto feminino |
| Savio, Matheus e Marlon (revezam) | Competitivo masculino: Mirim masculino, Infantil masculino |

- **Uma turma pode ter mais de um treinador** (caso do competitivo masculino), então a ligação é N:N.
- Essa ligação é informativa e serve de filtro ("minhas turmas"). Pela seção 4, o treinador continua **vendo todas as atletas**.
- *Confirmar:* "mini 1" e "mini 2" do Madre Bárbara foram entendidos como **Mini tarde 1** e **Mini tarde 2**.

### 5.5 Categoria por idade
- A categoria (Mini, Pré mirim, Mirim, Infantil, Infanto) é **calculada** pela data de nascimento, com **regra de corte configurável** na administração. Na Juventus: mirim = sub-14, infantil = sub-16, infanto = sub-19, contados pelo ano de nascimento em relação à temporada.
- Serve para **informação e filtro**. Não substitui a turma, porque as turmas das escolas misturam idades ("Mirim/infantil", "Mini/mirim").

---

## 6. Cadastro de atletas

### 6.1 Campos iniciais

**Campos essenciais** (fixos, não podem ser removidos nem arquivados):
- Nome completo
- Data de nascimento
- **CPF**: é a **chave de identificação** da atleta e deve ser único
- Núcleo e turma

**Campos padrão** (vêm dos formulários; o admin pode renomear, mudar a obrigatoriedade e arquivar):

| Campo | Tipo | Obrigatório |
|---|---|---|
| Altura | número (metros, aceitar vírgula) | não |
| Celular da atleta | texto (telefone) | não |
| Escola em que estuda | texto | sim |
| Série | texto | sim |
| Turno escolar | escolha: Manhã, Tarde, Noite | sim |
| Endereço | texto (**campo único**, como vem do formulário) | sim |
| Escolinha ou clube anterior | texto | não |

**Campos só do site** (não vêm do formulário; *confirmar se ficam*):

| Campo | Tipo | Observação |
|---|---|---|
| Situação | escolha: Ativa, Afastada, Desligada | padrão "Ativa" |
| Data de entrada | data | padrão: data da primeira importação |
| Posição | escolha | opcional |
| Mão dominante | escolha | opcional |

**Responsáveis** (tabela própria, relação N:N com atletas):
- **Pai:** nome, CPF, celular, e-mail
- **Mãe:** nome, CPF, celular, e-mail
- **Outros responsáveis**, adicionados no site: nome, CPF, parentesco (avó, avô, tia, tio, padrasto, madrasta, tutor…), celular, e-mail
- **Irmãos compartilham o mesmo responsável**, reconhecido pelo CPF do responsável. Isso é essencial para a conciliação de boletos de irmãos.
- **Responsável financeiro:** exatamente um dos responsáveis ligados à atleta
- **Pagantes adicionais:** textos de "sacado" ou nomes que costumam pagar por aquela atleta. São alimentados automaticamente pela conciliação (9.4) e editáveis.

**Financeiro da atleta:** desconto ou bolsa (percentual ou valor) e motivo.

### 6.2 Campos configuráveis pelo admin
O admin deve conseguir, de forma simples e sem programar:
- **criar** campos: nome, tipo (texto, número, data, múltipla escolha com opções, sim ou não), obrigatoriedade e se vale para todos os núcleos ou para núcleos específicos;
- **renomear**, **reordenar** e mudar a **obrigatoriedade**;
- **arquivar** campos: somem do cadastro, da importação e das listas, mas os **dados antigos continuam guardados**;
- editar as opções de campos de múltipla escolha.

**Todo campo**, essencial, padrão ou criado, aparece **automaticamente** no cadastro e edição, na importação (como destino de coluna), nos filtros e nas colunas das listas em PDF.

Sugestão de modelagem (avalie e proponha):
- tabela `campos_definicao` com chave, rótulo, tipo, opções (`jsonb`), obrigatório, ativo, ordem, escopo por núcleo e se é essencial;
- campos essenciais e padrão como colunas reais da tabela `atletas`, mapeados em `campos_definicao`;
- campos criados pelo admin como valores numa coluna `jsonb` (`dados_extras`) em `atletas`, validados por tipo no servidor.

### 6.3 Dados que NÃO são guardados (decisões tomadas, não reverter)
- **Saúde:** a pergunta "Tem problema de saúde? Se sim, qual?" existe nos formulários, mas **é ignorada na importação** e não é armazenada em nenhum lugar.
- **Foto do documento de identidade:** existe nos formulários (upload), mas **é ignorada na importação**. Nenhuma imagem é baixada do Google Drive nem guardada.
- **Foto da atleta:** não há nesta versão.

*Motivo:* são dados sensíveis de menores, e o clube preferiu não ter a responsabilidade de guardá-los.

### 6.4 Cadastro manual e edição
- Botão **"Cadastrar atleta"** para casos avulsos, com os mesmos campos. O caminho principal continua sendo a importação.
- **Edição** de todos os dados da atleta e dos responsáveis, pelo admin.
- Pelo menos **um responsável** com nome é exigido para salvar.
- **Auditoria:** toda criação e alteração fica registrada (quem, quando, o que mudou: valores antes e depois).

---

## 7. Importação dos formulários do Google

### 7.1 Contexto
- Existe **um Google Forms para cada núcleo**. As perguntas são **as mesmas em todos**; muda só a lista de turmas da primeira pergunta.
- A importação é a **forma de matrícula de todo ano**: os pais preenchem o formulário, a secretaria baixa a planilha de respostas (`.xlsx` ou `.csv`) e importa.
- O sistema **não** se conecta ao Google nesta versão: a planilha é enviada como arquivo.

### 7.2 Perguntas do formulário atual (competitivo feminino), na ordem

| # | Pergunta (texto exato do Forms) | Tipo no Forms | Obrig. no Forms | Destino no sistema |
|---|---|---|---|---|
| — | Carimbo de data/hora | (gerado pelo Google) | — | não importar (pode ser guardado como data da resposta) |
| 1 | Selecione a turma: | múltipla escolha | sim | turma |
| 2 | Nome completo do aluno: | texto | sim | nome |
| 3 | Data de nascimento: | data | sim | data de nascimento |
| 4 | Altura: | texto | sim | altura |
| 5 | CPF: | texto | sim | CPF da atleta |
| 6 | Celular do aluno: | texto | sim | celular |
| 7 | Escola que estuda: | texto | sim | escola |
| 8 | Série: | texto | sim | série |
| 9 | Turno em que estuda: | múltipla escolha (Manhã, Tarde, Noite) | sim | turno escolar |
| 10 | Endereço: | texto | sim | endereço |
| 11 | Tem problema de saúde? Se sim, qual? | texto | sim | **NÃO IMPORTAR** |
| 12 | Já frequentou outra escolinha ou outro clube? Se sim, qual? | texto | sim | escolinha ou clube anterior |
| 13 | Nome do pai: | texto | sim | pai: nome |
| 14 | CPF do pai: | texto | sim | pai: CPF |
| 15 | Celular do pai: | texto | sim | pai: celular |
| 16 | Email do pai: | texto | sim | pai: e-mail |
| 17 | Nome da mãe: | texto | **não** | mãe: nome |
| 18 | CPF da mãe: | texto | sim | mãe: CPF |
| 19 | Celular da mãe: | texto | sim | mãe: celular |
| 20 | Email da mãe | texto | sim | mãe: e-mail |
| 21 | Responsável financeiro: | **texto livre** | sim | responsável financeiro (interpretar) |
| 22 | Foto do documento de identidade do aluno: | upload | não | **NÃO IMPORTAR** |

Os textos das perguntas podem variar levemente entre os formulários (com ou sem ":", acentos). A ligação sugerida deve ser **tolerante** a isso.

### 7.3 Fluxo na tela
1. **Arquivo:** a secretaria escolhe o **núcleo** e envia a planilha.
2. **Ligação das colunas:** o sistema lê o cabeçalho e sugere, para cada coluna, o campo de destino. As opções são todos os campos ativos, os campos de pai e mãe, "responsável financeiro", **"Não importar"** e **"Criar campo novo"** (que cria o campo e já o liga à coluna). A pessoa confere e ajusta.
   - Colunas de saúde e foto do documento vêm **pré-marcadas como "Não importar"**.
   - A ligação fica **salva por núcleo**, e as importações seguintes já vêm ligadas.
3. **Prévia (nada é gravado ainda):** quantas atletas serão **criadas**, quantas serão **atualizadas** e uma lista das **linhas com problema**, com o motivo.
4. **Confirmação:** grava tudo numa transação e mostra o resumo final. As linhas com problema ficam separadas para correção, sem ser descartadas.

### 7.4 Regras de importação
- **Identificação:** atleta com o **mesmo CPF** já cadastrado é **atualizada**; CPF novo cria uma atleta nova.
- **Atualização:** os campos vindos da planilha **sobrescrevem** os existentes. Campos que não vieram na planilha (ex.: campos só do site, desconto) **não são apagados**. A alteração entra na auditoria.
- **Limpeza:**
  - CPF: só dígitos. CPF com dígitos faltando ou dígito verificador inválido gera uma linha com problema.
  - Celular: só dígitos, normalizado para (DD) 9XXXX-XXXX quando possível.
  - Data de nascimento: aceitar dd/mm/aaaa e o formato de data do Excel.
  - Altura: aceitar "1,52", "1.52", "152" (cm) e "1,52m", convertendo para metros.
  - Nomes: remover espaços extras. Guardar como digitado, mas comparar sem acento e sem diferença de maiúsculas.
- **Turma:** deve existir no núcleo escolhido. Se não existir, a linha fica com problema ("Turma 'Mirim C' não existe no Competitivo feminino").
- **Responsáveis:** criar ou **reaproveitar pelo CPF** do responsável, o que liga irmãos ao mesmo pai ou mãe. Se o CPF do responsável estiver vazio, criar sem CPF, mas sinalizar.
- **Responsável financeiro (texto livre):** interpretar "pai", "mãe", "o pai", "a mãe" e variações, ou um nome igual ou parecido ao do pai ou da mãe. Se não der para decidir, deixar **pendente** para a secretaria escolher. Isso vale como linha com aviso, não como erro bloqueante.
- **Idempotência:** importar a mesma planilha duas vezes **não duplica** nada.
- **Desempenho:** ~800 linhas por importação no total, distribuídas em vários arquivos. Processar no servidor.

---

## 8. Listas em PDF ("Listagem de Atletas")

- **Quem usa:** admin e treinadores.
- **Passo 1, atletas:**
  - filtros por núcleo, turma, categoria, idade, situação e qualquer campo do cadastro;
  - depois de filtrar, a lista aparece com caixas marcadas, e a pessoa pode **tirar ou incluir atletas uma a uma**. Exemplo real: "todas do Mirim, menos a Sofia".
- **Passo 2, campos:** a pessoa escolhe as colunas entre **todos os campos ativos** da atleta e os dos **responsáveis** (nome, CPF e celular do pai e da mãe, responsável financeiro). Exemplo real: lista de transporte com nome completo, CPF, nome dos pais e CPF dos pais.
- **Passo 3, título:** padrão "Listagem de Atletas", **editável na hora** (ex.: "Lista de transporte, Copa X").
- **Ordenação:** alfabética por nome (padrão), com opção por turma.
- **PDF:**
  - cabeçalho com o escudo da Juventus, título, núcleo e turma filtrados e total de atletas;
  - tabela numerada, layout limpo, **sem coluna em branco** para assinatura;
  - rodapé com data, hora e usuário que gerou, mais o aviso "Documento com dados pessoais. Não compartilhe fora do clube.";
  - orientação paisagem automática quando houver muitas colunas.
- **As listas não ficam salvas como modelo:** cada uma é montada na hora.
- **Registro obrigatório:** toda geração grava quem, quando, título, filtros, campos e número de atletas (opcionalmente os IDs). Esse registro aparece na **tela de administração**. O motivo é que as listas podem conter CPF de menores.

---

## 9. Mensalidades

### 9.1 Conceitos
- **Competência:** o mês a que a mensalidade se refere (ex.: dezembro de 2026).
- **Cobrança esperada:** para cada atleta ativa e cada competência, o sistema gera uma cobrança com o valor da tabela do núcleo (temporada da competência), já aplicado o desconto. Ex.: no dia 1º de cada mês, ou sob demanda pelo financeiro.
- **Pagamento:** registro de dinheiro recebido, por boleto (importado) ou manual (Pix, dinheiro, transferência). **Um pagamento pode cobrir várias cobranças**: irmãos num só boleto, ou vários meses de uma vez.
- **Situação de cada cobrança:** `em aberto` → `paga (boleto)` ou `paga (manual)`. Também pode ficar `em atraso` (vencida e em aberto), `cancelada` (pelo clube) ou `isenta`.
- **O sistema não gera boletos.** Os boletos continuam sendo emitidos no Sicoob, como hoje (carnê).

### 9.2 O relatório de boletos do Sicoob

**Origem:** Sicoobnet, relatório **"Relatório - Títulos por Período"**, tipo de consulta **"Liquidação e baixa"**, com data inicial e final.

**Formatos, por preferência:**
1. **Planilha (Excel/CSV)** exportada pelo Sicoobnet: **formato principal**. O dono confirmou que existe; o arquivo de exemplo ainda será fornecido.
2. **PDF** do mesmo relatório: **reserva**. O texto é extraível, mas **a ordem das colunas varia entre linhas** (às vezes o sacado vem antes do número, às vezes depois), então o parser precisa ser robusto.
3. **Arquivo de retorno CNAB (.RET)**: padrão bancário e o mais confiável. Suporte opcional, se o banco oferecer.

**Cabeçalho do relatório:** tipo de consulta, período, conta corrente, cedente, código do contrato.

**Colunas de cada boleto:**

| Coluna | Significado |
|---|---|
| **Sacado** | quem paga; formato "RESPONSÁVEL / ATLETA" (ver 9.3) |
| **Nosso Número** | identificador único do boleto no banco (ex.: `713-6`). **Chave de idempotência** |
| **Seu Número** | ex.: `VOLEIBOL-05`. É o **número da parcela do carnê**, **não** o mês |
| **Valor (R$)** | valor do boleto |
| **Dt. Liquid. / Dt. Baixa** | data do pagamento ou da baixa |
| **Dt. Previsão Crédito** | quando o dinheiro cai na conta |
| **Vlr. Mora, Vlr. Desc., Vlr. Outros Acresc.** | juros, desconto e acréscimos |
| **Vencimento** | **define a competência** (o mês pago) |
| **Vlr. Cobrado / Vlr. Baixado** | valor efetivamente cobrado ou baixado |
| **Dt. Limite Pgto** | às vezes presente |

**Grupos do relatório** (cada grupo tem título, linhas, total de valores e total de registros):

| Código e título | Significado para o sistema |
|---|---|
| `58 - LIQUIDAÇÃO - VIA COMPENSAÇÃO` | **pago** |
| `68 - LIQUIDAÇÃO - DÉBITO EM CONTA` | **pago** |
| `215 - LIQUIDAÇÃO COBRANÇA - INTERCREDIS` | **pago** |
| `11 - BAIXA POR DECURSO DE PRAZO` | boleto **venceu e não foi pago**; o banco o baixou. A competência **continua em aberto** (pode ter sido paga por Pix e marcada manualmente) |
| `82 - BAIXA - PEDIDO CEDENTE` | boleto **cancelado pelo clube**. Não é pagamento. Mostrar como informação e não mudar a cobrança automaticamente |

Trate códigos desconhecidos como "não classificado" e mostre-os na prévia para o financeiro decidir.

**Volume típico:** um relatório de duas semanas teve ~300 boletos (218 pagos, 76 baixados por prazo, 9 cancelados).

**Arquivo real de exemplo:** o dono tem um PDF real (`sicoobnet-relatorio-movimentacao-liquidacao-baixa_*.pdf`). Ele contém nomes reais de menores e pais: **use apenas localmente para testar o parser, nunca versione**. Para testes automatizados, crie um **arquivo fictício com o mesmo layout**.

### 9.3 Particularidades do campo "Sacado" (exemplos fictícios)
- Formato padrão: `MARIA / ANA SILVA` (primeiro nome do responsável / nome da atleta)
- Separador alternativo: `MARIA - ANA SILVA`, `MARIA SILVA - ANA SILVA`
- Sem espaço: `JOAO/ PEDRO COSTA`, `MARCOS /LIA KRAUSE`
- **Irmãos:** `PAULO / ISADORA E HELENA WEBER`. Variação: `NEIVA / BRUNO E CARLA`, sem sobrenome
- **Abreviações e cortes:** `CRISTIANE / LAURA S`, `RENATO / BIANCA M. FONTANA`, nomes truncados no fim
- **Só o nome da atleta**, sem responsável, também acontece: `CAROLINA WAGNER`
- Maiúsculas, com ou sem acento; erros de digitação são possíveis (ex.: "FERNADA" em vez de "FERNANDA")

### 9.4 Conciliação automática
Para cada boleto **pago**:
1. **Vínculo aprendido:** se aquele texto de Sacado, normalizado, já foi confirmado antes, liga direto à atleta ou atletas.
2. **Separar** responsável e atleta pelo primeiro "/" ou " - ". Detectar irmãos por " E " na parte da atleta.
3. **Nome da atleta** comparado com o cadastro por semelhança (`pg_trgm`, sem acento, em maiúsculas), considerando abreviações (inicial = início do sobrenome).
4. **Primeiro nome do responsável** comparado com os responsáveis daquela atleta, como confirmação que aumenta a confiança.
5. **Valor:** comparado com a mensalidade esperada da competência; para irmãos, com a **soma** das mensalidades.
6. **Competência:** a partir do **vencimento** do boleto. Um mesmo relatório traz boletos de meses anteriores pagos com atraso; eles devem dar baixa no mês certo.

**Faixas de decisão** (limiares configuráveis pelo admin):
- **alta confiança:** dá baixa automaticamente;
- **média confiança:** vai para a **fila de revisão** com a sugestão pré-selecionada e o motivo da dúvida;
- **baixa confiança:** vai para a fila sem sugestão.

**Fila de revisão:** o financeiro confirma ou escolhe outra atleta, pode **dividir** um boleto entre irmãos e pode marcar a entrada como "não é mensalidade". **Toda confirmação grava o vínculo Sacado → atleta(s)**, e no próximo relatório o mesmo sacado é reconhecido sozinho.

**Idempotência:** reimportar o mesmo relatório não duplica pagamentos (chave: Nosso Número + data de liquidação).

**Prévia antes de gravar**, com o resumo: pagos ligados automaticamente, a conferir, baixados sem pagamento, cancelados e não classificados.

### 9.5 Baixa manual (Pix e outros)
- Para pagamentos fora do boleto, em geral **Pix de mensalidade atrasada**.
- Campos: atleta, competência ou competências, valor, forma (Pix, dinheiro, transferência), data do pagamento e observação.
- O valor vem preenchido com a mensalidade esperada e é editável.
- Fica registrado quem marcou e quando. É possível **desfazer**, e o desfazer também fica registrado.

### 9.6 Painel de mensalidades
- Situação da competência: pagas, em aberto, em atraso, a conferir (contagens e barra de proporção).
- **Lista de quem está em aberto**: atleta, núcleo, responsável financeiro, telefone, meses em aberto e valor total. Com filtros por núcleo e turma. **Só lista**: o sistema não envia cobranças.
- Histórico de cobranças e pagamentos na ficha de cada atleta (visível para admin e financeiro).

### 9.7 Pendências do financeiro
- Valores fora da tabela que aparecem nos boletos: R$ 50, R$ 230, R$ 500. Podem ser desconto, bolsa ou pagamento de vários meses. **O modelo precisa suportar um pagamento cobrindo vários meses e descontos por atleta**, seja qual for a resposta.
- Valor do APDL formativo.

---

## 10. Telas (referência: demonstração em HTML)

Menu lateral, conforme o perfil:

| Tela | Perfis | Conteúdo |
|---|---|---|
| **Atletas** | todos | busca por nome, CPF ou responsável; filtros por núcleo e turma; tabela (nome, núcleo, turma, categoria, responsável financeiro e, só para admin e financeiro, situação da mensalidade). Clique abre a **ficha** |
| **Ficha da atleta** | todos (edição só admin) | cabeçalho com nome, núcleo, turma, categoria e mensalidade; formulário com todos os campos ativos (gerado a partir das definições); responsáveis (pai, mãe, outros, com "adicionar outro responsável"); responsável financeiro; desconto; histórico de mensalidades. Botão **Editar cadastro** → **Salvar** ou **Cancelar** |
| **Cadastrar atleta** | admin | mesmo formulário da ficha, vazio |
| **Importar formulários** | admin | 3 passos: Arquivo → Ligação das colunas → Prévia → Confirmar (seção 7) |
| **Listas em PDF** | admin, treinador | seleção de atletas, campos e título → prévia → salvar em PDF (seção 8) |
| **Mensalidades** | admin, financeiro | abas **Painel**, **A conferir** (fila) e **Baixa manual**; botão **Importar relatório do Sicoob** |
| **Administração** | admin | abas **Campos do cadastro**, **Núcleos e preços**, **Usuários**, **Listas geradas**. Futuramente também: auditoria e limiares de conciliação |
| **Login** | — | e-mail e senha; recuperação de senha por e-mail |

---

## 11. Modelo de dados (sugestão inicial; proponha a versão final e **espere aprovação**)

```
perfis (id = auth.users.id, nome, papel: admin|financeiro|treinador, ativo, criado_em)

nucleos (id, sigla, nome, ativo, ordem)
turmas (id, nucleo_id, nome, ativo, ordem)
turma_treinadores (turma_id, perfil_id)                            -- N:N; turma pode ter vários treinadores
precos (id, nucleo_id, temporada int, valor numeric null)        -- unique(nucleo_id, temporada)
regras_categoria (id, nome, idade_min, idade_max, ordem)          -- configurável

campos_definicao (id, chave, rotulo, tipo, opcoes jsonb, obrigatorio, ativo, essencial,
                  ordem, nucleos_ids uuid[] null)                 -- null = todos os núcleos

atletas (id, nome, cpf unique, data_nascimento, turma_id, situacao, data_entrada,
         altura, celular, escola, serie, turno, endereco, clube_anterior,
         posicao, mao_dominante,
         dados_extras jsonb,                                       -- campos criados pelo admin
         desconto_tipo (percentual|valor|null), desconto_valor, desconto_motivo,
         responsavel_financeiro_id, criado_em, atualizado_em)

responsaveis (id, nome, cpf unique null, celular, email, criado_em)
atleta_responsaveis (atleta_id, responsavel_id, parentesco: mae|pai|avo|...)   -- N:N

importacoes_forms (id, nucleo_id, arquivo_nome, criado_por, criado_em, resumo jsonb)
mapeamentos_forms (id, nucleo_id, pergunta_normalizada, destino)  -- ligação salva por núcleo
importacao_pendencias (id, importacao_id, linha, dados jsonb, problema, resolvido)

cobrancas (id, atleta_id, competencia date, valor_esperado, situacao, criado_em)
                                                                  -- unique(atleta_id, competencia)
pagamentos (id, origem: boleto|manual, forma, valor, data_pagamento,
            nosso_numero null, sacado null, vencimento null, grupo_banco null,
            relatorio_id null, registrado_por, criado_em, desfeito_em null)
pagamento_cobrancas (pagamento_id, cobranca_id, valor_alocado)    -- 1 pagamento → N cobranças
relatorios_banco (id, arquivo_nome, formato, periodo_ini, periodo_fim, importado_por, criado_em, resumo jsonb)
boletos_pendentes (id, relatorio_id, dados jsonb, sugestao jsonb, confianca, situacao)  -- fila
vinculos_sacado (id, sacado_normalizado unique, atleta_ids uuid[], confirmado_por, criado_em)

listas_geradas (id, gerado_por, gerado_em, titulo, filtros jsonb, campos text[], qtd_atletas, atleta_ids uuid[])
auditoria (id, tabela, registro_id, acao, antes jsonb, depois jsonb, usuario_id, criado_em)
```

Pontos de atenção:
- RLS em **todas** as tabelas, com políticas por papel (função `papel_atual()` lendo de `perfis`).
- Auditoria por **triggers** nas tabelas principais.
- Índices: `atletas.cpf`; GIN trigram em `atletas.nome` (versão normalizada sem acento); `responsaveis.cpf`; `cobrancas(atleta_id, competencia)`; `pagamentos.nosso_numero`.
- Função de normalização de texto (sem acento, maiúsculas, espaços únicos) usada tanto na importação quanto na conciliação. Extensão `unaccent`.

---

## 12. Segurança, LGPD e qualidade

### 12.1 Dados de menores
- RLS em todas as tabelas, conforme a seção 4.
- Nenhuma chave secreta no front-end.
- Auditoria de criações, alterações, importações, baixas manuais e listas geradas.
- Atleta desligada **não é apagada**: muda de situação e preserva o histórico. Prever **exclusão definitiva** sob solicitação, com registro, porque a LGPD dá esse direito aos responsáveis.
- Não guardar saúde nem fotos de documentos (6.3).

### 12.2 Recomendações para os formulários do Google
Repassar ao clube. Não bloqueiam o desenvolvimento.
- Trocar "Responsável financeiro" de texto livre para **múltipla escolha: Pai / Mãe / Outro**.
- Deixar nome, CPF e contatos da mãe e do pai com a **mesma obrigatoriedade** (hoje o nome da mãe é opcional, mas o CPF dela é obrigatório). Explicar que pelo menos um precisa ser preenchido.
- Ativar a **validação de resposta** para CPF e celular.
- Incluir perguntas de **consentimento LGPD** e de **autorização de uso de imagem**.
- Remover as perguntas de **saúde** e de **foto do documento**, já que o sistema não as guarda.

### 12.3 Repositório
- `.gitignore` com `.env*`, a pasta `dados-reais/` (para arquivos reais de teste, que nunca são versionados), `*.ret` e `*.pdf` de relatórios.
- Seed com dados **fictícios**: núcleos, turmas e preços reais (seção 5), ~40 atletas fictícias de vários núcleos, mistas, incluindo irmãos, e um relatório fictício do banco no mesmo layout.

### 12.4 Testes
- **Testes automatizados** para as partes críticas:
  - normalização de CPF, celular, datas e altura;
  - interpretação do responsável financeiro;
  - parser do relatório do banco (planilha e PDF);
  - separação do Sacado (responsável, atleta e irmãos);
  - conciliação (faixas de confiança, irmãos, competência pelo vencimento);
  - idempotência das importações;
  - políticas de RLS por perfil.

### 12.5 Interface
- Português do Brasil, **linguagem neutra quanto a gênero**, porque a escolinha é mista: "atletas", "pessoa responsável", "cadastro atualizado"; evitar "cadastrada" e "ativas".
- Datas em dd/mm/aaaa, valores em R$ 1.234,56, fuso America/Sao_Paulo.
- Uso principal no computador (secretaria e financeiro), mas responsiva (treinadores no celular).
- Acessibilidade: foco visível no teclado, contraste adequado, rótulos em todos os campos.
- Mensagens de erro dizem o que aconteceu e como corrigir, sem pedir desculpas e sem ser vagas.

### 12.6 Identidade visual
- **Cores do escudo:** bordô `#852E34`, verde `#008A4E`, grafite `#4D4D4D`, cinza `#808080`, sobre fundo claro `#F5F6F7` e branco.
- **Uso semântico:** verde = pago/confirmado/ação principal; bordô = atraso/erro/item ativo no menu; grafite = a conferir/neutro.
- **Tipografia:** Barlow Condensed (600) em títulos e números grandes, Barlow (400/500) no texto. Números tabulares.
- **Estilo sóbrio e minimalista:** sem degradês, sem sombras, sem ícones decorativos, cantos levemente arredondados (4–6 px). As **faixas diagonais** do escudo aparecem num único lugar (topo da ficha da atleta).
- Escudo no menu e no cabeçalho dos PDFs (o arquivo será fornecido; a demonstração em HTML tem a imagem embutida).

---

## 13. Glossário

| Termo | Significado |
|---|---|
| Núcleo | escola parceira ou programa (ex.: Madre Bárbara, Competitivo feminino) |
| Turma | grupo de treino dentro do núcleo (ex.: Mini tarde 1, Mirim A) |
| Categoria | faixa etária calculada pela data de nascimento (Mini, Pré mirim, Mirim, Infantil, Infanto) |
| Temporada | ano de preços; vira em janeiro |
| Competência | mês de referência de uma mensalidade |
| Sacado | quem aparece como pagador no boleto ("RESPONSÁVEL / ATLETA") |
| Nosso Número | identificador único do boleto no banco |
| Seu Número | número da parcela do carnê ("VOLEIBOL-05"); **não** é o mês |
| Liquidação | boleto pago |
| Baixa por decurso de prazo | boleto vencido e não pago, baixado pelo banco |
| Baixa pedido cedente | boleto cancelado pelo clube |
| Conciliação | ligar cada pagamento do banco à atleta e ao mês certos |
| Baixa manual | registrar à mão um pagamento feito fora do boleto (Pix etc.) |

---

## 14. Ordem de desenvolvimento

Cada etapa termina com instruções de teste e espera a aprovação do dono.

1. **Modelo de dados.** Apresente o diagrama (tabelas, relações, chaves, índices) e as políticas de RLS, com base na seção 11. Explique as escolhas. **Não crie nada antes da aprovação.**
2. **Base do projeto:**
   - Next.js + TypeScript + Supabase (local, com Supabase CLI);
   - migrações iniciais e seed fictício;
   - login com e-mail e senha;
   - os três perfis, com o menu conforme o perfil;
   - layout com a identidade visual.
3. **Administração de núcleos, turmas e preços**, com os dados da seção 5 e a regra de categoria.
4. **Campos configuráveis** (6.2), **ficha da atleta**, **edição** e **cadastro manual**, com o formulário gerado a partir das definições, e a auditoria.
5. **Importação dos formulários do Google** (seção 7): ligação, prévia, confirmação e pendências.
6. **Listas em PDF** com registro (seção 8).
7. **Mensalidades**, em partes:
   - (a) cobranças esperadas e painel;
   - (b) baixa manual;
   - (c) importação do relatório do Sicoob (planilha primeiro, PDF depois);
   - (d) conciliação e fila de revisão.
8. **Revisão de segurança** antes dos dados reais (RLS, chaves, `.gitignore`, auditoria) e checklist para passar ao plano Pro e ao deploy na Vercel.
9. (Depois) **Reforço do login**: dois fatores, política de senha, bloqueio por tentativas.

---

## 15. Pendências (o dono vai fornecer)

- [x] Valor do APDL formativo: R$ 80/95 (seção 16)
- [ ] Confirmar se "Mini Teutônia" é o mesmo núcleo que o APDL formativo
- [x] Valor de R$ 85/95: Pré mirim do Competitivo feminino e Competitivo masculino (seção 16)
- [ ] Significado dos valores R$ 50, R$ 230 e R$ 500 vistos nos boletos
- [ ] Exemplo da **planilha** (Excel/CSV) do relatório do Sicoob
- [ ] Lista de usuários com e-mail e perfil (os treinadores por turma já estão na seção 5.4)
- [ ] Confirmar os campos só do site: situação, data de entrada, posição, mão dominante
- [ ] Arquivo do escudo em alta resolução (PNG com fundo transparente ou SVG)
- [ ] Data em que o sistema precisa estar em uso (início da temporada 2027)

---

## 16. Decisões registradas durante o desenvolvimento

Valem por cima do que estiver diferente nas seções anteriores.

### Etapa 1 (modelo de dados), 21/12/2026
- **Matrícula por temporada:** tabela `matriculas` (atleta, temporada, turma, situação, data de entrada), uma por atleta por ano. Turma e situação ficam na matrícula, não na atleta. Quem não renovar fica sem matrícula no ano e não é cobrado.
- **Situação:** mantém "Ativa, Afastada, Desligada". Só matrícula **Ativa** gera cobrança.
- **Sexo:** não há campo na atleta. A turma tem `naipe` (feminino, masculino, misto). Masculinas: Mirim masculino e Infantil masculino (Competitivo masculino) e Mirim/infantil masculino (Gustavo Adolfo).
- **Permissões:** financeiro vê todos os dados do cadastro e as mensalidades; treinador vê o cadastro, mas nada de dinheiro. Por isso o desconto fica em tabela separada (`atleta_financeiro`): o RLS é por linha, não por coluna.
- **Preço:** por núcleo e temporada, com **exceção opcional por turma**. O Pré mirim do Competitivo feminino paga R$ 85 (2026) e R$ 95 (2027).
- **APDL formativo / Mini Teutônia:** R$ 80 (2026) e R$ 95 (2027), igual ao Coteu. *Confirmar se APDL formativo e Mini Teutônia são o mesmo núcleo.*
- **Cobrança:** janeiro a dezembro, **vencimento dia 10** (configurável em `temporadas`). Em 2027 o sistema entra em uso em fevereiro, mas **janeiro de 2027 também é gerado**; quem já pagou janeiro é marcado pela baixa manual (avaliar "baixa em lote" na etapa 7).
- **Desconto:** percentual (obrigatório), "R$ a menos" e "valor combinado" (desejáveis). Enum `tipo_desconto`.
- **Categorias:** pela idade que a atleta completa no ano da temporada: Mini até 11, Pré mirim 12, Mirim 13–14, Infantil 15–16, Infanto 17–19. Editáveis na administração; cada atleta pode ter a categoria trocada à mão (`categoria_manual_id`).
- **Exclusão definitiva (LGPD):** apaga os dados pessoais também das cópias da auditoria e deixa só "excluído a pedido, em data, por usuário". Cobranças e pagamentos ficam, sem ligação com a pessoa (`atleta_id` vira nulo).
- **Relatório do banco:** guardar **todas** as linhas do relatório (tabela `boletos`), não só as pendentes. Chave de idempotência: nosso número + data de liquidação. A fila "A conferir" é um filtro dessa tabela.
- **Vínculos de sacado:** tabela de ligação `vinculo_sacado_atletas` em vez de lista de IDs.
- **Listas geradas:** guardam também os IDs das atletas.

### Etapa 2 (base do projeto), 21/12/2026
- Projeto na raiz do repositório. Supabase CLI como dependência do projeto (`npx supabase ...`).
- Sem cadastro público (`enable_signup: false`); senha mínima de 8 caracteres com letras e números.
- Fontes Barlow servidas pelo próprio projeto (`@fontsource`), sem depender do Google Fonts.
- Arquivos `.xlsx`, `.xls`, `.csv`, `.ret` e PDFs de relatório são ignorados pelo git; só entram arquivos fictícios dentro de pastas chamadas `ficticios/`.
- **Ambiente de testes do dono: projeto Supabase na nuvem ("juventus-dev", plano Free), sem Docker.** Motivo: ele não é desenvolvedor e precisa abrir o sistema em mais de um computador. Esse projeto recebe só dados fictícios; o de produção será outro. O Supabase local (Docker) continua funcionando para quem desenvolve, e os testes de RLS (`npm run db:test`) são rodados pelo Claude a cada etapa.
- As configurações de login do `supabase/config.jsonc` valem só para o Supabase local; no projeto da nuvem elas são enviadas com `npx supabase config push` ou ajustadas no painel.

### Etapa 3 (administração de núcleos, turmas e preços), 21/12/2026
- Núcleos e turmas não são excluídos: são **arquivados** (somem das listas de escolha, o histórico fica).
- Preço especial de turma em branco = a turma paga o valor do núcleo. Preço do núcleo em branco = "a definir" (sem cobrança).
- Mudar um preço não altera cobranças já geradas (o valor fica gravado na cobrança).
- Nova temporada: copia meses cobrados e vencimento da anterior e, opcionalmente, os preços (depois ajustáveis).
- Categorias ordenadas pela idade máxima; a faixa e os anos de nascimento são mostrados para a temporada mais recente.
- O treinador de cada turma é escolhido entre os usuários com perfil "treinador" (cadastro de usuários fica para etapa posterior).
- **Ajustes pedidos pelo dono depois da etapa 3:** o Pré mirim do competitivo virou **núcleo próprio** ("Competitivo pré mirim", sigla CPM, R$ 95 em 2027), em vez de preço especial de turma; a tela não mostra mais preço especial por turma (o banco ainda permite, se voltar a ser preciso). A **temporada 2026 saiu** (o sistema começa em 2027); a administração mostra só a temporada atual e as futuras. Textos explicativos enxugados.
- **Ordem automática, sem "Subir/Descer"** (pedido do dono): núcleos da maior para a menor mensalidade da temporada atual ("a definir" no fim); turmas da categoria mais velha para a mais nova pelo nome (Infanto → Mini baby); categorias da maior idade para a menor. A ordem se atualiza sozinha quando um preço ou nome muda.

### Etapa 4 (campos, ficha, edição, cadastro manual, auditoria), 21/12/2026
- A ficha é gravada pela função `salvar_atleta` do banco, **numa transação só** (atleta, matrícula, responsáveis e desconto), com as permissões de quem chama (RLS).
- **Responsável reaproveitado pelo CPF** (ex.: pai de uma irmã): os dados existentes **nunca são apagados**, só completados. Se a pessoa já estava na ficha, o que for editado vale (inclusive apagar).
- Campos arquivados não aparecem no formulário e **não são alterados** ao salvar (os dados ficam guardados). Campos extras ficam em `dados_extras`.
- Tipo de um campo não muda depois de criado (só nome, opções, obrigatoriedade, uso, núcleos e posição). Campos essenciais só mudam de posição.
- Edição só pelo admin. Financeiro vê a ficha, a mensalidade e o desconto, sem editar. Treinador vê a ficha sem dinheiro e sem histórico.
- Histórico de alterações na ficha: só o admin vê.
- **Exclusão definitiva (LGPD)** pela função `excluir_atleta_lgpd`: exige motivo e digitar o nome completo; apaga a atleta e os responsáveis que só ela tinha; apaga os dados pessoais das cópias no histórico.
- Busca da lista: nome da atleta, CPF (parte dos números) ou nome/CPF de responsável; filtros por núcleo, turma, categoria e situação (inclui "sem matrícula").
- Ajustes do dono: a categoria aparece só pelo nome (a da idade vem marcada; escolher outra abre uma confirmação na tela). Confirmações usam uma janela do próprio sistema, nunca o aviso do navegador. Turmas com duas categorias no nome ("Mirim/infantil", "Infantil/infanto") **ficam como estão**: o nome é da turma; cada atleta tem uma categoria só.

### Etapa 5 (importação dos formulários), 21/12/2026
- Leitura de planilhas: **read-excel-file** (.xlsx, só leitura, sem falhas de segurança conhecidas) e **papaparse** (.csv). Não usar o pacote `xlsx` do npm (versão com falhas sem correção) nem `exceljs` (depende de `unzipper` vulnerável).
- A importação é gravada pela função `importar_formularios`, numa transação só: se uma linha falhar no banco, nada é gravado e a mensagem diz a linha.
- `salvar_atleta` ganhou o modo **mesclar** (usado só pela importação): não tira da ficha responsáveis cadastrados no site (ex.: avó); reaproveita o pai/mãe já ligado mesmo sem CPF (reimportar não duplica); só troca pai/mãe se vier outra pessoa com outro CPF; não muda o responsável financeiro quando a planilha não decide.
- **Célula vazia na planilha não apaga** o dado que já existe.
- Problemas que bloqueiam a linha: nome, CPF (ausente, incompleto ou dígito inválido), data de nascimento, turma inexistente no núcleo, CPF repetido na planilha, nenhum responsável com nome. O resto vira **aviso** (responsável financeiro indefinido, responsável sem CPF ou sem nome, campo com valor inválido).
- Saúde e foto do documento: a ligação dessas colunas é travada em "Não importar"; os dados nem chegam às pendências.
- Linhas com problema ficam em `importacao_pendencias`; ao importar de novo o mesmo núcleo, as pendências antigas das mesmas atletas saem (vale a mais recente).
- Planilha fictícia para testes: `testes/ficticios/` (gerada por `node scripts/gerar-planilha-ficticia.mjs`, com CPFs que casam com o seed).
- **Linhas com problema são editáveis** (pedido do dono): cada linha aparece como formulário (Atleta; Pai e Mãe lado a lado; Responsável financeiro), com o campo do problema em destaque e a turma em lista de escolha. "Corrigir e importar" reprocessa só aquela linha com as mesmas regras e grava na hora; se ainda houver problema, o motivo é atualizado. "Tirar da lista sem importar" para respostas duplicadas ou de teste.

### Etapa 6 (listas em PDF), 22/12/2026
- Geração de PDF: **@react-pdf/renderer**, no servidor (rota `POST /listas/pdf`). Motivo: gera um arquivo PDF de verdade (funciona igual no computador e no celular, sem depender da janela de impressão do navegador) e permite gravar o registro **antes** de entregar o PDF. Fontes Barlow e o escudo ficam em `src/lib/pdf/recursos/`.
- **Registro obrigatório:** se não conseguir gravar em `listas_geradas`, o PDF não é gerado. Guarda quem, quando, título, filtros (com a descrição), campos e os IDs das atletas.
- Filtros: núcleo, turma, categoria, situação da matrícula (padrão: ativa), idade (de/até), qualquer campo da atleta ("contém") e, para treinador, "só as minhas turmas".
- Prévia na própria tela, igual ao PDF (até 100 linhas). Paisagem automática com mais de 5 colunas ou colunas largas. Ordem por turma mostra um título por turma.
- Textos neutros: "matrícula ativa" em vez de "ativas".

### Etapa 7a (cobranças esperadas e painel), 22/12/2026
- Cobranças geradas **sob demanda** pelo financeiro ou admin ("Gerar cobranças de <mês>"), pela função `gerar_cobrancas`. Gerar de novo não duplica nem altera as existentes ("Gerar as que faltam" para matrículas novas).
- Regras: só matrícula **ativa** da temporada do mês; só meses cobrados; vencimento no dia configurado; preço da turma (se houver exceção) ou do núcleo; desconto aplicado; núcleo "a definir" não gera (e é contado no aviso); **quem entrou depois do mês não paga aquele mês** (pela data de entrada da matrícula); mensalidade zero (bolsa integral) nasce **isenta**.
- "Em atraso" não é gravado: é calculado (em aberto e vencida), na visão `vw_cobrancas`.
- Painel abre no mês atual; se ainda não há temporada do ano, no primeiro mês da próxima (em dez/2026, janeiro de 2027). Números: pagas, em aberto (no prazo), em atraso, a conferir (a partir da etapa 7d). Lista de quem está em aberto: todos os meses em aberto até o mês escolhido, por atleta.
- Lista de atletas mostra a mensalidade do mês para admin e financeiro; a ficha mostra o histórico de cobranças (treinador não vê nada disso).
- Matrícula afastada ou desligada depois de gerada a cobrança: a cobrança continua; cancelar ou isentar fica na etapa 7b.
- **Permissões explícitas em toda migração** (problema encontrado no juventus-dev): no projeto da nuvem, objetos novos (visões, funções) não ganham acesso automático para `authenticated`. Toda migração que cria visão ou função usada pelo site precisa de `grant select`/`grant execute` explícito. O RLS das tabelas continua protegendo os dados.

### Etapa 7b (baixa manual), 22/12/2026
- **Registrar pagamento** (Pix, dinheiro, transferência, outro): na lista "Em aberto" do painel (botão "Pagou"), na ficha da atleta e na aba Baixa manual (busca pela atleta ou pela pessoa responsável). Escolhe um ou mais meses em aberto; o valor vem com a soma e é editável; data não pode ser futura. Função `registrar_pagamento_manual` (o valor é distribuído pelos meses, do mais antigo ao mais novo; a sobra fica no último).
- **Desfazer** não apaga: marca o pagamento como desfeito (quem, quando, motivo obrigatório) e reabre os meses. Fica riscado na lista "Últimos pagamentos manuais". Pagamento por boleto não é desfeito por aqui.
- **Isentar** e **cancelar** um mês em aberto, com motivo (fica na cobrança); **reabrir** um mês isento ou cancelado.
- **Baixa em lote** (aba Baixa manual → "Baixa em lote"): escolhe o mês e o núcleo, marca quem já pagou e grava um pagamento por atleta com o valor da mensalidade. Feita para janeiro de 2027.
- Treinador não chama nenhuma dessas funções (o banco recusa) e não vê pagamentos.

### Etapa 7c (relatório do Sicoob), 22/12/2026
- Botão **Importar relatório do Sicoob** no topo de Mensalidades. Aceita planilha (.xlsx, .csv) e PDF.
- **O arquivo é lido no navegador** (`src/lib/sicoob.ts` e `sicoob-arquivo.ts`); só os boletos já separados vão ao servidor quando a pessoa clica em Importar. Assim dá para conferir a leitura de um relatório real sem gravar nada.
- PDF com **unpdf** (texto com posição na página): cada valor é ligado à coluna pela posição (x) da linha de títulos, porque a ordem do texto muda de uma linha para outra. Sem títulos, usa o tipo do valor e a ordem.
- **Conferência automática:** a prévia compara quantidade e soma de cada grupo com os totais impressos no relatório e avisa quando não bate (importar mesmo assim pede confirmação).
- Grava **todas as linhas** (`importar_relatorio_banco`, uma transação). Reimportar não duplica (Nosso Número + data); se nada for novo, nada é gravado. Grupos: 58, 68, 215 = pago; 11 = baixa por prazo; 82 = cancelado; outros = não classificado (também pelo título).
- **Importar não dá baixa em nenhuma mensalidade**: os pagos ficam "a conferir" (aba A conferir e número "a conferir" do painel, pelo mês do vencimento) até a conciliação (7d).
- **Layout real do PDF** (visto num print do dono em 22/12/2026): cabeçalho com rótulos (Cedente, Tipo Consulta, Data Inicial, Data Final, Conta Corrente, Cod. Contrato); título do grupo antes de cada tabela, sem espaços ("11-BAIXA POR DECURSO DE PRAZO"); títulos das colunas repetidos em cada grupo, alguns em duas linhas; colunas: Sacado, Nosso Número, Seu Número, Dt. Previsão Crédito, Vencimento, Dt. Limite Pgto, Valor (R$), Vlr. Mora, Vlr. Desc., Vlr. Outros Acresc., Dt. Baixa (ou Dt. Liquid.), Vlr. Baixado (ou Vlr. Cobrado); **sacado longo quebra em duas linhas** e os números ficam centralizados na altura da linha (o leitor junta os pedaços). Ainda não visto: a linha de total do grupo e a planilha.
- Os arquivos fictícios estão em `testes/ficticios/relatorio-banco-ficticio.*` (gerados por `node scripts/gerar-relatorio-ficticio.mjs`). Validar com o relatório real (só a prévia, sem importar no juventus-dev).

### Etapa 7d (conciliação e fila de revisão), 22/12/2026
- A conciliação roda **logo depois de importar** o relatório e pelo botão **Conciliar de novo** (aba A conferir), função `conciliar_boletos`.
- Ordem: **vínculo aprendido** (sacado já confirmado) → separa responsável/atleta (`separar_sacado`: primeira "/" ou " - "; irmãos por " E "; o sobrenome do último vale para os anteriores) → nome da atleta (`pontuar_nome`: primeiro nome precisa bater, aceita erro de digitação; demais pedaços em ordem: igual, inicial, corte ou parecido; nomes do meio podem faltar) → primeiro nome da pessoa responsável → valor (soma, para irmãos) → **mês pelo vencimento**.
- Confiança = 70% nome (75% semelhança + 25% responsável) + 30% valor. Limiares no banco (`configuracoes`), ajustáveis pelo admin na própria aba A conferir: **85%** baixa automática, **60%** sugestão já marcada.
- Nunca dá baixa sozinho quando: há duas atletas igualmente parecidas, a cobrança do mês não foi gerada, o mês já está pago (possível pagamento em dobro), o valor não bate ou o boleto já foi revisado à mão.
- Fila: a sugestão vem marcada; dá para trocar ou acrescentar atleta (busca por atleta ou responsável), escolher meses (inclusive vários meses num boleto) e dividir o valor; a soma precisa ser igual ao valor pago. **Confirmar ensina o sacado** ("Lembrar", ligado por padrão) e roda a conciliação de novo para os demais. "Não é mensalidade" pede descrição.
- **Desfazer** (lista "Conciliados recentemente"): o pagamento fica guardado como desfeito, as mensalidades voltam a ficar em aberto e o boleto volta para a fila sem dar baixa sozinho de novo. Um boleto pode ter um pagamento desfeito e outro ativo.
- Mensagens da fila dizem quem está sem cobrança e por quê (matrícula afastada, sem matrícula, mês não gerado) e, quando o mesmo sacado já pagou o mesmo valor diferente antes, sugerem registrar o desconto na ficha.
- Segundo relatório fictício (`relatorio-banco-ficticio-2.*`, período seguinte, vencimentos de março) para testar o aprendizado e casos de fila.
- **Meses gerados automaticamente** (pedido do dono): ao importar e ao "Conciliar de novo", o sistema gera antes as cobranças dos meses pagos pelos boletos (pelo vencimento) que ainda não têm nenhuma cobrança (`gerar_meses_dos_boletos`). A prévia avisa quais meses serão gerados e quais estão fora da temporada (esses boletos ficam na fila).
- O valor gravado no pagamento é o efetivamente pago (Vlr. Cobrado, com juros); a diferença para a mensalidade fica no último mês da distribuição.

### Ajustes depois da etapa 7d, 22/12/2026
- **Comissão técnica** (pedido do dono): tabela `comissao_tecnica` (nome, função: treinador, auxiliar, preparador físico ou outra; celular, CPF, data de nascimento, e-mail; login opcional por `perfil_id`; arquivar) e ligação `turma_comissao`, que **substitui `turma_treinadores`** (os treinadores já ligados foram levados na migração). Inclui quem não tem login. Admin cadastra em **Administração → Comissão técnica**; a edição da turma escolhe a comissão. Todos os usuários ativos veem; só o admin altera; com auditoria.
- **Listas em PDF:** passo "Comissão técnica" com a pessoa escolhendo quem entra (vêm marcados os das turmas das atletas da lista) e os campos (nome sempre; função, celular, CPF, nascimento, e-mail). No PDF, **bloco separado no fim** ("Comissão técnica"). O registro da lista guarda os IDs e os campos da comissão.
- Criação de login pelo admin (aba Usuários) fica para depois, por decisão do dono.
- Campo de valor na fila A conferir aceita digitação livre e formata ao sair; janela "Ver cadastro" na fila.

### Etapa 8 (revisão de segurança), 22/12/2026
- Varredura do banco: todas as tabelas com RLS e regras; nenhuma regra para quem não está logado nem regra "libera tudo"; funções com `search_path` fixo; visões com `security_invoker`; as 3 funções com privilégio especial (`papel_atual`, `auditar`, `excluir_atleta_lgpd`) conferem o perfil.
- **Segunda camada** (migração `seguranca`): o papel `anon` (sem login) não tem acesso direto a nenhuma tabela, visão ou função, nem às criadas no futuro; funções só para usuários logados. Teste `seguranca.test.sql` falha se uma migração futura quebrar essas regras.
- Auditoria passa a registrar as **alterações** de boletos (decisões da conciliação); a importação em si não gera linhas.
- Teste pela API (sem login e com cada perfil): sem login nada é lido, gravado ou chamado; treinador não vê dinheiro, histórico nem listas geradas; usuário desativado não vê nada.
- Código e histórico do git sem chaves secretas; a chave secreta não é usada pelo sistema; nenhum arquivo real versionado.
- Cabeçalhos de segurança em todas as páginas (não abre dentro de outro site, `nosniff`, HSTS, sem indexação por buscadores, sem anunciar a tecnologia).
- **Produção:** `node scripts/gerar-sql-producao.mjs` gera `producao-sql/1-estrutura.sql` (todas as migrações) e `2-dados-iniciais.sql` (núcleos, turmas, preços, temporada, categorias, campos e limiares, marcados em `seed.sql` entre `>>> INÍCIO` e `<<< FIM DOS DADOS DE PRODUÇÃO`; o script recusa se houver algo fictício). Passo a passo completo em `docs/checklist-producao.md`.

### Visual novo de Mensalidades (pedido do dono), 22/12/2026
- O dono achou as telas de Mensalidades confusas e aprovou o visual novo; o **visual anterior foi removido** (pedido do dono).
- **Painel:** mês com setas e **menu de meses**; o painel **lembra o mês e os filtros** (cookie `mensalidades_filtro`) ao voltar pela aba, e a baixa em lote abre no mesmo mês; cartões clicáveis (pagas no mês, atletas com mensalidade em aberto, atletas em atraso, a conferir) que escolhem a lista; barra "recebido de esperado" do mês; uma linha por atleta com núcleo, responsável e telefone embaixo do nome; "gerar as que faltam" recolhido no fim.
- **A conferir:** uma linha por boleto (sacado, sugestão, selo curto do motivo, valor), com **Confirmar** direto quando a sugestão fecha o valor pago e **Revisar** para abrir os detalhes. "Já conciliados" e "Limiares" recolhidos.
- **Baixa manual:** "Últimos pagamentos manuais" recolhido.
- **Desconto mudado recalcula** (pedido do dono, substitui em parte a regra da etapa 3 para descontos): ao salvar o desconto na ficha, as cobranças da atleta **em aberto e ainda não vencidas** passam a ter o valor novo (gatilho em `atleta_financeiro`); vencidas, pagas, isentas e canceladas não mudam. Valor zero vira isenta. Mudança de **preço** do núcleo continua não alterando cobranças já geradas.
- **Sem o nome do banco na interface** (pedido do dono): as telas dizem "relatório do banco" / "internet banking". O nome só fica no código interno (`src/lib/sicoob.ts`) e neste documento. Relatórios fictícios renomeados para `testes/ficticios/relatorio-banco-ficticio*`.

### Desempenho (vistoria pedida pelo dono), 22/12/2026
Medido com ~800 atletas fictícias e 3 meses de cobranças.
- **RLS uma vez por consulta:** as regras passam a usar `(select public.eh_admin())` etc. em vez de chamar a função linha a linha (migração `desempenho_rls`); consultas 50–70× mais rápidas, regras idênticas. O teste `seguranca.test.sql` falha se uma regra nova for escrita do jeito lento. **Migrações futuras: escrever as regras já com `(select ...)`.**
- **Região:** o site roda na Vercel em **Cleveland (`cle1`, `vercel.json`)**, ao lado do Supabase do juventus-dev (Ohio, us-east-2). Na produção, criar o Supabase e a região da Vercel juntos (ver `docs/checklist-producao.md`).
- Consultas independentes em paralelo (lista de atletas, ficha, responsáveis do painel).
- Listas longas mostram **100 por vez** com "Mostrar mais" (Atletas e Painel); busca e filtros valem para todas.
- Formulários das janelas ("Pagou", "Desfazer" etc.) só são montados ao abrir.
- **Sem pré-carregamento** (`prefetch={false}`) no menu, nas abas e nos links de listas.
- Perfil do usuário buscado uma vez por página (`cache` em `usuarioAtual`).
- Escudo da tela em versão de 128 px (`public/escudo-juventus-128.png`, 6 KB).
- Resultado: Atletas 0,8 s/1,2 MB → 0,2 s/0,17 MB; Painel 0,9 s/2,3 MB/33 mil elementos → 0,12 s/0,18 MB/menos de mil.

### Etapa 9 (reforço do login), 22/12/2026
- **Sem verificação em duas etapas** (decisão do dono: sistema interno). Chegou a ser construída e foi retirada.
- **Bloqueio por tentativas:** 10 senhas erradas seguidas bloqueiam aquele e-mail por 15 minutos (aviso a partir da 8ª). Tabela `tentativas_login`, lida e gravada só pelo servidor com a chave secreta; o site não tem acesso.
- **Saída por inatividade:** 8 horas sem usar (clique, tecla, rolagem) em qualquer aba → sai e mostra o aviso no login. Vale também se o navegador ficou fechado mais de 8 h.
- **Senha provisória:** o admin cria o usuário em **Administração → Usuários**; o sistema gera uma senha provisória (10 caracteres, sem 0/O/1/l), mostrada uma vez. No primeiro acesso a pessoa é obrigada a criar a própria (`perfis.trocar_senha`, `/seguranca/trocar-senha`).
- **Aba Usuários:** criar (nome, e-mail, perfil, ligar à comissão técnica), mudar nome e perfil, gerar nova senha provisória (também tira o bloqueio por tentativas), desativar (perfil inativo + login bloqueado; sessões abertas passam a ver "acesso desativado") e reativar. Ninguém desativa a si mesmo nem tira o próprio perfil de admin; sempre sobra um admin ativo.
- **Chave secreta** (`SUPABASE_SECRET_KEY`, sem `NEXT_PUBLIC_`): só no servidor (`src/lib/supabase/admin.ts`, com `server-only`), usada apenas para logins e tentativas; toda ação confere antes que quem chama é admin. Precisa ser cadastrada na Vercel (Production e Preview) e no `.env.local`.
- **Login por nome de usuário** (pedido do dono, opção "usuário com e-mail por trás"): `perfis.usuario` único, formato `nome.sobrenome` (minúsculas, sem acento; repetidos ganham número: `ana.silva2`). A tela de login pede "Usuário" e aceita também o e-mail; no servidor o usuário é trocado pelo e-mail (chave secreta) e o Supabase entra pelo e-mail. "Esqueci minha senha" aceita usuário ou e-mail e manda o link ao e-mail. Na aba Usuários o admin informa nome, usuário (em branco = sugestão primeiro nome + último sobrenome) e e-mail. Usuários de teste: `admin.teste`, `financeiro.teste`, `treinador.teste` (senha `juventus123`); logins que já existiam receberam a parte do e-mail antes do "@".
- **Link de recuperação de senha** (problema achado pelo dono no juventus-dev): o modelo de e-mail usa `{{ .SiteURL }}/auth/confirmar?token_hash={{ .TokenHash }}&type=recovery&proximo=/redefinir-senha`; a rota confere o código direto no Supabase (`verifyOtp`) e funciona em qualquer aparelho. Erros de link devolvidos pelo Supabase (`?error_code=...`) viram "link expirou" no login (no `proxy.ts`). Com o e-mail padrão do Supabase (sem SMTP próprio), se o retorno cair na página inicial com `?code=`, o `proxy.ts` leva o código para `/auth/callback` e abre a tela de senha nova (precisa abrir no mesmo navegador em que pediu). No painel do Supabase de cada projeto: *Site URL* = endereço do site, *Redirect URLs* só com `<endereço>/auth/callback` (a auditoria apontou que `/**` é amplo demais), e o modelo "Reset password" colado de `supabase/templates/recuperar-senha.html`.
- **Permissões para a chave secreta** (problema no juventus-dev: login por usuário só funcionava por e-mail): no projeto da nuvem, tabelas novas também não dão acesso automático ao papel `service_role`. Migração `permissoes_servidor` concede `perfis` (leitura) e `tentativas_login`. **Toda tabela que o servidor acessa com a chave secreta precisa de `grant ... to service_role` explícito.** Falhas dessas consultas vão para o log do servidor (Vercel → Logs).

### Número de cadastro (pedido do dono), 28/12/2026
- Atletas e comissão técnica têm um **número de 4 dígitos (0001, 0002...) numa contagem só, compartilhada**: um número nunca se repete entre os dois grupos. Coluna `codigo` em `atletas` e `comissao_tecnica`, sequência `codigo_pessoa_seq`.
- Gerado sozinho na ordem de entrada no sistema; na importação, **na ordem das linhas da planilha** (os primeiros cadastros virão todos de uma vez pela planilha). Não pode ser trocado e **nunca é reaproveitado** (nem depois de exclusão LGPD). Passando de 9999 vira 10000.
- Quem já estava cadastrado recebeu número pela ordem de cadastro: atletas primeiro, depois a comissão técnica.
- Aparece na lista de atletas (coluna Nº), na ficha e em Administração → Comissão técnica; a busca de Atletas acha pelo número (`0042` ou `42`).

### Auditoria de segurança independente, 28/12/2026 (correções antes dos dados reais)
Relatório feito por outra sessão, só em ambiente local. Corrigidos nesta rodada:
- **A2, exclusão LGPD completa:** `excluir_atleta_lgpd` também apaga das linhas com problema da importação (pelo CPF e pelo nome da atleta e de quem sai junto), dos boletos (sacado vira "EXCLUÍDO (LGPD)"; sugestão e motivo limpos), dos vínculos de sacado, das observações de pagamentos e cobranças, das listas geradas (ID, título e filtros) e das cópias desses registros no histórico. Linha com problema resolvida ou tirada da lista não guarda mais a cópia dos dados (gatilho). Teste `exclusao_lgpd.test.sql` procura o nome e o CPF em **todas** as tabelas depois de excluir.
- **M1, `.gitignore`:** ignora planilhas, PDFs, cópias do banco, arquivos compactados e imagens com qualquer nome e com maiúsculas ou minúsculas; exceções só para `ficticios/`, o código do banco (`supabase/`) e as imagens do sistema.
- **M2, senha provisória:** enquanto não for trocada, `papel_atual()` devolve nulo, então o banco não mostra nem aceita nada (só o próprio perfil). A função `marcar_senha_trocada` saiu: a troca é marcada pelo servidor (chave secreta) depois de a senha mudar.
- **M3, bloqueio por tentativas:** cada tentativa é contada no banco num único comando, **antes** de conferir a senha (`login_tentativa`, `login_resultado`, `login_desbloquear`; só a chave secreta usa). Três contadores de 15 minutos: conta + endereço de internet (10 erradas bloqueiam, decisão da etapa 9), conta de qualquer lugar (50) e endereço de internet em qualquer conta (30). Quem erra de propósito a senha de outra pessoa tranca o próprio endereço, não a pessoa. O endereço vem do cabeçalho `x-real-ip` da Vercel.
- **M5, troca de senha:** `/redefinir-senha` só aceita senha nova de quem chegou pelo link do e-mail na última hora (método `otp`/`recovery` no token). `secure_password_change` ligado no `config.jsonc` (no painel da nuvem: ligar à mão).
- Ficam para a próxima rodada: M4, M6, M7 e os itens de baixa gravidade. A frase da etapa 8 dizendo que funções criadas no futuro já nascem fechadas para quem não tem login **estava errada** (M7).

### Ajustes pedidos pelo dono, 28/12/2026
- **Meses pagos pelos boletos:** a prévia avisava que as cobranças de março seriam geradas, mas no juventus-dev elas não apareceram (o mês só era gerado se não tivesse nenhuma cobrança). Agora `gerar_meses_dos_boletos` gera **as que faltam** em cada mês pago por boletos a conferir, mesmo que o mês já tenha algumas; se falhar, a mensagem aparece na tela.
- **Importação dos formulários:** se nenhuma coluna da planilha corresponde a nome, CPF, data de nascimento ou turma (ex.: enviaram o relatório do banco), o erro aparece **logo ao ler o arquivo**, antes da ligação e da prévia.
- **Listas: diagramação conforme a quantidade de campos** (`src/lib/listas-layout.ts`, usado no PDF e no Word): escolhe página em pé ou deitada, tamanho da letra (9 a 4,5) e largura de cada coluna pelo conteúdo. A maior palavra de cada coluna (CPF, telefone, e-mail) cabe inteira; o título da coluna também. Só no caso extremo (muitíssimos campos) palavras longas podem quebrar com hífen.
- **Listas: coluna de assinatura** (substitui a regra da seção 8 "sem coluna em branco"): opção "Coluna para assinatura" na montagem; no PDF e no Word aparece uma coluna em branco com linhas mais altas para assinar. Fica no registro da lista como campo "Assinatura".
- **Listas: documento editável do Word (.docx)**, biblioteca `docx` (sem dependências inseguras): botão "Baixar Word (editável)", mesmo conteúdo do PDF (cabeçalho com escudo, tabela numerada, comissão técnica, rodapé com o aviso), fonte Arial. Mesmo registro obrigatório em `listas_geradas` (o formato fica em `filtros.formato`).
- **Tela inicial** (pedido do dono): `/inicio`, aberta depois de entrar e ao clicar no escudo (e no item "Início" do menu das outras telas). Sem menu lateral. Topo em bordô com as faixas diagonais e a faixa verde do escudo, escudo num círculo branco, saudação e "Juventus Vôlei"; blocos brancos com uma frase curta, cor de destaque por área, sombra e efeito ao passar o mouse; entrada suave (desligada para quem pede menos movimento no aparelho). Linha em bordô só quando há algo pendente. **Exceção pedida pelo dono à seção 12.6** (degradê, sombras e faixas diagonais): vale só para a tela inicial. Rota no grupo `(inicio)`, com as mesmas checagens de acesso do sistema.
- Listas: botão "Baixar Word"; a coluna de assinatura vale também para o bloco da comissão técnica, que segue a orientação da página da lista.
- **Aba Avaliações** (pedido do dono): no menu e na tela inicial ("Em breve"), para admin e treinador. Por enquanto só mostra o aviso de que será construída numa próxima versão (avaliações e testes físicos, fora do escopo da primeira versão, seção 2).

