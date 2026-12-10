import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  type FilterOption,
  type FilterParamDefinition,
  type FilterSelectionMode,
  type FilterValues,
  type FilterVisibilityCondition,
  hasVisibilityCycle,
  isParamVisible,
  makeUniqueId,
  normalizeFilterValues,
} from '../types';

interface PlantConfiguratorProps {
  contactName: string;
  filterSchema: FilterParamDefinition[];
  values: FilterValues;
  isAdmin: boolean;
  isEditingFilters: boolean;
  onSetEditingFilters: (editing: boolean) => void;
  onChange: (next: FilterValues) => void;
  onResetConfig: () => void;
  onSaveFilterSchema: (nextSchema: FilterParamDefinition[]) => Promise<void>;
}

export const PlantConfigurator: React.FC<PlantConfiguratorProps> = ({
  contactName,
  filterSchema,
  values,
  isAdmin,
  isEditingFilters,
  onSetEditingFilters,
  onChange,
  onResetConfig,
  onSaveFilterSchema,
}) => {
  const [draft, setDraft] = useState<FilterParamDefinition[]>([]);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [newOptionText, setNewOptionText] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [prevEditing, setPrevEditing] = useState(false);

  if (isEditingFilters && !prevEditing) {
    const cloned = JSON.parse(JSON.stringify(filterSchema)) as FilterParamDefinition[];
    setPrevEditing(true);
    setDraft(cloned);
    setError('');
    setNewOptionText({});
    if (cloned.length <= 2) {
      const exp: Record<string, boolean> = {};
      cloned.forEach((p) => {
        exp[p.id] = true;
      });
      setExpandedIds(exp);
    } else {
      setExpandedIds({});
    }
  } else if (!isEditingFilters && prevEditing) {
    setPrevEditing(false);
  }

  const visibleParams = useMemo(
    () => filterSchema.filter((p) => isParamVisible(p, values, filterSchema)),
    [filterSchema, values]
  );

  const updateValues = (nextRaw: FilterValues) => {
    onChange(normalizeFilterValues(nextRaw, filterSchema));
  };

  const handleSingleChange = (paramId: string, optId: string) => {
    updateValues({ ...values, [paramId]: [optId] });
  };

  const handleMultiToggle = (paramId: string, optId: string) => {
    const current = values[paramId] ?? [];
    const next = current.includes(optId)
      ? current.filter((x) => x !== optId)
      : [...current, optId];
    updateValues({ ...values, [paramId]: next });
  };

  // ---- Inline Filter Builder Handlers ----
  const updateDraftParam = (
    paramId: string,
    updater: (param: FilterParamDefinition) => FilterParamDefinition
  ) => {
    setDraft((prev) => prev.map((p) => (p.id === paramId ? updater(p) : p)));
    if (error) setError('');
  };

  const addDraftParam = (preset: 'single' | 'yesno' | 'multi') => {
    const usedIds = new Set(draft.map((p) => p.id));
    const newId = makeUniqueId('flt', usedIds);
    const opt1 = makeUniqueId('opt');
    const opt2 = makeUniqueId('opt', new Set([opt1]));

    let nextParam: FilterParamDefinition;
    if (preset === 'yesno') {
      nextParam = {
        id: newId,
        label: 'Nová volba (Ano / Ne)',
        selectionMode: 'single',
        options: [
          { id: opt1, label: 'Ano' },
          { id: opt2, label: 'Ne' },
        ],
        defaultValue: [opt2],
      };
    } else if (preset === 'multi') {
      nextParam = {
        id: newId,
        label: 'Nový vícevýběrový filtr',
        selectionMode: 'multi',
        options: [
          { id: opt1, label: 'Možnost 1' },
          { id: opt2, label: 'Možnost 2' },
        ],
        defaultValue: [],
      };
    } else {
      nextParam = {
        id: newId,
        label: 'Nový filtr',
        selectionMode: 'single',
        options: [
          { id: opt1, label: 'Možnost 1' },
          { id: opt2, label: 'Možnost 2' },
        ],
        defaultValue: [opt1],
      };
    }

    setDraft((prev) => [...prev, nextParam]);
    setExpandedIds((prev) => ({ ...prev, [newId]: true }));
    if (error) setError('');
  };

  const moveDraftParam = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draft.length) return;
    setDraft((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const deleteDraftParam = (paramId: string) => {
    setDraft((prev) =>
      prev
        .filter((p) => p.id !== paramId)
        .map((p) => (p.showWhen?.paramId === paramId ? { ...p, showWhen: undefined } : p))
    );
    if (error) setError('');
  };

  const addDraftOption = (paramId: string, customLabel?: string) => {
    const labelToUse = (customLabel ?? newOptionText[paramId] ?? '').trim();
    updateDraftParam(paramId, (param) => {
      const usedOptIds = new Set(param.options.map((o) => o.id));
      const newOptId = makeUniqueId('opt', usedOptIds);
      const nextOpts: FilterOption[] = [
        ...param.options,
        { id: newOptId, label: labelToUse || `Možnost ${param.options.length + 1}` },
      ];
      return {
        ...param,
        options: nextOpts,
        defaultValue:
          param.selectionMode === 'single' && param.defaultValue.length === 0
            ? [newOptId]
            : param.defaultValue,
      };
    });
    setNewOptionText((prev) => ({ ...prev, [paramId]: '' }));
  };

  const moveDraftOption = (paramId: string, optIndex: number, delta: -1 | 1) => {
    updateDraftParam(paramId, (param) => {
      const target = optIndex + delta;
      if (target < 0 || target >= param.options.length) return param;
      const nextOpts = [...param.options];
      const [moved] = nextOpts.splice(optIndex, 1);
      nextOpts.splice(target, 0, moved);
      return { ...param, options: nextOpts };
    });
  };

  const deleteDraftOption = (paramId: string, optId: string) => {
    setDraft((prev) =>
      prev.map((p) => {
        if (p.id === paramId) {
          const nextOpts = p.options.filter((o) => o.id !== optId);
          let nextDefault = p.defaultValue.filter((id) => id !== optId);
          if (p.selectionMode === 'single' && nextDefault.length === 0 && nextOpts.length > 0) {
            nextDefault = [nextOpts[0].id];
          }
          return { ...p, options: nextOpts, defaultValue: nextDefault };
        }
        if (p.showWhen?.paramId === paramId && p.showWhen.optionIds.length > 0) {
          return {
            ...p,
            showWhen: {
              ...p.showWhen,
              optionIds: p.showWhen.optionIds.filter((id) => id !== optId),
            },
          };
        }
        return p;
      })
    );
  };

  const toggleDefaultOption = (paramId: string, optId: string) => {
    updateDraftParam(paramId, (param) => {
      if (param.selectionMode === 'single') {
        return { ...param, defaultValue: [optId] };
      }
      const exists = param.defaultValue.includes(optId);
      return {
        ...param,
        defaultValue: exists
          ? param.defaultValue.filter((id) => id !== optId)
          : [...param.defaultValue, optId],
      };
    });
  };

  const getValidParentCandidates = (paramId: string): FilterParamDefinition[] => {
    return draft.filter((candidate) => {
      if (candidate.id === paramId) return false;
      const testSchema = draft.map((p) =>
        p.id === paramId ? { ...p, showWhen: { paramId: candidate.id, optionIds: [] } } : p
      );
      return !hasVisibilityCycle(testSchema);
    });
  };

  const handleSaveDraft = async () => {
    setError('');
    const paramIds = new Set(draft.map((p) => p.id));
    const cleaned: FilterParamDefinition[] = [];

    for (const p of draft) {
      const label = p.label.trim();
      if (!label) {
        setExpandedIds((prev) => ({ ...prev, [p.id]: true }));
        setError('Každý filtr musí mít vyplněný název.');
        return;
      }

      const cleanedOptions: FilterOption[] = [];
      for (const opt of p.options) {
        const optLabel = opt.label.trim();
        if (!optLabel) {
          setExpandedIds((prev) => ({ ...prev, [p.id]: true }));
          setError(`Filtr „${label}“ má možnost bez názvu.`);
          return;
        }
        cleanedOptions.push({
          id: opt.id,
          label: optLabel,
          ...(opt.hint?.trim() ? { hint: opt.hint.trim() } : {}),
        });
      }

      if (cleanedOptions.length === 0) {
        setExpandedIds((prev) => ({ ...prev, [p.id]: true }));
        setError(`Filtr „${label}“ musí mít alespoň jednu možnost.`);
        return;
      }

      const validOptIds = new Set(cleanedOptions.map((o) => o.id));
      let defaultValue = p.defaultValue.filter((id) => validOptIds.has(id));
      if (p.selectionMode === 'single') {
        defaultValue = [defaultValue[0] ?? cleanedOptions[0].id];
      }

      let showWhen: FilterVisibilityCondition | undefined;
      if (p.showWhen && paramIds.has(p.showWhen.paramId) && p.showWhen.paramId !== p.id) {
        const parentParam = draft.find((cand) => cand.id === p.showWhen?.paramId);
        const validParentOpts = new Set((parentParam?.options ?? []).map((o) => o.id));
        const filteredCondOpts = (p.showWhen.optionIds ?? []).filter((id) =>
          validParentOpts.has(id)
        );
        showWhen = {
          paramId: p.showWhen.paramId,
          optionIds: filteredCondOpts,
        };
      }

      cleaned.push({
        id: p.id,
        label,
        selectionMode: p.selectionMode,
        options: cleanedOptions,
        defaultValue,
        ...(showWhen ? { showWhen } : {}),
      });
    }

    if (hasVisibilityCycle(cleaned)) {
      setError('Podmínky zobrazení filtrů nesmí tvořit cyklus.');
      return;
    }

    setSaving(true);
    try {
      await onSaveFilterSchema(cleaned);
      onSetEditingFilters(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nepodařilo se uložit filtry.');
    } finally {
      setSaving(false);
    }
  };

  // ============================================================================
  // Render: Inline Filter Builder Mode (Admin)
  // ============================================================================
  if (isAdmin && isEditingFilters) {
    return (
      <aside className="surface-card config-sticky config-edit-mode" aria-label="Editor filtrů">
        <div className="card-header">
          <div className="config-header-title-wrap">
            <h2 className="card-title">Úprava filtrů</h2>
            <span className="config-contact-subtitle" title={contactName}>
              {contactName}
            </span>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => onSetEditingFilters(false)}
            title="Zavřít úpravu filtrů"
            aria-label="Zavřít úpravu filtrů"
          >
            <X size={16} />
          </button>
        </div>

        <div className="card-body inline-builder-body">
          {error && (
            <div className="reg-alert danger" style={{ marginBottom: '0.75rem' }} role="alert">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          {draft.length === 0 ? (
            <div className="config-empty-filters">
              <p className="field-hint" style={{ margin: '0 0 0.75rem' }}>
                Zatím nemáte žádné filtry. Přidejte první filtr tlačítkem níže.
              </p>
            </div>
          ) : (
            <div className="inline-filter-list">
              {draft.map((param, idx) => {
                const isExpanded = Boolean(expandedIds[param.id]);
                const parentCandidates = getValidParentCandidates(param.id);
                const selectedParent = param.showWhen
                  ? draft.find((p) => p.id === param.showWhen?.paramId)
                  : undefined;

                return (
                  <div key={param.id} className="inline-filter-card">
                    <div className="inline-filter-card-head">
                      <button
                        type="button"
                        className="inline-filter-expand"
                        onClick={() =>
                          setExpandedIds((prev) => ({ ...prev, [param.id]: !prev[param.id] }))
                        }
                        aria-expanded={isExpanded}
                      >
                        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        <span className="inline-filter-title">
                          {param.label.trim() || 'Nepojmenovaný filtr'}
                        </span>
                        <span className="inline-filter-meta">
                          {param.selectionMode === 'single' ? '1 výběr' : 'Více'} ·{' '}
                          {param.options.length}
                        </span>
                      </button>

                      <div className="inline-filter-actions">
                        <button
                          type="button"
                          className="icon-btn sm"
                          disabled={idx === 0}
                          onClick={() => moveDraftParam(idx, -1)}
                          title="Posunout výš"
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn sm"
                          disabled={idx === draft.length - 1}
                          onClick={() => moveDraftParam(idx, 1)}
                          title="Posunout níž"
                        >
                          <ArrowDown size={12} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn sm danger"
                          onClick={() => deleteDraftParam(param.id)}
                          title="Smazat filtr"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="inline-filter-card-body">
                        <div className="field-group" style={{ marginBottom: '0.65rem' }}>
                          <label className="field-label" htmlFor={`ib-label-${param.id}`}>
                            Název filtru
                          </label>
                          <input
                            id={`ib-label-${param.id}`}
                            type="text"
                            className="text-input"
                            value={param.label}
                            maxLength={80}
                            onChange={(e) =>
                              updateDraftParam(param.id, (p) => ({ ...p, label: e.target.value }))
                            }
                            placeholder="Např. Napěťová hladina"
                          />
                        </div>

                        <div className="field-group" style={{ marginBottom: '0.65rem' }}>
                          <span className="field-label">Typ výběru</span>
                          <div className="segmented-2">
                            <button
                              type="button"
                              className={`choice-btn ${param.selectionMode === 'single' ? 'selected' : ''}`}
                              onClick={() =>
                                updateDraftParam(param.id, (p) => {
                                  const nextMode: FilterSelectionMode = 'single';
                                  const validIds = new Set(p.options.map((o) => o.id));
                                  const firstValid =
                                    p.defaultValue.find((id) => validIds.has(id)) ??
                                    p.options[0]?.id;
                                  return {
                                    ...p,
                                    selectionMode: nextMode,
                                    defaultValue: firstValid ? [firstValid] : [],
                                  };
                                })
                              }
                            >
                              Jeden výběr
                            </button>
                            <button
                              type="button"
                              className={`choice-btn ${param.selectionMode === 'multi' ? 'selected' : ''}`}
                              onClick={() =>
                                updateDraftParam(param.id, (p) => ({
                                  ...p,
                                  selectionMode: 'multi',
                                }))
                              }
                            >
                              Více výběrů
                            </button>
                          </div>
                        </div>

                        <div className="field-group" style={{ marginBottom: '0.65rem' }}>
                          <div className="field-label-row">
                            <span className="field-label">Možnosti</span>
                            <span className="field-hint">fajfka = výchozí</span>
                          </div>

                          <div className="inline-options-list">
                            {param.options.map((opt, optIdx) => {
                              const isDef = param.defaultValue.includes(opt.id);
                              return (
                                <div key={opt.id} className="inline-option-row">
                                  <button
                                    type="button"
                                    className={`icon-btn sm filter-opt-default ${isDef ? 'active' : ''}`}
                                    onClick={() => toggleDefaultOption(param.id, opt.id)}
                                    title={isDef ? 'Výchozí možnost' : 'Nastavit jako výchozí'}
                                  >
                                    <Check size={12} />
                                  </button>
                                  <input
                                    type="text"
                                    className="text-input inline-opt-input"
                                    value={opt.label}
                                    maxLength={80}
                                    onChange={(e) =>
                                      updateDraftParam(param.id, (p) => ({
                                        ...p,
                                        options: p.options.map((o) =>
                                          o.id === opt.id ? { ...o, label: e.target.value } : o
                                        ),
                                      }))
                                    }
                                    placeholder="Název možnosti"
                                  />
                                  <button
                                    type="button"
                                    className="icon-btn sm"
                                    disabled={optIdx === 0}
                                    onClick={() => moveDraftOption(param.id, optIdx, -1)}
                                    title="Výš"
                                  >
                                    <ArrowUp size={11} />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn sm"
                                    disabled={optIdx === param.options.length - 1}
                                    onClick={() => moveDraftOption(param.id, optIdx, 1)}
                                    title="Níž"
                                  >
                                    <ArrowDown size={11} />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn sm danger"
                                    disabled={param.options.length <= 1}
                                    onClick={() => deleteDraftOption(param.id, opt.id)}
                                    title="Smazat možnost"
                                  >
                                    <Trash2 size={11} />
                                  </button>
                                </div>
                              );
                            })}
                          </div>

                          <div className="inline-add-option-row">
                            <input
                              type="text"
                              className="text-input inline-opt-input"
                              value={newOptionText[param.id] ?? ''}
                              onChange={(e) =>
                                setNewOptionText((prev) => ({
                                  ...prev,
                                  [param.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  addDraftOption(param.id);
                                }
                              }}
                              placeholder="+ Nová možnost (Enter)…"
                            />
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => addDraftOption(param.id)}
                              title="Přidat možnost"
                            >
                              <Plus size={13} />
                            </button>
                          </div>
                        </div>

                        {parentCandidates.length > 0 && (
                          <div className="inline-cond-box">
                            <label
                              className="field-label inline-cond-label"
                              htmlFor={`ib-showwhen-${param.id}`}
                            >
                              <GitBranch size={12} />
                              Zobrazit jen když…
                            </label>
                            <select
                              id={`ib-showwhen-${param.id}`}
                              className="select-input"
                              value={param.showWhen?.paramId || ''}
                              onChange={(e) => {
                                const nextParentId = e.target.value;
                                updateDraftParam(param.id, (p) => ({
                                  ...p,
                                  showWhen: nextParentId
                                    ? { paramId: nextParentId, optionIds: [] }
                                    : undefined,
                                }));
                              }}
                            >
                              <option value="">Zobrazovat vždy</option>
                              {parentCandidates.map((cand) => (
                                <option key={cand.id} value={cand.id}>
                                  Je vybráno u „{cand.label}“
                                </option>
                              ))}
                            </select>

                            {selectedParent && (
                              <div className="tag-picker" style={{ marginTop: '0.45rem' }}>
                                {selectedParent.options.map((popt) => {
                                  const active = (param.showWhen?.optionIds ?? []).includes(
                                    popt.id
                                  );
                                  return (
                                    <button
                                      key={popt.id}
                                      type="button"
                                      className={`tag-chip ${active ? 'selected' : ''}`}
                                      onClick={() =>
                                        updateDraftParam(param.id, (p) => {
                                          if (!p.showWhen) return p;
                                          const cur = p.showWhen.optionIds;
                                          const nextIds = cur.includes(popt.id)
                                            ? cur.filter((x) => x !== popt.id)
                                            : [...cur, popt.id];
                                          return {
                                            ...p,
                                            showWhen: { ...p.showWhen, optionIds: nextIds },
                                          };
                                        })
                                      }
                                    >
                                      {popt.label}
                                    </button>
                                  );
                                })}
                                {(param.showWhen?.optionIds.length ?? 0) === 0 && (
                                  <span className="field-hint" style={{ width: '100%' }}>
                                    Bez vybrané možnosti = zobrazí se při jakékoliv hodnotě.
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="inline-add-presets">
            <button
              id="btn-add-filter-param"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => addDraftParam('single')}
            >
              <Plus size={13} />
              Přidat filtr
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => addDraftParam('yesno')}
            >
              + Ano / Ne
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => addDraftParam('multi')}
            >
              + Více výběrů
            </button>
          </div>
        </div>

        <div className="inline-builder-footer">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onSetEditingFilters(false)}
            disabled={saving}
          >
            Zrušit
          </button>
          <button
            id="btn-save-filter-schema"
            type="button"
            className="btn btn-accent btn-sm"
            onClick={handleSaveDraft}
            disabled={saving}
          >
            <Check size={14} />
            {saving ? 'Ukládám…' : 'Uložit filtry'}
          </button>
        </div>
      </aside>
    );
  }

  // ============================================================================
  // Render: Normal Filter Selection Mode
  // ============================================================================
  return (
    <aside className="surface-card config-sticky" aria-label="Parametry zdroje">
      <div className="card-header">
        <div className="config-header-title-wrap">
          <h2 className="card-title">Parametry zdroje</h2>
          <span className="config-contact-subtitle" title={contactName}>
            {contactName}
          </span>
        </div>

        <div className="row" style={{ gap: '0.25rem' }}>
          {isAdmin && (
            <button
              id="btn-config-edit-filters"
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={() => onSetEditingFilters(true)}
              title="Vytvářet a upravovat filtry"
            >
              <SlidersHorizontal size={13} />
              Upravit
            </button>
          )}
          <button
            id="btn-reset-configurator"
            type="button"
            className="icon-btn"
            onClick={onResetConfig}
            title="Obnovit výchozí"
            aria-label="Obnovit výchozí"
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      <div className="card-body">
        {filterSchema.length === 0 ? (
          <div className="config-empty-filters">
            <p className="field-hint" style={{ margin: '0 0 0.75rem' }}>
              Pro tento kontakt zatím nejsou nastavené žádné filtry.
            </p>
            {isAdmin && (
              <button
                type="button"
                className="btn btn-accent btn-sm"
                onClick={() => onSetEditingFilters(true)}
              >
                <Plus size={14} />
                Vytvořit první filtr
              </button>
            )}
          </div>
        ) : (
          visibleParams.map((param) => {
            const selected = values[param.id] ?? [];
            const isMulti = param.selectionMode === 'multi';
            const gridClass = isMulti
              ? 'multi-choice-grid'
              : param.options.length === 3
                ? 'choice-grid-3'
                : param.options.length === 2
                  ? 'segmented-2'
                  : 'segmented-grid-2';

            return (
              <div key={param.id} className="field-group">
                <div className="field-label-row">
                  <span className="field-label">{param.label}</span>
                  {isMulti && <span className="field-hint">více voleb</span>}
                </div>
                <div className={gridClass}>
                  {param.options.map((opt, idx) => {
                    const isSelected = selected.includes(opt.id);
                    const isOddLast =
                      isMulti &&
                      param.options.length % 2 === 1 &&
                      idx === param.options.length - 1;
                    return (
                      <button
                        key={opt.id}
                        id={`param-${param.id}-${opt.id}`}
                        type="button"
                        aria-pressed={isSelected}
                        className={`choice-btn ${isOddLast ? 'choice-btn-wide' : ''} ${
                          isSelected ? 'selected' : ''
                        }`}
                        onClick={() =>
                          isMulti
                            ? handleMultiToggle(param.id, opt.id)
                            : handleSingleChange(param.id, opt.id)
                        }
                        title={opt.hint}
                      >
                        <span>{opt.label}</span>
                        {opt.hint && <span className="choice-btn-hint">{opt.hint}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
