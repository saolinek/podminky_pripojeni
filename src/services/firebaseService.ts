import { initializeApp, getApps, deleteApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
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
  type CombinationRule,
  type CombinationRulesMap,
  type ConditionItem,
  type ContactProfile,
  createStarterFilterSchema,
  DEFAULT_CONTACT_ID,
  DEFAULT_CONTACT_NAME,
  DEFAULT_GROUPS,
  type FeedbackCategory,
  type FeedbackEntry,
  type FilterParamDefinition,
  type FilterValues,
  hashComboKey,
  type PhaseGroup,
  type PhaseId,
} from '../types';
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
const LS_CONTACTS_KEY = 'podminky_v2_contacts';
const LS_CONDITIONS_KEY = 'podminky_v2_conditions';
const LS_RULES_KEY = 'podminky_v2_rules';
const LS_FEEDBACK_KEY = 'podminky_v2_feedback';
const LS_ACTIVE_CONTACT_KEY = 'podminky_v2_active_contact';

const ADMIN_CONFIG_DOC_ID = 'sys_admin_config';
const FEEDBACK_DOC_PREFIX = 'fb-';
const V2_PROFILE_PREFIX = 'v2-profile-';
const V2_COND_PREFIX = 'v2-cond-';
const V2_RULE_PREFIX = 'v2-rule-';

const DEFAULT_FIREBASE_CONFIG: FirebaseClientConfig = {
  apiKey: 'AIzaSyD1fby84nt24fZEF2MUYs793KFOc-fWfrU',
  authDomain: 'cez-podminky-pripojeni.firebaseapp.com',
  projectId: 'cez-podminky-pripojeni',
  storageBucket: 'cez-podminky-pripojeni.firebasestorage.app',
  messagingSenderId: '401109942749',
  appId: '1:401109942749:web:621f4ee4bcbb67f3b2b634',
};

let currentAuth: Auth | null = null;
let currentDb: Firestore | null = null;
let currentConfig: FirebaseClientConfig | null = null;
let unsubAuth: (() => void) | null = null;
let unsubProjects: (() => void) | null = null;
let unsubAdminConfig: (() => void) | null = null;
let connectionGen = 0;

function timestampToIso(val: unknown): string {
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as Timestamp).toDate === 'function'
  ) {
    return (val as Timestamp).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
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
      options,
      defaultValue,
    };

    if (obj.showWhen && typeof obj.showWhen === 'object') {
      const sw = obj.showWhen as Record<string, unknown>;
      const paramId = typeof sw.paramId === 'string' ? sw.paramId.trim() : '';
      if (paramId) {
        const optionIds = Array.isArray(sw.optionIds)
          ? sw.optionIds.filter((x): x is string => typeof x === 'string' && x.length > 0)
          : [];
        def.showWhen = { paramId, optionIds };
      }
    }
    out.push(def);
  }
  return out;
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

function sanitizeFilterValuesMap(raw: unknown): FilterValues {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: FilterValues = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof k === 'string' && k.length > 0 && Array.isArray(v)) {
      const cleaned = Array.from(
        new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0))
      );
      if (cleaned.length > 0) {
        result[k] = cleaned;
      }
    }
  }
  return result;
}

function normalizeCondition(raw: Partial<ConditionItem>): ConditionItem {
  return {
    id: String(raw.id || ''),
    title: String(raw.title || '').trim(),
    description: String(raw.description || '').trim(),
    phase: String(raw.phase || DEFAULT_GROUPS[0].id),
    order: Number.isFinite(Number(raw.order)) ? Number(raw.order) : 100,
    createdBy: String(raw.createdBy || 'system'),
    updatedAtIso: String(raw.updatedAtIso || new Date().toISOString()),
  };
}

export function createDefaultContactProfile(): ContactProfile {
  return {
    id: DEFAULT_CONTACT_ID,
    name: DEFAULT_CONTACT_NAME,
    order: 0,
    isDefault: true,
    filterSchema: createStarterFilterSchema(),
    groups: DEFAULT_GROUPS.map((g) => ({ ...g })),
  };
}

// ============================================================================
// Firebase Config Helpers
// ============================================================================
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

