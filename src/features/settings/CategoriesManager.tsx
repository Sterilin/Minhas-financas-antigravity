import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { CategorySelect } from '@/components/ui/CategorySelect';
import { HelpTip } from '@/components/ui/HelpTip';
import {
  COLOR_FAMILIES,
  COLOR_FAMILY_ORDER,
  UNGROUPED_GROUP_ID,
  UNGROUPED_GROUP_LABEL,
  deriveDarkCounterpart,
  ensureCategoryDefinitions,
  ensureCategoryGroups,
  findDuplicateColorOwner,
  getCategoryColor,
  normalizeHex,
  suggestNextColorForFamily,
} from '@/services/analytics/categoryColors';
import {
  doesRuleMatch,
  extractLearnableRules,
  normalizeText,
} from '@/services/categorizer/categorizer';
import { useFinanceData } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';
import type {
  CategoryDefinition,
  CategoryGroup,
  CategoryRule,
  ColorFamilyId,
} from '@/types/schemas';
import './CategoriesManager.css';

interface GroupFormState {
  id: string | null; // null = novo grupo
  name: string;
  colorFamily: ColorFamilyId;
}

interface NewCategoryFormState {
  name: string;
  groupId: string; // '' = sem grupo
  color: string;
  darkColor: string;
  isFixed: boolean;
  isEssential: boolean;
}

