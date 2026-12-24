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
    label: 'Metas',
    shortLabel: 'Metas',
    plannedVersion: 'v0.6.0',
    status: 'active',
    schema: 'schemas/goal.schema.json',
    description:
      'Cobertura de emergência (Runway), objetivos editáveis com fotos privadas no Drive (sem planilha), Simulador de Viagem e Calculadora FIRE.',
    features: [
      'Runway de Emergência (Padrão de Vida 6m ou Essencial Custos Fixos)',
      'Objetivos sincronizados no Drive com fotos privadas, rendimento % a.a. e vínculo opcional ao Saldo Real',
      'Aporte rápido inline e filtro por prioridade (Alta, Média e Baixa)',
      'Simulador de Viagem e Calculadora FIRE com criação direta de meta',
    ],
  },
  {
    id: 'data',
    label: 'Dados',
    shortLabel: 'Dados',
    plannedVersion: 'v0.7.0',
    status: 'planned',
    schema: 'schemas/transaction.schema.json',
    description:
      'Auditoria transparente do mês fiscal (Raio-X) e tabelas completas de todos os extratos com busca e categorização rápida.',
    features: [
      'Raio-X do mês fiscal separando Receitas e Gastos contabilizados',
      'Tabelas completas para Bradesco, Santander Conta e Fatura Santander',
      'Busca instantânea e filtros por categoria, período e status ignorado',
      'Edição rápida de categoria na própria linha',
      'Exportação e importação de backup JSON',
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
      'Tema claro/escuro, controle Apple Liquid Glass (estilo iPhone), privacidade, mês fiscal, padrões ignorados e pastas do Drive.',
    features: [
      'Alternância Claro (branco), Escuro (preto Antigravity) ou Sistema',
      'Presets e slider contínuo Liquid Glass / Fosco com prévia ao vivo',
      'Dia de início do mês fiscal configurável (1 a 28)',
      'Edição de Custos Fixos, Padrões Ignorados e IDs do Google Drive',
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
    title: 'Dados & Auditoria',
    summary: 'Raio-X fiscal, tabelas completas com busca, edição inline e backup JSON.',
    targetModule: 'data',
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
