/**
 * Punkt wejścia modułu Skrzynka zunifikowana (kanały) montowany w powłoce Danaco AiO.
 *
 * Rejestr powłoki (src/shell/ModuleRegistry.ts) ładuje ten plik leniwie i oczekuje
 * nazwanego eksportu `ChannelsModule` (z fallbackiem na eksport domyślny). Moduł
 * montowany jest pod trasą `/channels`.
 *
 * ChannelsApp zarządza całym stanem widoku wewnętrznie (filtr kanału, wybrana
 * konwersacja, modal kont), więc nie wymaga tras potomnych routera.
 */
import { ChannelsApp } from './ChannelsApp'

export function ChannelsModule() {
  return <ChannelsApp />
}

export default ChannelsModule
