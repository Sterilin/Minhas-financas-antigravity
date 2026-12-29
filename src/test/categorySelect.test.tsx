import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  CategorySelect,
  buildCategorySelectSections,
} from '@/components/ui/CategorySelect';
import { UNGROUPED_GROUP_ID, UNGROUPED_GROUP_LABEL } from '@/services/analytics/categoryColors';
import type { CategoryDefinition, CategoryGroup } from '@/types/schemas';

const GROUPS: CategoryGroup[] = [
  { id: 'grp_mobility', name: 'Mobilidade', colorFamily: 'sky', order: 2 },
  { id: 'grp_food', name: 'Alimentação', colorFamily: 'mint', order: 0 },
  { id: 'grp_edu', name: 'Educação', colorFamily: 'lavender', order: 1 },
];

const DEFS: CategoryDefinition[] = [
  { name: 'Mercado', groupId: 'grp_food', color: '#4EA282', darkColor: '#30D158' },
  { name: 'Restaurante', groupId: 'grp_food', color: '#6FBC9B', darkColor: '#58D68D' },
  { name: 'Curso', groupId: 'grp_edu', color: '#8B7BC8', darkColor: '#A78BFA' },
  { name: 'Transporte', groupId: 'grp_mobility', color: '#6398C8', darkColor: '#38BDF8' },
  { name: 'Outros', groupId: undefined, color: '#96A3B2', darkColor: '#7C8594' },
  { name: 'Sem Categoria', groupId: undefined, color: '#B4BFC9', darkColor: '#626A77' },
];

describe('buildCategorySelectSections', () => {
  it('ordena grupos por order, mantém Outros / Sem Grupo no final e respeita cores Claro/Escuro', () => {
    const light = buildCategorySelectSections({
      groups: GROUPS,
      definitions: DEFS,
      theme: 'light',
    });

    expect(light.map((s) => s.id)).toEqual([
      'grp_food',
      'grp_edu',
      'grp_mobility',
      UNGROUPED_GROUP_ID,
    ]);
    expect(light[3].label).toBe(UNGROUPED_GROUP_LABEL);
    expect(light[3].isUngrouped).toBe(true);
    expect(light[0].items[0].color).toBe('#4EA282');
    expect(light[1].items[0].color).toBe('#8B7BC8');

    const dark = buildCategorySelectSections({
      groups: GROUPS,
      definitions: DEFS,
      theme: 'dark',
    });
    expect(dark[0].items[0].color).toBe('#30D158');
    expect(dark[1].items[0].color).toBe('#A78BFA');
  });

  it('não injeta categorias padrão fantasmas (ex.: Educação após renomeada para Curso) e deduplica extras', () => {
    const sections = buildCategorySelectSections({
      groups: GROUPS,
      definitions: DEFS,
      theme: 'light',
      extraCategories: ['mercado', 'Antiga Legacy'],
    });
    const allNames = sections.flatMap((s) => s.items.map((i) => i.label));

    expect(allNames).toContain('Curso');
    expect(allNames).not.toContain('Educação');
    expect(allNames.filter((n) => n.toLowerCase() === 'mercado')).toHaveLength(1);
    expect(allNames).toContain('Antiga Legacy');
    expect(sections[sections.length - 1].id).toBe(UNGROUPED_GROUP_ID);
  });

  it('exclui categoria em exclusão e suporta busca sem acentos por nome de categoria ou grupo', () => {
    const withoutCourse = buildCategorySelectSections({
      groups: GROUPS,
      definitions: DEFS,
      theme: 'light',
      excludeCategory: 'Curso',
    });
    expect(withoutCourse.flatMap((s) => s.items.map((i) => i.label))).not.toContain('Curso');

    const byGroup = buildCategorySelectSections({
      groups: GROUPS,
      definitions: DEFS,
      theme: 'light',
      searchQuery: 'alimentacao',
    });
    expect(byGroup).toHaveLength(1);
    expect(byGroup[0].label).toBe('Alimentação');
    expect(byGroup[0].items.map((i) => i.label)).toEqual(['Mercado', 'Restaurante']);

    const byItem = buildCategorySelectSections({
      groups: GROUPS,
      definitions: DEFS,
      theme: 'light',
      searchQuery: 'transp',
    });
    expect(byItem).toHaveLength(1);
    expect(byItem[0].items.map((i) => i.label)).toEqual(['Transporte']);
  });
});

describe('CategorySelect UI', () => {
  it('exibe bolinha colorida fechada, abre portal agrupado em document.body, busca e seleciona opção', () => {
    const onChange = vi.fn();
    render(
      <CategorySelect
        value="Mercado"
        onChange={onChange}
        groups={GROUPS}
        definitions={DEFS}
        theme="light"
        ariaLabel="Categoria de teste"
        compact
      />,
    );

    const trigger = screen.getByRole('combobox', { name: 'Categoria de teste' });
    expect(trigger).toHaveTextContent('Mercado');
    expect(trigger.querySelector('.cat-select-dot')).toHaveStyle({ backgroundColor: '#4EA282' });

    fireEvent.click(trigger);

    const listbox = screen.getByRole('listbox', { name: 'Categoria de teste' });
    expect(document.body.contains(listbox)).toBe(true);

    const foodGroup = within(listbox).getByRole('group', { name: 'Alimentação' });
    expect(foodGroup.querySelector('.cat-select-group-swatch')).toBeInTheDocument();

    const searchInput = screen.getByRole('textbox', { name: 'Buscar categoria ou grupo' });
    fireEvent.change(searchInput, { target: { value: 'cur' } });

    expect(within(listbox).queryByRole('option', { name: 'Mercado' })).not.toBeInTheDocument();
    const courseOption = within(listbox).getByRole('option', { name: 'Curso' });
    expect(courseOption.querySelector('.cat-select-dot')).toHaveStyle({
      backgroundColor: '#8B7BC8',
    });

    fireEvent.click(courseOption);
    expect(onChange).toHaveBeenCalledWith('Curso');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('suporta allOption e fecha com Escape', () => {
    const onChange = vi.fn();
    render(
      <CategorySelect
        value="all"
        onChange={onChange}
        groups={GROUPS}
        definitions={DEFS}
        theme="dark"
        ariaLabel="Filtrar por categoria"
        allOption={{ value: 'all', label: 'Todas as categorias' }}
      />,
    );

    const trigger = screen.getByRole('combobox', { name: 'Filtrar por categoria' });
    expect(trigger).toHaveTextContent('Todas as categorias');
    expect(trigger.querySelector('.cat-select-dot')).not.toBeInTheDocument();

    fireEvent.click(trigger);
    const listbox = screen.getByRole('listbox', { name: 'Filtrar por categoria' });
    expect(within(listbox).getByRole('option', { name: 'Todas as categorias' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    fireEvent.keyDown(listbox, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
