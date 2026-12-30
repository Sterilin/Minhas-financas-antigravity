# Changelog — Minhas Finanças Pro

Todas as mudanças notáveis deste projeto são registradas neste arquivo.
O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o versionamento segue [SemVer](https://semver.org/lang/pt-BR/) (veja `docs/VERSIONING.md`).

## [0.13.2] - 2026-12-30

### Corrigido & Melhorado
- **Privacidade na tela de login (`LoginGate.tsx` / `.css`):** o rodapé deixa de expor `Conta autorizada` e o endereço de e-mail autorizado na tela pública, exibindo apenas **`Versão`** e **`v0.13.2`**. A trava de acesso exclusiva continua funcionando integralmente na autenticação.
- **Testes automatizados (`auth.test.tsx`, `versionHistoryAndHelp.test.tsx`):** atualizados para exigir a exibição de `Versão` + `v0.13.2` no rodapé e impedir regressão de exposição do e-mail autorizado na tela de login.

## [0.13.1] - 2026-12-30

### Corrigido
- **Proteção contra regras neutras (`Sem Categoria`):** `findMatchingRule` ignora regras vazias ou apontando para `Sem Categoria`, `FinanceDataContext` bloqueia criação/edição/adição em lote de regras para `Sem Categoria`, o ícone `BookmarkPlus` é ocultado nas linhas neutras e o botão `Memorizar regra` fica desabilitado em `TransactionDetailModal` com aviso explicativo.
- **Assinatura de estabelecimentos (`extractMerchantSignature`):** remoção aprimorada de prefixos bancários/Pix/TED/adquirentes (`Transfe. Pix`, `Pix Qrcode Din/Est`, `OUTRA INST-DIF TIT`, `DES:`, `REM:`, `COMPRA CARTAO MAESTRO`, `COMPRA CARTAO DEB MC`, `TRANSF VALOR P/ CONTA DIF TITULAR`, `PAG.`), datas intermediárias, horários e CNPJs.
- **Contraparte (`extractCounterparty`):** suporte a `P/CONTA` sem espaço, `TRANSFE. PIX` e `PIX QRCODE DIN/EST`.
- **Reconhecimento de titularidade (`matchesOwnNameTransfer`):** aceita 1 ou 2 nomes do meio entre primeiro e último nome quando o perfil Google omite o nome do meio (sem dar falso positivo em homônimos de outro sobrenome).

### Melhorado
- **Blindagem do aprendizado automático (`categorizer.ts`):** `buildLearnedMerchantMap`, `extractLearnableRules` e `applyCategorization` passam a considerar apenas despesas (`type === 'expense'`) e bloqueiam automaticamente intermediários genéricos e saques (`GENERIC_NON_LEARNABLE_PATTERNS` / `matchesGenericNonLearnable`).
- **Dicionário genérico brasileiro (`defaultRules.ts`):** adicionadas 10 regras genéricas (zero dados pessoais): `remuneracao contamax`, `rent\.in[vy]\.facil`, `^99\b`, `autoban`, `gol linhas aereas`, `latam air`, `azul linhas aereas`, `ticketmais`, `\binti\b` (regex com borda de palavra) e `tabacaria`.

### Adicionado
- **Ação *"Sempre ignorar este padrão"* (`TransactionDetailModal`):** para lançamentos ignorados (não marcados como fluxo de investimento), permite adicionar ou remover rapidamente o padrão em `ignorePatterns`.

## [0.13.0] - 2026-12-29

### Adicionado
- **Modal de Detalhes da Transação (`TransactionDetailModal`):** clicar em qualquer linha em **Dados → Tabelas** abre um modal Apple Liquid Glass exibindo destinatário/remetente/estabelecimento destacado (`extractCounterparty`), descrição bruta completa, nº do documento (`documentNumber`), conta/cartão, método de pagamento, período fiscal/fatura, saldo após lançamento, origem/arquivo, regra que classificou e ações rápidas (trocar categoria, memorizar regra, aporte/resgate, ignorar e bloquear aprendizado automático).
- **Seleção Múltipla & Edição em Lote com `Desfazer` (`AccountTablesTab`):** checkbox por linha, *"Selecionar todas visíveis"* (com estado indeterminado), **`Shift + clique`** para intervalos e barra flutuante Liquid Glass para aplicar categoria ou ignorar/restaurar todas as selecionadas em um único salvamento, limpando a seleção e exibindo aviso com botão **`Desfazer`**.
- **Lista privada *"Não aprender automaticamente"* (`noAutoLearnPatterns`):** adicionada em `settings.schema.json`, Backup JSON seguro (`merge`/sanitização), `categorizer.ts` (`matchesNoAutoLearn`) e chips editáveis em **Configurações → Categorias & Regras**, impedindo que uma edição manual pontual em contatos de múltiplas categorias contamine outros lançamentos via aprendizado em memória.
- **Extração de `documentNumber` nos leitores PDF:** `bradescoParser.ts` (`Docto.`) e `santanderAccountParser.ts` (`Nº Documento`) passam a capturar o número do documento sem alterar os IDs determinísticos.
- **Dicionário genérico brasileiro:** adicionada a marca genérica `caixa loterias` → `Lazer` em `defaultRules.ts` (zero dados pessoais).

### Melhorado
- **Reprocessamento automático do cache de PDFs (`parserVersion`):** `syncOrchestrator.ts` invalida automaticamente caches lidos com versões antigas do leitor (`CURRENT_PARSER_VERSION = 2`), garantindo que um clique normal em *Sincronizar* releia PDFs antigos (ex.: Bradesco pré-`v0.11.2`).

## [0.12.0] - 2026-12-29

### Adicionado
- **Botão & Tela Flutuante de Histórico de Versões (`VersionHistoryModal` + `src/config/releaseNotes.ts`):**
  - Ícone circular discreto (`History`) na barra flutuante superior (desktop e mobile) e botão **Ver histórico de versões** dentro do novo bloco **Sobre** em *Configurações → Drive & Segurança*.
  - Timeline vertical em vidro (*Apple Liquid Glass*, Claro e Escuro `#090a0d`) listando todas as versões (`v0.12.0` → `v0.1.0`), com a versão atual destacada e expandida e as anteriores em acordeão (+ botão *Expandir todas* / *Recolher anteriores*).
  - Notas escritas em linguagem voltada para quem usa o aplicativo, com tags sutis (`Novidade`, `Melhoria`, `Correção`) e validadas por teste automatizado contra sincronismo com `manifest.schema.json` e ausência de jargões de código.
- **Botões Sutis de Dúvida (`HelpTip`):**
  - Novo componente reutilizável (`?`) com popover flutuante em vidro via *Portal* (`document.body`, `z-index: 320`), posicionamento inteligente sem cortes na tela, fechamento por clique fora ou `Esc`, aplicado nos conceitos não óbvios de todas as páginas e modais.
- **Testes automatizados (`versionHistoryAndHelp.test.tsx` + `schemas.test.ts`):**
  - Cobertura do modal de histórico, popover `HelpTip`, bloco **Sobre** em Configurações, limpeza do `LoginGate` e sincronismo/limpeza de `RELEASE_NOTES`.

### Melhorado
- **Limpeza Profissional e Minimalista da UI (Login → Configurações):**
  - Removidas **todas** as marcações de versão soltas (`v0.x.x`, `Checkpoint v...`, `Ativo na v...`) das telas internas e do Login — a versão fica concentrada apenas no histórico flutuante e em *Configurações → Drive & Segurança → Sobre*.
  - **Login** enxugado no estilo minimalista Apple (marca, subtítulo curto, botão Google e rodapé discreto com e-mail autorizado), removendo menções a repositório, variáveis de ambiente e caminhos internos de documentação.
  - Navegação e páginas simplificadas: **`Extratos`** / **`Importar Extratos`** (antes *Enviar PDF / Enviar Extratos & Sync*), **`Backup`** (antes *Backup JSON*), mantendo **`Snapshot`** na aba Carteira.
  - Removidos jargões técnicos e referências antigas expostas na interface (`minhas-financas-sync.json`, `allowedEmail`, `cardLast4`, `IndexedDB`, `Schemas ativos`, `Próximo marco`, `(estilo Antigravity)`, `(estilo iPhone)`, anos fixos `2019–2025 / 2026`, `Cartão Santander` fixo em Parcelas, enum cru `contains`/`startsWith`/`regex` na pill de regras → `Contém`/`Começa com`/`Regex`).
  - **Projeção Financeira (`ReportsPage`):** explicação clara no `?` e parâmetros matemáticos (`ETS`, `α, β, γ, φ, RMSE, σ`) movidos para um painel **`Detalhes técnicos`** recolhido por padrão.

## [0.11.2] - 2026-12-29

### Corrigido
- **Parser Bradesco Celular (`bradescoParser.ts`):** sublinhas de identificação (`DES:` / `BCO:`) posicionadas logo abaixo da linha de valor agora permanecem anexadas ao lançamento correto em vez de vazar para a próxima transação — transferências entre contas próprias voltam a ser detectadas e ignoradas corretamente (é necessário clicar em *Reprocessar PDFs* uma vez no app).
- **Falsos positivos em regras curtas (`defaultRules.ts`):** regras como `bar`, `pub`, `posto`, `metro`, `vivo`, `claro`, `tim` e `tarifa` foram convertidas para `regex` de palavra inteira (`\b...\b`), eliminando classificações erradas em substrings (ex.: sobrenomes ou `EVENTIM`/`SUKIYA BARRA FUNDA`).
- **Prioridade `mercadolivre`:** elevada de `82` para `92` para superar `mercado` (`84`), garantindo classificação correta em `Lojas`.

### Adicionado
- **Padrão genérico `mesmatit` em `DEFAULT_IGNORE_PATTERNS`:** ignora transferências bancárias identificadas como mesma titularidade.
- **Dicionário genérico brasileiro ampliado (`defaultRules.ts`):** novas grandes marcas nacionais e termos genéricos (sem dados pessoais) como `hotmart`, `adaptaorg`, `qlub`, `sukiya`, `madero`, `dia brasil`, `casas bahia`, `aliexpress`, `b2w companhia`, `shpp brasil`, `fallen store`, `chopperia`, `guiche web`, `boa compra`, `applecombill`, `microsoft*store`, `detran`, `tembici`, `99 tecnologia`, `top sp tarfa`, `zamp sa`, `vivenda do camarao`, `lindt`, `milky moo`, `pastelaria`, `sorvete`, entre outros.
- **Testes de regressão:** novos testes sintéticos anonimizados em `pdfParsers.test.ts` e `categorizer.test.ts`.

## [0.11.1] - 2026-12-29

### Adicionado
- **Seletor de Categorias Agrupado com Cores (`CategorySelect`):**
  - Novo componente reutilizável Apple Liquid Glass (Claro e Escuro `#090a0d`) renderizado em *Portal* (`document.body`) para nunca ficar cortado em tabelas com rolagem horizontal.
  - Botão fechado compacto com bolinha de cor exata + nome da categoria; menu aberto com **busca rápida sem acentos** (por categoria ou grupo), cabeçalho colorido para cada Grupo, bolinha de cor exata ao lado de cada categoria e bloco **"Outros / Sem Grupo"** no final.
  - Navegação completa por teclado (`↑`/`↓`/`Enter`/`Esc`) e suporte a `allOption` nos filtros.
  - Aplicado em **3 locais**: seleção manual em cada linha e filtro superior de **Dados → Tabelas** (`AccountTablesTab.tsx`) e seletor de categoria substituta ao excluir uma categoria em **Configurações → Categorias & Regras** (`CategoriesManager.tsx`).
- **Skill Reutilizável `auto-categorize-rules` (`.agents/skills/auto-categorize-rules/SKILL.md`):**
  - Documenta o protocolo recorrente e 100% privado (zero dados pessoais no repositório) para ler categorias/regras/edições no Drive, reconciliar o dicionário genérico brasileiro e propor preenchimentos de `"Sem Categoria"` com aprovação obrigatória antes de atualizar `minhas-financas-sync.json`.

### Corrigido
- **Categorias padrão fantasmas no seletor manual:** removida a injeção fixa de `KNOWN_CATEGORIES` em `AccountTablesTab.tsx` — categorias renomeadas ou removidas (como `Educação` após renomeada para `Curso`) não reaparecem mais no seletor manual. O filtro superior inclui categorias antigas apenas se ainda existirem em alguma transação.

## [0.11.0] - 2026-12-28

### Adicionado
- **Separação definitiva entre Categoria e Método de Pagamento (`paymentMethod`):**
  - Toda transação agora identifica separadamente **como** foi paga (`Cartão`, `Pix`, `TED/DOC`, `Débito/Conta` ou `Outro`), nunca mais misturando `Cartão` ou `Pix` dentro das categorias de gasto.
  - Gastos sem regra caem em **`Sem Categoria`** (cinza névoa) com atalho sutil **`"X sem categoria → Categorizar"`** nas *Raízes do Consumo* que abre *Dados → Tabelas* já filtrado.
  - **Micro-tags sutis de método** exibidas em *Últimas Transações*, detalhe do *Clima Diário* e *Dados → Tabelas* (além de faixa clicável de percentuais `Todos · Cartão X% · Pix Y% · TED/DOC Z% · Débito W%` e detalhamento no tooltip das *Raízes do Consumo*).
- **Aprendizado Híbrido 100% Privado (zero dados pessoais no repositório):**
  - O categorizador (`categorizer.ts`) aprende automaticamente em memória a relação *estabelecimento normalizado → categoria* usando o histórico legado (2019–2025) e suas edições manuais (peso 3x), categorizando lançamentos de 2026+ com `categorySource: 'learned'`.
  - Dicionário genérico brasileiro (`defaultRules.ts`) ampliado (supermercados, restaurantes, delivery, mobilidade, farmácias, saúde, assinaturas, contas, educação e varejo — sem nenhum nome pessoal).
  - Novo painel **"Consolidar aprendidas"** em *Configurações → Categorias & Regras* para transformar padrões descobertos em regras editáveis salvas no `minhas-financas-sync.json` privado no Drive.
- **Grupos de Categorias (2 níveis), 9 Blocos de Cor & Cor 100% Única por Categoria:**
  - 7 grupos padrão (`Alimentação`, `Gastronomia & Lazer`, `Compras & Viagens`, `Mobilidade`, `Saúde & Bem-estar`, `Casa & Contas`, `Receitas & Patrimônio`) + criação/edição/exclusão livre de novos grupos escolhendo qualquer um dos **9 blocos de cor** (incluindo *Lavanda & Violeta Suave* exclusivamente para dados de categorias/grupos).
  - Todas as 27 categorias padrão têm cores **100% únicas** tanto no Claro (paleta editorial pastel) quanto no Escuro (`#090a0d`).
  - Ao criar uma categoria dentro de um grupo (ou clicar em *Próximo tom livre*), o app gera automaticamente o próximo tom harmônico inédito do bloco (HSL). Se você escolher manualmente uma cor já usada, exibe aviso suave com botão de 1 clique para trocar por um tom livre.
- **Visão `Por Categoria | Por Grupo`:**
  - *Raízes do Consumo* (padrão `Cartão + Conta`, **todas** as categorias ativas sem corte em 8, legenda interativa), *Poda de Despesas (Pareto 80/20)* e *Principais Diferenças* no *Comparativo* agora alternam completamente entre categorias individuais e blocos consolidados por Grupo (com breakdown das categorias filhas e suas cores únicas).
- **`Configurações` Refatorada em 4 Abas (`SettingsPage.tsx` + `CategoriesManager.tsx`):**
  - 4 abas: `Geral & Aparência`, **`Categorias & Regras`** (nova fonte única da verdade — com atalho vindo de *Enviar Extratos*), `Contas & Cartões` e `Drive & Segurança`.
  - CRUD completo de grupos, categorias (renomear com cascata e excluir escolhendo substituta), toggles `Fixo`/`Essencial`, CRUD inline de palavras-chave e seção recolhível para *Aportes/Resgates & Padrões Ignorados*.
  - Nova suíte de testes `src/test/categoriesAndMethods.test.ts` e atualização dos schemas `transaction.schema.json`, `settings.schema.json`, `manifest.schema.json` e Backup JSON seguro.

## [0.10.0] - 2026-12-27

### Adicionado
- **Planejamento da Casa Própria (`schemas/home-plan.schema.json` + 4ª aba `Casa Própria` em `Patrimônio & Metas`):**
  - **10º schema Draft 2020-12 (`home-plan.schema.json`)** salvo de forma privada em `minhas-financas-sync.json` no Google Drive, com merge seguro (`updatedAt` + *tombstones* de 90 dias) e suporte a **até 5 cenários** lado a lado.
  - **Imóvel Pronto/Usado (IPCA) vs Na Planta (INCC):** seletor por cenário com correção durante a acumulação e cálculo de ajuste INCC durante os meses de obra.
  - **Meta Composta em 4 Fases (Zero Dupla Contagem):** o **FGTS** abate primeiro a *Entrada*; depois o balde **`Médio Prazo · Casa Própria`** da Carteira preenche em cascata *1) Entrada restante → 2) ITBI/Escritura/Registro (~4,5% editável) → 3) Reserva Pós-Compra → 4) Reforma/Mobília* (mantendo o Runway intocado), com projeção mês a mês ajustada pela inflação e botão **Criar/Atualizar Meta em Objetivos**.
  - **Simulador de Financiamento Completo (`SAC × PRICE + FGTS`):** juros anuais + TR + seguros MIP/DFI/taxa adm, amortização extraordinária mensal **+ FGTS a cada 24 meses** (*Reduzir Prazo* vs *Reduzir Parcela*), economia total de juros/meses e gráfico `Saldo Devedor` ↔ `Parcela Mensal`.
  - **Regra dos 30% automática:** soma a 1ª parcela do financiamento + parcelas ativas do cartão de crédito (`installmentStats.ts`) contra a renda mensal real (com farol verde/amarelo/vermelho).
  - **Comparativo Estratégico em 3 Caminhos:** gráfico de Patrimônio Líquido em **5 / 10 / 20 / 30 anos** com ponto de virada (*breakeven*), comparando **Comprar Financiado agora**, **Alugar + Investir a diferença** (puxando aluguel real dos extratos) e **Esperar juntando entrada maior**.
  - **Integração com Resumo & Backup JSON:** card discreto **`#summary-home-plan-card`** no **Resumo** (quando há cenário salvo, com `%` das 4 fases e atalho direto para a aba), contagem **`Casa Própria`** no **Backup JSON Seguro** (`Mesclar`/`Substituir`).
