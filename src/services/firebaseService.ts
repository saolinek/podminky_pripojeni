import { initializeApp, getApps, deleteApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  type Auth,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  writeBatch,
  type Firestore,
  type Timestamp,
} from 'firebase/firestore';
import {
  BUILTIN_PHASE_IDS,
  type BuiltInPhaseId,
  type ChecklistItemTemplate,
  type ContactProfile,
  createDefaultKontakt551FilterSchema,
  type CustomerType,
  DEFAULT_CONTACT_ID,
  DEFAULT_CONTACT_NAME,
  type FeedbackCategory,
  type FeedbackEntry,
  type FilterParamDefinition,
  type FilterValues,
  getItemVariants,
  hasFullLegacyVyrobnaOptions,
  LEGACY_VYROBNA_OPTION_IDS,
  legacyItemToFilterValues,
  migrateLegacyRpList,
  PHASES,
  type PhaseGroup,
  type PhaseId,
  type PiRange,
  type RpRange,
  type RvRange,
  type SavedProject,
  splitFilterValuesForDefaultContact,
  type VoltageLevel,
  type VyrobnaType,
  type YesNo,
} from '../types';
import { CEZ_DEFAULT_ITEMS } from '../data/cezDefaultItems';
import { saveCachedAdminHash } from './adminAuthService';

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  databaseId?: string;
}

export interface DbConnectionState {
  mode: 'firebase' | 'local';
  connected: boolean;
  projectId: string;
  uid: string;
  authEmail: string;
  error: string;
}

const LS_FIREBASE_CFG = 'cez_pripojeni_firebase_cfg_v1';
const LS_ITEMS_KEY = 'cez_pripojeni_items_v2';
const LS_GROUPS_KEY = 'cez_pripojeni_groups_v1';
const LS_PROJECTS_KEY = 'cez_pripojeni_projects_v1';
const LS_FEEDBACK_KEY = 'cez_pripojeni_feedback_v1';
const LS_CONTACTS_KEY = 'cez_pripojeni_contacts_v1';
const LS_CONTACT_CF_KEY = 'cez_pripojeni_contact_cf_v1';
const LS_CONTACT_ITEMS_KEY = 'cez_pripojeni_contact_items_v1';
const LS_ACTIVE_CONTACT_KEY = 'cez_pripojeni_active_contact_v1';

const ADMIN_CONFIG_DOC_ID = 'sys_admin_config';
const FEEDBACK_DOC_PREFIX = 'fb-';
const CONTACT_META_PREFIX = 'knt-';
const CONTACT_CF_PREFIX = 'kntcf-';
const DEFAULT_CONTACT_CF_DOC_ID = `${CONTACT_CF_PREFIX}${DEFAULT_CONTACT_ID}`;
const CONTACT_ITEM_PREFIX = 'kitem-';

const GROUPS_META_DOC_ID = 'meta_groups_v1';
const CUSTOM_GROUP_PREFIX = 'grp:';
const FILTER_V2_PREFIX = 'f2:';
const VARIANT_DESC_PREFIX = 'var1:';

const CT_ENC: Record<CustomerType, string> = { LDS: 'L', ODBERATEL: 'O' };
const CT_DEC: Record<string, CustomerType> = { L: 'LDS', O: 'ODBERATEL' };

const PI_ENC: Record<PiRange, string> = {
  DO_100: '0',
  NAD_100: '1',
  NAD_400: '4',
  NAD_1000: 'k',
};
const PI_DEC: Record<string, PiRange> = {
  '0': 'DO_100',
  '1': 'NAD_100',
  '4': 'NAD_400',
  k: 'NAD_1000',
};

const RV_ENC: Record<RvRange, string> = { DO_1MW: '0', NAD_1MW: '1' };
const RV_DEC: Record<string, RvRange> = { '0': 'DO_1MW', '1': 'NAD_1MW' };

const RP_ENC: Record<RpRange, string> = { DO_1000: 'd', NAD_1000: 'k' };
const RP_DEC: Record<string, RpRange> = {
  '0': 'DO_1000',
  '1': 'DO_1000',
  d: 'DO_1000',
  k: 'NAD_1000',
};

const YN_ENC: Record<YesNo, string> = { ANO: 'A', NE: 'N' };
const YN_DEC: Record<string, YesNo> = { A: 'ANO', N: 'NE' };

const VT_ENC: Record<VyrobnaType, string> = {
  FVE: 'F',
  ZUE: 'Z',
  FVE_ZUE_SPOLECNY: 'S',
  FVE_ZUE_SAMOSTATNE: 'M',
  KGJ_SYNCHRONNI: 'Y',
  KGJ_NESYNCHRONNI: 'N',
  KGJ_KOMBINACE: 'K',
  SPOTREBIC: 'P',
};
const VT_DEC: Record<string, VyrobnaType> = {
  F: 'FVE',
  Z: 'ZUE',
  S: 'FVE_ZUE_SPOLECNY',
  M: 'FVE_ZUE_SAMOSTATNE',
  Y: 'KGJ_SYNCHRONNI',
  N: 'KGJ_NESYNCHRONNI',
  K: 'KGJ_KOMBINACE',
  P: 'SPOTREBIC',
};

function encodeFiltersForFirestore(item: ChecklistItemTemplate): string {
  const parts: string[] = [];
  if (item.customerTypes.length > 0) {
    parts.push(`ct=${item.customerTypes.map((x) => CT_ENC[x]).join(',')}`);
  }
  if (item.piRanges.length > 0) {
    parts.push(`pi=${item.piRanges.map((x) => PI_ENC[x]).join(',')}`);
  }
  if (item.rvRanges.length > 0) {
    parts.push(`rv=${item.rvRanges.map((x) => RV_ENC[x]).join(',')}`);
  }
  if (item.rpRanges.length > 0) {
    const normalizedRp = migrateLegacyRpList(item.rpRanges).filter(
      (x): x is RpRange => x === 'DO_1000' || x === 'NAD_1000'
    );
    if (normalizedRp.length > 0) {
      parts.push(`rp=${normalizedRp.map((x) => RP_ENC[x]).join(',')}`);
    }
  }
  if (item.svrFilter.length > 0) {
    parts.push(`svr=${item.svrFilter.map((x) => YN_ENC[x]).join(',')}`);
  }
  if (item.vyrobnaTypes.length > 0) {
    parts.push(`vt=${item.vyrobnaTypes.map((x) => VT_ENC[x]).join(',')}`);
  }
  return `${FILTER_V2_PREFIX}${parts.join(';')}`.slice(0, 200);
}

function decodeFiltersFromFirestore(rawRef: unknown): {
  customerTypes: CustomerType[];
  piRanges: PiRange[];
  rvRanges: RvRange[];
  rpRanges: RpRange[];
  svrFilter: YesNo[];
  vyrobnaTypes: VyrobnaType[];
  reference: string;
} {
  const str = String(rawRef || '');
  const empty = {
    customerTypes: [] as CustomerType[],
    piRanges: [] as PiRange[],
    rvRanges: [] as RvRange[],
    rpRanges: [] as RpRange[],
    svrFilter: [] as YesNo[],
    vyrobnaTypes: [] as VyrobnaType[],
    reference: str.startsWith(FILTER_V2_PREFIX) ? '' : str,
  };
  if (!str.startsWith(FILTER_V2_PREFIX)) {
    return empty;
  }
  const body = str.slice(FILTER_V2_PREFIX.length);
  if (!body) return empty;

  for (const seg of body.split(';')) {
    const eq = seg.indexOf('=');
    if (eq < 0) continue;
    const key = seg.slice(0, eq);
    const vals = seg.slice(eq + 1).split(',').filter(Boolean);
    if (key === 'ct') {
      empty.customerTypes = vals.map((v) => CT_DEC[v]).filter((x): x is CustomerType => Boolean(x));
    } else if (key === 'pi') {
      empty.piRanges = vals.map((v) => PI_DEC[v]).filter((x): x is PiRange => Boolean(x));
    } else if (key === 'rv') {
      empty.rvRanges = vals.map((v) => RV_DEC[v]).filter((x): x is RvRange => Boolean(x));
    } else if (key === 'rp') {
      empty.rpRanges = Array.from(
        new Set(vals.map((v) => RP_DEC[v]).filter((x): x is RpRange => Boolean(x)))
      );
    } else if (key === 'svr') {
      empty.svrFilter = vals.map((v) => YN_DEC[v]).filter((x): x is YesNo => Boolean(x));
    } else if (key === 'vt') {
      empty.vyrobnaTypes = Array.from(
        new Set(vals.map((v) => VT_DEC[v]).filter((x): x is VyrobnaType => Boolean(x)))
      );
    }
  }
  return empty;
}

function filterValidVoltages(raw: unknown): VoltageLevel[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is VoltageLevel => v === 'NN' || v === 'VN');
}

function sanitizeFilterValuesMap(raw: unknown): FilterValues {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: FilterValues = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof k === 'string' && k.length > 0 && Array.isArray(v)) {
      const cleaned = v.filter((x): x is string => typeof x === 'string' && x.length > 0);
      if (cleaned.length > 0) {
        result[k] = k === 'rp' ? migrateLegacyRpList(cleaned) : Array.from(new Set(cleaned));
      }
    }
  }
  return result;
}

