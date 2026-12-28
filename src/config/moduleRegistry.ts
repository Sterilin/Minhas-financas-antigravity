import type { ModuleDefinition, ModuleId } from '@/types/schemas';

export const MODULE_REGISTRY: ModuleDefinition[] = [
  {
    id: 'summary',
    label: 'Resumo',
    shortLabel: 'Resumo',
    plannedVersion: 'v0.3.0',
    status: 'active',
    schema: 'schemas/transaction.schema.json',
    description:
      'Visão principal da sua saúde financeira no mês fiscal atual, consolidando saldos, fatura aberta, Pareto 80/20 e mapa de calor diário.',
    features: [
      'Saldo Real consolidado (Bradesco + Santander Conta)',
      'Fatura Aberta, Receita Prevista, Custo Fixo Médio e Renda Disponível',
      'Gráfico Raízes do Consumo (últimas 12 faturas por categoria)',
      'Poda de Despesas (Pareto 80/20 comparando com média móvel e escopo Cartão/Tudo)',
      'Clima Diário (Heatmap colorido pela categoria dominante do dia)',
    ],
  },
  {
    id: 'upload',
    label: 'Enviar PDF',
    shortLabel: 'PDFs',
    plannedVersion: 'v0.2.0',
    status: 'active',
    schema: 'schemas/transaction.schema.json',
    description:
      'Envie extratos direto do celular ou computador: o site identifica o banco, lê todas as transações em segundo plano e salva o PDF na pasta correta do seu Google Drive.',
    features: [
      'Seleção simples de banco/cartão (Bradesco, Santander Conta ou Cartão Santander)',
      'Upload direto para a pasta correta no seu Google Drive',
      'Leitura em Web Worker (não trava a tela) dos PDFs nativos sem senha',
      'Detecção automática de duplicidade e prévia antes de confirmar',
      'Sincronização de regras de categoria em arquivo privado no seu Drive',
    ],
  },
  {
    id: 'reports',
    label: 'Relatórios',
    shortLabel: 'Relat.',
    plannedVersion: 'v0.4.0',
    status: 'active',
    schema: 'schemas/transaction.schema.json',
    description:
      'Todos os filtros avançados do protótipo antigo combinados com projeção estatística Holt-Winters Aditivo real.',
    features: [
      'Filtros: 12 Meses, Todos, multi-ano, Mensal/Trimestral e Fonte (Todos/Conta/Fatura)',
      'Seleção individual de cada mês ou trimestre dentro de cada ano',
      'Acumulados do período (Receita, Gastos, Poupança % e Saldo)',
      'Gráfico de Fluxo de Caixa Detalhado com linhas divisórias de ano',
      'Projeção Holt-Winters Aditivo real com intervalo de confiança (95%) e cenários Base/Otimista/Conservador',
    ],
  },
  {
    id: 'compare',
    label: 'Comparativo',
    shortLabel: 'Comp.',
    plannedVersion: 'v0.5.0',
    status: 'active',
    schema: 'schemas/transaction.schema.json',
    description:
      'Compare qualquer Período A contra Período B com sincronização automática e controle visual da diferença de tempo.',
    features: [
      'Modos Mensal, Trimestral e Anual',
      'Chave Auto Sinc. e slider de diferença temporal',
      'Gráfico divergente de Receitas vs Gastos',
      'Barras comparativas de Evolução do Saldo',
      'Resumo percentual e absoluto de variação (Receita, Gastos e Saldo)',
    ],
  },
  {
    id: 'installments',
    label: 'Parcelas',
    shortLabel: 'Parc.',
    plannedVersion: 'v0.5.0',
    status: 'active',
    schema: 'schemas/transaction.schema.json',
    description:
      'Acompanhamento automático de compras parceladas extraídas da coluna Parcela (ex.: 02/03) da fatura do Cartão Santander.',
    features: [
      'Agrupamento automático de parcelas em andamento',
      'Total comprometido nos próximos meses',
      'Barra de progresso de cada compra (pagas vs restantes)',
      'Previsão de quando cada parcela libera o orçamento',
    ],
  },
  {
    id: 'goals',
    label: 'Patrimônio & Metas',
    shortLabel: 'Metas',
    plannedVersion: 'v0.6.0',
    status: 'active',
    schema: 'schemas/goal.schema.json',
    description:
      'Runway com liquidez D+0, Carteira Diversificada, Planejamento da Casa Própria (4 fases, SAC × PRICE, FGTS, Alugar × Comprar), Objetivos e Simuladores.',
    features: [
      'Runway de Emergência (Caixa + D+0 da Carteira) com piso rápido 3m/6m/9m/12m',
      'Carteira Diversificada com 7 classes, 3 baldes, BCB CDI/IPCA, Alvo vs Real e rebalanceamento por aportes',
      'Casa Própria: múltiplos cenários (Pronto/IPCA ou Planta/INCC), 4 fases, SAC × PRICE + FGTS e Alugar × Comprar × Esperar',
      'Objetivos sem dupla contagem com fotos privadas no Drive, Simulador de Viagem e FIRE',
    ],
  },
  {
    id: 'data',
    label: 'Dados',
    shortLabel: 'Dados',
    plannedVersion: 'v0.7.0',
    status: 'active',
    schema: 'schemas/transaction.schema.json',
    description:
      'Raio-X do mês fiscal, tabelas por conta/cartão com busca e edição rápida, auditoria contra extratos oficiais e backup JSON seguro.',
    features: [
      'Raio-X do mês fiscal (Receitas, Gastos, Aportes/Resgates da poupança privada e ignorados)',
      'Tabelas dinâmicas por conta/cartão com busca, edição inline, memorizar regra e marcação Aporte/Resgate',
      'Auditoria de valores suspeitos e conferência saldo calculado × saldo oficial',
      'Exportação e importação sanitizada de backup JSON (espelho de minhas-financas-sync.json)',
    ],
  },
  {
    id: 'settings',
    label: 'Configurações',
    shortLabel: 'Ajustes',
    plannedVersion: 'v0.1.0',
    status: 'active',
    schema: 'schemas/settings.schema.json',
    description:
      'Configurações em 4 abas: Geral & Aparência (Liquid Glass), Categorias & Regras (grupos com cores únicas e aprendizado privado), Contas & Cartões e Drive & Segurança.',
    features: [
      'Alternância Claro (branco), Escuro (preto Antigravity) ou Sistema + Liquid Glass / Fosco',
      'Grupos de categorias (9 blocos de cor) com cor única sugerida automaticamente e CRUD inline de palavras-chave',
      'Consolidação de regras aprendidas do histórico/edições + Aportes/Resgates e Padrões Ignorados',
      'Cadastro extensível de Contas & Cartões (PDF, OFX/CSV e pastas do Drive)',
    ],
  },
];

