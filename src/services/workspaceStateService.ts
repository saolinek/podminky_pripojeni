import { type FilterValues, migrateLegacyRpList } from '../types';

export type ChecklistStatusFilter = 'ALL' | 'TODO' | 'DONE';

export interface ContactChecklistViewState {
  searchQuery: string;
  statusFilter: ChecklistStatusFilter;
  collapsedPhases: Record<string, boolean>;
}

export interface PersistedWorkspaceState {
  filterValuesByContact: Record<string, FilterValues>;
  checkedIdsByContact: Record<string, string[]>;
  itemNotesByContact: Record<string, Record<string, string>>;
  checklistViewByContact: Record<string, ContactChecklistViewState>;
}

export const LS_WORKSPACE_STATE_KEY = 'cez_pripojeni_workspace_state_v1';

export const DEFAULT_CHECKLIST_VIEW_STATE: ContactChecklistViewState = {
  searchQuery: '',
  statusFilter: 'ALL',
  collapsedPhases: {},
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeFilterValuesByContact(raw: unknown): Record<string, FilterValues> {
  const out: Record<string, FilterValues> = {};
  if (!isRecord(raw)) return out;
  for (const [contactId, fvRaw] of Object.entries(raw)) {
    if (!isRecord(fvRaw)) continue;
    const fv: FilterValues = {};
    for (const [paramId, optIds] of Object.entries(fvRaw)) {
      if (Array.isArray(optIds)) {
        const cleaned = optIds.filter((v): v is string => typeof v === 'string');
        fv[paramId] = paramId === 'rp' ? migrateLegacyRpList(cleaned) : cleaned;
      }
    }
    out[contactId] = fv;
  }
  return out;
}

function sanitizeCheckedIdsByContact(raw: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!isRecord(raw)) return out;
  for (const [contactId, ids] of Object.entries(raw)) {
    if (Array.isArray(ids)) {
      out[contactId] = Array.from(
        new Set(ids.filter((v): v is string => typeof v === 'string' && v.length > 0))
      );
    }
  }
  return out;
}

function sanitizeItemNotesByContact(raw: unknown): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  if (!isRecord(raw)) return out;
  for (const [contactId, notesRaw] of Object.entries(raw)) {
    if (!isRecord(notesRaw)) continue;
    const notes: Record<string, string> = {};
    for (const [itemId, noteVal] of Object.entries(notesRaw)) {
      if (typeof noteVal === 'string' && noteVal.length > 0) {
        notes[itemId] = noteVal;
      }
    }
    out[contactId] = notes;
  }
  return out;
}

function sanitizeChecklistViewByContact(raw: unknown): Record<string, ContactChecklistViewState> {
  const out: Record<string, ContactChecklistViewState> = {};
  if (!isRecord(raw)) return out;
  for (const [contactId, viewRaw] of Object.entries(raw)) {
    if (!isRecord(viewRaw)) continue;
    const searchQuery = typeof viewRaw.searchQuery === 'string' ? viewRaw.searchQuery : '';
    const statusFilter: ChecklistStatusFilter =
      viewRaw.statusFilter === 'TODO' || viewRaw.statusFilter === 'DONE'
        ? viewRaw.statusFilter
        : 'ALL';
    const collapsedPhases: Record<string, boolean> = {};
    if (isRecord(viewRaw.collapsedPhases)) {
      for (const [phaseId, collapsed] of Object.entries(viewRaw.collapsedPhases)) {
        if (collapsed === true) {
          collapsedPhases[phaseId] = true;
        }
      }
    }
    out[contactId] = { searchQuery, statusFilter, collapsedPhases };
  }
  return out;
}

export function loadWorkspaceState(): PersistedWorkspaceState {
  const empty: PersistedWorkspaceState = {
    filterValuesByContact: {},
    checkedIdsByContact: {},
    itemNotesByContact: {},
    checklistViewByContact: {},
  };
  try {
    const raw = localStorage.getItem(LS_WORKSPACE_STATE_KEY);
    if (!raw) return empty;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return empty;
    return {
      filterValuesByContact: sanitizeFilterValuesByContact(parsed.filterValuesByContact),
      checkedIdsByContact: sanitizeCheckedIdsByContact(parsed.checkedIdsByContact),
      itemNotesByContact: sanitizeItemNotesByContact(parsed.itemNotesByContact),
      checklistViewByContact: sanitizeChecklistViewByContact(parsed.checklistViewByContact),
    };
  } catch {
    return empty;
  }
}

export function saveWorkspaceState(state: PersistedWorkspaceState): void {
  try {
    localStorage.setItem(LS_WORKSPACE_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors (e.g. private browsing or quota limits)
  }
}
