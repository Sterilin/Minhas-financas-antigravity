import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import {
  COLOR_FAMILIES,
  UNGROUPED_GROUP_ID,
  UNGROUPED_GROUP_LABEL,
  getCategoryColor,
  getGroupColor,
} from '@/services/analytics/categoryColors';
import { normalizeText } from '@/services/categorizer/categorizer';
import type { CategoryDefinition, CategoryGroup, ResolvedTheme } from '@/types/schemas';
import './CategorySelect.css';

export interface CategorySelectOption {
  value: string;
  label: string;
  color?: string;
}

export interface CategorySelectSection {
  id: string;
  label: string;
  groupColor: string;
  isUngrouped: boolean;
  items: Array<{
    value: string;
    label: string;
    color: string;
  }>;
}

export interface BuildCategorySelectSectionsParams {
  groups: CategoryGroup[];
  definitions: CategoryDefinition[];
  theme: ResolvedTheme;
  extraCategories?: string[];
  currentValue?: string;
  allOptionValue?: string;
  excludeCategory?: string;
  searchQuery?: string;
}

export interface CategorySelectProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  groups: CategoryGroup[];
  definitions: CategoryDefinition[];
  theme: ResolvedTheme;
  ariaLabel: string;
  extraCategories?: string[];
  allOption?: { value: string; label: string };
  excludeCategory?: string;
  compact?: boolean;
  disabled?: boolean;
  placeholder?: string;
}

/**
 * Constrói as seções agrupadas do seletor de categorias com cores exatas (Claro/Escuro),
 * mantendo "Outros / Sem Grupo" sempre no final e sem injetar categorias padrão fantasmas.
 */
export function buildCategorySelectSections(
  params: BuildCategorySelectSectionsParams,
): CategorySelectSection[] {
  const {
    groups,
    definitions,
    theme,
    extraCategories = [],
    currentValue,
    allOptionValue,
    excludeCategory,
    searchQuery = '',
  } = params;

  const excludeKey = excludeCategory?.trim().toLowerCase() ?? '';
  const allKey = allOptionValue?.trim().toLowerCase() ?? '';
  const sortedGroups = [...groups].sort((a, b) => a.order - b.order);
  const validGroupIds = new Set(sortedGroups.map((g) => g.id));

  const seenKeys = new Set<string>();
  const rawSections: CategorySelectSection[] = [];

  for (const grp of sortedGroups) {
    const items: CategorySelectSection['items'] = [];
    for (const def of definitions) {
      if (def.groupId !== grp.id) continue;
      const key = def.name.trim().toLowerCase();
      if (!key || key === excludeKey || seenKeys.has(key)) continue;
      seenKeys.add(key);
      items.push({
        value: def.name,
        label: def.name,
        color: getCategoryColor(def.name, theme, definitions),
      });
    }
    rawSections.push({
      id: grp.id,
      label: grp.name,
      groupColor: getGroupColor(grp.id, sortedGroups, theme),
      isUngrouped: false,
      items,
    });
  }

  const ungroupedItems: CategorySelectSection['items'] = [];
  for (const def of definitions) {
    if (def.groupId && validGroupIds.has(def.groupId)) continue;
    const key = def.name.trim().toLowerCase();
    if (!key || key === excludeKey || seenKeys.has(key)) continue;
    seenKeys.add(key);
    ungroupedItems.push({
      value: def.name,
      label: def.name,
      color: getCategoryColor(def.name, theme, definitions),
    });
  }

  const extraCandidates: string[] = [];
  const addCandidate = (raw?: string) => {
    const clean = raw?.trim() ?? '';
    if (!clean) return;
    const key = clean.toLowerCase();
    if (key === excludeKey || (allKey && key === allKey) || seenKeys.has(key)) return;
    seenKeys.add(key);
    extraCandidates.push(clean);
  };

  for (const extra of extraCategories) {
    addCandidate(extra);
  }
  addCandidate(currentValue);

  extraCandidates.sort((a, b) => a.localeCompare(b, 'pt-BR'));
  for (const catName of extraCandidates) {
    ungroupedItems.push({
      value: catName,
      label: catName,
      color: getCategoryColor(catName, theme, definitions),
    });
  }

  if (ungroupedItems.length > 0) {
    rawSections.push({
      id: UNGROUPED_GROUP_ID,
      label: UNGROUPED_GROUP_LABEL,
      groupColor:
        theme === 'dark'
          ? COLOR_FAMILIES.mist.representativeDark
          : COLOR_FAMILIES.mist.representativeLight,
      isUngrouped: true,
      items: ungroupedItems,
    });
  }

  const q = normalizeText(searchQuery);
  const filtered: CategorySelectSection[] = [];
  for (const section of rawSections) {
    if (!q) {
      if (section.items.length > 0) filtered.push(section);
      continue;
    }
    const groupMatches = normalizeText(section.label).includes(q);
    const items = groupMatches
      ? section.items
      : section.items.filter((item) => normalizeText(item.label).includes(q));
    if (items.length > 0) {
      filtered.push({ ...section, items });
    }
  }

  return filtered;
}

