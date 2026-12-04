// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Danaco AiO — „przeglądarka w hubie” (realna, wielokartowa).
 *
 * Pozwala otwierać dowolne strony WWW *wewnątrz* huba (portal kontrahenta, panel
 * banku, dokumentacja) zachowując kontrolę powłoki nad nawigacją i bezpieczeństwem.
 * Każda karta to osobny `WebContentsView` (następca `BrowserView`), całkowicie
 * odizolowany od aplikacji web huba i od procesu Node.
 *
 * Funkcje: navigate(url), back/forward/reload/stop, wiele kart (taby), pasek
 * adresu (stan tytułu/URL/postępu przekazywany push-em do renderera).
 *
 * BEZPIECZEŃSTWO (krytyczne):
 *   - osadzona treść NIGDY nie dostaje preload z mostem agenta (window.danaco) —
 *     tylko zaufana aplikacja web huba ma do niego dostęp;
 *   - contextIsolation:true, nodeIntegration:false, sandbox:true, webviewTag:false;
 *   - window.open / target=_blank → przeglądarka systemowa (deny w handlerze);
 *   - osobna partycja sesji per-karta (izolacja ciasteczek);
 *   - dozwolone wyłącznie schematy http/https (blokada file:, data: itp.).
 */

import { WebContentsView, shell } from 'electron';
import type { BrowserWindow, Rectangle } from 'electron';
import { randomUUID } from 'node:crypto';

/** Dozwolone schematy nawigacji w przeglądarce huba. */
const ALLOWED_SCHEMES = new Set(['http:', 'https:']);

/** Stan pojedynczej karty wystawiany do renderera (pasek adresu/tytuł). */
export interface HubTabState {
  id: string;
  url: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  loading: boolean;
  active: boolean;
}

/** Opcje utworzenia karty przeglądarki w hubie. */
export interface HubBrowserTabOptions {
  /** Początkowy adres do załadowania (http/https). */
  url: string;
  /** Obszar (w pikselach okna), w którym renderuje się widok. */
  bounds: Rectangle;
  /**
   * Nazwa partycji sesji. Każda karta domyślnie dostaje własną partycję
   * w pamięci, aby ciasteczka i cache nie wyciekały między stronami.
   */
  partition?: string;
}

/** Wewnętrzny rekord karty. */
interface TabRecord {
  id: string;
  view: WebContentsView;
}

