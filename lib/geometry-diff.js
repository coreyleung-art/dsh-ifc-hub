/**
 * Geometry-summary comparison for tessellated meshes. It compares bounds,
 * volume, area and mesh counts; it does not align or compare individual faces.
 */
function round(value) {
  return Math.round(Number(value || 0) * 1000) / 1000
}

function meshStats(mesh) {
  const vertices = Array.isArray(mesh.vertices) ? mesh.vertices : []
  const indices = Array.isArray(mesh.indices) ? mesh.indices : []
  let min = [Infinity, Infinity, Infinity]
  let max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < vertices.length; i += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], vertices[i + axis])
      max[axis] = Math.max(max[axis], vertices[i + axis])
    }
  }
  if (vertices.length === 0) { min = [0, 0, 0]; max = [0, 0, 0] }
  let area = 0
  let volume = 0
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3
    const ib = indices[i + 1] * 3
    const ic = indices[i + 2] * 3
    const ax = vertices[ia], ay = vertices[ia + 1], az = vertices[ia + 2]
    const bx = vertices[ib], by = vertices[ib + 1], bz = vertices[ib + 2]
    const cx = vertices[ic], cy = vertices[ic + 1], cz = vertices[ic + 2]
    const abx = bx - ax, aby = by - ay, abz = bz - az
    const acx = cx - ax, acy = cy - ay, acz = cz - az
    const crossX = aby * acz - abz * acy
    const crossY = abz * acx - abx * acz
    const crossZ = abx * acy - aby * acx
    area += Math.sqrt(crossX * crossX + crossY * crossY + crossZ * crossZ) / 2
    volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6
  }
  return {
    vertices: vertices.length / 3,
    triangles: indices.length / 3,
    volume: round(mesh.volume === undefined || mesh.volume === null ? volume : mesh.volume),
    area: round(mesh.area === undefined || mesh.area === null ? area : mesh.area),
    bounds: { min: min.map(round), max: max.map(round) },
    size: max.map((value, index) => round(value - min[index])),
    center: max.map((value, index) => round((value + min[index]) / 2)),
  }
}

function overlapVolume(left, right) {
  let volume = 1
  for (let axis = 0; axis < 3; axis += 1) {
    const low = Math.max(left.bounds.min[axis], right.bounds.min[axis])
    const high = Math.min(left.bounds.max[axis], right.bounds.max[axis])
    volume *= Math.max(0, high - low)
  }
  return volume
}

export function compareGeometry(beforeMesh, afterMesh) {
  const before = meshStats(beforeMesh)
  const after = meshStats(afterMesh)
  const volumeBefore = before.size[0] * before.size[1] * before.size[2]
  const volumeAfter = after.size[0] * after.size[1] * after.size[2]
  const intersection = overlapVolume(before, after)
  const bboxIou = volumeBefore + volumeAfter - intersection <= 0 ? 1 : round(intersection / (volumeBefore + volumeAfter - intersection))
  const centerShift = Math.sqrt(before.center.reduce((sum, value, index) => sum + (value - after.center[index]) ** 2, 0))
  const metrics = [
    { key: 'vertices', label: '顶点', before: before.vertices, after: after.vertices },
    { key: 'triangles', label: '三角面', before: before.triangles, after: after.triangles },
    { key: 'volume', label: '体积', before: before.volume, after: after.volume },
    { key: 'area', label: '表面积', before: before.area, after: after.area },
    { key: 'sizeX', label: '尺寸 X', before: before.size[0], after: after.size[0] },
    { key: 'sizeY', label: '尺寸 Y', before: before.size[1], after: after.size[1] },
    { key: 'sizeZ', label: '尺寸 Z', before: before.size[2], after: after.size[2] },
    { key: 'centerShift', label: '中心偏移', before: 0, after: round(centerShift) },
  ].map((metric) => Object.assign(metric, { changed: JSON.stringify(metric.before) !== JSON.stringify(metric.after) }))
  return { ok: true, before, after, bboxIou, centerShift: round(centerShift), metrics, changes: metrics.filter((metric) => metric.changed) }
}