export function CategorySelect({
  id,
  value,
  onChange,
  groups,
  definitions,
  theme,
  ariaLabel,
  extraCategories,
  allOption,
  excludeCategory,
  compact = false,
  disabled = false,
  placeholder = 'Selecionar categoria',
}: CategorySelectProps) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [popoverStyle, setPopoverStyle] = useState<CSSProperties>({
    position: 'fixed',
    top: 0,
    left: 0,
    width: 260,
    maxHeight: 340,
  });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const isAllSelected = Boolean(allOption && value === allOption.value);
  const selectedLabel = isAllSelected ? (allOption?.label ?? value) : value || placeholder;
  const selectedColor = useMemo(() => {
    if (isAllSelected || !value) return null;
    return getCategoryColor(value, theme, definitions);
  }, [isAllSelected, value, theme, definitions]);

  const sections = useMemo(
    () =>
      buildCategorySelectSections({
        groups,
        definitions,
        theme,
        extraCategories,
        currentValue: value,
        allOptionValue: allOption?.value,
        excludeCategory,
        searchQuery,
      }),
    [groups, definitions, theme, extraCategories, value, allOption?.value, excludeCategory, searchQuery],
  );

  const showAllOption = useMemo(() => {
    if (!allOption) return false;
    const q = normalizeText(searchQuery);
    if (!q) return true;
    return normalizeText(allOption.label).includes(q);
  }, [allOption, searchQuery]);

  const flatOptions = useMemo<CategorySelectOption[]>(() => {
    const list: CategorySelectOption[] = [];
    if (showAllOption && allOption) {
      list.push({ value: allOption.value, label: allOption.label });
    }
    for (const section of sections) {
      for (const item of section.items) {
        list.push(item);
      }
    }
    return list;
  }, [showAllOption, allOption, sections]);

  const closeMenu = useCallback((returnFocus = false) => {
    setOpen(false);
    setSearchQuery('');
    if (returnFocus) {
      triggerRef.current?.focus({ preventScroll: true });
    }
  }, []);

  const handleSelect = useCallback(
    (nextValue: string) => {
      onChange(nextValue);
      closeMenu(true);
    },
    [onChange, closeMenu],
  );

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 8;
    const gap = 6;

    const width = Math.min(Math.max(rect.width, 240), Math.max(200, viewportW - margin * 2));
    const left = Math.min(Math.max(margin, rect.left), Math.max(margin, viewportW - width - margin));

    const spaceBelow = viewportH - rect.bottom - gap - margin;
    const spaceAbove = rect.top - gap - margin;
    const openUpward = spaceBelow < 260 && spaceAbove > spaceBelow;

    if (openUpward) {
      const maxHeight = Math.max(160, Math.min(340, spaceAbove));
      setPopoverStyle({
        position: 'fixed',
        left,
        bottom: Math.max(margin, viewportH - rect.top + gap),
        width,
        maxHeight,
      });
    } else {
      const maxHeight = Math.max(160, Math.min(340, spaceBelow));
      setPopoverStyle({
        position: 'fixed',
        left,
        top: Math.min(rect.bottom + gap, viewportH - 160 - margin),
        width,
        maxHeight,
      });
    }
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition, flatOptions.length]);

  useEffect(() => {
    if (!open) return;
    const selectedIdx = flatOptions.findIndex((opt) => opt.value === value);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
  }, [open, searchQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      closeMenu(false);
    };

    const handleScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (target && popoverRef.current?.contains(target)) {
        return;
      }
      updatePosition();
    };

    const handleResize = () => updatePosition();

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);

    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [open, closeMenu, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const el = optionRefs.current[activeIndex];
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [open, activeIndex]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (disabled) return;

    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (flatOptions.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % flatOptions.length);
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (flatOptions.length === 0) return;
      setActiveIndex((prev) => (prev - 1 + flatOptions.length) % flatOptions.length);
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const target = flatOptions[activeIndex];
      if (target) {
        handleSelect(target.value);
      }
    }
  };

  optionRefs.current = [];
  let runningIdx = 0;

  const popoverNode =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            className="cat-select-popover"
            style={popoverStyle}
            onKeyDown={handleKeyDown}
          >
            <div className="cat-select-search-wrap">
              <Search size={13} className="cat-select-search-icon" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                className="cat-select-search-input"
                placeholder="Buscar categoria ou grupo..."
                aria-label="Buscar categoria ou grupo"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="cat-select-search-clear"
                  aria-label="Limpar busca"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus({ preventScroll: true });
                  }}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              className="cat-select-listbox"
            >
              {showAllOption && allOption && (() => {
                const idx = runningIdx;
                runningIdx += 1;
                const isSelected = value === allOption.value;
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={`all:${allOption.value}`}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`cat-select-option cat-select-option-all${isActive ? ' cat-select-option-active' : ''}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(allOption.value)}
                  >
                    <span className="cat-select-option-label">{allOption.label}</span>
                    {isSelected && <Check size={14} className="cat-select-check" aria-hidden="true" />}
                  </button>
                );
              })()}

              {sections.map((section) => (
                <div
                  key={section.id}
                  role="group"
                  aria-label={section.label}
                  className="cat-select-group"
                >
                  <div className="cat-select-group-header">
                    <span
                      className="cat-select-group-swatch"
                      style={{ backgroundColor: section.groupColor }}
                      aria-hidden="true"
                    />
                    <span>{section.label}</span>
                  </div>
                  {section.items.map((item) => {
                    const idx = runningIdx;
                    runningIdx += 1;
                    const isSelected = value === item.value;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={`${section.id}:${item.value}`}
                        ref={(el) => {
                          optionRefs.current[idx] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        className={`cat-select-option${isActive ? ' cat-select-option-active' : ''}`}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => handleSelect(item.value)}
                      >
                        <span
                          className="cat-select-dot cat-select-dot-option"
                          style={{ backgroundColor: item.color }}
                          aria-hidden="true"
                        />
                        <span className="cat-select-option-label">{item.label}</span>
                        {isSelected && (
                          <Check size={14} className="cat-select-check" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}

              {flatOptions.length === 0 && (
                <div className="cat-select-empty">Nenhuma categoria encontrada.</div>
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        className={`glass-input cat-select-trigger${compact ? ' cat-select-trigger-compact' : ''}`}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        onKeyDown={handleKeyDown}
      >
        <span className="cat-select-trigger-content">
          {selectedColor && (
            <span
              className="cat-select-dot"
              style={{ backgroundColor: selectedColor }}
              aria-hidden="true"
            />
          )}
          <span className="cat-select-label">{selectedLabel}</span>
        </span>
        <ChevronDown
          size={14}
          className={`cat-select-chevron${open ? ' cat-select-chevron-open' : ''}`}
          aria-hidden="true"
        />
      </button>
      {popoverNode}
    </>
  );
}
