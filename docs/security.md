[← Danaco AiO](../README.md) · [Polski](security.pl.md)

# Security

The table describes the development version.

| Area | How it works |
|---|---|
| **Signing in** | A passkey, a password or a PIN. |
| **Passwords and PINs** | Stored as scrypt hashes, never as text. |
| **Access data of mailboxes and channels** | Encrypted with AES-256-GCM and bound to one organisation. |
| **Organisations** | Every record belongs to one organisation. |
| **Permissions** | Separate permissions for e-mail, channels, extensions and management. |
| **Sign-in attempts** | Limited, with a stricter limit for passwords and PINs. |
| **Remote images in e-mail** | Blocked until you allow them. |
| **External extensions** | Blocked until they can run in isolation. |

Report a vulnerability according to the [security policy](../SECURITY.md).
