export type CustomerType = 'LDS' | 'ODBERATEL';
export type VoltageLevel = 'NN' | 'VN';
export type PiRange = 'DO_100' | 'NAD_100' | 'NAD_400' | 'NAD_1000';
export type RvRange = 'DO_1MW' | 'NAD_1MW';
export type RpRange = 'DO_1000' | 'NAD_1000';
export type YesNo = 'ANO' | 'NE';
export type VyrobnaType =
  | 'FVE'
  | 'ZUE'
  | 'FVE_ZUE_SPOLECNY'
  | 'FVE_ZUE_SAMOSTATNE'
  | 'KGJ_SYNCHRONNI'
  | 'KGJ_NESYNCHRONNI'
  | 'KGJ_KOMBINACE'
  | 'SPOTREBIC';

export type BuiltInPhaseId =
  | 'FAZE_1_PRIPRAVA'
  | 'FAZE_2_ZADOST_SOP'
  | 'FAZE_3_PROJEKT_POVOLENI'
  | 'FAZE_4_REALIZACE_MERENI'
  | 'FAZE_5_UVEDENI_DO_PROVOZU'
  | 'FAZE_6_OTE_OBCHODNIK';

export const BUILTIN_PHASE_IDS: readonly BuiltInPhaseId[] = [
  'FAZE_1_PRIPRAVA',
  'FAZE_2_ZADOST_SOP',
  'FAZE_3_PROJEKT_POVOLENI',
  'FAZE_4_REALIZACE_MERENI',
  'FAZE_5_UVEDENI_DO_PROVOZU',
  'FAZE_6_OTE_OBCHODNIK',
];

export type PhaseId = string;

export interface PhaseGroup {
  id: PhaseId;
  title: string;
}

export interface PlantConfig {
  customerType: CustomerType;
  voltage: VoltageLevel;
  rp: RpRange;
  svr: boolean;
  vyrobnaTypes: VyrobnaType[];
  pi: PiRange | null;
  rv: RvRange | null;
}

export type FilterSelectionMode = 'single' | 'multi';
export type FilterEmptyItemBehavior = 'all' | 'none';

export interface FilterOption {
  id: string;
  label: string;
  hint?: string;
}

export interface FilterVisibilityCondition {
  paramId: string;
  mode: 'any' | 'includes_any' | 'includes_all';
  optionIds?: string[];
}

export interface FilterParamDefinition {
  id: string;
  label: string;
  selectionMode: FilterSelectionMode;
  emptyItemBehavior: FilterEmptyItemBehavior;
  options: FilterOption[];
  defaultValue: string[];
  showWhen?: FilterVisibilityCondition;
  sectionTitle?: string;
  specialWidget?: 'vyrobna_composite';
}

export type FilterValues = Record<string, string[]>;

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

export const LEGACY_VYROBNA_OPTION_IDS: readonly VyrobnaType[] = [
  'FVE',
  'ZUE',
  'FVE_ZUE_SPOLECNY',
  'FVE_ZUE_SAMOSTATNE',
  'KGJ_SYNCHRONNI',
  'KGJ_KOMBINACE',
  'KGJ_NESYNCHRONNI',
];

export interface ChecklistItemTemplate {
  id: string;
  title: string;
  variant?: string;
  variants?: string[];
  description: string;
  phase: PhaseId;
  order: number;
  reference: string;
  deadlineBadge: string;
  mandatory: boolean;
  customerTypes: CustomerType[];
  voltages: VoltageLevel[];
  piRanges: PiRange[];
  rvRanges: RvRange[];
  rpRanges: RpRange[];
  svrFilter: YesNo[];
  vyrobnaTypes: VyrobnaType[];
  filterValues?: FilterValues;
  createdBy: string;
  updatedAtIso: string;
}

export interface SavedProject {
  id: string;
  name: string;
  contractNumber: string;
  eanCode: string;
  customerType: CustomerType;
  voltage: VoltageLevel;
  pi: PiRange | null;
  rv: RvRange | null;
  rp: RpRange;
  svr: boolean;
  vyrobnaTypes: VyrobnaType[];
  checkedIds: string[];
  itemNotes: Record<string, string>;
  createdBy: string;
  createdAtIso: string;
  updatedAtIso: string;
}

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

