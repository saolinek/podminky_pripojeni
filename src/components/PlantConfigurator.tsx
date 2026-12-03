import React, { useMemo } from 'react';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  type FilterParamDefinition,
  type FilterValues,
  hasFullLegacyVyrobnaOptions,
  isParamVisible,
  LEGACY_VYROBNA_OPTION_IDS,
  normalizeFilterValues,
  normalizeVyrobnaCompositeSelection,
} from '../types';

interface PlantConfiguratorProps {
  contactName: string;
  filterSchema: FilterParamDefinition[];
  values: FilterValues;
  isAdmin: boolean;
  onChange: (next: FilterValues) => void;
  onResetConfig: () => void;
  onOpenFilterEditor?: () => void;
}

type VyrobnaMainChoice = 'FVE' | 'ZUE' | 'KGJ';

const KGJ_TYPES = ['KGJ_SYNCHRONNI', 'KGJ_KOMBINACE', 'KGJ_NESYNCHRONNI'] as const;
const LEGACY_VYROBNA_SET = new Set<string>(LEGACY_VYROBNA_OPTION_IDS);

function getOptionDisplayLabel(
  param: FilterParamDefinition,
  optId: string,
  defaultLong: string,
  shortFallback: string
): string {
  const found = param.options.find((o) => o.id === optId);
  if (!found) return shortFallback;
  return found.label === defaultLong ? shortFallback : found.label;
}

