import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Edit3,
  FolderPlus,
  GripVertical,
  KeyRound,
  Layers,
  LogOut,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  type ChecklistItemTemplate,
  type FilterParamDefinition,
  type FilterValues,
  formatConditionTitle,
  getItemFilterValues,
  getItemVariants,
  hasNonEmptyDependentItemFilter,
  type PhaseGroup,
  type PhaseId,
  splitFilterValuesForDefaultContact,
} from '../types';
import type { AdminRole } from '../services/adminAuthService';

interface TemplateDatabaseViewProps {
  contactName: string;
  filterSchema: FilterParamDefinition[];
  groups: PhaseGroup[];
  items: ChecklistItemTemplate[];
  adminRole: AdminRole;
  editingInitialItem: ChecklistItemTemplate | null;
  onClearInitialEdit: () => void;
  onOpenFilterEditor: () => void;
  onSaveItem: (item: ChecklistItemTemplate, isNew: boolean) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onReorderItems: (updates: { id: string; phase: PhaseId; order: number }[]) => Promise<void>;
  onSaveGroups: (groups: PhaseGroup[], toastText?: string) => Promise<void>;
  onDeleteGroup: (groupId: string) => Promise<void>;
  onOpenChangePassword: () => void;
  onLogout: () => void;
}

function getGroupBaseOrder(groups: PhaseGroup[], phaseId: PhaseId): number {
  const idx = groups.findIndex((g) => g.id === phaseId);
  return (idx >= 0 ? idx : 0) * 1000;
}

function getNextOrderInPhase(
  groups: PhaseGroup[],
  items: ChecklistItemTemplate[],
  phaseId: PhaseId
): number {
  const inPhase = items.filter((i) => i.phase === phaseId);
  if (inPhase.length === 0) {
    return getGroupBaseOrder(groups, phaseId) + 10;
  }
  const maxOrder = Math.max(...inPhase.map((i) => i.order));
  return Math.min(maxOrder + 10, 100000);
}

function groupParamsBySection(schema: FilterParamDefinition[]) {
  const blocks: { sectionTitle: string; params: FilterParamDefinition[] }[] = [];
  for (const param of schema) {
    const sec = (param.sectionTitle || '').trim();
    const prev = blocks.length > 0 ? blocks[blocks.length - 1] : null;
    if (sec && prev && prev.sectionTitle === sec) {
      prev.params.push(param);
    } else {
      blocks.push({ sectionTitle: sec, params: [param] });
    }
  }
  return blocks;
}