- **Fixtures DEV & Testes:** 2 cenários fictícios genéricos (*Apto Pronto Exemplo* e *Apto na Planta Exemplo*) protegidos exclusivamente atrás de `import.meta.env.DEV`, nova suíte `src/test/homePlan.test.ts` e `schemas.test.ts` atualizado para **10 schemas**.

## [0.9.0] - 2026-12-27

### Adicionado
- **Carteira Diversificada & Consolidada (`schemas/portfolio.schema.json` + aba `Carteira` em `Patrimônio & Metas`):**
  - **9º schema Draft 2020-12 (`portfolio.schema.json`)** salvo de forma privada em `minhas-financas-sync.json` no Google Drive, com merge seguro (`updatedAt`, *tombstones* de 90 dias e 1 snapshot por mês `YYYY-MM`).
  - **7 classes de ativos** (`Reserva D+0`, `Renda Fixa Pós (CDI)`, `IPCA+`, `Prefixado`, `FIIs`, `Ações BR`, `ETFs / Exterior`), **3 baldes** (`Reserva de Emergência`, `Médio Prazo · Casa Própria`, `Longo Prazo · FIRE`), **liquidez** (`D+0`, `D+1`, `D+30`, `No vencimento`) e **alerta de vencimentos próximos (≤ 90 dias)**.
  - **Benchmarks públicos do Banco Central (`bcbBenchmarks.ts`):** busca automática de **CDI (SGS 4391)** e **IPCA (SGS 433)** sem enviar nenhum dado pessoal, com cache local de **24h**, botão *Atualizar BCB* e edição manual para uso offline.
  - **Alvo vs Real & Rebalanceamento (apenas compras):** 3 presets editáveis (`Conservador / Casa Própria`, `Equilibrado`, `Longo Prazo / Crescimento`), soma dos alvos ao vivo e escopo `Carteira Completa` vs `Longo Prazo (sem Reserva)` (renormalizado para 100%).
  - **Atualização em lote, Snapshots & CSV (`portfolioCsv.ts`):** modo *Atualizar Saldos do Mês* com botão *Salvar & Registrar Snapshot*, modelo/exportação/importação CSV genérica e gráfico `Chart.js` alternando **`Valor (R$)`** ↔ **`% vs CDI/IPCA`**.