export function isFirebaseConnected(): boolean {
  return Boolean(currentDb && currentConfig);
}

// ============================================================================
// Local Storage Fallback Helpers
// ============================================================================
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
          cleaned.push({
            id: c.id,
            name:
              typeof c.name === 'string' && c.name.trim() ? c.name.trim() : DEFAULT_CONTACT_NAME,
            order: Number.isFinite(Number(c.order)) ? Number(c.order) : isDefault ? 0 : 100,
            isDefault,
            filterSchema:
              sanitizeFilterSchema(c.filterSchema) ??
              (isDefault ? createStarterFilterSchema() : []),
            groups:
              sanitizeGroups(c.groups) ??
              (isDefault ? DEFAULT_GROUPS.map((g) => ({ ...g })) : []),
          });
        }
        if (cleaned.length > 0) {
          return cleaned.sort((a, b) => a.order - b.order);
        }
      }
    }
  } catch {
    // Ignore corrupted storage
  }
  const fallback = [createDefaultContactProfile()];
  saveLocalContacts(fallback);
  return fallback;
}

export function saveLocalContacts(contacts: ContactProfile[]): void {
  localStorage.setItem(LS_CONTACTS_KEY, JSON.stringify(contacts));
}

export function loadLocalConditionsMap(): Record<string, ConditionItem[]> {
  try {
    const raw = localStorage.getItem(LS_CONDITIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, Partial<ConditionItem>[]>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out: Record<string, ConditionItem[]> = {};
        for (const [contactId, list] of Object.entries(parsed)) {
          if (Array.isArray(list)) {
            out[contactId] = list
              .map(normalizeCondition)
              .filter((c) => c.id.length > 0)
              .sort((a, b) => a.order - b.order);
          }
        }
        return out;
      }
    }
  } catch {
    // Ignore
  }
  return {};
}

export function saveLocalConditionsMap(map: Record<string, ConditionItem[]>): void {
  localStorage.setItem(LS_CONDITIONS_KEY, JSON.stringify(map));
}

