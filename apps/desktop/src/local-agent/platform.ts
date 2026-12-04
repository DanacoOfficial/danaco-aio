// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Danaco AiO — agent lokalny: wykrywanie platformy i pomocniki wyniku.
 */

import * as os from 'node:os';
import type { AgentResult, AgentResultCode } from '../ipc.js';
import type { HostPlatform } from './types.js';

/** Wykrywa platformę hosta na podstawie `process.platform`. */
export function detectPlatform(): HostPlatform {
  switch (process.platform) {
    case 'win32':
      return 'win32';
    case 'linux':
      return 'linux';
    case 'darwin':
      return 'darwin';
    default:
      return 'unknown';
  }
}

/** Krótki opis hosta do logów/diagnostyki. */
export function hostDescription(): string {
  return `${detectPlatform()} ${os.release()} (${os.arch()})`;
}

/** Buduje wynik sukcesu. */
export function ok<T>(data: T, message?: string): AgentResult<T> {
  return { ok: true, code: 'ok', data, message };
}

/** Buduje wynik błędu z podanym kodem. */
export function fail(code: AgentResultCode, message: string): AgentResult<never> {
  return { ok: false, code, message };
}

/** Standardowy wynik „brak obsługi sprzętu na tym hoście”. */
export function notOnThisHost(feature: string): AgentResult<never> {
  return fail(
    'not_implemented_on_this_host',
    `Operacja „${feature}” nie jest dostępna na tym hoście (brak sprzętu lub sterownika).`,
  );
}
