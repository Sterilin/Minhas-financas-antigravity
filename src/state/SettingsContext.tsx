import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_CATEGORY_DEFINITIONS,
  DEFAULT_CATEGORY_GROUPS,
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
} from '@/config/appConfig';
import {
  ensureAccountsFromSettings,
  sanitizeAccount,
  syncLegacyDriveFolders,
} from '@/services/accounts/accountRegistry';
import {
  deriveDarkCounterpart,
  ensureCategoryDefinitions,
  ensureCategoryGroups,
  normalizeHex,
} from '@/services/analytics/categoryColors';
import {
  clampIntensity,
  computeGlassStyleVars,
  intensityToPreset,
  presetToIntensity,
} from '@/services/theme/glassTokens';
import type {
  AllocationRuleConfig,
  CardFiscalBasis,
  CategoryDefinition,
  CategoryGroup,
  DriveFolderConfig,
  FinancialAccount,
  GlassPreset,
  ParetoScope,
  ResolvedTheme,
  ThemeMode,
  UserSettings,
} from '@/types/schemas';

interface SettingsContextValue {
  settings: UserSettings;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: ThemeMode) => void;
  toggleQuickTheme: () => void;
  setGlassPreset: (preset: GlassPreset) => void;
  setGlassIntensity: (intensity: number) => void;
  setPrivacyMode: (enabled: boolean) => void;
  togglePrivacyMode: () => void;
  setFiscalStartDay: (day: number) => void;
  setCardFiscalBasis: (basis: CardFiscalBasis) => void;
  setParetoScope: (scope: ParetoScope) => void;
  setSyncFolderName: (name: string) => void;
  setLegacySheetName: (name: string) => void;
  updateDriveFolder: (bank: keyof DriveFolderConfig, folderId: string) => void;
  saveAccount: (account: FinancialAccount) => void;
  toggleArchiveAccount: (accountId: string) => void;
  deleteAccount: (accountId: string) => void;
  addFixedCostCategory: (category: string) => void;
  removeFixedCostCategory: (category: string) => void;
  addIgnorePattern: (pattern: string) => void;
  removeIgnorePattern: (pattern: string) => void;
  addNoAutoLearnPattern: (pattern: string) => void;
  removeNoAutoLearnPattern: (pattern: string) => void;
  setAllocationRule: (rule: AllocationRuleConfig) => void;
  addEssentialCategory: (category: string) => void;
  removeEssentialCategory: (category: string) => void;
  addInvestmentContributionPattern: (pattern: string) => void;
  removeInvestmentContributionPattern: (pattern: string) => void;
  addInvestmentRedemptionPattern: (pattern: string) => void;
  removeInvestmentRedemptionPattern: (pattern: string) => void;
  setCategoryBudget: (category: string, limit: number | null) => void;
  replaceCategoryBudgets: (budgets: Record<string, number>) => void;
  setRunwayTargetMonths: (months: number) => void;
  saveCategoryGroup: (group: CategoryGroup) => void;
  deleteCategoryGroup: (groupId: string, reassignToGroupId?: string) => void;
  saveCategoryDefinition: (def: CategoryDefinition) => void;
  renameCategoryInSettings: (oldName: string, newName: string) => void;
  deleteCategoryInSettings: (name: string) => void;
  resetCategoriesToDefaults: () => void;
  replaceSettings: (next: UserSettings) => void;
  resetSettings: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

