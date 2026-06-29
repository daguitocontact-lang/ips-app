/**
 * True when the app runs inside the Tauri desktop shell (vs a plain browser).
 * Tauri v2 sets `window.isTauri` and injects `__TAURI_INTERNALS__`.
 */
export function isDesktop(): boolean {
  if (typeof window === 'undefined') return false
  const w = window as unknown as { isTauri?: boolean; __TAURI_INTERNALS__?: unknown }
  return w.isTauri === true || typeof w.__TAURI_INTERNALS__ !== 'undefined'
}
