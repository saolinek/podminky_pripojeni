import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  Download,
  ListChecks,
  Lock,
  MessageSquare,
  Moon,
  Sun,
  Zap,
} from 'lucide-react';
import {
  type CombinationRulesMap,
  type ConditionItem,
  type ContactProfile,
  DEFAULT_CONTACT_ID,
  type FeedbackCategory,
  type FeedbackEntry,
  type FilterParamDefinition,
  type FilterValues,
  getDefaultFilterValues,
  normalizeFilterValues,
  type PhaseGroup,
  type PhaseId,
} from './types';
import {
  connectAndSubscribeFirebase,
  createContactProfile,
  createDefaultContactProfile,
  type DbConnectionState,
  deleteContactProfile,
  fetchAdminPasswordHash,
  type FirebaseClientConfig,
  getSavedFirebaseConfig,
  importLegacyConditionsToContact,
  isFirebaseConnected,
  loadLocalConditionsMap,
  loadLocalContacts,
  loadLocalFeedback,
  loadLocalRulesMap,
  loadSavedActiveContactId,
  removeConditionsByIds,
  removeFeedback,
  reorderConditions,
  saveActiveContactId,
  saveAdminPasswordHash,
  saveCombinationRule,
  saveContactProfile,
  submitFeedback,
  upsertCondition,
} from './services/firebaseService';
import {
  ADMIN_SESSION_STORAGE_KEY,
  type AdminRole,
  clearAdminSession,
  hashPassword,
  isAdminSessionPersistent,
  loadAdminSession,
  loadCachedAdminHash,
  saveAdminSession,
  saveCachedAdminHash,
  verifyCanChangeAdminPassword,
  verifyLoginPassword,
} from './services/adminAuthService';
import { sendFeedbackEmailNotification } from './services/feedbackNotificationService';
import { downloadStandaloneContactHtml } from './services/htmlExportService';
import {
  type ChecklistStatusFilter,
  DEFAULT_CHECKLIST_VIEW_STATE,
  loadWorkspaceState,
  type PersistedWorkspaceState,
  saveWorkspaceState,
} from './services/workspaceStateService';
import { PlantConfigurator } from './components/PlantConfigurator';
import { ChecklistView } from './components/ChecklistView';
import { ConditionsListView } from './components/ConditionsListView';
import { FeedbackView } from './components/FeedbackView';
import { AdminLoginModal, ChangePasswordModal } from './components/AdminAuthModals';
import { ContactSwitcher } from './components/ContactSwitcher';

type ActiveTab = 'CHECKLIST' | 'CONDITIONS' | 'FEEDBACK';
type LoginIntent = 'CONDITIONS' | 'FEEDBACK' | 'CONTACTS';
type ThemeMode = 'light' | 'dark';

const LS_THEME_KEY = 'cez_pripojeni_theme_v1';

function getSavedTheme(): ThemeMode | null {
  try {
    const val = localStorage.getItem(LS_THEME_KEY);
    return val === 'dark' || val === 'light' ? val : null;
  } catch {
    return null;
  }
}

