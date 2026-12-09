import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Edit3,
  MessageSquare,
  Search,
} from 'lucide-react';
import {
  type ChecklistItemTemplate,
  type FilterParamDefinition,
  type FilterValues,
  formatConditionTitle,
  getItemVariants,
  matchesFilterConfig,
  type MergedChecklistItem,
  mergeDuplicateChecklistItems,
  type PhaseGroup,
  type PhaseId,
} from '../types';
import type { ChecklistStatusFilter } from '../services/workspaceStateService';

interface ChecklistViewProps {
  filterSchema: FilterParamDefinition[];
  filterValues: FilterValues;
  groups: PhaseGroup[];
  allItems: ChecklistItemTemplate[];
  checkedIds: string[];
  itemNotes: Record<string, string>;
  searchQuery: string;
  statusFilter: ChecklistStatusFilter;
  collapsedPhases: Record<string, boolean>;
  isAdmin: boolean;
  onToggleCheck: (itemIds: string | string[]) => void;
  onSaveItemNote: (itemIds: string | string[], note: string) => void;
  onSearchQueryChange: (query: string) => void;
  onStatusFilterChange: (status: ChecklistStatusFilter) => void;
  onTogglePhase: (phaseId: PhaseId) => void;
  onEditTemplateItem: (item: ChecklistItemTemplate) => void;
}

