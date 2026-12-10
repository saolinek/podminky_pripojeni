import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  Layers,
  ListChecks,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  type CombinationRulesMap,
  type ConditionItem,
  type FilterParamDefinition,
  type FilterValues,
  formatCombinationLabel,
  formatCombinationSummary,
  getCombinationKey,
  makeUniqueId,
  type PhaseGroup,
  type PhaseId,
} from '../types';
import type { ChecklistStatusFilter } from '../services/workspaceStateService';

interface ChecklistViewProps {
  filterSchema: FilterParamDefinition[];
  filterValues: FilterValues;
  groups: PhaseGroup[];
  allConditions: ConditionItem[];
  rules: CombinationRulesMap;
  checkedIds: string[];
  itemNotes: Record<string, string>;
  searchQuery: string;
  statusFilter: ChecklistStatusFilter;
  collapsedPhases: Record<string, boolean>;
  isAdmin: boolean;
  isAssignMode: boolean;
  onSetAssignMode: (active: boolean) => void;
  onSaveCombinationConditions: (comboKey: string, filterValues: FilterValues, conditionIds: string[]) => Promise<void>;
  onQuickCreateCondition: (cond: ConditionItem) => Promise<void>;
  onApplyFilterCombination: (values: FilterValues) => void;
  onOpenConditionsTab: () => void;
  onToggleCheck: (itemId: string) => void;
  onSaveItemNote: (itemId: string, note: string) => void;
  onSearchQueryChange: (query: string) => void;
  onStatusFilterChange: (status: ChecklistStatusFilter) => void;
  onTogglePhase: (phaseId: PhaseId) => void;
}

