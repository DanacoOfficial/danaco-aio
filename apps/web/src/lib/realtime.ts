// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Klient realtime (SSE) powłoki Danaco AiO.
 *
 * Otwiera natywne połączenie EventSource do /api/realtime/stream (z ciasteczkiem
 * sesji — `withCredentials`). Multipleksuje zdarzenia SSE do zarejestrowanych
 * słuchaczy per nazwa zdarzenia oraz raportuje zmiany stanu połączenia. Sam
 * zarządza ponownym łączeniem z narastającym opóźnieniem (backoff), bo natywny
 * EventSource ponawia połączenie, lecz nie pozwala sterować tempem ani zgłaszać
 * stanu do UI w przewidywalny sposób.
 *
 * Backend (RealtimeController) wysyła:
 *   - event: ready          (jednorazowe powitanie, data {ok:true})
 *   - event: notification   (nowe powiadomienie — kształt jak /api/notifications)
 *   - komentarze ": ping"   (keep-alive — ignorowane przez EventSource)
 *
 * Pojedyncza, współdzielona instancja (singleton) — wszystkie haki/komponenty
 * korzystają z jednego strumienia, niezależnie od liczby subskrypcji.
 */

const STREAM_URL = '/api/realtime/stream'

/** Stan połączenia realtime (do prezentacji w UI, np. wskaźnik „na żywo”). */
export type RealtimeStatus = 'connecting' | 'open' | 'closed'

type EventListener = (data: unknown) => void
type StatusListener = (status: RealtimeStatus) => void

/** Maksymalne opóźnienie ponawiania (ms) — backoff narasta do tej wartości. */
const MAX_BACKOFF_MS = 30_000
const BASE_BACKOFF_MS = 1_000

class RealtimeClient {
  private source: EventSource | null = null
  private status: RealtimeStatus = 'closed'
  private attempt = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private stopped = true

  /** Słuchacze zdarzeń wg nazwy zdarzenia SSE. */
  private readonly listeners = new Map<string, Set<EventListener>>()
  /** Słuchacze zmian stanu połączenia. */
  private readonly statusListeners = new Set<StatusListener>()
  /**
   * Nazwy zdarzeń, na które podpięto natywny handler bieżącej instancji EventSource.
   * Czyszczone przy każdym (re)connect — handlery są per-instancja strumienia.
   */
  private readonly boundEvents = new Set<string>()

  /** Liczba aktywnych subskrypcji — strumień żyje, dopóki ktoś słucha. */
  private refCount = 0

  /**
   * Subskrybuje zdarzenie SSE o danej nazwie. Zwraca funkcję odsubskrybowania.
   * Pierwsza subskrypcja otwiera strumień; ostatnie odsubskrybowanie go zamyka.
   */
  on(event: string, cb: EventListener): () => void {
    let set = this.listeners.get(event)
    if (!set) {
      set = new Set()
      this.listeners.set(event, set)
    }
    set.add(cb)
    this.refCount++
    this.ensureOpen()
    this.bindNativeEvent(event)

    return () => {
      const s = this.listeners.get(event)
      if (s) {
        s.delete(cb)
        if (s.size === 0) this.listeners.delete(event)
      }
      this.refCount = Math.max(0, this.refCount - 1)
      if (this.refCount === 0) this.close()
    }
  }

  /** Subskrybuje zmiany stanu połączenia. Natychmiast zgłasza bieżący stan. */
  onStatus(cb: StatusListener): () => void {
    this.statusListeners.add(cb)
    cb(this.status)
    return () => {
      this.statusListeners.delete(cb)
    }
  }

  /** Bieżący stan połączenia. */
  getStatus(): RealtimeStatus {
    return this.status
  }

  // ---------- wewnętrzne ----------

  private setStatus(next: RealtimeStatus): void {
    if (this.status === next) return
    this.status = next
    for (const cb of this.statusListeners) {
      try {
        cb(next)
      } catch {
        /* słuchacz stanu nie może wywrócić klienta */
      }
    }
  }

  private ensureOpen(): void {
    this.stopped = false
    if (this.source || this.reconnectTimer) return
    this.connect()
  }

  private connect(): void {
    if (typeof EventSource === 'undefined') {
      // Środowisko bez EventSource (np. SSR/testy) — nie próbujemy łączyć.
      this.setStatus('closed')
      return
    }
    this.setStatus('connecting')
    const es = new EventSource(STREAM_URL, { withCredentials: true })
    this.source = es
    // Nowa instancja strumienia — żadne zdarzenia nie są jeszcze podpięte.
    this.boundEvents.clear()

    es.onopen = () => {
      this.attempt = 0
      this.setStatus('open')
    }

    es.onerror = () => {
      // EventSource sam ponawia, lecz my przejmujemy kontrolę nad tempem:
      // zamykamy bieżące połączenie i planujemy własny reconnect z backoffem.
      es.close()
      if (this.source === es) this.source = null
      if (this.stopped) {
        this.setStatus('closed')
        return
      }
      this.setStatus('connecting')
      this.scheduleReconnect()
    }

    // Podepnij natywne handlery dla już zarejestrowanych typów zdarzeń.
    for (const event of this.listeners.keys()) {
      this.attachNative(es, event)
    }
  }

  /** Dopina natywny handler EventSource dla nazwanego zdarzenia (raz na strumień). */
  private bindNativeEvent(event: string): void {
    if (!this.source) return
    this.attachNative(this.source, event)
  }

  private attachNative(es: EventSource, event: string): void {
    // Handler dopinamy najwyżej raz na instancję strumienia (unikamy duplikatów
    // dyspozycji). Po reconnetcie zbiór jest czyszczony i podpinamy ponownie.
    if (this.boundEvents.has(event)) return
    // addEventListener z własną nazwą zdarzenia typuje callback jako Event —
    // dla SSE jest to MessageEvent z polem `data` (string). Rzutujemy bezpiecznie.
    es.addEventListener(event, (ev: Event) => {
      const data = (ev as MessageEvent).data
      this.dispatch(event, typeof data === 'string' ? data : String(data))
    })
    this.boundEvents.add(event)
  }

  private dispatch(event: string, raw: string): void {
    const set = this.listeners.get(event)
    if (!set || set.size === 0) return
    let data: unknown = raw
    try {
      data = JSON.parse(raw)
    } catch {
      // Treść nie-JSON przekazujemy surowo.
    }
    for (const cb of set) {
      try {
        cb(data)
      } catch {
        /* błąd słuchacza nie może przerwać dostarczania pozostałym */
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.stopped) return
    const delay = Math.min(BASE_BACKOFF_MS * 2 ** this.attempt, MAX_BACKOFF_MS)
    this.attempt++
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (this.stopped || this.refCount === 0) return
      this.connect()
    }, delay)
  }

  private close(): void {
    this.stopped = true
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.source) {
      this.source.close()
      this.source = null
    }
    this.attempt = 0
    this.setStatus('closed')
  }
}

/** Współdzielona instancja klienta realtime. */
export const realtime = new RealtimeClient()