function getInitialTheme(): ThemeMode {
  const saved = getSavedTheme();
  if (saved) return saved;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [activeTab, setActiveTab] = useState<ActiveTab>('CHECKLIST');

  const [contacts, setContacts] = useState<ContactProfile[]>(() => loadLocalContacts());
  const [activeContactId, setActiveContactId] = useState<string>(() => loadSavedActiveContactId());
  const [conditionsByContact, setConditionsByContact] = useState<
    Record<string, ConditionItem[]>
  >(() => loadLocalConditionsMap());
  const [rulesByContact, setRulesByContact] = useState<Record<string, CombinationRulesMap>>(() =>
    loadLocalRulesMap()
  );
  const [feedbackEntries, setFeedbackEntries] = useState<FeedbackEntry[]>(() =>
    loadLocalFeedback()
  );

  const [workspaceState, setWorkspaceState] = useState<PersistedWorkspaceState>(() =>
    loadWorkspaceState()
  );

  useEffect(() => {
    saveWorkspaceState(workspaceState);
  }, [workspaceState]);

  const [dbState, setDbState] = useState<DbConnectionState>({
    mode: 'local',
    connected: false,
    projectId: '',
    uid: '',
    authEmail: '',
    error: '',
  });

  const [adminHash, setAdminHash] = useState<string | null>(() => loadCachedAdminHash());
  const adminHashRef = useRef<string | null>(adminHash);
  const adminHashSyncedRef = useRef(false);
  const [adminRole, setAdminRole] = useState<AdminRole | null>(() =>
    loadAdminSession(loadCachedAdminHash())
  );
  const adminRoleRef = useRef<AdminRole | null>(adminRole);

  const [showAdminLoginModal, setShowAdminLoginModal] = useState(false);
  const [loginIntent, setLoginIntent] = useState<LoginIntent>('CONDITIONS');
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [isEditingFilters, setIsEditingFilters] = useState(false);
  const [isAssignMode, setIsAssignMode] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const activeContact = useMemo(() => {
    return (
      contacts.find((c) => c.id === activeContactId) ??
      contacts[0] ??
      createDefaultContactProfile()
    );
  }, [contacts, activeContactId]);

  useEffect(() => {
    if (activeContact) {
      saveActiveContactId(activeContact.id);
    }
  }, [activeContact]);

  const activeGroups = activeContact.groups;
  const activeConditions = useMemo(
    () => conditionsByContact[activeContact.id] ?? [],
    [conditionsByContact, activeContact.id]
  );
  const activeRules = useMemo(
    () => rulesByContact[activeContact.id] ?? {},
    [rulesByContact, activeContact.id]
  );

  const activeFilterValues = useMemo(() => {
    const raw =
      workspaceState.filterValuesByContact[activeContact.id] ??
      getDefaultFilterValues(activeContact.filterSchema);
    return normalizeFilterValues(raw, activeContact.filterSchema);
  }, [workspaceState.filterValuesByContact, activeContact]);

  const activeCheckedIds = useMemo(
    () => workspaceState.checkedIdsByContact[activeContact.id] ?? [],
    [workspaceState.checkedIdsByContact, activeContact.id]
  );

  const activeItemNotes = useMemo(
    () => workspaceState.itemNotesByContact[activeContact.id] ?? {},
    [workspaceState.itemNotesByContact, activeContact.id]
  );

  const activeChecklistView = useMemo(
    () => workspaceState.checklistViewByContact[activeContact.id] ?? DEFAULT_CHECKLIST_VIEW_STATE,
    [workspaceState.checklistViewByContact, activeContact.id]
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => {
      if (getSavedTheme() === null) {
        setTheme(e.matches ? 'dark' : 'light');
      }
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const handleToggleTheme = () => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(LS_THEME_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    adminRoleRef.current = adminRole;
  }, [adminRole]);

  useEffect(() => {
    adminHashRef.current = adminHash;
  }, [adminHash]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== ADMIN_SESSION_STORAGE_KEY) return;
      const effectiveHash = loadCachedAdminHash();
      if (effectiveHash !== adminHashRef.current) {
        adminHashRef.current = effectiveHash;
        setAdminHash(effectiveHash);
      }
      const nextRole = loadAdminSession(effectiveHash);
      if (nextRole !== adminRoleRef.current) {
        adminRoleRef.current = nextRole;
        setAdminRole(nextRole);
        if (nextRole === null) {
          setShowChangePasswordModal(false);
          setIsEditingFilters(false);
          setIsAssignMode(false);
          setActiveTab((prev) => (prev === 'CONDITIONS' ? 'CHECKLIST' : prev));
        } else {
          setShowAdminLoginModal(false);
        }
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  const handleAdminHashSync = useCallback(
    (cloudHash: string | null) => {
      adminHashSyncedRef.current = true;
      adminHashRef.current = cloudHash;
      setAdminHash(cloudHash);
      if (adminRoleRef.current === 'admin' && loadAdminSession(cloudHash) !== 'admin') {
        clearAdminSession();
        adminRoleRef.current = null;
        setAdminRole(null);
        setShowChangePasswordModal(false);
        setIsEditingFilters(false);
        setIsAssignMode(false);
        setActiveTab((prev) => (prev === 'CONDITIONS' ? 'CHECKLIST' : prev));
        showToast('Heslo admina bylo změněno. Přihlaste se prosím znovu.');
      } else if (adminRoleRef.current === null) {
        const restored = loadAdminSession(cloudHash);
        if (restored) {
          adminRoleRef.current = restored;
          setAdminRole(restored);
        }
      }
    },
    [showToast]
  );

  const establishFirebase = useCallback(
    async (cfg: FirebaseClientConfig) => {
      await connectAndSubscribeFirebase(cfg, {
        onStateChange: (st) => setDbState(st),
        onContactsUpdate: (cloudContacts) => setContacts(cloudContacts),
        onConditionsUpdate: (cloudConditions) => setConditionsByContact(cloudConditions),
        onRulesUpdate: (cloudRules) => setRulesByContact(cloudRules),
        onFeedbackUpdate: (cloudFeedback) => setFeedbackEntries(cloudFeedback),
        onAdminHashUpdate: handleAdminHashSync,
      });
    },
    [handleAdminHashSync]
  );

  useEffect(() => {
    const savedCfg = getSavedFirebaseConfig();
    if (savedCfg) {
      establishFirebase(savedCfg).catch((err) => {
        setDbState({
          mode: 'local',
          connected: false,
          projectId: savedCfg.projectId,
          uid: '',
          authEmail: '',
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }
  }, [establishFirebase]);

  // ============================================================================
  // Auth Handlers
  // ============================================================================
  const handleOpenConditionsTab = () => {
    if (adminRole) {
      setActiveTab('CONDITIONS');
    } else {
      setLoginIntent('CONDITIONS');
      setShowAdminLoginModal(true);
    }
  };

  const handleAdminLogin = async (
    password: string,
    remember = true
  ): Promise<{ ok: boolean; error?: string }> => {
    let latestHash = adminHashRef.current;
    if (!adminHashSyncedRef.current && isFirebaseConnected()) {
      try {
        latestHash = await fetchAdminPasswordHash();
        adminHashSyncedRef.current = true;
        adminHashRef.current = latestHash;
        setAdminHash(latestHash);
      } catch {
        // Fallback to cached hash
      }
    }

    const role = verifyLoginPassword(password, latestHash);
    if (!role) {
      return { ok: false, error: 'Nesprávné heslo.' };
    }

    if (loginIntent === 'FEEDBACK' && role !== 'superadmin') {
      return {
        ok: false,
        error: 'Zobrazení přijaté zpětné vazby vyžaduje heslo superadmina.',
      };
    }

    saveCachedAdminHash(latestHash);
    saveAdminSession(role, latestHash, remember);
    adminRoleRef.current = role;
    setAdminRole(role);
    setShowAdminLoginModal(false);
    if (loginIntent === 'CONDITIONS') {
      setActiveTab('CONDITIONS');
    } else if (loginIntent === 'FEEDBACK') {
      setActiveTab('FEEDBACK');
    }
    showToast(role === 'superadmin' ? 'Přihlášen jako superadmin.' : 'Přihlášen jako admin.');
    return { ok: true };
  };

  const handleChangeAdminPassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!adminRole) {
      return { ok: false, error: 'Nejste přihlášen jako správce.' };
    }

    let latestHash = adminHashRef.current;
    if (!adminHashSyncedRef.current && isFirebaseConnected()) {
      try {
        latestHash = await fetchAdminPasswordHash();
        adminHashSyncedRef.current = true;
        adminHashRef.current = latestHash;
        setAdminHash(latestHash);
      } catch {
        // Keep current
      }
    }

    if (!verifyCanChangeAdminPassword(adminRole, currentPassword, latestHash)) {
      return { ok: false, error: 'Současné heslo není správné.' };
    }

    const nextHash = hashPassword(newPassword);
    const wasPersistent = isAdminSessionPersistent();

    saveCachedAdminHash(nextHash);
    saveAdminSession(adminRole, nextHash, wasPersistent);
    adminHashRef.current = nextHash;
    setAdminHash(nextHash);

    try {
      await saveAdminPasswordHash(nextHash);
    } catch (err) {
      saveCachedAdminHash(latestHash);
      saveAdminSession(adminRole, latestHash, wasPersistent);
      adminHashRef.current = latestHash;
      setAdminHash(latestHash);
      throw err;
    }

    showToast('Heslo admina bylo úspěšně změněno.');
    return { ok: true };
  };

  const handleAdminLogout = () => {
    clearAdminSession();
    adminRoleRef.current = null;
    setAdminRole(null);
    setShowChangePasswordModal(false);
    setIsEditingFilters(false);
    setIsAssignMode(false);
    setActiveTab((prev) => (prev === 'CONDITIONS' ? 'CHECKLIST' : prev));
    showToast('Správce byl odhlášen.');
  };

  // ============================================================================
  // Contact Profile Handlers
  // ============================================================================
  const handleSelectContact = (contactId: string) => {
    setActiveContactId(contactId);
    saveActiveContactId(contactId);
    setIsEditingFilters(false);
  };

  const handleCreateContact = async (input: {
    name: string;
    mode: 'empty' | 'copy';
    sourceContactId?: string;
    includeItems?: boolean;
  }) => {
    if (!adminRole) {
      showToast('Vytváření kontaktů vyžaduje přihlášení správce.');
      return;
    }
    const maxOrder = contacts.reduce((max, c) => Math.max(max, c.order), 0);
    let copyFrom:
      | {
          contact: ContactProfile;
          conditions: ConditionItem[];
          rules: CombinationRulesMap;
          includeItems: boolean;
        }
      | undefined;

    if (input.mode === 'copy') {
      const source = contacts.find((c) => c.id === input.sourceContactId) ?? activeContact;
      copyFrom = {
        contact: source,
        conditions: conditionsByContact[source.id] ?? [],
        rules: rulesByContact[source.id] ?? {},
        includeItems: Boolean(input.includeItems),
      };
    }

    const { contact: created, copiedConditions, copiedRules } = await createContactProfile({
      name: input.name,
      order: maxOrder + 10,
      copyFrom,
    });

    setContacts((prev) => [...prev, created].sort((a, b) => a.order - b.order));
    setConditionsByContact((prev) => ({ ...prev, [created.id]: copiedConditions }));
    setRulesByContact((prev) => ({ ...prev, [created.id]: copiedRules }));
    setActiveContactId(created.id);
    saveActiveContactId(created.id);
    showToast(`Kontakt „${created.name}“ vytvořen.`);
  };

  const handleRenameContact = async (contactId: string, newName: string) => {
    if (!adminRole) return;
    const target = contacts.find((c) => c.id === contactId);
    if (!target) return;
    const updated: ContactProfile = { ...target, name: newName.trim() };
    setContacts((prev) => prev.map((c) => (c.id === contactId ? updated : c)));
    await saveContactProfile(updated);
    showToast(`Kontakt přejmenován na „${updated.name}“.`);
  };

  const handleDeleteContact = async (contactId: string) => {
    if (!adminRole || contactId === DEFAULT_CONTACT_ID) return;
    const condIds = (conditionsByContact[contactId] ?? []).map((c) => c.id);
    const comboKeys = Object.keys(rulesByContact[contactId] ?? {});
    try {
      await deleteContactProfile(contactId, condIds, comboKeys);
      setContacts((prev) => prev.filter((c) => c.id !== contactId));
      setConditionsByContact((prev) => {
        const next = { ...prev };
        delete next[contactId];
        return next;
      });
      setRulesByContact((prev) => {
        const next = { ...prev };
        delete next[contactId];
        return next;
      });
      if (activeContact.id === contactId) {
        setActiveContactId(DEFAULT_CONTACT_ID);
        saveActiveContactId(DEFAULT_CONTACT_ID);
      }
      showToast('Kontakt odstraněn.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Chyba při mazání kontaktu: ${msg}`);
    }
  };

  const handleSaveFilterSchema = async (nextSchema: FilterParamDefinition[]) => {
    if (!adminRole) return;
    const updated: ContactProfile = {
      ...activeContact,
      filterSchema: nextSchema,
    };
    setContacts((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    await saveContactProfile(updated);
    setWorkspaceState((prev) => ({
      ...prev,
      filterValuesByContact: {
        ...prev.filterValuesByContact,
        [updated.id]: normalizeFilterValues(
          prev.filterValuesByContact[updated.id] ?? getDefaultFilterValues(nextSchema),
          nextSchema
        ),
      },
    }));
    showToast(`Filtry pro „${updated.name}“ uloženy.`);
  };

  // ============================================================================
  // Conditions & Groups & Combination Rules Handlers
  // ============================================================================
  const handleSaveCondition = async (item: ConditionItem, isNew: boolean) => {
    if (!adminRole) return;
    const saved = await upsertCondition(activeContact.id, item, isNew);
    if (dbState.mode === 'local') {
      setConditionsByContact(loadLocalConditionsMap());
    } else {
      setConditionsByContact((prev) => {
        const list = [...(prev[activeContact.id] ?? [])];
        const idx = list.findIndex((c) => c.id === saved.id);
        if (idx >= 0) list[idx] = saved;
        else list.push(saved);
        list.sort((a, b) => a.order - b.order);
        return { ...prev, [activeContact.id]: list };
      });
    }
    showToast(isNew ? `Přidáno: „${saved.title}“` : `Uloženo: „${saved.title}“`);
  };

  const handleDeleteCondition = async (id: string) => {
    if (!adminRole) return;
    await removeConditionsByIds(activeContact.id, [id]);
    if (dbState.mode === 'local') {
      setConditionsByContact(loadLocalConditionsMap());
    } else {
      setConditionsByContact((prev) => ({
        ...prev,
        [activeContact.id]: (prev[activeContact.id] ?? []).filter((c) => c.id !== id),
      }));
    }
    showToast('Podmínka odstraněna.');
  };

  const handleReorderConditions = async (
    updates: { id: string; phase: PhaseId; order: number }[]
  ) => {
    if (!adminRole) return;
    await reorderConditions(activeContact.id, updates, activeConditions);
    if (dbState.mode === 'local') {
      setConditionsByContact(loadLocalConditionsMap());
    }
  };

  const handleSaveGroups = async (nextGroups: PhaseGroup[], toastText?: string) => {
    if (!adminRole) return;
    const updated: ContactProfile = { ...activeContact, groups: nextGroups };
    setContacts((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    await saveContactProfile(updated);
    if (toastText) showToast(toastText);
  };

  const handleDeleteGroup = async (groupId: string) => {
    if (!adminRole) return;
    const condIdsToRemove = activeConditions.filter((c) => c.phase === groupId).map((c) => c.id);
    if (condIdsToRemove.length > 0) {
      await removeConditionsByIds(activeContact.id, condIdsToRemove);
    }
    const nextGroups = activeGroups.filter((g) => g.id !== groupId);
    await handleSaveGroups(nextGroups, 'Skupina odstraněna.');
    if (dbState.mode === 'local') {
      setConditionsByContact(loadLocalConditionsMap());
    }
  };

  const handleSaveCombinationConditions = async (
    comboKey: string,
    valuesSnapshot: FilterValues,
    conditionIds: string[]
  ) => {
    if (!adminRole) return;
    const saved = await saveCombinationRule(activeContact.id, {
      comboKey,
      filterValues: valuesSnapshot,
      conditionIds,
      updatedAtIso: new Date().toISOString(),
    });
    setRulesByContact((prev) => {
      const current = { ...(prev[activeContact.id] ?? {}) };
      if (saved.conditionIds.length === 0) {
        delete current[comboKey];
      } else {
        current[comboKey] = saved;
      }
      return { ...prev, [activeContact.id]: current };
    });
  };

  const handleImportLegacy = async () => {
    if (!adminRole) return;
    const targetPhase = activeGroups[0]?.id;
    if (!targetPhase) {
      showToast('Nejprve vytvořte alespoň jednu skupinu.');
      return;
    }
    try {
      const imported = await importLegacyConditionsToContact(
        activeContact.id,
        activeConditions,
        targetPhase
      );
      if (imported.length === 0) {
        showToast('Žádné nové podmínky k importu nebyly nalezeny.');
      } else {
        showToast(`Importováno ${imported.length} podmínek do první skupiny.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Chyba importu: ${msg}`);
    }
  };

  // ============================================================================
  // Workspace / User Checklist Handlers
  // ============================================================================
  const handleFilterValuesChange = (nextValues: FilterValues) => {
    const cid = activeContact.id;
    setWorkspaceState((prev) => ({
      ...prev,
      filterValuesByContact: { ...prev.filterValuesByContact, [cid]: nextValues },
    }));
  };

  const handleResetConfigurator = () => {
    const cid = activeContact.id;
    setWorkspaceState((prev) => ({
      filterValuesByContact: {
        ...prev.filterValuesByContact,
        [cid]: getDefaultFilterValues(activeContact.filterSchema),
      },
      checkedIdsByContact: { ...prev.checkedIdsByContact, [cid]: [] },
      itemNotesByContact: { ...prev.itemNotesByContact, [cid]: {} },
      checklistViewByContact: {
        ...prev.checklistViewByContact,
        [cid]: { ...DEFAULT_CHECKLIST_VIEW_STATE, collapsedPhases: {} },
      },
    }));
    showToast('Parametry obnoveny.');
  };

  const handleToggleCheck = (itemId: string) => {
    const cid = activeContact.id;
    setWorkspaceState((prev) => {
      const cur = prev.checkedIdsByContact[cid] ?? [];
      const exists = cur.includes(itemId);
      const next = exists ? cur.filter((x) => x !== itemId) : [...cur, itemId];
      return {
        ...prev,
        checkedIdsByContact: { ...prev.checkedIdsByContact, [cid]: next },
      };
    });
  };

  const handleSaveItemNote = (itemId: string, note: string) => {
    const cid = activeContact.id;
    setWorkspaceState((prev) => {
      const curNotes = { ...(prev.itemNotesByContact[cid] ?? {}) };
      if (note) curNotes[itemId] = note;
      else delete curNotes[itemId];
      return {
        ...prev,
        itemNotesByContact: { ...prev.itemNotesByContact, [cid]: curNotes },
      };
    });
    showToast('Poznámka uložena.');
  };

  const handleSearchQueryChange = (searchQuery: string) => {
    const cid = activeContact.id;
    setWorkspaceState((prev) => {
      const cur = prev.checklistViewByContact[cid] ?? DEFAULT_CHECKLIST_VIEW_STATE;
      return {
        ...prev,
        checklistViewByContact: {
          ...prev.checklistViewByContact,
          [cid]: { ...cur, searchQuery },
        },
      };
    });
  };

  const handleStatusFilterChange = (statusFilter: ChecklistStatusFilter) => {
    const cid = activeContact.id;
    setWorkspaceState((prev) => {
      const cur = prev.checklistViewByContact[cid] ?? DEFAULT_CHECKLIST_VIEW_STATE;
      return {
        ...prev,
        checklistViewByContact: {
          ...prev.checklistViewByContact,
          [cid]: { ...cur, statusFilter },
        },
      };
    });
  };

  const handleTogglePhase = (phaseId: PhaseId) => {
    const cid = activeContact.id;
    setWorkspaceState((prev) => {
      const cur = prev.checklistViewByContact[cid] ?? DEFAULT_CHECKLIST_VIEW_STATE;
      const nextCollapsed = { ...cur.collapsedPhases };
      if (nextCollapsed[phaseId]) delete nextCollapsed[phaseId];
      else nextCollapsed[phaseId] = true;
      return {
        ...prev,
        checklistViewByContact: {
          ...prev.checklistViewByContact,
          [cid]: { ...cur, collapsedPhases: nextCollapsed },
        },
      };
    });
  };

  const handleExportHtml = () => {
    const filename = downloadStandaloneContactHtml({
      contactId: activeContact.id,
      contactName: activeContact.name,
      filterSchema: activeContact.filterSchema,
      groups: activeGroups,
      conditions: activeConditions,
      rules: activeRules,
      initialFilterValues: activeFilterValues,
      defaultFilterValues: getDefaultFilterValues(activeContact.filterSchema),
      initialCheckedIds: activeCheckedIds,
      initialItemNotes: activeItemNotes,
      initialStatusFilter: activeChecklistView.statusFilter,
      initialSearchQuery: activeChecklistView.searchQuery,
      initialCollapsedPhases: activeChecklistView.collapsedPhases,
      theme,
    });
    showToast(`Exportováno: ${filename}`);
  };

  const handleSubmitFeedback = async (input: {
    category: FeedbackCategory;
    rating: number;
    message: string;
    authorName: string;
  }) => {
    const created = await submitFeedback(input);
    if (dbState.mode === 'local') {
      setFeedbackEntries(loadLocalFeedback());
    }
    void sendFeedbackEmailNotification(created);
    showToast('Zpětná vazba byla odeslána. Děkujeme!');
  };

  const handleDeleteFeedback = async (id: string) => {
    if (adminRole !== 'superadmin') return;
    await removeFeedback(id);
    if (dbState.mode === 'local') {
      setFeedbackEntries(loadLocalFeedback());
    }
    showToast('Zpětná vazba odstraněna.');
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <div className="brand-group">
            <div className="brand-mark" aria-hidden="true">
              <Zap size={16} strokeWidth={2.4} />
            </div>
            <h1 className="brand-heading">Podmínky připojení</h1>

            <ContactSwitcher
              contacts={contacts}
              activeContactId={activeContact.id}
              isAdmin={Boolean(adminRole)}
              onSelectContact={handleSelectContact}
              onCreateContact={handleCreateContact}
              onRenameContact={handleRenameContact}
              onDeleteContact={handleDeleteContact}
              onOpenFilterEditor={() => {
                if (!adminRole) {
                  setLoginIntent('CONTACTS');
                  setShowAdminLoginModal(true);
                  return;
                }
                setActiveTab('CHECKLIST');
                setIsEditingFilters(true);
              }}
              onRequestAdminLogin={() => {
                setLoginIntent('CONTACTS');
                setShowAdminLoginModal(true);
              }}
            />
          </div>

          <nav className="nav-tabs" aria-label="Hlavní navigace">
            <button
              id="tab-checklist"
              type="button"
              className={`nav-tab ${activeTab === 'CHECKLIST' ? 'active' : ''}`}
              onClick={() => setActiveTab('CHECKLIST')}
            >
              <CheckSquare size={15} />
              Checklist
            </button>
            <button
              id="tab-conditions"
              type="button"
              className={`nav-tab ${activeTab === 'CONDITIONS' ? 'active' : ''}`}
              onClick={handleOpenConditionsTab}
            >
              {adminRole ? <ListChecks size={15} /> : <Lock size={14} />}
              Podmínky
              {adminRole && <span className="nav-badge">{activeConditions.length}</span>}
            </button>
            <button
              id="tab-feedback"
              type="button"
              className={`nav-tab ${activeTab === 'FEEDBACK' ? 'active' : ''}`}
              onClick={() => setActiveTab('FEEDBACK')}
            >
              <MessageSquare size={15} />
              Zpětná vazba
            </button>
          </nav>

          <div className="row" style={{ gap: '0.45rem' }}>
            <button
              id="btn-export-html"
              type="button"
              className="theme-toggle-btn"
              onClick={handleExportHtml}
              title="Stáhnout jako samostatnou offline HTML stránku"
            >
              <Download size={15} />
              <span className="hide-sm">Export</span>
            </button>

            <button
              id="btn-theme-toggle"
              type="button"
              className="theme-toggle-btn"
              onClick={handleToggleTheme}
              title={theme === 'dark' ? 'Přepnout na světlý režim' : 'Přepnout na tmavý režim'}
              aria-label="Přepnout barevný režim"
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>
          </div>
        </div>
      </header>

      <main className="main-container">
        {activeTab === 'CHECKLIST' && (
          <div className={`workspace-grid ${isEditingFilters ? 'config-wide' : ''}`}>
            <PlantConfigurator
              contactName={activeContact.name}
              filterSchema={activeContact.filterSchema}
              values={activeFilterValues}
              isAdmin={Boolean(adminRole)}
              isEditingFilters={isEditingFilters}
              onSetEditingFilters={setIsEditingFilters}
              onChange={handleFilterValuesChange}
              onResetConfig={handleResetConfigurator}
              onSaveFilterSchema={handleSaveFilterSchema}
            />

            <ChecklistView
              filterSchema={activeContact.filterSchema}
              filterValues={activeFilterValues}
              groups={activeGroups}
              allConditions={activeConditions}
              rules={activeRules}
              checkedIds={activeCheckedIds}
              itemNotes={activeItemNotes}
              searchQuery={activeChecklistView.searchQuery}
              statusFilter={activeChecklistView.statusFilter}
              collapsedPhases={activeChecklistView.collapsedPhases}
              isAdmin={Boolean(adminRole)}
              isAssignMode={isAssignMode}
              onSetAssignMode={setIsAssignMode}
              onSaveCombinationConditions={handleSaveCombinationConditions}
              onQuickCreateCondition={(cond) => handleSaveCondition(cond, true)}
              onApplyFilterCombination={handleFilterValuesChange}
              onOpenConditionsTab={handleOpenConditionsTab}
              onToggleCheck={handleToggleCheck}
              onSaveItemNote={handleSaveItemNote}
              onSearchQueryChange={handleSearchQueryChange}
              onStatusFilterChange={handleStatusFilterChange}
              onTogglePhase={handleTogglePhase}
            />
          </div>
        )}

        {activeTab === 'CONDITIONS' && adminRole && (
          <ConditionsListView
            contactName={activeContact.name}
            groups={activeGroups}
            conditions={activeConditions}
            rules={activeRules}
            adminRole={adminRole}
            canImportLegacy={dbState.mode === 'firebase' && dbState.connected}
            onSaveCondition={handleSaveCondition}
            onDeleteCondition={handleDeleteCondition}
            onReorderConditions={handleReorderConditions}
            onSaveGroups={handleSaveGroups}
            onDeleteGroup={handleDeleteGroup}
            onImportLegacy={handleImportLegacy}
            onOpenChangePassword={() => setShowChangePasswordModal(true)}
            onLogout={handleAdminLogout}
          />
        )}

        {activeTab === 'FEEDBACK' && (
          <FeedbackView
            entries={feedbackEntries}
            isSuperadmin={adminRole === 'superadmin'}
            onSubmitFeedback={handleSubmitFeedback}
            onDeleteFeedback={handleDeleteFeedback}
            onOpenSuperadminLogin={() => {
              setLoginIntent('FEEDBACK');
              setShowAdminLoginModal(true);
            }}
            onLogout={handleAdminLogout}
          />
        )}
      </main>

      {showAdminLoginModal && (
        <AdminLoginModal
          onClose={() => setShowAdminLoginModal(false)}
          onAuthenticate={handleAdminLogin}
        />
      )}

      {showChangePasswordModal && adminRole && (
        <ChangePasswordModal
          role={adminRole}
          onClose={() => setShowChangePasswordModal(false)}
          onChangePassword={handleChangeAdminPassword}
        />
      )}

      {toastMsg && (
        <div className="toast" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default App;
