// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Pomocniki SDK — drobne, czyste funkcje ułatwiające autorom wtyczek i hostowi
 * pracę ze zdolnościami i powierzchniami UI bez powielania logiki.
 */
import type { PluginManifest, PluginCapability } from '@danaco-aio/contracts'
import type { PluginContext, PluginSurface } from './types.js'

/** Czy manifest deklaruje (prosi o) daną zdolność. */
export function hasCapability(
  manifest: PluginManifest,
  cap: PluginCapability,
): boolean {
  return manifest.capabilities.includes(cap)
}

/**
 * Czy w danym kontekście wykonania zdolność jest FAKTYCZNIE przyznana przez tenanta.
 * Wtyczki powinny używać tego przed użyciem wrażliwych części host API.
 */
export function isGranted(ctx: PluginContext, cap: PluginCapability): boolean {
  return ctx.grantedCapabilities.includes(cap)
}

/**
 * Zwraca przyznaną zdolność lub rzuca błąd — wygodny strażnik na początku handlera.
 * Dzięki temu wtyczka nie wykonuje akcji, na które tenant się nie zgodził.
 */
export function requireCapability(
  ctx: PluginContext,
  cap: PluginCapability,
): void {
  if (!isGranted(ctx, cap)) {
    throw new Error(`Brak przyznanej zdolności "${cap}" w tym kontekście wtyczki`)
  }
}

/**
 * Normalizuje powierzchnie UI z manifestu do listy `PluginSurface`.
 * Powłoka frontu używa tego do budowy nawigacji i leniwego ładowania widoków.
 */
export function listSurfaces(manifest: PluginManifest): PluginSurface[] {
  if (!manifest.surfaces) return []
  return manifest.surfaces.map((s) => ({
    zone: s.zone,
    entry: s.entry,
    title: s.title,
    icon: s.icon,
  }))
}