export function loadLocalRulesMap(): Record<string, CombinationRulesMap> {
  try {
    const raw = localStorage.getItem(LS_RULES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, CombinationRulesMap>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // Ignore
  }
  return {};
}

export function saveLocalRulesMap(map: Record<string, CombinationRulesMap>): void {
  localStorage.setItem(LS_RULES_KEY, JSON.stringify(map));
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

// ============================================================================
// Firestore Wrapper Helper (compatible with existing deployed firestore.rules)
// ============================================================================
function buildProjectWrapperFields(fields: {
  name: string;
  contractNumber: string;
  eanCode: string;
  installedPowerKw: number;
  itemNotes: Record<string, string>;
}) {
  return {
    name: fields.name.trim().slice(0, 200) || 'Item',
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

function getRuleDocId(contactId: string, comboKey: string): string {
  const safeContact = contactId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48);
  return `${V2_RULE_PREFIX}${safeContact}__${hashComboKey(comboKey)}`;
}

// ============================================================================
// Firebase Connection & Real-time Listeners
// ============================================================================
export async function connectAndSubscribeFirebase(
  cfg: FirebaseClientConfig,
  callbacks: {
    onStateChange: (state: DbConnectionState) => void;
    onContactsUpdate: (contacts: ContactProfile[]) => void;
    onConditionsUpdate: (conditionsByContact: Record<string, ConditionItem[]>) => void;
    onRulesUpdate: (rulesByContact: Record<string, CombinationRulesMap>) => void;
    onFeedbackUpdate?: (entries: FeedbackEntry[]) => void;
    onAdminHashUpdate?: (hash: string | null) => void;
  }
): Promise<void> {
  const myGen = ++connectionGen;

  if (unsubAuth) {
    unsubAuth();
    unsubAuth = null;
  }
  if (unsubProjects) {
    unsubProjects();
    unsubProjects = null;
  }
  if (unsubAdminConfig) {
    unsubAdminConfig();
    unsubAdminConfig = null;
  }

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

  currentAuth = auth;

  try {
    await auth.authStateReady();
  } catch {
    // Proceed to anonymous sign-in
  }
  if (myGen !== connectionGen) return;

  let authWarning = '';
  if (!auth.currentUser) {
    try {
      await signInAnonymously(auth);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      authWarning = `Upozornění přihlášení: ${msg}`;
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

  // Real-time listener on shared admin password hash
  const adminDocRef = doc(db, 'projects', ADMIN_CONFIG_DOC_ID);
  unsubAdminConfig = onSnapshot(
    adminDocRef,
    (docSnap) => {
      if (docSnap.metadata.fromCache && !docSnap.exists()) return;
      const notes = docSnap.exists() ? docSnap.data()?.itemNotes : null;
      const hash =
        notes && typeof notes === 'object' && typeof notes.adminPasswordHash === 'string'
          ? notes.adminPasswordHash
          : null;
      saveCachedAdminHash(hash);
      callbacks.onAdminHashUpdate?.(hash);
    },
    () => {
      // Ignore transient listener errors
    }
  );

  // Real-time listener on v2 profiles, conditions, rules, and feedback
  const projectsQuery = query(collection(db, 'projects'), orderBy('updatedAt', 'desc'));
  unsubProjects = onSnapshot(
    projectsQuery,
    (snapshot) => {
      const contactsById = new Map<string, ContactProfile>();
      const conditionsByContact: Record<string, ConditionItem[]> = {};
      const rulesByContact: Record<string, CombinationRulesMap> = {};
      const feedbackEntries: FeedbackEntry[] = [];

      snapshot.forEach((docSnap) => {
        if (docSnap.id === ADMIN_CONFIG_DOC_ID) return;
        const d = docSnap.data();
        const notes =
          d.itemNotes && typeof d.itemNotes === 'object'
            ? (d.itemNotes as Record<string, unknown>)
            : {};

        if (docSnap.id.startsWith(FEEDBACK_DOC_PREFIX)) {
          const rawCat = String(d.contractNumber || '');
          const validCategory: FeedbackCategory =
            rawCat === 'NAPAD' || rawCat === 'CHYBA' || rawCat === 'PODMINKA' || rawCat === 'JINE'
              ? rawCat
              : 'JINE';
          feedbackEntries.push({
            id: docSnap.id,
            category: validCategory,
            rating: Number.isFinite(Number(d.installedPowerKw)) ? Number(d.installedPowerKw) : 0,
            message: String(notes.message || ''),
            authorName: String(notes.authorName || ''),
            createdBy: String(d.createdBy || ''),
            createdAtIso: timestampToIso(d.createdAt),
          });
          return;
        }

        if (docSnap.id.startsWith(V2_PROFILE_PREFIX)) {
          const contactId = String(d.eanCode || docSnap.id.slice(V2_PROFILE_PREFIX.length));
          const isDefault = contactId === DEFAULT_CONTACT_ID || notes.isDefault === '1';
          let parsedSchema: FilterParamDefinition[] | null = null;
          let parsedGroups: PhaseGroup[] | null = null;
          try {
            if (typeof notes.filterSchema === 'string') {
              parsedSchema = sanitizeFilterSchema(JSON.parse(notes.filterSchema));
            }
          } catch {
            // Ignore malformed JSON
          }
          try {
            if (typeof notes.groups === 'string') {
              parsedGroups = sanitizeGroups(JSON.parse(notes.groups));
            }
          } catch {
            // Ignore malformed JSON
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
            filterSchema: parsedSchema ?? (isDefault ? createStarterFilterSchema() : []),
            groups: parsedGroups ?? (isDefault ? DEFAULT_GROUPS.map((g) => ({ ...g })) : []),
          });
          return;
        }

        if (docSnap.id.startsWith(V2_COND_PREFIX)) {
          const contactId = String(d.contractNumber || '');
          if (!contactId) return;
          let parsedPayload: Partial<ConditionItem> | null = null;
          if (typeof notes.payload === 'string') {
            try {
              parsedPayload = JSON.parse(notes.payload) as Partial<ConditionItem>;
            } catch {
              parsedPayload = null;
            }
          }
          const fallbackId = docSnap.id.slice(V2_COND_PREFIX.length);
          const item = normalizeCondition({
            ...(parsedPayload ?? {}),
            id: parsedPayload?.id || fallbackId,
            title: parsedPayload?.title || String(d.name || ''),
            phase: parsedPayload?.phase || String(d.eanCode || DEFAULT_GROUPS[0].id),
            order: parsedPayload?.order ?? Number(d.installedPowerKw ?? 100),
            createdBy: parsedPayload?.createdBy || String(d.createdBy || 'system'),
            updatedAtIso: parsedPayload?.updatedAtIso || timestampToIso(d.updatedAt),
          });
          if (!conditionsByContact[contactId]) {
            conditionsByContact[contactId] = [];
          }
          conditionsByContact[contactId].push(item);
          return;
        }

        if (docSnap.id.startsWith(V2_RULE_PREFIX)) {
          const contactId = String(d.contractNumber || '');
          if (!contactId || typeof notes.payload !== 'string') return;
          try {
            const parsed = JSON.parse(notes.payload) as Partial<CombinationRule>;
            if (typeof parsed.comboKey === 'string' && parsed.comboKey.length > 0) {
              const rule: CombinationRule = {
                comboKey: parsed.comboKey,
                filterValues: sanitizeFilterValuesMap(parsed.filterValues),
                conditionIds: Array.isArray(parsed.conditionIds)
                  ? Array.from(
                      new Set(
                        parsed.conditionIds.filter(
                          (x): x is string => typeof x === 'string' && x.length > 0
                        )
                      )
                    )
                  : [],
                updatedAtIso: parsed.updatedAtIso || timestampToIso(d.updatedAt),
              };
              if (!rulesByContact[contactId]) {
                rulesByContact[contactId] = {};
              }
              rulesByContact[contactId][rule.comboKey] = rule;
            }
          } catch {
            // Ignore malformed rule
          }
        }
      });

      if (!contactsById.has(DEFAULT_CONTACT_ID)) {
        contactsById.set(DEFAULT_CONTACT_ID, createDefaultContactProfile());
      }
      const contacts = Array.from(contactsById.values()).sort((a, b) => a.order - b.order);
      for (const list of Object.values(conditionsByContact)) {
        list.sort((a, b) => a.order - b.order);
      }

      saveLocalContacts(contacts);
      saveLocalConditionsMap(conditionsByContact);
      saveLocalRulesMap(rulesByContact);
      saveLocalFeedback(feedbackEntries);

      callbacks.onContactsUpdate(contacts);
      callbacks.onConditionsUpdate(conditionsByContact);
      callbacks.onRulesUpdate(rulesByContact);
      callbacks.onFeedbackUpdate?.(feedbackEntries);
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
        error: `Firestore posluchač: ${err.message}`,
      });
    }
  );
}

// ============================================================================
// Admin Password Hash
// ============================================================================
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
  await upsertProjectDoc(ADMIN_CONFIG_DOC_ID, {
    name: '__admin_auth__',
    contractNumber: '',
    eanCode: '',
    installedPowerKw: 0,
    itemNotes: { adminPasswordHash: newHash },
  });
  saveCachedAdminHash(newHash);
}

// ============================================================================
// Feedback CRUD
// ============================================================================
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
      ...buildProjectWrapperFields({
        name: '__feedback__',
        contractNumber: input.category,
        eanCode: '',
        installedPowerKw: safeRating,
        itemNotes: {
          message: trimmedMessage,
          authorName: trimmedAuthor,
        },
      }),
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
  saveLocalFeedback([entry, ...loadLocalFeedback()]);
  return entry;
}

