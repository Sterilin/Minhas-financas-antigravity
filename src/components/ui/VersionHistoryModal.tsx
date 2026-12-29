import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, History, X } from 'lucide-react';
import { APP_VERSION } from '@/config/appConfig';
import { RELEASE_CHANGE_LABELS, RELEASE_NOTES, type ReleaseChangeKind } from '@/config/releaseNotes';
import './VersionHistoryModal.css';

interface VersionHistoryModalProps {
  open: boolean;
  onClose: () => void;
}

const KIND_PILL_CLASS: Record<ReleaseChangeKind, string> = {
  new: 'glass-pill-balance',
  improved: 'glass-pill-income',
  fixed: 'glass-pill-warning',
};

function formatReleaseDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  if (!year || !month || !day) return isoDate;
  return `${day}/${month}/${year}`;
}

export function VersionHistoryModal({ open, onClose }: VersionHistoryModalProps) {
  const [expandedVersions, setExpandedVersions] = useState<string[]>(() =>
    RELEASE_NOTES[0] ? [RELEASE_NOTES[0].version] : [],
  );

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (open && RELEASE_NOTES[0]) {
      setExpandedVersions([RELEASE_NOTES[0].version]);
    }
  }, [open]);

  if (!open) return null;

  const allExpanded = expandedVersions.length === RELEASE_NOTES.length;

  const toggleVersion = (version: string) => {
    setExpandedVersions((prev) =>
      prev.includes(version) ? prev.filter((item) => item !== version) : [...prev, version],
    );
  };

  const handleToggleAll = () => {
    if (allExpanded) {
      setExpandedVersions(RELEASE_NOTES[0] ? [RELEASE_NOTES[0].version] : []);
    } else {
      setExpandedVersions(RELEASE_NOTES.map((entry) => entry.version));
    }
  };

  return createPortal(
    <div
      className="vh-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="vh-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="version-history-title"
      >
        <header className="vh-header">
          <div className="vh-header-left">
            <span className="vh-header-icon" aria-hidden="true">
              <History size={18} strokeWidth={2} />
            </span>
            <div>
              <div className="vh-title-row">
                <h2 id="version-history-title" className="vh-title">
                  Histórico de Versões
                </h2>
                <span className="glass-pill glass-pill-balance vh-current-pill">
                  v{APP_VERSION}
                </span>
              </div>
              <p className="vh-subtitle">Acompanhe as melhorias e novidades do aplicativo.</p>
            </div>
          </div>

          <button
            type="button"
            className="glass-icon-btn vh-close-btn"
            aria-label="Fechar histórico de versões"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="vh-body">
          <ol className="vh-timeline" aria-label="Linha do tempo de versões">
            {RELEASE_NOTES.map((entry, index) => {
              const isCurrent = index === 0;
              const isExpanded = expandedVersions.includes(entry.version);
              const contentId = `vh-entry-${entry.version.replace(/\./g, '-')}`;

              return (
                <li
                  key={entry.version}
                  className={`vh-item${isCurrent ? ' vh-item-current' : ''}`}
                >
                  <span className="vh-node" aria-hidden="true" />
                  <div className="vh-card">
                    <button
                      type="button"
                      className="vh-item-trigger"
                      aria-expanded={isExpanded}
                      aria-controls={contentId}
                      onClick={() => toggleVersion(entry.version)}
                    >
                      <div className="vh-item-heading">
                        <div className="vh-item-meta">
                          <span className="vh-version-tag">v{entry.version}</span>
                          {isCurrent && (
                            <span className="glass-pill glass-pill-balance vh-badge">Atual</span>
                          )}
                          <span className="vh-date">{formatReleaseDate(entry.date)}</span>
                        </div>
                        <span className="vh-entry-title">{entry.title}</span>
                      </div>
                      <ChevronDown
                        size={16}
                        className={`vh-chevron${isExpanded ? ' vh-chevron-open' : ''}`}
                        aria-hidden="true"
                      />
                    </button>

                    {isExpanded && (
                      <div id={contentId} className="vh-item-content">
                        <p className="vh-summary">{entry.summary}</p>
                        <ul className="vh-changes-list">
                          {entry.changes.map((change, changeIndex) => (
                            <li key={changeIndex} className="vh-change-row">
                              <span
                                className={`glass-pill vh-change-kind ${KIND_PILL_CLASS[change.kind]}`}
                              >
                                {RELEASE_CHANGE_LABELS[change.kind]}
                              </span>
                              <span className="vh-change-text">{change.text}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <footer className="vh-footer">
          <span className="vh-footer-count">{RELEASE_NOTES.length} versões registradas</span>
          <button type="button" className="glass-button vh-toggle-all-btn" onClick={handleToggleAll}>
            {allExpanded ? 'Recolher anteriores' : 'Expandir todas'}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
