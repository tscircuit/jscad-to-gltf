export function parseRgbColor(
  colorText: string,
): [number, number, number] | undefined {
  const match = colorText.match(/^rgba?\(([^)]+)\)$/i)
  if (!match?.[1]) return undefined

  const parts = match[1]
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length < 3) return undefined

  const channels: [number, number, number] = [0, 0, 0]
  for (const index of [0, 1, 2] as const) {
    const part = parts[index]!
    if (part.endsWith("%")) {
      const percent = Number(part.slice(0, -1))
      if (!Number.isFinite(percent)) return undefined
      channels[index] = Math.min(Math.max(percent / 100, 0), 1)
    } else {
      const numeric = Number(part)
      if (!Number.isFinite(numeric)) return undefined
      channels[index] = Math.min(Math.max(numeric / 255, 0), 1)
    }
  }
  return channels
}