- **Integração completa sem dupla contagem:**
  - **Resumo (`SummaryPage`):** exibe **Patrimônio Total (Caixa + Carteira)** quando há ativos cadastrados, com atalho clicável direto para a aba **Carteira**.
  - **Runway (`goalStats.ts`):** soma **apenas** ativos com liquidez **`D+0`** ao saldo bancário (nunca ações/FIIs/títulos travados).
  - **Objetivos (`GoalFormModal` + `GoalsPage`):** novo 4º modo **`Balde da Carteira`** (`portfolio_bucket` / `linkedBucket`) espelhando o saldo do balde sem gerar falso excesso contra o caixa.
  - **Simulador FIRE (`SimulatorsPanel`):** campo *Patrimônio Investido* pré-preenchido automaticamente com o total da Carteira.
  - **Backup JSON (`backupService.ts` + `BackupTab`):** exportação, validação, prévia (`Carteira`) e importação (`Mesclar`/`Substituir`) incluindo ativos, alvos, snapshots e benchmarks.
- **Fixtures DEV & Testes:** 5 posições fictícias e 6 snapshots mensais exclusivos em `import.meta.env.DEV`, nova suíte `src/test/portfolio.test.ts` e `schemas.test.ts` atualizado para **9 schemas**.

### Melhorado
- **Contraste no Modo Escuro (`LoginGate.css`):** reforçada a legibilidade do cartão, descrição, e-mail, rodapé e botão DEV sobre o fundo profundo `#090a0d`.

