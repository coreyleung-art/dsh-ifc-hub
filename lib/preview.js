/**
 * Lightweight point preview for IFC. It projects CARTESIAN_POINT coordinates;
 * it is not a geometry/B-rep or BIM rendering.
 */
export function renderIfcPreview(ifc, options = {}) {
  const points = Array.isArray(ifc.coordinates) ? ifc.coordinates : []
  if (points.length === 0) return { ok: false, error: '没有 IFCCARTESIANPOINT 可预览。' }
  const width = Math.max(320, Math.min(2000, Number(options.width) || 900))
  const height = Math.max(240, Math.min(1600, Number(options.height) || 620))
  const yaw = Math.PI / 6
  const pitch = -Math.PI / 7
  const projected = points.map((point) => {
    const [x, y, z] = point
    const x1 = x * Math.cos(yaw) - z * Math.sin(yaw)
    const z1 = x * Math.sin(yaw) + z * Math.cos(yaw)
    const y2 = y * Math.cos(pitch) - z1 * Math.sin(pitch)
    return [x1, y2]
  })
  const minX = Math.min(...projected.map((point) => point[0]))
  const maxX = Math.max(...projected.map((point) => point[0]))
  const minY = Math.min(...projected.map((point) => point[1]))
  const maxY = Math.max(...projected.map((point) => point[1]))
  const pad = 40
  const scale = Math.min((width - pad * 2) / Math.max(0.001, maxX - minX), (height - pad * 2) / Math.max(0.001, maxY - minY))
  const project = (point) => [pad + (point[0] - minX) * scale, height - pad - (point[1] - minY) * scale]
  const parts = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + String(width) + '" height="' + String(height) + '" viewBox="0 0 ' + String(width) + ' ' + String(height) + '">',
    '<rect width="100%" height="100%" fill="#f7f8fa"/>',
    '<g fill="#42a66b" fill-opacity="0.5" stroke="#227a48" stroke-width="0.7">',
  ]
  for (const point of projected) {
    const position = project(point)
    parts.push('<circle cx="' + String(Math.round(position[0] * 10) / 10) + '" cy="' + String(Math.round(position[1] * 10) / 10) + '" r="2.2"/>')
  }
  parts.push('</g>')
  parts.push('<g font-family="system-ui,sans-serif" font-size="12" fill="#4a5568"><text x="16" y="24">IFC point preview · ' + String(points.length) + ' points</text><text x="16" y="42">schema: ' + String(ifc.schema || 'unknown') + ' · storeys: ' + String(ifc.storeys.length) + '</text></g>')
  parts.push('</svg>')
  return { ok: true, svg: parts.join('\n'), points: points.length, bounds: ifc.bounds }
}