export interface RoadmapMilestone {
  version: string;
  title: string;
  summary: string;
  targetModule: ModuleId;
  state: 'done' | 'next' | 'upcoming';
}

export const ROADMAP_MILESTONES: RoadmapMilestone[] = [
  {
    version: 'v0.1.0',
    title: 'Fundação & Liquid Glass',
    summary: 'Arquitetura React/TS, Schemas para IA, Configurações, Liquid Glass e Gate Google OAuth.',
    targetModule: 'settings',
    state: 'done',
  },
  {
    version: 'v0.2.0',
    title: 'PDFs, Drive & Categorizador',
    summary: 'Envio direto de PDFs para o Drive, leitura automática e regras de categoria.',
    targetModule: 'upload',
    state: 'done',
  },
  {
    version: 'v0.3.0',
    title: 'Resumo Completo',
    summary: 'KPIs reais, Raízes do Consumo (12 faturas), Pareto 80/20 e Clima Diário.',
    targetModule: 'summary',
    state: 'done',
  },
  {
    version: 'v0.4.0',
    title: 'Relatórios & Projeção',
    summary: 'Filtros avançados multi-ano e modelo Holt-Winters Aditivo com intervalo 95%.',
    targetModule: 'reports',
    state: 'done',
  },
  {
    version: 'v0.5.0',
    title: 'Comparativo & Parcelas',
    summary: 'Período A vs B com Auto-Sinc/slider + controle automático de parcelamentos.',
    targetModule: 'compare',
    state: 'done',
  },
  {
    version: 'v0.6.0',
    title: 'Metas & Simuladores',
    summary: 'Runway de emergência, objetivos com fotos privadas no Drive, Simulador de Viagem e FIRE.',
    targetModule: 'goals',
    state: 'done',
  },
  {
    version: 'v0.7.0',
    title: 'Dados, Contas & Auditoria',
    summary: 'Multi-contas/cartões (OFX/CSV), Raio-X fiscal, tabelas inline, Auditoria e Backup JSON seguro.',
    targetModule: 'data',
    state: 'done',
  },
  {
    version: 'v0.8.0',
    title: 'Alocação & Poupança Privada',
    summary: 'Aporte Real vs Invest Fácil, Regra 50/20/30, Tetos com impacto em metas e Capacidade dinâmica.',
    targetModule: 'reports',
    state: 'done',
  },
  {
    version: 'v0.9.0',
    title: 'Carteira Diversificada',
    summary: 'Posições e classes de ativos privadas no Drive, BCB CDI/IPCA, Alvo vs Real e rebalanceamento por novos aportes.',
    targetModule: 'goals',
    state: 'done',
  },
  {
    version: 'v0.10.0',
    title: 'Planejamento Casa Própria',
    summary: 'Meta composta em 4 fases (Entrada, ITBI/Registro, Reserva Pós-Compra, Reforma), INCC/IPCA, SAC × PRICE + FGTS e Alugar × Comprar × Esperar.',
    targetModule: 'goals',
    state: 'done',
  },
  {
    version: 'v0.11.0',
    title: 'Categorias, Grupos & Métodos',
    summary: 'Separação categoria × método de pagamento (Cartão/Pix/TED-DOC/Débito), aprendizado privado, 9 blocos de cor com cores únicas, modo Por Grupo em Raízes/Pareto/Comparativo e Configurações em 4 abas.',
    targetModule: 'settings',
    state: 'done',
  },
  {
    version: 'v1.0.0',
    title: 'Lançamento Oficial',
    summary: 'Declarado por você após validar todas as telas com extratos reais no PC e celular.',
    targetModule: 'summary',
    state: 'next',
  },
];

export function getModuleDefinition(id: ModuleId): ModuleDefinition {
  const found = MODULE_REGISTRY.find((item) => item.id === id);
  if (!found) {
    throw new Error(`Módulo não registrado: ${id}`);
  }
  return found;
}
