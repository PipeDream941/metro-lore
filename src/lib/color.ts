/** Relative luminance (WCAG) of a #rgb/#rrggbb colour. */
export function luminance(hex: string): number {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6)
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(full.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

/** Ink colour for text placed on a line-colour fill. */
export function inkOn(hex: string): string {
  return luminance(hex) > 0.42 ? '#1c1b19' : '#ffffff'
}