## [0.8.0] - 2026-12-25

### Adicionado
- **Separação entre `Invest Fácil` e Poupança Privada (`categorizer.ts` + `Dados` + `Configurações`):**
  - Aplicações automáticas da própria conta (`invest fac`, `invest.fac`, `resgate inv fac`) continuam ignoradas como ruído; aportes e resgates intencionais são detectados via regras editáveis (`investmentContributionPatterns` / `investmentRedemptionPatterns`) ou botão manual rápido nas tabelas de **Dados**.
  - Novo KPI **Poupança Privada (Líq.)** no *Raio-X Fiscal* e filtro **Aportes/Resgates** em *Tabelas*.
- **Regra de Alocação `50% / 20% / 30%` editável (`allocationStats.ts` + `SummaryPage` + `ReportsPage`):**
  - Novo card compacto **Alocação do Mês & Poupança Privada** no **Resumo** com barra empilhada (*Aporte Real efetivado* + *Sobra ainda em conta*) e atalho direto para **Relatórios → Alocação & Orçamento**.
  - Nova aba interna **Alocação & Orçamento** em **Relatórios** com presets (`50/20/30 Casa Própria`, `50/30/20 Clássica`, `45/20/35 Acelerada`), edição livre e tabela histórica mensal.
- **Tetos de Orçamento & Capacidade Real de Aporte (`AllocationAndBudgetTab`):**
  - Botões **Sugerir tetos (média 3m)**, **−10% nas variáveis**, edição inline e cálculo automático de **quantos meses uma economia antecipa** sua meta de referência.
  - Painel **Capacidade Real de Aporte** com **horizonte dinâmico** até quitar todas as parcelas ativas cadastradas, cruzando sobra base + liberações mensais contra a soma das metas.