export function CategoriesManager() {
  const {
    settings,
    resolvedTheme,
    saveCategoryGroup,
    deleteCategoryGroup,
    saveCategoryDefinition,
    addFixedCostCategory,
    removeFixedCostCategory,
    addEssentialCategory,
    removeEssentialCategory,
    addIgnorePattern,
    removeIgnorePattern,
    addNoAutoLearnPattern,
    removeNoAutoLearnPattern,
    addInvestmentContributionPattern,
    removeInvestmentContributionPattern,
    addInvestmentRedemptionPattern,
    removeInvestmentRedemptionPattern,
    resetCategoriesToDefaults,
  } = useSettings();

  const {
    rawTransactions,
    transactions,
    categoryRules,
    manualOverrides,
    addCategoryRule,
    updateCategoryRule,
    bulkAddCategoryRules,
    toggleCategoryRule,
    deleteCategoryRule,
    resetCategoryRules,
    renameCategoryEverywhere,
    deleteCategoryEverywhere,
  } = useFinanceData();

  const groups = useMemo(() => ensureCategoryGroups(settings), [settings]);
  const definitions = useMemo(() => ensureCategoryDefinitions(settings), [settings]);

  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  // Formulário de Grupo
  const [groupForm, setGroupForm] = useState<GroupFormState | null>(null);
  const [deletingGroupId, setDeletingGroupId] = useState<string | null>(null);
  const [deleteGroupTarget, setDeleteGroupTarget] = useState<string>('');

  // Formulário de Nova Categoria
  const [newCatForm, setNewCatForm] = useState<NewCategoryFormState | null>(null);

  // Painel de regras aprendidas
  const [showLearnedPanel, setShowLearnedPanel] = useState(false);
  const [selectedLearnedPatterns, setSelectedLearnedPatterns] = useState<Set<string>>(
    () => new Set(),
  );

  // Estados inline por categoria
  const [colorPickerCat, setColorPickerCat] = useState<string | null>(null);
  const [pickerFamilyTab, setPickerFamilyTab] = useState<ColorFamilyId>('mint');
  const [expandedRulesCat, setExpandedRulesCat] = useState<string | null>(null);
  const [renamingCat, setRenamingCat] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deletingCat, setDeletingCat] = useState<string | null>(null);
  const [deleteReplacement, setDeleteReplacement] = useState('Sem Categoria');

  // Nova regra inline dentro de categoria expandida
  const [newRulePattern, setNewRulePattern] = useState('');
  const [newRuleMatchType, setNewRuleMatchType] = useState<CategoryRule['matchType']>('contains');
  const [newRulePriority, setNewRulePriority] = useState(85);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editRulePattern, setEditRulePattern] = useState('');
  const [editRuleMatchType, setEditRuleMatchType] = useState<CategoryRule['matchType']>('contains');
  const [editRulePriority, setEditRulePriority] = useState(85);

  // Chips avançados (recolhível)
  const [newIgnore, setNewIgnore] = useState('');
  const [newNoAutoLearn, setNewNoAutoLearn] = useState('');
  const [newContribPat, setNewContribPat] = useState('');
  const [newRedempPat, setNewRedempPat] = useState('');

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3200);
  };

  const usedLightHexes = useMemo(
    () => definitions.map((d) => normalizeHex(d.color)).filter(Boolean),
    [definitions],
  );
  const usedDarkHexes = useMemo(
    () => definitions.map((d) => normalizeHex(d.darkColor ?? deriveDarkCounterpart(d.color))).filter(Boolean),
    [definitions],
  );

  const learnableRules = useMemo(
    () =>
      extractLearnableRules(
        rawTransactions,
        categoryRules,
        manualOverrides,
        settings.noAutoLearnPatterns,
      ),
    [rawTransactions, categoryRules, manualOverrides, settings.noAutoLearnPatterns],
  );

  const fixedSet = useMemo(
    () => new Set(settings.fixedCostCategories.map((c) => c.trim().toLowerCase())),
    [settings.fixedCostCategories],
  );
  const essentialSet = useMemo(
    () => new Set((settings.essentialCategories ?? []).map((c) => c.trim().toLowerCase())),
    [settings.essentialCategories],
  );

  const rulesByCategory = useMemo(() => {
    const map = new Map<string, CategoryRule[]>();
    for (const r of categoryRules) {
      const key = r.category.trim().toLowerCase();
      const list = map.get(key) ?? [];
      list.push(r);
      map.set(key, list);
    }
    return map;
  }, [categoryRules]);

  const normalizedQuery = normalizeText(search);

  const groupBuckets = useMemo(() => {
    const buckets: Array<{ group: CategoryGroup | null; categories: CategoryDefinition[] }> = [];

    for (const grp of groups) {
      const cats = definitions.filter((d) => d.groupId === grp.id);
      const filteredCats = normalizedQuery
        ? cats.filter((d) => {
            if (normalizeText(grp.name).includes(normalizedQuery)) return true;
            if (normalizeText(d.name).includes(normalizedQuery)) return true;
            const catRules = rulesByCategory.get(d.name.trim().toLowerCase()) ?? [];
            return catRules.some((r) => normalizeText(r.pattern).includes(normalizedQuery));
          })
        : cats;
      if (!normalizedQuery || filteredCats.length > 0 || normalizeText(grp.name).includes(normalizedQuery)) {
        buckets.push({ group: grp, categories: filteredCats });
      }
    }

    const validGroupIds = new Set(groups.map((g) => g.id));
    const ungroupedCats = definitions.filter((d) => !d.groupId || !validGroupIds.has(d.groupId));
    const filteredUngrouped = normalizedQuery
      ? ungroupedCats.filter((d) => {
          if (normalizeText(d.name).includes(normalizedQuery)) return true;
          const catRules = rulesByCategory.get(d.name.trim().toLowerCase()) ?? [];
          return catRules.some((r) => normalizeText(r.pattern).includes(normalizedQuery));
        })
      : ungroupedCats;

    if (filteredUngrouped.length > 0 || (!normalizedQuery && ungroupedCats.length > 0)) {
      buckets.push({ group: null, categories: filteredUngrouped });
    }

    return buckets;
  }, [groups, definitions, normalizedQuery, rulesByCategory]);

  const openNewCategoryForm = (presetGroupId = groups[0]?.id ?? '') => {
    const grp = groups.find((g) => g.id === presetGroupId);
    const fam: ColorFamilyId = grp?.colorFamily ?? 'mist';
    const suggested = suggestNextColorForFamily(fam, usedLightHexes, usedDarkHexes);
    setNewCatForm({
      name: '',
      groupId: presetGroupId,
      color: suggested.color,
      darkColor: suggested.darkColor,
      isFixed: false,
      isEssential: false,
    });
    setGroupForm(null);
  };

  const handleNewCatGroupChange = (nextGroupId: string) => {
    setNewCatForm((prev) => {
      if (!prev) return null;
      const grp = groups.find((g) => g.id === nextGroupId);
      const fam: ColorFamilyId = grp?.colorFamily ?? 'mist';
      const suggested = suggestNextColorForFamily(fam, usedLightHexes, usedDarkHexes);
      return {
        ...prev,
        groupId: nextGroupId,
        color: suggested.color,
        darkColor: suggested.darkColor,
      };
    });
  };

  const handleSubmitNewCategory = (e: FormEvent) => {
    e.preventDefault();
    if (!newCatForm) return;
    const cleanName = newCatForm.name.trim();
    if (!cleanName) return;
    const alreadyExists = definitions.some(
      (d) => d.name.trim().toLowerCase() === cleanName.toLowerCase(),
    );
    if (alreadyExists) {
      flashNotice(`A categoria "${cleanName}" já existe.`);
      return;
    }

    saveCategoryDefinition({
      name: cleanName,
      groupId: newCatForm.groupId || undefined,
      color: newCatForm.color,
      darkColor: newCatForm.darkColor || deriveDarkCounterpart(newCatForm.color),
    });
    if (newCatForm.isFixed) addFixedCostCategory(cleanName);
    if (newCatForm.isEssential) addEssentialCategory(cleanName);
    setNewCatForm(null);
    flashNotice(`Categoria "${cleanName}" criada com cor exclusiva!`);
  };

  const handleSubmitGroup = (e: FormEvent) => {
    e.preventDefault();
    if (!groupForm) return;
    const cleanName = groupForm.name.trim();
    if (!cleanName) return;
    const id =
      groupForm.id ??
      `grp_${cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .slice(0, 20)}_${Date.now().toString(36).slice(-4)}`;
    saveCategoryGroup({
      id,
      name: cleanName,
      colorFamily: groupForm.colorFamily,
      order:
        groupForm.id
          ? (groups.find((g) => g.id === groupForm.id)?.order ?? groups.length)
          : groups.length,
    });
    setGroupForm(null);
    flashNotice(groupForm.id ? `Grupo "${cleanName}" atualizado.` : `Grupo "${cleanName}" criado.`);
  };

  const handleConfirmDeleteGroup = (groupId: string) => {
    deleteCategoryGroup(groupId, deleteGroupTarget || undefined);
    setDeletingGroupId(null);
    setDeleteGroupTarget('');
    flashNotice('Grupo excluído e categorias realocadas com segurança.');
  };

  const handleToggleLearnedPanel = () => {
    if (!showLearnedPanel) {
      setSelectedLearnedPatterns(new Set(learnableRules.map((c) => c.pattern)));
    }
    setShowLearnedPanel((prev) => !prev);
  };

  const handleSaveSelectedLearned = () => {
    const picked = learnableRules
      .filter((c) => selectedLearnedPatterns.has(c.pattern))
      .map((c) => ({
        pattern: c.pattern,
        matchType: 'contains' as const,
        category: c.category,
        priority: 82,
        enabled: true,
      }));
    if (picked.length === 0) return;
    const added = bulkAddCategoryRules(picked);
    setShowLearnedPanel(false);
    setSelectedLearnedPatterns(new Set());
    flashNotice(`${added} regra(s) aprendida(s) consolidada(s) no seu perfil!`);
  };

  const handleOpenColorPicker = (cat: CategoryDefinition) => {
    if (colorPickerCat === cat.name) {
      setColorPickerCat(null);
      return;
    }
    const grp = groups.find((g) => g.id === cat.groupId);
    setPickerFamilyTab(grp?.colorFamily ?? 'mist');
    setColorPickerCat(cat.name);
  };

  const handleAssignColor = (cat: CategoryDefinition, lightHex: string, darkHex?: string) => {
    const normLight = normalizeHex(lightHex);
    if (!normLight) return;
    const normDark = normalizeHex(darkHex ?? '') || deriveDarkCounterpart(normLight);
    saveCategoryDefinition({
      ...cat,
      color: normLight,
      darkColor: normDark,
    });
  };

  const handleSuggestNextColorForCat = (cat: CategoryDefinition, familyId?: ColorFamilyId) => {
    const grp = groups.find((g) => g.id === cat.groupId);
    const fam = familyId ?? grp?.colorFamily ?? 'mist';
    const otherLight = definitions
      .filter((d) => d.name.trim().toLowerCase() !== cat.name.trim().toLowerCase())
      .map((d) => d.color);
    const otherDark = definitions
      .filter((d) => d.name.trim().toLowerCase() !== cat.name.trim().toLowerCase())
      .map((d) => d.darkColor ?? deriveDarkCounterpart(d.color));
    const suggested = suggestNextColorForFamily(fam, otherLight, otherDark);
    handleAssignColor(cat, suggested.color, suggested.darkColor);
  };

  const handleAddInlineRule = (e: FormEvent, categoryName: string) => {
    e.preventDefault();
    if (!newRulePattern.trim()) return;
    addCategoryRule({
      pattern: newRulePattern.trim(),
      matchType: newRuleMatchType,
      category: categoryName,
      priority: Math.min(999, Math.max(0, Number(newRulePriority) || 85)),
      enabled: true,
    });
    setNewRulePattern('');
    flashNotice(`Palavra-chave adicionada em "${categoryName}".`);
  };

  const newInlinePreviewCount = useMemo(() => {
    if (!newRulePattern.trim() || !expandedRulesCat) return 0;
    const temp: CategoryRule = {
      id: 'preview',
      pattern: newRulePattern.trim(),
      matchType: newRuleMatchType,
      category: expandedRulesCat,
      priority: newRulePriority,
      enabled: true,
    };
    return transactions.filter((tx) => doesRuleMatch(tx.description, temp)).length;
  }, [transactions, newRulePattern, newRuleMatchType, newRulePriority, expandedRulesCat]);

  const handleSaveRename = (oldName: string) => {
    const trimmed = renameValue.trim();
    if (!trimmed || trimmed.toLowerCase() === oldName.toLowerCase()) {
      setRenamingCat(null);
      return;
    }
    renameCategoryEverywhere(oldName, trimmed);
    if (expandedRulesCat === oldName) setExpandedRulesCat(trimmed);
    setRenamingCat(null);
    flashNotice(`"${oldName}" renomeada para "${trimmed}" em regras e ajustes.`);
  };

  const handleConfirmDeleteCategory = (catName: string) => {
    deleteCategoryEverywhere(catName, deleteReplacement || 'Sem Categoria');
    setDeletingCat(null);
    flashNotice(`"${catName}" removida (itens movidos para "${deleteReplacement || 'Sem Categoria'}").`);
  };

  const renderDuplicateWarning = (
    hex: string,
    excludeName: string,
    onApplySuggested: () => void,
  ) => {
    const owner = findDuplicateColorOwner(hex, excludeName, definitions, 'light');
    if (!owner) return null;
    return (
      <div className="dup-color-warning" role="status">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <AlertTriangle size={14} />
          Esta cor já é usada por <strong>{owner}</strong>.
        </span>
        <button
          type="button"
          className="glass-button"
          style={{ padding: '4px 9px', fontSize: '0.72rem' }}
          onClick={onApplySuggested}
        >
          Sugerir tom livre
        </button>
      </div>
    );
  };

  return (
    <div className="cat-mgr">
      {/* Toolbar principal */}
      <div className="glass-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
          <div>
            <h2 className="section-heading title-with-help">
              <span>Categorias, Grupos &amp; Regras</span>
              <HelpTip label="Categorias e Regras">
                Cada categoria tem uma cor única dentro do bloco de cor do seu grupo. Ao criar uma
                nova categoria, o próximo tom livre é sugerido automaticamente.
              </HelpTip>
            </h2>
          </div>
          {notice && (
            <span className="glass-pill glass-pill-income" role="status">
              <Check size={13} />
              <span>{notice}</span>
            </span>
          )}
        </div>

        <div className="cat-mgr-toolbar">
          <div className="cat-mgr-search-wrap">
            <Search size={15} className="cat-mgr-search-icon" />
            <input
              id="cat-mgr-search"
              type="search"
              className="glass-input cat-mgr-search-input"
              placeholder="Buscar grupo, categoria ou palavra-chave..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="cat-mgr-toolbar-actions">
            {learnableRules.length > 0 && (
              <button
                id="btn-open-learned-rules"
                type="button"
                className="glass-button"
                aria-expanded={showLearnedPanel}
                onClick={handleToggleLearnedPanel}
              >
                <Sparkles size={14} style={{ color: 'var(--color-balance)' }} />
                <span>Consolidar aprendidas ({learnableRules.length})</span>
              </button>
            )}
            <button
              id="btn-new-category-group"
              type="button"
              className="glass-button"
              onClick={() => {
                setGroupForm({ id: null, name: '', colorFamily: 'lavender' });
                setNewCatForm(null);
              }}
            >
              <Plus size={14} />
              <span>Novo Grupo</span>
            </button>
            <button
              id="btn-new-category"
              type="button"
              className="glass-button-primary"
              onClick={() => openNewCategoryForm(groups[0]?.id ?? '')}
            >
              <Plus size={14} />
              <span>Nova Categoria</span>
            </button>
          </div>
        </div>

        {/* Painel expansível: Consolidar regras aprendidas */}
        {showLearnedPanel && learnableRules.length > 0 && (
          <div id="learned-rules-panel" className="cat-mgr-form-card">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div>
                <h3 className="section-heading title-with-help" style={{ fontSize: '0.92rem' }}>
                  <span>Regras aprendidas do seu histórico/edições</span>
                  <HelpTip label="Regras aprendidas">
                    Estabelecimentos classificados anteriormente que ainda não têm regra fixa salva
                    no seu Drive.
                  </HelpTip>
                </h3>
              </div>
              <button
                type="button"
                className="glass-icon-btn"
                aria-label="Fechar painel de aprendidas"
                onClick={() => setShowLearnedPanel(false)}
              >
                <X size={15} />
              </button>
            </div>

            <div className="learned-list">
              {learnableRules.map((cand) => {
                const checked = selectedLearnedPatterns.has(cand.pattern);
                return (
                  <div key={cand.pattern} className="learned-row">
                    <label className="learned-check-label">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setSelectedLearnedPatterns((prev) => {
                            const next = new Set(prev);
                            if (next.has(cand.pattern)) next.delete(cand.pattern);
                            else next.add(cand.pattern);
                            return next;
                          });
                        }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>
                          &ldquo;{cand.pattern}&rdquo; → {cand.category}
                        </div>
                        <div className="section-caption">
                          {cand.matchCount} lançamento(s) · Ex.: {cand.sampleDescription}
                        </div>
                      </div>
                    </label>
                    <span className="glass-pill">
                      <span
                        className="cat-group-dot"
                        style={{
                          width: 7,
                          height: 7,
                          backgroundColor: getCategoryColor(cand.category, resolvedTheme, definitions),
                        }}
                      />
                      {cand.category}
                    </span>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="glass-button"
                onClick={() => setShowLearnedPanel(false)}
              >
                Cancelar
              </button>
              <button
                id="btn-save-learned-rules"
                type="button"
                className="glass-button-primary"
                disabled={selectedLearnedPatterns.size === 0}
                onClick={handleSaveSelectedLearned}
              >
                <Check size={14} />
                <span>Salvar {selectedLearnedPatterns.size} como regras</span>
              </button>
            </div>
          </div>
        )}

        {/* Formulário inline: Criar / Editar Grupo */}
        {groupForm && (
          <form className="cat-mgr-form-card" onSubmit={handleSubmitGroup}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="section-heading" style={{ fontSize: '0.92rem' }}>
                {groupForm.id ? 'Editar Grupo' : 'Novo Grupo de Categorias'}
              </h3>
              <button
                type="button"
                className="glass-icon-btn"
                aria-label="Fechar formulário de grupo"
                onClick={() => setGroupForm(null)}
              >
                <X size={15} />
              </button>
            </div>

            <label className="settings-field">
              <span className="settings-label">Nome do Grupo</span>
              <input
                id="input-group-name"
                type="text"
                className="glass-input"
                placeholder="Ex.: Pets, Viagens, Projetos..."
                value={groupForm.name}
                onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
                required
              />
            </label>

            <div className="settings-field">
              <span className="settings-label">Bloco de cor</span>
              <div className="color-family-grid" role="group" aria-label="Escolha o bloco de cor">
                {COLOR_FAMILY_ORDER.map((fid) => {
                  const fam = COLOR_FAMILIES[fid];
                  const swatches = resolvedTheme === 'dark' ? fam.swatchesDark : fam.swatchesLight;
                  return (
                    <button
                      key={fid}
                      type="button"
                      className="color-family-btn"
                      aria-pressed={groupForm.colorFamily === fid}
                      onClick={() => setGroupForm({ ...groupForm, colorFamily: fid })}
                    >
                      <span className="color-family-label">{fam.label}</span>
                      <span className="color-family-strip" aria-hidden="true">
                        {swatches.slice(0, 6).map((hex) => (
                          <span
                            key={hex}
                            className="color-family-chip"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="glass-button" onClick={() => setGroupForm(null)}>
                Cancelar
              </button>
              <button id="btn-save-group" type="submit" className="glass-button-primary">
                <Check size={14} />
                <span>{groupForm.id ? 'Salvar Grupo' : 'Criar Grupo'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Formulário inline: Nova Categoria com sugestão automática */}
        {newCatForm && (() => {
          const grp = groups.find((g) => g.id === newCatForm.groupId);
          const fam = COLOR_FAMILIES[grp?.colorFamily ?? 'mist'];
          const usedLightSet = new Set(usedLightHexes);
          return (
            <form id="new-category-form" className="cat-mgr-form-card" onSubmit={handleSubmitNewCategory}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 className="section-heading" style={{ fontSize: '0.92rem' }}>
                  Nova Categoria
                </h3>
                <button
                  type="button"
                  className="glass-icon-btn"
                  aria-label="Fechar formulário de categoria"
                  onClick={() => setNewCatForm(null)}
                >
                  <X size={15} />
                </button>
              </div>

              <div className="cat-mgr-form-grid">
                <label className="settings-field">
                  <span className="settings-label">Nome da Categoria</span>
                  <input
                    id="input-new-category-name"
                    type="text"
                    className="glass-input"
                    placeholder="Ex.: Pet Shop, Cafeteria, Uber..."
                    value={newCatForm.name}
                    onChange={(e) => setNewCatForm({ ...newCatForm, name: e.target.value })}
                    required
                  />
                </label>

                <label className="settings-field">
                  <span className="settings-label">Grupo</span>
                  <select
                    id="select-new-category-group"
                    className="glass-input"
                    value={newCatForm.groupId}
                    onChange={(e) => handleNewCatGroupChange(e.target.value)}
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({COLOR_FAMILIES[g.colorFamily].label})
                      </option>
                    ))}
                    <option value="">{UNGROUPED_GROUP_LABEL}</option>
                  </select>
                </label>
              </div>

              <div className="settings-field">
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span className="settings-label">
                    Cor da categoria · Bloco {fam.label}
                  </span>
                  <button
                    id="btn-suggest-new-cat-color"
                    type="button"
                    className="glass-button"
                    style={{ padding: '4px 10px', fontSize: '0.73rem' }}
                    onClick={() => {
                      const next = suggestNextColorForFamily(fam.id, usedLightHexes, usedDarkHexes);
                      setNewCatForm((prev) =>
                        prev ? { ...prev, color: next.color, darkColor: next.darkColor } : null,
                      );
                    }}
                  >
                    <Sparkles size={13} />
                    <span>Próximo tom livre</span>
                  </button>
                </div>

                <div className="swatch-picker-row">
                  {fam.swatchesLight.map((hex, idx) => {
                    const norm = normalizeHex(hex);
                    const isUsed = usedLightSet.has(norm);
                    const isSelected = normalizeHex(newCatForm.color) === norm;
                    return (
                      <button
                        key={hex}
                        type="button"
                        className={`swatch-btn ${isSelected ? 'swatch-btn-selected' : ''} ${isUsed && !isSelected ? 'swatch-btn-used' : ''}`}
                        style={{ backgroundColor: hex }}
                        title={isUsed ? `${norm} (já em uso)` : `${norm} (livre)`}
                        aria-label={`Escolher cor ${norm}`}
                        onClick={() =>
                          setNewCatForm((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  color: norm,
                                  darkColor: fam.swatchesDark[idx] ?? deriveDarkCounterpart(norm),
                                }
                              : null,
                          )
                        }
                      />
                    );
                  })}
                  <input
                    id="input-new-category-color"
                    type="color"
                    className="color-input-native"
                    aria-label="Escolher cor personalizada"
                    value={newCatForm.color}
                    onChange={(e) => {
                      const norm = normalizeHex(e.target.value);
                      if (!norm) return;
                      setNewCatForm((prev) =>
                        prev
                          ? { ...prev, color: norm, darkColor: deriveDarkCounterpart(norm) }
                          : null,
                      );
                    }}
                  />
                  <span className="meta-mono">{newCatForm.color}</span>
                </div>

                {renderDuplicateWarning(newCatForm.color, '', () => {
                  const next = suggestNextColorForFamily(fam.id, usedLightHexes, usedDarkHexes);
                  setNewCatForm((prev) =>
                    prev ? { ...prev, color: next.color, darkColor: next.darkColor } : null,
                  );
                })}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="cat-mini-toggle"
                    aria-pressed={newCatForm.isFixed}
                    onClick={() => setNewCatForm({ ...newCatForm, isFixed: !newCatForm.isFixed })}
                  >
                    Custo Fixo
                  </button>
                  <button
                    type="button"
                    className="cat-mini-toggle"
                    aria-pressed={newCatForm.isEssential}
                    onClick={() =>
                      setNewCatForm({ ...newCatForm, isEssential: !newCatForm.isEssential })
                    }
                  >
                    Essencial
                  </button>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="glass-button" onClick={() => setNewCatForm(null)}>
                    Cancelar
                  </button>
                  <button id="btn-save-new-category" type="submit" className="glass-button-primary">
                    <Check size={14} />
                    <span>Adicionar Categoria</span>
                  </button>
                </div>
              </div>
            </form>
          );
        })()}
      </div>

      {/* Lista de 2 níveis: Grupos → Categorias */}
      {groupBuckets.map(({ group, categories }) => {
        const fam = COLOR_FAMILIES[group?.colorFamily ?? 'mist'];
        const blockColor = resolvedTheme === 'dark' ? fam.representativeDark : fam.representativeLight;
        const gId = group?.id ?? UNGROUPED_GROUP_ID;

        return (
          <section
            key={gId}
            className="glass-card cat-group-card"
            style={{ borderLeftColor: blockColor }}
            aria-label={group ? `Grupo ${group.name}` : UNGROUPED_GROUP_LABEL}
          >
            <div className="cat-group-head">
              <div className="cat-group-title-wrap">
                <span className="cat-group-dot" style={{ backgroundColor: blockColor }} />
                <div>
                  <h3 className="section-heading" style={{ fontSize: '0.96rem' }}>
                    {group ? group.name : UNGROUPED_GROUP_LABEL}
                  </h3>
                  <span className="section-caption">
                    {fam.label} · {categories.length} categoria(s)
                  </span>
                </div>
              </div>

              <div className="cat-group-actions">
                <button
                  type="button"
                  className="glass-button"
                  style={{ padding: '5px 10px', fontSize: '0.75rem' }}
                  onClick={() => openNewCategoryForm(group?.id ?? '')}
                >
                  <Plus size={13} />
                  <span>Categoria</span>
                </button>
                {group && (
                  <>
                    <button
                      type="button"
                      className="glass-icon-btn"
                      aria-label={`Editar grupo ${group.name}`}
                      onClick={() =>
                        setGroupForm({
                          id: group.id,
                          name: group.name,
                          colorFamily: group.colorFamily,
                        })
                      }
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className="glass-icon-btn"
                      aria-label={`Excluir grupo ${group.name}`}
                      onClick={() => {
                        setDeletingGroupId(deletingGroupId === group.id ? null : group.id);
                        setDeleteGroupTarget(groups.find((g) => g.id !== group.id)?.id ?? '');
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </>
                )}
              </div>
            </div>

            {group && deletingGroupId === group.id && (
              <div className="cat-mgr-form-card" style={{ padding: 12 }}>
                <span className="section-caption">
                  Mover as {categories.length} categoria(s) de <strong>{group.name}</strong> para:
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <select
                    className="glass-input"
                    value={deleteGroupTarget}
                    onChange={(e) => setDeleteGroupTarget(e.target.value)}
                  >
                    {groups
                      .filter((g) => g.id !== group.id)
                      .map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    <option value="">{UNGROUPED_GROUP_LABEL}</option>
                  </select>
                  <button
                    type="button"
                    className="glass-button-primary"
                    style={{ padding: '6px 12px', fontSize: '0.78rem' }}
                    onClick={() => handleConfirmDeleteGroup(group.id)}
                  >
                    Confirmar exclusão
                  </button>
                  <button
                    type="button"
                    className="glass-button"
                    style={{ padding: '6px 12px', fontSize: '0.78rem' }}
                    onClick={() => setDeletingGroupId(null)}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            <div className="cat-rows">
              {categories.length === 0 ? (
                <span className="section-caption">Nenhuma categoria neste grupo ainda.</span>
              ) : (
                categories.map((cat) => {
                  const catKey = cat.name.trim().toLowerCase();
                  const isFixed = fixedSet.has(catKey);
                  const isEssential = essentialSet.has(catKey);
                  const catRules = rulesByCategory.get(catKey) ?? [];
                  const displayColor =
                    resolvedTheme === 'dark'
                      ? (cat.darkColor ?? deriveDarkCounterpart(cat.color))
                      : cat.color;
                  const isPickerOpen = colorPickerCat === cat.name;
                  const isRulesOpen = expandedRulesCat === cat.name;
                  const activeFamSpec = COLOR_FAMILIES[pickerFamilyTab] ?? COLOR_FAMILIES.slate;
                  const usedByOthers = new Set(
                    definitions
                      .filter((d) => d.name.trim().toLowerCase() !== catKey)
                      .map((d) => normalizeHex(d.color)),
                  );

                  return (
                    <div key={cat.name} className="cat-row-card">
                      <div className="cat-row-main">
                        <div className="cat-row-identity">
                          <button
                            type="button"
                            className="cat-color-trigger"
                            style={{ backgroundColor: displayColor }}
                            title={`Alterar cor de ${cat.name} (${cat.color})`}
                            aria-label={`Alterar cor de ${cat.name}`}
                            aria-expanded={isPickerOpen}
                            onClick={() => handleOpenColorPicker(cat)}
                          />
                          {renamingCat === cat.name ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
                              <input
                                type="text"
                                className="glass-input"
                                style={{ padding: '4px 8px', fontSize: '0.84rem' }}
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveRename(cat.name);
                                  if (e.key === 'Escape') setRenamingCat(null);
                                }}
                                autoFocus
                              />
                              <button
                                type="button"
                                className="glass-icon-btn"
                                aria-label="Salvar novo nome"
                                onClick={() => handleSaveRename(cat.name)}
                              >
                                <Check size={14} />
                              </button>
                              <button
                                type="button"
                                className="glass-icon-btn"
                                aria-label="Cancelar renomeação"
                                onClick={() => setRenamingCat(null)}
                              >
                                <X size={14} />
                              </button>
                            </div>
                          ) : (
                            <span className="cat-row-name">{cat.name}</span>
                          )}
                        </div>

                        <div className="cat-row-controls">
                          <select
                            className="glass-input"
                            style={{ padding: '4px 8px', fontSize: '0.73rem', width: 'auto' }}
                            aria-label={`Grupo de ${cat.name}`}
                            value={cat.groupId ?? ''}
                            onChange={(e) => {
                              const nextGid = e.target.value || undefined;
                              saveCategoryDefinition({ ...cat, groupId: nextGid });
                            }}
                          >
                            {groups.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name}
                              </option>
                            ))}
                            <option value="">Sem Grupo</option>
                          </select>

                          <button
                            type="button"
                            className="cat-mini-toggle"
                            aria-pressed={isFixed}
                            onClick={() =>
                              isFixed
                                ? removeFixedCostCategory(cat.name)
                                : addFixedCostCategory(cat.name)
                            }
                          >
                            Fixo
                          </button>
                          <button
                            type="button"
                            className="cat-mini-toggle"
                            aria-pressed={isEssential}
                            onClick={() =>
                              isEssential
                                ? removeEssentialCategory(cat.name)
                                : addEssentialCategory(cat.name)
                            }
                          >
                            Essencial
                          </button>

                          <button
                            type="button"
                            className="glass-button"
                            style={{ padding: '4px 9px', fontSize: '0.73rem' }}
                            aria-expanded={isRulesOpen}
                            onClick={() => {
                              setExpandedRulesCat(isRulesOpen ? null : cat.name);
                              setNewRulePattern('');
                              setEditingRuleId(null);
                            }}
                          >
                            <span>{catRules.length} regras</span>
                            {isRulesOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          </button>

                          <button
                            type="button"
                            className="glass-icon-btn"
                            aria-label={`Renomear ${cat.name}`}
                            onClick={() => {
                              setRenamingCat(cat.name);
                              setRenameValue(cat.name);
                            }}
                          >
                            <Pencil size={13} />
                          </button>
                          {cat.name !== 'Sem Categoria' && (
                            <button
                              type="button"
                              className="glass-icon-btn"
                              aria-label={`Excluir ${cat.name}`}
                              onClick={() => {
                                setDeletingCat(deletingCat === cat.name ? null : cat.name);
                                setDeleteReplacement('Sem Categoria');
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Seletor inline de cor com aviso de duplicidade */}
                      {isPickerOpen && (
                        <div className="cat-rules-panel">
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              {COLOR_FAMILY_ORDER.map((fid) => (
                                <button
                                  key={fid}
                                  type="button"
                                  className="cat-mini-toggle"
                                  aria-pressed={pickerFamilyTab === fid}
                                  onClick={() => setPickerFamilyTab(fid)}
                                >
                                  {COLOR_FAMILIES[fid].label.split(' ')[0]}
                                </button>
                              ))}
                            </div>
                            <button
                              type="button"
                              className="glass-button"
                              style={{ padding: '4px 9px', fontSize: '0.72rem' }}
                              onClick={() => handleSuggestNextColorForCat(cat, pickerFamilyTab)}
                            >
                              <Sparkles size={12} />
                              <span>Próximo tom livre</span>
                            </button>
                          </div>

                          <div className="swatch-picker-row">
                            {activeFamSpec.swatchesLight.map((hex, idx) => {
                              const norm = normalizeHex(hex);
                              const isSelected = normalizeHex(cat.color) === norm;
                              const isUsed = usedByOthers.has(norm);
                              return (
                                <button
                                  key={hex}
                                  type="button"
                                  className={`swatch-btn ${isSelected ? 'swatch-btn-selected' : ''} ${isUsed ? 'swatch-btn-used' : ''}`}
                                  style={{ backgroundColor: hex }}
                                  title={isUsed ? `${norm} (já em uso)` : `${norm} (livre)`}
                                  aria-label={`Cor ${norm}`}
                                  onClick={() =>
                                    handleAssignColor(cat, norm, activeFamSpec.swatchesDark[idx])
                                  }
                                />
                              );
                            })}
                            <input
                              type="color"
                              className="color-input-native"
                              aria-label={`Cor livre para ${cat.name}`}
                              value={cat.color}
                              onChange={(e) => handleAssignColor(cat, e.target.value)}
                            />
                            <span className="meta-mono">{cat.color}</span>
                          </div>

                          {renderDuplicateWarning(cat.color, cat.name, () =>
                            handleSuggestNextColorForCat(cat, pickerFamilyTab),
                          )}
                        </div>
                      )}

                      {/* Confirmação inline de exclusão de categoria */}
                      {deletingCat === cat.name && (
                        <div className="cat-rules-panel">
                          <span className="section-caption">
                            Excluir <strong>{cat.name}</strong>? Regras e edições manuais serão
                            movidas para:
                          </span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                            <CategorySelect
                              value={deleteReplacement}
                              onChange={setDeleteReplacement}
                              groups={groups}
                              definitions={definitions}
                              excludeCategory={cat.name}
                              theme={resolvedTheme}
                              ariaLabel={`Categoria substituta para ${cat.name}`}
                              compact
                            />
                            <button
                              type="button"
                              className="glass-button-primary"
                              style={{ padding: '5px 12px', fontSize: '0.76rem' }}
                              onClick={() => handleConfirmDeleteCategory(cat.name)}
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              className="glass-button"
                              style={{ padding: '5px 12px', fontSize: '0.76rem' }}
                              onClick={() => setDeletingCat(null)}
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}

                      {/* CRUD inline de palavras-chave (CategoryRule) */}
                      {isRulesOpen && (
                        <div className="cat-rules-panel">
                          <form
                            className="cat-rule-add-form"
                            onSubmit={(e) => handleAddInlineRule(e, cat.name)}
                          >
                            <input
                              type="text"
                              className="glass-input"
                              placeholder="Nova palavra-chave..."
                              value={newRulePattern}
                              onChange={(e) => setNewRulePattern(e.target.value)}
                            />
                            <select
                              className="glass-input"
                              value={newRuleMatchType}
                              onChange={(e) =>
                                setNewRuleMatchType(e.target.value as CategoryRule['matchType'])
                              }
                            >
                              <option value="contains">Contém</option>
                              <option value="startsWith">Começa com</option>
                              <option value="regex">Regex</option>
                            </select>
                            <input
                              type="number"
                              className="glass-input tabular-nums"
                              min={0}
                              max={999}
                              value={newRulePriority}
                              onChange={(e) => setNewRulePriority(Number(e.target.value))}
                              aria-label="Prioridade"
                            />
                            <button
                              type="submit"
                              className="glass-button-primary"
                              style={{ padding: '7px 12px', fontSize: '0.78rem' }}
                            >
                              <Plus size={14} />
                              <span>Adicionar</span>
                            </button>
                          </form>

                          {newRulePattern.trim() && (
                            <span className="section-caption">
                              Prévia: combina com <strong>{newInlinePreviewCount}</strong>{' '}
                              lançamento(s) carregado(s).
                            </span>
                          )}

                          {catRules.length === 0 ? (
                            <span className="section-caption">
                              Nenhuma regra cadastrada para esta categoria.
                            </span>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                              {catRules.map((rule) =>
                                editingRuleId === rule.id ? (
                                  <div key={rule.id} className="cat-rule-item">
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, flex: 1 }}>
                                      <input
                                        type="text"
                                        className="glass-input"
                                        style={{ flex: '1 1 130px', padding: '4px 8px' }}
                                        value={editRulePattern}
                                        onChange={(e) => setEditRulePattern(e.target.value)}
                                      />
                                      <select
                                        className="glass-input"
                                        style={{ width: 'auto', padding: '4px 8px' }}
                                        value={editRuleMatchType}
                                        onChange={(e) =>
                                          setEditRuleMatchType(
                                            e.target.value as CategoryRule['matchType'],
                                          )
                                        }
                                      >
                                        <option value="contains">Contém</option>
                                        <option value="startsWith">Começa com</option>
                                        <option value="regex">Regex</option>
                                      </select>
                                      <input
                                        type="number"
                                        className="glass-input tabular-nums"
                                        style={{ width: 66, padding: '4px 8px' }}
                                        value={editRulePriority}
                                        onChange={(e) =>
                                          setEditRulePriority(Number(e.target.value))
                                        }
                                      />
                                    </div>
                                    <div style={{ display: 'flex', gap: 4 }}>
                                      <button
                                        type="button"
                                        className="glass-icon-btn"
                                        aria-label="Salvar regra"
                                        onClick={() => {
                                          updateCategoryRule({
                                            ...rule,
                                            pattern: editRulePattern,
                                            matchType: editRuleMatchType,
                                            priority: editRulePriority,
                                          });
                                          setEditingRuleId(null);
                                        }}
                                      >
                                        <Check size={14} />
                                      </button>
                                      <button
                                        type="button"
                                        className="glass-icon-btn"
                                        aria-label="Cancelar edição"
                                        onClick={() => setEditingRuleId(null)}
                                      >
                                        <X size={14} />
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div
                                    key={rule.id}
                                    className={`cat-rule-item ${rule.enabled ? '' : 'cat-rule-item-disabled'}`}
                                  >
                                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                                      <strong style={{ fontSize: '0.82rem' }}>
                                        &ldquo;{rule.pattern}&rdquo;
                                      </strong>
                                      <span className="glass-pill" style={{ fontSize: '0.68rem' }}>
                                        {rule.matchType === 'startsWith'
                                          ? 'Começa com'
                                          : rule.matchType === 'regex'
                                            ? 'Regex'
                                            : 'Contém'}
                                      </span>
                                      <span className="section-caption tabular-nums">
                                        P{rule.priority}
                                      </span>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                      <button
                                        type="button"
                                        className="glass-button"
                                        style={{ padding: '3px 8px', fontSize: '0.7rem' }}
                                        onClick={() => toggleCategoryRule(rule.id)}
                                      >
                                        {rule.enabled ? 'Ativa' : 'Pausada'}
                                      </button>
                                      <button
                                        type="button"
                                        className="glass-icon-btn"
                                        aria-label={`Editar regra ${rule.pattern}`}
                                        onClick={() => {
                                          setEditingRuleId(rule.id);
                                          setEditRulePattern(rule.pattern);
                                          setEditRuleMatchType(rule.matchType);
                                          setEditRulePriority(rule.priority);
                                        }}
                                      >
                                        <Pencil size={13} />
                                      </button>
                                      <button
                                        type="button"
                                        className="glass-icon-btn"
                                        aria-label={`Excluir regra ${rule.pattern}`}
                                        onClick={() => deleteCategoryRule(rule.id)}
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    </div>
                                  </div>
                                ),
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        );
      })}

      {/* Seção recolhível inferior: Aportes/Resgates, Padrões Ignorados & Restauração */}
      <details className="glass-card cat-advanced-details">
        <summary className="cat-advanced-summary">
          <span>Aportes/Resgates, Padrões Ignorados &amp; Restauração</span>
          <ChevronDown size={16} />
        </summary>

        <div className="cat-advanced-body">
          <div className="settings-field">
            <span className="settings-label">Padrões Ignorados (evitam contagem dupla)</span>
            <form
              className="chip-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newIgnore.trim()) return;
                addIgnorePattern(newIgnore);
                setNewIgnore('');
              }}
            >
              <input
                id="input-ignore-pattern"
                type="text"
                value={newIgnore}
                onChange={(e) => setNewIgnore(e.target.value)}
                placeholder="Ex.: transferencia interna"
                className="glass-input"
              />
              <button type="submit" className="glass-button" aria-label="Adicionar padrão ignorado">
                <Plus size={15} />
              </button>
            </form>
            <div className="chip-list">
              {settings.ignorePatterns.map((pattern) => (
                <span key={pattern} className="chip-item">
                  {pattern}
                  <button
                    type="button"
                    className="chip-remove"
                    aria-label={`Remover ${pattern}`}
                    onClick={() => removeIgnorePattern(pattern)}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="settings-field">
            <span className="settings-label">
              Não aprender automaticamente (nomes com múltiplas categorias)
            </span>
            <form
              className="chip-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newNoAutoLearn.trim()) return;
                addNoAutoLearnPattern(newNoAutoLearn);
                setNewNoAutoLearn('');
              }}
            >
              <input
                id="input-no-auto-learn-pattern"
                type="text"
                value={newNoAutoLearn}
                onChange={(e) => setNewNoAutoLearn(e.target.value)}
                placeholder="Ex.: nome de pessoa ou gateway genérico"
                className="glass-input"
              />
              <button
                type="submit"
                className="glass-button"
                aria-label="Adicionar bloqueio de aprendizado automático"
              >
                <Plus size={15} />
              </button>
            </form>
            <div className="chip-list">
              {(settings.noAutoLearnPatterns ?? []).map((pattern) => (
                <span key={pattern} className="chip-item">
                  {pattern}
                  <button
                    type="button"
                    className="chip-remove"
                    aria-label={`Remover bloqueio ${pattern}`}
                    onClick={() => removeNoAutoLearnPattern(pattern)}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="settings-field">
            <span className="settings-label">Padrões de Aporte Privado (Poupança / Corretora)</span>
            <form
              className="chip-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newContribPat.trim()) return;
                addInvestmentContributionPattern(newContribPat);
                setNewContribPat('');
              }}
            >
              <input
                id="input-contrib-pattern"
                type="text"
                value={newContribPat}
                onChange={(e) => setNewContribPat(e.target.value)}
                placeholder="Ex.: tesouro, corretora, cdb..."
                className="glass-input"
              />
              <button type="submit" className="glass-button" aria-label="Adicionar padrão de aporte">
                <Plus size={15} />
              </button>
            </form>
            <span className="settings-help">
              Aplicações automáticas da própria conta corrente continuam sempre ignoradas para não
              gerar ruído.
            </span>
            <div className="chip-list">
              {(settings.investmentContributionPatterns ?? []).map((pat) => (
                <span key={pat} className="chip-item">
                  {pat}
                  <button
                    type="button"
                    className="chip-remove"
                    aria-label={`Remover aporte ${pat}`}
                    onClick={() => removeInvestmentContributionPattern(pat)}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="settings-field">
            <span className="settings-label">Padrões de Resgate (Poupança / Corretora)</span>
            <form
              className="chip-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newRedempPat.trim()) return;
                addInvestmentRedemptionPattern(newRedempPat);
                setNewRedempPat('');
              }}
            >
              <input
                id="input-redemp-pattern"
                type="text"
                value={newRedempPat}
                onChange={(e) => setNewRedempPat(e.target.value)}
                placeholder="Ex.: resgate cdb, resgate tesouro..."
                className="glass-input"
              />
              <button type="submit" className="glass-button" aria-label="Adicionar padrão de resgate">
                <Plus size={15} />
              </button>
            </form>
            <div className="chip-list">
              {(settings.investmentRedemptionPatterns ?? []).map((pat) => (
                <span key={pat} className="chip-item">
                  {pat}
                  <button
                    type="button"
                    className="chip-remove"
                    aria-label={`Remover resgate ${pat}`}
                    onClick={() => removeInvestmentRedemptionPattern(pat)}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className="glass-button"
              onClick={() => {
                resetCategoryRules();
                flashNotice('Regras padrão restauradas.');
              }}
            >
              <RotateCcw size={14} />
              <span>Restaurar regras padrão</span>
            </button>
            <button
              type="button"
              className="glass-button"
              onClick={() => {
                resetCategoriesToDefaults();
                flashNotice('Grupos e cores padrão restaurados.');
              }}
            >
              <RotateCcw size={14} />
              <span>Restaurar cores e grupos padrão</span>
            </button>
          </div>
        </div>
      </details>
    </div>
  );
}