export const ChecklistView: React.FC<ChecklistViewProps> = ({
  filterSchema,
  filterValues,
  groups,
  allConditions,
  rules,
  checkedIds,
  itemNotes,
  searchQuery,
  statusFilter,
  collapsedPhases,
  isAdmin,
  isAssignMode,
  onSetAssignMode,
  onSaveCombinationConditions,
  onQuickCreateCondition,
  onApplyFilterCombination,
  onOpenConditionsTab,
  onToggleCheck,
  onSaveItemNote,
  onSearchQueryChange,
  onStatusFilterChange,
  onTogglePhase,
}) => {
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [assignSearch, setAssignSearch] = useState('');
  const [showSavedCombos, setShowSavedCombos] = useState(false);
  const [copySourceKey, setCopySourceKey] = useState('');
  const [quickAddByGroup, setQuickAddByGroup] = useState<Record<string, string>>({});

  const comboKey = useMemo(
    () => getCombinationKey(filterValues, filterSchema),
    [filterValues, filterSchema]
  );

  const summaryChips = useMemo(
    () => formatCombinationSummary(filterValues, filterSchema),
    [filterValues, filterSchema]
  );

  const groupIdSet = useMemo(() => new Set(groups.map((g) => g.id)), [groups]);
  const validConditionIds = useMemo(
    () => new Set(allConditions.filter((c) => groupIdSet.has(c.phase)).map((c) => c.id)),
    [allConditions, groupIdSet]
  );

  const assignedIdSet = useMemo(() => {
    const raw = rules[comboKey]?.conditionIds ?? [];
    return new Set(raw.filter((id) => validConditionIds.has(id)));
  }, [rules, comboKey, validConditionIds]);

  const configuredCombos = useMemo(() => {
    return Object.values(rules)
      .map((rule) => ({
        ...rule,
        validCount: rule.conditionIds.filter((id) => validConditionIds.has(id)).length,
        label: formatCombinationLabel(rule.filterValues, filterSchema),
      }))
      .filter((r) => r.validCount > 0)
      .sort((a, b) => a.label.localeCompare(b.label, 'cs'));
  }, [rules, validConditionIds, filterSchema]);

  const assignedConditions = useMemo(() => {
    return allConditions
      .filter((c) => groupIdSet.has(c.phase) && assignedIdSet.has(c.id))
      .sort((a, b) => a.order - b.order);
  }, [allConditions, groupIdSet, assignedIdSet]);

  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);
  const completedCount = useMemo(
    () => assignedConditions.filter((c) => checkedSet.has(c.id)).length,
    [assignedConditions, checkedSet]
  );
  const totalCount = assignedConditions.length;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const filteredChecklistItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assignedConditions.filter((item) => {
      const isDone = checkedSet.has(item.id);
      if (statusFilter === 'TODO' && isDone) return false;
      if (statusFilter === 'DONE' && !isDone) return false;
      if (!q) return true;
      const note = (itemNotes[item.id] || '').toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        note.includes(q)
      );
    });
  }, [assignedConditions, checkedSet, statusFilter, searchQuery, itemNotes]);

  const filteredAssignConditions = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    return allConditions
      .filter((c) => {
        if (!groupIdSet.has(c.phase)) return false;
        if (!q) return true;
        return (
          c.title.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.order - b.order);
  }, [allConditions, groupIdSet, assignSearch]);

  const handleToggleAssignCondition = (condId: string) => {
    const next = new Set(assignedIdSet);
    if (next.has(condId)) next.delete(condId);
    else next.add(condId);
    void onSaveCombinationConditions(comboKey, filterValues, Array.from(next));
  };

  const handleToggleAssignGroup = (groupId: PhaseId) => {
    const inGroup = allConditions.filter((c) => c.phase === groupId).map((c) => c.id);
    if (inGroup.length === 0) return;
    const allSelected = inGroup.every((id) => assignedIdSet.has(id));
    const next = new Set(assignedIdSet);
    if (allSelected) {
      inGroup.forEach((id) => next.delete(id));
    } else {
      inGroup.forEach((id) => next.add(id));
    }
    void onSaveCombinationConditions(comboKey, filterValues, Array.from(next));
  };

  const handleSelectAllAssign = () => {
    const allIds = allConditions.filter((c) => groupIdSet.has(c.phase)).map((c) => c.id);
    void onSaveCombinationConditions(comboKey, filterValues, allIds);
  };

  const handleClearAllAssign = () => {
    void onSaveCombinationConditions(comboKey, filterValues, []);
  };

  const handleCopyFromCombo = (sourceKey: string) => {
    if (!sourceKey) return;
    const src = rules[sourceKey];
    if (!src) return;
    const validIds = src.conditionIds.filter((id) => validConditionIds.has(id));
    void onSaveCombinationConditions(comboKey, filterValues, validIds);
    setCopySourceKey('');
  };

  const handleQuickAddAndAssign = async (groupId: PhaseId) => {
    const title = (quickAddByGroup[groupId] || '').trim();
    if (!title) return;
    const inPhase = allConditions.filter((c) => c.phase === groupId);
    const groupIdx = Math.max(
      0,
      groups.findIndex((g) => g.id === groupId)
    );
    const nextOrder =
      inPhase.length === 0
        ? groupIdx * 1000 + 10
        : Math.min(Math.max(...inPhase.map((c) => c.order)) + 10, 100000);

    const newCond: ConditionItem = {
      id: makeUniqueId('cond'),
      title,
      description: '',
      phase: groupId,
      order: nextOrder,
      createdBy: 'admin',
      updatedAtIso: new Date().toISOString(),
    };
    await onQuickCreateCondition(newCond);
    const nextAssigned = Array.from(new Set([...assignedIdSet, newCond.id]));
    await onSaveCombinationConditions(comboKey, filterValues, nextAssigned);
    setQuickAddByGroup((prev) => ({ ...prev, [groupId]: '' }));
  };

  const startEditingNote = (item: ConditionItem) => {
    setEditingNoteId(item.id);
    setNoteDraft(itemNotes[item.id] || '');
  };

  const commitNote = (itemId: string) => {
    onSaveItemNote(itemId, noteDraft.trim());
    setEditingNoteId(null);
  };

  // ============================================================================
  // Render: Admin Assignment Mode ("Přiřadit podmínky pro tento filtr")
  // ============================================================================
  if (isAdmin && isAssignMode) {
    return (
      <section aria-label="Přiřazení podmínek k filtru">
        <div className="assign-banner sticky-progress">
          <div className="assign-banner-top">
            <div>
              <div className="assign-banner-title">
                <ListChecks size={17} />
                <span>Přiřazení podmínek pro vybraný filtr</span>
              </div>
              <div className="combo-chips-row">
                {summaryChips.length === 0 ? (
                  <span className="combo-chip">Vše (bez filtru)</span>
                ) : (
                  summaryChips.map((chip) => (
                    <span key={chip.paramId} className="combo-chip">
                      <span className="combo-chip-key">{chip.paramLabel}:</span>{' '}
                      <strong>{chip.optionLabels.join(', ')}</strong>
                    </span>
                  ))
                )}
              </div>
            </div>

            <button
              id="btn-finish-assign"
              type="button"
              className="btn btn-accent btn-sm"
              onClick={() => onSetAssignMode(false)}
            >
              <Check size={14} />
              Hotovo
            </button>
          </div>

          <div className="assign-banner-controls">
            <span className="assign-counter">
              Zaškrtnuto <strong>{assignedIdSet.size}</strong> z{' '}
              <strong>{validConditionIds.size}</strong> podmínek
            </span>

            <div className="assign-quick-actions">
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={handleSelectAllAssign}
                disabled={validConditionIds.size === 0}
              >
                Vybrat vše
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={handleClearAllAssign}
                disabled={assignedIdSet.size === 0}
              >
                Zrušit vše
              </button>

              {configuredCombos.filter((c) => c.comboKey !== comboKey).length > 0 && (
                <div className="copy-combo-wrap">
                  <Copy size={12} className="copy-combo-icon" />
                  <select
                    className="select-input copy-combo-select"
                    value={copySourceKey}
                    onChange={(e) => handleCopyFromCombo(e.target.value)}
                    aria-label="Zkopírovat výběr z jiné kombinace"
                  >
                    <option value="">Zkopírovat z jiné kombinace…</option>
                    {configuredCombos
                      .filter((c) => c.comboKey !== comboKey)
                      .map((c) => (
                        <option key={c.comboKey} value={c.comboKey}>
                          {c.label} ({c.validCount})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                className={`btn btn-xs ${showSavedCombos ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setShowSavedCombos((prev) => !prev)}
              >
                <Layers size={12} />
                Uložené kombinace ({configuredCombos.length})
              </button>
            </div>
          </div>

          {showSavedCombos && (
            <div className="saved-combos-drawer">
              {configuredCombos.length === 0 ? (
                <p className="field-hint" style={{ margin: 0 }}>
                  Zatím není nastavena žádná kombinace filtrů.
                </p>
              ) : (
                <div className="saved-combos-list">
                  {configuredCombos.map((c) => {
                    const isCurrent = c.comboKey === comboKey;
                    return (
                      <button
                        key={c.comboKey}
                        type="button"
                        className={`saved-combo-item ${isCurrent ? 'active' : ''}`}
                        onClick={() => onApplyFilterCombination(c.filterValues)}
                      >
                        <span className="saved-combo-label">{c.label}</span>
                        <span className="saved-combo-count">{c.validCount} pod.</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="search-wrap" style={{ marginTop: '0.65rem' }}>
            <Search size={14} className="search-icon" />
            <input
              type="search"
              className="search-input"
              value={assignSearch}
              onChange={(e) => setAssignSearch(e.target.value)}
              placeholder="Filtrovat seznam podmínek…"
            />
          </div>
        </div>

        {validConditionIds.size === 0 ? (
          <div className="surface-card empty-state" style={{ padding: '2.5rem 1.5rem' }}>
            <p>V seznamu zatím nejsou žádné podmínky.</p>
            <button
              type="button"
              className="btn btn-accent btn-sm"
              onClick={onOpenConditionsTab}
            >
              <Plus size={14} />
              Přejít do seznamu podmínek
            </button>
          </div>
        ) : (
          <div className="phase-stack">
            {groups.map((group) => {
              const groupItems = filteredAssignConditions.filter((c) => c.phase === group.id);
              if (assignSearch.trim() && groupItems.length === 0) return null;

              const allGroupIds = allConditions
                .filter((c) => c.phase === group.id)
                .map((c) => c.id);
              const selectedInGroup = allGroupIds.filter((id) => assignedIdSet.has(id)).length;
              const allInGroupSelected =
                allGroupIds.length > 0 && selectedInGroup === allGroupIds.length;
              const isCollapsed = Boolean(collapsedPhases[group.id]);

              return (
                <div key={group.id} className="surface-card phase-card">
                  <div className="phase-header">
                    <button
                      type="button"
                      className="phase-toggle"
                      onClick={() => onTogglePhase(group.id)}
                      aria-expanded={!isCollapsed}
                    >
                      {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                      <span className="phase-title">{group.title}</span>
                      <span className="phase-count">
                        {selectedInGroup}/{allGroupIds.length}
                      </span>
                    </button>

                    {allGroupIds.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => handleToggleAssignGroup(group.id)}
                      >
                        {allInGroupSelected ? 'Zrušit skupinu' : 'Vybrat skupinu'}
                      </button>
                    )}
                  </div>

                  {!isCollapsed && (
                    <div className="assign-list">
                      {groupItems.map((item) => {
                        const isAssigned = assignedIdSet.has(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className={`assign-row ${isAssigned ? 'assigned' : ''}`}
                            onClick={() => handleToggleAssignCondition(item.id)}
                            aria-pressed={isAssigned}
                          >
                            <span
                              className={`assign-checkbox ${isAssigned ? 'checked' : ''}`}
                              aria-hidden="true"
                            >
                              {isAssigned && <Check size={13} strokeWidth={3} />}
                            </span>
                            <span className="assign-row-text">
                              <span className="assign-row-title">{item.title}</span>
                              {item.description && (
                                <span className="assign-row-desc">{item.description}</span>
                              )}
                            </span>
                          </button>
                        );
                      })}

                      <form
                        className="quick-add-condition-row"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleQuickAddAndAssign(group.id);
                        }}
                      >
                        <input
                          type="text"
                          className="text-input quick-add-input"
                          value={quickAddByGroup[group.id] ?? ''}
                          onChange={(e) =>
                            setQuickAddByGroup((prev) => ({
                              ...prev,
                              [group.id]: e.target.value,
                            }))
                          }
                          placeholder="+ Přidat novou podmínku a rovnou zaškrtnout (Enter)…"
                          maxLength={300}
                        />
                        <button
                          type="submit"
                          className="btn btn-secondary btn-sm"
                          disabled={!(quickAddByGroup[group.id] || '').trim()}
                        >
                          <Plus size={14} />
                          Přidat
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  // ============================================================================
  // Render: Normal Checklist Mode
  // ============================================================================
  return (
    <section aria-label="Checklist podmínek">
      <div className="summary-banner sticky-progress">
        <div className="summary-top-row">
          <div className="combo-chips-row">
            {summaryChips.length === 0 ? (
              <span className="combo-chip">Vše (bez filtru)</span>
            ) : (
              summaryChips.map((chip) => (
                <span key={chip.paramId} className="combo-chip">
                  <span className="combo-chip-key">{chip.paramLabel}:</span>{' '}
                  <strong>{chip.optionLabels.join(', ')}</strong>
                </span>
              ))
            )}
          </div>

          {isAdmin && (
            <button
              id="btn-enter-assign-mode"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onSetAssignMode(true)}
            >
              <ListChecks size={14} />
              Přiřadit podmínky
            </button>
          )}
        </div>

        <div className="progress-section" style={{ marginTop: '0.6rem' }}>
          <div className="progress-header">
            <span className="progress-label">
              Splněno <strong>{completedCount}</strong> z <strong>{totalCount}</strong> podmínek
            </span>
            <span className="progress-pct">{progressPct}%</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </div>

        <div className="toolbar-row">
          <div className="search-wrap" style={{ flex: 1 }}>
            <Search size={14} className="search-icon" />
            <input
              type="search"
              className="search-input"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Hledat v podmínkách…"
            />
          </div>

          <div className="status-pills" role="group" aria-label="Filtr stavu">
            {(['ALL', 'TODO', 'DONE'] as ChecklistStatusFilter[]).map((st) => (
              <button
                key={st}
                type="button"
                className={`status-pill ${statusFilter === st ? 'active' : ''}`}
                onClick={() => onStatusFilterChange(st)}
              >
                {st === 'ALL' ? 'Vše' : st === 'TODO' ? 'Zbývá' : 'Hotovo'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {totalCount === 0 ? (
        <div className="surface-card empty-state" style={{ padding: '3rem 1.5rem' }}>
          <Sparkles size={26} style={{ color: 'var(--ink-3)', marginBottom: '0.5rem' }} />
          <p style={{ fontWeight: 500, color: 'var(--ink)', marginBottom: '0.25rem' }}>
            Pro tuto kombinaci filtrů zatím nejsou přiřazené žádné podmínky.
          </p>
          <p className="field-hint" style={{ marginBottom: '1rem' }}>
            {isAdmin
              ? 'Klikněte níže a zaškrtněte podmínky ze seznamu, které platí pro tuto kombinaci.'
              : 'Vyberte jinou kombinaci parametrů v levém panelu.'}
          </p>
          {isAdmin && (
            <div className="row" style={{ gap: '0.5rem', justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-accent btn-sm"
                onClick={() => onSetAssignMode(true)}
              >
                <ListChecks size={14} />
                Přiřadit podmínky pro tento filtr
              </button>
              {validConditionIds.size === 0 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={onOpenConditionsTab}
                >
                  <Plus size={14} />
                  Přidat podmínky do seznamu
                </button>
              )}
            </div>
          )}
        </div>
      ) : filteredChecklistItems.length === 0 ? (
        <div className="surface-card empty-state" style={{ padding: '2.5rem 1.5rem' }}>
          <CheckSquare size={24} style={{ color: 'var(--ink-3)', marginBottom: '0.4rem' }} />
          <p>Žádná podmínka neodpovídá hledání nebo zvolenému stavu.</p>
        </div>
      ) : (
        <div className="phase-stack">
          {groups.map((group) => {
            const itemsInGroup = filteredChecklistItems.filter((c) => c.phase === group.id);
            if (itemsInGroup.length === 0) return null;
            const doneInGroup = itemsInGroup.filter((c) => checkedSet.has(c.id)).length;
            const isCollapsed = Boolean(collapsedPhases[group.id]);

            return (
              <div key={group.id} className="surface-card phase-card">
                <div className="phase-header">
                  <button
                    type="button"
                    className="phase-toggle"
                    onClick={() => onTogglePhase(group.id)}
                    aria-expanded={!isCollapsed}
                  >
                    {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                    <span className="phase-title">{group.title}</span>
                    <span className="phase-count">
                      {doneInGroup}/{itemsInGroup.length}
                    </span>
                  </button>
                </div>

                {!isCollapsed && (
                  <div className="checklist-items">
                    {itemsInGroup.map((item) => {
                      const done = checkedSet.has(item.id);
                      const note = (itemNotes[item.id] || '').trim();
                      const isEditingThisNote = editingNoteId === item.id;

                      return (
                        <div key={item.id} className={`check-item ${done ? 'done' : ''}`}>
                          <button
                            type="button"
                            className={`check-box ${done ? 'checked' : ''}`}
                            onClick={() => onToggleCheck(item.id)}
                            aria-pressed={done}
                            aria-label={`Označit „${item.title}“`}
                          >
                            {done && <Check size={13} strokeWidth={3} />}
                          </button>

                          <div className="check-content">
                            <div
                              className="check-title"
                              onClick={() => onToggleCheck(item.id)}
                              style={{ cursor: 'pointer' }}
                            >
                              {item.title}
                            </div>

                            {item.description && (
                              <div className="check-desc">{item.description}</div>
                            )}

                            {note && !isEditingThisNote && (
                              <div
                                className="item-note-pill"
                                onClick={() => startEditingNote(item)}
                                title="Kliknutím upravíte poznámku"
                              >
                                {note}
                              </div>
                            )}

                            {isEditingThisNote && (
                              <div className="note-editor-inline">
                                <input
                                  type="text"
                                  className="text-input"
                                  value={noteDraft}
                                  onChange={(e) => setNoteDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      commitNote(item.id);
                                    } else if (e.key === 'Escape') {
                                      setEditingNoteId(null);
                                    }
                                  }}
                                  placeholder="Vlastní poznámka…"
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  className="btn btn-accent btn-xs"
                                  onClick={() => commitNote(item.id)}
                                >
                                  Uložit
                                </button>
                                <button
                                  type="button"
                                  className="icon-btn sm"
                                  onClick={() => setEditingNoteId(null)}
                                  aria-label="Zrušit"
                                >
                                  <X size={13} />
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="check-actions">
                            <button
                              type="button"
                              className={`icon-btn sm ${note ? 'has-note' : ''}`}
                              onClick={() => startEditingNote(item)}
                              title={note ? 'Upravit poznámku' : 'Přidat poznámku'}
                              aria-label="Poznámka"
                            >
                              <MessageSquare size={14} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
