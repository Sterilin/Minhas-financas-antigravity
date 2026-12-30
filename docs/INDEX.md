# Índice do Projeto (`docs/INDEX.md`)

> **Use este arquivo primeiro para economizar tokens.** Cada linha aponta exatamente para o arquivo, seus símbolos principais e o schema correspondente.

## Documentação & Regras

| Caminho | Responsabilidade | Schema relacionado |
| :--- | :--- | :--- |
| `AGENTS.md` | Regras sempre ativas (economia de tokens, versão, didática, segurança) | `manifest.schema.json` |
| `docs/CONTEXT.md` | Arquitetura geral, Google Drive, formatos de PDF, design Liquid Glass | Todos |
| `docs/INDEX.md` | Este mapa completo do projeto | `manifest.schema.json` |
| `docs/VERSIONING.md` | Regras SemVer, branches, tags de checkpoint e rollback | `manifest.schema.json` |
| `docs/ROADMAP.md` | Cronograma de etapas `v0.1.0` → `v1.0.0` | `module-registry.schema.json` |
| `docs/GOOGLE_OAUTH_SETUP.md` | Guia passo a passo (para leigos) de configuração do Login Google | `settings.schema.json` |
| `CHANGELOG.md` | Histórico oficial de mudanças por versão | `manifest.schema.json` |
| `.agents/skills/minhas-financas-workflow/SKILL.md` | Skill reutilizável do fluxo iterativo (+ lições UI/QA) | `manifest.schema.json` |
| `.agents/skills/wealth-and-home-planning/SKILL.md` | Skill sob demanda: alocação, poupança privada, carteira e casa própria | `goal.schema.json` |
| `.agents/skills/auto-categorize-rules/SKILL.md` | Skill sob demanda: atualização assistida e privada de regras e "Sem Categoria" no Drive | `category-rule.schema.json` |

## Schemas JSON (`schemas/`)

| Arquivo | Define | Versão atual |
| :--- | :--- | :--- |
| `schemas/manifest.schema.json` | Manifesto mestre, versão atual (`0.13.1`) e lista de checkpoints (10 schemas) | `0.13.1` |
| `schemas/account.schema.json` | Conta corrente, investimento ou cartão de crédito extensível (`cardLast4` estrito, sem dados sensíveis) | `0.7.0` |
| `schemas/transaction.schema.json` | Transação normalizada (`accountId`, `documentNumber`, `investmentFlow`, `paymentMethod`, `categorySource: learned`, origens `pdf`/`legacy_sheet`/`ofx`/`csv`) | `0.13.0` |
| `schemas/settings.schema.json` | Preferências (tema, Liquid Glass, fiscal, `paretoScope: all`, `accounts`, `categoryGroups`, `categoryDefinitions`, `noAutoLearnPatterns`, `allocationRule`, `runwayTargetMonths`) | `0.13.0` |
| `schemas/category-rule.schema.json` | Regra de categorização automática por palavra-chave | `0.1.0` |
| `schemas/goal.schema.json` | Objetivo financeiro, fotos privadas no Drive, `allocationMode` (`manual`/`account`/`runway_surplus`/`portfolio_bucket`) e `linkedBucket` | `0.9.0` |
| `schemas/portfolio.schema.json` | Carteira diversificada privada (ativos, 7 classes, 3 baldes, liquidez, alvos, snapshots mensais e benchmarks BCB) | `0.9.0` |
| `schemas/home-plan.schema.json` | Planejamento privado da Casa Própria (cenários Pronto/IPCA e Planta/INCC, 4 fases, SAC × PRICE + FGTS e Alugar × Comprar) | `0.10.0` |
| `schemas/module-registry.schema.json` | Registro das 8 páginas/módulos do app e status de entrega | `0.1.0` |
| `schemas/sync-state.schema.json` | Arquivo `minhas-financas-sync.json` no Google Drive (`goals`, `portfolio`, `homePlan`, `investmentFlow` overrides e `Imagens das Metas/`) | `0.10.0` |

## Código-Fonte (`src/`)