function migrateLegacyFilterSchema(schema: FilterParamDefinition[]): FilterParamDefinition[] {
  let migratedLegacyRp = false;

  const afterRp = schema.map((param) => {
    if (param.id !== 'rp') return param;
    const hasLegacyRpOption = param.options.some((o) => o.id === 'DO_100' || o.id === 'NAD_100');
    if (!hasLegacyRpOption) return param;

    migratedLegacyRp = true;
    const alreadyHasDo1000 = param.options.some((o) => o.id === 'DO_1000');
    let insertedDo1000 = alreadyHasDo1000;
    const nextOptions: FilterParamDefinition['options'] = [];

    for (const opt of param.options) {
      if (opt.id === 'DO_100' || opt.id === 'NAD_100') {
        if (!insertedDo1000) {
          nextOptions.push({ id: 'DO_1000', label: 'do 1000 kW' });
          insertedDo1000 = true;
        }
      } else {
        nextOptions.push(opt);
      }
    }

    return {
      ...param,
      options: nextOptions,
      defaultValue: migrateLegacyRpList(param.defaultValue),
    };
  });

  const vyrobnaParam = afterRp.find(
    (p) => p.id === 'vyrobnaTypes' && hasFullLegacyVyrobnaOptions(p)
  );
  const hasLegacyAnyDependentPower = afterRp.some(
    (p) =>
      (p.id === 'pi' || p.id === 'rv') &&
      p.showWhen?.paramId === 'vyrobnaTypes' &&
      p.showWhen.mode === 'any'
  );

  if (!vyrobnaParam || (!hasLegacyAnyDependentPower && !migratedLegacyRp)) {
    return afterRp;
  }

  return afterRp.map((param) => {
    if (param.id === 'vyrobnaTypes' && !param.options.some((o) => o.id === 'SPOTREBIC')) {
      return {
        ...param,
        options: [...param.options, { id: 'SPOTREBIC', label: 'Spotřebič' }],
      };
    }
    if (
      (param.id === 'pi' || param.id === 'rv') &&
      param.showWhen?.paramId === 'vyrobnaTypes' &&
      param.showWhen.mode === 'any'
    ) {
      return {
        ...param,
        showWhen: {
          paramId: 'vyrobnaTypes',
          mode: 'includes_any',
          optionIds: [...LEGACY_VYROBNA_OPTION_IDS],
        },
      };
    }
    return param;
  });
}

function sanitizeFilterSchema(raw: unknown): FilterParamDefinition[] | null {
  if (!Array.isArray(raw)) return null;
  const out: FilterParamDefinition[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const label = typeof obj.label === 'string' ? obj.label.trim() : '';
    if (!id || !label) continue;
    const selectionMode = obj.selectionMode === 'multi' ? 'multi' : 'single';
    const emptyItemBehavior = obj.emptyItemBehavior === 'none' ? 'none' : 'all';
    const rawOpts = Array.isArray(obj.options) ? obj.options : [];
    const options = rawOpts
      .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
      .map((o) => ({
        id: typeof o.id === 'string' ? o.id.trim() : '',
        label: typeof o.label === 'string' ? o.label.trim() : '',
        ...(typeof o.hint === 'string' && o.hint.trim() ? { hint: o.hint.trim() } : {}),
      }))
      .filter((o) => o.id.length > 0 && o.label.length > 0);
    const defaultValue = Array.isArray(obj.defaultValue)
      ? obj.defaultValue.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : [];
    const def: FilterParamDefinition = {
      id,
      label,
      selectionMode,
      emptyItemBehavior,
      options,
      defaultValue,
    };
    if (typeof obj.sectionTitle === 'string' && obj.sectionTitle.trim()) {
      def.sectionTitle = obj.sectionTitle.trim();
    }
    if (obj.specialWidget === 'vyrobna_composite') {
      def.specialWidget = 'vyrobna_composite';
    }
    if (obj.showWhen && typeof obj.showWhen === 'object') {
      const sw = obj.showWhen as Record<string, unknown>;
      const paramId = typeof sw.paramId === 'string' ? sw.paramId.trim() : '';
      const mode =
        sw.mode === 'includes_any' || sw.mode === 'includes_all' ? sw.mode : 'any';
      if (paramId) {
        const optionIds = Array.isArray(sw.optionIds)
          ? sw.optionIds.filter((x): x is string => typeof x === 'string' && x.length > 0)
          : undefined;
        def.showWhen = {
          paramId,
          mode,
          ...(optionIds && optionIds.length > 0 ? { optionIds } : {}),
        };
      }
    }
    out.push(def);
  }
  return migrateLegacyFilterSchema(out);
}

function sanitizeGroups(raw: unknown): PhaseGroup[] | null {
  if (!Array.isArray(raw)) return null;
  const out: PhaseGroup[] = [];
  for (const g of raw) {
    if (!g || typeof g !== 'object') continue;
    const obj = g as Record<string, unknown>;
    if (typeof obj.id === 'string' && obj.id && typeof obj.title === 'string') {
      out.push({ id: obj.id, title: obj.title });
    }
  }
  return out;
}

function encodeDescriptionWithVariant(
  description: string,
  variantsInput: readonly string[] | undefined,
  fallbackTitle: string
): string {
  const cleanVariants = getItemVariants({ variants: variantsInput ? [...variantsInput] : [] }).map(
    (v) => v.slice(0, 120)
  );
  const cleanDesc = description.trim();
  if (cleanVariants.length === 0) {
    return (cleanDesc || fallbackTitle.trim() || '-').slice(0, 2000);
  }
  const payload =
    cleanVariants.length === 1
      ? { v: cleanVariants[0], d: cleanDesc }
      : { vs: cleanVariants, d: cleanDesc };
  const encoded = `${VARIANT_DESC_PREFIX}${JSON.stringify(payload)}`;
  if (encoded.length <= 2000) {
    return encoded;
  }
  const emptyDescPayload =
    cleanVariants.length === 1
      ? { v: cleanVariants[0], d: '' }
      : { vs: cleanVariants, d: '' };
  const overhead = `${VARIANT_DESC_PREFIX}${JSON.stringify(emptyDescPayload)}`.length;
  const maxDescLen = Math.max(0, 2000 - overhead - 16);
  const trimmedPayload =
    cleanVariants.length === 1
      ? { v: cleanVariants[0], d: cleanDesc.slice(0, maxDescLen) }
      : { vs: cleanVariants, d: cleanDesc.slice(0, maxDescLen) };
  return `${VARIANT_DESC_PREFIX}${JSON.stringify(trimmedPayload)}`.slice(0, 2000);
}

function decodeDescriptionWithVariant(rawDesc: unknown): {
  description: string;
  variant: string;
  variants: string[];
} {
  const str = String(rawDesc || '');
  if (!str.startsWith(VARIANT_DESC_PREFIX)) {
    return { description: str, variant: '', variants: [] };
  }
  try {
    const parsed = JSON.parse(str.slice(VARIANT_DESC_PREFIX.length)) as {
      v?: unknown;
      vs?: unknown;
      d?: unknown;
    };
    const variants = Array.isArray(parsed.vs)
      ? getItemVariants({
          variants: parsed.vs.filter((x): x is string => typeof x === 'string'),
        })
      : typeof parsed.v === 'string' && parsed.v.trim()
        ? getItemVariants({ variant: parsed.v })
        : [];
    return {
      variant: variants[0] ?? '',
      variants,
      description: typeof parsed.d === 'string' ? parsed.d : '',
    };
  } catch {
    return { description: str, variant: '', variants: [] };
  }
}

function normalizeChecklistItem(raw: Partial<ChecklistItemTemplate>): ChecklistItemTemplate {
  const customerTypes = Array.isArray(raw.customerTypes) ? raw.customerTypes : [];
  const voltages = filterValidVoltages(raw.voltages);
  const piRanges = Array.isArray(raw.piRanges) ? raw.piRanges : [];
  const rvRanges = Array.isArray(raw.rvRanges) ? raw.rvRanges : [];
  const rpRanges = Array.isArray(raw.rpRanges)
    ? migrateLegacyRpList(raw.rpRanges).filter(
        (x): x is RpRange => x === 'DO_1000' || x === 'NAD_1000'
      )
    : [];
  const svrFilter = Array.isArray(raw.svrFilter) ? raw.svrFilter : [];
  const vyrobnaTypes = Array.isArray(raw.vyrobnaTypes) ? raw.vyrobnaTypes : [];
  const filterValues =
    raw.filterValues && typeof raw.filterValues === 'object'
      ? sanitizeFilterValuesMap(raw.filterValues)
      : legacyItemToFilterValues({
          customerTypes,
          voltages,
          piRanges,
          rvRanges,
          rpRanges,
          svrFilter,
          vyrobnaTypes,
        });

  const decodedDesc = decodeDescriptionWithVariant(raw.description);
  const directVariants = getItemVariants({
    variant: raw.variant,
    variants: raw.variants,
  });
  const finalVariants =
    Array.isArray(raw.variants) || (typeof raw.variant === 'string' && raw.variant.trim().length > 0)
      ? directVariants
      : decodedDesc.variants;

  return {
    id: String(raw.id || ''),
    title: String(raw.title || ''),
    variant: finalVariants[0] ?? '',
    variants: finalVariants,
    description: decodedDesc.description,
    phase: String(raw.phase || 'FAZE_1_PRIPRAVA'),
    order: Number(raw.order ?? 100),
    reference: String(raw.reference || ''),
    deadlineBadge: String(raw.deadlineBadge || ''),
    mandatory: Boolean(raw.mandatory ?? true),
    customerTypes,
    voltages,
    piRanges,
    rvRanges,
    rpRanges,
    svrFilter,
    vyrobnaTypes,
    filterValues,
    createdBy: String(raw.createdBy || 'system'),
    updatedAtIso: String(raw.updatedAtIso || new Date().toISOString()),
  };
}

