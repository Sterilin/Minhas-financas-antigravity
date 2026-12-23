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
| `.agents/skills/minhas-financas-workflow/SKILL.md` | Skill reutilizável do fluxo iterativo | `manifest.schema.json` |

## Schemas JSON (`schemas/`)

| Arquivo | Define | Versão atual |
| :--- | :--- | :--- |
| `schemas/manifest.schema.json` | Manifesto mestre, versão atual (`0.1.1`) e lista de checkpoints | `0.1.1` |
| `schemas/transaction.schema.json` | Transação normalizada (bancos, cartão, mês fiscal, parcela) | `0.1.0` |
| `schemas/settings.schema.json` | Preferências (tema, Liquid Glass, fiscal, Drive, regras) | `0.1.0` |
| `schemas/category-rule.schema.json` | Regra de categorização automática por palavra-chave | `0.1.0` |
| `schemas/goal.schema.json` | Objetivo financeiro e cálculo de aportes | `0.1.0` |
| `schemas/module-registry.schema.json` | Registro das 8 páginas/módulos do app e status de entrega | `0.1.0` |

## Código-Fonte (`src/`)

| Caminho | Exports principais | Papel |
| :--- | :--- | :--- |
| `src/main.tsx` | (entry point) | Inicializa React, CSS modular e renderiza `App` |
| `src/vite-env.d.ts` | `ImportMetaEnv` | Tipagem do Vite para imports CSS e variáveis `VITE_*` |
| `src/App.tsx` | `App` | Liga `SettingsProvider`, `AuthProvider`, `LoginGate` e `AppShell` |
| `src/types/schemas.ts` | `ThemeMode`, `GlassPreset`, `UserSettings`, `Transaction`, `CategoryRule`, `FinancialGoal`, `ModuleId`, `ModuleDefinition`, `AuthUser`, `AuthStatus` | Contratos TypeScript espelhando `schemas/*.schema.json` |
| `src/config/appConfig.ts` | `APP_VERSION`, `GOOGLE_CLIENT_ID`, `ALLOWED_EMAIL`, `IS_DEV_PREVIEW_ALLOWED`, `DEFAULT_DRIVE_FOLDERS`, `DEFAULT_IGNORE_PATTERNS`, `DEFAULT_FIXED_COST_CATEGORIES`, `DEFAULT_SETTINGS` | Configuração central e padrões migrados do protótipo |
| `src/config/moduleRegistry.ts` | `MODULE_REGISTRY`, `ROADMAP_MILESTONES`, `getModuleDefinition` | Fonte única das 8 telas, versões planejadas e checklists |
| `src/styles/reset.css` | — | Reset acessível, `tabular-nums`, foco visível, `reduced-motion` |
| `src/styles/tokens.css` | CSS Custom Properties | Temas Claro (branco) / Escuro (preto Antigravity), tokens Liquid Glass e cores financeiras |
| `src/styles/glass.css` | `.glass-surface`, `.glass-card`, `.glass-dock`, `.glass-pill`, `.glass-button`, `.glass-input`, `.glass-badge` | Primitivos visuais Apple Liquid Glass |
| `src/styles/layout.css` | `.app-shell`, `.page-container`, `.kpi-grid` | Canvas ambiente, espaçamentos e responsividade desktop/mobile |
| `src/services/theme/glassTokens.ts` | `presetToIntensity`, `intensityToPreset`, `computeGlassStyleVars`, `formatFiscalPeriodLabel` | Cálculo puro dos tokens do vidro e rótulo do período fiscal |
| `src/services/auth/googleAuth.ts` | `isEmailAllowed`, `UnauthorizedEmailError`, `requestGoogleAuth`, `revokeGoogleToken` | Integração real com Google Identity Services OAuth 2.0 |
| `src/state/SettingsContext.tsx` | `SettingsProvider`, `useSettings` | Estado global + persistência `localStorage` + aplicação de tokens no DOM |
| `src/state/AuthContext.tsx` | `AuthProvider`, `useAuth` | Estado de autenticação (token em memória) + preview local só em `DEV` |
| `src/components/auth/LoginGate.tsx` | `LoginGate` | Tela de acesso seguro com botão Google e aviso de acesso não autorizado |
| `src/components/auth/LoginGate.css` | — | Estilo Liquid Glass da tela de login |
| `src/components/layout/FloatingDock.tsx` | `FloatingDock` | Barra flutuante de vidro (topo desktop, base mobile com menu `Mais`) |
| `src/components/layout/FloatingDock.css` | — | Estilo responsivo da barra flutuante |
| `src/components/layout/AppShell.tsx` | `AppShell` | Estrutura principal que envolve navegação + página ativa |
| `src/features/summary/SummaryFoundationPage.tsx` | `SummaryFoundationPage` | Blueprint `v0.1.0` do Resumo com KPIs vazios + mapa de evolução |
| `src/features/summary/SummaryFoundationPage.css` | — | Layout da página inicial |
| `src/features/settings/SettingsPage.tsx` | `SettingsPage` | Tema, controle Liquid Glass (presets + slider + preview), regras fiscais e Drive |
| `src/features/settings/SettingsPage.css` | — | Estilo dos cards de configurações e slider |
| `src/features/planned/PlannedModulePage.tsx` | `PlannedModulePage` | Card-blueprint minimalista para módulos previstos de `v0.2.0` a `v0.7.0` |
| `src/features/planned/PlannedModulePage.css` | — | Estilo dos blueprints de módulos futuros |

## Testes & Automação

| Caminho | Cobertura |
| :--- | :--- |
| `src/test/setup.ts` | Setup `jest-dom` + mock de `matchMedia` |
| `src/test/schemas.test.ts` | Valida JSON Draft 2020-12 e sincronismo de versão (`package.json` = `manifest.schema.json`) |
| `src/test/glassTokens.test.ts` | Testa conversão presets ↔ slider e CSS vars (claro/escuro) |
| `src/test/settings.test.tsx` | Testa troca de tema, modo Fosco, privacidade, dia fiscal e persistência |
| `src/test/auth.test.tsx` | Testa allowlist de e-mail e tela `LoginGate` |
| `.github/workflows/ci.yml` | Roda `typecheck`, `test:run` e `build` em todo Pull Request |
| `.github/workflows/deploy-pages.yml` | Publica automaticamente no GitHub Pages ao aprovar PR em `main` |
