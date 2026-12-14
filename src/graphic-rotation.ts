export function normalizeAngle(angle: number) {
  return ((Math.round(angle) % 360) + 360) % 360
}

export function rotateOffset(x: number, y: number, angle: number) {
  const radians = angle * Math.PI / 180
  const cos = Math.cos(radians), sin = Math.sin(radians)
  return { x: x * cos - y * sin, y: x * sin + y * cos }
}

export function rotatedSize(w: number, h: number, angle: number) {
  const horizontal = rotateOffset(w, 0, angle)
  const vertical = rotateOffset(0, h, angle)
  return { w: Math.abs(horizontal.x) + Math.abs(vertical.x), h: Math.abs(horizontal.y) + Math.abs(vertical.y) }
}
