import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Info,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  type FilterEmptyItemBehavior,
  type FilterOption,
  type FilterParamDefinition,
  type FilterSelectionMode,
  type FilterVisibilityCondition,
  hasFullLegacyVyrobnaOptions,
  hasVisibilityCycle,
  normalizeVyrobnaCompositeSelection,
} from '../types';

interface FilterSchemaEditorModalProps {
  contactName: string;
  filterSchema: FilterParamDefinition[];
  onClose: () => void;
  onSave: (nextSchema: FilterParamDefinition[]) => Promise<void>;
}

function makeUniqueId(prefix: string, usedIds: Set<string>): string {
  let candidate = `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  while (usedIds.has(candidate)) {
    candidate = `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }
  return candidate;
}

export const FilterSchemaEditorModal: React.FC<FilterSchemaEditorModalProps> = ({
  contactName,
  filterSchema,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<FilterParamDefinition[]>(() =>
    JSON.parse(JSON.stringify(filterSchema)) as FilterParamDefinition[]
  );
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const updateParam = (
    paramId: string,
    updater: (param: FilterParamDefinition) => FilterParamDefinition
  ) => {
    setDraft((prev) => prev.map((p) => (p.id === paramId ? updater(p) : p)));
    if (error) setError('');
  };

  const moveParam = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draft.length) return;
    setDraft((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const addParam = () => {
    const usedIds = new Set(draft.map((p) => p.id));
    const newId = makeUniqueId('flt', usedIds);
    const opt1Id = makeUniqueId('opt', new Set());
    const opt2Id = makeUniqueId('opt', new Set([opt1Id]));
    const nextParam: FilterParamDefinition = {
      id: newId,
      label: 'Nový filtr',
      selectionMode: 'single',
      emptyItemBehavior: 'all',
      options: [
        { id: opt1Id, label: 'Možnost 1' },
        { id: opt2Id, label: 'Možnost 2' },
      ],
      defaultValue: [opt1Id],
    };
    setDraft((prev) => [...prev, nextParam]);
    setExpandedIds((prev) => ({ ...prev, [newId]: true }));
    if (error) setError('');
  };

  const deleteParam = (paramId: string) => {
    setDraft((prev) =>
      prev
        .filter((p) => p.id !== paramId)
        .map((p) =>
          p.showWhen?.paramId === paramId ? { ...p, showWhen: undefined } : p
        )
    );
    if (error) setError('');
  };

  const addOption = (paramId: string) => {
    updateParam(paramId, (param) => {
      const usedOptIds = new Set(param.options.map((o) => o.id));
      const newOptId = makeUniqueId('opt', usedOptIds);
      const nextOpts: FilterOption[] = [
        ...param.options,
        { id: newOptId, label: `Možnost ${param.options.length + 1}` },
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
  };

  const moveOption = (paramId: string, optIndex: number, delta: -1 | 1) => {
    updateParam(paramId, (param) => {
      const target = optIndex + delta;
      if (target < 0 || target >= param.options.length) return param;
      const nextOpts = [...param.options];
      const [moved] = nextOpts.splice(optIndex, 1);
      nextOpts.splice(target, 0, moved);
      return { ...param, options: nextOpts };
    });
  };

  const deleteOption = (paramId: string, optId: string) => {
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
        if (p.showWhen?.paramId === paramId && p.showWhen.optionIds) {
          const nextCondOpts = p.showWhen.optionIds.filter((id) => id !== optId);
          return {
            ...p,
            showWhen: {
              ...p.showWhen,
              optionIds: nextCondOpts.length > 0 ? nextCondOpts : undefined,
            },
          };
        }
        return p;
      })
    );
    if (error) setError('');
  };

  const toggleDefaultOption = (paramId: string, optId: string) => {
    updateParam(paramId, (param) => {
      if (param.selectionMode === 'single') {
        return { ...param, defaultValue: [optId] };
      }
      const exists = param.defaultValue.includes(optId);
      let nextDefault = exists
        ? param.defaultValue.filter((id) => id !== optId)
        : [...param.defaultValue, optId];

      if (hasFullLegacyVyrobnaOptions(param)) {
        const set = new Set(nextDefault);
        if (!exists && (optId === 'FVE_ZUE_SPOLECNY' || optId === 'FVE_ZUE_SAMOSTATNE')) {
          set.add('FVE');
          set.add('ZUE');
          set.delete(optId === 'FVE_ZUE_SPOLECNY' ? 'FVE_ZUE_SAMOSTATNE' : 'FVE_ZUE_SPOLECNY');
        } else if (
          !exists &&
          (optId === 'KGJ_SYNCHRONNI' ||
            optId === 'KGJ_KOMBINACE' ||
            optId === 'KGJ_NESYNCHRONNI')
        ) {
          set.delete('KGJ_SYNCHRONNI');
          set.delete('KGJ_KOMBINACE');
          set.delete('KGJ_NESYNCHRONNI');
          set.add(optId);
        }
        nextDefault = normalizeVyrobnaCompositeSelection(set);
      }

      return {
        ...param,
        defaultValue: nextDefault,
      };
    });
  };

  const getValidParentCandidates = (paramId: string): FilterParamDefinition[] => {
    return draft.filter((candidate) => {
      if (candidate.id === paramId) return false;
      const testSchema = draft.map((p) =>
        p.id === paramId
          ? {
              ...p,
              showWhen: { paramId: candidate.id, mode: 'any' as const },
            }
          : p
      );
      return !hasVisibilityCycle(testSchema);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
          setError(`Filtr „${label}“ obsahuje možnost bez názvu.`);
          return;
        }
        const hint = opt.hint?.trim();
        cleanedOptions.push({
          id: opt.id,
          label: optLabel,
          ...(hint ? { hint } : {}),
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
        const mode = p.showWhen.mode;
        if (mode === 'any') {
          showWhen = { paramId: p.showWhen.paramId, mode: 'any' };
        } else {
          const filteredCondOpts = (p.showWhen.optionIds ?? []).filter((id) =>
            validParentOpts.has(id)
          );
          if (filteredCondOpts.length === 0) {
            setExpandedIds((prev) => ({ ...prev, [p.id]: true }));
            setError(
              `U filtru „${label}“ vyberte alespoň jednu možnost nadřazeného filtru pro podmínku zobrazení.`
            );
            return;
          }
          showWhen = {
            paramId: p.showWhen.paramId,
            mode,
            optionIds: filteredCondOpts,
          };
        }
      }

      const sectionTitle = p.sectionTitle?.trim();
      cleaned.push({
        id: p.id,
        label,
        selectionMode: p.selectionMode,
        emptyItemBehavior: p.emptyItemBehavior,
        options: cleanedOptions,
        defaultValue,
        ...(sectionTitle ? { sectionTitle } : {}),
        ...(p.specialWidget ? { specialWidget: p.specialWidget } : {}),
        ...(showWhen ? { showWhen } : {}),
      });
    }

    if (hasVisibilityCycle(cleaned)) {
      setError('Podmínky zobrazení filtrů nesmí tvořit cyklus.');
      return;
    }

    setSaving(true);
    try {
      await onSave(cleaned);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nepodařilo se uložit filtry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="filter-editor-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className="modal-panel modal-panel-lg" onSubmit={handleSubmit}>
        <div className="modal-header">
          <h3 id="filter-editor-title" className="modal-title-with-icon">
            <SlidersHorizontal size={17} />
            Filtry pro „{contactName}“
          </h3>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Zavřít"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="filter-editor-top">
            <p className="modal-lead" style={{ margin: 0 }}>
              Nastavte parametry v levém panelu, jejich možnosti, výchozí hodnoty i podmíněné
              zobrazení.
            </p>
            <button
              id="btn-add-filter-param"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={addParam}
            >
              <Plus size={14} />
              Přidat filtr
            </button>
          </div>

          {error && (
            <div className="reg-alert danger" style={{ marginBottom: '0.85rem' }} role="alert">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          {draft.length === 0 ? (
            <div className="surface-card empty-state" style={{ padding: '2rem 1rem' }}>
              <p>Tento kontakt zatím nemá žádné filtrovací parametry.</p>
              <button
                type="button"
                className="btn btn-accent btn-sm"
                onClick={addParam}
              >
                <Plus size={14} />
                Přidat první filtr
              </button>
            </div>
          ) : (
            <div className="filter-editor-list">
              {draft.map((param, idx) => {
                const isExpanded = Boolean(expandedIds[param.id]);
                const parentCandidates = getValidParentCandidates(param.id);
                const selectedParent = param.showWhen
                  ? draft.find((p) => p.id === param.showWhen?.paramId)
                  : undefined;
                const isCompositeVyrobna = hasFullLegacyVyrobnaOptions(param);

                return (
                  <div key={param.id} className="filter-editor-card">
                    <div className="filter-editor-card-head">
                      <button
                        id={`btn-toggle-filter-param-${param.id}`}
                        type="button"
                        className="filter-editor-expand-btn"
                        onClick={() => toggleExpand(param.id)}
                        aria-expanded={isExpanded}
                      >
                        {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        <span className="filter-editor-card-title">
                          {param.label.trim() || 'Nepojmenovaný filtr'}
                        </span>
                        <span className="spec-pill">
                          {param.selectionMode === 'single' ? 'Jeden výběr' : 'Více výběrů'}
                        </span>
                        <span className="spec-pill">
                          {param.options.length} možností
                        </span>
                        {param.sectionTitle && (
                          <span className="spec-pill highlight">{param.sectionTitle}</span>
                        )}
                        {param.showWhen && (
                          <span className="spec-pill">Podmíněný</span>
                        )}
                      </button>

                      <div className="filter-editor-head-actions">
                        <button
                          type="button"
                          className="icon-btn sm"
                          disabled={idx === 0}
                          onClick={() => moveParam(idx, -1)}
                          title="Posunout výš"
                          aria-label="Posunout výš"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn sm"
                          disabled={idx === draft.length - 1}
                          onClick={() => moveParam(idx, 1)}
                          title="Posunout níž"
                          aria-label="Posunout níž"
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          id={`btn-delete-filter-param-${param.id}`}
                          type="button"
                          className="icon-btn sm danger"
                          onClick={() => deleteParam(param.id)}
                          title="Odstranit filtr"
                          aria-label="Odstranit filtr"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="filter-editor-card-body">
                        {isCompositeVyrobna && (
                          <div className="reg-alert info" style={{ marginBottom: '0.85rem' }}>
                            <Info size={15} />
                            <span>
                              Tento filtr používá kombinované podvolby FVE + ZUE a KGJ. Dokud
                              obsahuje všech 7 základních možností, zůstanou zachovány automatické
                              podvolby zapojení a generátoru; další možnosti můžete volně přidávat.
                            </span>
                          </div>
                        )}

                        <div className="form-row-2">
                          <div className="field-group">
                            <label
                              className="field-label"
                              htmlFor={`flt-label-${param.id}`}
                            >
                              Název parametru *
                            </label>
                            <input
                              id={`flt-label-${param.id}`}
                              type="text"
                              className="text-input"
                              maxLength={80}
                              value={param.label}
                              onChange={(e) =>
                                updateParam(param.id, (p) => ({ ...p, label: e.target.value }))
                              }
                              required
                            />
                          </div>

                          <div className="field-group">
                            <label
                              className="field-label"
                              htmlFor={`flt-section-${param.id}`}
                            >
                              Sekce v panelu (volitelné)
                            </label>
                            <input
                              id={`flt-section-${param.id}`}
                              type="text"
                              className="text-input"
                              maxLength={60}
                              value={param.sectionTitle || ''}
                              onChange={(e) =>
                                updateParam(param.id, (p) => ({
                                  ...p,
                                  sectionTitle: e.target.value || undefined,
                                }))
                              }
                              placeholder="Např. Výrobna"
                            />
                          </div>
                        </div>

                        <div className="form-row-2">
                          <div className="field-group">
                            <span className="field-label">Typ výběru</span>
                            <div className="segmented-2">
                              <button
                                type="button"
                                className={`choice-btn ${
                                  param.selectionMode === 'single' ? 'selected' : ''
                                }`}
                                onClick={() =>
                                  updateParam(param.id, (p) => {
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
                                className={`choice-btn ${
                                  param.selectionMode === 'multi' ? 'selected' : ''
                                }`}
                                onClick={() =>
                                  updateParam(param.id, (p) => ({
                                    ...p,
                                    selectionMode: 'multi',
                                  }))
                                }
                              >
                                Více výběrů
                              </button>
                            </div>
                          </div>

                          <div className="field-group">
                            <span className="field-label">Prázdný filtr u podmínky</span>
                            <div className="segmented-2">
                              <button
                                type="button"
                                className={`choice-btn ${
                                  param.emptyItemBehavior === 'all' ? 'selected' : ''
                                }`}
                                onClick={() =>
                                  updateParam(param.id, (p) => ({
                                    ...p,
                                    emptyItemBehavior: 'all' as FilterEmptyItemBehavior,
                                  }))
                                }
                              >
                                Platí pro vše
                              </button>
                              <button
                                type="button"
                                className={`choice-btn ${
                                  param.emptyItemBehavior === 'none' ? 'selected' : ''
                                }`}
                                onClick={() =>
                                  updateParam(param.id, (p) => ({
                                    ...p,
                                    emptyItemBehavior: 'none' as FilterEmptyItemBehavior,
                                  }))
                                }
                              >
                                Jen bez výběru
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="field-group">
                          <label
                            className="field-label"
                            htmlFor={`flt-showwhen-parent-${param.id}`}
                          >
                            Podmíněné zobrazení
                          </label>
                          <div className="form-row-2">
                            <select
                              id={`flt-showwhen-parent-${param.id}`}
                              className="select-input"
                              value={param.showWhen?.paramId || ''}
                              onChange={(e) => {
                                const nextParentId = e.target.value;
                                updateParam(param.id, (p) => ({
                                  ...p,
                                  showWhen: nextParentId
                                    ? { paramId: nextParentId, mode: 'any' }
                                    : undefined,
                                }));
                              }}
                            >
                              <option value="">Zobrazovat vždy</option>
                              {parentCandidates.map((cand) => (
                                <option key={cand.id} value={cand.id}>
                                  Zobrazit jen když „{cand.label}“…
                                </option>
                              ))}
                            </select>

                            {param.showWhen && (
                              <select
                                id={`flt-showwhen-mode-${param.id}`}
                                className="select-input"
                                value={param.showWhen.mode}
                                onChange={(e) => {
                                  const nextMode = e.target.value as
                                    | 'any'
                                    | 'includes_any'
                                    | 'includes_all';
                                  updateParam(param.id, (p) => {
                                    if (!p.showWhen) return p;
                                    return {
                                      ...p,
                                      showWhen: {
                                        ...p.showWhen,
                                        mode: nextMode,
                                        optionIds:
                                          nextMode === 'any'
                                            ? undefined
                                            : p.showWhen.optionIds,
                                      },
                                    };
                                  });
                                }}
                              >
                                <option value="any">má jakoukoliv vybranou hodnotu</option>
                                <option value="includes_any">obsahuje alespoň jednu z voleb</option>
                                <option value="includes_all">obsahuje všechny vybrané volby</option>
                              </select>
                            )}
                          </div>

                          {param.showWhen &&
                            param.showWhen.mode !== 'any' &&
                            selectedParent && (
                              <div className="tag-picker" style={{ marginTop: '0.5rem' }}>
                                {selectedParent.options.map((popt) => {
                                  const chosen = (param.showWhen?.optionIds ?? []).includes(
                                    popt.id
                                  );
                                  return (
                                    <button
                                      key={popt.id}
                                      type="button"
                                      className={`tag-chip ${chosen ? 'selected' : ''}`}
                                      onClick={() =>
                                        updateParam(param.id, (p) => {
                                          if (!p.showWhen) return p;
                                          const cur = p.showWhen.optionIds ?? [];
                                          const nextIds = cur.includes(popt.id)
                                            ? cur.filter((x) => x !== popt.id)
                                            : [...cur, popt.id];
                                          return {
                                            ...p,
                                            showWhen: {
                                              ...p.showWhen,
                                              optionIds: nextIds,
                                            },
                                          };
                                        })
                                      }
                                    >
                                      {popt.label}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                        </div>

                        <div className="field-group">
                          <div className="field-label-row">
                            <span className="field-label">Možnosti</span>
                            <span className="field-hint">
                              kliknutím na fajfku označíte výchozí volbu
                            </span>
                          </div>

                          <div className="filter-options-editor">
                            {param.options.map((opt, optIdx) => {
                              const isDefaultOpt = param.defaultValue.includes(opt.id);
                              return (
                                <div key={opt.id} className="filter-option-row">
                                  <button
                                    type="button"
                                    className={`icon-btn sm filter-opt-default ${
                                      isDefaultOpt ? 'active' : ''
                                    }`}
                                    onClick={() => toggleDefaultOption(param.id, opt.id)}
                                    title={
                                      isDefaultOpt
                                        ? 'Výchozí hodnota (aktivní)'
                                        : 'Nastavit jako výchozí'
                                    }
                                    aria-label="Výchozí hodnota"
                                    aria-pressed={isDefaultOpt}
                                  >
                                    <Check size={13} />
                                  </button>

                                  <input
                                    type="text"
                                    className="text-input filter-opt-label-input"
                                    value={opt.label}
                                    maxLength={80}
                                    onChange={(e) =>
                                      updateParam(param.id, (p) => ({
                                        ...p,
                                        options: p.options.map((o) =>
                                          o.id === opt.id ? { ...o, label: e.target.value } : o
                                        ),
                                      }))
                                    }
                                    placeholder="Název možnosti *"
                                    required
                                  />

                                  <input
                                    type="text"
                                    className="text-input filter-opt-hint-input"
                                    value={opt.hint || ''}
                                    maxLength={80}
                                    onChange={(e) =>
                                      updateParam(param.id, (p) => ({
                                        ...p,
                                        options: p.options.map((o) =>
                                          o.id === opt.id ? { ...o, hint: e.target.value } : o
                                        ),
                                      }))
                                    }
                                    placeholder="Popisek (volitelné)"
                                  />

                                  <button
                                    type="button"
                                    className="icon-btn sm"
                                    disabled={optIdx === 0}
                                    onClick={() => moveOption(param.id, optIdx, -1)}
                                    title="Posunout možnost výš"
                                    aria-label="Posunout možnost výš"
                                  >
                                    <ArrowUp size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn sm"
                                    disabled={optIdx === param.options.length - 1}
                                    onClick={() => moveOption(param.id, optIdx, 1)}
                                    title="Posunout možnost níž"
                                    aria-label="Posunout možnost níž"
                                  >
                                    <ArrowDown size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn sm danger"
                                    disabled={param.options.length <= 1}
                                    onClick={() => deleteOption(param.id, opt.id)}
                                    title="Odstranit možnost"
                                    aria-label="Odstranit možnost"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              );
                            })}
                          </div>

                          <button
                            id={`btn-add-opt-${param.id}`}
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ marginTop: '0.4rem' }}
                            onClick={() => addOption(param.id)}
                          >
                            <Plus size={14} />
                            Přidat možnost
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Zrušit
          </button>
          <button
            id="btn-save-filter-schema"
            type="submit"
            className="btn btn-accent"
            disabled={saving}
          >
            {saving ? 'Ukládám…' : 'Uložit filtry'}
          </button>
        </div>
      </form>
    </div>
  );
};
