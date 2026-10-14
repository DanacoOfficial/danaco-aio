/**
 * Typy współdzielone modułu kolejek/schedulera.
 *
 * Worker NIE importuje MailService bezpośrednio (uniknięcie cyklu modułów
 * Jobs <-> Mail). Zamiast tego używa lekkiego portu MailSenderPort, który
 * orkiestrator wpina przy starcie aplikacji (patrz needsWiring).
 */

/** Nazwa kolejki wysyłki zaplanowanych wiadomości. */
export const SCHEDULED_SEND_QUEUE = 'scheduled-send'

/** Token DI dla implementacji portu wysyłki (wstrzykiwanej przez orkiestrator). */
export const MAIL_SENDER_PORT = Symbol('MAIL_SENDER_PORT')

/**
 * Dane jobu w kolejce 'scheduled-send'.
 * Trzymamy WYŁĄCZNIE identyfikatory (z tenantId do izolacji) — nigdy treści maila.
 * Treść (payload) pobierana jest atomowo z bazy w momencie wysyłki, dzięki czemu
 * job pozostaje mały i odporny na zmiany/anulowanie przed terminem.
 */
export interface ScheduledSendJobData {
  /** Identyfikator rekordu ScheduledMessage. */
  scheduledMessageId: string
  /** Tenant — KAŻDA operacja domenowa scopowana po tenantId (izolacja multi-tenant). */
  tenantId: string
}

/**
 * Lekki port wysyłki maila. Implementację dostarcza warstwa poczty (MailService)
 * i wpina ją orkiestrator pod tokenem MAIL_SENDER_PORT. Worker zależy tylko od
 * tego interfejsu, nie od konkretnej klasy — brak cyklu importów.
 */
export interface MailSenderPort {
  /**
   * Wysyła wcześniej zaplanowaną wiadomość.
   * @param input.tenantId  tenant (do scopowania konta/danych)
   * @param input.userId    właściciel
   * @param input.accountId konto e-mail (EmailAccount) użyte do wysyłki
   * @param input.payload   zserializowana treść wiadomości (z ScheduledMessage.payload)
   */
  sendScheduled(input: {
    tenantId: string
    userId: string
    accountId: string
    payload: unknown
  }): Promise<void>
}

/** Status rekordu ScheduledMessage (string w schemacie Prisma). */
export type ScheduledStatus = 'pending' | 'sending' | 'sent' | 'error' | 'canceled'
