// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Icon } from '../lib/Icon'

interface Props {
  /** Nazwa kontekstu (np. modułu) do komunikatu. */
  name?: string
  children: ReactNode
}
interface State {
  error: Error | null
}

/**
 * ErrorBoundary — łapie błędy renderowania poddrzewa i pokazuje czytelny fallback
 * z przyciskiem ponowienia, zamiast białego ekranu (audyt: brak ErrorBoundary => crash = biel).
 * Resetuje się po zmianie `key` (np. trasy) lub po kliknięciu „Spróbuj ponownie".
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Log do konsoli (bez wycieku do UI). W produkcji można podpiąć telemetrię.
    // eslint-disable-next-line no-console
    console.error(`[ErrorBoundary${this.props.name ? ` ${this.props.name}` : ''}]`, error, info.componentStack)
  }

  private reset = () => this.setState({ error: null })

  render(): ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <div className="error-boundary" role="alert">
        <div className="error-boundary__card">
          <div className="error-boundary__icon" aria-hidden="true">
            <Icon name="alert" size={28} strokeWidth={1.6} />
          </div>
          <h2 className="error-boundary__title">
            {this.props.name ? `Moduł „${this.props.name}" napotkał błąd` : 'Coś poszło nie tak'}
          </h2>
          <p className="error-boundary__text">
            Ta część aplikacji uległa awarii. Pozostałe moduły działają normalnie.
          </p>
          <button type="button" className="btn btn--primary" onClick={this.reset}>
            <Icon name="refresh" size={15} /> Spróbuj ponownie
          </button>
        </div>
      </div>
    )
  }
}
