const IS_MAC = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '')

/** The key held for shortcuts, as printed on this computer's keyboard. */
export const MOD_KEY = IS_MAC ? '⌘' : 'Ctrl'
export const ALT_KEY = IS_MAC ? 'Option' : 'Alt'

/** "⌘Z" on a Mac, "Ctrl+Z" elsewhere. */
export function shortcutLabel(key: string, { shift = false } = {}): string {
  if (IS_MAC) return `${shift ? '⇧' : ''}⌘${key}`
  return `Ctrl+${shift ? 'Shift+' : ''}${key}`
}
