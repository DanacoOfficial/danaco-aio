// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Wspólne prymitywy UI panelu admina: toasty (powiadomienia), modal i okno
 * potwierdzenia. Bez nowych zależności — własny lekki kontekst React.
 *
 * Dostępność:
 *  - Toasty w kontenerze role="status" aria-live="polite".
 *  - Modal: role="dialog" aria-modal, pułapka focusa (Tab/Shift+Tab),
 *    zamknięcie klawiszem Escape, focus na pierwszym elemencie, przywrócenie
 *    focusa po zamknięciu.
 *  - Wszystkie elementy klikalne to <button> z widocznym :focus-visible.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

// ===================== Toasty =====================

type ToastKind = 'success' | 'error' | 'info'
interface Toast {
  id: number
  kind: ToastKind
  message: string
}

interface ToastApi {
  success: (message: string) => void
  error: (message: string) => void
  info: (message: string) => void
}

const ToastContext = createContext<ToastApi | null>(null)

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast musi być użyty wewnątrz <ToastProvider>')
  return ctx
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(1)

  const remove = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id))
  }, [])

  const push = useCallback(
    (kind: ToastKind, message: string) => {
      const id = nextId.current++
      setToasts((list) => [...list, { id, kind, message }])
      window.setTimeout(() => remove(id), 5000)
    },
    [remove],
  )

  const apiValue = useMemo<ToastApi>(
    () => ({
      success: (m) => push('success', m),
      error: (m) => push('error', m),
      info: (m) => push('info', m),
    }),
    [push],
  )

  return (
    <ToastContext.Provider value={apiValue}>
      {children}
      <div className="admin-toasts" role="status" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className={`admin-toast admin-toast--${t.kind}`}>
            <span className="admin-toast__msg">{t.message}</span>
            <button
              type="button"
              className="admin-toast__close"
              aria-label="Zamknij powiadomienie"
              onClick={() => remove(t.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

// ===================== Modal =====================

const FOCUSABLE =
  'a[href],button:not([disabled]),textarea,input,select,[tabindex]:not([tabindex="-1"])'

export function Modal({
  title,
  onClose,
  children,
  labelledBy = 'admin-modal-title',
  wide = false,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  labelledBy?: string
  wide?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const previouslyFocused = useRef<HTMLElement | null>(null)

  useEffect(() => {
    previouslyFocused.current = document.activeElement as HTMLElement | null
    const node = ref.current
    if (node) {
      const first = node.querySelector<HTMLElement>(FOCUSABLE)
      first?.focus()
    }
    return () => previouslyFocused.current?.focus?.()
  }, [])

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key !== 'Tab') return
    const node = ref.current
    if (!node) return
    const items = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement,
    )
    if (items.length === 0) return
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={ref}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        onKeyDown={onKeyDown}
        style={wide ? { maxWidth: 640 } : undefined}
      >
        <div className="admin-modal__head">
          <h2 className="modal__title" id={labelledBy}>
            {title}
          </h2>
          <button
            type="button"
            className="admin-modal__x"
            aria-label="Zamknij okno"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

// ===================== Potwierdzenie =====================

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Usuń',
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string
  message: string
  confirmLabel?: string
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Modal title={title} onClose={onCancel} labelledBy="admin-confirm-title">
      <p style={{ color: 'var(--fg-muted)', margin: '0 0 8px' }}>{message}</p>
      <div className="modal__actions">
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>
          Anuluj
        </button>
        <button type="button" className="btn admin-btn--danger" onClick={onConfirm} disabled={busy}>
          {busy ? 'Proszę czekać…' : confirmLabel}
        </button>
      </div>
    </Modal>
  )
}

// ===================== Stany sekcji (loading/empty/error) =====================

export function SectionState({
  loading,
  error,
  empty,
  emptyText,
  onRetry,
  children,
}: {
  loading: boolean
  error: string | null
  empty: boolean
  emptyText: string
  onRetry?: () => void
  children: ReactNode
}) {
  if (loading) {
    return (
      <div className="admin-state" role="status" aria-live="polite">
        Wczytywanie…
      </div>
    )
  }
  if (error) {
    return (
      <div className="alert alert--error" role="alert">
        {error}
        {onRetry && (
          <>
            {' '}
            <button type="button" className="admin-linkbtn" onClick={onRetry}>
              Spróbuj ponownie
            </button>
          </>
        )}
      </div>
    )
  }
  if (empty) {
    return <div className="admin-state admin-state--empty">{emptyText}</div>
  }
  return <>{children}</>
}
