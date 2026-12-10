export type PhaseId = string;

export interface PhaseGroup {
  id: PhaseId;
  title: string;
}

export type FilterSelectionMode = 'single' | 'multi';

export interface FilterOption {
  id: string;
  label: string;
  hint?: string;
}

export interface FilterVisibilityCondition {
  paramId: string;
  /**
   * Empty array = show when parent has ANY selected option.
   * Non-empty array = show when parent has AT LEAST ONE of these option IDs selected.
   */
  optionIds: string[];
}

export interface FilterParamDefinition {
  id: string;
  label: string;
  selectionMode: FilterSelectionMode;
  options: FilterOption[];
  defaultValue: string[];
  showWhen?: FilterVisibilityCondition;
}

export type FilterValues = Record<string, string[]>;

export interface ConditionItem {
  id: string;
  title: string;
  description: string;
  phase: PhaseId;
  order: number;
  createdBy: string;
  updatedAtIso: string;
}

export interface CombinationRule {
  comboKey: string;
  filterValues: FilterValues;
  conditionIds: string[];
  updatedAtIso: string;
}

export type CombinationRulesMap = Record<string, CombinationRule>;

export interface ContactProfile {
  id: string;
  name: string;
  order: number;
  isDefault: boolean;
  filterSchema: FilterParamDefinition[];
  groups: PhaseGroup[];
}

export const DEFAULT_CONTACT_ID = 'kontakt-55-1';
export const DEFAULT_CONTACT_NAME = 'Kontakt 55/1';
export const EMPTY_COMBO_KEY = '__ALL__';

export type FeedbackCategory = 'NAPAD' | 'CHYBA' | 'PODMINKA' | 'JINE';

export interface FeedbackEntry {
  id: string;
  category: FeedbackCategory;
  rating: number;
  message: string;
  authorName: string;
  createdBy: string;
  createdAtIso: string;
}

export const FEEDBACK_CATEGORIES: {
  id: FeedbackCategory;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'NAPAD', label: 'Nápad na vylepšení', shortLabel: 'Nápad' },
  { id: 'CHYBA', label: 'Chyba / problém', shortLabel: 'Chyba' },
  { id: 'PODMINKA', label: 'Chybějící podmínka', shortLabel: 'Podmínka' },
  { id: 'JINE', label: 'Obecná zpráva', shortLabel: 'Ostatní' },
];

export const DEFAULT_GROUPS: PhaseGroup[] = [
  { id: 'skupina-1', title: 'Příprava a podklady' },
  { id: 'skupina-2', title: 'Žádost a smlouva' },
  { id: 'skupina-3', title: 'Projekt a povolení' },
  { id: 'skupina-4', title: 'Realizace a měření' },
  { id: 'skupina-5', title: 'Uvedení do provozu' },
];

export function createStarterFilterSchema(): FilterParamDefinition[] {
  return [
    {
      id: 'typ_odberatele',
      label: 'Typ odběratele',
      selectionMode: 'single',
      options: [
        { id: 'odberatel', label: 'Odběratel' },
        { id: 'lds', label: 'LDS' },
      ],
      defaultValue: ['odberatel'],
    },
    {
      id: 'napeti',
      label: 'Napěťová hladina',
      selectionMode: 'single',
      options: [
        { id: 'nn', label: 'NN', hint: '0,4 kV' },
        { id: 'vn', label: 'VN', hint: '22 / 35 kV' },
      ],
      defaultValue: ['nn'],
    },
    {
      id: 'typ_zdroje',
      label: 'Typ zdroje',
      selectionMode: 'multi',
      options: [
        { id: 'fve', label: 'FVE' },
        { id: 'zue', label: 'ZUE' },
        { id: 'kgj', label: 'KGJ' },
        { id: 'spotrebic', label: 'Spotřebič' },
      ],
      defaultValue: [],
    },
    {
      id: 'vykon_pi',
      label: 'Výkon Pi',
      selectionMode: 'single',
      options: [
        { id: 'do_100', label: 'do 100 kW' },
        { id: 'nad_100', label: 'nad 100 kW' },
        { id: 'nad_1000', label: 'nad 1000 kW' },
      ],
      defaultValue: ['do_100'],
      showWhen: {
        paramId: 'typ_zdroje',
        optionIds: ['fve', 'zue', 'kgj'],
      },
    },
  ];
}

export function hasVisibilityCycle(schema: FilterParamDefinition[]): boolean {
  const byId = new Map(schema.map((p) => [p.id, p]));
  const state = new Map<string, number>();

  const dfs = (id: string): boolean => {
    const cur = state.get(id) ?? 0;
    if (cur === 1) return true;
    if (cur === 2) return false;
    state.set(id, 1);
    const param = byId.get(id);
    const parentId = param?.showWhen?.paramId;
    if (parentId && byId.has(parentId) && dfs(parentId)) {
      return true;
    }
    state.set(id, 2);
    return false;
  };

  for (const param of schema) {
    if (dfs(param.id)) return true;
  }
  return false;
}