let currentApp: FirebaseApp | null = null;
let currentAuth: Auth | null = null;
let currentDb: Firestore | null = null;
let currentConfig: FirebaseClientConfig | null = null;
let unsubAuth: (() => void) | null = null;
let unsubItems: (() => void) | null = null;
let unsubProjects: (() => void) | null = null;
let unsubAdminConfig: (() => void) | null = null;
let connectionGen = 0;
let groupsDocExistsInFirestore = false;

function isBuiltInPhase(phase: string): phase is BuiltInPhaseId {
  return (BUILTIN_PHASE_IDS as readonly string[]).includes(phase);
}

function encodePhaseForFirestore(
  phase: PhaseId,
  existingBadge = ''
): { phase: BuiltInPhaseId; deadlineBadge: string } {
  if (isBuiltInPhase(phase)) {
    return {
      phase,
      deadlineBadge: existingBadge.startsWith(CUSTOM_GROUP_PREFIX) ? '' : existingBadge,
    };
  }
  return {
    phase: 'FAZE_1_PRIPRAVA',
    deadlineBadge: `${CUSTOM_GROUP_PREFIX}${phase}`.slice(0, 100),
  };
}

function decodePhaseFromFirestore(
  rawPhase: unknown,
  rawBadge: unknown
): { phase: PhaseId; deadlineBadge: string } {
  const badge = String(rawBadge || '');
  if (badge.startsWith(CUSTOM_GROUP_PREFIX)) {
    return { phase: badge.slice(CUSTOM_GROUP_PREFIX.length), deadlineBadge: '' };
  }
  return { phase: String(rawPhase || 'FAZE_1_PRIPRAVA'), deadlineBadge: badge };
}

export function getDefaultGroups(): PhaseGroup[] {
  return PHASES.map(({ id, title }) => ({ id, title }));
}

export function loadLocalGroups(): PhaseGroup[] {
  try {
    const raw = localStorage.getItem(LS_GROUPS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PhaseGroup[];
      if (Array.isArray(parsed) && parsed.every((g) => g && typeof g.id === 'string' && typeof g.title === 'string')) {
        return parsed;
      }
    }
  } catch {
    // Ignore corrupted storage
  }
  return getDefaultGroups();
}

export function saveLocalGroups(groups: PhaseGroup[]): void {
  localStorage.setItem(LS_GROUPS_KEY, JSON.stringify(groups));
}

const DEFAULT_FIREBASE_CONFIG: FirebaseClientConfig = {
  apiKey: 'AIzaSyD1fby84nt24fZEF2MUYs793KFOc-fWfrU',
  authDomain: 'cez-podminky-pripojeni.firebaseapp.com',
  projectId: 'cez-podminky-pripojeni',
  storageBucket: 'cez-podminky-pripojeni.firebasestorage.app',
  messagingSenderId: '401109942749',
  appId: '1:401109942749:web:621f4ee4bcbb67f3b2b634',
};

function readEnvFirebaseConfig(): FirebaseClientConfig | null {
  const env = import.meta.env;
  if (env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID && env.VITE_FIREBASE_APP_ID) {
    return {
      apiKey: String(env.VITE_FIREBASE_API_KEY),
      authDomain: String(
        env.VITE_FIREBASE_AUTH_DOMAIN || `${env.VITE_FIREBASE_PROJECT_ID}.firebaseapp.com`
      ),
      projectId: String(env.VITE_FIREBASE_PROJECT_ID),
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET
        ? String(env.VITE_FIREBASE_STORAGE_BUCKET)
        : undefined,
      messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID
        ? String(env.VITE_FIREBASE_MESSAGING_SENDER_ID)
        : undefined,
      appId: String(env.VITE_FIREBASE_APP_ID),
      databaseId: env.VITE_FIREBASE_DATABASE_ID
        ? String(env.VITE_FIREBASE_DATABASE_ID)
        : undefined,
    };
  }
  return null;
}

function readUrlFirebaseConfig(): FirebaseClientConfig | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const encoded = params.get('fb');
    if (!encoded) return null;
    const json = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
    const parsed = JSON.parse(json) as Partial<FirebaseClientConfig>;
    if (parsed.apiKey && parsed.projectId && parsed.appId) {
      const cfg: FirebaseClientConfig = {
        apiKey: parsed.apiKey,
        authDomain: parsed.authDomain || `${parsed.projectId}.firebaseapp.com`,
        projectId: parsed.projectId,
        storageBucket: parsed.storageBucket,
        messagingSenderId: parsed.messagingSenderId,
        appId: parsed.appId,
        databaseId: parsed.databaseId,
      };
      localStorage.setItem(LS_FIREBASE_CFG, JSON.stringify(cfg));
      return cfg;
    }
  } catch {
    // Ignore malformed URL parameter
  }
  return null;
}

export function getSavedFirebaseConfig(): FirebaseClientConfig | null {
  const fromUrl = readUrlFirebaseConfig();
  if (fromUrl) return fromUrl;

  try {
    const raw = localStorage.getItem(LS_FIREBASE_CFG);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<FirebaseClientConfig>;
      if (parsed.apiKey && parsed.projectId && parsed.appId) {
        return {
          apiKey: parsed.apiKey,
          authDomain: parsed.authDomain || `${parsed.projectId}.firebaseapp.com`,
          projectId: parsed.projectId,
          storageBucket: parsed.storageBucket,
          messagingSenderId: parsed.messagingSenderId,
          appId: parsed.appId,
          databaseId: parsed.databaseId,
        };
      }
    }
  } catch {
    // Ignore storage read error
  }

  return readEnvFirebaseConfig() ?? DEFAULT_FIREBASE_CONFIG;
}

export function buildShareableUrlWithFirebase(cfg: FirebaseClientConfig): string {
  const json = JSON.stringify(cfg);
  const b64 = btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const url = new URL(window.location.href);
  url.searchParams.set('fb', b64);
  return url.toString();
}

/**
 * Parses either JSON or a copied JS snippet (`const firebaseConfig = { apiKey: "...", ... }`)
 */