- **Comparativo (`ComparePage`):** novo card **Aporte Real · Poupança Privada (Líquido)** com `contributionDelta` e `% da receita` entre Período A e Período B.
- **Patrimônio & Metas sem dupla contagem (`GoalsPage` + `GoalFormModal` + `goalStats.ts`):**
  - Seletor rápido de piso de segurança do Runway (`3m`, `6m`, `9m`, `12m`), barra global **Alocação do Patrimônio** (*Reserva Protegida*, *Alocado em Metas*, *Livre para Alocar*) e alertas automáticos.
  - 3 modos de origem por meta (`Balde Manual`, `Conta Específica`, `Excedente do Runway`), mantendo retrocompatibilidade com metas antigas (`trackRealBalance`).
  - Modal de meta renderizado via `createPortal(..., document.body)` com `z-index: 200` e `100dvh`.
- **Skills `/learn`:** atualizada `.agents/skills/minhas-financas-workflow/SKILL.md` (lições UI/QA) e criada `.agents/skills/wealth-and-home-planning/SKILL.md` (alocação, carteira e casa própria).
- **Testes:** nova suíte `src/test/allocationAndWealth.test.ts` e campos v0.8.0 preservados no Backup JSON seguro.

## [0.7.0] - 2026-12-25

### Adicionado
- **Sistema extensível de Contas & Cartões (`schemas/account.schema.json` + `AccountsManager`):**
  - Centralizado em **Configurações** (com atalhos rápidos em **Dados** e **Enviar Extratos**).
  - Suporta **Conta Corrente**, **Cartão de Crédito** e **Poupança / Investimento** com chave **`Incluir no Saldo Real`**, botão **`Criar pasta`** no Google Drive (`Minhas Finanças Pro (Backup)/Contas/<Nome>`), **`cardLast4`** estrito (apenas 4 dígitos; rejeita número completo/CVV) e **`Arquivar`** sem perder histórico.
  - Suporta múltiplos cartões do mesmo banco tanto por **pastas separadas** quanto na **mesma pasta/PDF** diferenciando por `cardLast4`.
  - **Importador genérico OFX / CSV (`ofxCsvParser.ts`):** compatível com Nubank, Itaú, Inter, C6, BTG, Banco do Brasil, Caixa etc., suportando OFX 1.x/2.x (`LEDGERBAL`), CSV brasileiro (`;`, BOM, BRL) e faturas de cartão estilo Nubank/Inter.
- **Página `Dados & Auditoria` (`DataPage`):**
  - **Raio-X do Mês Fiscal (`FiscalXrayTab`):** receitas vs gastos contabilizados, fluxo líquido, saldos dinâmicos por conta e lista expansível de ignorados/quarentena com restauração rápida.
  - **Tabelas por Conta/Cartão (`AccountTablesTab`):** abas dinâmicas para cada conta/cartão + `Todas`, busca instantânea, filtros por período/categoria/ignorados, edição rápida de categoria na linha, botão *Memorizar regra* e paginação *Carregar mais*.
  - **Auditoria (`AuditPanel`):** movida para **Dados** e adaptada para conferir saldos oficiais de todas as contas com arquivos PDF/OFX/CSV.
  - **Backup JSON Seguro (`BackupTab` + `backupService.ts`):** exporta e importa apenas o espelho sanitizado de `minhas-financas-sync.json` (contas, preferências, regras, ajustes e metas — **sem** extratos brutos, **sem** tokens/segredos e **nunca** sobrescrevendo `allowedEmail`). Inclui prévia, avisos de sanitização e escolha **Mesclar (Seguro)** ou **Substituir**.
- **Adaptação Multi-Contas em todas as telas:** `SummaryPage` (saldos e faturas dinâmicos), `ReportsPage`, `ComparePage`, `InstallmentsPage` (novo filtro por cartão `#inst-card-filter`), `GoalsPage` (Runway e vínculo ao Saldo Real) e `AuditPanel`.

### Melhorado
- **Enviar Extratos & Sync (`UploadAndSyncPage`):** enxugada para 2 sub-abas (*Regras* e *Arquivos no Drive*), estatísticas dinâmicas por conta ativa, atalhos para **Dados** e **Contas & Cartões**, e upload múltiplo aceitando **PDF, OFX e CSV**.
- **Performance (Code-splitting):** carregamento sob demanda (`React.lazy` + `Suspense`) de todas as 8 páginas em `App.tsx` e `manualChunks` (`vendor-react`, `vendor-charts`, `vendor-pdf`, `vendor-icons`, `vendor-zip`) em `vite.config.ts`.
- **Privacidade & Testes:** anonimizado o nome pessoal em `src/test/auditLegacy.test.ts`; adicionada suíte completa `src/test/accountsAndBackup.test.ts`; `schemas.test.ts` atualizado para **8 schemas**.

