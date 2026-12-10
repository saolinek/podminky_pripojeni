import appCss from '../index.css?raw';
import type {
  CombinationRulesMap,
  ConditionItem,
  FilterParamDefinition,
  FilterValues,
  PhaseGroup,
} from '../types';

export interface ExportContactHtmlParams {
  contactId?: string;
  contactName: string;
  filterSchema: FilterParamDefinition[];
  groups: PhaseGroup[];
  conditions: ConditionItem[];
  rules: CombinationRulesMap;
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
    conditions: [...params.conditions].sort((a, b) => a.order - b.order),
    rules: params.rules,
    initialFilterValues: params.initialFilterValues,
    defaultFilterValues: params.defaultFilterValues,
    initialCheckedIds: params.initialCheckedIds,
    initialItemNotes: params.initialItemNotes,
    initialStatusFilter:
      params.initialStatusFilter === 'TODO' || params.initialStatusFilter === 'DONE'
        ? params.initialStatusFilter
        : 'ALL',
    initialSearchQuery:
      typeof params.initialSearchQuery === 'string' ? params.initialSearchQuery : '',
    initialCollapsedPhases: params.initialCollapsedPhases || {},
    theme: safeTheme,
  };

  return `<!DOCTYPE html>
<html lang="cs" data-theme="${safeTheme}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Podmínky připojení – ${escapeHtml(safeName)}</title>
  <style>${cleanCss}</style>
</head>
<body>
  <div class="app-shell">
    <header class="app-header">
      <div class="header-inner">
        <div class="brand-group">
          <span class="brand-mark" aria-hidden="true">⚡</span>
          <h1 class="brand-heading">Podmínky připojení · ${escapeHtml(safeName)}</h1>
        </div>
        <button id="btn-theme" type="button" class="theme-toggle-btn">Přepnout režim</button>
      </div>
    </header>
    <main class="main-container">
      <div class="workspace-grid">
        <aside id="export-config" class="surface-card config-sticky"></aside>
        <section id="export-checklist"></section>
      </div>
    </main>
  </div>

  <script id="export-data" type="application/json">${safeJsonForScript(exportPayload)}</script>
  <script>
  (function () {
    const DATA = JSON.parse(document.getElementById('export-data').textContent);
    const STORAGE_KEY = 'podminky_export_' + DATA.contactId;

    let state = {
      filterValues: DATA.initialFilterValues || {},
      checkedIds: DATA.initialCheckedIds || [],
      itemNotes: DATA.initialItemNotes || {},
      statusFilter: DATA.initialStatusFilter || 'ALL',
      searchQuery: DATA.initialSearchQuery || '',
      collapsedPhases: DATA.initialCollapsedPhases || {},
    };

    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        state = Object.assign(state, saved);
      }
    } catch {}

    function persist() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
    }

    function esc(s) {
      return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }

    function isParamVisible(param, values, schema, visited) {
      if (!param.showWhen) return true;
      visited = visited || new Set();
      const pid = param.showWhen.paramId;
      if (!pid || pid === param.id || visited.has(param.id)) return true;
      const parent = schema.find(p => p.id === pid);
      if (!parent) return true;
      const nextV = new Set(visited);
      nextV.add(param.id);
      if (!isParamVisible(parent, values, schema, nextV)) return false;
      const pVals = values[pid] || [];
      const opts = param.showWhen.optionIds || [];
      if (opts.length === 0) return pVals.length > 0;
      return opts.some(id => pVals.includes(id));
    }

    function normalizeValues(values, schema) {
      let working = {};
      schema.forEach(p => { working[p.id] = Array.isArray(values[p.id]) ? [...values[p.id]] : []; });
      for (let pass = 0; pass <= schema.length; pass++) {
        let changed = false;
        const next = {};
        schema.forEach(p => {
          const valid = new Set(p.options.map(o => o.id));
          if (!isParamVisible(p, working, schema)) {
            next[p.id] = [];
          } else {
            const cur = (working[p.id] || []).filter(id => valid.has(id));
            if (p.selectionMode === 'single') {
              const def = (p.defaultValue || []).find(id => valid.has(id)) || (p.options[0] && p.options[0].id);
              next[p.id] = cur.length > 0 ? [cur[0]] : (def ? [def] : []);
            } else {
              next[p.id] = Array.from(new Set(cur));
            }
          }
          if (JSON.stringify(working[p.id]) !== JSON.stringify(next[p.id])) changed = true;
        });
        working = next;
        if (!changed) break;
      }
      return working;
    }

    function getComboKey(values, schema) {
      const norm = normalizeValues(values, schema);
      const parts = [];
      [...schema].sort((a,b) => a.id.localeCompare(b.id)).forEach(p => {
        if (!isParamVisible(p, norm, schema)) return;
        const sel = [...(norm[p.id] || [])].sort();
        if (sel.length > 0) parts.push(p.id + '=' + sel.join(','));
      });
      return parts.length > 0 ? parts.join('|') : '__ALL__';
    }

    function render() {
      state.filterValues = normalizeValues(state.filterValues, DATA.filterSchema);
      const comboKey = getComboKey(state.filterValues, DATA.filterSchema);
      const rule = DATA.rules[comboKey];
      const assignedSet = new Set(rule ? rule.conditionIds : []);
      const checkedSet = new Set(state.checkedIds);
      const visibleParams = DATA.filterSchema.filter(p => isParamVisible(p, state.filterValues, DATA.filterSchema));

      // Render left configurator
      const cfgEl = document.getElementById('export-config');
      cfgEl.innerHTML =
        '<div class="card-header"><div class="config-header-title-wrap"><h2 class="card-title">Parametry zdroje</h2><span class="config-contact-subtitle">' + esc(DATA.contactName) + '</span></div></div>' +
        '<div class="card-body">' +
        visibleParams.map(p => {
          const sel = state.filterValues[p.id] || [];
          const gridCls = p.selectionMode === 'multi' ? 'multi-choice-grid' : (p.options.length === 2 ? 'segmented-2' : 'segmented-grid-2');
          return '<div class="field-group"><span class="field-label">' + esc(p.label) + '</span><div class="' + gridCls + '">' +
            p.options.map(o => '<button type="button" data-param="' + esc(p.id) + '" data-opt="' + esc(o.id) + '" class="choice-btn ' + (sel.includes(o.id) ? 'selected' : '') + '">' + esc(o.label) + '</button>').join('') +
            '</div></div>';
        }).join('') +
        '</div>';

      cfgEl.querySelectorAll('button[data-param]').forEach(btn => {
        btn.addEventListener('click', () => {
          const pid = btn.getAttribute('data-param');
          const oid = btn.getAttribute('data-opt');
          const p = DATA.filterSchema.find(x => x.id === pid);
          if (!p) return;
          if (p.selectionMode === 'single') {
            state.filterValues[pid] = [oid];
          } else {
            const cur = state.filterValues[pid] || [];
            state.filterValues[pid] = cur.includes(oid) ? cur.filter(x => x !== oid) : [...cur, oid];
          }
          persist();
          render();
        });
      });

      // Render right checklist
      const assigned = DATA.conditions.filter(c => assignedSet.has(c.id));
      const doneCount = assigned.filter(c => checkedSet.has(c.id)).length;
      const pct = assigned.length > 0 ? Math.round((doneCount / assigned.length) * 100) : 0;

      const listEl = document.getElementById('export-checklist');
      const groupsHtml = DATA.groups.map(g => {
        const inG = assigned.filter(c => c.phase === g.id);
        if (inG.length === 0) return '';
        return '<div class="surface-card phase-card"><div class="phase-header"><span class="phase-title">' + esc(g.title) + '</span><span class="phase-count">' + inG.filter(c => checkedSet.has(c.id)).length + '/' + inG.length + '</span></div>' +
          '<div class="checklist-items">' +
          inG.map(c => {
            const done = checkedSet.has(c.id);
            return '<div class="check-item ' + (done ? 'done' : '') + '">' +
              '<button type="button" data-check="' + esc(c.id) + '" class="check-box ' + (done ? 'checked' : '') + '">' + (done ? '✓' : '') + '</button>' +
              '<div class="check-content"><div class="check-title">' + esc(c.title) + '</div>' + (c.description ? '<div class="check-desc">' + esc(c.description) + '</div>' : '') + '</div>' +
              '</div>';
          }).join('') +
          '</div></div>';
      }).join('');

      listEl.innerHTML =
        '<div class="summary-banner sticky-progress"><div class="progress-section"><div class="progress-header"><span class="progress-label">Splněno <strong>' + doneCount + '</strong> z <strong>' + assigned.length + '</strong> podmínek</span><span class="progress-pct">' + pct + '%</span></div><div class="progress-track"><div class="progress-fill" style="width:' + pct + '%"></div></div></div></div>' +
        (assigned.length === 0 ? '<div class="surface-card empty-state" style="padding:2.5rem"><p>Pro tuto kombinaci filtrů nejsou přiřazené žádné podmínky.</p></div>' : '<div class="phase-stack">' + groupsHtml + '</div>');

      listEl.querySelectorAll('button[data-check]').forEach(btn => {
        btn.addEventListener('click', () => {
          const cid = btn.getAttribute('data-check');
          state.checkedIds = checkedSet.has(cid)
            ? state.checkedIds.filter(x => x !== cid)
            : [...state.checkedIds, cid];
          persist();
          render();
        });
      });
    }

    document.getElementById('btn-theme').addEventListener('click', () => {
      const cur = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = cur;
    });

    render();
  })();
  </script>
</body>
</html>`;
}

export function downloadStandaloneContactHtml(params: ExportContactHtmlParams): string {
  const html = generateStandaloneContactHtml(params);
  const filename = buildContactExportFilename(params.contactName);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