export async function removeFeedback(id: string): Promise<void> {
  if (currentDb) {
    await deleteDoc(doc(currentDb, 'projects', id));
  } else {
    saveLocalFeedback(loadLocalFeedback().filter((f) => f.id !== id));
  }
}

// ============================================================================
// Contacts CRUD
// ============================================================================
export async function saveContactProfile(contact: ContactProfile): Promise<void> {
  const existing = loadLocalContacts();
  const idx = existing.findIndex((c) => c.id === contact.id);
  const normalized: ContactProfile = {
    ...contact,
    name: contact.name.trim() || DEFAULT_CONTACT_NAME,
  };
  if (idx >= 0) {
    existing[idx] = normalized;
  } else {
    existing.push(normalized);
  }
  existing.sort((a, b) => a.order - b.order);
  saveLocalContacts(existing);

  if (currentDb) {
    await upsertProjectDoc(`${V2_PROFILE_PREFIX}${normalized.id}`, {
      name: normalized.name,
      contractNumber: '__v2_contact__',
      eanCode: normalized.id,
      installedPowerKw: normalized.order,
      itemNotes: {
        filterSchema: JSON.stringify(normalized.filterSchema),
        groups: JSON.stringify(normalized.groups),
        isDefault: normalized.isDefault ? '1' : '0',
      },
    });
  }
}

