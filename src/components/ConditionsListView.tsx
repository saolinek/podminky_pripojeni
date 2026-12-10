import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  FolderPlus,
  GripVertical,
  KeyRound,
  Layers,
  LogOut,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  type CombinationRulesMap,
  type ConditionItem,
  makeUniqueId,
  type PhaseGroup,
  type PhaseId,
} from '../types';
import type { AdminRole } from '../services/adminAuthService';

interface ConditionsListViewProps {
  contactName: string;
  groups: PhaseGroup[];
  conditions: ConditionItem[];
  rules: CombinationRulesMap;
  adminRole: AdminRole;
  canImportLegacy: boolean;
  onSaveCondition: (item: ConditionItem, isNew: boolean) => Promise<void>;
  onDeleteCondition: (id: string) => Promise<void>;
  onReorderConditions: (updates: { id: string; phase: PhaseId; order: number }[]) => Promise<void>;
  onSaveGroups: (groups: PhaseGroup[], toastText?: string) => Promise<void>;
  onDeleteGroup: (groupId: string) => Promise<void>;
  onImportLegacy: () => Promise<void>;
  onOpenChangePassword: () => void;
  onLogout: () => void;
}

function getGroupBaseOrder(groups: PhaseGroup[], phaseId: PhaseId): number {
  const idx = groups.findIndex((g) => g.id === phaseId);
  return (idx >= 0 ? idx : 0) * 1000;
}

function getNextOrderInPhase(
  groups: PhaseGroup[],
  conditions: ConditionItem[],
  phaseId: PhaseId
): number {
  const inPhase = conditions.filter((i) => i.phase === phaseId);
  if (inPhase.length === 0) {
    return getGroupBaseOrder(groups, phaseId) + 10;
  }
  const maxOrder = Math.max(...inPhase.map((i) => i.order));
  return Math.min(maxOrder + 10, 100000);
}

