// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Sidebar poczty: wybór konta, przycisk "Nowa wiadomość", lista folderów
 * z licznikami nieprzeczytanych. Dostępność: <select> z etykietą, lista
 * folderów jako przyciski z aria-current.
 */
import type { MailAccount, MailFolder } from './types'
import { folderGlyph, folderLabel } from './utils'
import { Icon } from '../../lib/Icon'

interface SidebarProps {
  accounts: MailAccount[]
  activeAccountId: string | null
  onSelectAccount: (id: string) => void
  folders: MailFolder[]
  foldersLoading: boolean
  activeFolder: string
  onSelectFolder: (path: string) => void
  onCompose: () => void
  onOpenSettings: () => void
  onOpenAccount: () => void
}

export function Sidebar({
  accounts,
  activeAccountId,
  onSelectAccount,
  folders,
  foldersLoading,
  activeFolder,
  onSelectFolder,
  onCompose,
  onOpenSettings,
  onOpenAccount,
}: SidebarProps) {
  return (
    <nav className="mail-sidebar" aria-label="Konta i foldery poczty">
      <div className="mail-sidebar__head">
        <label className="sr-only" htmlFor="mail-account">
          Wybierz konto pocztowe
        </label>
        <select
          id="mail-account"
          className="mail-account-select"
          value={activeAccountId ?? ''}
          onChange={(e) => onSelectAccount(e.target.value)}
          disabled={accounts.length === 0}
        >
          {accounts.length === 0 && <option value="">Brak kont</option>}
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label || a.email}
            </option>
          ))}
        </select>

        <button
          type="button"
          className="btn btn--primary mail-sidebar__compose"
          onClick={onCompose}
          disabled={!activeAccountId}
        >
          <Icon name="plus" size={16} /> Nowa wiadomość
        </button>
      </div>

      <ul className="mail-folders" aria-label="Foldery">
        <li className="mail-folders__title" aria-hidden="true">
          Foldery
        </li>
        {foldersLoading && (
          <li className="mail-status" role="status">
            Wczytywanie folderów…
          </li>
        )}
        {!foldersLoading && folders.length === 0 && (
          <li className="mail-status">Brak folderów.</li>
        )}
        {folders.map((f) => {
          const active = f.path === activeFolder
          return (
            <li key={f.path}>
              <button
                type="button"
                className="mail-folder"
                aria-current={active ? 'true' : undefined}
                onClick={() => onSelectFolder(f.path)}
              >
                <span aria-hidden="true">{folderGlyph(f)}</span>
                <span className="mail-folder__name">{folderLabel(f)}</span>
                {!!f.unseen && f.unseen > 0 && (
                  <span
                    className="mail-folder__count"
                    aria-label={`${f.unseen} nieprzeczytanych`}
                  >
                    {f.unseen}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>

      <div className="mail-sidebar__manage">
        <button type="button" className="btn btn--ghost" onClick={onOpenAccount}>
          <Icon name="plus" size={15} /> Konto
        </button>
        <button type="button" className="btn btn--ghost" onClick={onOpenSettings}>
          <Icon name="settings" size={15} /> Ustawienia
        </button>
      </div>
    </nav>
  )
}
