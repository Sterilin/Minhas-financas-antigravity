---
name: wealth-and-home-planning
description: >-
  Guides design, schemas, and analytics for financial allocation, private
  savings, consolidated diversified investment portfolios, and home-buying
  planning in Minhas Finanças Pro. Use when the user asks to plan or build
  allocation rules, investment tracking, portfolio rebalancing, compound
  housing goals, or financing vs rent simulators.
---

# Wealth, Portfolio & Home Planning — Minhas Finanças Pro

Use esta skill sempre que implementar ou revisar funcionalidades de **alocação financeira**, **poupança privada**, **carteira diversificada/consolidada** ou **planejamento de casa própria** no repositório `Sterilin/Minhas-financas-antigravity`.

## 1. Separação entre Aporte, Gasto e Liquidez
- **Aporte ≠ Gasto:** movimentações para poupança privada ou corretora (`aplicacao`, `invest`, `resgate`) nunca devem inflar despesas nem desaparecer das métricas sem rastreio. Sempre calcule a **Taxa de Aporte Real** (quanto saiu do fluxo mensal para patrimônio líquido) separando-a de dinheiro apenas parado em conta corrente.
- **Camadas de Liquidez e Prazo:** classifique o patrimônio em 3 baldes claros antes de sugerir qualquer alocação:
  1. **Reserva de Emergência (D+0):** liquidez imediata e risco mínimo, dimensionada pelo *Runway*.
  2. **Objetivos de Médio Prazo (ex.: Entrada da Casa Própria):** ativos de baixa volatilidade casados com a data alvo.
  3. **Carteira Diversificada de Longo Prazo / FIRE:** crescimento real acima da inflação com tolerância a oscilação.

## 2. Zero Dupla Contagem em Metas
- Nunca vincule 100% do `Saldo Real` (`trackRealBalance`) a mais de uma meta simultaneamente (ex.: Reserva de Emergência + Entrada da Casa Própria).
- Evolua vínculos patrimoniais para **alocação explícita** (conta/balde ou valor/percentual dedicado), garantindo que a soma alocada nunca ultrapasse o patrimônio líquido real disponível e que o excedente acima do *Runway* seja visível.
- Ao projetar prazos de múltiplas metas, confronte a soma dos aportes mensais com a **Capacidade Mensal Real de Aporte** (sobra mensal + parcelas futuras liberadas em `installmentStats.ts`).

## 3. Carteira Diversificada por Posições/Snapshots
- Corretoras raramente fornecem `balanceAfter` diário em PDFs de extrato. Quando modelar `schemas/portfolio.schema.json`, separe claramente:
  - **Aportes e Resgates** (fluxo vindo do caixa do usuário)
  - **Valorização / Marcação a Mercado** (ganho/perda patrimonial)
- Suporte metas de alocação por classe (Liquidez, Renda Fixa Pós, IPCA+, Prefixado, FIIs, Ações, ETFs/Exterior) e **rebalanceamento por novos aportes** (priorizar comprar o que está abaixo do alvo antes de sugerir venda).
- Permita comparar o desempenho consolidado contra referenciais simples editáveis (CDI e IPCA).

## 4. Regras para Planejamento da Casa Própria
- **Meta composta em fases/baldes:** separe *Entrada*, *ITBI + Escritura + Registro (~4%–5%)*, *Reforma/Mobília* e *Reserva Pós-Compra* (nunca reduza o custo total apenas ao valor do imóvel).
- **Inflação imobiliária:** permita aplicar reajuste anual (INCC ou IPCA) ao alvo durante o período de acumulação.
- **Simulador de financiamento:** ofereça comparativo **SAC × PRICE**, uso de **FGTS**, **amortização extraordinária** reduzindo prazo (ou parcela) e aviso da **regra dos 30%** de comprometimento da renda somada às parcelas ativas do cartão (`installmentStats.ts`).
- **Comparativo estratégico:** sempre permitir comparar *Comprar financiado agora* × *Juntar entrada maior* × *Alugar + Investir a diferença*.

## 5. Privacidade & Validação
- **100% privado no Drive:** posições de carteira, contratos, simulações imobiliárias e metas compostas ficam exclusivamente no `minhas-financas-sync.json` (ou arquivo privado equivalente na pasta de backup do Google Drive).
- **Zero dados pessoais no repositório público:** nunca versionar CPF, número de conta de corretora, endereço do imóvel, contratos ou notas privadas em testes, fixtures ou exemplos.
- Ao alterar schemas ou motores financeiros, valide com `schemas.test.ts` e crie testes unitários cobrindo fórmulas financeiras (SAC, PRICE, amortização, rebalanceamento e ausência de dupla contagem).