function sanitizeSettings(raw: Partial<UserSettings>): UserSettings {
  const driveFolders: DriveFolderConfig = {
    ...DEFAULT_SETTINGS.driveFolders,
    ...(raw.driveFolders ?? {}),
  };
  const rawRule = raw.allocationRule;
  const allocationRule: AllocationRuleConfig =
    rawRule &&
    typeof rawRule.essentialsPct === 'number' &&
    typeof rawRule.lifestylePct === 'number' &&
    typeof rawRule.savingsPct === 'number'
      ? {
          essentialsPct: Math.min(100, Math.max(0, rawRule.essentialsPct)),
          lifestylePct: Math.min(100, Math.max(0, rawRule.lifestylePct)),
          savingsPct: Math.min(100, Math.max(0, rawRule.savingsPct)),
        }
      : { ...(DEFAULT_SETTINGS.allocationRule ?? { essentialsPct: 50, lifestylePct: 20, savingsPct: 30 }) };

  const categoryBudgets: Record<string, number> = {};
  if (raw.categoryBudgets && typeof raw.categoryBudgets === 'object' && !Array.isArray(raw.categoryBudgets)) {
    for (const [k, v] of Object.entries(raw.categoryBudgets)) {
      if (k.trim() && typeof v === 'number' && Number.isFinite(v) && v > 0) {
        categoryBudgets[k.trim()] = Math.round(v * 100) / 100;
      }
    }
  }

  const base: UserSettings = {
    ...DEFAULT_SETTINGS,
    ...raw,
    glassIntensity:
      typeof raw.glassIntensity === 'number'
        ? clampIntensity(raw.glassIntensity)
        : DEFAULT_SETTINGS.glassIntensity,
    fiscalStartDay:
      typeof raw.fiscalStartDay === 'number'
        ? Math.min(28, Math.max(1, Math.round(raw.fiscalStartDay)))
        : DEFAULT_SETTINGS.fiscalStartDay,
    cardFiscalBasis:
      raw.cardFiscalBasis === 'purchase_date' || raw.cardFiscalBasis === 'invoice_month'
        ? raw.cardFiscalBasis
        : DEFAULT_SETTINGS.cardFiscalBasis,
    syncFolderName:
      typeof raw.syncFolderName === 'string' && raw.syncFolderName.trim().length > 0
        ? raw.syncFolderName.trim()
        : DEFAULT_SETTINGS.syncFolderName,
    legacySheetName:
      typeof raw.legacySheetName === 'string' && raw.legacySheetName.trim().length > 0
        ? raw.legacySheetName.trim()
        : DEFAULT_SETTINGS.legacySheetName,
    driveFolders,
    fixedCostCategories: Array.isArray(raw.fixedCostCategories)
      ? raw.fixedCostCategories
      : [...DEFAULT_SETTINGS.fixedCostCategories],
    ignorePatterns: Array.isArray(raw.ignorePatterns)
      ? raw.ignorePatterns
      : [...DEFAULT_SETTINGS.ignorePatterns],
    noAutoLearnPatterns: Array.isArray(raw.noAutoLearnPatterns)
      ? raw.noAutoLearnPatterns.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      : [],
    allocationRule,
    essentialCategories: Array.isArray(raw.essentialCategories)
      ? raw.essentialCategories
      : [...(DEFAULT_SETTINGS.essentialCategories ?? [])],
    investmentContributionPatterns: Array.isArray(raw.investmentContributionPatterns)
      ? raw.investmentContributionPatterns
      : [...(DEFAULT_SETTINGS.investmentContributionPatterns ?? [])],
    investmentRedemptionPatterns: Array.isArray(raw.investmentRedemptionPatterns)
      ? raw.investmentRedemptionPatterns
      : [...(DEFAULT_SETTINGS.investmentRedemptionPatterns ?? [])],
    categoryBudgets,
    runwayTargetMonths:
      typeof raw.runwayTargetMonths === 'number' && Number.isFinite(raw.runwayTargetMonths)
        ? Math.min(12, Math.max(3, Math.round(raw.runwayTargetMonths)))
        : DEFAULT_SETTINGS.runwayTargetMonths ?? 6,
  };

  const accounts = ensureAccountsFromSettings(base);
  return {
    ...base,
    accounts,
    driveFolders: syncLegacyDriveFolders(accounts, driveFolders),
    categoryGroups: ensureCategoryGroups(base),
    categoryDefinitions: ensureCategoryDefinitions(base),
  };
}

