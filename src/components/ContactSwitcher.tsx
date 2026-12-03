import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  Copy,
  Edit3,
  FilePlus2,
  Layers,
  Lock,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { ContactProfile } from '../types';

interface ContactSwitcherProps {
  contacts: ContactProfile[];
  activeContactId: string;
  isAdmin: boolean;
  onSelectContact: (contactId: string) => void;
  onCreateContact: (input: {
    name: string;
    mode: 'empty' | 'copy';
    sourceContactId?: string;
    includeItems?: boolean;
  }) => Promise<void>;
  onRenameContact: (contactId: string, newName: string) => Promise<void>;
  onDeleteContact: (contactId: string) => Promise<void>;
  onOpenFilterEditor: () => void;
  onRequestAdminLogin: () => void;
}

export const ContactSwitcher: React.FC<ContactSwitcherProps> = ({
  contacts,
  activeContactId,
  isAdmin,
  onSelectContact,
  onCreateContact,
  onRenameContact,
  onDeleteContact,
  onOpenFilterEditor,
  onRequestAdminLogin,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [createMode, setCreateMode] = useState<'empty' | 'copy'>('copy');
  const [sourceContactId, setSourceContactId] = useState(activeContactId);
  const [includeItems, setIncludeItems] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const [renameTarget, setRenameTarget] = useState<{ id: string; name: string } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [renameError, setRenameError] = useState('');

  const containerRef = useRef<HTMLDivElement>(null);

  const activeContact = contacts.find((c) => c.id === activeContactId) ?? contacts[0];

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!createModalOpen && !renameTarget) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCreateModalOpen(false);
        setRenameTarget(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [createModalOpen, renameTarget]);

  const openCreateModal = () => {
    setMenuOpen(false);
    setNewName('');
    setCreateMode('copy');
    setSourceContactId(activeContact?.id || contacts[0]?.id || '');
    setIncludeItems(true);
    setCreateError('');
    setCreateModalOpen(true);
  };

  const openRenameModal = (contact: ContactProfile) => {
    setMenuOpen(false);
    setRenameError('');
    setRenameTarget({ id: contact.id, name: contact.name });
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setCreateError('Zadejte název kontaktu.');
      return;
    }
    setCreating(true);
    setCreateError('');
    try {
      await onCreateContact({
        name: trimmed,
        mode: createMode,
        sourceContactId: createMode === 'copy' ? sourceContactId : undefined,
        includeItems: createMode === 'copy' ? includeItems : false,
      });
      setCreateModalOpen(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Nepodařilo se vytvořit kontakt.');
    } finally {
      setCreating(false);
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    const trimmed = renameTarget.name.trim();
    if (!trimmed) {
      setRenameError('Zadejte název kontaktu.');
      return;
    }
    setRenaming(true);
    setRenameError('');
    try {
      await onRenameContact(renameTarget.id, trimmed);
      setRenameTarget(null);
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : 'Nepodařilo se přejmenovat kontakt.');
    } finally {
      setRenaming(false);
    }
  };

  const handleDeleteClick = async (contact: ContactProfile) => {
    if (contact.isDefault) return;
    const ok = window.confirm(
      `Opravdu chcete odstranit kontakt „${contact.name}“ včetně všech jeho podmínek?`
    );
    if (!ok) return;
    setMenuOpen(false);
    await onDeleteContact(contact.id);
  };

  return (
    <div className="contact-switcher" ref={containerRef}>
      <button
        id="btn-contact-switcher"
        type="button"
        className={`contact-switcher-btn ${menuOpen ? 'open' : ''}`}
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        title={activeContact?.name || 'Vybrat kontakt'}
      >
        <Layers size={14} className="contact-switcher-icon" />
        <span className="contact-switcher-label">{activeContact?.name || 'Kontakt'}</span>
        <ChevronDown size={14} className="contact-switcher-caret" />
      </button>

      {menuOpen && (
        <div className="contact-menu" role="menu" aria-label="Výběr kontaktu">
          <div className="contact-menu-header">Nastavení podmínek</div>

          <div className="contact-menu-list">
            {contacts.map((c) => {
              const isActive = c.id === activeContact?.id;
              return (
                <div
                  key={c.id}
                  className={`contact-menu-row ${isActive ? 'active' : ''}`}
                >
                  <button
                    id={`btn-select-contact-${c.id}`}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isActive}
                    className="contact-menu-select"
                    onClick={() => {
                      onSelectContact(c.id);
                      setMenuOpen(false);
                    }}
                  >
                    <span className="contact-menu-check">
                      {isActive && <Check size={14} />}
                    </span>
                    <span className="contact-menu-name">{c.name}</span>
                  </button>

                  {isAdmin && (
                    <div className="contact-menu-row-actions">
                      <button
                        id={`btn-rename-contact-${c.id}`}
                        type="button"
                        className="icon-btn sm"
                        onClick={() => openRenameModal(c)}
                        title={`Přejmenovat „${c.name}“`}
                        aria-label={`Přejmenovat ${c.name}`}
                      >
                        <Edit3 size={13} />
                      </button>
                      {!c.isDefault && (
                        <button
                          id={`btn-delete-contact-${c.id}`}
                          type="button"
                          className="icon-btn sm danger"
                          onClick={() => {
                            void handleDeleteClick(c);
                          }}
                          title={`Smazat „${c.name}“`}
                          aria-label={`Smazat ${c.name}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="contact-menu-footer">
            {isAdmin ? (
              <>
                <button
                  id="btn-add-contact"
                  type="button"
                  className="contact-menu-action accent"
                  onClick={openCreateModal}
                >
                  <Plus size={14} />
                  Přidat kontakt
                </button>
                <button
                  id="btn-open-filter-editor-menu"
                  type="button"
                  className="contact-menu-action"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenFilterEditor();
                  }}
                >
                  <SlidersHorizontal size={14} />
                  Upravit filtry
                </button>
              </>
            ) : (
              <button
                id="btn-contact-admin-login"
                type="button"
                className="contact-menu-action"
                onClick={() => {
                  setMenuOpen(false);
                  onRequestAdminLogin();
                }}
              >
                <Lock size={13} />
                Správa kontaktů (přihlášení)
              </button>
            )}
          </div>
        </div>
      )}

      {createModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-contact-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setCreateModalOpen(false);
            }}
          >
            <form className="modal-panel modal-panel-sm" onSubmit={handleCreateSubmit}>
              <div className="modal-header">
                <h3 id="create-contact-title" className="modal-title-with-icon">
                  <Plus size={17} />
                  Nový kontakt
                </h3>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setCreateModalOpen(false)}
                  aria-label="Zavřít"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="modal-body">
                <div className="field-group">
                  <label className="field-label" htmlFor="input-new-contact-name">
                    Název kontaktu *
                  </label>
                  <input
                    id="input-new-contact-name"
                    type="text"
                    className="text-input"
                    value={newName}
                    onChange={(e) => {
                      setNewName(e.target.value);
                      if (createError) setCreateError('');
                    }}
                    placeholder="Např. Kontakt 55/2 nebo EG.D"
                    maxLength={120}
                    autoFocus
                    required
                  />
                </div>

                <div className="field-group">
                  <span className="field-label">Výchozí obsah</span>
                  <div className="contact-create-modes">
                    <button
                      id="btn-contact-mode-empty"
                      type="button"
                      className={`choice-btn contact-mode-btn ${createMode === 'empty' ? 'selected' : ''}`}
                      onClick={() => setCreateMode('empty')}
                    >
                      <FilePlus2 size={15} />
                      <span>Prázdný kontakt</span>
                    </button>
                    <button
                      id="btn-contact-mode-copy"
                      type="button"
                      className={`choice-btn contact-mode-btn ${createMode === 'copy' ? 'selected' : ''}`}
                      onClick={() => setCreateMode('copy')}
                    >
                      <Copy size={15} />
                      <span>Kopie existujícího</span>
                    </button>
                  </div>
                </div>

                {createMode === 'copy' && (
                  <div className="vyrobna-subpanel">
                    <div className="field-group">
                      <label className="field-label" htmlFor="select-copy-source-contact">
                        Zdrojový kontakt
                      </label>
                      <select
                        id="select-copy-source-contact"
                        className="select-input"
                        value={sourceContactId}
                        onChange={(e) => setSourceContactId(e.target.value)}
                      >
                        {contacts.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <label className="flag-toggle">
                      <input
                        id="chk-copy-contact-items"
                        type="checkbox"
                        checked={includeItems}
                        onChange={(e) => setIncludeItems(e.target.checked)}
                      />
                      <span>Zkopírovat i všechny podmínky (jinak jen filtry a skupiny)</span>
                    </label>
                  </div>
                )}

                {createError && (
                  <div className="reg-alert danger" style={{ marginTop: '0.75rem' }} role="alert">
                    <span>{createError}</span>
                  </div>
                )}
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setCreateModalOpen(false)}
                >
                  Zrušit
                </button>
                <button
                  id="btn-submit-create-contact"
                  type="submit"
                  className="btn btn-accent"
                  disabled={creating}
                >
                  {creating ? 'Vytvářím…' : 'Vytvořit'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {renameTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rename-contact-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setRenameTarget(null);
            }}
          >
            <form className="modal-panel modal-panel-sm" onSubmit={handleRenameSubmit}>
              <div className="modal-header">
                <h3 id="rename-contact-title" className="modal-title-with-icon">
                  <Edit3 size={17} />
                  Přejmenovat kontakt
                </h3>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setRenameTarget(null)}
                  aria-label="Zavřít"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="modal-body">
                <div className="field-group">
                  <label className="field-label" htmlFor="input-rename-contact-name">
                    Název kontaktu *
                  </label>
                  <input
                    id="input-rename-contact-name"
                    type="text"
                    className="text-input"
                    value={renameTarget.name}
                    onChange={(e) => {
                      setRenameTarget({ ...renameTarget, name: e.target.value });
                      if (renameError) setRenameError('');
                    }}
                    maxLength={120}
                    autoFocus
                    required
                  />
                </div>

                {renameError && (
                  <div className="reg-alert danger" role="alert">
                    <span>{renameError}</span>
                  </div>
                )}
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setRenameTarget(null)}
                >
                  Zrušit
                </button>
                <button
                  id="btn-submit-rename-contact"
                  type="submit"
                  className="btn btn-accent"
                  disabled={renaming}
                >
                  {renaming ? 'Ukládám…' : 'Uložit'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};