### Removido
- `PlannedModulePage.tsx` e `.css` (todas as 8 páginas do cronograma estão ativas!).

## [0.6.0] - 2026-12-24

### Adicionado
- **Página `Metas & Reserva` (`GoalsPage`) completa:**
  - **Cobertura de Emergência (`Runway`) sempre visível no topo:** alternância rápida entre **`Padrão de Vida (6m)`** (média dos últimos 6 meses de gastos) e **`Essencial (Custos Fixos)`** (média de 3 meses de custos fixos), barra semântica (`0m → 3m → 6m → 12m+`) e pílula de status (`Crítico`, `Em construção`, `Saudável`, `Excelente`). Reaproveita o desempate `sequence` e ignora lançamentos em quarentena (`v0.5.1`).
  - **Objetivos sincronizados sem planilha (`minhas-financas-sync.json`):** merge seguro entre PC ↔ celular (`mergeGoals` por `updatedAt` com *tombstones* `deletedAt` para propagar exclusões sem perder edições simultâneas). A aba `Metas` legado não é importada automaticamente.
  - **Fotos privadas no Google Drive (`Imagens das Metas/`):** upload comprimido no navegador (WebP/JPEG até `900px`), salvo na subpasta privada dentro do backup do Drive (somente `imageDriveFileId` no JSON) com cache offline no `IndexedDB` (`goalImages` — `DB_VERSION = 2`). Ao trocar ou excluir uma foto, o arquivo antigo vai para a Lixeira do Drive (recuperável por 30 dias).
  - **Edição rica (`GoalFormModal`):** capa por **Enviar Foto | Link | Ícone**, opção **`Vincular ao Saldo Real`** (`trackRealBalance` acompanhando Bradesco + Santander automaticamente), rendimento composto opcional (`% a.a.`), prazo desejado com cálculo de aporte mensal necessário, prioridade e observações.
  - **Aporte rápido inline (`+ Registrar Aporte`)** e filtro por prioridade (`Todas`, `Alta`, `Média`, `Baixa`).
  - **Aba `Simuladores` (`SimulatorsPanel`):** **Simulador de Viagem** (hospedagem, 3 refeições/dia × dias × pessoas, transporte, taxas, extras, margem de segurança, modos *Por aporte mensal* e *Por prazo*, copiar total e botão `Criar Meta`) e **Calculadora FIRE** (pré-preenchida com dados reais editáveis, regra 4% SWR padrão, rendimento real acima da inflação e botão `Criar Meta FIRE`).
- **Fixtures DEV:** 3 metas fictícias exclusivas em `import.meta.env.DEV` (Reserva de Emergência vinculada ao Saldo Real, Viagem e Notebook).
- **Testes & Schemas:** nova suíte `src/test/goalStats.test.ts` e atualização de `manifest.schema.json`, `goal.schema.json`, `sync-state.schema.json`, `package.json`, `APP_VERSION`, `moduleRegistry.ts` e documentação.

## [0.5.1] - 2026-12-24

### Corrigido
- **Gastos falsos de ~R$ 46 mil em abr/mai de 2025:** duas compras de cartão (R$ 13,11 e R$ 8,02) estavam em células da planilha formatadas como **data** e eram lidas como R$ 46.339 e R$ 46.061. O leitor agora detecta o formato de data, nunca o trata como dinheiro e sugere o valor (dia,mês).
- Planilha `Historico-Legado-2019-2025` corrigida no Drive (2 valores do cartão + Pix recebido de R$ 3.082,00 de 01/12/2025 que faltava no Santander). Backup da versão anterior no Drive.
- **Transferências:** somente as feitas entre minhas contas (Santander ↔ Bradesco, inclusive `237/2297/…`) são ignoradas. Pix/TED enviados a terceiros voltam a contar como gasto, recebidos de terceiros como receita, e o crédito de salário (`TRANSF SALDO C/SAL`) deixa de ser ignorado. Padrões antigos salvos nas configurações são filtrados automaticamente.
- **Saldo no mesmo dia:** o último saldo do dia passa a seguir a ordem real do extrato (`sequence`), e não o menor valor.

### Adicionado
- **Aba `Auditoria` na página Dados:** lista valores suspeitos (célula de data, ≥ R$ 10.000 ou > 10× a mediana da categoria a partir de R$ 5.000) em **quarentena** (fora dos totais) com *Aprovar*, *Corrigir valor* ou *Descartar*, e tabela **saldo calculado × saldo oficial dos PDFs** (só confere, não ajusta).

## [0.5.0] - 2026-12-24

### Adicionado
- **Página `Comparativo` (`ComparePage`):**
  - Comparação lado a lado de qualquer **Período A vs B** nos modos **`Mensal`**, **`Trimestral`** e **`Anual`**, com filtro de fonte (`Todos`, `Conta`, `Fatura`) e botão rápido de inversão **`A ↔ B`**.
  - Chave **`Auto Sinc.`** + slider de diferença temporal (`1–12 Meses` ou `1–4 Trimestres`) que recalcula automaticamente o Período B ao mudar o Período A (e exibe `Personalizado` quando a diferença sai da faixa do slider).
  - **Gráfico Divergente (`DivergentFlowChart`):** receitas positivas (verde) e gastos negativos (vermelho) a partir do eixo zero, com legenda HTML fora do canvas para nunca cortar no celular.
  - **Evolução do Saldo:** colunas verticais animadas (Ref. A em azul Apple e Comp. B em grafite neutro, zero roxo/violeta).
  - **Badges de Variação %** (cálculo seguro com módulo no denominador para saldos negativos e lógica invertida para Gastos) + lista das **6 categorias** com maior variação absoluta.
