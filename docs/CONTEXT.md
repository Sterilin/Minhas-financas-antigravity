# Contexto Arquitetural — Minhas Finanças Pro

## Visão Geral
Reconstrução do zero do protótipo *Minhas Finanças Pro* (`Sterilin/minhas-financas`), mantendo todas as funcionalidades e filtros complexos, mas com:
- Arquitetura modular em **React + TypeScript + Vite + CSS puro modular**.
- **Zero backend / zero planilha pública**: 100% frontend com **Login Google OAuth 2.0** travado no e-mail do proprietário.
- Leitura e envio bidirecional de PDFs diretamente nas pastas do **Google Drive** do usuário (computador e celular).
- Visual **Apple Liquid Glass** minimalista com tema **Claro (branco/gelo)** e **Escuro (preto profundo estilo Antigravity)**, além de controle estilo iPhone para alternar entre vidro intenso e modo fosco.

## Decisões de Dados & Google Drive
- O app **não** usa Google Sheets público.
- Os PDFs originais ficam nas 3 pastas privadas do Google Drive do usuário:
  - **Banco Bradesco:** `1hjBt6u1lI8TiZzrzW0xyk4c0baBriYVo`
  - **Banco Santander (Conta):** `1pONsRhK4UJki2_byyAC-TCisNrU4agkp`
  - **Cartão Santander:** `1kMku59oSYSKKb1Bolh0XkbLLOArazn_s`
- **Formatos reais verificados nos PDFs (sem senha, texto nativo):**
  - `Bradesco Celular`: colunas `Data | Histórico | Docto. | Crédito (R$) | Débito (R$) | Saldo (R$)`.
  - `Santander Extrato Consolidado Inteligente`: movimentação de conta corrente em `Data | Descrição | Nº Documento | Movimento (R$) | Saldo (R$)`.
  - `Santander Fatura Elite Mastercard`: inclui seção `Parcelamentos` com coluna `Parcela` (ex.: `02/03`) e seção `Despesas` por cartão.
- Preferências, regras de categorização, padrões ignorados e metas serão sincronizados em um arquivo JSON privado no próprio Google Drive (a partir da `v0.2.0`), com cache local no navegador (`IndexedDB` / `localStorage`).
- **Open Finance Brasil:** conexão direta exige licença de instituição financeira do Banco Central. Caso no futuro o usuário queira automatizar via Pluggy Passport (gratuito pessoal), será necessário adicionar um backend fechado para proteger o `Client Secret` — decisão adiada para manter `100% frontend` sem servidor agora.

## Regras de Negócio Herdadas e Aprimoradas
- **Mês Fiscal Configurável:** padrão dia **16 do mês anterior até dia 15 do mês atual** (editável entre `1` e `28` em Configurações).
- **Padrões Ignorados:** transferências entre contas próprias, pagamentos de fatura e aplicações/resgates não inflam receitas nem despesas.
- **Categorização Automática:** como os PDFs não trazem categorias, a `v0.2.0` introduz motor de regras por palavras-chave com ajuste manual por transação.
- **Escopo do Pareto & Heatmap:** configurável entre `Somente Cartão` (fiel ao protótipo antigo) e `Cartão + Conta` (visão ampliada).
- **Projeção Futura (`v0.4.0`):** modelo estatístico **Holt-Winters Aditivo** real com intervalo de confiança e cenários Base, Otimista e Conservador.

## Sistema de Design (Apple Liquid Glass)
- **Claro:** fundo branco/gelo (`#f5f6f8`), texto `#0b0d12`, vidro branco translúcido com borda especular.
- **Escuro:** preto profundo Antigravity (`#090a0d`), **zero roxo/violeta**, vidro grafite translúcido com reflexo sutil prateado.
- **Cores Semânticas:** usadas exclusivamente em valores financeiros, indicadores e gráficos:
  - Receita: verde esmeralda (`--color-income`)
  - Despesa: vermelho rosado (`--color-expense`)
  - Saldo / destaque principal: azul Apple (`--color-balance`)
- **Controle Liquid Glass (iPhone):** slider `0%` (`Fosco` — opaco e sem blur) até `100%` (`Vidro Intenso` — blur `28px`, saturação `195%`).
- **Navegação:** barra flutuante de vidro no topo (desktop) e dock flutuante na base com menu `Mais` (celular).

## Segurança
- Repositório público apenas com código-fonte (GitHub Pages).
- Access Token do Google mantido **somente em memória** (nunca salvo em `localStorage`).
- Dupla trava: Google Consent Screen em modo `Testing` só com o e-mail do usuário + allowlist `VITE_ALLOWED_EMAIL` validada após o login.
- Em produção (`!import.meta.env.DEV`), não existe nenhum bypass de login.
