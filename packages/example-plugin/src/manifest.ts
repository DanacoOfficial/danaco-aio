/**
 * Manifest przykładowej wtyczki 'hello-danaco'.
 * First-party (Danaco), minimalny zestaw zdolności: powierzchnia UI + magazyn KV.
 */
import type { PluginManifest } from '@danaco-aio/plugin-sdk'

export const manifest: PluginManifest = {
  id: 'hello-danaco',
  name: 'Witaj, Danaco',
  version: '0.1.0',
  publisher: 'Danaco Group',
  description:
    'Minimalna przykładowa wtyczka pokazująca SDK: panel w powłoce oraz licznik w magazynie KV.',
  trust: 'first-party',
  capabilities: ['ui.surface', 'storage.kv'],
  surfaces: [
    {
      zone: 'module',
      entry: './ui/HelloPanel',
      title: 'Witaj, Danaco',
      icon: 'sparkles',
    },
  ],
  minPlatformVersion: '0.1.0',
}
