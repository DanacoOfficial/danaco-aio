// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Pomocnik rejestracji passkey (WebAuthn) dla panelu admina.
 *
 * Front nie ma zależności @simplewebauthn/browser, więc — analogicznie do
 * src/auth/webauthn.ts (asercja/logowanie) — implementujemy tu samodzielnie
 * konwersje base64url i wywołanie navigator.credentials.create() na podstawie
 * opcji zwróconych przez backend (@simplewebauthn/server generuje pola jako
 * base64url JSON: challenge, user.id, excludeCredentials[].id).
 *
 * Wynik jest spłaszczany do struktury RegistrationResponseJSON, której oczekuje
 * verifyRegistrationResponse na backendzie (POST /api/auth/webauthn/register/verify).
 */

export function isPasskeySupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator.credentials?.create === 'function'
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

/** Opcje tworzenia poświadczenia (kształt zgodny z @simplewebauthn/server, pola base64url). */
export interface PasskeyCreationOptions {
  challenge: string
  rp: { id?: string; name: string }
  user: { id: string; name: string; displayName: string }
  pubKeyCredParams: { type: 'public-key'; alg: number }[]
  timeout?: number
  attestation?: AttestationConveyancePreference
  excludeCredentials?: { id: string; type?: 'public-key'; transports?: AuthenticatorTransport[] }[]
  authenticatorSelection?: AuthenticatorSelectionCriteria
}

/**
 * Wykonuje navigator.credentials.create i zwraca strukturę gotową do wysłania
 * na backend (verifyRegistrationResponse).
 */
export async function createPasskey(opts: PasskeyCreationOptions) {
  const publicKey: PublicKeyCredentialCreationOptions = {
    challenge: base64urlToBuffer(opts.challenge),
    rp: { id: opts.rp.id, name: opts.rp.name },
    user: {
      id: base64urlToBuffer(opts.user.id),
      name: opts.user.name,
      displayName: opts.user.displayName,
    },
    pubKeyCredParams: opts.pubKeyCredParams,
    timeout: opts.timeout ?? 60_000,
    attestation: opts.attestation ?? 'none',
    excludeCredentials: opts.excludeCredentials?.map((c) => ({
      id: base64urlToBuffer(c.id),
      type: 'public-key',
      transports: c.transports,
    })),
    authenticatorSelection: opts.authenticatorSelection,
  }

  const cred = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null
  if (!cred) throw new Error('Nie udało się utworzyć klucza dostępu (passkey).')

  const response = cred.response as AuthenticatorAttestationResponse
  const transports =
    typeof response.getTransports === 'function' ? response.getTransports() : undefined

  return {
    id: cred.id,
    rawId: bufferToBase64url(cred.rawId),
    type: cred.type,
    clientExtensionResults: cred.getClientExtensionResults(),
    response: {
      clientDataJSON: bufferToBase64url(response.clientDataJSON),
      attestationObject: bufferToBase64url(response.attestationObject),
      transports,
    },
  }
}