export const PlantConfigurator: React.FC<PlantConfiguratorProps> = ({
  contactName,
  filterSchema,
  values,
  isAdmin,
  onChange,
  onResetConfig,
  onOpenFilterEditor,
}) => {
  const visibleParams = useMemo(
    () => filterSchema.filter((p) => isParamVisible(p, values, filterSchema)),
    [filterSchema, values]
  );

  const groupedBlocks = useMemo(() => {
    const blocks: { sectionTitle: string; params: FilterParamDefinition[] }[] = [];
    for (const p of visibleParams) {
      const sec = (p.sectionTitle || '').trim();
      const prev = blocks.length > 0 ? blocks[blocks.length - 1] : null;
      if (sec && prev && prev.sectionTitle === sec) {
        prev.params.push(p);
      } else {
        blocks.push({ sectionTitle: sec, params: [p] });
      }
    }
    return blocks;
  }, [visibleParams]);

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

  const handleVyrobnaMainToggle = (paramId: string, main: VyrobnaMainChoice) => {
    const current = values[paramId] ?? [];
    const next = new Set<string>(current);
    const hasFve = next.has('FVE');
    const hasZue = next.has('ZUE');
    const hasKgj = KGJ_TYPES.some((t) => next.has(t));

    if (main === 'FVE') {
      if (hasFve) next.delete('FVE');
      else next.add('FVE');
    } else if (main === 'ZUE') {
      if (hasZue) next.delete('ZUE');
      else next.add('ZUE');
    } else if (main === 'KGJ') {
      if (hasKgj) {
        KGJ_TYPES.forEach((t) => next.delete(t));
      } else {
        next.add(hasFve || hasZue ? 'KGJ_KOMBINACE' : 'KGJ_SYNCHRONNI');
      }
    }
    updateValues({
      ...values,
      [paramId]: normalizeVyrobnaCompositeSelection(next),
    });
  };

  const handleFveZueSubChange = (
    paramId: string,
    sub: 'FVE_ZUE_SPOLECNY' | 'FVE_ZUE_SAMOSTATNE'
  ) => {
    const next = new Set<string>(values[paramId] ?? []);
    next.delete('FVE_ZUE_SPOLECNY');
    next.delete('FVE_ZUE_SAMOSTATNE');
    next.add(sub);
    updateValues({
      ...values,
      [paramId]: normalizeVyrobnaCompositeSelection(next),
    });
  };

  const handleKgjSubChange = (
    paramId: string,
    sub: 'KGJ_SYNCHRONNI' | 'KGJ_KOMBINACE' | 'KGJ_NESYNCHRONNI'
  ) => {
    const next = new Set<string>(values[paramId] ?? []);
    KGJ_TYPES.forEach((t) => next.delete(t));
    next.add(sub);
    updateValues({
      ...values,
      [paramId]: normalizeVyrobnaCompositeSelection(next),
    });
  };

  const renderParam = (param: FilterParamDefinition) => {
    const selected = values[param.id] ?? [];

    if (hasFullLegacyVyrobnaOptions(param)) {
      const hasFve = selected.includes('FVE');
      const hasZue = selected.includes('ZUE');
      const hasFveAndZue = hasFve && hasZue;
      const hasKgj = KGJ_TYPES.some((t) => selected.includes(t));
      const kgjCombinedWithOther = hasKgj && (hasFve || hasZue);
      const kgjPrimaryType: 'KGJ_SYNCHRONNI' | 'KGJ_KOMBINACE' = kgjCombinedWithOther
        ? 'KGJ_KOMBINACE'
        : 'KGJ_SYNCHRONNI';

      const fveLabel = param.options.find((o) => o.id === 'FVE')?.label || 'FVE';
      const zueLabel = param.options.find((o) => o.id === 'ZUE')?.label || 'ZUE';
      const spolLabel = getOptionDisplayLabel(
        param,
        'FVE_ZUE_SPOLECNY',
        'FVE + ZUE · společný střídač',
        'Společný střídač'
      );
      const samoLabel = getOptionDisplayLabel(
        param,
        'FVE_ZUE_SAMOSTATNE',
        'FVE + ZUE · samostatně',
        'Samostatně'
      );
      const kgjPrimaryLabel = kgjCombinedWithOther
        ? getOptionDisplayLabel(
            param,
            'KGJ_KOMBINACE',
            'KGJ / bioplyn / diesel · kombinace',
            'Kombinace'
          )
        : getOptionDisplayLabel(
            param,
            'KGJ_SYNCHRONNI',
            'KGJ / bioplyn / diesel · synchronní',
            'Synchronní'
          );
      const kgjNesLabel = getOptionDisplayLabel(
        param,
        'KGJ_NESYNCHRONNI',
        'KGJ / bioplyn / diesel · nesynchronní',
        'Nesynchronní'
      );
      const extraOptions = param.options.filter((o) => !LEGACY_VYROBNA_SET.has(o.id));

      return (
        <>
          <span className="field-label">{param.label}</span>
          <div className="vyrobna-type-list">
            <button
              id="vyrobna-type-FVE"
              type="button"
              aria-pressed={hasFve}
              className={`choice-btn ${hasFve ? 'selected' : ''}`}
              onClick={() => handleVyrobnaMainToggle(param.id, 'FVE')}
            >
              {fveLabel}
            </button>
            <button
              id="vyrobna-type-ZUE"
              type="button"
              aria-pressed={hasZue}
              className={`choice-btn ${hasZue ? 'selected' : ''}`}
              onClick={() => handleVyrobnaMainToggle(param.id, 'ZUE')}
            >
              {zueLabel}
            </button>
            <button
              id="vyrobna-type-KGJ"
              type="button"
              aria-pressed={hasKgj}
              className={`choice-btn ${hasKgj ? 'selected' : ''}`}
              onClick={() => handleVyrobnaMainToggle(param.id, 'KGJ')}
            >
              KGJ / bioplyn / diesel
            </button>
            {extraOptions.map((opt) => {
              const active = selected.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  id={`param-${param.id}-${opt.id}`}
                  type="button"
                  aria-pressed={active}
                  className={`choice-btn ${active ? 'selected' : ''}`}
                  onClick={() => handleMultiToggle(param.id, opt.id)}
                  title={opt.hint}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {hasFveAndZue && (
            <div className="vyrobna-subtype-wrap">
              <span className="field-label">Zapojení FVE + ZUE</span>
              <div className="segmented-2">
                <button
                  id="vyrobna-sub-FVE_ZUE_SPOLECNY"
                  type="button"
                  className={`choice-btn ${selected.includes('FVE_ZUE_SPOLECNY') ? 'selected' : ''}`}
                  onClick={() => handleFveZueSubChange(param.id, 'FVE_ZUE_SPOLECNY')}
                >
                  {spolLabel}
                </button>
                <button
                  id="vyrobna-sub-FVE_ZUE_SAMOSTATNE"
                  type="button"
                  className={`choice-btn ${selected.includes('FVE_ZUE_SAMOSTATNE') ? 'selected' : ''}`}
                  onClick={() => handleFveZueSubChange(param.id, 'FVE_ZUE_SAMOSTATNE')}
                >
                  {samoLabel}
                </button>
              </div>
            </div>
          )}

          {hasKgj && (
            <div className="vyrobna-subtype-wrap">
              <span className="field-label">Typ generátoru</span>
              <div className="segmented-2">
                <button
                  id={`vyrobna-sub-${kgjPrimaryType}`}
                  type="button"
                  className={`choice-btn ${selected.includes(kgjPrimaryType) ? 'selected' : ''}`}
                  onClick={() => handleKgjSubChange(param.id, kgjPrimaryType)}
                >
                  {kgjPrimaryLabel}
                </button>
                <button
                  id="vyrobna-sub-KGJ_NESYNCHRONNI"
                  type="button"
                  className={`choice-btn ${selected.includes('KGJ_NESYNCHRONNI') ? 'selected' : ''}`}
                  onClick={() => handleKgjSubChange(param.id, 'KGJ_NESYNCHRONNI')}
                >
                  {kgjNesLabel}
                </button>
              </div>
            </div>
          )}
        </>
      );
    }

    if (param.selectionMode === 'single') {
      const gridClass =
        param.options.length === 3
          ? 'choice-grid-3'
          : param.options.length === 2
            ? 'segmented-2'
            : 'segmented-grid-2';

      return (
        <>
          <span className="field-label">{param.label}</span>
          <div className={gridClass}>
            {param.options.map((opt) => {
              const isSelected = selected.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  id={`param-${param.id}-${opt.id}`}
                  type="button"
                  className={`choice-btn ${isSelected ? 'selected' : ''}`}
                  onClick={() => handleSingleChange(param.id, opt.id)}
                  title={opt.hint}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </>
      );
    }

    return (
      <>
        <span className="field-label">{param.label}</span>
        <div className="multi-choice-grid">
          {param.options.map((opt, idx) => {
            const isSelected = selected.includes(opt.id);
            const isOddLast =
              param.options.length % 2 === 1 && idx === param.options.length - 1;
            return (
              <button
                key={opt.id}
                id={`param-${param.id}-${opt.id}`}
                type="button"
                aria-pressed={isSelected}
                className={`choice-btn ${isOddLast ? 'choice-btn-wide' : ''} ${
                  isSelected ? 'selected' : ''
                }`}
                onClick={() => handleMultiToggle(param.id, opt.id)}
                title={opt.hint}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </>
    );
  };

  return (
    <aside className="surface-card config-sticky" aria-label="Konfigurátor zdroje">
      <div className="card-header">
        <div className="config-header-title-wrap">
          <h2 className="card-title">Parametry zdroje</h2>
          <span className="config-contact-subtitle" title={contactName}>
            {contactName}
          </span>
        </div>

        <div className="row" style={{ gap: '0.2rem' }}>
          {isAdmin && onOpenFilterEditor && (
            <button
              id="btn-config-edit-filters"
              type="button"
              className="icon-btn"
              onClick={onOpenFilterEditor}
              title="Upravit filtry kontaktu"
              aria-label="Upravit filtry kontaktu"
            >
              <SlidersHorizontal size={15} />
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
            <p className="field-hint" style={{ margin: '0 0 0.65rem' }}>
              Pro tento kontakt zatím nejsou definovány žádné filtrovací parametry.
            </p>
            {isAdmin && onOpenFilterEditor && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onOpenFilterEditor}
              >
                <SlidersHorizontal size={13} />
                Nastavit filtry
              </button>
            )}
          </div>
        ) : (
          groupedBlocks.map((block, blockIdx) =>
            block.sectionTitle ? (
              <div key={`${block.sectionTitle}-${blockIdx}`} className="field-group">
                <span className="field-label">{block.sectionTitle}</span>
                <div className="vyrobna-subpanel">
                  {block.params.map((param, idx) =>
                    idx === 0 ? (
                      <React.Fragment key={param.id}>{renderParam(param)}</React.Fragment>
                    ) : (
                      <div key={param.id} className="vyrobna-subtype-wrap">
                        {renderParam(param)}
                      </div>
                    )
                  )}
                </div>
              </div>
            ) : (
              <div key={block.params[0].id} className="field-group">
                {renderParam(block.params[0])}
              </div>
            )
          )
        )}
      </div>
    </aside>
  );
};
