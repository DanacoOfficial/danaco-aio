// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Pomocnicze konwersje WebAuthn (base64url <-> ArrayBuffer) oraz przygotowanie
 * opcji asercji zwróconych przez backend (@simplewebauthn/server) do wywołania
 * navigator.credentials.get(). Trzymamy minimalny, samodzielny kod — bez nowych
 * zależności front.
 */

export function isPasskeySupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator.credentials?.get === 'function'
  )
}

function base64urlToBuffer(value: string): ArrayBuffer {
  const padding = '='.repeat((4 - (value.length % 4)) % 4)
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const buf = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i)
  return buf.buffer
}

function bufferToBase64url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let str = ''
  for (const b of bytes) str += String.fromCharCode(b)
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Opcje asercji w formacie zbliżonym do @simplewebauthn (pola base64url). */
export interface PasskeyRequestOptions {
  challenge: string
  rpId?: string
  timeout?: number
  userVerification?: UserVerificationRequirement
  allowCredentials?: { id: string; type?: 'public-key'; transports?: AuthenticatorTransport[] }[]
}

/** Wykonuje navigator.credentials.get i zwraca strukturę gotową do wysłania na backend. */
export async function getPasskeyAssertion(opts: PasskeyRequestOptions) {
  const publicKey: PublicKeyCredentialRequestOptions = {
    challenge: base64urlToBuffer(opts.challenge),
    rpId: opts.rpId,
    timeout: opts.timeout ?? 60_000,
    userVerification: opts.userVerification ?? 'preferred',
    allowCredentials: opts.allowCredentials?.map((c) => ({
      id: base64urlToBuffer(c.id),
      type: 'public-key',
      transports: c.transports,
    })),
  }

  const cred = (await navigator.credentials.get({ publicKey })) as PublicKeyCredential | null
  if (!cred) throw new Error('Nie wybrano klucza dostępu (passkey).')

  const response = cred.response as AuthenticatorAssertionResponse
  return {
    id: cred.id,
    rawId: bufferToBase64url(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: bufferToBase64url(response.clientDataJSON),
      authenticatorData: bufferToBase64url(response.authenticatorData),
      signature: bufferToBase64url(response.signature),
      userHandle: response.userHandle ? bufferToBase64url(response.userHandle) : undefined,
    },
  }
}
