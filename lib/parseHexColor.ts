export function parseHexColor(
  colorText: string,
): [number, number, number] | undefined {
  const hex = colorText.slice(1)
  const isShort = hex.length === 3 || hex.length === 4
  const isLong = hex.length === 6 || hex.length === 8
  if ((!isShort && !isLong) || !/^[0-9a-f]+$/i.test(hex)) return undefined

  const step = isShort ? 1 : 2
  const channels: [number, number, number] = [0, 0, 0]
  for (const index of [0, 1, 2] as const) {
    const slice = hex.slice(index * step, (index + 1) * step)
    const expanded = isShort ? slice + slice : slice
    channels[index] = Number.parseInt(expanded, 16) / 255
  }
  return channels
}