/** Sprawdza, czy URL ma dozwolony schemat. */
function isAllowedUrl(url: string): boolean {
  try {
    return ALLOWED_SCHEMES.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

/**
 * Menedżer przeglądarki w hubie — zarządza kartami, aktywną kartą, nawigacją
 * i obszarem renderowania. Jedna instancja na okno huba.
 *
 * `onTabsChanged` jest wołane przy każdej zmianie stanu kart (do push-a IPC,
 * patrz `main.ts`), dzięki czemu UI huba (pasek kart + adres) jest zawsze świeże.
 */
export class HubBrowserManager {
  private readonly parent: BrowserWindow;
  private readonly tabs = new Map<string, TabRecord>();
  private activeId: string | null = null;
  private bounds: Rectangle;
  private visible = true;
  private readonly onTabsChanged?: (tabs: HubTabState[]) => void;

  constructor(
    parent: BrowserWindow,
    initialBounds: Rectangle,
    onTabsChanged?: (tabs: HubTabState[]) => void,
  ) {
    this.parent = parent;
    this.bounds = initialBounds;
    this.onTabsChanged = onTabsChanged;
  }

  /** Otwiera nową kartę i czyni ją aktywną. Zwraca jej identyfikator. */
  openTab(options: HubBrowserTabOptions): string {
    const id = randomUUID();
    const partition = options.partition ?? `in-memory:hub-tab-${id}`;

    const view = new WebContentsView({
      webPreferences: {
        // Pełna izolacja — osadzona strona to treść NIEZAUFANA.
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: false,
        // Świadomie BEZ preload: brak mostu do agenta dla obcych stron.
        partition,
      },
    });

    // window.open / nowe okna → przeglądarka systemowa.
    view.webContents.setWindowOpenHandler(({ url }) => {
      if (isAllowedUrl(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });

    // Blokada nawigacji do niedozwolonych schematów (file:, data: itp.).
    view.webContents.on('will-navigate', (event, url) => {
      if (!isAllowedUrl(url)) {
        event.preventDefault();
        if (/^https?:/i.test(url)) void shell.openExternal(url);
      }
    });

    // Zmiany stanu → odświeżenie paska adresu/kart.
    const emit = (): void => this.emitState();
    view.webContents.on('page-title-updated', emit);
    view.webContents.on('did-navigate', emit);
    view.webContents.on('did-navigate-in-page', emit);
    view.webContents.on('did-start-loading', emit);
    view.webContents.on('did-stop-loading', emit);

    this.tabs.set(id, { id, view });
    this.parent.contentView.addChildView(view);

    if (isAllowedUrl(options.url)) {
      void view.webContents.loadURL(options.url).catch((err: unknown) => {
        // eslint-disable-next-line no-console
        console.error('[danaco-desktop] Karta huba: błąd ładowania', options.url, err);
      });
    }

    this.activate(id);
    return id;
  }

  /** Zamyka kartę i zwalnia jej zasoby. */
  closeTab(id: string): void {
    const rec = this.tabs.get(id);
    if (!rec) return;
    this.parent.contentView.removeChildView(rec.view);
    rec.view.webContents.close();
    this.tabs.delete(id);
    if (this.activeId === id) {
      const next = this.tabs.keys().next();
      this.activeId = next.done ? null : next.value;
      this.layout();
    }
    this.emitState();
  }

  /** Ustawia aktywną kartę (pokazuje ją, chowa pozostałe). */
  activate(id: string): void {
    if (!this.tabs.has(id)) return;
    this.activeId = id;
    this.layout();
    this.emitState();
  }

  /** Ładuje URL w aktywnej (lub wskazanej) karcie. */
  navigate(url: string, id: string | null = this.activeId): void {
    if (!id) return;
    const rec = this.tabs.get(id);
    if (!rec) return;
    if (!isAllowedUrl(url)) return;
    void rec.view.webContents.loadURL(url).catch(() => undefined);
  }

  back(id: string | null = this.activeId): void {
    this.withTab(id, (wc) => {
      if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    });
  }

  forward(id: string | null = this.activeId): void {
    this.withTab(id, (wc) => {
      if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
    });
  }

  reload(id: string | null = this.activeId): void {
    this.withTab(id, (wc) => wc.reload());
  }

  stop(id: string | null = this.activeId): void {
    this.withTab(id, (wc) => wc.stop());
  }

  /** Aktualizuje obszar renderowania (po zmianie układu/rozmiaru okna). */
  setBounds(bounds: Rectangle): void {
    this.bounds = bounds;
    this.layout();
  }

  /** Pokazuje/chowa całą przeglądarkę (np. gdy hub przełącza widok). */
  setVisible(visible: boolean): void {
    this.visible = visible;
    this.layout();
  }

  /** Zwraca aktualny stan wszystkich kart. */
  listTabs(): HubTabState[] {
    return [...this.tabs.values()].map((rec) => this.tabState(rec));
  }

  /** Zwalnia wszystkie karty (przy zamykaniu okna). */
  destroy(): void {
    for (const id of [...this.tabs.keys()]) this.closeTab(id);
  }

  // --- wewnętrzne ---

  private withTab(id: string | null, fn: (wc: WebContentsView['webContents']) => void): void {
    if (!id) return;
    const rec = this.tabs.get(id);
    if (rec) fn(rec.view.webContents);
  }

  /** Pozycjonuje karty: aktywna w obszarze, reszta poza ekranem. */
  private layout(): void {
    const hidden: Rectangle = { x: 0, y: 0, width: 0, height: 0 };
    for (const rec of this.tabs.values()) {
      const show = this.visible && rec.id === this.activeId;
      rec.view.setBounds(show ? this.bounds : hidden);
    }
  }

  private tabState(rec: TabRecord): HubTabState {
    const wc = rec.view.webContents;
    return {
      id: rec.id,
      url: wc.getURL(),
      title: wc.getTitle(),
      canGoBack: wc.navigationHistory.canGoBack(),
      canGoForward: wc.navigationHistory.canGoForward(),
      loading: wc.isLoading(),
      active: rec.id === this.activeId,
    };
  }

  private emitState(): void {
    this.onTabsChanged?.(this.listTabs());
  }
}

/* ------------------------------------------------------------------ *
 * Pomocnicze funkcje niskopoziomowe (zachowane dla kompatybilności).
 * Pozwalają tworzyć pojedynczy WebContentsView bez menedżera kart.
 * ------------------------------------------------------------------ */

/** Tworzy i podpina pojedynczą kartę przeglądarki do okna huba. */
export function createHubBrowserTab(parent: BrowserWindow, options: HubBrowserTabOptions): WebContentsView {
  const partition = options.partition ?? 'in-memory:hub-browser';

  const view = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      partition,
    },
  });

  view.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  parent.contentView.addChildView(view);
  view.setBounds(options.bounds);
  if (isAllowedUrl(options.url)) {
    void view.webContents.loadURL(options.url).catch((err: unknown) => {
      // eslint-disable-next-line no-console
      console.error('[danaco-desktop] Karta huba: błąd ładowania', options.url, err);
    });
  }

  return view;
}

/** Aktualizuje obszar renderowania pojedynczej karty. */
export function setHubBrowserTabBounds(view: WebContentsView, bounds: Rectangle): void {
  view.setBounds(bounds);
}

/** Odpina i zwalnia pojedynczą kartę przeglądarki z okna huba. */
export function destroyHubBrowserTab(parent: BrowserWindow, view: WebContentsView): void {
  parent.contentView.removeChildView(view);
  view.webContents.close();
}
