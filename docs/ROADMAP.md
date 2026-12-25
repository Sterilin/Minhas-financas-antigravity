# Cronograma de Etapas e Versões (`v0.1.0` → `v1.0.0`)

Reconstrução completa de todas as páginas, funções e filtros complexos do protótipo *Minhas Finanças Pro*, somada ao envio de PDFs para o Drive, controle de parcelas e ajuste Liquid Glass.

- [x] **`v0.1.0` — Fundação, Kit IA/Schemas, Shell Liquid Glass & Login Google**
  - React + TypeScript + Vite + CSS modular puro (zero Tailwind)
  - `AGENTS.md`, `docs/CONTEXT.md`, `docs/INDEX.md`, `docs/VERSIONING.md`, `docs/GOOGLE_OAUTH_SETUP.md`, `schemas/*.schema.json` e Skill permanente
  - Apple Liquid Glass (Claro branco/gelo + Escuro preto Antigravity)
  - Controle estilo iPhone (presets `Fosco`, `Sutil`, `Equilibrado`, `Vidro Intenso` + slider `0–100%`)
  - Configurações completas de aparência, mês fiscal, padrões ignorados, custos fixos e pastas do Drive
  - Gate de Login Google OAuth (100% obrigatório em produção; preview local exclusivo em `DEV`)
  - CI + Deploy automático no GitHub Pages

- [x] **`v0.2.0` — Leitor de PDFs, Google Drive Bidirecional & Categorizador**
  - Leitura das 3 pastas do Google Drive via OAuth
  - Tela **Enviar PDF** (celular/PC escolhe PDF + banco/cartão → lê na hora e salva na pasta certa do Drive)
  - Web Worker para ler PDFs nativos (`Bradesco`, `Santander Conta`, `Cartão Santander`) sem travar a interface
  - Motor de categorização automática por palavras-chave (editável) + regras de itens ignorados
  - Cache offline local + arquivo privado de sincronização no seu próprio Drive

- [x] **`v0.3.0` — Resumo (Dashboard Completo) & Histórico Legado 2019–2025**
  - Saldo Real consolidado (Bradesco + Santander), Fatura do Mês, Receita Prevista, Custo Fixo Médio e Renda Disponível (fórmula corrigida)
  - Gráfico *Raízes do Consumo* (últimos 12 meses por categoria com Chart.js)
  - *Poda de Despesas* (Pareto 80/20 comparando com média móvel de 3 meses, com alternância `Somente Cartão` vs `Cartão + Conta`)
  - *Clima Diário* (Heatmap interativo colorido pela categoria dominante do dia) + *Últimas Transações do Mês*
  - Cópia privada da planilha legado (`Historico-Legado-2019-2025`) na pasta de backup do Drive, mesclada sem sobreposição com os PDFs de 2026

- [x] **`v0.4.0` — Relatórios, Filtros Avançados & Projeção Holt-Winters Real**
  - Todos os filtros do protótipo: `12 Meses`, `Todos`, multi-ano, `Mensal` / `Trimestral`, Fonte (`Todos`, `Somente Conta`, `Somente Fatura`) e botões individuais de cada mês/trimestre
  - Acumulados do período (Receita, Gastos, Poupança %, Saldo no Fim do Período)
  - Gráfico *Fluxo de Caixa Detalhado* com separadores visuais de ano
  - Projeção estatística **Holt-Winters Aditivo** (`ETS(A,A,A)` / `ETS(A,Ad,A)`) real com otimização em grade, slider de horizonte, cenários Base, Otimista e Conservador (95% confiança) e painel de diagnóstico

- [x] **`v0.5.0` — Comparativo & Controle de Parcelas**
  - Comparativo Período A vs B (`Mensal`, `Trimestral`, `Anual`), fonte (`Todos`, `Conta`, `Fatura`), chave `Auto Sinc.`, slider de diferença temporal, inversão `A ↔ B`, gráfico divergente, evolução de saldo, badges de variação % (seguros para saldo negativo) e diferenças por categoria
  - Nova página **Parcelas** alimentada automaticamente pela coluna `Parcela` (`XX/YY`) das faturas do Cartão Santander e histórico legado, com agrupamento inteligente, saldo restante, projeção escalonada de liberações e auditoria dos lançamentos por fatura

- [x] **`v0.6.0` — Metas & Saúde Financeira**
  - Cobertura de Emergência (*Runway*) sempre visível com alternância `Padrão de Vida (6m)` ↔ `Essencial (Custos Fixos)` e barra de saúde (`Crítico`, `Em construção`, `Saudável 6m`, `Excelente 12m+`)
  - Objetivos editáveis sincronizados em `minhas-financas-sync.json` com merge seguro (`updatedAt` + `deletedAt`), fotos privadas comprimidas em `Imagens das Metas/` no Drive + cache offline `IndexedDB`, aporte rápido inline, rendimento `% a.a.` e vínculo opcional ao Saldo Real
  - Simulador interativo de Viagem e Calculadora FIRE (pré-preenchida com dados reais) com criação direta de meta

- [x] **`v0.7.0` — Dados, Auditoria, Contas/Cartões & Polimento Final**
  - Sistema extensível de **Contas & Cartões** em Configurações (`account.schema.json`): Conta Corrente, Cartão de Crédito e Poupança/Investimento, pasta própria ou compartilhada (`cardLast4`), importador genérico **OFX/CSV** e arquivamento sem perda de histórico
  - Adaptação dinâmica de todas as telas (Resumo, Relatórios, Comparativo, Parcelas com filtro por cartão, Metas/Runway e Auditoria)
  - Nova página **Dados & Auditoria**: *Raio-X do Mês Fiscal*, tabelas dinâmicas por conta/cartão com busca e edição inline, Auditoria contra saldos oficiais e **Backup JSON Seguro** (espelho sanitizado de `minhas-financas-sync.json`, sem tokens, sem `allowedEmail` sobrescrito e sem extratos brutos)
  - Code-splitting (`React.lazy` + `manualChunks`), anonimização 100% dos testes e revisão de acessibilidade

- [ ] **`v1.0.0` — Lançamento Oficial (declarado por você)**
  - Apenas quando você validar todas as telas com seus PDFs reais no PC e no celular.