- **Página `Parcelas` (`InstallmentsPage`):**
  - Motor de agrupamento inteligente (`installmentStats.ts`) que consolida automaticamente compras parceladas (`XX/YY`) do Cartão Santander sem misturar compras simultâneas iguais e marcando parcelas históricas expiradas como **Quitadas**.
  - **4 KPIs:** *Parcelas Ativas*, *Comprometido Próx. Mês*, *Saldo Total Restante* e *Próxima Liberação* (mês e valor liberado por mês).
  - **Projeção Escalonada (`InstallmentsTimelineChart`):** gráfico mensal mostrando o comprometimento caindo em degraus conforme cada compra chega à última parcela.
  - Explorador com abas (`Ativas`, `Quitadas`, `Todas`), busca instantânea, ordenação (`Maior saldo restante`, `Termina mais cedo`, `Maior parcela mensal`), barra de progresso e lista expansível de ocorrências por fatura.
- **Fixtures DEV:** adicionados 5 parcelamentos fictícios (3 ativos e 2 quitados) exclusivamente em `import.meta.env.DEV`.
- **Testes & Schemas:** novas suítes `compareStats.test.ts` e `installmentStats.test.ts`, e atualização de `package.json`, `APP_VERSION`, `manifest.schema.json`, `moduleRegistry.ts` e documentação.

## [0.4.0] - 2026-12-24

### Adicionado
- **Página `Relatórios & Projeção` (`ReportsPage`) completa:**
  - **Filtros avançados multi-ano:** atalhos `12 Meses` e `Todos`, seleção independente de anos, agrupamento `Mensal` / `Trimestral`, fonte (`Todos`, `Somente Conta`, `Somente Fatura`) e botões individuais por mês ou trimestre dentro de cada ano (com recolhimento automático opcional acima de 2 anos).
  - **4 KPIs acumulados do período:** *Receita do Período*, *Gastos do Período* (fatura líquida com estornos abatidos), *Poupança do Período* (+ fluxo líquido) e *Saldo no Fim do Período* (Bradesco + Santander).
  - **Fluxo de Caixa Detalhado (`CashFlowChart`):** barras de Receita e Gastos + linha de Saldo Consolidado, eixo secundário de anos e divisórias tracejadas na virada de ano, com rolagem horizontal suave em períodos longos.
- **Projeção Estatística Holt-Winters Real (`holtWinters.ts` + `ProjectionChart`):**
  - Substitui a aproximação linear simples do protótipo pelo modelo real **Holt-Winters Aditivo (`ETS(A,A,A)` / `ETS(A,Ad,A)`)** com otimização em grade de `(α, β, γ, φ)` e variância exata multi-passos para o **intervalo de confiança de 95%**.
  - Treinado sempre sobre toda a série histórica contínua de saldo consolidado (com *carry-forward* em meses sem movimentação), mesmo quando o gráfico acima está filtrado em `12 Meses`.
  - Fallback gracioso para **Holt Linear (`ETS(A,A,N)`)** quando há menos de 2 ciclos completos e para **Base Constante** em séries muito curtas.
  - Slider interativo de horizonte (`1–12 Meses` / `1–4 Trimestres`), 3 cards de cenários (`Base`, `Otimista`, `Conservador`) e caixa transparente de diagnóstico com parâmetros ajustados, `RMSE` e `σ`.
- **Fixtures DEV expandidas:** ampliadas de 14 para 28 meses (`Jul 2024 → Out 2026`) com sazonalidade realista (13º salário/dezembro e lazer em jan/jul) exclusivamente em `import.meta.env.DEV` para validar o modo sazonal completo.
- **Testes & Schemas:** novas suítes `holtWinters.test.ts` e `reportStats.test.ts`, e atualização de `package.json`, `APP_VERSION`, `manifest.schema.json`, `moduleRegistry.ts` e documentação.

## [0.3.0] - 2026-12-23

### Adicionado
- **Dashboard `Resumo` Completo (`SummaryPage`):**
  - Hero Card **Saldo Real Consolidado** (Bradesco + Santander até o mês selecionado) com navegação mensal (`◀ Mês Ano ▶` e botão `Mais recente`).
  - 4 KPIs: **Fatura do Mês**, **Receita Prevista** (média 3m), **Custo Fixo Médio** (média 3m) e **Renda Disponível** com fórmula corrigida `(Receita Média 3m − Custo Fixo Médio 3m) ÷ Receita Média 3m`.
  - Seletor rápido de escopo (`Somente Cartão` ↔ `Cartão + Conta`) que atualiza simultaneamente os 3 painéis visuais.
  - **Raízes do Consumo** (gráfico Chart.js de barras empilhadas de 12 meses cruzando 2025→2026).
  - **Poda de Despesas (Pareto 80/20)** comparando o mês atual com o marcador de média dos 3 meses anteriores.
  - **Clima Diário** (Heatmap interativo 1–31 colorido pela categoria dominante do dia; tocar/clicar exibe o detalhamento das compras).
  - **Últimas Transações do Mês** com atalho para `Enviar PDF & Sincronização`.
- **Histórico Legado 2019–2025 sem sobreposição:**
  - Cópia privada `Historico-Legado-2019-2025` na pasta `Minhas Finanças Pro (Backup)` do Google Drive (somente dono, zero dados no GitHub).
  - Leitor nativo `.xlsx` (`fflate` + `DOMParser` com datas UTC sem erro de fuso horário) que ignora abas auxiliares (`Cópia de Santander`, `Metas`).
  - Normalização inteligente de categorias legado (`Supermercado → Mercado`, `Uber → Transporte`, `Casa → Moradia`, etc.) e ignore automático de `fatura cartão`, `movimentação entre contas` e `cartao credito`.
  - Regra de mesclagem garantida: **PDFs de 2026 sempre prevalecem**, descartando automaticamente registros sobrepostos do legado.