| Caminho | Exports principais | Papel |
| :--- | :--- | :--- |
| `src/main.tsx` | (entry point) | Inicializa React, CSS modular e renderiza `App` |
| `src/vite-env.d.ts` | `ImportMetaEnv` | Tipagem do Vite para imports CSS e variáveis `VITE_*` |
| `src/App.tsx` | `App` | Liga `SettingsProvider`, `AuthProvider`, `FinanceDataProvider`, `LoginGate` e `AppShell` |
| `src/types/schemas.ts` | `UserSettings`, `Transaction`, `CategoryRule`, `CachedParsedFile`, `SyncStateFile`, `FinancialGoal`, `PortfolioState`, `HomePlanState`, `HomeScenario`, `ModuleId`, `DataOrigin` | Contratos TypeScript espelhando `schemas/*.schema.json` |
| `src/config/appConfig.ts` | `APP_VERSION`, `SCHEMA_COUNT`, `MAX_HOME_SCENARIOS`, `DEFAULT_SETTINGS`, `DEFAULT_ACCOUNTS`, `DEFAULT_PORTFOLIO_STATE`, `DEFAULT_HOME_PLAN_STATE`, `ACCOUNTS_SUBFOLDER_NAME`, `GOAL_IMAGES_SUBFOLDER_NAME` | Configuração central (zero nomes pessoais fixos) |
| `src/config/moduleRegistry.ts` | `MODULE_REGISTRY`, `ROADMAP_MILESTONES`, `getModuleDefinition` | Fonte única das 8 telas, versões planejadas e checklists |
| `src/config/releaseNotes.ts` | `RELEASE_NOTES`, `RELEASE_CHANGE_LABELS`, `ReleaseNoteEntry` | Histórico voltado ao usuário final (`v0.1.0` → `v0.13.1`) sem jargões técnicos |
| `src/styles/reset.css` | — | Reset acessível, `tabular-nums`, foco visível, `reduced-motion` |
| `src/styles/tokens.css` | CSS Custom Properties | Temas Claro (branco) / Escuro (preto Antigravity), tokens Liquid Glass e cores financeiras |
| `src/styles/glass.css` | `.glass-surface`, `.glass-card`, `.glass-dock`, `.glass-pill`, `.glass-button`, `.glass-input` | Primitivos visuais Apple Liquid Glass |
| `src/styles/layout.css` | `.app-shell`, `.page-header`, `.page-stack` | Canvas ambiente, espaçamentos e responsividade desktop/mobile |
| `src/services/theme/glassTokens.ts` | `presetToIntensity`, `intensityToPreset`, `computeGlassStyleVars`, `formatFiscalPeriodLabel` | Cálculo puro dos tokens do vidro e rótulo do período fiscal |
| `src/services/auth/googleAuth.ts` | `isEmailAllowed`, `UnauthorizedEmailError`, `requestGoogleAuth`, `revokeGoogleToken` | Integração real com Google Identity Services OAuth 2.0 |
| `src/services/accounts/accountRegistry.ts` | `ensureAccountsFromSettings`, `sanitizeAccount`, `sanitizeCardLast4`, `extractDriveFolderId`, `mergeAccounts`, `resolveTransactionAccountId`, `isCreditCardTx`, `getBalanceAccounts`, `getAccountLabel` | Registro extensível de contas/cartões, separação por `cardLast4` e sanitização estrita |
| `src/services/importers/ofxCsvParser.ts` | `detectStatementFileType`, `parseOfxText`, `parseCsvText` | Leitores genéricos OFX (1.x/2.x) e CSV (PT-BR/EN, cartão Nubank/Inter) |
| `src/services/backup/backupService.ts` | `buildSafeBackupExport`, `validateAndParseBackupJson`, `applyBackupToState`, `FORBIDDEN_SECRET_KEYS` | Exportação/importação sanitizada de espelho JSON (inclui carteira e casa própria; sem tokens, sem `allowedEmail` sobrescrito, sem extratos) |
| `src/services/portfolio/bcbBenchmarks.ts` | `BCB_CACHE_KEY`, `parseBcbSeries`, `compoundMonthlyRatesPct`, `fetchBcbBenchmarks` | Consulta pública BCB (CDI SGS 4391 / IPCA SGS 433) com cache 24h e fallback offline |
| `src/services/portfolio/portfolioCsv.ts` | `buildPortfolioCsvTemplate`, `exportPortfolioToCsv`, `parsePortfolioCsv` | Modelo, exportação e importação CSV genérica de posições da carteira |
| `src/services/pdf/types.ts` | `PdfTextItem`, `PdfPageData`, `ParsedPdfResult` | Tipos compartilhados dos parsers de PDF |
| `src/services/pdf/pdfUtils.ts` | `parseBrlNumber`, `computeFiscalPeriod`, `buildDeterministicTxId`, `buildSuggestedFileName`, `groupItemsIntoLines` | Utilitários puros de texto, valor BRL, mês fiscal e agrupamento |
| `src/services/pdf/pdfExtractor.ts` | `extractPdfPages` | Extrai texto com coordenadas `(x, y)` usando Web Worker do `pdfjs-dist` |
| `src/services/pdf/pdfDetector.ts` | `detectPdfSource` | Identifica automaticamente Bradesco, Santander Conta ou Cartão |
| `src/services/pdf/bradescoParser.ts` | `parseBradescoPages` | Leitor `Bradesco Celular` com detecção de coluna e conferência de rodapé |
| `src/services/pdf/santanderAccountParser.ts` | `parseSantanderAccountPages` | Leitor `Santander Conta` multipágina parando em `SALDO EM DD/MM` |
| `src/services/pdf/santanderCardParser.ts` | `parseSantanderCardPages` | Leitor `Cartão Santander` 2 colunas, parcelas, estornos e conferência |
| `src/services/pdf/index.ts` | `parsePdfPages`, `parsePdfBuffer` | Ponto de entrada unificado do motor de PDFs |
| `src/services/legacy/legacyCategories.ts` | `LEGACY_IGNORED_CATEGORIES`, `normalizeLegacyCategory` | Normalização e regras de descarte para categorias legado 2019–2025 |
| `src/services/legacy/xlsxParser.ts` | `parseLegacyXlsx` | Leitor `.xlsx` via `fflate` + `DOMParser` com datas UTC; detecta células de data usadas como valor e outliers (ignora abas auxiliares) |
| `src/services/audit/auditRules.ts` | `detectAmountOutliers`, `compareOfficialBalances` | Regras da Auditoria: valores suspeitos e saldo calculado × oficial para todas as contas |
| `src/features/upload/AuditPanel.tsx` | `AuditPanel` | Painel de Auditoria (usado na página Dados): quarentena e conferência multi-contas |
| `src/test/auditLegacy.test.ts` | — | Testes de quarentena, decisões, outliers, transferências (anonimizadas) e saldo oficial |
| `src/services/legacy/mergeSources.ts` | `mergePdfAndLegacyTransactions` | Mescla PDFs/OFX/CSV e histórico legado garantindo zero sobreposição |
| `src/services/analytics/categoryColors.ts` | `getCategoryColor` | Paleta de cores de categorias (Claro / Escuro Antigravity, sem roxo/violeta) |
| `src/services/analytics/dashboardStats.ts` | `getAvailablePeriods`, `getLatestPeriod`, `computeDashboardStats` | Motor de KPIs, Saldo Real multi-contas, faturas por cartão, Raízes 12m, Pareto 80/20 e Clima Diário |
| `src/services/analytics/allocationStats.ts` | `computePeriodAllocation`, `computeAllocationHistory`, `suggestCategoryBudgets`, `estimateMonthsSavedOnGoal`, `computeCategoryBudgetsStatus`, `computeContributionCapacity` | Alocação 50/20/30, Aporte Real vs Sobra, tetos com impacto em meses e capacidade dinâmica de aporte |
| `src/services/analytics/portfolioStats.ts` | `ASSET_CLASS_ORDER`, `ASSET_CLASS_META`, `PORTFOLIO_BUCKET_LABELS`, `LIQUIDITY_LABELS`, `PORTFOLIO_TARGET_PRESETS`, `normalizePortfolioTargets`, `computePortfolioSummary`, `computeRebalancePlan`, `buildSnapshotFromPortfolio`, `buildPortfolioHistorySeries` | Resumo da carteira, 7 classes, 3 baldes, rebalanceamento somente compra e série histórica vs CDI/IPCA |
| `src/services/analytics/homePlanStats.ts` | `extractRealHomeBaseline`, `createDefaultHomeScenario`, `computeHomePhasesProgress`, `simulateFinancingSchedule`, `computeFinancingComparison`, `computeRentVsBuyComparison` | Motor da Casa Própria: 4 fases em cascata, INCC/IPCA, SAC × PRICE + FGTS, Regra dos 30% e 3 estratégias |
| `src/services/analytics/dataXrayStats.ts` | `computeFiscalMonthXray` | Raio-X auditável do mês fiscal (receitas, gastos, aportes/resgates e ignorados/quarentena) |
| `src/services/analytics/holtWinters.ts` | `computeHoltWintersForecast` | Motor real Holt-Winters Aditivo `ETS(A,A,A)` / `ETS(A,Ad,A)` com otimização e IC 95% |
| `src/services/analytics/reportStats.ts` | `getAvailableYears`, `buildLast12MonthsFilter`, `buildAllYearsFilter`, `computeReportSummary`, `buildProjectionTimeline` | Agregação multi-ano/mensal/trimestral, filtros de fonte, carry-forward multi-contas e cenários |
| `src/services/analytics/compareStats.ts` | `shiftComparePeriod`, `computeStepDifference`, `formatCompareLabel`, `buildInitialCompareSelection`, `computeComparison` | Comparativo Período A vs B, deslocamento temporal, % seguro, `contributionDelta` e diferenças por categoria |
| `src/services/analytics/installmentStats.ts` | `normalizeMerchantName`, `formatBillingMonthShort`, `computeInstallmentsSummary` | Agrupamento inteligente de parcelas `XX/YY` com filtro por cartão e projeção escalonada |
| `src/services/analytics/goalStats.ts` | `computeRunwayStats`, `resolveGoalAllocationMode`, `computeWealthAllocationSummary`, `computeGoalProjection`, `computeTravelSimulation`, `computeFireSimulation` | Runway (`Caixa + D+0`), alocação sem dupla contagem (`portfolio_bucket`), projeção composta, Viagem e FIRE |
| `src/services/goals/goalImages.ts` | `GOAL_ICON_OPTIONS`, `compressGoalImage`, `resolveGoalImageBlob` | Compressão client-side (WebP/JPEG até `900px`) e leitura de fotos (`IndexedDB → Drive`) |
| `src/services/categorizer/defaultRules.ts` | `KNOWN_CATEGORIES`, `DEFAULT_CATEGORY_RULES` | Categorias e dicionário inicial genérico (sem nomes pessoais) |
| `src/services/categorizer/categorizer.ts` | `matchesOwnNameTransfer`, `shouldIgnoreTransaction`, `detectInvestmentFlow`, `doesRuleMatch`, `applyCategorization`, `suggestMerchantPattern` | Cadeia de prioridade (`manual → legado → regra → fallback`), `investmentFlow` e `accountId` |
| `src/services/storage/indexedDb.ts` | `loadAllParsedFiles`, `saveParsedFile`, `replaceAllParsedFiles`, `loadLocalMeta`, `saveLocalMeta`, `saveGoalImageBlob`, `loadGoalImageBlob`, `deleteGoalImageBlob` | Cache offline `IndexedDB` v2 (com store `goalImages`, `portfolio` e `homePlan`) e fallback em memória |
| `src/services/drive/driveClient.ts` | `listPdfFilesInFolder`, `listStatementFilesInFolder`, `uploadFileToFolder`, `uploadPdfToFolder`, `findOrCreateSyncFolder`, `findOrCreateSubfolder`, `uploadImageToFolder`, `downloadFileBlob`, `trashDriveFile`, `findLegacySheetInFolder`, `exportSheetAsXlsx`, `readSyncStateFile`, `writeSyncStateFile` | Cliente REST v3 do Google Drive |
| `src/services/sync/syncOrchestrator.ts` | `syncDriveIncremental`, `uploadAndStorePdf`, `uploadAndStoreStatement`, `pushSyncStateToDrive`, `mergeManualOverrides`, `mergeGoals`, `mergePortfolioStates`, `mergeHomePlanStates`, `pruneOldGoalTombstones` | Sync incremental multi-contas (deduplicado por pasta + OFX/CSV + metas, carteira e casa própria com *tombstones*) |
| `src/state/SettingsContext.tsx` | `SettingsProvider`, `useSettings` | Preferências globais + CRUD de Contas & Cartões + alocação, tetos e `runwayTargetMonths` |
| `src/state/AuthContext.tsx` | `AuthProvider`, `useAuth` | Estado de autenticação (token em memória) + preview local só em `DEV` |
| `src/state/FinanceDataContext.tsx` | `FinanceDataProvider`, `useFinanceData`, `GoalUpsertInput`, `PortfolioAssetUpsertInput`, `HomeScenarioUpsertInput` | Estado global de extratos, regras, overrides, metas, carteira, casa própria, backup JSON seguro e sync Drive |
| `src/components/auth/LoginGate.tsx` / `.css` | `LoginGate` | Tela de acesso seguro com botão Google (contraste escuro `#090a0d` reforçado) |
| `src/components/layout/FloatingDock.tsx` / `.css` | `FloatingDock` | Barra flutuante de vidro (topo desktop, base mobile com menu `Mais`) |
| `src/components/layout/AppShell.tsx` | `AppShell` | Estrutura principal que envolve navegação + página ativa |
| `src/components/ui/CategorySelect.tsx` / `.css` | `CategorySelect`, `buildCategorySelectSections` | Seletor reutilizável Apple Liquid Glass agrupado por Grupo, busca rápida e bolinhas de cor exatas (Portal `document.body`) |
| `src/components/ui/HelpTip.tsx` / `.css` | `HelpTip` | Botão sutil de dúvida (`?`) com popover flutuante em vidro via Portal (`z-index: 320`), flip/clamp automático e suporte desktop/mobile |
| `src/components/ui/VersionHistoryModal.tsx` / `.css` | `VersionHistoryModal` | Tela flutuante Apple Liquid Glass com timeline vertical das versões e acordeão expansível |
| `src/features/summary/ConsumptionRootsChart.tsx` | `ConsumptionRootsChart` | Gráfico Chart.js de barras empilhadas (Raízes do Consumo 12 meses) |
| `src/features/summary/SummaryPage.tsx` / `.css` | `SummaryPage` | Dashboard Resumo (`Patrimônio Total`, atalho para Carteira e card discreto Casa Própria) |
| `src/features/reports/chartPlugins.ts` | `generateYearAxisLabels`, `createYearSeparatorPlugin` | Eixo secundário de anos e divisórias tracejadas Chart.js |
| `src/features/reports/CashFlowChart.tsx` | `CashFlowChart` | Gráfico misto de Receita/Gastos + linha de Saldo Consolidado |
| `src/features/reports/ProjectionChart.tsx` | `ProjectionChart` | Gráfico de projeção Holt-Winters com cone de confiança 95% |
| `src/features/reports/AllocationAndBudgetTab.tsx` / `.css` | `AllocationAndBudgetTab` | Aba Alocação & Orçamento (50/20/30, Tetos com impacto em metas e Capacidade dinâmica) |
| `src/features/reports/ReportsPage.tsx` / `.css` | `ReportsPage` | Página Relatórios com abas `Fluxo & Projeção` e `Alocação & Orçamento` |
| `src/features/compare/DivergentFlowChart.tsx` | `DivergentFlowChart` | Gráfico divergente Receita (+) vs Gastos (−) comparando A e B |
| `src/features/compare/ComparePage.tsx` / `.css` | `ComparePage` | Comparativo Período A vs B (+ Taxa de Aporte Real na poupança privada) |
| `src/features/installments/InstallmentsTimelineChart.tsx` | `InstallmentsTimelineChart` | Gráfico escalonado de parcelas futuras comprometidas |
| `src/features/installments/InstallmentsPage.tsx` / `.css` | `InstallmentsPage` | Controle de compras parceladas com filtro por cartão (`#inst-card-filter`) |
| `src/features/goals/GoalCoverImage.tsx` | `GoalCoverImage`, `GOAL_ICON_MAP` | Capa de meta com blob Drive/IndexedDB, link HTTPS com fallback ou ícone Lucide |
| `src/features/goals/GoalFormModal.tsx` | `GoalFormModal` | Modal Liquid Glass (portal `document.body`) com 4 modos sem dupla contagem (`Balde da Carteira`) |
| `src/features/goals/PortfolioAssetModal.tsx` | `PortfolioAssetModal` | Modal Liquid Glass (portal `document.body`) para criar/editar posições da carteira |
| `src/features/goals/PortfolioHistoryChart.tsx` | `PortfolioHistoryChart` | Gráfico Chart.js de evolução patrimonial (`Valor R$` ↔ `% vs CDI/IPCA`) |
| `src/features/goals/PortfolioTab.tsx` / `.css` | `PortfolioTab` | Aba **Carteira**: BCB CDI/IPCA, 4 KPIs, alerta vencimentos ≤90d, 3 baldes, Alvo vs Real, rebalanceamento, lote e CSV |
| `src/features/goals/HomeFinancingChart.tsx` | `HomeFinancingChart` | Gráfico Chart.js comparando SAC × PRICE × Amortização Extra (`Saldo` ↔ `Parcela`) |
| `src/features/goals/HomeRentVsBuyChart.tsx` | `HomeRentVsBuyChart` | Gráfico Chart.js de Patrimônio Líquido (Comprar × Alugar + Investir × Esperar) |
| `src/features/goals/HomeScenarioModal.tsx` | `HomeScenarioModal` | Modal Liquid Glass (portal `document.body`) para criar/editar cenários de imóvel |
| `src/features/goals/HomePlanTab.tsx` / `.css` | `HomePlanTab` | Aba **Casa Própria**: múltiplos cenários, 4 fases, SAC × PRICE + FGTS, Regra 30% e Alugar × Comprar |
| `src/features/goals/SimulatorsPanel.tsx` | `SimulatorsPanel` | Simulador de Viagem + Calculadora FIRE (pré-preenchida com total da Carteira) com criação direta de meta |
| `src/features/goals/GoalsPage.tsx` / `.css` | `GoalsPage` | **Patrimônio & Metas**: Runway (`Caixa + D+0`), 4 abas (`Objetivos`, `Carteira`, `Casa Própria`, `Simuladores`) |
| `src/features/data/FiscalXrayTab.tsx` | `FiscalXrayTab` | Aba Raio-X Fiscal (+ KPI de Poupança Privada separado de ignorados) |
| `src/features/data/AccountTablesTab.tsx` | `AccountTablesTab` | Aba Tabelas dinâmicas (seleção múltipla, Shift+clique, edição em lote com Desfazer e modal de detalhes) |
| `src/features/data/TransactionDetailModal.tsx` / `.css` | `TransactionDetailModal` | Modal Apple Liquid Glass (portal `document.body`) com destinatário, descrição bruta, `documentNumber`, regra e ações rápidas |
| `src/features/data/BackupTab.tsx` | `BackupTab` | Aba Backup JSON seguro (exportar/importar com contagem de Carteira e Casa Própria) |
| `src/features/data/DataPage.tsx` / `.css` | `DataPage` | Página Dados & Auditoria com 4 abas (`Raio-X`, `Tabelas`, `Auditoria`, `Backup JSON`) |
| `src/features/upload/UploadAndSyncPage.tsx` / `.css` | `UploadAndSyncPage` | Sync Drive multi-contas, dropzone PDF/OFX/CSV, Regras e Arquivos no Drive |
| `src/features/settings/AccountsManager.tsx` / `.css` | `AccountsManager` | CRUD de Contas & Cartões em Configurações com criação automática de pastas no Drive |
| `src/features/settings/CategoriesManager.tsx` / `.css` | `CategoriesManager` | CRUD em 2 níveis (Grupos → Categorias), 9 blocos de cor, sugestão de tom livre, regras inline e consolidação de aprendidas |
| `src/features/settings/SettingsPage.tsx` / `.css` | `SettingsPage` | 4 abas (`Geral & Aparência`, `Categorias & Regras`, `Contas & Cartões`, `Drive & Segurança`) |