export const ChecklistView: React.FC<ChecklistViewProps> = ({
  filterSchema,
  filterValues,
  groups,
  allItems,
  checkedIds,
  itemNotes,
  searchQuery,
  statusFilter,
  collapsedPhases,
  isAdmin,
  onToggleCheck,
  onSaveItemNote,
  onSearchQueryChange,
  onStatusFilterChange,
  onTogglePhase,
  onEditTemplateItem,
}) => {
  const [editingNoteKey, setEditingNoteKey] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [openEditMenuKey, setOpenEditMenuKey] = useState<string | null>(null);
  const editMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openEditMenuKey) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (editMenuRef.current && !editMenuRef.current.contains(e.target as Node)) {
        setOpenEditMenuKey(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenEditMenuKey(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openEditMenuKey]);

  const groupIdSet = useMemo(() => new Set(groups.map((g) => g.id)), [groups]);

  const matchingItems = useMemo(() => {
    const rawMatching = allItems
      .filter(
        (item) =>
          groupIdSet.has(item.phase) && matchesFilterConfig(item, filterValues, filterSchema)
      )
      .sort((a, b) => a.order - b.order);
    return mergeDuplicateChecklistItems(rawMatching);
  }, [allItems, filterValues, filterSchema, groupIdSet]);

  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);

  const isItemChecked = (item: MergedChecklistItem): boolean =>
    item.sourceIds.every((id) => checkedSet.has(id));

  const getMergedNote = (item: MergedChecklistItem): string => {
    const seen = new Set<string>();
    const notes: string[] = [];
    for (const id of item.sourceIds) {
      const note = (itemNotes[id] || '').trim();
      if (note && !seen.has(note)) {
        seen.add(note);
        notes.push(note);
      }
    }
    return notes.join(' · ');
  };

  const completedCount = useMemo(() => {
    return matchingItems.filter((i) => i.sourceIds.every((id) => checkedSet.has(id))).length;
  }, [matchingItems, checkedSet]);

  const totalCount = matchingItems.length;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return matchingItems.filter((item) => {
      const isDone = item.sourceIds.every((id) => checkedSet.has(id));
      if (statusFilter === 'TODO' && isDone) return false;
      if (statusFilter === 'DONE' && !isDone) return false;
      if (!q) return true;
      const mergedNote = item.sourceIds
        .map((id) => itemNotes[id] || '')
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return item.displayTitle.toLowerCase().includes(q) || mergedNote.includes(q);
    });
  }, [matchingItems, checkedSet, statusFilter, searchQuery, itemNotes]);

  const startEditingNote = (item: MergedChecklistItem) => {
    setEditingNoteKey(item.key);
    setNoteDraft(getMergedNote(item));
  };

  const commitNote = (item: MergedChecklistItem) => {
    onSaveItemNote(item.sourceIds, noteDraft.trim());
    setEditingNoteKey(null);
  };

  return (
    <section aria-label="Checklist připojení">
      <div className="summary-banner sticky-progress">
        <div className="progress-section">
          <div
            className="progress-track"
            role="progressbar"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`progress-fill ${progressPct === 100 && totalCount > 0 ? 'complete' : ''}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span className="progress-fraction">
            {completedCount}/{totalCount} · {progressPct} %
          </span>
        </div>
      </div>

      <div className="checklist-toolbar">
        <div className="search-box">
          <Search size={15} />
          <input
            id="input-search-checklist"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Hledat…"
          />
        </div>

        <div className="filter-pills" role="tablist" aria-label="Filtr">
          <button
            id="filter-btn-all"
            type="button"
            className={`filter-pill ${statusFilter === 'ALL' ? 'active' : ''}`}
            onClick={() => onStatusFilterChange('ALL')}
          >
            Vše <span className="count">{matchingItems.length}</span>
          </button>
          <button
            id="filter-btn-todo"
            type="button"
            className={`filter-pill ${statusFilter === 'TODO' ? 'active' : ''}`}
            onClick={() => onStatusFilterChange('TODO')}
          >
            Zbývá <span className="count">{matchingItems.length - completedCount}</span>
          </button>
          <button
            id="filter-btn-done"
            type="button"
            className={`filter-pill ${statusFilter === 'DONE' ? 'active' : ''}`}
            onClick={() => onStatusFilterChange('DONE')}
          >
            Hotovo <span className="count">{completedCount}</span>
          </button>
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="surface-card empty-state">
          <p>Nic nenalezeno.</p>
        </div>
      ) : (
        <div className="phases-stack">
          {groups.map((phase, groupIdx) => {
            const phaseItems = filteredItems.filter((i) => i.phase === phase.id);
            if (phaseItems.length === 0) return null;

            const allPhaseMatching = matchingItems.filter((i) => i.phase === phase.id);
            const doneInPhase = allPhaseMatching.filter((i) => isItemChecked(i)).length;
            const phaseAllDone =
              allPhaseMatching.length > 0 && doneInPhase === allPhaseMatching.length;
            const isCollapsed = Boolean(collapsedPhases[phase.id]);

            return (
              <div key={phase.id} className="phase-block">
                <button
                  id={`phase-toggle-${phase.id}`}
                  type="button"
                  className={`phase-header ${isCollapsed ? 'collapsed' : ''}`}
                  onClick={() => onTogglePhase(phase.id)}
                >
                  <div className="phase-header-left">
                    <span className={`phase-step-num ${phaseAllDone ? 'done' : ''}`}>
                      {phaseAllDone ? <Check size={13} strokeWidth={3} /> : groupIdx + 1}
                    </span>
                    <h3 className="phase-title">{phase.title}</h3>
                  </div>
                  <div className="phase-header-right">
                    <span className={`phase-count-pill ${phaseAllDone ? 'done' : ''}`}>
                      {doneInPhase}/{allPhaseMatching.length}
                    </span>
                    {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                  </div>
                </button>

                {!isCollapsed && (
                  <div className="items-list">
                    {phaseItems.map((item) => {
                      const isChecked = isItemChecked(item);
                      const savedNote = getMergedNote(item);
                      const isEditingThisNote = editingNoteKey === item.key;
                      const isEditMenuOpen = openEditMenuKey === item.key;

                      return (
                        <div
                          key={item.key}
                          className={`checklist-row ${isChecked ? 'is-checked' : ''}`}
                        >
                          <button
                            id={`chk-item-${item.key}`}
                            type="button"
                            role="checkbox"
                            aria-checked={isChecked}
                            aria-label={item.displayTitle}
                            className={`custom-checkbox ${isChecked ? 'checked' : ''}`}
                            onClick={() => onToggleCheck(item.sourceIds)}
                          >
                            {isChecked && <Check size={13} strokeWidth={3} />}
                          </button>

                          <div className="item-content">
                            <div className="item-top-line">
                              <span
                                className="item-title"
                                onClick={() => onToggleCheck(item.sourceIds)}
                              >
                                {item.title}
                                {item.variants.length > 0 && (
                                  <span className="item-variant">
                                    {' '}
                                    ({item.variants.join(' + ')})
                                  </span>
                                )}
                              </span>

                              <div
                                className={`item-actions no-print ${isEditMenuOpen ? 'always-visible' : ''}`}
                              >
                                <button
                                  id={`note-btn-${item.key}`}
                                  type="button"
                                  className="icon-btn sm"
                                  onClick={() => startEditingNote(item)}
                                  title={savedNote ? 'Upravit poznámku' : 'Poznámka'}
                                  aria-label={savedNote ? 'Upravit poznámku' : 'Přidat poznámku'}
                                >
                                  <MessageSquare size={14} />
                                </button>
                                {isAdmin && (
                                  <div
                                    className="merged-edit-wrap"
                                    ref={isEditMenuOpen ? editMenuRef : undefined}
                                  >
                                    <button
                                      id={`edit-db-item-${item.key}`}
                                      type="button"
                                      className="icon-btn sm"
                                      onClick={() => {
                                        if (item.sourceItems.length === 1) {
                                          onEditTemplateItem(item.primaryItem);
                                        } else {
                                          setOpenEditMenuKey((prev) =>
                                            prev === item.key ? null : item.key
                                          );
                                        }
                                      }}
                                      title={
                                        item.sourceItems.length > 1
                                          ? 'Upravit sloučenou podmínku'
                                          : 'Upravit podmínku'
                                      }
                                      aria-label="Upravit podmínku"
                                      aria-expanded={
                                        item.sourceItems.length > 1 ? isEditMenuOpen : undefined
                                      }
                                    >
                                      <Edit3 size={14} />
                                    </button>
                                    {isEditMenuOpen && item.sourceItems.length > 1 && (
                                      <div className="merged-edit-menu" role="menu">
                                        <div className="merged-edit-menu-head">
                                          Sloučené podmínky ({item.sourceItems.length})
                                        </div>
                                        {item.sourceItems.map((src, idx) => {
                                          const srcVariants = getItemVariants(src);
                                          return (
                                            <button
                                              key={src.id}
                                              type="button"
                                              role="menuitem"
                                              className="merged-edit-menu-item"
                                              onClick={() => {
                                                setOpenEditMenuKey(null);
                                                onEditTemplateItem(src);
                                              }}
                                            >
                                              <span>
                                                {srcVariants.length > 0
                                                  ? formatConditionTitle(src.title, srcVariants)
                                                  : `${src.title} (#${idx + 1})`}
                                              </span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            {isEditingThisNote ? (
                              <div className="item-note-box no-print">
                                <input
                                  id={`note-input-${item.key}`}
                                  type="text"
                                  value={noteDraft}
                                  onChange={(e) => setNoteDraft(e.target.value)}
                                  placeholder="Poznámka…"
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitNote(item);
                                    if (e.key === 'Escape') setEditingNoteKey(null);
                                  }}
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => commitNote(item)}
                                >
                                  Uložit
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => setEditingNoteKey(null)}
                                >
                                  Zrušit
                                </button>
                              </div>
                            ) : (
                              savedNote && (
                                <div
                                  className="item-note-saved"
                                  onClick={() => startEditingNote(item)}
                                  title="Kliknutím upravíte poznámku"
                                >
                                  {savedNote}
                                </div>
                              )
                            )}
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