export async function createContactProfile(input: {
  name: string;
  order: number;
  copyFrom?: {
    contact: ContactProfile;
    conditions: ConditionItem[];
    rules: CombinationRulesMap;
    includeItems: boolean;
  };
}): Promise<{
  contact: ContactProfile;
  copiedConditions: ConditionItem[];
  copiedRules: CombinationRulesMap;
}> {
  const contactId = `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const safeName = input.name.trim().slice(0, 200) || 'Nový kontakt';
  const copySource = input.copyFrom;

  const filterSchema: FilterParamDefinition[] = copySource
    ? (JSON.parse(JSON.stringify(copySource.contact.filterSchema)) as FilterParamDefinition[])
    : [];
  const groups: PhaseGroup[] = copySource
    ? copySource.contact.groups.map((g) => ({ ...g }))
    : [{ id: `grp-${Date.now().toString(36)}`, title: 'Základní podmínky' }];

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
  const idMap = new Map<string, string>();

  const copiedConditions: ConditionItem[] =
    copySource && copySource.includeItems
      ? copySource.conditions.map((src, idx) => {
          const newId = `cond-${Date.now().toString(36)}-${idx.toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
          idMap.set(src.id, newId);
          return {
            ...src,
            id: newId,
            createdBy: uid,
            updatedAtIso: nowIso,
          };
        })
      : [];

  const copiedRules: CombinationRulesMap = {};
  if (copySource && copySource.includeItems) {
    for (const [comboKey, rule] of Object.entries(copySource.rules)) {
      const mappedIds = rule.conditionIds
        .map((oldId) => idMap.get(oldId))
        .filter((x): x is string => Boolean(x));
      if (mappedIds.length > 0) {
        copiedRules[comboKey] = {
          comboKey,
          filterValues: JSON.parse(JSON.stringify(rule.filterValues)) as FilterValues,
          conditionIds: mappedIds,
          updatedAtIso: nowIso,
        };
      }
    }
  }

  await saveContactProfile(contact);

  const localConds = loadLocalConditionsMap();
  localConds[contactId] = [...copiedConditions].sort((a, b) => a.order - b.order);
  saveLocalConditionsMap(localConds);

  const localRules = loadLocalRulesMap();
  localRules[contactId] = copiedRules;
  saveLocalRulesMap(localRules);

  if (currentDb) {
    const writes: { docId: string; data: ReturnType<typeof buildProjectWrapperFields> }[] = [];
    for (const cond of copiedConditions) {
      writes.push({
        docId: `${V2_COND_PREFIX}${cond.id}`,
        data: buildProjectWrapperFields({
          name: cond.title || 'Podmínka',
          contractNumber: contactId,
          eanCode: cond.phase,
          installedPowerKw: cond.order,
          itemNotes: { payload: JSON.stringify(cond) },
        }),
      });
    }
    for (const rule of Object.values(copiedRules)) {
      writes.push({
        docId: getRuleDocId(contactId, rule.comboKey),
        data: buildProjectWrapperFields({
          name: '__v2_rule__',
          contractNumber: contactId,
          eanCode: hashComboKey(rule.comboKey),
          installedPowerKw: rule.conditionIds.length,
          itemNotes: { payload: JSON.stringify(rule) },
        }),
      });
    }

    const chunkSize = 400;
    for (let i = 0; i < writes.length; i += chunkSize) {
      const chunk = writes.slice(i, i + chunkSize);
      const batch = writeBatch(currentDb);
      for (const w of chunk) {
        batch.set(doc(currentDb, 'projects', w.docId), {
          ...w.data,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  }

  return { contact, copiedConditions, copiedRules };
}

export async function deleteContactProfile(
  contactId: string,
  conditionIds: string[],
  comboKeys: string[]
): Promise<void> {
  if (contactId === DEFAULT_CONTACT_ID) {
    throw new Error('Výchozí kontakt nelze odstranit.');
  }

  saveLocalContacts(loadLocalContacts().filter((c) => c.id !== contactId));

  const localConds = loadLocalConditionsMap();
  delete localConds[contactId];
  saveLocalConditionsMap(localConds);

  const localRules = loadLocalRulesMap();
  delete localRules[contactId];
  saveLocalRulesMap(localRules);

  if (currentDb) {
    const docIdsToDelete = [
      `${V2_PROFILE_PREFIX}${contactId}`,
      ...conditionIds.map((id) => `${V2_COND_PREFIX}${id}`),
      ...comboKeys.map((key) => getRuleDocId(contactId, key)),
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

// ============================================================================
// Conditions CRUD
// ============================================================================
export async function upsertCondition(
  contactId: string,
  condition: ConditionItem,
  isNew: boolean
): Promise<ConditionItem> {
  const nowIso = new Date().toISOString();
  const uid = currentAuth?.currentUser?.uid || condition.createdBy || 'local-user';
  const updated: ConditionItem = {
    ...condition,
    title: condition.title.trim(),
    description: condition.description.trim(),
    createdBy: isNew ? uid : condition.createdBy || uid,
    updatedAtIso: nowIso,
  };

  if (currentDb) {
    const ref = doc(currentDb, 'projects', `${V2_COND_PREFIX}${updated.id}`);
    const baseFields = buildProjectWrapperFields({
      name: updated.title || 'Podmínka',
      contractNumber: contactId,
      eanCode: updated.phase,
      installedPowerKw: updated.order,
      itemNotes: { payload: JSON.stringify(updated) },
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
    const localMap = loadLocalConditionsMap();
    const list = [...(localMap[contactId] ?? [])];
    const idx = list.findIndex((i) => i.id === updated.id);
    if (idx >= 0) list[idx] = updated;
    else list.push(updated);
    list.sort((a, b) => a.order - b.order);
    localMap[contactId] = list;
    saveLocalConditionsMap(localMap);
  }

  return updated;
}

export async function removeConditionsByIds(
  contactId: string,
  conditionIds: string[]
): Promise<void> {
  if (conditionIds.length === 0) return;

  if (currentDb) {
    const chunkSize = 400;
    for (let i = 0; i < conditionIds.length; i += chunkSize) {
      const chunk = conditionIds.slice(i, i + chunkSize);
      const batch = writeBatch(currentDb);
      for (const id of chunk) {
        batch.delete(doc(currentDb, 'projects', `${V2_COND_PREFIX}${id}`));
      }
      await batch.commit();
    }
  } else {
    const idSet = new Set(conditionIds);
    const localMap = loadLocalConditionsMap();
    localMap[contactId] = (localMap[contactId] ?? []).filter((c) => !idSet.has(c.id));
    saveLocalConditionsMap(localMap);
  }
}

export async function reorderConditions(
  contactId: string,
  updates: { id: string; phase: PhaseId; order: number }[],
  currentConditions: ConditionItem[]
): Promise<void> {
  if (updates.length === 0) return;

  const byId = new Map(updates.map((u) => [u.id, u]));
  const nowIso = new Date().toISOString();

  if (currentDb) {
    const condById = new Map(currentConditions.map((c) => [c.id, c]));
    const updatedList: ConditionItem[] = [];
    for (const u of updates) {
      const existing = condById.get(u.id);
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
        const ref = doc(currentDb, 'projects', `${V2_COND_PREFIX}${item.id}`);
        const baseFields = buildProjectWrapperFields({
          name: item.title || 'Podmínka',
          contractNumber: contactId,
          eanCode: item.phase,
          installedPowerKw: item.order,
          itemNotes: { payload: JSON.stringify(item) },
        });
        batch.update(ref, {
          ...baseFields,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } else {
    const localMap = loadLocalConditionsMap();
    const list = (localMap[contactId] ?? currentConditions)
      .map((item) => {
        const u = byId.get(item.id);
        return u ? { ...item, phase: u.phase, order: u.order, updatedAtIso: nowIso } : item;
      })
      .sort((a, b) => a.order - b.order);
    localMap[contactId] = list;
    saveLocalConditionsMap(localMap);
  }
}

// ============================================================================
// Combination Rules CRUD (Assigning conditions to a selected filter combination)
// ============================================================================
export async function saveCombinationRule(
  contactId: string,
  rule: CombinationRule
): Promise<CombinationRule> {
  const cleanIds = Array.from(new Set(rule.conditionIds.filter(Boolean)));
  const updated: CombinationRule = {
    comboKey: rule.comboKey,
    filterValues: sanitizeFilterValuesMap(rule.filterValues),
    conditionIds: cleanIds,
    updatedAtIso: new Date().toISOString(),
  };

  const localRules = loadLocalRulesMap();
  if (!localRules[contactId]) localRules[contactId] = {};
  if (cleanIds.length === 0) {
    delete localRules[contactId][updated.comboKey];
  } else {
    localRules[contactId][updated.comboKey] = updated;
  }
  saveLocalRulesMap(localRules);

  if (currentDb) {
    const docId = getRuleDocId(contactId, updated.comboKey);
    if (cleanIds.length === 0) {
      try {
        await deleteDoc(doc(currentDb, 'projects', docId));
      } catch {
        // Ignore if document doesn't exist
      }
    } else {
      await upsertProjectDoc(docId, {
        name: '__v2_rule__',
        contractNumber: contactId,
        eanCode: hashComboKey(updated.comboKey),
        installedPowerKw: cleanIds.length,
        itemNotes: { payload: JSON.stringify(updated) },
      });
    }
  }

  return updated;
}

// ============================================================================
// Optional One-Click Read-Only Import from Legacy v1 checklist_items
// ============================================================================
export async function importLegacyConditionsToContact(
  contactId: string,
  existingConditions: ConditionItem[],
  defaultPhaseId: PhaseId
): Promise<ConditionItem[]> {
  if (!currentDb) {
    throw new Error('Pro import z původní databáze je nutné připojení k Firebase.');
  }
  const snap = await getDocs(query(collection(currentDb, 'checklist_items'), orderBy('order', 'asc')));
  const uid = currentAuth?.currentUser?.uid || 'local-user';
  const nowIso = new Date().toISOString();
  const existingTitles = new Set(existingConditions.map((c) => c.title.trim().toLowerCase()));
  let nextOrder =
    existingConditions.reduce((max, c) => Math.max(max, c.order), 0) + 10;

  const toCreate: ConditionItem[] = [];
  snap.forEach((docSnap) => {
    if (docSnap.id === 'meta_groups_v1') return;
    const d = docSnap.data();
    const title = String(d.title || '').trim();
    if (!title || existingTitles.has(title.toLowerCase())) return;
    existingTitles.add(title.toLowerCase());

    let description = String(d.description || '').trim();
    if (description.startsWith('var1:')) {
      try {
        const parsed = JSON.parse(description.slice(5)) as { d?: string };
        description = typeof parsed.d === 'string' ? parsed.d.trim() : '';
      } catch {
        description = '';
      }
    }
    if (description === title) description = '';

    toCreate.push({
      id: `cond-${Date.now().toString(36)}-${toCreate.length.toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      title,
      description,
      phase: defaultPhaseId,
      order: nextOrder,
      createdBy: uid,
      updatedAtIso: nowIso,
    });
    nextOrder += 10;
  });

  if (toCreate.length === 0) return [];

  const chunkSize = 400;
  for (let i = 0; i < toCreate.length; i += chunkSize) {
    const chunk = toCreate.slice(i, i + chunkSize);
    const batch = writeBatch(currentDb);
    for (const cond of chunk) {
      batch.set(doc(currentDb, 'projects', `${V2_COND_PREFIX}${cond.id}`), {
        ...buildProjectWrapperFields({
          name: cond.title,
          contractNumber: contactId,
          eanCode: cond.phase,
          installedPowerKw: cond.order,
          itemNotes: { payload: JSON.stringify(cond) },
        }),
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }

  return toCreate;
}
