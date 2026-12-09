import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  Download,
  Lock,
  MessageSquare,
  Moon,
  SlidersHorizontal,
  Sun,
  Zap,
} from 'lucide-react';
import {
  type ChecklistItemTemplate,
  type ContactProfile,
  DEFAULT_CONTACT_ID,
  type FeedbackCategory,
  type FeedbackEntry,
  type FilterParamDefinition,
  type FilterValues,
  getDefaultFilterValues,
  mergeItemWithCustomFilterOverrides,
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
  isFirebaseConnected,
  loadLocalContactItemsMap,
  loadLocalContacts,
  loadLocalDefaultCustomFilters,
  loadLocalFeedback,
  loadLocalGroups,
  loadLocalItems,
  loadSavedActiveContactId,
  removeContactChecklistItem,
  removeContactChecklistItemsByIds,
  removeFeedback,
  reorderContactChecklistItems,
  saveActiveContactId,
  saveAdminPasswordHash,
  saveContactGroups,
  saveContactProfile,
  submitFeedback,
  upsertContactChecklistItem,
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
import { TemplateDatabaseView } from './components/TemplateDatabaseView';
import { FeedbackView } from './components/FeedbackView';
import { AdminLoginModal, ChangePasswordModal } from './components/AdminAuthModals';
import { ContactSwitcher } from './components/ContactSwitcher';
import { FilterSchemaEditorModal } from './components/FilterSchemaEditorModal';

type ActiveTab = 'CHECKLIST' | 'DATABASE' | 'FEEDBACK';
type LoginIntent = 'DATABASE' | 'FEEDBACK' | 'CONTACTS';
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
  const [activeContactId, setActiveContactId] = useState<string>(() =>
    loadSavedActiveContactId()
  );

  const [defaultGroups, setDefaultGroups] = useState<PhaseGroup[]>(() => loadLocalGroups());
  const [rawDefaultItems, setRawDefaultItems] = useState<ChecklistItemTemplate[]>(() =>
    loadLocalItems()
  );
  const [defaultCustomFilters, setDefaultCustomFilters] = useState<
    Record<string, FilterValues>
  >(() => loadLocalDefaultCustomFilters());
  const [contactItemsMap, setContactItemsMap] = useState<
    Record<string, ChecklistItemTemplate[]>
  >(() => loadLocalContactItemsMap());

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
  const [loginIntent, setLoginIntent] = useState<LoginIntent>('DATABASE');
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [showFilterEditorModal, setShowFilterEditorModal] = useState(false);

  const [editingTemplateFromChecklist, setEditingTemplateFromChecklist] =
    useState<ChecklistItemTemplate | null>(null);

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const activeContact = useMemo(() => {
    return (
      contacts.find((c) => c.id === activeContactId) ??
      contacts[0] ??
      createDefaultContactProfile(defaultGroups)
    );
  }, [contacts, activeContactId, defaultGroups]);

  useEffect(() => {
    if (activeContact) {
      saveActiveContactId(activeContact.id);
    }
  }, [activeContact]);

  const activeGroups = useMemo(() => {
    return activeContact.id === DEFAULT_CONTACT_ID ? defaultGroups : activeContact.groups;
  }, [activeContact, defaultGroups]);

  const mergedDefaultItems = useMemo(() => {
    return rawDefaultItems.map((item) =>
      mergeItemWithCustomFilterOverrides(item, defaultCustomFilters[item.id])
    );
  }, [rawDefaultItems, defaultCustomFilters]);

  const activeItems = useMemo(() => {
    if (activeContact.id === DEFAULT_CONTACT_ID) {
      return mergedDefaultItems;
    }
    return contactItemsMap[activeContact.id] ?? [];
  }, [activeContact.id, mergedDefaultItems, contactItemsMap]);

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
        // Ignore storage errors (e.g. private browsing restrictions)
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
          setEditingTemplateFromChecklist(null);
          setShowChangePasswordModal(false);
          setShowFilterEditorModal(false);
          setActiveTab((prev) => (prev === 'DATABASE' ? 'CHECKLIST' : prev));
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
        setEditingTemplateFromChecklist(null);
        setShowChangePasswordModal(false);
        setShowFilterEditorModal(false);
        setActiveTab((prev) => (prev === 'DATABASE' ? 'CHECKLIST' : prev));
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
        onItemsUpdate: (cloudItems) => setRawDefaultItems(cloudItems),
        onGroupsUpdate: (cloudGroups) => setDefaultGroups(cloudGroups),
        onProjectsUpdate: () => {},
        onAdminHashUpdate: handleAdminHashSync,
        onFeedbackUpdate: (cloudFeedback) => setFeedbackEntries(cloudFeedback),
        onContactsUpdate: (cloudContacts) => setContacts(cloudContacts),
        onDefaultCustomFiltersUpdate: (overrides) => setDefaultCustomFilters(overrides),
        onContactItemsUpdate: (itemsMap) => setContactItemsMap(itemsMap),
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

  const handleOpenDatabaseTab = () => {
    if (adminRole) {
      setActiveTab('DATABASE');
    } else {
      setLoginIntent('DATABASE');
      setShowAdminLoginModal(true);
    }
  };

  const handleOpenFeedbackSuperadminLogin = () => {
    setLoginIntent('FEEDBACK');
    setShowAdminLoginModal(true);
  };

  const handleOpenContactsAdminLogin = () => {
    setLoginIntent('CONTACTS');
    setShowAdminLoginModal(true);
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
        // Fallback to cached hash if fetch transiently fails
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
    if (loginIntent === 'DATABASE') {
      setActiveTab('DATABASE');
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
        // Keep current hash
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
    setEditingTemplateFromChecklist(null);
    setShowChangePasswordModal(false);
    setShowFilterEditorModal(false);
    setActiveTab((prev) => (prev === 'DATABASE' ? 'CHECKLIST' : prev));
    showToast('Správce byl odhlášen.');
  };

  const handleSelectContact = (contactId: string) => {
    setActiveContactId(contactId);
    saveActiveContactId(contactId);
    setEditingTemplateFromChecklist(null);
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
          items: ChecklistItemTemplate[];
          includeItems: boolean;
        }
      | undefined;

    if (input.mode === 'copy') {
      const source = contacts.find((c) => c.id === input.sourceContactId) ?? activeContact;
      const sourceGroups =
        source.id === DEFAULT_CONTACT_ID ? defaultGroups : source.groups;
      const sourceItems =
        source.id === DEFAULT_CONTACT_ID
          ? mergedDefaultItems
          : contactItemsMap[source.id] ?? [];
      copyFrom = {
        contact: { ...source, groups: sourceGroups },
        items: sourceItems,
        includeItems: Boolean(input.includeItems),
      };
    }

    const { contact: created, copiedItems } = await createContactProfile({
      name: input.name,
      order: maxOrder + 10,
      copyFrom,
    });

    setContacts((prev) => [...prev, created].sort((a, b) => a.order - b.order));
    if (copiedItems.length > 0) {
      setContactItemsMap((prev) => ({ ...prev, [created.id]: copiedItems }));
    }
    setActiveContactId(created.id);
    saveActiveContactId(created.id);
    setEditingTemplateFromChecklist(null);
    showToast(`Kontakt „${created.name}“ vytvořen.`);
  };

  const handleRenameContact = async (contactId: string, newName: string) => {
    if (!adminRole) {
      showToast('Přejmenování kontaktu vyžaduje přihlášení správce.');
      return;
    }
    const target = contacts.find((c) => c.id === contactId);
    if (!target) return;
    const updated: ContactProfile = {
      ...target,
      name: newName.trim(),
      groups: target.id === DEFAULT_CONTACT_ID ? defaultGroups : target.groups,
    };
    setContacts((prev) => prev.map((c) => (c.id === contactId ? updated : c)));
    await saveContactProfile(updated);
    showToast(`Kontakt přejmenován na „${updated.name}“.`);
  };

  const handleDeleteContact = async (contactId: string) => {
    if (!adminRole || contactId === DEFAULT_CONTACT_ID) return;
    const itemIds = (contactItemsMap[contactId] ?? []).map((i) => i.id);
    try {
      await deleteContactProfile(contactId, itemIds);
      setContacts((prev) => prev.filter((c) => c.id !== contactId));
      setContactItemsMap((prev) => {
        const next = { ...prev };
        delete next[contactId];
        return next;
      });
      setWorkspaceState((prev) => {
        const nextFilters = { ...prev.filterValuesByContact };
        const nextChecked = { ...prev.checkedIdsByContact };
        const nextNotes = { ...prev.itemNotesByContact };
        const nextViews = { ...prev.checklistViewByContact };
        delete nextFilters[contactId];
        delete nextChecked[contactId];
        delete nextNotes[contactId];
        delete nextViews[contactId];
        return {
          filterValuesByContact: nextFilters,
          checkedIdsByContact: nextChecked,
          itemNotesByContact: nextNotes,
          checklistViewByContact: nextViews,
        };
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

  const handleOpenFilterEditor = () => {
    if (!adminRole) {
      setLoginIntent('CONTACTS');
      setShowAdminLoginModal(true);
      return;
    }
    setShowFilterEditorModal(true);
  };

  const handleSaveFilterSchema = async (nextSchema: FilterParamDefinition[]) => {
    if (!adminRole) {
      showToast('Úprava filtrů vyžaduje přihlášení správce.');
      return;
    }
    const updated: ContactProfile = {
      ...activeContact,
      groups: activeContact.id === DEFAULT_CONTACT_ID ? defaultGroups : activeContact.groups,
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

  const handleExportHtml = () => {
    const filename = downloadStandaloneContactHtml({
      contactId: activeContact.id,
      contactName: activeContact.name,
      filterSchema: activeContact.filterSchema,
      groups: activeGroups,
      items: activeItems,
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

  const handleToggleCheck = (itemId: string | string[]) => {
    const ids = Array.isArray(itemId) ? itemId : [itemId];
    if (ids.length === 0) return;
    const cid = activeContact.id;
    setWorkspaceState((prev) => {
      const cur = prev.checkedIdsByContact[cid] ?? [];
      const curSet = new Set(cur);
      const allChecked = ids.every((id) => curSet.has(id));
      let next: string[];
      if (allChecked) {
        const removeSet = new Set(ids);
        next = cur.filter((x) => !removeSet.has(x));
      } else {
        next = [...cur];
        for (const id of ids) {
          if (!curSet.has(id)) {
            curSet.add(id);
            next.push(id);
          }
        }
      }
      return {
        ...prev,
        checkedIdsByContact: { ...prev.checkedIdsByContact, [cid]: next },
      };
    });
  };

  const handleSaveItemNote = (itemId: string | string[], note: string) => {
    const ids = Array.isArray(itemId) ? itemId : [itemId];
    if (ids.length === 0) return;
    const cid = activeContact.id;
    setWorkspaceState((prev) => {
      const curNotes = { ...(prev.itemNotesByContact[cid] ?? {}) };
      for (const id of ids) {
        if (note) {
          curNotes[id] = note;
        } else {
          delete curNotes[id];
        }
      }
      return {
        ...prev,
        itemNotesByContact: { ...prev.itemNotesByContact, [cid]: curNotes },
      };
    });
    showToast('Poznámka uložena.');
  };

  const handleFilterValuesChange = (nextValues: FilterValues) => {
    const cid = activeContact.id;
    setWorkspaceState((prev) => ({
      ...prev,
      filterValuesByContact: {
        ...prev.filterValuesByContact,
        [cid]: nextValues,
      },
    }));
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
      if (nextCollapsed[phaseId]) {
        delete nextCollapsed[phaseId];
      } else {
        nextCollapsed[phaseId] = true;
      }
      return {
        ...prev,
        checklistViewByContact: {
          ...prev.checklistViewByContact,
          [cid]: { ...cur, collapsedPhases: nextCollapsed },
        },
      };
    });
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
    showToast('Konfigurátor obnoven.');
  };

  const handleSaveTemplateItem = async (item: ChecklistItemTemplate, isNew: boolean) => {
    if (!adminRole) {
      showToast('Úpravy podmínek vyžadují přihlášení správce.');
      return;
    }
    try {
      const res = await upsertContactChecklistItem(
        activeContact.id,
        item,
        isNew,
        defaultCustomFilters
      );
      if (activeContact.id === DEFAULT_CONTACT_ID) {
        setDefaultCustomFilters(res.nextDefaultOverrides);
        if (dbState.mode === 'local') {
          setRawDefaultItems(loadLocalItems());
        }
      } else if (dbState.mode === 'local') {
        setContactItemsMap(loadLocalContactItemsMap());
      }
      showToast(isNew ? `Přidáno: „${item.title}“` : `Uloženo: „${item.title}“`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Chyba při ukládání podmínky: ${msg}`);
      throw err;
    }
  };

  const handleDeleteTemplateItem = async (id: string) => {
    if (!adminRole) {
      showToast('Úpravy podmínek vyžadují přihlášení správce.');
      return;
    }
    try {
      const nextOverrides = await removeContactChecklistItem(
        activeContact.id,
        id,
        defaultCustomFilters
      );
      if (activeContact.id === DEFAULT_CONTACT_ID) {
        setDefaultCustomFilters(nextOverrides);
        if (dbState.mode === 'local') {
          setRawDefaultItems(loadLocalItems());
        }
      } else if (dbState.mode === 'local') {
        setContactItemsMap(loadLocalContactItemsMap());
      }
      showToast('Podmínka odstraněna.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Chyba při mazání podmínky: ${msg}`);
    }
  };

  const handleReorderTemplateItems = async (
    updates: { id: string; phase: PhaseId; order: number }[]
  ) => {
    if (!adminRole) {
      showToast('Úpravy podmínek vyžadují přihlášení správce.');
      return;
    }
    if (updates.length === 0) return;
    const byId = new Map(updates.map((u) => [u.id, u]));
    const cid = activeContact.id;

    if (cid === DEFAULT_CONTACT_ID) {
      setRawDefaultItems((prev) =>
        prev
          .map((it) => {
            const u = byId.get(it.id);
            return u ? { ...it, phase: u.phase, order: u.order } : it;
          })
          .sort((a, b) => a.order - b.order)
      );
    } else {
      setContactItemsMap((prev) => ({
        ...prev,
        [cid]: (prev[cid] ?? [])
          .map((it) => {
            const u = byId.get(it.id);
            return u ? { ...it, phase: u.phase, order: u.order } : it;
          })
          .sort((a, b) => a.order - b.order),
      }));
    }

    await reorderContactChecklistItems(cid, updates, activeItems);
    if (dbState.mode === 'local') {
      if (cid === DEFAULT_CONTACT_ID) {
        setRawDefaultItems(loadLocalItems());
      } else {
        setContactItemsMap(loadLocalContactItemsMap());
      }
    }
  };

  const handleSaveGroups = async (nextGroups: PhaseGroup[], toastText?: string) => {
    if (!adminRole) {
      showToast('Úpravy skupin vyžadují přihlášení správce.');
      return;
    }
    try {
      if (activeContact.id === DEFAULT_CONTACT_ID) {
        setDefaultGroups(nextGroups);
      } else {
        setContacts((prev) =>
          prev.map((c) => (c.id === activeContact.id ? { ...c, groups: nextGroups } : c))
        );
      }
      await saveContactGroups(activeContact, nextGroups);
      if (toastText) showToast(toastText);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Chyba při ukládání skupin: ${msg}`);
    }
  };

  const handleDeleteGroup = async (groupId: string) => {
    if (!adminRole) {
      showToast('Úpravy skupin vyžadují přihlášení správce.');
      return;
    }
    try {
      const cid = activeContact.id;
      const itemIdsToDelete = activeItems
        .filter((i) => i.phase === groupId)
        .map((i) => i.id);
      const nextGroups = activeGroups.filter((g) => g.id !== groupId);

      if (cid === DEFAULT_CONTACT_ID) {
        setDefaultGroups(nextGroups);
        setRawDefaultItems((prev) => prev.filter((i) => i.phase !== groupId));
      } else {
        setContacts((prev) =>
          prev.map((c) => (c.id === cid ? { ...c, groups: nextGroups } : c))
        );
        setContactItemsMap((prev) => ({
          ...prev,
          [cid]: (prev[cid] ?? []).filter((i) => i.phase !== groupId),
        }));
      }

      const nextOverrides = await removeContactChecklistItemsByIds(
        cid,
        itemIdsToDelete,
        defaultCustomFilters
      );
      if (cid === DEFAULT_CONTACT_ID) {
        setDefaultCustomFilters(nextOverrides);
        if (dbState.mode === 'local') {
          setRawDefaultItems(loadLocalItems());
        }
      } else if (dbState.mode === 'local') {
        setContactItemsMap(loadLocalContactItemsMap());
      }
      await saveContactGroups(activeContact, nextGroups);
      showToast('Skupina odstraněna.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Chyba při mazání skupiny: ${msg}`);
    }
  };

  const handleSubmitFeedback = async (input: {
    category: FeedbackCategory;
    rating: number;
    message: string;
    authorName: string;
  }) => {
    await submitFeedback(input);
    if (dbState.mode === 'local') {
      setFeedbackEntries(loadLocalFeedback());
    }
    void sendFeedbackEmailNotification(input);
    showToast('Děkujeme! Zpětná vazba byla uložena.');
  };

  const handleDeleteFeedback = async (id: string) => {
    if (adminRole !== 'superadmin') {
      showToast('Odstranění zpětné vazby je vyhrazeno pouze pro superadmina.');
      return;
    }
    await removeFeedback(id);
    if (dbState.mode === 'local') {
      setFeedbackEntries(loadLocalFeedback());
    }
    showToast('Zpětná vazba byla odstraněna.');
  };

  const isSuperadmin = adminRole === 'superadmin';
  const showingDatabase = activeTab === 'DATABASE' && adminRole !== null;
  const showingFeedback = activeTab === 'FEEDBACK';
  const showingChecklist = !showingDatabase && !showingFeedback;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <div className="brand-group">
            <div className="brand-mark" aria-hidden="true">
              <Zap size={16} fill="#ffffff" />
            </div>
            <h1 className="brand-heading">Připojení zdroje · ČEZ</h1>
          </div>

          <nav className="nav-tabs" aria-label="Hlavní navigace">
            <button
              id="nav-tab-checklist"
              type="button"
              className={`nav-tab ${showingChecklist ? 'active' : ''}`}
              onClick={() => setActiveTab('CHECKLIST')}
            >
              <CheckSquare size={15} />
              Checklist
            </button>

            <button
              id="nav-tab-database"
              type="button"
              className={`nav-tab ${showingDatabase ? 'active' : ''}`}
              onClick={handleOpenDatabaseTab}
            >
              {adminRole ? <SlidersHorizontal size={15} /> : <Lock size={14} />}
              Podmínky
              <span className="nav-badge">{activeItems.length}</span>
            </button>

            <button
              id="nav-tab-feedback"
              type="button"
              className={`nav-tab ${showingFeedback ? 'active' : ''}`}
              onClick={() => setActiveTab('FEEDBACK')}
            >
              <MessageSquare size={15} />
              Zpětná vazba
              {isSuperadmin && feedbackEntries.length > 0 && (
                <span className="nav-badge">{feedbackEntries.length}</span>
              )}
            </button>
          </nav>

          <div className="header-actions">
            <ContactSwitcher
              contacts={contacts}
              activeContactId={activeContact.id}
              isAdmin={adminRole !== null}
              onSelectContact={handleSelectContact}
              onCreateContact={handleCreateContact}
              onRenameContact={handleRenameContact}
              onDeleteContact={handleDeleteContact}
              onOpenFilterEditor={handleOpenFilterEditor}
              onRequestAdminLogin={handleOpenContactsAdminLogin}
            />

            <button
              id="btn-export-html"
              type="button"
              className="export-html-btn"
              onClick={handleExportHtml}
              title={`Exportovat „${activeContact.name}“ jako jeden HTML soubor`}
              aria-label={`Exportovat ${activeContact.name} do HTML`}
            >
              <Download size={15} />
              <span className="export-html-label">Export HTML</span>
            </button>

            <button
              id="theme-toggle-btn"
              type="button"
              className="theme-toggle-btn"
              onClick={handleToggleTheme}
              aria-label={theme === 'dark' ? 'Přepnout na světlý režim' : 'Přepnout na tmavý režim'}
              aria-pressed={theme === 'dark'}
              title={theme === 'dark' ? 'Přepnout na světlý režim' : 'Přepnout na tmavý režim'}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </div>
      </header>

      <main className="main-container">
        {showingChecklist && (
          <div className="workspace-grid">
            <PlantConfigurator
              contactName={activeContact.name}
              filterSchema={activeContact.filterSchema}
              values={activeFilterValues}
              isAdmin={adminRole !== null}
              onChange={handleFilterValuesChange}
              onResetConfig={handleResetConfigurator}
              onOpenFilterEditor={handleOpenFilterEditor}
            />

            <ChecklistView
              key={activeContact.id}
              filterSchema={activeContact.filterSchema}
              filterValues={activeFilterValues}
              groups={activeGroups}
              allItems={activeItems}
              checkedIds={activeCheckedIds}
              itemNotes={activeItemNotes}
              searchQuery={activeChecklistView.searchQuery}
              statusFilter={activeChecklistView.statusFilter}
              collapsedPhases={activeChecklistView.collapsedPhases}
              isAdmin={adminRole !== null}
              onToggleCheck={handleToggleCheck}
              onSaveItemNote={handleSaveItemNote}
              onSearchQueryChange={handleSearchQueryChange}
              onStatusFilterChange={handleStatusFilterChange}
              onTogglePhase={handleTogglePhase}
              onEditTemplateItem={(item) => {
                if (!adminRole) {
                  setLoginIntent('DATABASE');
                  setShowAdminLoginModal(true);
                  return;
                }
                setEditingTemplateFromChecklist(item);
                setActiveTab('DATABASE');
              }}
            />
          </div>
        )}

        {showingDatabase && adminRole && (
          <TemplateDatabaseView
            key={activeContact.id}
            contactName={activeContact.name}
            filterSchema={activeContact.filterSchema}
            groups={activeGroups}
            items={activeItems}
            adminRole={adminRole}
            editingInitialItem={editingTemplateFromChecklist}
            onClearInitialEdit={() => setEditingTemplateFromChecklist(null)}
            onOpenFilterEditor={handleOpenFilterEditor}
            onSaveItem={handleSaveTemplateItem}
            onDeleteItem={handleDeleteTemplateItem}
            onReorderItems={handleReorderTemplateItems}
            onSaveGroups={handleSaveGroups}
            onDeleteGroup={handleDeleteGroup}
            onOpenChangePassword={() => setShowChangePasswordModal(true)}
            onLogout={handleAdminLogout}
          />
        )}

        {showingFeedback && (
          <FeedbackView
            isSuperadmin={isSuperadmin}
            entries={feedbackEntries}
            onSubmitFeedback={handleSubmitFeedback}
            onDeleteFeedback={handleDeleteFeedback}
            onOpenSuperadminLogin={handleOpenFeedbackSuperadminLogin}
            onLogout={handleAdminLogout}
          />
        )}
      </main>

      {showAdminLoginModal && (
        <AdminLoginModal
          title={
            loginIntent === 'FEEDBACK'
              ? 'Přehled zpětné vazby'
              : loginIntent === 'CONTACTS'
                ? 'Správa kontaktů a filtrů'
                : 'Přístup do záložky Podmínky'
          }
          description={
            loginIntent === 'FEEDBACK'
              ? 'Zobrazení přijaté zpětné vazby je vyhrazeno pouze pro superadmina. Zadejte heslo superadmina.'
              : loginIntent === 'CONTACTS'
                ? 'Úprava kontaktů a filtrovacích podmínek je vyhrazena pouze pro správce. Zadejte heslo admina.'
                : 'Úprava podmínek připojení je vyhrazena pouze pro správce. Zadejte heslo admina.'
          }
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

      {showFilterEditorModal && adminRole && (
        <FilterSchemaEditorModal
          contactName={activeContact.name}
          filterSchema={activeContact.filterSchema}
          onClose={() => setShowFilterEditorModal(false)}
          onSave={handleSaveFilterSchema}
        />
      )}

      {toastMsg && (
        <div className="toast-banner" role="status" aria-live="polite">
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}

export default App;
