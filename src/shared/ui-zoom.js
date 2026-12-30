// Adapted from HorseMD 24c33cc (MIT). Kept separate from document font size.
export const UI_ZOOM_STEPS = [80, 90, 100, 110, 120, 130, 140, 150, 175, 200]
export const UI_ZOOM_MIN = UI_ZOOM_STEPS[0]
export const UI_ZOOM_MAX = UI_ZOOM_STEPS.at(-1)
export const DEFAULT_UI_ZOOM = 100

export function normalizeUiZoom(value, fallback = DEFAULT_UI_ZOOM) {
  if (!Number.isFinite(value)) return fallback
  return Math.min(UI_ZOOM_MAX, Math.max(UI_ZOOM_MIN, Math.round(value)))
}

export function stepUiZoom(current, direction) {
  const now = normalizeUiZoom(current)
  if (!direction) return DEFAULT_UI_ZOOM
  return direction > 0
    ? UI_ZOOM_STEPS.find((step) => step > now) ?? UI_ZOOM_MAX
    : UI_ZOOM_STEPS.findLast((step) => step < now) ?? UI_ZOOM_MIN
}