export function parseFirebaseConfigSnippet(input: string, databaseId?: string): FirebaseClientConfig {
  const trimmed = input.trim();
  const extractField = (key: string): string | undefined => {
    const regex = new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`);
    const match = trimmed.match(regex);
    return match ? match[1].trim() : undefined;
  };

  let parsed: Partial<FirebaseClientConfig> = {};
  try {
    parsed = JSON.parse(trimmed) as Partial<FirebaseClientConfig>;
  } catch {
    parsed = {
      apiKey: extractField('apiKey'),
      authDomain: extractField('authDomain'),
      projectId: extractField('projectId'),
      storageBucket: extractField('storageBucket'),
      messagingSenderId: extractField('messagingSenderId'),
      appId: extractField('appId'),
      databaseId: extractField('databaseId'),
    };
  }

  if (!parsed.apiKey || !parsed.projectId || !parsed.appId) {
    throw new Error(
      'Nepodařilo se najít povinná pole apiKey, projectId a appId. Zkopírujte prosím celý objekt firebaseConfig z Firebase Console.'
    );
  }

  return {
    apiKey: parsed.apiKey,
    authDomain: parsed.authDomain || `${parsed.projectId}.firebaseapp.com`,
    projectId: parsed.projectId,
    storageBucket: parsed.storageBucket,
    messagingSenderId: parsed.messagingSenderId,
    appId: parsed.appId,
    databaseId: databaseId?.trim() || parsed.databaseId || undefined,
  };
}

// ============================================================================
// Local Storage Fallback Helpers
// ============================================================================
export function loadLocalItems(): ChecklistItemTemplate[] {
  try {
    const raw = localStorage.getItem(LS_ITEMS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ChecklistItemTemplate>[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(normalizeChecklistItem).sort((a, b) => a.order - b.order);
      }
    }
  } catch {
    // Fallback to defaults
  }
  localStorage.setItem(LS_ITEMS_KEY, JSON.stringify(CEZ_DEFAULT_ITEMS));
  return [...CEZ_DEFAULT_ITEMS];
}

export function saveLocalItems(items: ChecklistItemTemplate[]): void {
  localStorage.setItem(LS_ITEMS_KEY, JSON.stringify(items));
}

export function loadLocalProjects(): SavedProject[] {
  try {
    const raw = localStorage.getItem(LS_PROJECTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SavedProject[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore
  }
  return [];
}

export function saveLocalProjects(projects: SavedProject[]): void {
  localStorage.setItem(LS_PROJECTS_KEY, JSON.stringify(projects));
}

export function loadLocalFeedback(): FeedbackEntry[] {
  try {
    const raw = localStorage.getItem(LS_FEEDBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FeedbackEntry[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore
  }
  return [];
}

export function saveLocalFeedback(entries: FeedbackEntry[]): void {
  localStorage.setItem(LS_FEEDBACK_KEY, JSON.stringify(entries));
}

export function createDefaultContactProfile(groups?: PhaseGroup[]): ContactProfile {
  return {
    id: DEFAULT_CONTACT_ID,
    name: DEFAULT_CONTACT_NAME,
    order: 0,
    isDefault: true,
    filterSchema: createDefaultKontakt551FilterSchema(),
    groups: groups ? groups.map((g) => ({ ...g })) : getDefaultGroups(),
  };
}

export function loadLocalContacts(): ContactProfile[] {
  try {
    const raw = localStorage.getItem(LS_CONTACTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ContactProfile>[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const cleaned: ContactProfile[] = [];
        const seen = new Set<string>();
        for (const c of parsed) {
          if (!c || typeof c.id !== 'string' || !c.id || seen.has(c.id)) continue;
          seen.add(c.id);
          const isDefault = c.id === DEFAULT_CONTACT_ID || Boolean(c.isDefault);
          const filterSchema =
            sanitizeFilterSchema(c.filterSchema) ??
            (isDefault ? createDefaultKontakt551FilterSchema() : []);
          const groups =
            sanitizeGroups(c.groups) ?? (isDefault ? loadLocalGroups() : []);
          cleaned.push({
            id: c.id,
            name: typeof c.name === 'string' && c.name.trim() ? c.name.trim() : DEFAULT_CONTACT_NAME,
            order: Number.isFinite(Number(c.order)) ? Number(c.order) : isDefault ? 0 : 100,
            isDefault,
            filterSchema,
            groups,
          });
        }
        if (!seen.has(DEFAULT_CONTACT_ID)) {
          cleaned.unshift(createDefaultContactProfile(loadLocalGroups()));
        }
        return cleaned.sort((a, b) => a.order - b.order);
      }
    }
  } catch {
    // Ignore corrupted storage
  }
  const fallback = [createDefaultContactProfile(loadLocalGroups())];
  saveLocalContacts(fallback);
  return fallback;
}

export function saveLocalContacts(contacts: ContactProfile[]): void {
  localStorage.setItem(LS_CONTACTS_KEY, JSON.stringify(contacts));
}

export function loadLocalDefaultCustomFilters(): Record<string, FilterValues> {
  try {
    const raw = localStorage.getItem(LS_CONTACT_CF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out: Record<string, FilterValues> = {};
        for (const [itemId, val] of Object.entries(parsed)) {
          const clean = sanitizeFilterValuesMap(val);
          if (Object.keys(clean).length > 0) {
            out[itemId] = clean;
          }
        }
        return out;
      }
    }
  } catch {
    // Ignore corrupted storage
  }
  return {};
}

export function saveLocalDefaultCustomFilters(overrides: Record<string, FilterValues>): void {
  localStorage.setItem(LS_CONTACT_CF_KEY, JSON.stringify(overrides));
}

export function loadLocalContactItemsMap(): Record<string, ChecklistItemTemplate[]> {
  try {
    const raw = localStorage.getItem(LS_CONTACT_ITEMS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, Partial<ChecklistItemTemplate>[]>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out: Record<string, ChecklistItemTemplate[]> = {};
        for (const [contactId, list] of Object.entries(parsed)) {
          if (Array.isArray(list)) {
            out[contactId] = list
              .map(normalizeChecklistItem)
              .sort((a, b) => a.order - b.order);
          }
        }
        return out;
      }
    }
  } catch {
    // Ignore corrupted storage
  }
  return {};
}

export function saveLocalContactItemsMap(map: Record<string, ChecklistItemTemplate[]>): void {
  localStorage.setItem(LS_CONTACT_ITEMS_KEY, JSON.stringify(map));
}

export function loadSavedActiveContactId(): string {
  try {
    const val = localStorage.getItem(LS_ACTIVE_CONTACT_KEY);
    if (val && val.trim()) return val.trim();
  } catch {
    // Ignore
  }
  return DEFAULT_CONTACT_ID;
}

export function saveActiveContactId(contactId: string): void {
  try {
    localStorage.setItem(LS_ACTIVE_CONTACT_KEY, contactId);
  } catch {
    // Ignore
  }
}

function timestampToIso(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

// ============================================================================
// Firebase Connection & Real-time Listeners
// ============================================================================
export async function disconnectFirebase(): Promise<void> {
  connectionGen++;
  if (unsubAuth) {
    unsubAuth();
    unsubAuth = null;
  }
  if (unsubItems) {
    unsubItems();
    unsubItems = null;
  }
  if (unsubProjects) {
    unsubProjects();
    unsubProjects = null;
  }
  if (unsubAdminConfig) {
    unsubAdminConfig();
    unsubAdminConfig = null;
  }
  localStorage.removeItem(LS_FIREBASE_CFG);
  const url = new URL(window.location.href);
  if (url.searchParams.has('fb')) {
    url.searchParams.delete('fb');
    window.history.replaceState({}, '', url.toString());
  }
  if (currentApp) {
    await deleteApp(currentApp);
    currentApp = null;
    currentAuth = null;
    currentDb = null;
    currentConfig = null;
  }
}

export async function connectAndSubscribeFirebase(
  cfg: FirebaseClientConfig,
  callbacks: {
    onStateChange: (state: DbConnectionState) => void;
    onItemsUpdate: (items: ChecklistItemTemplate[]) => void;
    onProjectsUpdate: (projects: SavedProject[]) => void;
    onAdminHashUpdate?: (hash: string | null) => void;
    onGroupsUpdate?: (groups: PhaseGroup[]) => void;
    onFeedbackUpdate?: (entries: FeedbackEntry[]) => void;
    onContactsUpdate?: (contacts: ContactProfile[]) => void;
    onDefaultCustomFiltersUpdate?: (overrides: Record<string, FilterValues>) => void;
    onContactItemsUpdate?: (itemsByContact: Record<string, ChecklistItemTemplate[]>) => void;
  }
): Promise<void> {
  const myGen = ++connectionGen;

  if (unsubAuth) {
    unsubAuth();
    unsubAuth = null;
  }
  if (unsubItems) {
    unsubItems();
    unsubItems = null;
  }
  if (unsubProjects) {
    unsubProjects();
    unsubProjects = null;
  }
  if (unsubAdminConfig) {
    unsubAdminConfig();
    unsubAdminConfig = null;
  }
  groupsDocExistsInFirestore = false;

  for (const existing of getApps()) {
    await deleteApp(existing);
  }
  if (myGen !== connectionGen) return;

  currentConfig = cfg;
  localStorage.setItem(LS_FIREBASE_CFG, JSON.stringify(cfg));

  const app = initializeApp({
    apiKey: cfg.apiKey,
    authDomain: cfg.authDomain,
    projectId: cfg.projectId,
    storageBucket: cfg.storageBucket,
    messagingSenderId: cfg.messagingSenderId,
    appId: cfg.appId,
  });

  const auth = getAuth(app);
  const db =
    cfg.databaseId && cfg.databaseId !== '(default)'
      ? getFirestore(app, cfg.databaseId)
      : getFirestore(app);

  currentApp = app;
  currentAuth = auth;

  try {
    await auth.authStateReady();
  } catch {
    // Proceed to check currentUser / anonymous sign-in
  }
  if (myGen !== connectionGen) return;

  let authWarning = '';

  if (!auth.currentUser) {
    try {
      await signInAnonymously(auth);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      authWarning = msg.includes('admin-restricted-operation') || msg.includes('configuration-not-found')
        ? 'Anonymní přihlášení není ve Firebase Console povoleno (zapněte Authentication → Sign-in method → Anonymous nebo Google).'
        : `Upozornění přihlášení: ${msg}`;
    }
  }
  if (myGen !== connectionGen) return;

  currentDb = db;

  unsubAuth = onAuthStateChanged(auth, (user) => {
    callbacks.onStateChange({
      mode: 'firebase',
      connected: Boolean(currentDb),
      projectId: cfg.projectId,
      uid: user?.uid || '',
      authEmail: user?.email || '',
      error: user ? '' : authWarning,
    });
  });

  // Check if checklist_items collection is empty; if so, seed ČEZ Distribuce defaults
  try {
    const existingSnap = await getDocs(collection(db, 'checklist_items'));
    if (myGen !== connectionGen) return;
    if (existingSnap.empty) {
      await seedDefaultsToFirestore();
      if (myGen !== connectionGen) return;
    }
  } catch (err: unknown) {
    if (myGen !== connectionGen) return;
    const msg = err instanceof Error ? err.message : String(err);
    callbacks.onStateChange({
      mode: 'firebase',
      connected: false,
      projectId: cfg.projectId,
      uid: auth.currentUser?.uid || '',
      authEmail: auth.currentUser?.email || '',
      error: authWarning || `Chyba přístupu do Firestore: ${msg}`,
    });
    return;
  }

  // Real-time listener on checklist_items
  const itemsQuery = query(collection(db, 'checklist_items'), orderBy('order', 'asc'));
  unsubItems = onSnapshot(
    itemsQuery,
    (snapshot) => {
      const items: ChecklistItemTemplate[] = [];
      let foundGroupsMeta = false;

      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        if (docSnap.id === GROUPS_META_DOC_ID) {
          foundGroupsMeta = true;
          try {
            const parsed = JSON.parse(String(d.description || '')) as PhaseGroup[];
            if (
              Array.isArray(parsed) &&
              parsed.every((g) => g && typeof g.id === 'string' && typeof g.title === 'string')
            ) {
              saveLocalGroups(parsed);
              callbacks.onGroupsUpdate?.(parsed);
            }
          } catch {
            // Ignore malformed groups metadata
          }
          return;
        }

        const decoded = decodePhaseFromFirestore(d.phase, d.deadlineBadge);
        const decodedFilters = decodeFiltersFromFirestore(d.reference);
        const decodedVoltages = filterValidVoltages(d.voltages);
        const decodedDesc = decodeDescriptionWithVariant(d.description);
        items.push({
          id: docSnap.id,
          title: String(d.title || ''),
          variant: decodedDesc.variant,
          variants: decodedDesc.variants,
          description: decodedDesc.description,
          phase: decoded.phase,
          order: Number(d.order ?? 100),
          reference: decodedFilters.reference,
          deadlineBadge: decoded.deadlineBadge,
          mandatory: Boolean(d.mandatory ?? true),
          customerTypes: decodedFilters.customerTypes,
          voltages: decodedVoltages,
          piRanges: decodedFilters.piRanges,
          rvRanges: decodedFilters.rvRanges,
          rpRanges: decodedFilters.rpRanges,
          svrFilter: decodedFilters.svrFilter,
          vyrobnaTypes: decodedFilters.vyrobnaTypes,
          filterValues: legacyItemToFilterValues({
            customerTypes: decodedFilters.customerTypes,
            voltages: decodedVoltages,
            piRanges: decodedFilters.piRanges,
            rvRanges: decodedFilters.rvRanges,
            rpRanges: decodedFilters.rpRanges,
            svrFilter: decodedFilters.svrFilter,
            vyrobnaTypes: decodedFilters.vyrobnaTypes,
          }),
          createdBy: String(d.createdBy || 'system'),
          updatedAtIso: timestampToIso(d.updatedAt),
        });
      });

      groupsDocExistsInFirestore = foundGroupsMeta;
      saveLocalItems(items);
      callbacks.onItemsUpdate(items);
      callbacks.onStateChange({
        mode: 'firebase',
        connected: true,
        projectId: cfg.projectId,
        uid: currentAuth?.currentUser?.uid || '',
        authEmail: currentAuth?.currentUser?.email || '',
        error: '',
      });
    },
    (err) => {
      callbacks.onStateChange({
        mode: 'firebase',
        connected: false,
        projectId: cfg.projectId,
        uid: currentAuth?.currentUser?.uid || '',
        authEmail: currentAuth?.currentUser?.email || '',
        error: `Firestore posluchač (checklist_items): ${err.message}`,
      });
    }
  );

  // Real-time listener on shared admin password hash
  const adminDocRef = doc(db, 'projects', ADMIN_CONFIG_DOC_ID);
  unsubAdminConfig = onSnapshot(
    adminDocRef,
    (docSnap) => {
      if (docSnap.metadata.fromCache && !docSnap.exists()) {
        return;
      }
      const notes = docSnap.exists() ? docSnap.data()?.itemNotes : null;
      const hash =
        notes && typeof notes === 'object' && typeof notes.adminPasswordHash === 'string'
          ? notes.adminPasswordHash
          : null;
      saveCachedAdminHash(hash);
      callbacks.onAdminHashUpdate?.(hash);
    },
    () => {
      // Ignore transient listener errors; login falls back to cached/fetched hash
    }
  );

  // Real-time listener on projects
  const projectsQuery = query(collection(db, 'projects'), orderBy('updatedAt', 'desc'));
  unsubProjects = onSnapshot(
    projectsQuery,
    (snapshot) => {
      const projects: SavedProject[] = [];
      const feedbackEntries: FeedbackEntry[] = [];
      const contactsById = new Map<string, ContactProfile>();
      const defaultCustomFilters: Record<string, FilterValues> = {};
      const itemsByContact: Record<string, ChecklistItemTemplate[]> = {};

      snapshot.forEach((docSnap) => {
        if (docSnap.id === ADMIN_CONFIG_DOC_ID) return;
        const d = docSnap.data();
        if (docSnap.id.startsWith(FEEDBACK_DOC_PREFIX)) {
          const notes = d.itemNotes && typeof d.itemNotes === 'object' ? d.itemNotes : {};
          const rawCat = String(d.contractNumber || '');
          const validCategory: FeedbackCategory =
            rawCat === 'NAPAD' || rawCat === 'CHYBA' || rawCat === 'PODMINKA' || rawCat === 'JINE'
              ? rawCat
              : 'JINE';
          feedbackEntries.push({
            id: docSnap.id,
            category: validCategory,
            rating: Number.isFinite(Number(d.installedPowerKw)) ? Number(d.installedPowerKw) : 0,
            message: String((notes as Record<string, unknown>).message || ''),
            authorName: String((notes as Record<string, unknown>).authorName || ''),
            createdBy: String(d.createdBy || ''),
            createdAtIso: timestampToIso(d.createdAt),
          });
          return;
        }

        if (docSnap.id.startsWith(CONTACT_META_PREFIX)) {
          const notes =
            d.itemNotes && typeof d.itemNotes === 'object'
              ? (d.itemNotes as Record<string, unknown>)
              : {};
          const contactId = String(d.eanCode || docSnap.id.slice(CONTACT_META_PREFIX.length));
          const isDefault = contactId === DEFAULT_CONTACT_ID || notes.isDefault === '1';
          let parsedSchema: FilterParamDefinition[] | null = null;
          let parsedGroups: PhaseGroup[] | null = null;
          try {
            if (typeof notes.filterSchema === 'string') {
              parsedSchema = sanitizeFilterSchema(JSON.parse(notes.filterSchema));
            }
          } catch {
            // Ignore malformed filterSchema JSON
          }
          try {
            if (typeof notes.groups === 'string') {
              parsedGroups = sanitizeGroups(JSON.parse(notes.groups));
            }
          } catch {
            // Ignore malformed groups JSON
          }

          contactsById.set(contactId, {
            id: contactId,
            name: String(d.name || (isDefault ? DEFAULT_CONTACT_NAME : 'Kontakt')),
            order: Number.isFinite(Number(d.installedPowerKw))
              ? Number(d.installedPowerKw)
              : isDefault
                ? 0
                : 100,
            isDefault,
            filterSchema:
              parsedSchema ?? (isDefault ? createDefaultKontakt551FilterSchema() : []),
            groups: parsedGroups ?? (isDefault ? loadLocalGroups() : []),
          });
          return;
        }

        if (docSnap.id === DEFAULT_CONTACT_CF_DOC_ID) {
          const notes =
            d.itemNotes && typeof d.itemNotes === 'object'
              ? (d.itemNotes as Record<string, unknown>)
              : {};
          for (const [itemId, rawJson] of Object.entries(notes)) {
            if (typeof rawJson !== 'string') continue;
            try {
              const clean = sanitizeFilterValuesMap(JSON.parse(rawJson));
              if (Object.keys(clean).length > 0) {
                defaultCustomFilters[itemId] = clean;
              }
            } catch {
              // Ignore malformed item filter override
            }
          }
          return;
        }

        if (docSnap.id.startsWith(CONTACT_ITEM_PREFIX)) {
          const notes =
            d.itemNotes && typeof d.itemNotes === 'object'
              ? (d.itemNotes as Record<string, unknown>)
              : {};
          const contactId = String(d.contractNumber || '');
          if (!contactId) return;
          let parsedPayload: Partial<ChecklistItemTemplate> | null = null;
          if (typeof notes.payload === 'string') {
            try {
              parsedPayload = JSON.parse(notes.payload) as Partial<ChecklistItemTemplate>;
            } catch {
              parsedPayload = null;
            }
          }
          const fallbackId = docSnap.id.slice(CONTACT_ITEM_PREFIX.length);
          const item = normalizeChecklistItem({
            ...(parsedPayload ?? {}),
            id: parsedPayload?.id || fallbackId,
            title: parsedPayload?.title || String(d.name || ''),
            phase: parsedPayload?.phase || String(d.eanCode || ''),
            order: parsedPayload?.order ?? Number(d.installedPowerKw ?? 100),
            createdBy: parsedPayload?.createdBy || String(d.createdBy || 'system'),
            updatedAtIso: parsedPayload?.updatedAtIso || timestampToIso(d.updatedAt),
          });
          if (!itemsByContact[contactId]) {
            itemsByContact[contactId] = [];
          }
          itemsByContact[contactId].push(item);
          return;
        }

        projects.push({
          id: docSnap.id,
          name: String(d.name || 'Nepojmenovaný zdroj'),
          contractNumber: String(d.contractNumber || ''),
          eanCode: String(d.eanCode || ''),
          customerType: d.customerType === 'LDS' ? 'LDS' : 'ODBERATEL',
          voltage: d.voltage === 'VN' ? 'VN' : 'NN',
          pi:
            d.pi === 'DO_100' || d.pi === 'NAD_100' || d.pi === 'NAD_400' || d.pi === 'NAD_1000'
              ? d.pi
              : null,
          rv: d.rv === 'DO_1MW' || d.rv === 'NAD_1MW' ? d.rv : null,
          rp: d.rp === 'NAD_1000' ? 'NAD_1000' : 'DO_1000',
          svr: Boolean(d.svr),
          vyrobnaTypes: Array.isArray(d.vyrobnaTypes)
            ? d.vyrobnaTypes
            : d.vyrobnaType
              ? [d.vyrobnaType]
              : [],
          checkedIds: Array.isArray(d.checkedIds) ? d.checkedIds : [],
          itemNotes: d.itemNotes && typeof d.itemNotes === 'object' ? d.itemNotes : {},
          createdBy: String(d.createdBy || ''),
          createdAtIso: timestampToIso(d.createdAt),
          updatedAtIso: timestampToIso(d.updatedAt),
        });
      });

      if (!contactsById.has(DEFAULT_CONTACT_ID)) {
        contactsById.set(DEFAULT_CONTACT_ID, createDefaultContactProfile(loadLocalGroups()));
      }
      const contacts = Array.from(contactsById.values()).sort((a, b) => a.order - b.order);
      for (const list of Object.values(itemsByContact)) {
        list.sort((a, b) => a.order - b.order);
      }

      saveLocalProjects(projects);
      saveLocalFeedback(feedbackEntries);
      saveLocalContacts(contacts);
      saveLocalDefaultCustomFilters(defaultCustomFilters);
      saveLocalContactItemsMap(itemsByContact);

      callbacks.onProjectsUpdate(projects);
      callbacks.onFeedbackUpdate?.(feedbackEntries);
      callbacks.onContactsUpdate?.(contacts);
      callbacks.onDefaultCustomFiltersUpdate?.(defaultCustomFilters);
      callbacks.onContactItemsUpdate?.(itemsByContact);
    },
    (err) => {
      callbacks.onStateChange({
        mode: 'firebase',
        connected: false,
        projectId: cfg.projectId,
        uid: currentAuth?.currentUser?.uid || '',
        authEmail: currentAuth?.currentUser?.email || '',
        error: `Firestore posluchač (projects): ${err.message}`,
      });
    }
  );
}

export async function signInWithGoogleFirebase(): Promise<void> {
  if (!currentAuth) throw new Error('Firebase není inicializován.');
  const provider = new GoogleAuthProvider();
  await signInWithPopup(currentAuth, provider);
}

export function isFirebaseConnected(): boolean {
  return Boolean(currentDb && currentConfig);
}

export function getActiveConfig(): FirebaseClientConfig | null {
  return currentConfig;
}

// ============================================================================
// CRUD Operations (Cloud Firestore + Local Storage Dual Support)
// ============================================================================
export async function seedDefaultsToFirestore(): Promise<void> {
  if (!currentDb) {
    saveLocalItems([...CEZ_DEFAULT_ITEMS]);
    return;
  }
  const uid = currentAuth?.currentUser?.uid || 'system';
  const batch = writeBatch(currentDb);
  for (const item of CEZ_DEFAULT_ITEMS) {
    const ref = doc(currentDb, 'checklist_items', item.id);
    const encoded = encodePhaseForFirestore(item.phase, item.deadlineBadge);
    batch.set(ref, {
      title: item.title,
      description: encodeDescriptionWithVariant(item.description, getItemVariants(item), item.title),
      phase: encoded.phase,
      order: item.order,
      reference: encodeFiltersForFirestore(item),
      deadlineBadge: encoded.deadlineBadge,
      mandatory: item.mandatory,
      categories: [],
      voltages: item.voltages,
      technologies: [],
      exportModes: [],
      requiredFlags: [],
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

export async function upsertChecklistItem(
  item: ChecklistItemTemplate,
  isNew: boolean
): Promise<ChecklistItemTemplate> {
  const nowIso = new Date().toISOString();
  const uid = currentAuth?.currentUser?.uid || item.createdBy || 'local-user';
  const safeTitle = item.title.trim();
  const safeVariants = getItemVariants(item);
  const safeVariant = safeVariants[0] ?? '';
  const safeDescription = item.description.trim() || safeTitle;
  const updated: ChecklistItemTemplate = {
    ...item,
    title: safeTitle,
    variant: safeVariant,
    variants: safeVariants,
    description: safeDescription,
    createdBy: isNew ? uid : item.createdBy || uid,
    updatedAtIso: nowIso,
  };

  if (currentDb) {
    const ref = doc(currentDb, 'checklist_items', updated.id);
    const encoded = encodePhaseForFirestore(updated.phase, updated.deadlineBadge);
    const encodedFilters = encodeFiltersForFirestore(updated);
    const encodedDesc = encodeDescriptionWithVariant(
      updated.description,
      updated.variants,
      updated.title
    );
    if (isNew) {
      await setDoc(ref, {
        title: updated.title,
        description: encodedDesc,
        phase: encoded.phase,
        order: updated.order,
        reference: encodedFilters,
        deadlineBadge: encoded.deadlineBadge,
        mandatory: updated.mandatory,
        categories: [],
        voltages: updated.voltages,
        technologies: [],
        exportModes: [],
        requiredFlags: [],
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: updated.title,
        description: encodedDesc,
        phase: encoded.phase,
        order: updated.order,
        reference: encodedFilters,
        deadlineBadge: encoded.deadlineBadge,
        mandatory: updated.mandatory,
        categories: [],
        voltages: updated.voltages,
        technologies: [],
        exportModes: [],
        requiredFlags: [],
        updatedAt: serverTimestamp(),
      });
    }
  } else {
    const current = loadLocalItems();
    const idx = current.findIndex((i) => i.id === updated.id);
    if (idx >= 0) {
      current[idx] = updated;
    } else {
      current.push(updated);
    }
    current.sort((a, b) => a.order - b.order);
    saveLocalItems(current);
  }

  return updated;
}

export async function reorderChecklistItems(
  updates: { id: string; phase: PhaseId; order: number }[]
): Promise<void> {
  if (updates.length === 0) return;

  if (currentDb) {
    const batch = writeBatch(currentDb);
    for (const u of updates) {
      const ref = doc(currentDb, 'checklist_items', u.id);
      const encoded = encodePhaseForFirestore(u.phase);
      batch.update(ref, {
        phase: encoded.phase,
        deadlineBadge: encoded.deadlineBadge,
        order: u.order,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } else {
    const byId = new Map(updates.map((u) => [u.id, u]));
    const nowIso = new Date().toISOString();
    const next = loadLocalItems()
      .map((item) => {
        const u = byId.get(item.id);
        return u ? { ...item, phase: u.phase, order: u.order, updatedAtIso: nowIso } : item;
      })
      .sort((a, b) => a.order - b.order);
    saveLocalItems(next);
  }
}

export async function removeChecklistItem(id: string): Promise<void> {
  if (currentDb) {
    await deleteDoc(doc(currentDb, 'checklist_items', id));
  } else {
    const next = loadLocalItems().filter((i) => i.id !== id);
    saveLocalItems(next);
  }
}

export async function fetchAdminPasswordHash(): Promise<string | null> {
  if (!currentDb) return null;
  const ref = doc(currentDb, 'projects', ADMIN_CONFIG_DOC_ID);
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  const notes = snap.data()?.itemNotes;
  const hash =
    notes && typeof notes === 'object' && typeof notes.adminPasswordHash === 'string'
      ? notes.adminPasswordHash
      : null;
  saveCachedAdminHash(hash);
  return hash;
}

export async function saveAdminPasswordHash(newHash: string): Promise<void> {
  if (!currentDb) {
    saveCachedAdminHash(newHash);
    return;
  }
  const uid = currentAuth?.currentUser?.uid;
  if (!uid) {
    throw new Error('Databáze není přihlášena, heslo nelze uložit.');
  }
  const ref = doc(currentDb, 'projects', ADMIN_CONFIG_DOC_ID);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    await updateDoc(ref, {
      itemNotes: { adminPasswordHash: newHash },
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(ref, {
      name: '__admin_auth__',
      contractNumber: '',
      eanCode: '',
      installedPowerKw: 0,
      category: 'MIKROZDROJ',
      voltage: 'NN',
      technology: 'FVE',
      exportMode: 'STANDARD_PRETOKY',
      flags: [],
      checkedIds: [],
      itemNotes: { adminPasswordHash: newHash },
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  saveCachedAdminHash(newHash);
}

export async function removeChecklistItemsByIds(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  if (currentDb) {
    const batch = writeBatch(currentDb);
    for (const id of ids) {
      batch.delete(doc(currentDb, 'checklist_items', id));
    }
    await batch.commit();
  } else {
    const idSet = new Set(ids);
    const next = loadLocalItems().filter((i) => !idSet.has(i.id));
    saveLocalItems(next);
  }
}

export async function saveGroups(groups: PhaseGroup[]): Promise<void> {
  saveLocalGroups(groups);
  if (!currentDb) return;

  const ref = doc(currentDb, 'checklist_items', GROUPS_META_DOC_ID);
  const serialized = JSON.stringify(groups);
  const uid = currentAuth?.currentUser?.uid || 'local-user';

  if (groupsDocExistsInFirestore) {
    await updateDoc(ref, {
      description: serialized,
      updatedAt: serverTimestamp(),
    });
  } else {
    try {
      await setDoc(ref, {
        title: '__groups__',
        description: serialized,
        phase: 'FAZE_1_PRIPRAVA',
        order: 0,
        reference: '',
        deadlineBadge: '',
        mandatory: true,
        categories: [],
        voltages: [],
        technologies: [],
        exportModes: [],
        requiredFlags: [],
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      groupsDocExistsInFirestore = true;
    } catch {
      // Document may have been created concurrently by another user; fall back to updateDoc
      await updateDoc(ref, {
        description: serialized,
        updatedAt: serverTimestamp(),
      });
      groupsDocExistsInFirestore = true;
    }
  }
}

export async function upsertSavedProject(
  project: SavedProject,
  isNew: boolean
): Promise<SavedProject> {
  const nowIso = new Date().toISOString();
  const uid = currentAuth?.currentUser?.uid || project.createdBy || 'local-user';
  const saved: SavedProject = {
    ...project,
    createdBy: isNew ? uid : project.createdBy || uid,
    createdAtIso: isNew ? nowIso : project.createdAtIso || nowIso,
    updatedAtIso: nowIso,
  };

  if (currentDb) {
    const ref = doc(currentDb, 'projects', saved.id);
    if (isNew) {
      await setDoc(ref, {
        name: saved.name,
        contractNumber: saved.contractNumber,
        eanCode: saved.eanCode,
        installedPowerKw: 0,
        category: 'MIKROZDROJ',
        voltage: saved.voltage,
        technology: 'FVE',
        exportMode: 'STANDARD_PRETOKY',
        flags: [],
        checkedIds: saved.checkedIds,
        itemNotes: saved.itemNotes,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: saved.name,
        contractNumber: saved.contractNumber,
        eanCode: saved.eanCode,
        installedPowerKw: 0,
        category: 'MIKROZDROJ',
        voltage: saved.voltage,
        technology: 'FVE',
        exportMode: 'STANDARD_PRETOKY',
        flags: [],
        checkedIds: saved.checkedIds,
        itemNotes: saved.itemNotes,
        updatedAt: serverTimestamp(),
      });
    }
  } else {
    const current = loadLocalProjects();
    const idx = current.findIndex((p) => p.id === saved.id);
    if (idx >= 0) {
      current[idx] = saved;
    } else {
      current.unshift(saved);
    }
    saveLocalProjects(current);
  }

  return saved;
}

export async function removeSavedProject(id: string): Promise<void> {
  if (currentDb) {
    await deleteDoc(doc(currentDb, 'projects', id));
  } else {
    const next = loadLocalProjects().filter((p) => p.id !== id);
    saveLocalProjects(next);
  }
}

export async function syncLocalItemsAndProjectsToCloud(
  items: ChecklistItemTemplate[],
  projects: SavedProject[]
): Promise<void> {
  if (!currentDb) throw new Error('Firebase Firestore není připojen.');
  const uid = currentAuth?.currentUser?.uid || 'system';
  const batch = writeBatch(currentDb);

  for (const item of items) {
    const ref = doc(currentDb, 'checklist_items', item.id);
    const encoded = encodePhaseForFirestore(item.phase, item.deadlineBadge);
    batch.set(ref, {
      title: item.title,
      description: encodeDescriptionWithVariant(item.description, getItemVariants(item), item.title),
      phase: encoded.phase,
      order: item.order,
      reference: encodeFiltersForFirestore(item),
      deadlineBadge: encoded.deadlineBadge,
      mandatory: item.mandatory,
      categories: [],
      voltages: item.voltages,
      technologies: [],
      exportModes: [],
      requiredFlags: [],
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const p of projects) {
    const ref = doc(currentDb, 'projects', p.id);
    batch.set(ref, {
      name: p.name,
      contractNumber: p.contractNumber,
      eanCode: p.eanCode,
      installedPowerKw: 0,
      category: 'MIKROZDROJ',
      voltage: p.voltage,
      technology: 'FVE',
      exportMode: 'STANDARD_PRETOKY',
      flags: [],
      checkedIds: p.checkedIds,
      itemNotes: p.itemNotes,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
}

export async function submitFeedback(input: {
  category: FeedbackCategory;
  rating: number;
  message: string;
  authorName: string;
}): Promise<FeedbackEntry> {
  const trimmedMessage = input.message.trim().slice(0, 2000);
  if (!trimmedMessage) {
    throw new Error('Zpráva zpětné vazby nesmí být prázdná.');
  }

  const trimmedAuthor = input.authorName.trim().slice(0, 120);
  const safeRating = Math.max(0, Math.min(5, Math.round(input.rating)));
  const id = `${FEEDBACK_DOC_PREFIX}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const nowIso = new Date().toISOString();

  if (currentDb) {
    const uid = currentAuth?.currentUser?.uid;
    if (!uid) {
      throw new Error('Databáze není přihlášena, zpětnou vazbu nelze odeslat.');
    }
    const ref = doc(currentDb, 'projects', id);
    await setDoc(ref, {
      name: '__feedback__',
      contractNumber: input.category,
      eanCode: '',
      installedPowerKw: safeRating,
      category: 'MIKROZDROJ',
      voltage: 'NN',
      technology: 'FVE',
      exportMode: 'STANDARD_PRETOKY',
      flags: [],
      checkedIds: [],
      itemNotes: {
        message: trimmedMessage,
        authorName: trimmedAuthor,
      },
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      category: input.category,
      rating: safeRating,
      message: trimmedMessage,
      authorName: trimmedAuthor,
      createdBy: uid,
      createdAtIso: nowIso,
    };
  }

  const entry: FeedbackEntry = {
    id,
    category: input.category,
    rating: safeRating,
    message: trimmedMessage,
    authorName: trimmedAuthor,
    createdBy: 'local-user',
    createdAtIso: nowIso,
  };
  const current = loadLocalFeedback();
  saveLocalFeedback([entry, ...current]);
  return entry;
}

export async function removeFeedback(id: string): Promise<void> {
  if (currentDb) {
    await deleteDoc(doc(currentDb, 'projects', id));
  } else {
    const next = loadLocalFeedback().filter((f) => f.id !== id);
    saveLocalFeedback(next);
  }
}

// ============================================================================
// Contacts & Per-Contact Conditions / Filter Schema CRUD
// ============================================================================
function buildProjectWrapperFields(fields: {
  name: string;
  contractNumber: string;
  eanCode: string;
  installedPowerKw: number;
  itemNotes: Record<string, string>;
}) {
  return {
    name: fields.name.trim().slice(0, 200) || 'Kontakt',
    contractNumber: fields.contractNumber.slice(0, 60),
    eanCode: fields.eanCode.slice(0, 50),
    installedPowerKw: Math.max(
      0,
      Math.min(1000000, Number.isFinite(fields.installedPowerKw) ? fields.installedPowerKw : 0)
    ),
    category: 'MIKROZDROJ',
    voltage: 'NN',
    technology: 'FVE',
    exportMode: 'STANDARD_PRETOKY',
    flags: [],
    checkedIds: [],
    itemNotes: fields.itemNotes,
  };
}

async function upsertProjectDoc(
  docId: string,
  fields: {
    name: string;
    contractNumber: string;
    eanCode: string;
    installedPowerKw: number;
    itemNotes: Record<string, string>;
  }
): Promise<void> {
  if (!currentDb) return;
  const uid = currentAuth?.currentUser?.uid;
  if (!uid) {
    throw new Error('Databáze není přihlášena, data nelze uložit.');
  }
  const ref = doc(currentDb, 'projects', docId);
  const snap = await getDoc(ref);
  const baseFields = buildProjectWrapperFields(fields);

  if (snap.exists()) {
    await updateDoc(ref, {
      ...baseFields,
      updatedAt: serverTimestamp(),
    });
  } else {
    try {
      await setDoc(ref, {
        ...baseFields,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      await updateDoc(ref, {
        ...baseFields,
        updatedAt: serverTimestamp(),
      });
    }
  }
}

export async function saveContactProfile(contact: ContactProfile): Promise<void> {
  const existing = loadLocalContacts();
  const idx = existing.findIndex((c) => c.id === contact.id);
  const normalizedContact: ContactProfile = {
    ...contact,
    name: contact.name.trim() || DEFAULT_CONTACT_NAME,
  };
  if (idx >= 0) {
    existing[idx] = normalizedContact;
  } else {
    existing.push(normalizedContact);
  }
  existing.sort((a, b) => a.order - b.order);
  saveLocalContacts(existing);

  if (currentDb) {
    await upsertProjectDoc(`${CONTACT_META_PREFIX}${normalizedContact.id}`, {
      name: normalizedContact.name,
      contractNumber: '__contact__',
      eanCode: normalizedContact.id,
      installedPowerKw: normalizedContact.order,
      itemNotes: {
        filterSchema: JSON.stringify(normalizedContact.filterSchema),
        groups: JSON.stringify(normalizedContact.groups),
        isDefault: normalizedContact.isDefault ? '1' : '0',
      },
    });
  }
}

export async function saveDefaultCustomFilters(
  overrides: Record<string, FilterValues>
): Promise<Record<string, FilterValues>> {
  const clean: Record<string, FilterValues> = {};
  const itemNotes: Record<string, string> = {};
  for (const [itemId, val] of Object.entries(overrides)) {
    const sanitized = sanitizeFilterValuesMap(val);
    if (Object.keys(sanitized).length > 0) {
      clean[itemId] = sanitized;
      itemNotes[itemId] = JSON.stringify(sanitized);
    }
  }
  saveLocalDefaultCustomFilters(clean);

  if (currentDb) {
    await upsertProjectDoc(DEFAULT_CONTACT_CF_DOC_ID, {
      name: '__contact_custom_filters__',
      contractNumber: '__contact_cf__',
      eanCode: DEFAULT_CONTACT_ID,
      installedPowerKw: 0,
      itemNotes,
    });
  }

  return clean;
}

export async function createContactProfile(input: {
  name: string;
  order: number;
  copyFrom?: {
    contact: ContactProfile;
    items: ChecklistItemTemplate[];
    includeItems: boolean;
  };
}): Promise<{ contact: ContactProfile; copiedItems: ChecklistItemTemplate[] }> {
  const contactId = `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const safeName = input.name.trim().slice(0, 200) || 'Nový kontakt';
  const copySource = input.copyFrom;

  const filterSchema: FilterParamDefinition[] = copySource
    ? (JSON.parse(JSON.stringify(copySource.contact.filterSchema)) as FilterParamDefinition[])
    : [];
  const groups: PhaseGroup[] = copySource
    ? copySource.contact.groups.map((g) => ({ ...g }))
    : [];

  const contact: ContactProfile = {
    id: contactId,
    name: safeName,
    order: input.order,
    isDefault: false,
    filterSchema,
    groups,
  };

  const nowIso = new Date().toISOString();
  const uid = currentAuth?.currentUser?.uid || 'local-user';
  const copiedItems: ChecklistItemTemplate[] =
    copySource && copySource.includeItems
      ? copySource.items.map((src, idx) => {
          const newId = `ci-${Date.now().toString(36)}-${idx.toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
          const srcFilterValues = sanitizeFilterValuesMap(
            src.filterValues ?? legacyItemToFilterValues(src)
          );
          return {
            ...src,
            id: newId,
            filterValues: srcFilterValues,
            createdBy: uid,
            updatedAtIso: nowIso,
          };
        })
      : [];

  await saveContactProfile(contact);

  const localMap = loadLocalContactItemsMap();
  localMap[contactId] = [...copiedItems].sort((a, b) => a.order - b.order);
  saveLocalContactItemsMap(localMap);

  if (currentDb && copiedItems.length > 0) {
    const chunkSize = 400;
    for (let i = 0; i < copiedItems.length; i += chunkSize) {
      const chunk = copiedItems.slice(i, i + chunkSize);
      const batch = writeBatch(currentDb);
      for (const item of chunk) {
        const ref = doc(currentDb, 'projects', `${CONTACT_ITEM_PREFIX}${item.id}`);
        const baseFields = buildProjectWrapperFields({
          name: item.title || 'Podmínka',
          contractNumber: contactId,
          eanCode: item.phase,
          installedPowerKw: item.order,
          itemNotes: {
            payload: JSON.stringify(item),
          },
        });
        batch.set(ref, {
          ...baseFields,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  }

  return { contact, copiedItems };
}

export async function deleteContactProfile(contactId: string, itemIds: string[]): Promise<void> {
  if (contactId === DEFAULT_CONTACT_ID) {
    throw new Error('Výchozí kontakt nelze odstranit.');
  }

  const nextContacts = loadLocalContacts().filter((c) => c.id !== contactId);
  saveLocalContacts(nextContacts);

  const localMap = loadLocalContactItemsMap();
  delete localMap[contactId];
  saveLocalContactItemsMap(localMap);

  if (currentDb) {
    const docIdsToDelete = [
      `${CONTACT_META_PREFIX}${contactId}`,
      ...itemIds.map((id) => `${CONTACT_ITEM_PREFIX}${id}`),
    ];
    const chunkSize = 400;
    for (let i = 0; i < docIdsToDelete.length; i += chunkSize) {
      const chunk = docIdsToDelete.slice(i, i + chunkSize);
      const batch = writeBatch(currentDb);
      for (const docId of chunk) {
        batch.delete(doc(currentDb, 'projects', docId));
      }
      await batch.commit();
    }
  }
}

export async function upsertContactChecklistItem(
  contactId: string,
  item: ChecklistItemTemplate,
  isNew: boolean,
  currentDefaultOverrides: Record<string, FilterValues>
): Promise<{
  item: ChecklistItemTemplate;
  nextDefaultOverrides: Record<string, FilterValues>;
}> {
  const cleanFilterValues = sanitizeFilterValuesMap(
    item.filterValues ?? legacyItemToFilterValues(item)
  );
  const split = splitFilterValuesForDefaultContact(cleanFilterValues);
  const safeTitle = item.title.trim();
  const safeVariants = getItemVariants(item);
  const safeVariant = safeVariants[0] ?? '';
  const safeDescription = item.description.trim() || safeTitle;

  if (contactId === DEFAULT_CONTACT_ID) {
    const savedLegacy = await upsertChecklistItem(
      {
        ...item,
        title: safeTitle,
        variant: safeVariant,
        variants: safeVariants,
        description: safeDescription,
        customerTypes: split.customerTypes,
        voltages: split.voltages,
        rpRanges: split.rpRanges,
        svrFilter: split.svrFilter,
        vyrobnaTypes: split.vyrobnaTypes,
        piRanges: split.piRanges,
        rvRanges: split.rvRanges,
        filterValues: cleanFilterValues,
      },
      isNew
    );

    const nextOverrides: Record<string, FilterValues> = { ...currentDefaultOverrides };
    if (Object.keys(split.customOverrides).length > 0) {
      nextOverrides[item.id] = split.customOverrides;
    } else {
      delete nextOverrides[item.id];
    }

    let persistedOverrides = currentDefaultOverrides;
    if (JSON.stringify(nextOverrides) !== JSON.stringify(currentDefaultOverrides)) {
      persistedOverrides = await saveDefaultCustomFilters(nextOverrides);
    }

    return {
      item: { ...savedLegacy, filterValues: cleanFilterValues },
      nextDefaultOverrides: persistedOverrides,
    };
  }

  const nowIso = new Date().toISOString();
  const uid = currentAuth?.currentUser?.uid || item.createdBy || 'local-user';
  const updated: ChecklistItemTemplate = {
    ...item,
    title: safeTitle,
    variant: safeVariant,
    variants: safeVariants,
    description: safeDescription,
    customerTypes: split.customerTypes,
    voltages: split.voltages,
    rpRanges: split.rpRanges,
    svrFilter: split.svrFilter,
    vyrobnaTypes: split.vyrobnaTypes,
    piRanges: split.piRanges,
    rvRanges: split.rvRanges,
    filterValues: cleanFilterValues,
    createdBy: isNew ? uid : item.createdBy || uid,
    updatedAtIso: nowIso,
  };

  if (currentDb) {
    const ref = doc(currentDb, 'projects', `${CONTACT_ITEM_PREFIX}${updated.id}`);
    const baseFields = buildProjectWrapperFields({
      name: updated.title || 'Podmínka',
      contractNumber: contactId,
      eanCode: updated.phase,
      installedPowerKw: updated.order,
      itemNotes: {
        payload: JSON.stringify(updated),
      },
    });
    if (isNew) {
      await setDoc(ref, {
        ...baseFields,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...baseFields,
        updatedAt: serverTimestamp(),
      });
    }
  } else {
    const localMap = loadLocalContactItemsMap();
    const list = [...(localMap[contactId] ?? [])];
    const idx = list.findIndex((i) => i.id === updated.id);
    if (idx >= 0) {
      list[idx] = updated;
    } else {
      list.push(updated);
    }
    list.sort((a, b) => a.order - b.order);
    localMap[contactId] = list;
    saveLocalContactItemsMap(localMap);
  }

  return {
    item: updated,
    nextDefaultOverrides: currentDefaultOverrides,
  };
}

export async function removeContactChecklistItem(
  contactId: string,
  itemId: string,
  currentDefaultOverrides: Record<string, FilterValues>
): Promise<Record<string, FilterValues>> {
  if (contactId === DEFAULT_CONTACT_ID) {
    await removeChecklistItem(itemId);
    if (itemId in currentDefaultOverrides) {
      const nextOverrides = { ...currentDefaultOverrides };
      delete nextOverrides[itemId];
      return saveDefaultCustomFilters(nextOverrides);
    }
    return currentDefaultOverrides;
  }

  if (currentDb) {
    await deleteDoc(doc(currentDb, 'projects', `${CONTACT_ITEM_PREFIX}${itemId}`));
  } else {
    const localMap = loadLocalContactItemsMap();
    localMap[contactId] = (localMap[contactId] ?? []).filter((i) => i.id !== itemId);
    saveLocalContactItemsMap(localMap);
  }
  return currentDefaultOverrides;
}

export async function removeContactChecklistItemsByIds(
  contactId: string,
  itemIds: string[],
  currentDefaultOverrides: Record<string, FilterValues>
): Promise<Record<string, FilterValues>> {
  if (itemIds.length === 0) return currentDefaultOverrides;

  if (contactId === DEFAULT_CONTACT_ID) {
    await removeChecklistItemsByIds(itemIds);
    const hasAffectedOverride = itemIds.some((id) => id in currentDefaultOverrides);
    if (hasAffectedOverride) {
      const nextOverrides = { ...currentDefaultOverrides };
      for (const id of itemIds) {
        delete nextOverrides[id];
      }
      return saveDefaultCustomFilters(nextOverrides);
    }
    return currentDefaultOverrides;
  }

  if (currentDb) {
    const chunkSize = 400;
    for (let i = 0; i < itemIds.length; i += chunkSize) {
      const chunk = itemIds.slice(i, i + chunkSize);
      const batch = writeBatch(currentDb);
      for (const id of chunk) {
        batch.delete(doc(currentDb, 'projects', `${CONTACT_ITEM_PREFIX}${id}`));
      }
      await batch.commit();
    }
  } else {
    const idSet = new Set(itemIds);
    const localMap = loadLocalContactItemsMap();
    localMap[contactId] = (localMap[contactId] ?? []).filter((i) => !idSet.has(i.id));
    saveLocalContactItemsMap(localMap);
  }
  return currentDefaultOverrides;
}

export async function reorderContactChecklistItems(
  contactId: string,
  updates: { id: string; phase: PhaseId; order: number }[],
  currentItems: ChecklistItemTemplate[]
): Promise<void> {
  if (updates.length === 0) return;

  if (contactId === DEFAULT_CONTACT_ID) {
    await reorderChecklistItems(updates);
    return;
  }

  const byId = new Map(updates.map((u) => [u.id, u]));
  const nowIso = new Date().toISOString();

  if (currentDb) {
    const itemById = new Map(currentItems.map((it) => [it.id, it]));
    const updatedList: ChecklistItemTemplate[] = [];
    for (const u of updates) {
      const existing = itemById.get(u.id);
      if (!existing) continue;
      updatedList.push({
        ...existing,
        phase: u.phase,
        order: u.order,
        updatedAtIso: nowIso,
      });
    }

    const chunkSize = 400;
    for (let i = 0; i < updatedList.length; i += chunkSize) {
      const chunk = updatedList.slice(i, i + chunkSize);
      const batch = writeBatch(currentDb);
      for (const item of chunk) {
        const ref = doc(currentDb, 'projects', `${CONTACT_ITEM_PREFIX}${item.id}`);
        const baseFields = buildProjectWrapperFields({
          name: item.title || 'Podmínka',
          contractNumber: contactId,
          eanCode: item.phase,
          installedPowerKw: item.order,
          itemNotes: {
            payload: JSON.stringify(item),
          },
        });
        batch.update(ref, {
          ...baseFields,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } else {
    const localMap = loadLocalContactItemsMap();
    const list = (localMap[contactId] ?? currentItems)
      .map((item) => {
        const u = byId.get(item.id);
        return u ? { ...item, phase: u.phase, order: u.order, updatedAtIso: nowIso } : item;
      })
      .sort((a, b) => a.order - b.order);
    localMap[contactId] = list;
    saveLocalContactItemsMap(localMap);
  }
}

export async function saveContactGroups(
  contact: ContactProfile,
  nextGroups: PhaseGroup[]
): Promise<void> {
  if (contact.id === DEFAULT_CONTACT_ID) {
    await saveGroups(nextGroups);
    return;
  }
  await saveContactProfile({
    ...contact,
    groups: nextGroups,
  });
}