export const TemplateDatabaseView: React.FC<TemplateDatabaseViewProps> = ({
  contactName,
  filterSchema,
  groups,
  items,
  adminRole,
  editingInitialItem,
  onClearInitialEdit,
  onOpenFilterEditor,
  onSaveItem,
  onDeleteItem,
  onReorderItems,
  onSaveGroups,
  onDeleteGroup,
  onOpenChangePassword,
  onLogout,
}) => {
  const [search, setSearch] = useState('');
  const [phaseFilter, setPhaseFilter] = useState<string>('ALL');
  const [showFilters, setShowFilters] = useState(false);

  const [filterTagMap, setFilterTagMap] = useState<FilterValues>({});

  const [collapsedPhases, setCollapsedPhases] = useState<Record<string, boolean>>({});
  const [modalItem, setModalItem] = useState<ChecklistItemTemplate | null>(() =>
    editingInitialItem
      ? {
          ...editingInitialItem,
          variants: getItemVariants(editingInitialItem),
          filterValues: { ...getItemFilterValues(editingInitialItem) },
        }
      : null
  );
  const [variantDraft, setVariantDraft] = useState('');
  const [originalPhase, setOriginalPhase] = useState<PhaseId | null>(
    editingInitialItem ? editingInitialItem.phase : null
  );
  const [isNewModal, setIsNewModal] = useState<boolean>(false);
  const [saving, setSaving] = useState(false);

  // Group create / rename modal state
  const [groupModal, setGroupModal] = useState<{ id: PhaseId | null; title: string } | null>(null);
  const [savingGroup, setSavingGroup] = useState(false);

  // Drag-and-drop state
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTargetItemId, setDropTargetItemId] = useState<string | null>(null);
  const [dropTargetPhaseId, setDropTargetPhaseId] = useState<PhaseId | null>(null);

  React.useEffect(() => {
    if (editingInitialItem) {
      setModalItem({
        ...editingInitialItem,
        variants: getItemVariants(editingInitialItem),
        filterValues: { ...getItemFilterValues(editingInitialItem) },
      });
      setVariantDraft('');
      setOriginalPhase(editingInitialItem.phase);
      setIsNewModal(false);
      onClearInitialEdit();
    }
  }, [editingInitialItem, onClearInitialEdit]);

  const schemaBlocks = useMemo(() => groupParamsBySection(filterSchema), [filterSchema]);

  const activeTagFilterCount = useMemo(() => {
    let count = 0;
    for (const param of filterSchema) {
      const validIds = new Set(param.options.map((o) => o.id));
      for (const optId of filterTagMap[param.id] ?? []) {
        if (validIds.has(optId)) count += 1;
      }
    }
    return count;
  }, [filterSchema, filterTagMap]);

  const hasActiveFilter = search.trim().length > 0 || activeTagFilterCount > 0;

  const toggleFilterTag = (paramId: string, optId: string) => {
    setFilterTagMap((prev) => {
      const cur = prev[paramId] ?? [];
      const next = cur.includes(optId) ? cur.filter((x) => x !== optId) : [...cur, optId];
      if (next.length === 0) {
        const copy = { ...prev };
        delete copy[paramId];
        return copy;
      }
      return { ...prev, [paramId]: next };
    });
  };

  const toggleModalFilterOption = (paramId: string, optId: string) => {
    if (!modalItem) return;
    const currentFv = modalItem.filterValues ?? getItemFilterValues(modalItem);
    const curArr = currentFv[paramId] ?? [];
    const nextArr = curArr.includes(optId)
      ? curArr.filter((x) => x !== optId)
      : [...curArr, optId];
    const nextFv = { ...currentFv };
    if (nextArr.length > 0) {
      nextFv[paramId] = nextArr;
    } else {
      delete nextFv[paramId];
    }
    setModalItem({
      ...modalItem,
      filterValues: nextFv,
    });
  };

  const clearTagFilters = () => {
    setFilterTagMap({});
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((item) => {
        if (phaseFilter !== 'ALL' && item.phase !== phaseFilter) return false;
        if (q) {
          const fullTitle = formatConditionTitle(
            item.title,
            getItemVariants(item)
          ).toLowerCase();
          if (!fullTitle.includes(q)) return false;
        }

        const itemFv = getItemFilterValues(item);
        for (const param of filterSchema) {
          const validIds = new Set(param.options.map((o) => o.id));
          const selected = (filterTagMap[param.id] ?? []).filter((id) => validIds.has(id));
          if (selected.length === 0) continue;

          const itemAllowed = (itemFv[param.id] ?? []).filter((id) => validIds.has(id));
          if (param.emptyItemBehavior === 'none') {
            if (itemAllowed.length === 0) {
              if (!hasNonEmptyDependentItemFilter(param.id, itemFv, filterSchema, selected)) {
                return false;
              }
            } else if (!itemAllowed.some((v) => selected.includes(v))) {
              return false;
            }
          } else if (
            itemAllowed.length > 0 &&
            !itemAllowed.some((v) => selected.includes(v))
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => a.order - b.order);
  }, [items, search, phaseFilter, filterSchema, filterTagMap]);

  const visibleGroups = useMemo(() => {
    return groups.filter((g) => {
      if (phaseFilter !== 'ALL' && g.id !== phaseFilter) return false;
      if (hasActiveFilter) {
        return filteredItems.some((i) => i.phase === g.id);
      }
      return true;
    });
  }, [groups, phaseFilter, hasActiveFilter, filteredItems]);

  const togglePhase = (phaseId: PhaseId) => {
    setCollapsedPhases((prev) => ({ ...prev, [phaseId]: !prev[phaseId] }));
  };

  const openNewInPhase = (phaseId?: PhaseId) => {
    const targetPhase =
      phaseId ||
      (phaseFilter !== 'ALL' && groups.some((g) => g.id === phaseFilter)
        ? phaseFilter
        : groups[0]?.id);
    if (!targetPhase) {
      setGroupModal({ id: null, title: '' });
      return;
    }
    const nextOrder = getNextOrderInPhase(groups, items, targetPhase);

    const prefillFv: FilterValues = {};
    for (const param of filterSchema) {
      const validIds = new Set(param.options.map((o) => o.id));
      const chosen = (filterTagMap[param.id] ?? []).filter((id) => validIds.has(id));
      if (chosen.length > 0) {
        prefillFv[param.id] = chosen;
      }
    }
    const split = splitFilterValuesForDefaultContact(prefillFv);

    setModalItem({
      id: `vlastni-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      title: '',
      variant: '',
      variants: [],
      description: '',
      phase: targetPhase,
      order: nextOrder,
      reference: '',
      deadlineBadge: '',
      mandatory: true,
      customerTypes: split.customerTypes,
      voltages: split.voltages,
      piRanges: split.piRanges,
      rvRanges: split.rvRanges,
      rpRanges: split.rpRanges,
      svrFilter: split.svrFilter,
      vyrobnaTypes: split.vyrobnaTypes,
      filterValues: prefillFv,
      createdBy: 'user',
      updatedAtIso: new Date().toISOString(),
    });
    setVariantDraft('');
    setOriginalPhase(null);
    setIsNewModal(true);
  };

  const openEditItem = (item: ChecklistItemTemplate) => {
    setModalItem({
      ...item,
      variants: getItemVariants(item),
      filterValues: { ...getItemFilterValues(item) },
    });
    setVariantDraft('');
    setOriginalPhase(item.phase);
    setIsNewModal(false);
  };

  const addVariantDraft = () => {
    if (!modalItem) return;
    const clean = variantDraft.trim();
    if (!clean) return;
    const nextVariants = getItemVariants({
      variants: [...getItemVariants(modalItem), clean],
    });
    setModalItem({
      ...modalItem,
      variant: nextVariants[0] ?? '',
      variants: nextVariants,
    });
    setVariantDraft('');
  };

  const removeModalVariant = (idxToRemove: number) => {
    if (!modalItem) return;
    const nextVariants = getItemVariants(modalItem).filter((_, idx) => idx !== idxToRemove);
    setModalItem({
      ...modalItem,
      variant: nextVariants[0] ?? '',
      variants: nextVariants,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalItem || !modalItem.title.trim()) return;
    setSaving(true);
    try {
      const nextOrder =
        isNewModal || (originalPhase && originalPhase !== modalItem.phase)
          ? getNextOrderInPhase(
              groups,
              items.filter((i) => i.id !== modalItem.id),
              modalItem.phase
            )
          : modalItem.order;

      const rawFv = modalItem.filterValues ?? getItemFilterValues(modalItem);
      const schemaById = new Map(
        filterSchema.map((p) => [p.id, new Set(p.options.map((o) => o.id))])
      );
      const fv: FilterValues = {};
      for (const [paramId, optIds] of Object.entries(rawFv)) {
        if (!Array.isArray(optIds)) continue;
        const validSet = schemaById.get(paramId);
        const cleaned = validSet ? optIds.filter((id) => validSet.has(id)) : optIds;
        if (cleaned.length > 0) {
          fv[paramId] = cleaned;
        }
      }
      const split = splitFilterValuesForDefaultContact(fv);
      const finalVariants = getItemVariants({
        variants: variantDraft.trim()
          ? [...getItemVariants(modalItem), variantDraft.trim()]
          : getItemVariants(modalItem),
      });

      await onSaveItem(
        {
          ...modalItem,
          title: modalItem.title.trim(),
          variant: finalVariants[0] ?? '',
          variants: finalVariants,
          order: nextOrder,
          customerTypes: split.customerTypes,
          voltages: split.voltages,
          rpRanges: split.rpRanges,
          svrFilter: split.svrFilter,
          vyrobnaTypes: split.vyrobnaTypes,
          piRanges: split.piRanges,
          rvRanges: split.rvRanges,
          filterValues: fv,
        },
        isNewModal
      );
      setModalItem(null);
      setVariantDraft('');
      setOriginalPhase(null);
    } finally {
      setSaving(false);
    }
  };

  const handleGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupModal || !groupModal.title.trim()) return;
    setSavingGroup(true);
    try {
      const title = groupModal.title.trim();
      if (groupModal.id) {
        const nextGroups = groups.map((g) => (g.id === groupModal.id ? { ...g, title } : g));
        await onSaveGroups(nextGroups, `Skupina přejmenována na „${title}“.`);
      } else {
        const newGroup: PhaseGroup = {
          id: `skupina-${Date.now().toString(36)}`,
          title,
        };
        await onSaveGroups([...groups, newGroup], `Skupina „${title}“ vytvořena.`);
      }
      setGroupModal(null);
    } finally {
      setSavingGroup(false);
    }
  };

  const handleDeleteGroupClick = async (group: PhaseGroup) => {
    const count = items.filter((i) => i.phase === group.id).length;
    const msg =
      count > 0
        ? `Smazat skupinu „${group.title}“ včetně ${count} podmínek uvnitř?`
        : `Smazat skupinu „${group.title}“?`;
    if (!window.confirm(msg)) return;
    if (phaseFilter === group.id) {
      setPhaseFilter('ALL');
    }
    await onDeleteGroup(group.id);
  };

  const buildPhaseOrderUpdates = (
    phaseId: PhaseId,
    orderedList: ChecklistItemTemplate[]
  ): { id: string; phase: PhaseId; order: number }[] => {
    const base = getGroupBaseOrder(groups, phaseId);
    const updates: { id: string; phase: PhaseId; order: number }[] = [];
    orderedList.forEach((item, index) => {
      const nextOrder = base + (index + 1) * 10;
      if (item.phase !== phaseId || item.order !== nextOrder) {
        updates.push({ id: item.id, phase: phaseId, order: nextOrder });
      }
    });
    return updates;
  };

  const clearDragState = () => {
    setDraggedId(null);
    setDropTargetItemId(null);
    setDropTargetPhaseId(null);
  };

  const handleDropOnItem = async (targetItem: ChecklistItemTemplate) => {
    if (!draggedId || draggedId === targetItem.id) {
      clearDragState();
      return;
    }
    const draggedItem = items.find((i) => i.id === draggedId);
    if (!draggedItem) {
      clearDragState();
      return;
    }

    const sourcePhase = draggedItem.phase;
    const targetPhase = targetItem.phase;

    const targetList = items
      .filter((i) => i.phase === targetPhase && i.id !== draggedItem.id)
      .sort((a, b) => a.order - b.order);

    const targetIdx = targetList.findIndex((i) => i.id === targetItem.id);
    if (targetIdx < 0) {
      clearDragState();
      return;
    }

    targetList.splice(targetIdx, 0, { ...draggedItem, phase: targetPhase });
    const updates = buildPhaseOrderUpdates(targetPhase, targetList);

    if (sourcePhase !== targetPhase) {
      const sourceList = items
        .filter((i) => i.phase === sourcePhase && i.id !== draggedItem.id)
        .sort((a, b) => a.order - b.order);
      updates.push(...buildPhaseOrderUpdates(sourcePhase, sourceList));
    }

    clearDragState();
    await onReorderItems(updates);
  };

  const handleDropOnPhase = async (targetPhase: PhaseId) => {
    if (!draggedId) {
      clearDragState();
      return;
    }
    const draggedItem = items.find((i) => i.id === draggedId);
    if (!draggedItem) {
      clearDragState();
      return;
    }

    const sourcePhase = draggedItem.phase;
    const targetList = items
      .filter((i) => i.phase === targetPhase && i.id !== draggedItem.id)
      .sort((a, b) => a.order - b.order);
    targetList.push({ ...draggedItem, phase: targetPhase });

    const updates = buildPhaseOrderUpdates(targetPhase, targetList);
    if (sourcePhase !== targetPhase) {
      const sourceList = items
        .filter((i) => i.phase === sourcePhase && i.id !== draggedItem.id)
        .sort((a, b) => a.order - b.order);
      updates.push(...buildPhaseOrderUpdates(sourcePhase, sourceList));
    }

    clearDragState();
    await onReorderItems(updates);
  };

  const renderFilterBarParam = (param: FilterParamDefinition) => (
    <div key={param.id} className="filter-row">
      <span className="filter-row-label">{param.label}</span>
      <div className="tag-picker">
        {param.options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            className={`tag-chip ${(filterTagMap[param.id] ?? []).includes(opt.id) ? 'selected' : ''}`}
            onClick={() => toggleFilterTag(param.id, opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );

  const renderModalParam = (param: FilterParamDefinition) => {
    if (!modalItem) return null;
    const itemFv = modalItem.filterValues ?? getItemFilterValues(modalItem);
    const activeSet = new Set(itemFv[param.id] ?? []);
    const impliedNonEmpty =
      param.emptyItemBehavior === 'none' &&
      hasNonEmptyDependentItemFilter(param.id, itemFv, filterSchema);

    return (
      <div key={param.id} className="field-group">
        <div className="field-label-row">
          <span className="field-label">{param.label}</span>
          <span className="field-hint">
            {param.emptyItemBehavior === 'none'
              ? impliedNonEmpty
                ? 'prázdné = jakákoliv hodnota (dle podřízeného filtru)'
                : 'prázdné = bez výběru'
              : 'prázdné = vše'}
          </span>
        </div>
        <div className="tag-picker">
          {param.options.map((opt) => {
            const active = activeSet.has(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                className={`tag-chip ${active ? 'selected' : ''}`}
                onClick={() => toggleModalFilterOption(param.id, opt.id)}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <section aria-label="Databáze podmínek">
      <div className="section-head">
        <div className="row">
          <h2>
            Podmínky <span className="count">{filteredItems.length}</span>
          </h2>
          <span className="contact-pill-badge" title={`Aktivní kontakt: ${contactName}`}>
            <Layers size={12} />
            {contactName}
          </span>
          <span
            className={`role-badge ${adminRole === 'superadmin' ? 'superadmin' : ''}`}
            title={
              adminRole === 'superadmin'
                ? 'Přihlášen jako superadmin (neměnné heslo)'
                : 'Přihlášen jako admin'
            }
          >
            <ShieldCheck size={13} />
            {adminRole === 'superadmin' ? 'Superadmin' : 'Admin'}
          </span>
        </div>

        <div className="row">
          <button
            id="btn-change-admin-password"
            type="button"
            className="btn btn-secondary"
            onClick={onOpenChangePassword}
            title="Změnit heslo admina"
          >
            <KeyRound size={14} />
            Změnit heslo
          </button>

          <button
            id="btn-admin-logout"
            type="button"
            className="icon-btn bordered"
            onClick={onLogout}
            title="Odhlásit správce"
            aria-label="Odhlásit správce"
          >
            <LogOut size={15} />
          </button>

          <button
            id="btn-edit-filter-schema"
            type="button"
            className="btn btn-secondary"
            onClick={onOpenFilterEditor}
            title="Upravit filtrovací parametry tohoto kontaktu"
          >
            <SlidersHorizontal size={15} />
            Upravit filtry
            <span className="nav-badge">{filterSchema.length}</span>
          </button>

          <button
            id="btn-add-group"
            type="button"
            className="btn btn-secondary"
            onClick={() => setGroupModal({ id: null, title: '' })}
          >
            <FolderPlus size={15} />
            Nová skupina
          </button>

          <button
            id="btn-add-db-item"
            type="button"
            className="btn btn-accent"
            onClick={() => openNewInPhase()}
          >
            <Plus size={15} />
            Přidat podmínku
          </button>
        </div>
      </div>

      <div className="checklist-toolbar">
        <div className="search-box">
          <Search size={15} />
          <input
            id="input-search-db-templates"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Hledat…"
          />
        </div>

        <select
          id="select-filter-phase"
          className="select-input"
          style={{ width: 'auto', minWidth: 210 }}
          value={phaseFilter}
          onChange={(e) => setPhaseFilter(e.target.value)}
        >
          <option value="ALL">Všechny skupiny</option>
          {groups.map((g, idx) => (
            <option key={g.id} value={g.id}>
              {idx + 1}. {g.title}
            </option>
          ))}
        </select>

        {filterSchema.length > 0 && (
          <button
            id="btn-toggle-tag-filters"
            type="button"
            className={`btn ${showFilters || activeTagFilterCount > 0 ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setShowFilters((v) => !v)}
          >
            <SlidersHorizontal size={14} />
            Filtry
            {activeTagFilterCount > 0 && <span className="btn-badge">{activeTagFilterCount}</span>}
          </button>
        )}

        {activeTagFilterCount > 0 && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={clearTagFilters}
          >
            Vymazat
          </button>
        )}
      </div>

      {showFilters && filterSchema.length > 0 && (
        <div className="surface-card filter-panel">
          {schemaBlocks.map((block, bIdx) =>
            block.sectionTitle ? (
              <div key={`${block.sectionTitle}-${bIdx}`} className="filter-subpanel">
                {block.params.map((param) => renderFilterBarParam(param))}
              </div>
            ) : (
              renderFilterBarParam(block.params[0])
            )
          )}
        </div>
      )}

      {visibleGroups.length === 0 ? (
        <div className="surface-card empty-state">
          <p>{groups.length === 0 ? 'Zatím žádné skupiny.' : 'Nic nenalezeno.'}</p>
        </div>
      ) : (
        <div className="phases-stack">
          {visibleGroups.map((group) => {
            const stepNum = groups.findIndex((g) => g.id === group.id) + 1;
            const phaseItems = filteredItems.filter((i) => i.phase === group.id);
            const isCollapsed = Boolean(collapsedPhases[group.id]);
            const isPhaseDropTarget = dropTargetPhaseId === group.id && !dropTargetItemId;

            return (
              <div
                key={group.id}
                className={`phase-block ${isPhaseDropTarget ? 'drop-target' : ''}`}
                onDragOver={(e) => {
                  if (!draggedId) return;
                  e.preventDefault();
                  if (dropTargetPhaseId !== group.id) {
                    setDropTargetPhaseId(group.id);
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    if (dropTargetPhaseId === group.id) setDropTargetPhaseId(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnPhase(group.id);
                }}
              >
                <div className="phase-header-bar">
                  <button
                    id={`db-phase-toggle-${group.id}`}
                    type="button"
                    className={`phase-header ${isCollapsed ? 'collapsed' : ''}`}
                    onClick={() => togglePhase(group.id)}
                  >
                    <div className="phase-header-left">
                      <span className="phase-step-num">{stepNum}</span>
                      <h3 className="phase-title">{group.title}</h3>
                    </div>
                    <div className="phase-header-right">
                      <span className="phase-count-pill">{phaseItems.length}</span>
                      {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                    </div>
                  </button>

                  <div className="phase-group-actions">
                    <button
                      id={`btn-add-in-phase-${group.id}`}
                      type="button"
                      className="icon-btn sm phase-add-btn"
                      onClick={() => openNewInPhase(group.id)}
                      title={`Přidat podmínku do „${group.title}“`}
                      aria-label={`Přidat podmínku do ${group.title}`}
                    >
                      <Plus size={15} />
                    </button>
                    <button
                      id={`btn-rename-group-${group.id}`}
                      type="button"
                      className="icon-btn sm"
                      onClick={() => setGroupModal({ id: group.id, title: group.title })}
                      title="Přejmenovat skupinu"
                      aria-label="Přejmenovat skupinu"
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      id={`btn-del-group-${group.id}`}
                      type="button"
                      className="icon-btn sm danger"
                      onClick={() => handleDeleteGroupClick(group)}
                      title="Smazat skupinu"
                      aria-label="Smazat skupinu"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {!isCollapsed && (
                  <div className="items-list">
                    {phaseItems.length === 0 ? (
                      <div className="phase-empty-drop">
                        Žádné podmínky · přetáhněte sem nebo přidejte přes +
                      </div>
                    ) : (
                      phaseItems.map((item) => (
                        <div
                          key={item.id}
                          className={`db-item-row ${draggedId === item.id ? 'dragging' : ''} ${
                            dropTargetItemId === item.id ? 'drop-before' : ''
                          }`}
                          draggable
                          onDragStart={(e) => {
                            setDraggedId(item.id);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', item.id);
                          }}
                          onDragEnd={clearDragState}
                          onDragOver={(e) => {
                            if (!draggedId || draggedId === item.id) return;
                            e.preventDefault();
                            e.stopPropagation();
                            setDropTargetPhaseId(group.id);
                            setDropTargetItemId(item.id);
                          }}
                          onDragLeave={() => {
                            if (dropTargetItemId === item.id) setDropTargetItemId(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleDropOnItem(item);
                          }}
                        >
                          <span className="drag-handle" aria-hidden="true" title="Přetáhnout">
                            <GripVertical size={15} />
                          </span>

                          <h3 className="db-item-title">
                            {item.title}
                            {getItemVariants(item).length > 0 && (
                              <span className="db-item-variant">
                                {' '}
                                ({getItemVariants(item).join(' + ')})
                              </span>
                            )}
                          </h3>

                          <div className="row-actions">
                            <button
                              id={`btn-edit-template-${item.id}`}
                              type="button"
                              className="icon-btn sm"
                              onClick={() => openEditItem(item)}
                              title="Upravit"
                              aria-label="Upravit"
                            >
                              <Edit3 size={14} />
                            </button>
                            <button
                              id={`btn-del-template-${item.id}`}
                              type="button"
                              className="icon-btn sm danger"
                              onClick={() => {
                                const displayName = formatConditionTitle(
                                  item.title,
                                  getItemVariants(item)
                                );
                                if (window.confirm(`Smazat „${displayName}“?`)) {
                                  onDeleteItem(item.id);
                                }
                              }}
                              title="Smazat"
                              aria-label="Smazat"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Rename Group Modal */}
      {groupModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <form
            className="modal-panel"
            style={{ maxWidth: 420 }}
            onSubmit={handleGroupSubmit}
          >
            <div className="modal-header">
              <h3>{groupModal.id ? 'Přejmenovat skupinu' : 'Nová skupina'}</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setGroupModal(null)}
                aria-label="Zavřít"
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body">
              <div className="field-group">
                <label className="field-label" htmlFor="input-group-title">
                  Název skupiny *
                </label>
                <input
                  id="input-group-title"
                  type="text"
                  required
                  maxLength={120}
                  className="text-input"
                  value={groupModal.title}
                  onChange={(e) => setGroupModal({ ...groupModal, title: e.target.value })}
                  placeholder="Např. Dokumentace"
                  autoFocus
                />
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setGroupModal(null)}
              >
                Zrušit
              </button>
              <button type="submit" className="btn btn-accent" disabled={savingGroup}>
                {savingGroup ? 'Ukládám…' : 'Uložit'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Edit Condition Modal */}
      {modalItem && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <form className="modal-panel" onSubmit={handleSubmit}>
            <div className="modal-header">
              <h3>{isNewModal ? 'Nová podmínka' : 'Upravit podmínku'}</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setModalItem(null)}
                aria-label="Zavřít"
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body">
              <div className="field-group">
                <label className="field-label" htmlFor="edit-item-title">
                  Název *
                </label>
                <input
                  id="edit-item-title"
                  type="text"
                  required
                  maxLength={200}
                  className="text-input"
                  value={modalItem.title}
                  onChange={(e) => setModalItem({ ...modalItem, title: e.target.value })}
                  placeholder="Název podmínky"
                  autoFocus
                />
              </div>

              <div className="field-group">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="edit-item-variant">
                    Upřesnění / varianty
                  </label>
                  <span className="field-hint">
                    volitelné · při sloučení se spojí např. (HDS + US)
                  </span>
                </div>
                {getItemVariants(modalItem).length > 0 && (
                  <div className="variant-chips-list">
                    {getItemVariants(modalItem).map((v, idx) => (
                      <span key={`${v}-${idx}`} className="variant-chip">
                        <span>{v}</span>
                        <button
                          type="button"
                          className="variant-chip-remove"
                          onClick={() => removeModalVariant(idx)}
                          title={`Odebrat variantu „${v}“`}
                          aria-label={`Odebrat variantu ${v}`}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="variant-input-row">
                  <input
                    id="edit-item-variant"
                    type="text"
                    maxLength={120}
                    className="text-input"
                    value={variantDraft}
                    onChange={(e) => setVariantDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addVariantDraft();
                      }
                    }}
                    placeholder="Např. HDS, US…"
                  />
                  <button
                    id="btn-add-item-variant"
                    type="button"
                    className="btn btn-secondary"
                    onClick={addVariantDraft}
                    disabled={!variantDraft.trim()}
                  >
                    <Plus size={14} />
                    Přidat
                  </button>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="edit-item-phase">
                  Skupina
                </label>
                <select
                  id="edit-item-phase"
                  className="select-input"
                  value={modalItem.phase}
                  onChange={(e) => setModalItem({ ...modalItem, phase: e.target.value })}
                >
                  {groups.map((g, idx) => (
                    <option key={g.id} value={g.id}>
                      {idx + 1}. {g.title}
                    </option>
                  ))}
                </select>
              </div>

              {schemaBlocks.map((block, bIdx) =>
                block.sectionTitle ? (
                  <div
                    key={`${block.sectionTitle}-${bIdx}`}
                    className="field-group vyrobna-subpanel"
                  >
                    {block.params.map((param) => renderModalParam(param))}
                  </div>
                ) : (
                  renderModalParam(block.params[0])
                )
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setModalItem(null)}
              >
                Zrušit
              </button>
              <button type="submit" className="btn btn-accent" disabled={saving}>
                {saving ? 'Ukládám…' : 'Uložit'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