export function isParamVisible(
  param: FilterParamDefinition,
  values: FilterValues,
  schema: FilterParamDefinition[],
  visited: Set<string> = new Set()
): boolean {
  if (!param.showWhen) return true;
  const parentId = param.showWhen.paramId;
  if (!parentId || parentId === param.id || visited.has(param.id)) {
    return true;
  }
  const parent = schema.find((p) => p.id === parentId);
  if (!parent) {
    return true;
  }
  const nextVisited = new Set(visited);
  nextVisited.add(param.id);
  if (!isParamVisible(parent, values, schema, nextVisited)) {
    return false;
  }

  const parentValues = values[parentId] ?? [];
  const targetOpts = param.showWhen.optionIds ?? [];

  if (targetOpts.length === 0) {
    return parentValues.length > 0;
  }
  return targetOpts.some((id) => parentValues.includes(id));
}

function areArraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function normalizeFilterValues(
  values: FilterValues,
  schema: FilterParamDefinition[]
): FilterValues {
  let working: FilterValues = {};
  for (const param of schema) {
    const cur = values[param.id];
    working[param.id] = Array.isArray(cur) ? [...cur] : [];
  }

  const maxPasses = Math.max(1, schema.length + 1);
  for (let pass = 0; pass < maxPasses; pass += 1) {
    let changed = false;
    const next: FilterValues = {};

    for (const param of schema) {
      const validIds = new Set(param.options.map((o) => o.id));
      const visible = isParamVisible(param, working, schema);
      let normalized: string[];

      if (!visible) {
        normalized = [];
      } else {
        const filteredCurrent: string[] = [];
        const seen = new Set<string>();
        for (const id of working[param.id] ?? []) {
          if (validIds.has(id) && !seen.has(id)) {
            seen.add(id);
            filteredCurrent.push(id);
          }
        }

        if (param.selectionMode === 'single') {
          if (param.options.length === 0) {
            normalized = [];
          } else if (filteredCurrent.length > 0) {
            normalized = [filteredCurrent[0]];
          } else {
            const validDefault = param.defaultValue.find((id) => validIds.has(id));
            normalized = [validDefault ?? param.options[0].id];
          }
        } else {
          normalized = filteredCurrent;
        }
      }

      if (!areArraysEqual(working[param.id] ?? [], normalized)) {
        changed = true;
      }
      next[param.id] = normalized;
    }

    working = next;
    if (!changed) break;
  }

  return working;
}

export function getDefaultFilterValues(schema: FilterParamDefinition[]): FilterValues {
  const initial: FilterValues = {};
  for (const param of schema) {
    initial[param.id] = [...param.defaultValue];
  }
  return normalizeFilterValues(initial, schema);
}

/**
 * Computes a deterministic canonical key for the currently selected visible filter combination.
 */
export function getCombinationKey(
  values: FilterValues,
  schema: FilterParamDefinition[]
): string {
  const normalized = normalizeFilterValues(values, schema);
  const parts: string[] = [];

  const sortedParams = [...schema].sort((a, b) => a.id.localeCompare(b.id));
  for (const param of sortedParams) {
    if (!isParamVisible(param, normalized, schema)) continue;
    const selected = [...(normalized[param.id] ?? [])].sort();
    if (selected.length > 0) {
      parts.push(`${param.id}=${selected.join(',')}`);
    }
  }

  return parts.length > 0 ? parts.join('|') : EMPTY_COMBO_KEY;
}

export interface CombinationSummaryChip {
  paramId: string;
  paramLabel: string;
  optionLabels: string[];
}

export function formatCombinationSummary(
  values: FilterValues,
  schema: FilterParamDefinition[]
): CombinationSummaryChip[] {
  const normalized = normalizeFilterValues(values, schema);
  const chips: CombinationSummaryChip[] = [];

  for (const param of schema) {
    if (!isParamVisible(param, normalized, schema)) continue;
    const selected = normalized[param.id] ?? [];
    if (selected.length === 0) continue;
    const optMap = new Map(param.options.map((o) => [o.id, o.label]));
    const optionLabels = selected
      .map((id) => optMap.get(id))
      .filter((l): l is string => Boolean(l));
    if (optionLabels.length > 0) {
      chips.push({
        paramId: param.id,
        paramLabel: param.label,
        optionLabels,
      });
    }
  }

  return chips;
}

export function formatCombinationLabel(
  values: FilterValues,
  schema: FilterParamDefinition[]
): string {
  const chips = formatCombinationSummary(values, schema);
  if (chips.length === 0) return 'Vše (bez filtru)';
  return chips.map((c) => `${c.paramLabel}: ${c.optionLabels.join(', ')}`).join(' · ');
}

export function makeUniqueId(prefix: string, usedIds?: Set<string>): string {
  const make = () =>
    `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  let candidate = make();
  if (usedIds) {
    while (usedIds.has(candidate)) {
      candidate = make();
    }
  }
  return candidate;
}

/**
 * Deterministic short hash (safe for Firestore document IDs).
 */
export function hashComboKey(comboKey: string): string {
  let h1 = 0xdeadbeef ^ comboKey.length;
  let h2 = 0x41c6ce57 ^ comboKey.length;
  for (let i = 0; i < comboKey.length; i += 1) {
    const ch = comboKey.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(36)}${(h1 >>> 0).toString(36)}`;
}