export const CUSTOMER_TYPES: {
  id: CustomerType;
  label: string;
}[] = [
  { id: 'LDS', label: 'LDS' },
  { id: 'ODBERATEL', label: 'Odběratel' },
];

export const VOLTAGE_LEVELS: {
  id: VoltageLevel;
  label: string;
  sub: string;
}[] = [
  { id: 'NN', label: 'NN', sub: '0,4 kV' },
  { id: 'VN', label: 'VN', sub: '22 / 35 kV' },
];

export const PI_RANGES: {
  id: PiRange;
  label: string;
}[] = [
  { id: 'DO_100', label: 'do 100 kW' },
  { id: 'NAD_100', label: 'nad 100 kW' },
  { id: 'NAD_400', label: 'nad 400 kW' },
  { id: 'NAD_1000', label: 'nad 1000 kW' },
];

export const RV_RANGES: {
  id: RvRange;
  label: string;
}[] = [
  { id: 'DO_1MW', label: 'do 1 MW' },
  { id: 'NAD_1MW', label: 'nad 1 MW' },
];

export const RP_RANGES: {
  id: RpRange;
  label: string;
}[] = [
  { id: 'DO_1000', label: 'do 1000 kW' },
  { id: 'NAD_1000', label: 'nad 1000 kW' },
];

export function normalizeLegacyRpId(id: string): string {
  return id === 'DO_100' || id === 'NAD_100' ? 'DO_1000' : id;
}