- **Configurações & Sincronização:**
  - Campo editável `Planilha Histórico Legado (Drive)` em **Configurações**.
  - Contagem separada de PDFs e abas do Histórico 2019–2025 na tela **Enviar PDF & Sincronização**.
- **Schemas e Testes:** atualizados `manifest`, `settings` e `transaction` (`0.3.0`) + novas suítes `legacySheetParser.test.ts` e `dashboardStats.test.ts`.

### Removido
- `SummaryFoundationPage.tsx` e `.css` substituídos pelo dashboard completo `SummaryPage`.

## [0.2.0] - 2026-12-23

### Adicionado
- **3 Leitores Nativos de PDF (validados 28/28 nos extratos reais do Drive):**
  - `Bradesco Celular` (identificação de Crédito/Débito por coluna X + conferência com `Total` do rodapé).
  - `Santander Extrato Consolidado Inteligente` (múltiplas páginas, parada exata em `SALDO EM DD/MM` evitando duplicação de Pix).
  - `Cartão Santander Fatura` (layout em 2 colunas, virada de ano, coluna `Parcela` `XX/YY`, estornos e conferência com `Resumo da Fatura`).
- **Google Drive Bidirecional & Cache `IndexedDB`:**
  - Sincronização incremental automática ao entrar (lê apenas PDFs novos ou alterados; demais carregam do cache local instantaneamente).
  - Listagem por `mimeType='application/pdf'` (suporta arquivos sem `.pdf` no nome).
  - Backup e sincronização PC ↔ celular em `Minhas Finanças Pro (Backup)/minhas-financas-sync.json`.
- **Nova tela `Enviar PDF & Sincronização`:**
  - Upload múltiplo mobile-friendly com detecção automática de banco, sugestão de nome padronizado editável, alerta de duplicidade e selo `Bateu 100% com o PDF`.
  - 3 sub-abas: **Transações Lidas** (busca, filtros, edição inline de categoria + botão memorizar regra e ignorar), **Regras de Categorização** (CRUD com prévia ao vivo) e **PDFs no Drive**.
- **Privacidade no código público:** nomes pessoais fixos removidos de `DEFAULT_IGNORE_PATTERNS`; transferências entre contas próprias agora são detectadas dinamicamente com o nome da conta Google logada.
- **Nova opção em Configurações:** `Contabilização do Cartão` (`Mês da Fatura` padrão para bater 100% com o PDF vs `Data da Compra`) e nome editável da pasta de backup no Drive.
- **Schema `schemas/sync-state.schema.json`** e atualização de `manifest`, `settings` e `transaction`.

## [0.1.1] - 2026-12-23

### Corrigido & Melhorado
- **GitHub Actions em Node 24:** atualizado `actions/checkout` (`v4 → v7`), `actions/setup-node` (`v4 → v7`), `actions/upload-pages-artifact` (`v3 → v5`) e `actions/deploy-pages` (`v4 → v5`), eliminando o aviso de depreciação do Node 20.
- **Deploy GitHub Pages mais transparente:** adicionado fallback seguro (`vars || secrets`) e um passo de verificação que confirma no log se `VITE_GOOGLE_CLIENT_ID` e `VITE_ALLOWED_EMAIL` chegaram ao build (sem nunca imprimir o valor).
- **Guia OAuth (`docs/GOOGLE_OAUTH_SETUP.md`):** reforçado o aviso de que é preciso reexecutar o workflow **Deploy GitHub Pages** (ou aprovar um PR) e usar atualização forçada (`Ctrl+Shift+R`) após cadastrar variáveis no GitHub.
- **Teste de versão:** `schemas.test.ts` agora também confere se `APP_VERSION` em `src/config/appConfig.ts` está sincronizado com `package.json`.

## [0.1.0] - 2026-12-23

### Adicionado
- **Fundação do Projeto:** novo app do zero com React 19, TypeScript (modo estrito), Vite e CSS puro modular (sem Tailwind).
- **Kit para Economia de Tokens & Regras Permanentes:** `AGENTS.md`, `docs/CONTEXT.md`, `docs/INDEX.md`, `docs/VERSIONING.md`, `docs/ROADMAP.md`, `docs/GOOGLE_OAUTH_SETUP.md` e Skill `minhas-financas-workflow`.
- **Sistema de Schemas (JSON Schema Draft 2020-12):** `manifest`, `transaction`, `settings`, `category-rule`, `goal` e `module-registry` em `schemas/`.
- **Design System Apple Liquid Glass:**
  - Tema **Claro** (branco/gelo) e tema **Escuro** (preto profundo estilo Antigravity, sem roxo/violeta).
  - Controle estilo iPhone em **Configurações** com 4 presets (`Fosco`, `Sutil`, `Equilibrado`, `Vidro Intenso`), slider contínuo (`0–100%`) e pré-visualização ao vivo.
  - Barra de navegação flutuante de vidro (topo no desktop, base com menu `Mais` no celular).
  - Modo Privacidade (borra valores monetários com `blur`).
- **Segurança & Login Google OAuth 2.0:** integração com Google Identity Services travada no e-mail autorizado (`VITE_ALLOWED_EMAIL`) com token mantido apenas em memória. Pré-visualização local bloqueada automaticamente em produção (`import.meta.env.DEV`).
- **Configurações Interativas:** dia de início do mês fiscal configurável (padrão `16`), escopo do Pareto/Heatmap, chips editáveis de Categorias de Custo Fixo e Padrões Ignorados e IDs das 3 pastas do Google Drive.
- **Automação GitHub:** workflows de CI (`typecheck`, `test:run`, `build`) e deploy automático no GitHub Pages.
- **Testes Automatizados:** suítes para schemas, tokens Liquid Glass, tela de Configurações e autenticação.