export const ConditionsListView: React.FC<ConditionsListViewProps> = ({
  contactName,
  groups,
  conditions,
  canImportLegacy,
  onSaveCondition,
  onDeleteCondition,
  onReorderConditions,
  onSaveGroups,
  onDeleteGroup,
  onImportLegacy,
  onOpenChangePassword,
  onLogout,
}) => {
  const [search, setSearch] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [quickAddByGroup, setQuickAddByGroup] = useState<Record<string, string>>({});
  const [quickAddingGroup, setQuickAddingGroup] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const [modalItem, setModalItem] = useState<ConditionItem | null>(null);
  const [isNewModal, setIsNewModal] = useState(false);
  const [originalPhase, setOriginalPhase] = useState<PhaseId | null>(null);
  const [savingItem, setSavingItem] = useState(false);

  const [groupModal, setGroupModal] = useState<{ id: PhaseId | null; title: string } | null>(null);
  const [savingGroup, setSavingGroup] = useState(false);

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTargetItemId, setDropTargetItemId] = useState<string | null>(null);
  const [dropTargetPhaseId, setDropTargetPhaseId] = useState<PhaseId | null>(null);

  const filteredConditions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conditions
      .filter((item) => {
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.order - b.order);
  }, [conditions, search]);

  const visibleGroups = useMemo(() => {
    if (!search.trim()) return groups;
    return groups.filter((g) => filteredConditions.some((c) => c.phase === g.id));
  }, [groups, search, filteredConditions]);

  const toggleGroup = (groupId: PhaseId) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const handleQuickAdd = async (groupId: PhaseId) => {
    const title = (quickAddByGroup[groupId] || '').trim();
    if (!title) return;
    setQuickAddingGroup(groupId);
    try {
      const nextOrder = getNextOrderInPhase(groups, conditions, groupId);
      const newCond: ConditionItem = {
        id: makeUniqueId('cond'),
        title,
        description: '',
        phase: groupId,
        order: nextOrder,
        createdBy: 'admin',
        updatedAtIso: new Date().toISOString(),
      };
      await onSaveCondition(newCond, true);
      setQuickAddByGroup((prev) => ({ ...prev, [groupId]: '' }));
    } finally {
      setQuickAddingGroup(null);
    }
  };

  const openNewConditionModal = (phaseId?: PhaseId) => {
    const targetPhase = phaseId || groups[0]?.id || '';
    setModalItem({
      id: makeUniqueId('cond'),
      title: '',
      description: '',
      phase: targetPhase,
      order: getNextOrderInPhase(groups, conditions, targetPhase),
      createdBy: 'admin',
      updatedAtIso: new Date().toISOString(),
    });
    setOriginalPhase(null);
    setIsNewModal(true);
  };

  const openEditConditionModal = (item: ConditionItem) => {
    setModalItem({ ...item });
    setOriginalPhase(item.phase);
    setIsNewModal(false);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalItem || !modalItem.title.trim()) return;
    setSavingItem(true);
    try {
      const itemToSave: ConditionItem = {
        ...modalItem,
        title: modalItem.title.trim(),
        description: modalItem.description.trim(),
        order:
          !isNewModal && originalPhase && originalPhase !== modalItem.phase
            ? getNextOrderInPhase(groups, conditions, modalItem.phase)
            : modalItem.order,
      };
      await onSaveCondition(itemToSave, isNewModal);
      setModalItem(null);
    } finally {
      setSavingItem(false);
    }
  };

  const handleSaveGroupModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupModal) return;
    const trimmed = groupModal.title.trim();
    if (!trimmed) return;
    setSavingGroup(true);
    try {
      if (groupModal.id) {
        const next = groups.map((g) =>
          g.id === groupModal.id ? { ...g, title: trimmed } : g
        );
        await onSaveGroups(next, `Skupina přejmenována na „${trimmed}“.`);
      } else {
        const next = [...groups, { id: makeUniqueId('skupina'), title: trimmed }];
        await onSaveGroups(next, `Skupina „${trimmed}“ vytvořena.`);
      }
      setGroupModal(null);
    } finally {
      setSavingGroup(false);
    }
  };

  const moveGroup = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= groups.length) return;
    const next = [...groups];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    await onSaveGroups(next);
  };

  const handleDeleteGroupClick = async (group: PhaseGroup) => {
    const count = conditions.filter((c) => c.phase === group.id).length;
    const msg =
      count > 0
        ? `Odstranit skupinu „${group.title}“ a všech ${count} jejích podmínek?`
        : `Odstranit skupinu „${group.title}“?`;
    if (window.confirm(msg)) {
      await onDeleteGroup(group.id);
    }
  };

  const handleDropOnItem = async (targetItem: ConditionItem) => {
    if (!draggedId || draggedId === targetItem.id) {
      setDraggedId(null);
      setDropTargetItemId(null);
      setDropTargetPhaseId(null);
      return;
    }
    const dragged = conditions.find((c) => c.id === draggedId);
    if (!dragged) return;

    const targetPhase = targetItem.phase;
    const baseOrder = getGroupBaseOrder(groups, targetPhase);
    const inTarget = conditions
      .filter((c) => c.phase === targetPhase && c.id !== dragged.id)
      .sort((a, b) => a.order - b.order);

    const targetIdx = inTarget.findIndex((c) => c.id === targetItem.id);
    const insertAt = targetIdx >= 0 ? targetIdx : inTarget.length;
    inTarget.splice(insertAt, 0, { ...dragged, phase: targetPhase });

    const updates = inTarget.map((c, idx) => ({
      id: c.id,
      phase: targetPhase,
      order: baseOrder + (idx + 1) * 10,
    }));

    setDraggedId(null);
    setDropTargetItemId(null);
    setDropTargetPhaseId(null);
    await onReorderConditions(updates);
  };

  const handleDropOnGroup = async (targetPhase: PhaseId) => {
    if (!draggedId) return;
    const dragged = conditions.find((c) => c.id === draggedId);
    if (!dragged) return;

    const baseOrder = getGroupBaseOrder(groups, targetPhase);
    const inTarget = conditions
      .filter((c) => c.phase === targetPhase && c.id !== dragged.id)
      .sort((a, b) => a.order - b.order);
    inTarget.push({ ...dragged, phase: targetPhase });

    const updates = inTarget.map((c, idx) => ({
      id: c.id,
      phase: targetPhase,
      order: baseOrder + (idx + 1) * 10,
    }));

    setDraggedId(null);
    setDropTargetItemId(null);
    setDropTargetPhaseId(null);
    await onReorderConditions(updates);
  };

  const handleImportClick = async () => {
    if (
      !window.confirm(
        'Načíst názvy podmínek z původní databáze do tohoto seznamu? Duplicity se přeskočí.'
      )
    ) {
      return;
    }
    setImporting(true);
    try {
      await onImportLegacy();
    } finally {
      setImporting(false);
    }
  };

  return (
    <section className="db-view" aria-label="Seznam podmínek">
      <div className="db-top-bar">
        <div className="row" style={{ gap: '0.6rem', alignItems: 'baseline' }}>
          <h2 className="db-heading">Podmínky</h2>
          <span className="db-contact-tag">{contactName}</span>
        </div>

        <div className="db-admin-actions">
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={onOpenChangePassword}
            title="Změnit heslo správce"
          >
            <KeyRound size={13} />
            Heslo
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={onLogout}
            title="Odhlásit správce"
          >
            <LogOut size={13} />
            Odhlásit
          </button>
        </div>
      </div>

      <div className="db-toolbar-clean">
        <div className="search-wrap" style={{ flex: 1, minWidth: 200 }}>
          <Search size={14} className="search-icon" />
          <input
            type="search"
            className="search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Hledat podmínku…"
          />
        </div>

        <div className="row" style={{ gap: '0.45rem', flexWrap: 'wrap' }}>
          {canImportLegacy && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleImportClick}
              disabled={importing}
              title="Načíst názvy podmínek z původní verze"
            >
              <Download size={14} />
              {importing ? 'Importuji…' : 'Import z v1'}
            </button>
          )}
          <button
            id="btn-new-group"
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setGroupModal({ id: null, title: '' })}
          >
            <FolderPlus size={14} />
            Skupina
          </button>
          <button
            id="btn-new-condition"
            type="button"
            className="btn btn-accent btn-sm"
            disabled={groups.length === 0}
            onClick={() => openNewConditionModal()}
          >
            <Plus size={14} />
            Podmínka
          </button>
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="surface-card empty-state" style={{ padding: '3rem 1.5rem' }}>
          <Layers size={24} style={{ color: 'var(--ink-3)', marginBottom: '0.5rem' }} />
          <p>Zatím nemáte žádnou skupinu.</p>
          <button
            type="button"
            className="btn btn-accent btn-sm"
            onClick={() => setGroupModal({ id: null, title: '' })}
          >
            <FolderPlus size={14} />
            Vytvořit skupinu
          </button>
        </div>
      ) : (
        <div className="conditions-groups-stack">
          {visibleGroups.map((group, groupIdx) => {
            const groupItems = filteredConditions.filter((c) => c.phase === group.id);
            const isCollapsed = Boolean(collapsedGroups[group.id]);
            const isDropPhase = dropTargetPhaseId === group.id;

            return (
              <div
                key={group.id}
                className={`surface-card phase-card ${isDropPhase ? 'drop-target-phase' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dropTargetPhaseId !== group.id) setDropTargetPhaseId(group.id);
                }}
                onDragLeave={() => {
                  if (dropTargetPhaseId === group.id) setDropTargetPhaseId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleDropOnGroup(group.id);
                }}
              >
                <div className="phase-header">
                  <button
                    type="button"
                    className="phase-toggle"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={!isCollapsed}
                  >
                    {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                    <span className="phase-title">{group.title}</span>
                    <span className="phase-count">{groupItems.length}</span>
                  </button>

                  <div className="phase-header-actions">
                    <button
                      type="button"
                      className="icon-btn sm"
                      disabled={groupIdx === 0}
                      onClick={() => moveGroup(groupIdx, -1)}
                      title="Posunout výš"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn sm"
                      disabled={groupIdx === groups.length - 1}
                      onClick={() => moveGroup(groupIdx, 1)}
                      title="Posunout níž"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn sm"
                      onClick={() => setGroupModal({ id: group.id, title: group.title })}
                      title="Přejmenovat"
                    >
                      <Edit3 size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn sm danger"
                      onClick={() => handleDeleteGroupClick(group)}
                      title="Smazat skupinu"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {!isCollapsed && (
                  <div className="conditions-list-body">
                    {groupItems.map((item) => {
                      const isDragging = draggedId === item.id;
                      const isDropTarget = dropTargetItemId === item.id;

                      return (
                        <div
                          key={item.id}
                          draggable
                          onDragStart={() => setDraggedId(item.id)}
                          onDragEnd={() => {
                            setDraggedId(null);
                            setDropTargetItemId(null);
                            setDropTargetPhaseId(null);
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (dropTargetItemId !== item.id) setDropTargetItemId(item.id);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            void handleDropOnItem(item);
                          }}
                          className={`condition-list-row ${isDragging ? 'dragging' : ''} ${
                            isDropTarget ? 'drop-target' : ''
                          }`}
                        >
                          <span className="drag-handle" title="Přetáhněte pro změnu pořadí">
                            <GripVertical size={14} />
                          </span>

                          <div className="condition-list-content">
                            <div className="condition-list-title">{item.title}</div>
                            {item.description && (
                              <div className="condition-list-desc">{item.description}</div>
                            )}
                          </div>

                          <div className="condition-list-actions hover-actions">
                            <button
                              type="button"
                              className="icon-btn sm"
                              onClick={() => openEditConditionModal(item)}
                              title="Upravit"
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn sm danger"
                              onClick={() => {
                                if (window.confirm(`Smazat podmínku „${item.title}“?`)) {
                                  void onDeleteCondition(item.id);
                                }
                              }}
                              title="Smazat"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    <form
                      className="quick-add-minimal"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleQuickAdd(group.id);
                      }}
                    >
                      <Plus size={14} className="quick-add-icon" />
                      <input
                        type="text"
                        className="quick-add-bare-input"
                        value={quickAddByGroup[group.id] ?? ''}
                        onChange={(e) =>
                          setQuickAddByGroup((prev) => ({
                            ...prev,
                            [group.id]: e.target.value,
                          }))
                        }
                        placeholder="Přidat podmínku…"
                        maxLength={300}
                        disabled={quickAddingGroup === group.id}
                      />
                      {(quickAddByGroup[group.id] || '').trim() && (
                        <button
                          type="submit"
                          className="btn btn-secondary btn-xs"
                          disabled={quickAddingGroup === group.id}
                        >
                          Přidat
                        </button>
                      )}
                    </form>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {modalItem && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalItem(null);
          }}
        >
          <form className="modal-panel" onSubmit={handleSaveModal}>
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
                <label className="field-label" htmlFor="cond-title">
                  Název *
                </label>
                <input
                  id="cond-title"
                  type="text"
                  className="text-input"
                  value={modalItem.title}
                  onChange={(e) => setModalItem({ ...modalItem, title: e.target.value })}
                  placeholder="Např. Jednopólové schéma zapojení"
                  maxLength={300}
                  autoFocus
                  required
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="cond-group">
                  Skupina
                </label>
                <select
                  id="cond-group"
                  className="select-input"
                  value={modalItem.phase}
                  onChange={(e) => setModalItem({ ...modalItem, phase: e.target.value })}
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group" style={{ marginBottom: 0 }}>
                <label className="field-label" htmlFor="cond-desc">
                  Popis (volitelné)
                </label>
                <textarea
                  id="cond-desc"
                  className="text-input"
                  rows={3}
                  value={modalItem.description}
                  onChange={(e) => setModalItem({ ...modalItem, description: e.target.value })}
                  placeholder="Volitelné upřesnění…"
                  maxLength={1500}
                />
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setModalItem(null)}
                disabled={savingItem}
              >
                Zrušit
              </button>
              <button
                type="submit"
                className="btn btn-accent"
                disabled={savingItem || !modalItem.title.trim()}
              >
                {savingItem ? 'Ukládám…' : isNewModal ? 'Přidat' : 'Uložit'}
              </button>
            </div>
          </form>
        </div>
      )}

      {groupModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGroupModal(null);
          }}
        >
          <form className="modal-panel" onSubmit={handleSaveGroupModal}>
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
              <div className="field-group" style={{ marginBottom: 0 }}>
                <label className="field-label" htmlFor="group-title-input">
                  Název skupiny *
                </label>
                <input
                  id="group-title-input"
                  type="text"
                  className="text-input"
                  value={groupModal.title}
                  onChange={(e) => setGroupModal({ ...groupModal, title: e.target.value })}
                  placeholder="Např. Projektová dokumentace"
                  maxLength={120}
                  autoFocus
                  required
                />
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setGroupModal(null)}
                disabled={savingGroup}
              >
                Zrušit
              </button>
              <button
                type="submit"
                className="btn btn-accent"
                disabled={savingGroup || !groupModal.title.trim()}
              >
                {savingGroup ? 'Ukládám…' : groupModal.id ? 'Uložit' : 'Vytvořit'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