export function migrateLegacyRpList(values: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of values) {
    if (typeof raw !== 'string' || !raw) continue;
    const normalized = normalizeLegacyRpId(raw);
    if (!seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out;
}

export const YES_NO_OPTIONS: {
  id: YesNo;
  label: string;
}[] = [
  { id: 'ANO', label: 'Ano' },
  { id: 'NE', label: 'Ne' },
];

export const VYROBNA_TYPES: {
  id: VyrobnaType;
  label: string;
  group: 'FVE' | 'ZUE' | 'FVE_ZUE' | 'KGJ' | 'SPOTREBIC';
}[] = [
  { id: 'FVE', label: 'FVE', group: 'FVE' },
  { id: 'ZUE', label: 'ZUE', group: 'ZUE' },
  { id: 'FVE_ZUE_SPOLECNY', label: 'FVE + ZUE · společný střídač', group: 'FVE_ZUE' },
  { id: 'FVE_ZUE_SAMOSTATNE', label: 'FVE + ZUE · samostatně', group: 'FVE_ZUE' },
  { id: 'KGJ_SYNCHRONNI', label: 'KGJ / bioplyn / diesel · synchronní', group: 'KGJ' },
  { id: 'KGJ_KOMBINACE', label: 'KGJ / bioplyn / diesel · kombinace', group: 'KGJ' },
  { id: 'KGJ_NESYNCHRONNI', label: 'KGJ / bioplyn / diesel · nesynchronní', group: 'KGJ' },
  { id: 'SPOTREBIC', label: 'Spotřebič', group: 'SPOTREBIC' },
];

export const PHASES: {
  id: PhaseId;
  step: number;
  title: string;
  subtitle: string;
}[] = [
  {
    id: 'FAZE_1_PRIPRAVA',
    step: 1,
    title: 'Příprava a podklady',
    subtitle: 'Kapacita sítě, vlastnictví, schémata',
  },
  {
    id: 'FAZE_2_ZADOST_SOP',
    step: 2,
    title: 'Žádost a Smlouva o připojení',
    subtitle: 'Distribuční portál, SoP / SoBS',
  },
  {
    id: 'FAZE_3_PROJEKT_POVOLENI',
    step: 3,
    title: 'Projekt a povolení',
    subtitle: 'PD, telemetrie, stavební řízení, licence ERÚ',
  },
  {
    id: 'FAZE_4_REALIZACE_MERENI',
    step: 4,
    title: 'Realizace, měření a revize',
    subtitle: 'Rozváděč, ochrany, HDO / ŘJ, výchozí revize',
  },
  {
    id: 'FAZE_5_UVEDENI_DO_PROVOZU',
    step: 5,
    title: 'RfG a uvedení do provozu',
    subtitle: 'Dokument VM, zkoušky, 4Q elektroměr, UPOS / UTP',
  },
  {
    id: 'FAZE_6_OTE_OBCHODNIK',
    step: 6,
    title: 'OTE a obchodník',
    subtitle: 'Výrobní EAN, odchylka, trvalý provoz',
  },
];

export function createDefaultKontakt551FilterSchema(): FilterParamDefinition[] {
  return [
    {
      id: 'customerType',
      label: 'Typ odběratele',
      selectionMode: 'single',
      emptyItemBehavior: 'all',
      options: CUSTOMER_TYPES.map((ct) => ({ id: ct.id, label: ct.label })),
      defaultValue: ['ODBERATEL'],
    },
    {
      id: 'voltage',
      label: 'Napěťová hladina',
      selectionMode: 'single',
      emptyItemBehavior: 'all',
      options: VOLTAGE_LEVELS.map((v) => ({ id: v.id, label: v.label, hint: v.sub })),
      defaultValue: ['NN'],
    },
    {
      id: 'rp',
      label: 'Rp',
      selectionMode: 'single',
      emptyItemBehavior: 'all',
      options: RP_RANGES.map((r) => ({ id: r.id, label: r.label })),
      defaultValue: ['DO_1000'],
    },
    {
      id: 'svr',
      label: 'SVR',
      selectionMode: 'single',
      emptyItemBehavior: 'all',
      options: YES_NO_OPTIONS.map((o) => ({ id: o.id, label: o.label })),
      defaultValue: ['NE'],
    },
    {
      id: 'vyrobnaTypes',
      label: 'Typ výrobny',
      sectionTitle: 'Výrobna',
      selectionMode: 'multi',
      emptyItemBehavior: 'none',
      specialWidget: 'vyrobna_composite',
      options: VYROBNA_TYPES.map((vt) => ({ id: vt.id, label: vt.label })),
      defaultValue: [],
    },
    {
      id: 'pi',
      label: 'Pi',
      sectionTitle: 'Výrobna',
      selectionMode: 'single',
      emptyItemBehavior: 'all',
      showWhen: {
        paramId: 'vyrobnaTypes',
        mode: 'includes_any',
        optionIds: [...LEGACY_VYROBNA_OPTION_IDS],
      },
      options: PI_RANGES.map((p) => ({ id: p.id, label: p.label })),
      defaultValue: ['DO_100'],
    },
    {
      id: 'rv',
      label: 'Rv',
      sectionTitle: 'Výrobna',
      selectionMode: 'single',
      emptyItemBehavior: 'all',
      showWhen: {
        paramId: 'vyrobnaTypes',
        mode: 'includes_any',
        optionIds: [...LEGACY_VYROBNA_OPTION_IDS],
      },
      options: RV_RANGES.map((r) => ({ id: r.id, label: r.label })),
      defaultValue: ['DO_1MW'],
    },
  ];
}

const KGJ_OPTION_IDS = ['KGJ_SYNCHRONNI', 'KGJ_KOMBINACE', 'KGJ_NESYNCHRONNI'] as const;

export function hasFullLegacyVyrobnaOptions(param: FilterParamDefinition): boolean {
  if (param.specialWidget !== 'vyrobna_composite' || param.selectionMode !== 'multi') {
    return false;
  }
  const ids = new Set(param.options.map((o) => o.id));
  return LEGACY_VYROBNA_OPTION_IDS.every((id) => ids.has(id));
}

export function normalizeVyrobnaCompositeSelection(types: Iterable<string>): string[] {
  const set = new Set<string>(types);
  const hasFve = set.has('FVE');
  const hasZue = set.has('ZUE');
  const hasKgj = KGJ_OPTION_IDS.some((t) => set.has(t));

  if (hasFve && hasZue) {
    if (!set.has('FVE_ZUE_SPOLECNY') && !set.has('FVE_ZUE_SAMOSTATNE')) {
      set.add('FVE_ZUE_SPOLECNY');
    } else if (set.has('FVE_ZUE_SPOLECNY') && set.has('FVE_ZUE_SAMOSTATNE')) {
      set.delete('FVE_ZUE_SAMOSTATNE');
    }
  } else {
    set.delete('FVE_ZUE_SPOLECNY');
    set.delete('FVE_ZUE_SAMOSTATNE');
  }

  if (hasKgj) {
    if (set.has('KGJ_NESYNCHRONNI')) {
      set.delete('KGJ_SYNCHRONNI');
      set.delete('KGJ_KOMBINACE');
    } else if (hasFve || hasZue) {
      set.add('KGJ_KOMBINACE');
      set.delete('KGJ_SYNCHRONNI');
    } else {
      set.add('KGJ_SYNCHRONNI');
      set.delete('KGJ_KOMBINACE');
    }
  }

  return Array.from(set);
}

export function hasVisibilityCycle(schema: FilterParamDefinition[]): boolean {
  const byId = new Map(schema.map((p) => [p.id, p]));
  const state = new Map<string, number>(); // 0/undefined = unvisited, 1 = visiting, 2 = visited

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

  if (param.showWhen.mode === 'any') {
    return parentValues.length > 0;
  }
  if (param.showWhen.mode === 'includes_any') {
    return targetOpts.length > 0 && targetOpts.some((id) => parentValues.includes(id));
  }
  if (param.showWhen.mode === 'includes_all') {
    return targetOpts.length > 0 && targetOpts.every((id) => parentValues.includes(id));
  }
  return true;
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
          normalized = hasFullLegacyVyrobnaOptions(param)
            ? normalizeVyrobnaCompositeSelection(filteredCurrent).filter((id) => validIds.has(id))
            : filteredCurrent;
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

export function legacyItemToFilterValues(item: {
  customerTypes?: CustomerType[];
  voltages?: VoltageLevel[];
  rpRanges?: RpRange[];
  svrFilter?: YesNo[];
  vyrobnaTypes?: VyrobnaType[];
  piRanges?: PiRange[];
  rvRanges?: RvRange[];
}): FilterValues {
  const values: FilterValues = {};
  if (item.customerTypes && item.customerTypes.length > 0) {
    values.customerType = [...item.customerTypes];
  }
  if (item.voltages && item.voltages.length > 0) {
    values.voltage = [...item.voltages];
  }
  if (item.rpRanges && item.rpRanges.length > 0) {
    const migratedRp = migrateLegacyRpList(item.rpRanges);
    if (migratedRp.length > 0) {
      values.rp = migratedRp;
    }
  }
  if (item.svrFilter && item.svrFilter.length > 0) {
    values.svr = [...item.svrFilter];
  }
  if (item.vyrobnaTypes && item.vyrobnaTypes.length > 0) {
    values.vyrobnaTypes = [...item.vyrobnaTypes];
  }
  if (item.piRanges && item.piRanges.length > 0) {
    values.pi = [...item.piRanges];
  }
  if (item.rvRanges && item.rvRanges.length > 0) {
    values.rv = [...item.rvRanges];
  }
  return values;
}

export function getItemFilterValues(item: ChecklistItemTemplate): FilterValues {
  if (item.filterValues) {
    return item.filterValues;
  }
  return legacyItemToFilterValues(item);
}

const LEGACY_CT_SET = new Set<string>(['LDS', 'ODBERATEL']);
const LEGACY_VOLTAGE_SET = new Set<string>(['NN', 'VN']);
const LEGACY_RP_SET = new Set<string>(['DO_1000', 'NAD_1000']);
const LEGACY_SVR_SET = new Set<string>(['ANO', 'NE']);
const BUILTIN_VYROBNA_SET = new Set<string>([...LEGACY_VYROBNA_OPTION_IDS, 'SPOTREBIC']);
const LEGACY_PI_SET = new Set<string>(['DO_100', 'NAD_100', 'NAD_400', 'NAD_1000']);
const LEGACY_RV_SET = new Set<string>(['DO_1MW', 'NAD_1MW']);

export function splitFilterValuesForDefaultContact(filterValues: FilterValues): {
  customerTypes: CustomerType[];
  voltages: VoltageLevel[];
  rpRanges: RpRange[];
  svrFilter: YesNo[];
  vyrobnaTypes: VyrobnaType[];
  piRanges: PiRange[];
  rvRanges: RvRange[];
  customOverrides: FilterValues;
} {
  const customerTypes: CustomerType[] = [];
  const voltages: VoltageLevel[] = [];
  const rpRanges: RpRange[] = [];
  const svrFilter: YesNo[] = [];
  const vyrobnaTypes: VyrobnaType[] = [];
  const piRanges: PiRange[] = [];
  const rvRanges: RvRange[] = [];
  const customOverrides: FilterValues = {};

  for (const [paramId, rawList] of Object.entries(filterValues)) {
    if (!Array.isArray(rawList) || rawList.length === 0) continue;
    const deduped = Array.from(new Set(rawList.filter((v) => typeof v === 'string' && v.length > 0)));
    if (deduped.length === 0) continue;

    if (paramId === 'customerType') {
      const extra: string[] = [];
      for (const id of deduped) {
        if (LEGACY_CT_SET.has(id)) customerTypes.push(id as CustomerType);
        else extra.push(id);
      }
      if (extra.length > 0) customOverrides[paramId] = extra;
    } else if (paramId === 'voltage') {
      const extra: string[] = [];
      for (const id of deduped) {
        if (LEGACY_VOLTAGE_SET.has(id)) voltages.push(id as VoltageLevel);
        else extra.push(id);
      }
      if (extra.length > 0) customOverrides[paramId] = extra;
    } else if (paramId === 'rp') {
      const extra: string[] = [];
      for (const id of migrateLegacyRpList(deduped)) {
        if (LEGACY_RP_SET.has(id)) rpRanges.push(id as RpRange);
        else extra.push(id);
      }
      if (extra.length > 0) customOverrides[paramId] = extra;
    } else if (paramId === 'svr') {
      const extra: string[] = [];
      for (const id of deduped) {
        if (LEGACY_SVR_SET.has(id)) svrFilter.push(id as YesNo);
        else extra.push(id);
      }
      if (extra.length > 0) customOverrides[paramId] = extra;
    } else if (paramId === 'vyrobnaTypes') {
      const extra: string[] = [];
      for (const id of deduped) {
        if (BUILTIN_VYROBNA_SET.has(id)) vyrobnaTypes.push(id as VyrobnaType);
        else extra.push(id);
      }
      if (extra.length > 0) customOverrides[paramId] = extra;
    } else if (paramId === 'pi') {
      const extra: string[] = [];
      for (const id of deduped) {
        if (LEGACY_PI_SET.has(id)) piRanges.push(id as PiRange);
        else extra.push(id);
      }
      if (extra.length > 0) customOverrides[paramId] = extra;
    } else if (paramId === 'rv') {
      const extra: string[] = [];
      for (const id of deduped) {
        if (LEGACY_RV_SET.has(id)) rvRanges.push(id as RvRange);
        else extra.push(id);
      }
      if (extra.length > 0) customOverrides[paramId] = extra;
    } else {
      customOverrides[paramId] = deduped;
    }
  }

  return {
    customerTypes,
    voltages,
    rpRanges,
    svrFilter,
    vyrobnaTypes,
    piRanges,
    rvRanges,
    customOverrides,
  };
}

export function mergeItemWithCustomFilterOverrides(
  item: ChecklistItemTemplate,
  override: FilterValues | undefined
): ChecklistItemTemplate {
  const base = legacyItemToFilterValues(item);
  if (!override || Object.keys(override).length === 0) {
    return { ...item, filterValues: base };
  }
  const merged: FilterValues = { ...base };
  for (const [paramId, optIds] of Object.entries(override)) {
    if (!Array.isArray(optIds) || optIds.length === 0) continue;
    const prev = merged[paramId] ?? [];
    merged[paramId] =
      paramId === 'rp'
        ? migrateLegacyRpList([...prev, ...optIds])
        : Array.from(new Set([...prev, ...optIds]));
  }
  return { ...item, filterValues: merged };
}

export function getEffectiveVyrobnaMatchIds(selected: readonly string[]): string[] {
  const seed = new Set<string>(selected);
  const hasFve = seed.has('FVE');
  const hasZue = seed.has('ZUE');
  const hasFveZueSub = seed.has('FVE_ZUE_SPOLECNY') || seed.has('FVE_ZUE_SAMOSTATNE');
  if (!hasFve && !hasZue && hasFveZueSub) {
    seed.add('FVE');
    seed.add('ZUE');
  }
  const normalized = normalizeVyrobnaCompositeSelection(seed);
  if (
    normalized.includes('FVE_ZUE_SPOLECNY') ||
    normalized.includes('FVE_ZUE_SAMOSTATNE')
  ) {
    return normalized.filter((id) => id !== 'FVE' && id !== 'ZUE');
  }
  return normalized;
}

function dependsOnParam(
  candidate: FilterParamDefinition,
  targetParamId: string,
  byId: Map<string, FilterParamDefinition>,
  visited: Set<string> = new Set()
): boolean {
  if (!candidate.showWhen) return false;
  const parentId = candidate.showWhen.paramId;
  if (!parentId || parentId === candidate.id || visited.has(candidate.id)) return false;
  if (parentId === targetParamId) return true;
  const parent = byId.get(parentId);
  if (!parent) return false;
  const nextVisited = new Set(visited);
  nextVisited.add(candidate.id);
  return dependsOnParam(parent, targetParamId, byId, nextVisited);
}

export function hasNonEmptyDependentItemFilter(
  paramId: string,
  itemFilterValues: FilterValues,
  schema: FilterParamDefinition[],
  selectedParentValues?: readonly string[]
): boolean {
  const byId = new Map(schema.map((p) => [p.id, p]));
  for (const candidate of schema) {
    if (candidate.id === paramId) continue;
    if (!dependsOnParam(candidate, paramId, byId)) continue;
    if (selectedParentValues && candidate.showWhen?.paramId === paramId) {
      if (!isParamVisible(candidate, { [paramId]: [...selectedParentValues] }, schema)) {
        continue;
      }
    }
    const validChildIds = new Set(candidate.options.map((o) => o.id));
    const childAllowed = (itemFilterValues[candidate.id] ?? []).filter((id) =>
      validChildIds.has(id)
    );
    if (childAllowed.length > 0) {
      return true;
    }
  }
  return false;
}

export function matchesFilterConfig(
  item: ChecklistItemTemplate,
  values: FilterValues,
  schema: FilterParamDefinition[]
): boolean {
  const itemFilterValues = getItemFilterValues(item);

  for (const param of schema) {
    const validIds = new Set(param.options.map((o) => o.id));
    const visible = isParamVisible(param, values, schema);
    const rawSelected = visible
      ? (values[param.id] ?? []).filter((id) => validIds.has(id))
      : [];
    const selected = hasFullLegacyVyrobnaOptions(param)
      ? getEffectiveVyrobnaMatchIds(rawSelected).filter((id) => validIds.has(id))
      : rawSelected;
    const itemAllowed = (itemFilterValues[param.id] ?? []).filter((id) => validIds.has(id));

    if (param.emptyItemBehavior === 'none') {
      if (itemAllowed.length === 0) {
        const impliedNonEmpty = hasNonEmptyDependentItemFilter(
          param.id,
          itemFilterValues,
          schema
        );
        if (impliedNonEmpty) {
          if (selected.length === 0) return false;
        } else if (selected.length > 0) {
          return false;
        }
      } else if (!itemAllowed.some((v) => selected.includes(v))) {
        return false;
      }
    } else {
      if (itemAllowed.length > 0) {
        if (selected.length === 0 || !itemAllowed.some((v) => selected.includes(v))) {
          return false;
        }
      }
    }
  }

  return true;
}

export function matchesPlantConfig(
  item: ChecklistItemTemplate,
  config: PlantConfig
): boolean {
  if (item.customerTypes.length > 0 && !item.customerTypes.includes(config.customerType)) {
    return false;
  }
  if (item.voltages.length > 0 && !item.voltages.includes(config.voltage)) {
    return false;
  }
  if (item.rpRanges.length > 0) {
    const normalizedItemRp = migrateLegacyRpList(item.rpRanges);
    const normalizedConfigRp = normalizeLegacyRpId(config.rp);
    if (!normalizedItemRp.includes(normalizedConfigRp)) {
      return false;
    }
  }
  if (item.svrFilter.length > 0 && !item.svrFilter.includes(config.svr ? 'ANO' : 'NE')) {
    return false;
  }
  const effectiveVyrobna = getEffectiveVyrobnaMatchIds(config.vyrobnaTypes);
  const hasGeneratorVyrobna = effectiveVyrobna.some((id) => id !== 'SPOTREBIC');
  if (item.vyrobnaTypes.length === 0) {
    const hasDependentPowerFilter = item.piRanges.length > 0 || item.rvRanges.length > 0;
    if (hasDependentPowerFilter) {
      if (!hasGeneratorVyrobna) {
        return false;
      }
    } else if (effectiveVyrobna.length > 0) {
      return false;
    }
  } else if (!item.vyrobnaTypes.some((t) => effectiveVyrobna.includes(t))) {
    return false;
  }
  if (item.piRanges.length > 0) {
    if (!hasGeneratorVyrobna || !config.pi || !item.piRanges.includes(config.pi)) {
      return false;
    }
  }
  if (item.rvRanges.length > 0) {
    if (!hasGeneratorVyrobna || !config.rv || !item.rvRanges.includes(config.rv)) {
      return false;
    }
  }
  return true;
}

export interface MergedChecklistItem {
  key: string;
  primaryItem: ChecklistItemTemplate;
  sourceItems: ChecklistItemTemplate[];
  sourceIds: string[];
  phase: PhaseId;
  order: number;
  title: string;
  variants: string[];
  displayTitle: string;
}

export function normalizeConditionTitleKey(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function formatConditionTitle(title: string, variants: readonly string[]): string {
  const cleanTitle = title.trim();
  const cleanVariants = variants.map((v) => v.trim()).filter(Boolean);
  if (cleanVariants.length === 0) return cleanTitle;
  return `${cleanTitle} (${cleanVariants.join(' + ')})`;
}

export function getItemVariants(item: {
  variant?: string;
  variants?: readonly string[];
}): string[] {
  const rawList = Array.isArray(item.variants)
    ? item.variants
    : item.variant
      ? [item.variant]
      : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawList) {
    const clean = typeof raw === 'string' ? raw.trim() : '';
    if (!clean) continue;
    const key = clean.replace(/\s+/g, ' ').toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

export function mergeDuplicateChecklistItems(
  items: readonly ChecklistItemTemplate[]
): MergedChecklistItem[] {
  const sorted = [...items].sort((a, b) => a.order - b.order);
  const merged: MergedChecklistItem[] = [];
  const byGroupAndTitle = new Map<string, MergedChecklistItem>();

  for (const item of sorted) {
    const titleKey = normalizeConditionTitleKey(item.title);
    const mapKey = `${item.phase}::${titleKey}`;
    const itemVariants = getItemVariants(item);
    const existing = titleKey ? byGroupAndTitle.get(mapKey) : undefined;

    if (!existing) {
      const variants = [...itemVariants];
      const entry: MergedChecklistItem = {
        key: item.id,
        primaryItem: item,
        sourceItems: [item],
        sourceIds: [item.id],
        phase: item.phase,
        order: item.order,
        title: item.title.trim(),
        variants,
        displayTitle: formatConditionTitle(item.title, variants),
      };
      merged.push(entry);
      if (titleKey) {
        byGroupAndTitle.set(mapKey, entry);
      }
    } else {
      existing.sourceItems.push(item);
      existing.sourceIds.push(item.id);
      let variantsChanged = false;
      for (const itemVariant of itemVariants) {
        const variantKey = itemVariant.replace(/\s+/g, ' ').toLowerCase();
        const alreadyHas = existing.variants.some(
          (v) => v.replace(/\s+/g, ' ').toLowerCase() === variantKey
        );
        if (!alreadyHas) {
          existing.variants.push(itemVariant);
          variantsChanged = true;
        }
      }
      if (variantsChanged) {
        existing.displayTitle = formatConditionTitle(existing.title, existing.variants);
      }
    }
  }

  return merged;
}