function loadPersistedSettings(): UserSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return sanitizeSettings(DEFAULT_SETTINGS);
    return sanitizeSettings(JSON.parse(raw) as Partial<UserSettings>);
  } catch {
    return sanitizeSettings(DEFAULT_SETTINGS);
  }
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(() => loadPersistedSettings());
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() => getSystemTheme());

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? 'dark' : 'light');
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const resolvedTheme: ResolvedTheme =
    settings.theme === 'system' ? systemTheme : settings.theme;

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', resolvedTheme);
    root.setAttribute('data-privacy', String(settings.privacyMode));
    root.setAttribute('data-glass-preset', settings.glassPreset);

    const cssVars = computeGlassStyleVars(settings.glassIntensity, resolvedTheme);
    Object.entries(cssVars).forEach(([key, value]) => {
      root.style.setProperty(key, value);
    });

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', resolvedTheme === 'dark' ? '#090a0d' : '#f3f5f8');
    }
  }, [resolvedTheme, settings.glassIntensity, settings.glassPreset, settings.privacyMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignora erro caso o armazenamento esteja bloqueado no modo privado
    }
  }, [settings]);

  const setTheme = useCallback((theme: ThemeMode) => {
    setSettings((prev) => ({ ...prev, theme }));
  }, []);

  const toggleQuickTheme = useCallback(() => {
    setSettings((prev) => {
      const current = prev.theme === 'system' ? systemTheme : prev.theme;
      return { ...prev, theme: current === 'dark' ? 'light' : 'dark' };
    });
  }, [systemTheme]);

  const setGlassPreset = useCallback((glassPreset: GlassPreset) => {
    setSettings((prev) => ({
      ...prev,
      glassPreset,
      glassIntensity: presetToIntensity(glassPreset),
    }));
  }, []);

  const setGlassIntensity = useCallback((rawValue: number) => {
    const glassIntensity = clampIntensity(rawValue);
    setSettings((prev) => ({
      ...prev,
      glassIntensity,
      glassPreset: intensityToPreset(glassIntensity),
    }));
  }, []);

  const setPrivacyMode = useCallback((privacyMode: boolean) => {
    setSettings((prev) => ({ ...prev, privacyMode }));
  }, []);

  const togglePrivacyMode = useCallback(() => {
    setSettings((prev) => ({ ...prev, privacyMode: !prev.privacyMode }));
  }, []);

  const setFiscalStartDay = useCallback((day: number) => {
    const clamped = Math.min(28, Math.max(1, Math.round(day)));
    setSettings((prev) => ({ ...prev, fiscalStartDay: clamped }));
  }, []);

  const setCardFiscalBasis = useCallback((cardFiscalBasis: CardFiscalBasis) => {
    setSettings((prev) => ({ ...prev, cardFiscalBasis }));
  }, []);

  const setParetoScope = useCallback((paretoScope: ParetoScope) => {
    setSettings((prev) => ({ ...prev, paretoScope }));
  }, []);

  const setSyncFolderName = useCallback((name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setSettings((prev) => ({ ...prev, syncFolderName: clean }));
  }, []);

  const setLegacySheetName = useCallback((name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setSettings((prev) => ({ ...prev, legacySheetName: clean }));
  }, []);

  const updateDriveFolder = useCallback((bank: keyof DriveFolderConfig, folderId: string) => {
    const clean = folderId.trim();
    const accIdMap: Record<keyof DriveFolderConfig, string> = {
      bradesco: 'bradesco',
      santanderAccount: 'santander_account',
      santanderCard: 'santander_card',
    };
    setSettings((prev) => {
      const nextFolders = { ...prev.driveFolders, [bank]: clean };
      const now = new Date().toISOString();
      const nextAccounts = ensureAccountsFromSettings(prev).map((acc) =>
        acc.id === accIdMap[bank] ? { ...acc, driveFolderId: clean || undefined, updatedAt: now } : acc,
      );
      return {
        ...prev,
        driveFolders: nextFolders,
        accounts: nextAccounts,
      };
    });
  }, []);

  const saveAccount = useCallback((rawAccount: FinancialAccount) => {
    const clean = sanitizeAccount({
      ...rawAccount,
      updatedAt: new Date().toISOString(),
      createdAt: rawAccount.createdAt ?? new Date().toISOString(),
    });
    if (!clean) return;

    setSettings((prev) => {
      const current = ensureAccountsFromSettings(prev);
      const exists = current.some((a) => a.id === clean.id);
      const nextAccounts = exists
        ? current.map((a) => (a.id === clean.id ? clean : a))
        : [...current, clean];
      return {
        ...prev,
        accounts: nextAccounts,
        driveFolders: syncLegacyDriveFolders(nextAccounts, prev.driveFolders),
      };
    });
  }, []);

  const toggleArchiveAccount = useCallback((accountId: string) => {
    const now = new Date().toISOString();
    setSettings((prev) => {
      const nextAccounts = ensureAccountsFromSettings(prev).map((acc) =>
        acc.id === accountId ? { ...acc, archived: !acc.archived, updatedAt: now } : acc,
      );
      return {
        ...prev,
        accounts: nextAccounts,
        driveFolders: syncLegacyDriveFolders(nextAccounts, prev.driveFolders),
      };
    });
  }, []);

  const deleteAccount = useCallback((accountId: string) => {
    setSettings((prev) => {
      const nextAccounts = ensureAccountsFromSettings(prev).filter((acc) => acc.id !== accountId);
      return {
        ...prev,
        accounts: nextAccounts,
        driveFolders: syncLegacyDriveFolders(nextAccounts, prev.driveFolders),
      };
    });
  }, []);

  const addFixedCostCategory = useCallback((category: string) => {
    const clean = category.trim();
    if (!clean) return;
    setSettings((prev) => {
      const exists = prev.fixedCostCategories.some(
        (item) => item.toLowerCase() === clean.toLowerCase(),
      );
      if (exists) return prev;
      return { ...prev, fixedCostCategories: [...prev.fixedCostCategories, clean] };
    });
  }, []);

  const removeFixedCostCategory = useCallback((category: string) => {
    setSettings((prev) => ({
      ...prev,
      fixedCostCategories: prev.fixedCostCategories.filter((item) => item !== category),
    }));
  }, []);

  const addIgnorePattern = useCallback((pattern: string) => {
    const clean = pattern.trim().toLowerCase();
    if (!clean) return;
    setSettings((prev) => {
      if (prev.ignorePatterns.includes(clean)) return prev;
      return { ...prev, ignorePatterns: [...prev.ignorePatterns, clean] };
    });
  }, []);

  const removeIgnorePattern = useCallback((pattern: string) => {
    setSettings((prev) => ({
      ...prev,
      ignorePatterns: prev.ignorePatterns.filter((item) => item !== pattern),
    }));
  }, []);

  const addNoAutoLearnPattern = useCallback((pattern: string) => {
    const clean = pattern.trim().toLowerCase();
    if (!clean) return;
    setSettings((prev) => {
      const current = prev.noAutoLearnPatterns ?? [];
      if (current.some((item) => item.trim().toLowerCase() === clean)) return prev;
      return { ...prev, noAutoLearnPatterns: [...current, clean] };
    });
  }, []);

  const removeNoAutoLearnPattern = useCallback((pattern: string) => {
    const target = pattern.trim().toLowerCase();
    setSettings((prev) => ({
      ...prev,
      noAutoLearnPatterns: (prev.noAutoLearnPatterns ?? []).filter(
        (item) => item.trim().toLowerCase() !== target,
      ),
    }));
  }, []);

  const setAllocationRule = useCallback((rule: AllocationRuleConfig) => {
    setSettings((prev) => ({
      ...prev,
      allocationRule: {
        essentialsPct: Math.min(100, Math.max(0, Math.round(rule.essentialsPct * 10) / 10)),
        lifestylePct: Math.min(100, Math.max(0, Math.round(rule.lifestylePct * 10) / 10)),
        savingsPct: Math.min(100, Math.max(0, Math.round(rule.savingsPct * 10) / 10)),
      },
    }));
  }, []);

  const addEssentialCategory = useCallback((category: string) => {
    const clean = category.trim();
    if (!clean) return;
    setSettings((prev) => {
      const list = prev.essentialCategories ?? [];
      if (list.some((item) => item.toLowerCase() === clean.toLowerCase())) return prev;
      return { ...prev, essentialCategories: [...list, clean] };
    });
  }, []);

  const removeEssentialCategory = useCallback((category: string) => {
    setSettings((prev) => ({
      ...prev,
      essentialCategories: (prev.essentialCategories ?? []).filter((item) => item !== category),
    }));
  }, []);

  const addInvestmentContributionPattern = useCallback((pattern: string) => {
    const clean = pattern.trim().toLowerCase();
    if (!clean) return;
    setSettings((prev) => {
      const list = prev.investmentContributionPatterns ?? [];
      if (list.includes(clean)) return prev;
      return { ...prev, investmentContributionPatterns: [...list, clean] };
    });
  }, []);

  const removeInvestmentContributionPattern = useCallback((pattern: string) => {
    setSettings((prev) => ({
      ...prev,
      investmentContributionPatterns: (prev.investmentContributionPatterns ?? []).filter(
        (item) => item !== pattern,
      ),
    }));
  }, []);

  const addInvestmentRedemptionPattern = useCallback((pattern: string) => {
    const clean = pattern.trim().toLowerCase();
    if (!clean) return;
    setSettings((prev) => {
      const list = prev.investmentRedemptionPatterns ?? [];
      if (list.includes(clean)) return prev;
      return { ...prev, investmentRedemptionPatterns: [...list, clean] };
    });
  }, []);

  const removeInvestmentRedemptionPattern = useCallback((pattern: string) => {
    setSettings((prev) => ({
      ...prev,
      investmentRedemptionPatterns: (prev.investmentRedemptionPatterns ?? []).filter(
        (item) => item !== pattern,
      ),
    }));
  }, []);

  const setCategoryBudget = useCallback((category: string, limit: number | null) => {
    const clean = category.trim();
    if (!clean) return;
    setSettings((prev) => {
      const next = { ...(prev.categoryBudgets ?? {}) };
      if (limit === null || !Number.isFinite(limit) || limit <= 0) {
        delete next[clean];
      } else {
        next[clean] = Math.round(limit * 100) / 100;
      }
      return { ...prev, categoryBudgets: next };
    });
  }, []);

  const replaceCategoryBudgets = useCallback((budgets: Record<string, number>) => {
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(budgets)) {
      if (k.trim() && Number.isFinite(v) && v > 0) {
        clean[k.trim()] = Math.round(v * 100) / 100;
      }
    }
    setSettings((prev) => ({ ...prev, categoryBudgets: clean }));
  }, []);

  const setRunwayTargetMonths = useCallback((months: number) => {
    const clamped = Math.min(12, Math.max(3, Math.round(months)));
    setSettings((prev) => ({ ...prev, runwayTargetMonths: clamped }));
  }, []);

  const saveCategoryGroup = useCallback((group: CategoryGroup) => {
    const cleanName = group.name.trim();
    const cleanId = group.id.trim();
    if (!cleanName || !cleanId) return;
    setSettings((prev) => {
      const current = ensureCategoryGroups(prev);
      const exists = current.some((g) => g.id === cleanId);
      const next = exists
        ? current.map((g) => (g.id === cleanId ? { ...group, id: cleanId, name: cleanName } : g))
        : [...current, { ...group, id: cleanId, name: cleanName, order: current.length }];
      return { ...prev, categoryGroups: next };
    });
  }, []);

  const deleteCategoryGroup = useCallback((groupId: string, reassignToGroupId?: string) => {
    setSettings((prev) => {
      const nextGroups = ensureCategoryGroups(prev)
        .filter((g) => g.id !== groupId)
        .map((g, idx) => ({ ...g, order: idx }));
      const nextDefs = ensureCategoryDefinitions(prev).map((d) => {
        if (d.groupId !== groupId) return d;
        return { ...d, groupId: reassignToGroupId || undefined };
      });
      return {
        ...prev,
        categoryGroups: nextGroups,
        categoryDefinitions: nextDefs,
      };
    });
  }, []);

  const saveCategoryDefinition = useCallback((def: CategoryDefinition) => {
    const cleanName = def.name.trim();
    const lightHex = normalizeHex(def.color);
    if (!cleanName || !lightHex) return;
    const darkHex = normalizeHex(def.darkColor ?? '') || deriveDarkCounterpart(lightHex);
    const cleanDef: CategoryDefinition = {
      name: cleanName,
      groupId: def.groupId?.trim() || undefined,
      color: lightHex,
      darkColor: darkHex,
    };

    setSettings((prev) => {
      const current = ensureCategoryDefinitions(prev);
      const idx = current.findIndex(
        (item) => item.name.trim().toLowerCase() === cleanName.toLowerCase(),
      );
      const next =
        idx >= 0
          ? current.map((item, i) => (i === idx ? cleanDef : item))
          : [...current, cleanDef];
      return { ...prev, categoryDefinitions: next };
    });
  }, []);

  const renameCategoryInSettings = useCallback((oldName: string, newName: string) => {
    const oldTrim = oldName.trim();
    const newTrim = newName.trim();
    if (!oldTrim || !newTrim || oldTrim.toLowerCase() === newTrim.toLowerCase()) return;
    const oldKey = oldTrim.toLowerCase();
    const newKey = newTrim.toLowerCase();

    setSettings((prev) => {
      const nextDefs = ensureCategoryDefinitions(prev)
        .filter((d) => d.name.trim().toLowerCase() !== newKey || d.name.trim().toLowerCase() === oldKey)
        .map((d) => (d.name.trim().toLowerCase() === oldKey ? { ...d, name: newTrim } : d));

      const renameList = (list: string[]) => {
        const mapped = list.map((item) => (item.trim().toLowerCase() === oldKey ? newTrim : item));
        return Array.from(new Set(mapped));
      };

      const nextBudgets: Record<string, number> = {};
      for (const [k, v] of Object.entries(prev.categoryBudgets ?? {})) {
        nextBudgets[k.trim().toLowerCase() === oldKey ? newTrim : k] = v;
      }

      return {
        ...prev,
        categoryDefinitions: nextDefs,
        fixedCostCategories: renameList(prev.fixedCostCategories),
        essentialCategories: renameList(prev.essentialCategories ?? []),
        categoryBudgets: nextBudgets,
      };
    });
  }, []);

  const deleteCategoryInSettings = useCallback((name: string) => {
    const targetKey = name.trim().toLowerCase();
    if (!targetKey) return;
    setSettings((prev) => {
      const nextDefs = ensureCategoryDefinitions(prev).filter(
        (d) => d.name.trim().toLowerCase() !== targetKey,
      );
      const nextBudgets: Record<string, number> = {};
      for (const [k, v] of Object.entries(prev.categoryBudgets ?? {})) {
        if (k.trim().toLowerCase() !== targetKey) {
          nextBudgets[k] = v;
        }
      }
      return {
        ...prev,
        categoryDefinitions: nextDefs,
        fixedCostCategories: prev.fixedCostCategories.filter(
          (c) => c.trim().toLowerCase() !== targetKey,
        ),
        essentialCategories: (prev.essentialCategories ?? []).filter(
          (c) => c.trim().toLowerCase() !== targetKey,
        ),
        categoryBudgets: nextBudgets,
      };
    });
  }, []);

  const resetCategoriesToDefaults = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      categoryGroups: DEFAULT_CATEGORY_GROUPS.map((g) => ({ ...g })),
      categoryDefinitions: DEFAULT_CATEGORY_DEFINITIONS.map((d) => ({ ...d })),
    }));
  }, []);

  const replaceSettings = useCallback((next: UserSettings) => {
    setSettings(sanitizeSettings(next));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(sanitizeSettings(DEFAULT_SETTINGS));
  }, []);

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings,
      resolvedTheme,
      setTheme,
      toggleQuickTheme,
      setGlassPreset,
      setGlassIntensity,
      setPrivacyMode,
      togglePrivacyMode,
      setFiscalStartDay,
      setCardFiscalBasis,
      setParetoScope,
      setSyncFolderName,
      setLegacySheetName,
      updateDriveFolder,
      saveAccount,
      toggleArchiveAccount,
      deleteAccount,
      addFixedCostCategory,
      removeFixedCostCategory,
      addIgnorePattern,
      removeIgnorePattern,
      addNoAutoLearnPattern,
      removeNoAutoLearnPattern,
      setAllocationRule,
      addEssentialCategory,
      removeEssentialCategory,
      addInvestmentContributionPattern,
      removeInvestmentContributionPattern,
      addInvestmentRedemptionPattern,
      removeInvestmentRedemptionPattern,
      setCategoryBudget,
      replaceCategoryBudgets,
      setRunwayTargetMonths,
      saveCategoryGroup,
      deleteCategoryGroup,
      saveCategoryDefinition,
      renameCategoryInSettings,
      deleteCategoryInSettings,
      resetCategoriesToDefaults,
      replaceSettings,
      resetSettings,
    }),
    [
      settings,
      resolvedTheme,
      setTheme,
      toggleQuickTheme,
      setGlassPreset,
      setGlassIntensity,
      setPrivacyMode,
      togglePrivacyMode,
      setFiscalStartDay,
      setCardFiscalBasis,
      setParetoScope,
      setSyncFolderName,
      setLegacySheetName,
      updateDriveFolder,
      saveAccount,
      toggleArchiveAccount,
      deleteAccount,
      addFixedCostCategory,
      removeFixedCostCategory,
      addIgnorePattern,
      removeIgnorePattern,
      addNoAutoLearnPattern,
      removeNoAutoLearnPattern,
      setAllocationRule,
      addEssentialCategory,
      removeEssentialCategory,
      addInvestmentContributionPattern,
      removeInvestmentContributionPattern,
      addInvestmentRedemptionPattern,
      removeInvestmentRedemptionPattern,
      setCategoryBudget,
      replaceCategoryBudgets,
      setRunwayTargetMonths,
      saveCategoryGroup,
      deleteCategoryGroup,
      saveCategoryDefinition,
      renameCategoryInSettings,
      deleteCategoryInSettings,
      resetCategoriesToDefaults,
      replaceSettings,
      resetSettings,
    ],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings deve ser usado dentro de <SettingsProvider>.');
  }
  return ctx;
}
