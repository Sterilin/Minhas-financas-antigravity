export type ReleaseChangeKind = 'new' | 'improved' | 'fixed';

export interface ReleaseChangeItem {
  kind: ReleaseChangeKind;
  text: string;
}

export interface ReleaseNoteEntry {
  version: string;
  date: string; // YYYY-MM-DD
  title: string;
  summary: string;
  changes: ReleaseChangeItem[];
}

export const RELEASE_CHANGE_LABELS: Record<ReleaseChangeKind, string> = {
  new: 'Novidade',
  improved: 'Melhoria',
  fixed: 'Correção',
};

export const RELEASE_NOTES: ReleaseNoteEntry[] = [
  {
    version: '0.13.2',
    date: '2026-12-30',
    title: 'Mais Privacidade na Tela de Login',
    summary:
      'O rodapé da tela de acesso agora exibe apenas a versão atual do aplicativo, sem expor o e-mail da conta autorizada.',
    changes: [
      {
        kind: 'improved',
        text: 'Substituído o item Conta autorizada (e o endereço de e-mail) por Versão e o número atual na tela de login.',
      },
      {
        kind: 'improved',
        text: 'A proteção de acesso por conta Google autorizada continua ativa normalmente nos bastidores.',
      },
    ],
  },
  {
    version: '0.13.1',
    date: '2026-12-30',
    title: 'Categorização Mais Precisa e Proteção contra Erros de Regra',
    summary:
      'Aplicamos as lições das suas revisões manuais para limpar assinaturas de estabelecimentos, evitar que intermediários e saques contaminem futuros lançamentos e proteger a criação de regras.',
    changes: [
      {
        kind: 'fixed',
        text: 'Bloqueio definitivo contra a criação ou aplicação de regras apontando para "Sem Categoria", tanto ao memorizar rapidamente pela tabela quanto na janela de detalhes.',
      },
      {
        kind: 'improved',
        text: 'Leitura mais inteligente de nomes em Pix, TED, débito e cartões, além do reconhecimento de transferências próprias mesmo quando um nome do meio não aparece no perfil Google.',
      },
      {
        kind: 'improved',
        text: 'Aprendizado automático agora vale apenas para despesas e ignora intermediários genéricos e saques em espécie, evitando classificações erradas em compras futuras.',
      },
      {
        kind: 'new',
        text: 'Botão "Sempre ignorar este padrão" na janela de detalhes para lançamentos já ignorados, facilitando manter futuras transferências repetidas fora dos totais.',
      },
      {
        kind: 'improved',
        text: 'Ampliação do dicionário genérico brasileiro com rendimentos bancários, transporte por aplicativo, pedágios, companhias aéreas e bilheterias.',
      },
    ],
  },
  {
    version: '0.13.0',
    date: '2026-12-29',
    title: 'Detalhes da Transação, Edição em Lote e Releitura Automática',
    summary:
      'Clique em qualquer lançamento para ver todos os dados da operação, selecione várias linhas para categorizar de uma vez com opção de desfazer e mantenha o cache sempre atualizado ao sincronizar.',
    changes: [
      {
        kind: 'new',
        text: 'Janela de detalhes ao clicar em qualquer linha da aba Tabelas, destacando destinatário/remetente, descrição completa, número do documento, saldo após lançamento, arquivo de origem, regra aplicada e ações rápidas.',
      },
      {
        kind: 'new',
        text: 'Seleção múltipla com caixas de seleção, "Selecionar todas visíveis" e Shift + clique para intervalos, acompanhada de barra flutuante para aplicar categoria ou ignorar/restaurar em lote com botão Desfazer.',
      },
      {
        kind: 'new',
        text: 'Lista "Não aprender automaticamente" em Configurações → Categorias & Regras para impedir que edições manuais em contatos de múltiplas categorias se espalhem para outros lançamentos.',
      },
      {
        kind: 'improved',
        text: 'Releitura automática dos extratos quando o leitor é atualizado: basta clicar em Sincronizar para atualizar transferências próprias e números de documento sem precisar reprocessar manualmente.',
      },
    ],
  },
  {
    version: '0.12.0',
    date: '2026-12-29',
    title: 'Histórico de Versões e Interface Mais Limpa',
    summary:
      'Nova janela flutuante com o histórico completo de atualizações, ajuda contextual discreta ao lado dos títulos e revisão geral de textos em todas as telas.',
    changes: [
      {
        kind: 'new',
        text: 'Botão de histórico de versões na barra superior e na aba Drive & Segurança em Configurações, abrindo uma linha do tempo flutuante.',
      },
      {
        kind: 'new',
        text: 'Botões sutis de dúvida (?) com explicações rápidas ao lado dos conceitos e gráficos que merecem contexto extra.',
      },
      {
        kind: 'improved',
        text: 'Visual mais minimalista do Login até Configurações, sem marcações de versão soltas nem parágrafos longos nos cabeçalhos.',
      },
      {
        kind: 'improved',
        text: 'Nomes simplificados para Extratos, Importar Extratos e Backup, com parâmetros estatísticos de projeção recolhidos em Detalhes técnicos.',
      },
    ],
  },
  {
    version: '0.11.2',
    date: '2026-12-29',
    title: 'Precisão na Leitura e Classificação',
    summary:
      'Leitura mais fiel de extratos bancários e ampliação do dicionário automático para reduzir falsos positivos.',
    changes: [
      {
        kind: 'fixed',
        text: 'Identificação de transferências entre contas próprias corrigida na leitura de extratos Bradesco Celular.',
      },
      {
        kind: 'fixed',
        text: 'Palavras curtas agora respeitam a palavra inteira para evitar classificações equivocadas, e compras em marketplaces têm prioridade correta.',
      },
      {
        kind: 'improved',
        text: 'Mais marcas e serviços brasileiros reconhecidos automaticamente na categorização inicial.',
      },
    ],
  },
  {
    version: '0.11.1',
    date: '2026-12-29',
    title: 'Seletor de Categorias com Busca e Cores',
    summary:
      'Escolha categorias mais rápido com menu agrupado, busca sem acentos e cores exatas ao lado de cada nome.',
    changes: [
      {
        kind: 'new',
        text: 'Novo seletor visual agrupado por grupo com busca rápida, bolinhas coloridas e navegação por teclado em tabelas e Configurações.',
      },
      {
        kind: 'fixed',
        text: 'Categorias renomeadas ou excluídas não reaparecem mais como opções duplicadas no seletor manual.',
      },
    ],
  },
  {
    version: '0.11.0',
    date: '2026-12-28',
    title: 'Grupos de Categorias, Cores Únicas e Métodos de Pagamento',
    summary:
      'Separação definitiva entre o que você comprou e como pagou, com organização em dois níveis e cores individuais.',
    changes: [
      {
        kind: 'new',
        text: 'Identificação automática do método de pagamento (Cartão, Pix, TED/DOC, Débito/Conta ou Outro) com etiquetas discretas e filtros.',
      },
      {
        kind: 'new',
        text: 'Hierarquia de Grupos e Categorias com 9 blocos de cor, sugestão automática de tons inéditos e visão alternável Por Categoria ou Por Grupo.',
      },
      {
        kind: 'new',
        text: 'Nova aba Categorias & Regras em Configurações com aprendizado automático privado e consolidação de regras sugeridas.',
      },
    ],
  },
  {
    version: '0.10.0',
    date: '2026-12-27',
    title: 'Planejamento da Casa Própria',
    summary:
      'Compare cenários de imóvel pronto ou na planta, acompanhe fases de acumulação e simule financiamento completo.',
    changes: [
      {
        kind: 'new',
        text: 'Nova aba Casa Própria com até 5 cenários lado a lado, correção por IPCA ou INCC e acompanhamento de 4 fases (Entrada, Documentação, Reserva e Reforma).',
      },
      {
        kind: 'new',
        text: 'Simulador SAC e PRICE com FGTS, amortizações extras e verificação automática da regra dos 30% da renda somando parcelas ativas do cartão.',
      },
      {
        kind: 'new',
        text: 'Comparativo patrimonial entre Comprar agora, Alugar e investir a diferença ou Esperar por uma entrada maior, além de atalho discreto no Resumo.',
      },
    ],
  },
  {
    version: '0.9.0',
    date: '2026-12-27',
    title: 'Carteira Diversificada e Consolidada',
    summary:
      'Acompanhe seus investimentos por classe e prazo, compare com CDI e IPCA e rebalanceie novos aportes sem sugerir vendas.',
    changes: [
      {
        kind: 'new',
        text: 'Nova aba Carteira com 7 classes de ativos, 3 baldes de prazo, liquidez, alertas de vencimento próximo e importação/exportação em CSV.',
      },
      {
        kind: 'new',
        text: 'Snapshots mensais comparados ao CDI e IPCA do Banco Central, atualização rápida em lote e modo de rebalanceamento por novos aportes.',
      },
      {
        kind: 'improved',
        text: 'Patrimônio Total integrado ao Resumo, reserva de emergência considerando apenas liquidez D+0 e objetivos vinculados diretamente aos baldes da carteira.',
      },
    ],
  },
  {
    version: '0.8.0',
    date: '2026-12-25',
    title: 'Alocação Mensal e Poupança Privada',
    summary:
      'Diferencie aplicações automáticas de aportes intencionais e acompanhe metas, orçamento e capacidade de poupança sem dupla contagem.',
    changes: [
      {
        kind: 'new',
        text: 'Separação entre aplicações automáticas da conta corrente e aportes/resgates intencionais em investimentos privados.',
      },
      {
        kind: 'new',
        text: 'Regra de alocação 50/20/30 editável, tetos de orçamento com impacto em meses na meta e cálculo da capacidade real de aporte.',
      },
      {
        kind: 'improved',
        text: 'Comparativo de Taxa de Aporte Real entre períodos e barra global de alocação do patrimônio em Metas.',
      },
    ],
  },
  {
    version: '0.7.0',
    date: '2026-12-25',
    title: 'Multi-Contas, Cartões, Dados e Backup',
    summary:
      'Cadastre múltiplas contas e cartões, importe extratos OFX e CSV e audite seus números com transparência.',
    changes: [
      {
        kind: 'new',
        text: 'Cadastro flexível de contas correntes, investimentos e múltiplos cartões, com criação automática de pastas no Google Drive.',
      },
      {
        kind: 'new',
        text: 'Suporte a extratos universais OFX e CSV além de PDFs nativos.',
      },
      {
        kind: 'new',
        text: 'Nova área Dados com Raio-X Fiscal, Tabelas por conta/cartão, Auditoria e exportação/importação de Backup seguro.',
      },
    ],
  },
  {
    version: '0.6.0',
    date: '2026-12-24',
    title: 'Metas, Reserva e Simuladores',
    summary:
      'Monitore sua cobertura de emergência, organize objetivos com fotos privadas e simule viagens e independência financeira.',
    changes: [
      {
        kind: 'new',
        text: 'Indicador de Runway alternando entre Padrão de Vida e Essencial (Custos Fixos), com status visual de segurança.',
      },
      {
        kind: 'new',
        text: 'Objetivos financeiros sincronizados com fotos privadas no Google Drive, aporte rápido inline, prazos e rendimento composto opcional.',
      },
      {
        kind: 'new',
        text: 'Simulador de Viagem e Calculadora FIRE com criação direta de metas a partir dos resultados.',
      },
    ],
  },
  {
    version: '0.5.1',
    date: '2026-12-24',
    title: 'Auditoria e Proteção de Valores',
    summary:
      'Valores suspeitos ficam em quarentena para revisão e o cálculo de saldos segue fielmente a ordem real do extrato.',
    changes: [
      {
        kind: 'fixed',
        text: 'Datas interpretadas incorretamente como valores monetários passaram a ser detectadas e isoladas fora dos totais.',
      },
      {
        kind: 'fixed',
        text: 'Apenas transferências entre contas do próprio titular são ignoradas; Pix e TED de terceiros continuam contabilizados.',
      },
      {
        kind: 'new',
        text: 'Nova aba Auditoria para revisar valores suspeitos e conferir saldos calculados contra os saldos oficiais dos extratos.',
      },
    ],
  },
  {
    version: '0.5.0',
    date: '2026-12-24',
    title: 'Comparativo de Períodos e Parcelas',
    summary:
      'Compare meses, trimestres ou anos lado a lado e acompanhe a quitação escalonada das compras parceladas no cartão.',
    changes: [
      {
        kind: 'new',
        text: 'Nova tela Comparativo com Período A vs B, sincronização automática de distância, gráfico divergente e variações percentuais.',
      },
      {
        kind: 'new',
        text: 'Nova tela Parcelas com agrupamento automático de compras parceladas, projeção mensal decrescente e detalhamento por fatura.',
      },
    ],
  },
  {
    version: '0.4.0',
    date: '2026-12-24',
    title: 'Relatórios e Projeção Financeira',
    summary:
      'Analise múltiplos anos com filtros detalhados e projete seu saldo futuro com cenários e faixa de confiança.',
    changes: [
      {
        kind: 'new',
        text: 'Filtros multi-ano em Relatórios com visão Mensal ou Trimestral, escolha de fonte e gráfico de fluxo de caixa consolidado.',
      },
      {
        kind: 'new',
        text: 'Projeção sazonal automática com cenários Base, Otimista e Conservador e horizonte ajustável.',
      },
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-23',
    title: 'Dashboard Resumo e Histórico Unificado',
    summary:
      'Visão completa do mês com saldo consolidado, consumo em 12 meses, Pareto 80/20 e mapa diário interativo.',
    changes: [
      {
        kind: 'new',
        text: 'Painel Resumo com Saldo Real consolidado, Fatura do Mês, Receita Prevista, Custo Fixo Médio e Renda Disponível.',
      },
      {
        kind: 'new',
        text: 'Gráficos de Raízes do Consumo (12 meses), Poda de Despesas (Pareto 80/20), Clima Diário interativo e Últimas Transações.',
      },
      {
        kind: 'new',
        text: 'Importação unificada da planilha de histórico anterior no Google Drive sem sobrepor os extratos mais recentes.',
      },
    ],
  },
  {
    version: '0.2.0',
    date: '2026-12-23',
    title: 'Leitura de PDFs e Sincronização com Drive',
    summary:
      'Envie extratos bancários e faturas em PDF com conferência automática e mantenha seus dados sincronizados entre dispositivos.',
    changes: [
      {
        kind: 'new',
        text: 'Leitores nativos para extratos Bradesco, Santander Conta e Cartão Santander com conferência automática de totais.',
      },
      {
        kind: 'new',
        text: 'Sincronização incremental com Google Drive e envio múltiplo de PDFs com prévia e detecção de duplicidade.',
      },
      {
        kind: 'new',
        text: 'Regras editáveis de categorização automática e escolha de contabilização do cartão por mês da fatura ou data da compra.',
      },
    ],
  },
  {
    version: '0.1.1',
    date: '2026-12-23',
    title: 'Estabilidade na Publicação',
    summary:
      'Aprimoramentos na rotina automática de publicação e na validação das configurações de acesso.',
    changes: [
      {
        kind: 'improved',
        text: 'Ambiente de publicação atualizado com verificação automática das configurações do login Google.',
      },
      {
        kind: 'improved',
        text: 'Validação reforçada para manter o número de versão sempre alinhado em todo o aplicativo.',
      },
    ],
  },
  {
    version: '0.1.0',
    date: '2026-12-23',
    title: 'Fundação do Minhas Finanças Pro',
    summary:
      'Primeira versão com visual minimalista em vidro, tema claro e escuro, configurações iniciais e acesso privado.',
    changes: [
      {
        kind: 'new',
        text: 'Interface minimalista com temas Claro e Escuro, controle de intensidade do vidro e modo de privacidade para ocultar valores.',
      },
      {
        kind: 'new',
        text: 'Acesso protegido por conta Google autorizada e navegação adaptada para computador e celular.',
      },
      {
        kind: 'new',
        text: 'Configurações iniciais de mês fiscal, categorias fixas e pastas privadas do Google Drive.',
      },
    ],
  },
];
