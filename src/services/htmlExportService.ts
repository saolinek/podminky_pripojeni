import appCss from '../index.css?raw';
import {
  type ChecklistItemTemplate,
  type FilterParamDefinition,
  type FilterValues,
  getItemFilterValues,
  getItemVariants,
  LEGACY_VYROBNA_OPTION_IDS,
  type PhaseGroup,
} from '../types';

export interface ExportContactHtmlParams {
  contactId?: string;
  contactName: string;
  filterSchema: FilterParamDefinition[];
  groups: PhaseGroup[];
  items: ChecklistItemTemplate[];
  initialFilterValues: FilterValues;
  defaultFilterValues: FilterValues;
  initialCheckedIds: string[];
  initialItemNotes: Record<string, string>;
  initialStatusFilter?: 'ALL' | 'TODO' | 'DONE';
  initialSearchQuery?: string;
  initialCollapsedPhases?: Record<string, boolean>;
  theme: 'light' | 'dark';
}

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function buildContactExportFilename(contactName: string): string {
  const slug = contactName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `podminky-${slug || 'kontakt'}.html`;
}

export function generateStandaloneContactHtml(params: ExportContactHtmlParams): string {
  const safeTheme = params.theme === 'dark' ? 'dark' : 'light';
  const safeName = params.contactName.trim() || 'Kontakt';
  const cleanCss = appCss.replace(/<\/style>/gi, '<\\/style>');

  const exportPayload = {
    contactId: params.contactId || safeName,
    contactName: safeName,
    filterSchema: params.filterSchema,
    groups: params.groups,
    items: [...params.items]
      .sort((a, b) => a.order - b.order)
      .map((item) => ({
        id: item.id,
        title: item.title,
        variant: (item.variant || '').trim(),
        variants: getItemVariants(item),
        phase: item.phase,
        order: item.order,
        filterValues: getItemFilterValues(item),
      })),
    initialFilterValues: params.initialFilterValues,
    defaultFilterValues: params.defaultFilterValues,
    initialCheckedIds: params.initialCheckedIds,
    initialItemNotes: params.initialItemNotes,
    initialStatusFilter:
      params.initialStatusFilter === 'TODO' || params.initialStatusFilter === 'DONE'
        ? params.initialStatusFilter
        : 'ALL',
    initialSearchQuery: typeof params.initialSearchQuery === 'string' ? params.initialSearchQuery : '',
    initialCollapsedPhases: params.initialCollapsedPhases || {},
    theme: safeTheme,
    legacyVyrobnaIds: [...LEGACY_VYROBNA_OPTION_IDS],
  };

  const standaloneCss = `
.config-sticky {
  top: 1.25rem;
}
.summary-banner.sticky-progress {
  top: 1rem;
}
.export-header-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}
.export-contact-subtitle {
  margin: -0.25rem 0 1rem;
  padding: 0.45rem 0.7rem;
  border-radius: var(--r-md);
  background: var(--subtle);
  color: var(--ink-2);
  font-size: 0.8rem;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 0.45rem;
}
.export-contact-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
  flex-shrink: 0;
}
.multi-choice-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.35rem;
}
.multi-choice-grid .choice-btn {
  text-align: center;
}
.multi-choice-grid .choice-btn.selected {
  border-color: var(--accent);
  background: var(--accent);
  color: #ffffff;
  box-shadow: var(--shadow-sm);
}
.multi-choice-grid .choice-btn.selected:hover {
  background: var(--accent-hover);
  color: #ffffff;
}
.multi-choice-grid .choice-btn-wide {
  grid-column: 1 / -1;
}
`;

  const clientScript = `
(function () {
  'use strict';

  var PAYLOAD = ${safeJsonForScript(exportPayload)};
  var KGJ_IDS = ['KGJ_SYNCHRONNI', 'KGJ_KOMBINACE', 'KGJ_NESYNCHRONNI'];
  var LEGACY_VYROBNA_SET = {};
  for (var li = 0; li < PAYLOAD.legacyVyrobnaIds.length; li++) {
    LEGACY_VYROBNA_SET[PAYLOAD.legacyVyrobnaIds[li]] = true;
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function hasFullLegacyVyrobnaOptions(param) {
    if (!param || param.specialWidget !== 'vyrobna_composite' || param.selectionMode !== 'multi') {
      return false;
    }
    var ids = {};
    for (var i = 0; i < param.options.length; i++) {
      ids[param.options[i].id] = true;
    }
    for (var j = 0; j < PAYLOAD.legacyVyrobnaIds.length; j++) {
      if (!ids[PAYLOAD.legacyVyrobnaIds[j]]) return false;
    }
    return true;
  }

  function normalizeVyrobnaCompositeSelection(types) {
    var map = {};
    var order = [];
    for (var i = 0; i < types.length; i++) {
      var id = types[i];
      if (!map[id]) {
        map[id] = true;
        order.push(id);
      }
    }
    var hasFve = !!map['FVE'];
    var hasZue = !!map['ZUE'];
    var hasKgj = !!(map['KGJ_SYNCHRONNI'] || map['KGJ_KOMBINACE'] || map['KGJ_NESYNCHRONNI']);

    if (hasFve && hasZue) {
      if (!map['FVE_ZUE_SPOLECNY'] && !map['FVE_ZUE_SAMOSTATNE']) {
        map['FVE_ZUE_SPOLECNY'] = true;
        order.push('FVE_ZUE_SPOLECNY');
      } else if (map['FVE_ZUE_SPOLECNY'] && map['FVE_ZUE_SAMOSTATNE']) {
        delete map['FVE_ZUE_SAMOSTATNE'];
      }
    } else {
      delete map['FVE_ZUE_SPOLECNY'];
      delete map['FVE_ZUE_SAMOSTATNE'];
    }

    if (hasKgj) {
      if (map['KGJ_NESYNCHRONNI']) {
        delete map['KGJ_SYNCHRONNI'];
        delete map['KGJ_KOMBINACE'];
      } else if (hasFve || hasZue) {
        if (!map['KGJ_KOMBINACE']) {
          map['KGJ_KOMBINACE'] = true;
          order.push('KGJ_KOMBINACE');
        }
        delete map['KGJ_SYNCHRONNI'];
      } else {
        if (!map['KGJ_SYNCHRONNI']) {
          map['KGJ_SYNCHRONNI'] = true;
          order.push('KGJ_SYNCHRONNI');
        }
        delete map['KGJ_KOMBINACE'];
      }
    }

    var out = [];
    for (var k = 0; k < order.length; k++) {
      if (map[order[k]]) {
        out.push(order[k]);
        delete map[order[k]];
      }
    }
    return out;
  }

  function findParam(schema, id) {
    for (var i = 0; i < schema.length; i++) {
      if (schema[i].id === id) return schema[i];
    }
    return null;
  }

  function isParamVisible(param, values, schema, visited) {
    if (!param.showWhen) return true;
    var parentId = param.showWhen.paramId;
    var vis = visited || {};
    if (!parentId || parentId === param.id || vis[param.id]) return true;
    var parent = findParam(schema, parentId);
    if (!parent) return true;

    var nextVis = {};
    for (var k in vis) {
      if (Object.prototype.hasOwnProperty.call(vis, k)) nextVis[k] = true;
    }
    nextVis[param.id] = true;

    if (!isParamVisible(parent, values, schema, nextVis)) return false;

    var parentValues = values[parentId] || [];
    var targetOpts = param.showWhen.optionIds || [];
    var mode = param.showWhen.mode;

    if (mode === 'any') {
      return parentValues.length > 0;
    }
    if (mode === 'includes_any') {
      if (targetOpts.length === 0) return false;
      for (var i = 0; i < targetOpts.length; i++) {
        if (parentValues.indexOf(targetOpts[i]) !== -1) return true;
      }
      return false;
    }
    if (mode === 'includes_all') {
      if (targetOpts.length === 0) return false;
      for (var j = 0; j < targetOpts.length; j++) {
        if (parentValues.indexOf(targetOpts[j]) === -1) return false;
      }
      return true;
    }
    return true;
  }

  function arraysEqual(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  function normalizeFilterValues(values, schema) {
    var working = {};
    for (var i = 0; i < schema.length; i++) {
      var p = schema[i];
      working[p.id] = Array.isArray(values[p.id]) ? values[p.id].slice() : [];
    }

    var maxPasses = Math.max(1, schema.length + 1);
    for (var pass = 0; pass < maxPasses; pass++) {
      var changed = false;
      var next = {};

      for (var j = 0; j < schema.length; j++) {
        var param = schema[j];
        var validMap = {};
        for (var o = 0; o < param.options.length; o++) {
          validMap[param.options[o].id] = true;
        }
        var visible = isParamVisible(param, working, schema);
        var normalized;

        if (!visible) {
          normalized = [];
        } else {
          var filteredCurrent = [];
          var seen = {};
          var curList = working[param.id] || [];
          for (var c = 0; c < curList.length; c++) {
            var oid = curList[c];
            if (validMap[oid] && !seen[oid]) {
              seen[oid] = true;
              filteredCurrent.push(oid);
            }
          }

          if (param.selectionMode === 'single') {
            if (param.options.length === 0) {
              normalized = [];
            } else if (filteredCurrent.length > 0) {
              normalized = [filteredCurrent[0]];
            } else {
              var validDef = null;
              var defs = param.defaultValue || [];
              for (var d = 0; d < defs.length; d++) {
                if (validMap[defs[d]]) {
                  validDef = defs[d];
                  break;
                }
              }
              normalized = [validDef || param.options[0].id];
            }
          } else if (hasFullLegacyVyrobnaOptions(param)) {
            var comp = normalizeVyrobnaCompositeSelection(filteredCurrent);
            normalized = [];
            for (var x = 0; x < comp.length; x++) {
              if (validMap[comp[x]]) normalized.push(comp[x]);
            }
          } else {
            normalized = filteredCurrent;
          }
        }

        if (!arraysEqual(working[param.id] || [], normalized)) {
          changed = true;
        }
        next[param.id] = normalized;
      }

      working = next;
      if (!changed) break;
    }

    return working;
  }

  function someMatch(allowed, selected) {
    for (var i = 0; i < allowed.length; i++) {
      if (selected.indexOf(allowed[i]) !== -1) return true;
    }
    return false;
  }

  function getEffectiveVyrobnaMatchIds(selected) {
    var seed = selected.slice();
    var hasFve = seed.indexOf('FVE') !== -1;
    var hasZue = seed.indexOf('ZUE') !== -1;
    var hasFveZueSub =
      seed.indexOf('FVE_ZUE_SPOLECNY') !== -1 || seed.indexOf('FVE_ZUE_SAMOSTATNE') !== -1;
    if (!hasFve && !hasZue && hasFveZueSub) {
      seed.push('FVE', 'ZUE');
    }
    var normalized = normalizeVyrobnaCompositeSelection(seed);
    if (
      normalized.indexOf('FVE_ZUE_SPOLECNY') !== -1 ||
      normalized.indexOf('FVE_ZUE_SAMOSTATNE') !== -1
    ) {
      return normalized.filter(function (id) {
        return id !== 'FVE' && id !== 'ZUE';
      });
    }
    return normalized;
  }

  function dependsOnParam(candidate, targetParamId, schema, visited) {
    if (!candidate || !candidate.showWhen) return false;
    var parentId = candidate.showWhen.paramId;
    var vis = visited || {};
    if (!parentId || parentId === candidate.id || vis[candidate.id]) return false;
    if (parentId === targetParamId) return true;
    var parent = findParam(schema, parentId);
    if (!parent) return false;
    var nextVis = {};
    for (var k in vis) {
      if (Object.prototype.hasOwnProperty.call(vis, k)) nextVis[k] = true;
    }
    nextVis[candidate.id] = true;
    return dependsOnParam(parent, targetParamId, schema, nextVis);
  }

  function hasNonEmptyDependentItemFilter(paramId, itemFv, schema) {
    for (var i = 0; i < schema.length; i++) {
      var candidate = schema[i];
      if (candidate.id === paramId) continue;
      if (!dependsOnParam(candidate, paramId, schema)) continue;
      var validChildMap = {};
      for (var o = 0; o < candidate.options.length; o++) {
        validChildMap[candidate.options[o].id] = true;
      }
      var rawChild = itemFv[candidate.id] || [];
      for (var c = 0; c < rawChild.length; c++) {
        if (validChildMap[rawChild[c]]) return true;
      }
    }
    return false;
  }

  function matchesFilterConfig(item, values, schema) {
    var itemFv = item.filterValues || {};
    for (var i = 0; i < schema.length; i++) {
      var param = schema[i];
      var validMap = {};
      for (var o = 0; o < param.options.length; o++) {
        validMap[param.options[o].id] = true;
      }
      var visible = isParamVisible(param, values, schema);
      var rawSelected = visible
        ? (values[param.id] || []).filter(function (id) { return !!validMap[id]; })
        : [];
      var selected = hasFullLegacyVyrobnaOptions(param)
        ? getEffectiveVyrobnaMatchIds(rawSelected).filter(function (id) { return !!validMap[id]; })
        : rawSelected;
      var itemAllowed = (itemFv[param.id] || []).filter(function (id) { return !!validMap[id]; });

      if (param.emptyItemBehavior === 'none') {
        if (itemAllowed.length === 0) {
          var impliedNonEmpty = hasNonEmptyDependentItemFilter(param.id, itemFv, schema);
          if (impliedNonEmpty) {
            if (selected.length === 0) return false;
          } else if (selected.length > 0) {
            return false;
          }
        } else if (!someMatch(itemAllowed, selected)) {
          return false;
        }
      } else {
        if (itemAllowed.length > 0) {
          if (selected.length === 0 || !someMatch(itemAllowed, selected)) {
            return false;
          }
        }
      }
    }
    return true;
  }

  var STORAGE_KEY = (function () {
    var pathPart = '';
    try {
      pathPart = String(window.location.pathname || '').toLowerCase();
    } catch (e) {
      pathPart = '';
    }
    var idPart = String(PAYLOAD.contactId || PAYLOAD.contactName || 'kontakt');
    return 'cez_pripojeni_export_state_v1::' + idPart + '::' + pathPart;
  })();

  function loadSavedState() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function saveState() {
    try {
      var checkedIds = [];
      for (var k in state.checkedMap) {
        if (Object.prototype.hasOwnProperty.call(state.checkedMap, k) && state.checkedMap[k]) {
          checkedIds.push(k);
        }
      }
      var collapsed = {};
      for (var pk in state.collapsedPhases) {
        if (Object.prototype.hasOwnProperty.call(state.collapsedPhases, pk) && state.collapsedPhases[pk]) {
          collapsed[pk] = true;
        }
      }
      var payloadToSave = {
        theme: state.theme,
        filterValues: state.filterValues,
        checkedIds: checkedIds,
        itemNotes: state.itemNotes,
        searchQuery: state.searchQuery,
        statusFilter: state.statusFilter,
        collapsedPhases: collapsed
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payloadToSave));
    } catch (e) {
      // Ignore storage errors (e.g. restricted file:// storage or private browsing)
    }
  }

  var state = {
    theme: PAYLOAD.theme === 'dark' ? 'dark' : 'light',
    filterValues: normalizeFilterValues(PAYLOAD.initialFilterValues || {}, PAYLOAD.filterSchema || []),
    checkedMap: {},
    itemNotes: {},
    searchQuery: typeof PAYLOAD.initialSearchQuery === 'string' ? PAYLOAD.initialSearchQuery : '',
    statusFilter:
      PAYLOAD.initialStatusFilter === 'TODO' || PAYLOAD.initialStatusFilter === 'DONE'
        ? PAYLOAD.initialStatusFilter
        : 'ALL',
    collapsedPhases: {},
    editingNoteId: null,
    noteDraft: ''
  };

  var initChecked = PAYLOAD.initialCheckedIds || [];
  for (var ci = 0; ci < initChecked.length; ci++) {
    state.checkedMap[initChecked[ci]] = true;
  }
  var initNotes = PAYLOAD.initialItemNotes || {};
  for (var nk in initNotes) {
    if (Object.prototype.hasOwnProperty.call(initNotes, nk) && initNotes[nk]) {
      state.itemNotes[nk] = String(initNotes[nk]);
    }
  }
  var initCollapsed = PAYLOAD.initialCollapsedPhases || {};
  for (var cp in initCollapsed) {
    if (Object.prototype.hasOwnProperty.call(initCollapsed, cp) && initCollapsed[cp]) {
      state.collapsedPhases[cp] = true;
    }
  }

  var saved = loadSavedState();
  if (saved) {
    if (saved.theme === 'dark' || saved.theme === 'light') {
      state.theme = saved.theme;
    }
    if (saved.filterValues && typeof saved.filterValues === 'object' && !Array.isArray(saved.filterValues)) {
      state.filterValues = normalizeFilterValues(saved.filterValues, PAYLOAD.filterSchema || []);
    }
    if (Array.isArray(saved.checkedIds)) {
      state.checkedMap = {};
      for (var sci = 0; sci < saved.checkedIds.length; sci++) {
        if (typeof saved.checkedIds[sci] === 'string' && saved.checkedIds[sci]) {
          state.checkedMap[saved.checkedIds[sci]] = true;
        }
      }
    }
    if (saved.itemNotes && typeof saved.itemNotes === 'object' && !Array.isArray(saved.itemNotes)) {
      state.itemNotes = {};
      for (var snk in saved.itemNotes) {
        if (Object.prototype.hasOwnProperty.call(saved.itemNotes, snk) && typeof saved.itemNotes[snk] === 'string' && saved.itemNotes[snk]) {
          state.itemNotes[snk] = saved.itemNotes[snk];
        }
      }
    }
    if (typeof saved.searchQuery === 'string') {
      state.searchQuery = saved.searchQuery;
    }
    if (saved.statusFilter === 'ALL' || saved.statusFilter === 'TODO' || saved.statusFilter === 'DONE') {
      state.statusFilter = saved.statusFilter;
    }
    if (saved.collapsedPhases && typeof saved.collapsedPhases === 'object' && !Array.isArray(saved.collapsedPhases)) {
      state.collapsedPhases = {};
      for (var scp in saved.collapsedPhases) {
        if (Object.prototype.hasOwnProperty.call(saved.collapsedPhases, scp) && saved.collapsedPhases[scp] === true) {
          state.collapsedPhases[scp] = true;
        }
      }
    }
  }

  var ICONS = {
    rotate: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>',
    sun: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>',
    moon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>',
    check: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    chevDown: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    chevRight: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
    note: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>'
  };

  function getOptionLabel(param, optId, fallback) {
    for (var i = 0; i < param.options.length; i++) {
      if (param.options[i].id === optId) return param.options[i].label;
    }
    return fallback;
  }

  function renderParamControl(param) {
    var selected = state.filterValues[param.id] || [];
    if (hasFullLegacyVyrobnaOptions(param)) {
      var hasFve = selected.indexOf('FVE') !== -1;
      var hasZue = selected.indexOf('ZUE') !== -1;
      var hasFveAndZue = hasFve && hasZue;
      var hasKgj = selected.indexOf('KGJ_SYNCHRONNI') !== -1 ||
        selected.indexOf('KGJ_KOMBINACE') !== -1 ||
        selected.indexOf('KGJ_NESYNCHRONNI') !== -1;
      var kgjCombined = hasKgj && (hasFve || hasZue);
      var kgjPrimaryType = kgjCombined ? 'KGJ_KOMBINACE' : 'KGJ_SYNCHRONNI';
      var kgjPrimaryLabel = kgjCombined ? 'Kombinace' : 'Synchronní';

      var extraOpts = [];
      for (var i = 0; i < param.options.length; i++) {
        if (!LEGACY_VYROBNA_SET[param.options[i].id]) {
          extraOpts.push(param.options[i]);
        }
      }

      var html = '<span class="field-label">' + esc(param.label) + '</span>';
      html += '<div class="vyrobna-type-list">';
      html += '<button type="button" class="choice-btn ' + (hasFve ? 'selected' : '') + '" aria-pressed="' + hasFve + '" data-action="vyrobna-main" data-param-id="' + esc(param.id) + '" data-choice="FVE">' + esc(getOptionLabel(param, 'FVE', 'FVE')) + '</button>';
      html += '<button type="button" class="choice-btn ' + (hasZue ? 'selected' : '') + '" aria-pressed="' + hasZue + '" data-action="vyrobna-main" data-param-id="' + esc(param.id) + '" data-choice="ZUE">' + esc(getOptionLabel(param, 'ZUE', 'ZUE')) + '</button>';
      html += '<button type="button" class="choice-btn ' + (hasKgj ? 'selected' : '') + '" aria-pressed="' + hasKgj + '" data-action="vyrobna-main" data-param-id="' + esc(param.id) + '" data-choice="KGJ">KGJ / bioplyn / diesel</button>';
      for (var e = 0; e < extraOpts.length; e++) {
        var eo = extraOpts[e];
        var eoActive = selected.indexOf(eo.id) !== -1;
        html += '<button type="button" class="choice-btn ' + (eoActive ? 'selected' : '') + '" aria-pressed="' + eoActive + '" data-action="multi-opt" data-param-id="' + esc(param.id) + '" data-opt-id="' + esc(eo.id) + '" title="' + esc(eo.hint || '') + '">' + esc(eo.label) + '</button>';
      }
      html += '</div>';

      if (hasFveAndZue) {
        var spolSel = selected.indexOf('FVE_ZUE_SPOLECNY') !== -1;
        var samoSel = selected.indexOf('FVE_ZUE_SAMOSTATNE') !== -1;
        html += '<div class="vyrobna-subtype-wrap">';
        html += '<span class="field-label">Zapojení FVE + ZUE</span>';
        html += '<div class="segmented-2">';
        html += '<button type="button" class="choice-btn ' + (spolSel ? 'selected' : '') + '" data-action="vyrobna-fve-zue" data-param-id="' + esc(param.id) + '" data-opt-id="FVE_ZUE_SPOLECNY">Společný střídač</button>';
        html += '<button type="button" class="choice-btn ' + (samoSel ? 'selected' : '') + '" data-action="vyrobna-fve-zue" data-param-id="' + esc(param.id) + '" data-opt-id="FVE_ZUE_SAMOSTATNE">Samostatně</button>';
        html += '</div></div>';
      }

      if (hasKgj) {
        var kgjPrimSel = selected.indexOf(kgjPrimaryType) !== -1;
        var kgjNesSel = selected.indexOf('KGJ_NESYNCHRONNI') !== -1;
        html += '<div class="vyrobna-subtype-wrap">';
        html += '<span class="field-label">Typ generátoru</span>';
        html += '<div class="segmented-2">';
        html += '<button type="button" class="choice-btn ' + (kgjPrimSel ? 'selected' : '') + '" data-action="vyrobna-kgj" data-param-id="' + esc(param.id) + '" data-opt-id="' + esc(kgjPrimaryType) + '">' + esc(kgjPrimaryLabel) + '</button>';
        html += '<button type="button" class="choice-btn ' + (kgjNesSel ? 'selected' : '') + '" data-action="vyrobna-kgj" data-param-id="' + esc(param.id) + '" data-opt-id="KGJ_NESYNCHRONNI">Nesynchronní</button>';
        html += '</div></div>';
      }

      return html;
    }

    if (param.selectionMode === 'single') {
      var gridClass = param.options.length === 3 ? 'choice-grid-3' : param.options.length === 2 ? 'segmented-2' : 'segmented-grid-2';
      var out = '<span class="field-label">' + esc(param.label) + '</span>';
      out += '<div class="' + gridClass + '">';
      for (var s = 0; s < param.options.length; s++) {
        var opt = param.options[s];
        var isSel = selected.indexOf(opt.id) !== -1;
        out += '<button type="button" class="choice-btn ' + (isSel ? 'selected' : '') + '" title="' + esc(opt.hint || '') + '" data-action="single-opt" data-param-id="' + esc(param.id) + '" data-opt-id="' + esc(opt.id) + '">' + esc(opt.label) + '</button>';
      }
      out += '</div>';
      return out;
    }

    var multiOut = '<span class="field-label">' + esc(param.label) + '</span>';
    multiOut += '<div class="multi-choice-grid">';
    for (var m = 0; m < param.options.length; m++) {
      var mopt = param.options[m];
      var mSel = selected.indexOf(mopt.id) !== -1;
      var wideClass = param.options.length % 2 === 1 && m === param.options.length - 1 ? ' choice-btn-wide' : '';
      multiOut += '<button type="button" class="choice-btn' + wideClass + ' ' + (mSel ? 'selected' : '') + '" aria-pressed="' + mSel + '" title="' + esc(mopt.hint || '') + '" data-action="multi-opt" data-param-id="' + esc(param.id) + '" data-opt-id="' + esc(mopt.id) + '">' + esc(mopt.label) + '</button>';
    }
    multiOut += '</div>';
    return multiOut;
  }

  function renderThemeButton() {
    var btn = document.getElementById('export-theme-btn');
    if (!btn) return;
    var isDark = state.theme === 'dark';
    btn.innerHTML = isDark ? ICONS.sun : ICONS.moon;
    btn.setAttribute('aria-pressed', String(isDark));
    btn.title = isDark ? 'Přepnout na světlý režim' : 'Přepnout na tmavý režim';
    document.documentElement.dataset.theme = state.theme;
  }

  function renderConfig() {
    var body = document.getElementById('export-config-body');
    if (!body) return;

    var schema = PAYLOAD.filterSchema || [];
    var visibleParams = [];
    for (var i = 0; i < schema.length; i++) {
      if (isParamVisible(schema[i], state.filterValues, schema)) {
        visibleParams.push(schema[i]);
      }
    }

    var html = '<div class="export-contact-subtitle"><span class="export-contact-dot"></span><span>' + esc(PAYLOAD.contactName) + '</span></div>';

    if (visibleParams.length === 0) {
      html += '<p class="field-hint">Pro tento kontakt nejsou nastaveny žádné filtry.</p>';
      body.innerHTML = html;
      return;
    }

    var blocks = [];
    for (var v = 0; v < visibleParams.length; v++) {
      var p = visibleParams[v];
      var sec = (p.sectionTitle || '').trim();
      var prevBlock = blocks.length > 0 ? blocks[blocks.length - 1] : null;
      if (sec && prevBlock && prevBlock.sectionTitle === sec) {
        prevBlock.params.push(p);
      } else {
        blocks.push({ sectionTitle: sec, params: [p] });
      }
    }

    for (var b = 0; b < blocks.length; b++) {
      var block = blocks[b];
      if (block.sectionTitle) {
        html += '<div class="field-group">';
        html += '<span class="field-label">' + esc(block.sectionTitle) + '</span>';
        html += '<div class="vyrobna-subpanel">';
        for (var bp = 0; bp < block.params.length; bp++) {
          if (bp > 0) html += '<div class="vyrobna-subtype-wrap">';
          html += renderParamControl(block.params[bp]);
          if (bp > 0) html += '</div>';
        }
        html += '</div></div>';
      } else {
        html += '<div class="field-group">' + renderParamControl(block.params[0]) + '</div>';
      }
    }

    body.innerHTML = html;
  }

  function normalizeConditionTitleKey(title) {
    return String(title || '').trim().replace(/\\s+/g, ' ').toLowerCase();
  }

  function formatConditionTitle(title, variants) {
    var cleanTitle = String(title || '').trim();
    var cleanVariants = [];
    for (var i = 0; i < variants.length; i++) {
      var v = String(variants[i] || '').trim();
      if (v) cleanVariants.push(v);
    }
    if (cleanVariants.length === 0) return cleanTitle;
    return cleanTitle + ' (' + cleanVariants.join(' + ') + ')';
  }

  function getItemVariants(item) {
    var rawList = Array.isArray(item.variants)
      ? item.variants
      : item.variant
        ? [item.variant]
        : [];
    var out = [];
    var seen = {};
    for (var i = 0; i < rawList.length; i++) {
      var clean = String(rawList[i] || '').trim();
      if (!clean) continue;
      var k = clean.replace(/\\s+/g, ' ').toLowerCase();
      if (!seen[k]) {
        seen[k] = true;
        out.push(clean);
      }
    }
    return out;
  }

  function mergeDuplicateChecklistItems(items) {
    var merged = [];
    var byGroupAndTitle = {};
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var titleKey = normalizeConditionTitleKey(item.title);
      var mapKey = item.phase + '::' + titleKey;
      var itemVariants = getItemVariants(item);
      var existing = titleKey ? byGroupAndTitle[mapKey] : null;
      if (!existing) {
        var variants = itemVariants.slice();
        var entry = {
          key: item.id,
          sourceIds: [item.id],
          phase: item.phase,
          order: item.order,
          title: String(item.title || '').trim(),
          variants: variants,
          displayTitle: formatConditionTitle(item.title, variants)
        };
        merged.push(entry);
        if (titleKey) {
          byGroupAndTitle[mapKey] = entry;
        }
      } else {
        existing.sourceIds.push(item.id);
        var changed = false;
        for (var vi = 0; vi < itemVariants.length; vi++) {
          var itemVariant = itemVariants[vi];
          var vKey = itemVariant.replace(/\\s+/g, ' ').toLowerCase();
          var already = false;
          for (var j = 0; j < existing.variants.length; j++) {
            if (existing.variants[j].replace(/\\s+/g, ' ').toLowerCase() === vKey) {
              already = true;
              break;
            }
          }
          if (!already) {
            existing.variants.push(itemVariant);
            changed = true;
          }
        }
        if (changed) {
          existing.displayTitle = formatConditionTitle(existing.title, existing.variants);
        }
      }
    }
    return merged;
  }

  function isMergedChecked(sourceIds) {
    if (!sourceIds || sourceIds.length === 0) return false;
    for (var i = 0; i < sourceIds.length; i++) {
      if (!state.checkedMap[sourceIds[i]]) return false;
    }
    return true;
  }

  function getMergedNote(sourceIds) {
    var seen = {};
    var notes = [];
    for (var i = 0; i < sourceIds.length; i++) {
      var n = String(state.itemNotes[sourceIds[i]] || '').trim();
      if (n && !seen[n]) {
        seen[n] = true;
        notes.push(n);
      }
    }
    return notes.join(' · ');
  }

  function parseSourceIds(raw) {
    if (!raw) return [];
    var parts = String(raw).split(',');
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      if (parts[i]) out.push(parts[i]);
    }
    return out;
  }

  function renderChecklist() {
    var schema = PAYLOAD.filterSchema || [];
    var groups = PAYLOAD.groups || [];
    var groupSet = {};
    for (var g = 0; g < groups.length; g++) {
      groupSet[groups[g].id] = true;
    }

    var rawMatching = [];
    for (var i = 0; i < PAYLOAD.items.length; i++) {
      var item = PAYLOAD.items[i];
      if (groupSet[item.phase] && matchesFilterConfig(item, state.filterValues, schema)) {
        rawMatching.push(item);
      }
    }
    var matching = mergeDuplicateChecklistItems(rawMatching);

    var completedCount = 0;
    for (var m = 0; m < matching.length; m++) {
      if (isMergedChecked(matching[m].sourceIds)) completedCount++;
    }
    var totalCount = matching.length;
    var pct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    var progressEl = document.getElementById('export-progress-root');
    if (progressEl) {
      progressEl.innerHTML =
        '<div class="progress-track" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100">' +
        '<div class="progress-fill ' + (pct === 100 && totalCount > 0 ? 'complete' : '') + '" style="width:' + pct + '%"></div>' +
        '</div>' +
        '<span class="progress-fraction">' + completedCount + '/' + totalCount + ' · ' + pct + ' %</span>';
    }

    var pillsEl = document.getElementById('export-pills-root');
    if (pillsEl) {
      pillsEl.innerHTML =
        '<button type="button" class="filter-pill ' + (state.statusFilter === 'ALL' ? 'active' : '') + '" data-action="status-filter" data-status="ALL">Vše <span class="count">' + totalCount + '</span></button>' +
        '<button type="button" class="filter-pill ' + (state.statusFilter === 'TODO' ? 'active' : '') + '" data-action="status-filter" data-status="TODO">Zbývá <span class="count">' + (totalCount - completedCount) + '</span></button>' +
        '<button type="button" class="filter-pill ' + (state.statusFilter === 'DONE' ? 'active' : '') + '" data-action="status-filter" data-status="DONE">Hotovo <span class="count">' + completedCount + '</span></button>';
    }

    var q = state.searchQuery.trim().toLowerCase();
    var filtered = [];
    for (var f = 0; f < matching.length; f++) {
      var fi = matching[f];
      var isDone = isMergedChecked(fi.sourceIds);
      if (state.statusFilter === 'TODO' && isDone) continue;
      if (state.statusFilter === 'DONE' && !isDone) continue;
      if (q) {
        var noteTxt = getMergedNote(fi.sourceIds).toLowerCase();
        if (fi.displayTitle.toLowerCase().indexOf(q) === -1 && noteTxt.indexOf(q) === -1) continue;
      }
      filtered.push(fi);
    }

    var phasesEl = document.getElementById('export-phases-root');
    if (!phasesEl) return;

    if (filtered.length === 0) {
      phasesEl.innerHTML = '<div class="surface-card empty-state"><p>Nic nenalezeno.</p></div>';
      return;
    }

    var html = '<div class="phases-stack">';
    for (var gi = 0; gi < groups.length; gi++) {
      var grp = groups[gi];
      var phaseItems = [];
      for (var pi = 0; pi < filtered.length; pi++) {
        if (filtered[pi].phase === grp.id) phaseItems.push(filtered[pi]);
      }
      if (phaseItems.length === 0) continue;

      var allPhaseMatching = [];
      var doneInPhase = 0;
      for (var pm = 0; pm < matching.length; pm++) {
        if (matching[pm].phase === grp.id) {
          allPhaseMatching.push(matching[pm]);
          if (isMergedChecked(matching[pm].sourceIds)) doneInPhase++;
        }
      }
      var phaseAllDone = allPhaseMatching.length > 0 && doneInPhase === allPhaseMatching.length;
      var isCollapsed = !!state.collapsedPhases[grp.id];

      html += '<div class="phase-block">';
      html += '<button type="button" class="phase-header ' + (isCollapsed ? 'collapsed' : '') + '" data-action="toggle-phase" data-phase-id="' + esc(grp.id) + '">';
      html += '<div class="phase-header-left">';
      html += '<span class="phase-step-num ' + (phaseAllDone ? 'done' : '') + '">' + (phaseAllDone ? ICONS.check : (gi + 1)) + '</span>';
      html += '<h3 class="phase-title">' + esc(grp.title) + '</h3>';
      html += '</div>';
      html += '<div class="phase-header-right">';
      html += '<span class="phase-count-pill ' + (phaseAllDone ? 'done' : '') + '">' + doneInPhase + '/' + allPhaseMatching.length + '</span>';
      html += isCollapsed ? ICONS.chevRight : ICONS.chevDown;
      html += '</div></button>';

      if (!isCollapsed) {
        html += '<div class="items-list">';
        for (var ii = 0; ii < phaseItems.length; ii++) {
          var it = phaseItems[ii];
          var idsAttr = esc(it.sourceIds.join(','));
          var checked = isMergedChecked(it.sourceIds);
          var savedNote = getMergedNote(it.sourceIds);
          var isEditingNote = state.editingNoteId === it.key;
          var variantHtml = it.variants.length > 0
            ? '<span class="item-variant"> (' + esc(it.variants.join(' + ')) + ')</span>'
            : '';

          html += '<div class="checklist-row ' + (checked ? 'is-checked' : '') + '">';
          html += '<button type="button" role="checkbox" aria-checked="' + checked + '" aria-label="' + esc(it.displayTitle) + '" class="custom-checkbox ' + (checked ? 'checked' : '') + '" data-action="toggle-check" data-item-id="' + esc(it.key) + '" data-item-ids="' + idsAttr + '">' + (checked ? ICONS.check : '') + '</button>';
          html += '<div class="item-content">';
          html += '<div class="item-top-line">';
          html += '<span class="item-title" data-action="toggle-check" data-item-id="' + esc(it.key) + '" data-item-ids="' + idsAttr + '">' + esc(it.title) + variantHtml + '</span>';
          html += '<div class="item-actions no-print">';
          html += '<button type="button" class="icon-btn sm" data-action="start-note" data-item-id="' + esc(it.key) + '" data-item-ids="' + idsAttr + '" title="' + (savedNote ? 'Upravit poznámku' : 'Poznámka') + '">' + ICONS.note + '</button>';
          html += '</div></div>';

          if (isEditingNote) {
            html += '<div class="item-note-box no-print">';
            html += '<input type="text" id="export-note-input" value="' + esc(state.noteDraft) + '" placeholder="Poznámka…" data-item-id="' + esc(it.key) + '" data-item-ids="' + idsAttr + '" />';
            html += '<button type="button" class="btn btn-primary btn-sm" data-action="save-note" data-item-id="' + esc(it.key) + '" data-item-ids="' + idsAttr + '">Uložit</button>';
            html += '<button type="button" class="btn btn-ghost btn-sm" data-action="cancel-note">Zrušit</button>';
            html += '</div>';
          } else if (savedNote) {
            html += '<div class="item-note-saved" data-action="start-note" data-item-id="' + esc(it.key) + '" data-item-ids="' + idsAttr + '" title="Kliknutím upravíte poznámku">' + esc(savedNote) + '</div>';
          }

          html += '</div></div>';
        }
        html += '</div>';
      }

      html += '</div>';
    }
    html += '</div>';
    phasesEl.innerHTML = html;

    if (state.editingNoteId) {
      var noteInput = document.getElementById('export-note-input');
      if (noteInput) {
        noteInput.focus();
        var valLen = noteInput.value.length;
        noteInput.setSelectionRange(valLen, valLen);
      }
    }
  }

  function updateFilterValues(nextRaw) {
    state.filterValues = normalizeFilterValues(nextRaw, PAYLOAD.filterSchema || []);
    saveState();
    renderConfig();
    renderChecklist();
  }

  document.addEventListener('click', function (e) {
    var target = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
    if (!target) return;
    var action = target.getAttribute('data-action');
    var paramId = target.getAttribute('data-param-id');
    var optId = target.getAttribute('data-opt-id');
    var itemId = target.getAttribute('data-item-id');
    var itemIdsAttr = target.getAttribute('data-item-ids');
    var phaseId = target.getAttribute('data-phase-id');

    if (action === 'toggle-theme') {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      saveState();
      renderThemeButton();
      return;
    }

    if (action === 'reset-config') {
      state.filterValues = normalizeFilterValues(PAYLOAD.defaultFilterValues || {}, PAYLOAD.filterSchema || []);
      state.checkedMap = {};
      state.itemNotes = {};
      state.searchQuery = '';
      state.statusFilter = 'ALL';
      state.collapsedPhases = {};
      state.editingNoteId = null;
      state.noteDraft = '';
      var searchInputEl = document.getElementById('input-search-checklist');
      if (searchInputEl) {
        searchInputEl.value = '';
      }
      saveState();
      renderConfig();
      renderChecklist();
      return;
    }

    if (action === 'single-opt' && paramId && optId) {
      var nextS = Object.assign({}, state.filterValues);
      nextS[paramId] = [optId];
      updateFilterValues(nextS);
      return;
    }

    if (action === 'multi-opt' && paramId && optId) {
      var curM = state.filterValues[paramId] || [];
      var nextM = curM.indexOf(optId) !== -1
        ? curM.filter(function (x) { return x !== optId; })
        : curM.concat([optId]);
      var objM = Object.assign({}, state.filterValues);
      objM[paramId] = nextM;
      updateFilterValues(objM);
      return;
    }

    if (action === 'vyrobna-main' && paramId) {
      var choice = target.getAttribute('data-choice');
      var curV = (state.filterValues[paramId] || []).slice();
      var hasFve = curV.indexOf('FVE') !== -1;
      var hasZue = curV.indexOf('ZUE') !== -1;
      var hasKgj = curV.indexOf('KGJ_SYNCHRONNI') !== -1 ||
        curV.indexOf('KGJ_KOMBINACE') !== -1 ||
        curV.indexOf('KGJ_NESYNCHRONNI') !== -1;
      var nextV = curV.slice();

      if (choice === 'FVE') {
        nextV = hasFve ? nextV.filter(function (x) { return x !== 'FVE'; }) : nextV.concat(['FVE']);
      } else if (choice === 'ZUE') {
        nextV = hasZue ? nextV.filter(function (x) { return x !== 'ZUE'; }) : nextV.concat(['ZUE']);
      } else if (choice === 'KGJ') {
        if (hasKgj) {
          nextV = nextV.filter(function (x) { return KGJ_IDS.indexOf(x) === -1; });
        } else {
          nextV = nextV.concat([hasFve || hasZue ? 'KGJ_KOMBINACE' : 'KGJ_SYNCHRONNI']);
        }
      }
      var objV = Object.assign({}, state.filterValues);
      objV[paramId] = nextV;
      updateFilterValues(objV);
      return;
    }

    if (action === 'vyrobna-fve-zue' && paramId && optId) {
      var curFz = (state.filterValues[paramId] || []).filter(function (x) {
        return x !== 'FVE_ZUE_SPOLECNY' && x !== 'FVE_ZUE_SAMOSTATNE';
      });
      curFz.push(optId);
      var objFz = Object.assign({}, state.filterValues);
      objFz[paramId] = curFz;
      updateFilterValues(objFz);
      return;
    }

    if (action === 'vyrobna-kgj' && paramId && optId) {
      var curK = (state.filterValues[paramId] || []).filter(function (x) {
        return KGJ_IDS.indexOf(x) === -1;
      });
      curK.push(optId);
      var objK = Object.assign({}, state.filterValues);
      objK[paramId] = curK;
      updateFilterValues(objK);
      return;
    }

    if (action === 'status-filter') {
      state.statusFilter = target.getAttribute('data-status') || 'ALL';
      saveState();
      renderChecklist();
      return;
    }

    if (action === 'toggle-phase' && phaseId) {
      state.collapsedPhases[phaseId] = !state.collapsedPhases[phaseId];
      saveState();
      renderChecklist();
      return;
    }

    if (action === 'toggle-check' && itemId) {
      var toggleIds = parseSourceIds(itemIdsAttr);
      if (toggleIds.length === 0) toggleIds = [itemId];
      var allChecked = isMergedChecked(toggleIds);
      for (var ti = 0; ti < toggleIds.length; ti++) {
        if (allChecked) {
          delete state.checkedMap[toggleIds[ti]];
        } else {
          state.checkedMap[toggleIds[ti]] = true;
        }
      }
      saveState();
      renderChecklist();
      return;
    }

    if (action === 'start-note' && itemId) {
      var noteIds = parseSourceIds(itemIdsAttr);
      if (noteIds.length === 0) noteIds = [itemId];
      state.editingNoteId = itemId;
      state.noteDraft = getMergedNote(noteIds);
      renderChecklist();
      return;
    }

    if (action === 'save-note' && itemId) {
      var inp = document.getElementById('export-note-input');
      var saveIds = parseSourceIds((inp && inp.getAttribute('data-item-ids')) || itemIdsAttr);
      if (saveIds.length === 0) saveIds = [itemId];
      var trimmed = (inp ? inp.value : state.noteDraft).trim();
      for (var si = 0; si < saveIds.length; si++) {
        if (trimmed) {
          state.itemNotes[saveIds[si]] = trimmed;
        } else {
          delete state.itemNotes[saveIds[si]];
        }
      }
      state.editingNoteId = null;
      state.noteDraft = '';
      saveState();
      renderChecklist();
      return;
    }

    if (action === 'cancel-note') {
      state.editingNoteId = null;
      state.noteDraft = '';
      renderChecklist();
    }
  });

  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t) return;
    if (t.id === 'input-search-checklist') {
      state.searchQuery = t.value || '';
      saveState();
      renderChecklist();
    } else if (t.id === 'export-note-input') {
      state.noteDraft = t.value || '';
    }
  });

  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (!t || t.id !== 'export-note-input') return;
    var itemId = t.getAttribute('data-item-id');
    var keySaveIds = parseSourceIds(t.getAttribute('data-item-ids'));
    if (keySaveIds.length === 0 && itemId) keySaveIds = [itemId];
    if (e.key === 'Enter' && keySaveIds.length > 0) {
      e.preventDefault();
      var trimmed = (t.value || '').trim();
      for (var ki = 0; ki < keySaveIds.length; ki++) {
        if (trimmed) {
          state.itemNotes[keySaveIds[ki]] = trimmed;
        } else {
          delete state.itemNotes[keySaveIds[ki]];
        }
      }
      state.editingNoteId = null;
      state.noteDraft = '';
      saveState();
      renderChecklist();
    } else if (e.key === 'Escape') {
      state.editingNoteId = null;
      state.noteDraft = '';
      renderChecklist();
    }
  });

  var resetBtn = document.getElementById('btn-reset-configurator');
  if (resetBtn) {
    resetBtn.innerHTML = ICONS.rotate;
  }
  var initialSearchInput = document.getElementById('input-search-checklist');
  if (initialSearchInput && state.searchQuery) {
    initialSearchInput.value = state.searchQuery;
  }
  renderThemeButton();
  renderConfig();
  renderChecklist();
})();
`;

  return `<!doctype html>
<html lang="cs" data-theme="${safeTheme}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(safeName)} · Podmínky připojení</title>
    <style>${cleanCss}
${standaloneCss}</style>
  </head>
  <body>
    <div class="app-shell">
      <main class="main-container">
        <div class="workspace-grid">
          <aside class="surface-card config-sticky" aria-label="Konfigurátor zdroje">
            <div class="card-header">
              <h2 class="card-title">Parametry zdroje</h2>
              <div class="export-header-actions no-print">
                <button
                  id="export-theme-btn"
                  type="button"
                  class="icon-btn"
                  data-action="toggle-theme"
                  aria-label="Přepnout motiv"
                ></button>
                <button
                  id="btn-reset-configurator"
                  type="button"
                  class="icon-btn"
                  data-action="reset-config"
                  title="Obnovit výchozí"
                  aria-label="Obnovit výchozí"
                ></button>
              </div>
            </div>
            <div class="card-body" id="export-config-body"></div>
          </aside>

          <section aria-label="Checklist připojení">
            <div class="summary-banner sticky-progress">
              <div class="progress-section" id="export-progress-root"></div>
            </div>

            <div class="checklist-toolbar">
              <div class="search-box">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                <input
                  id="input-search-checklist"
                  type="search"
                  placeholder="Hledat…"
                />
              </div>
              <div class="filter-pills" id="export-pills-root" role="tablist" aria-label="Filtr"></div>
            </div>

            <div id="export-phases-root"></div>
          </section>
        </div>
      </main>
    </div>
    <script>${clientScript}</script>
  </body>
</html>`;
}

export function downloadStandaloneContactHtml(params: ExportContactHtmlParams): string {
  const html = generateStandaloneContactHtml(params);
  const filename = buildContactExportFilename(params.contactName);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
