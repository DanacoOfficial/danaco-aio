/**
 * Punkt wejścia modułu Zadania montowany w powłoce Danaco AiO.
 *
 * Rejestr powłoki (src/shell/ModuleRegistry.ts) ładuje ten plik leniwie i
 * oczekuje nazwanego eksportu `TasksModule` (z fallbackiem na eksport domyślny).
 * Moduł montowany jest pod trasą `/tasks`.
 *
 * TasksApp zarządza całym stanem widoku wewnętrznie (wybór listy, tryb,
 * filtr, modal), więc nie wymaga tras potomnych routera.
 */
import { TasksApp } from './TasksApp'

export function TasksModule() {
  return <TasksApp />
}

export default TasksModule
