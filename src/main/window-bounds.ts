import type { Rectangle } from 'electron'

export interface SavedWindow {
  bounds: Rectangle
  maximized: boolean
}

const INITIAL = { width: 1280, height: 800 }
const MINIMUM = { width: 640, height: 480 }
// Quanto da barra de título precisa estar numa tela para a janela poder ser arrastada.
const GRIP = { width: 100, height: 16 }

const overlap = (start: number, size: number, otherStart: number, otherSize: number) =>
  Math.min(start + size, otherStart + otherSize) - Math.max(start, otherStart)

const reachable = (window: Rectangle, area: Rectangle) =>
  overlap(window.x, window.width, area.x, area.width) >= GRIP.width &&
  window.y >= area.y &&
  window.y <= area.y + area.height - GRIP.height

/** `areas` são as áreas úteis das telas atuais, a principal primeiro. */
export function initialWindow(saved: SavedWindow | undefined, areas: [Rectangle, ...Rectangle[]]) {
  const [primary] = areas
  const minimum = {
    width: Math.min(MINIMUM.width, primary.width),
    height: Math.min(MINIMUM.height, primary.height),
  }
  const maximized = saved?.maximized ?? false

  if (saved && areas.some((area) => reachable(saved.bounds, area))) {
    return { bounds: saved.bounds, minimum, maximized }
  }

  const width = Math.min(saved?.bounds.width ?? INITIAL.width, primary.width)
  const height = Math.min(saved?.bounds.height ?? INITIAL.height, primary.height)
  const x = primary.x + Math.round((primary.width - width) / 2)
  const y = primary.y + Math.round((primary.height - height) / 2)
  return { bounds: { x, y, width, height }, minimum, maximized }
}
