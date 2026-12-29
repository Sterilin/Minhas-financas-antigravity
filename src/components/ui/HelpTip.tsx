import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle, X } from 'lucide-react';
import './HelpTip.css';

interface HelpTipProps {
  /** Rótulo curto usado para acessibilidade (ex.: "Runway"). */
  label: string;
  /** Título opcional exibido no topo do popover. */
  title?: string;
  /** Conteúdo explicativo exibido ao abrir o popover. */
  children: ReactNode;
  /** Tamanho do ícone discreto. */
  size?: 'sm' | 'md';
  className?: string;
}

interface PopoverCoords {
  top: number;
  left: number;
  placement: 'bottom' | 'top';
}

const POPOVER_GAP = 8;
const VIEWPORT_PADDING = 12;

export function HelpTip({ label, title, children, size = 'sm', className }: HelpTipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();
  const titleId = useId();

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const popoverWidth = Math.min(320, window.innerWidth - VIEWPORT_PADDING * 2);
    const measuredHeight = popoverRef.current?.offsetHeight ?? 140;

    let left = rect.left + rect.width / 2 - popoverWidth / 2;
    left = Math.max(
      VIEWPORT_PADDING,
      Math.min(left, window.innerWidth - popoverWidth - VIEWPORT_PADDING),
    );

    const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_PADDING;
    const spaceAbove = rect.top - VIEWPORT_PADDING;

    const shouldOpenAbove = spaceBelow < measuredHeight + POPOVER_GAP && spaceAbove > spaceBelow;
    const placement: 'bottom' | 'top' = shouldOpenAbove ? 'top' : 'bottom';
    const top = shouldOpenAbove
      ? Math.max(VIEWPORT_PADDING, rect.top - measuredHeight - POPOVER_GAP)
      : Math.min(
          window.innerHeight - measuredHeight - VIEWPORT_PADDING,
          rect.bottom + POPOVER_GAP,
        );

    setCoords({ top, left, placement });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);
    return () => window.cancelAnimationFrame(rafId);
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleReposition = () => updatePosition();

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updatePosition]);

  const iconSize = size === 'md' ? 16 : 14;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`help-tip-trigger help-tip-trigger-${size}${className ? ` ${className}` : ''}`}
        aria-label={`Ajuda sobre ${label}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? popoverId : undefined}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((prev) => !prev);
        }}
      >
        <HelpCircle size={iconSize} strokeWidth={1.85} aria-hidden="true" />
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            aria-modal="false"
            aria-labelledby={title ? titleId : undefined}
            aria-label={title ? undefined : `Ajuda sobre ${label}`}
            className={`help-tip-popover help-tip-popover-${coords?.placement ?? 'bottom'}`}
            style={{
              top: coords ? `${coords.top}px` : '-9999px',
              left: coords ? `${coords.left}px` : '-9999px',
              visibility: coords ? 'visible' : 'hidden',
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="help-tip-header">
              <strong id={titleId} className="help-tip-title">
                {title ?? label}
              </strong>
              <button
                type="button"
                className="help-tip-close"
                aria-label="Fechar ajuda"
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                <X size={13} strokeWidth={2} />
              </button>
            </div>
            <div className="help-tip-body">{children}</div>
          </div>,
          document.body,
        )}
    </>
  );
}
