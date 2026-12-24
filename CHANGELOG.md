# Changelog — Minhas Finanças Pro

Todas as mudanças notáveis deste projeto são registradas neste arquivo.
O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o versionamento segue [SemVer](https://semver.org/lang/pt-BR/) (veja `docs/VERSIONING.md`).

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