## Testes & Automação

| Caminho | Cobertura |
| :--- | :--- |
| `src/test/setup.ts` | Setup `jest-dom` + mock de `matchMedia` |
| `src/test/schemas.test.ts` | Valida 10 schemas Draft 2020-12 e sincronismo de versão (`package.json`, `manifest`, `APP_VERSION`) |
| `src/test/glassTokens.test.ts` | Testa conversão presets ↔ slider e CSS vars (claro/escuro) |
| `src/test/settings.test.tsx` | Testa troca de tema, modo Fosco, privacidade, dia fiscal, persistência e navegação das 4 abas |
| `src/test/auth.test.tsx` | Testa allowlist de e-mail e tela `LoginGate` |
| `src/test/pdfParsers.test.ts` | Testa os 3 parsers com fixtures sintéticas, parcelas, virada de ano e estornos |
| `src/test/legacySheetParser.test.ts` | Testa normalização legado, parser `.xlsx` sintético (datas UTC) e merge sem sobreposição |
| `src/test/dashboardStats.test.ts` | Testa Saldo Real, Renda Disponível corrigida, Raízes 12m, Pareto 80/20, Clima Diário e escopo |
| `src/test/holtWinters.test.ts` | Testa recuperação sazonal aditiva `m=4`/`m=12`, pico de dezembro, IC 95% crescente e fallbacks |
| `src/test/reportStats.test.ts` | Testa filtro 12m, mensal/trimestral, fontes, carry-forward e continuidade da projeção |
| `src/test/compareStats.test.ts` | Testa virada de ano, A vs B mensal/trimestral/anual, % seguro e diferenças por categoria |
| `src/test/installmentStats.test.ts` | Testa agrupamento `XX/YY`, compras iguais simultâneas, quitação automática e liberações |
| `src/test/goalStats.test.ts` | Testa Runway (`lifestyle`/`essential`, quarentena e `sequence`), projeção composta, Viagem, FIRE e `mergeGoals` |
| `src/test/accountsAndBackup.test.ts` | Testa Contas & Cartões, `cardLast4` estrito, OFX/CSV, Backup JSON sanitizado, Raio-X e integração multi-contas |
| `src/test/allocationAndWealth.test.ts` | Testa `Invest Fácil` vs Aporte/Resgate, Regra 50/20/30, tetos −10%, capacidade dinâmica, zero dupla contagem, `contributionDelta` e backup |
| `src/test/portfolio.test.ts` | Testa carteira, rebalanceamento `all`/`long_term`, Runway D+0 + `portfolio_bucket`, `mergePortfolioStates`, BCB (cache/fallback), CSV e Backup JSON |
| `src/test/homePlan.test.ts` | Testa 4 fases em cascata, INCC/IPCA, SAC/PRICE + TR/seguros + amortização, Regra 30%, 3 estratégias, `mergeHomePlanStates` e Backup JSON |
| `src/test/categoriesAndMethods.test.ts` | Testa unicidade das 27 cores Claro/Escuro, sugestão HSL (incl. `lavender`), `paymentMethod`, fallback `Sem Categoria`, aprendizado privado, modo `Por Grupo` e Backup JSON |
| `src/test/categorySelect.test.tsx` | Testa `buildCategorySelectSections` (ordem, cores Claro/Escuro, sem fantasmas, busca sem acentos) e UI/Portal do `CategorySelect` |
| `src/test/txDetailsAndBulkEdit.test.tsx` | Testa `documentNumber`, `parserVersion`, `extractCounterparty`, `noAutoLearnPatterns`, `TransactionDetailModal` e edição em lote com `Shift+clique`/`Desfazer` |
| `src/test/versionHistoryAndHelp.test.tsx` | Testa `VersionHistoryModal`, `HelpTip`, bloco Sobre em `SettingsPage` e limpeza do `LoginGate` |
| `src/test/categorizer.test.ts` | Testa regras, prioridade, overrides manuais e detecção dinâmica do titular |
| `src/test/driveAndSync.test.ts` | Testa listagem `mimeType='application/pdf'` e merge por `updatedAt` |
| `.github/workflows/ci.yml` | Roda `typecheck`, `test:run` e `build` em todo Pull Request (Node 24) |
| `.github/workflows/deploy-pages.yml` | Publica automaticamente no GitHub Pages ao aprovar PR em `main` (Node 24) |
