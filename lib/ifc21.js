/**
 * IFC (ISO 10303-21 physical file) read-only inspection.
 * Extracts the project/spatial structure, common building elements, units,
 * property-set counts and CARTESIAN_POINT bounds. No geometry engine.
 */
export function stripComments(text) {
  return String(text).replace(/\/\*[\s\S]*?\*\//g, '')
}

function splitStatements(text) {
  const out = []
  let current = ''
  let quoted = false
  let escaped = false
  for (const char of String(text)) {
    if (escaped) { current += char; escaped = false; continue }
    if (char === '\\') { current += char; escaped = true; continue }
    if (char === "'") { quoted = !quoted; current += char; continue }
    if (char === ';' && quoted === false) {
      if (current.trim() !== '') out.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  if (current.trim() !== '') out.push(current.trim())
  return out
}

function splitTopLevel(value) {
  const parts = []
  let current = ''
  let depth = 0
  let quoted = false
  for (const char of String(value)) {
    if (char === "'") quoted = !quoted
    if (quoted === false) {
      if (char === '(') depth += 1
      else if (char === ')') depth -= 1
      else if (char === ',' && depth === 0) { parts.push(current.trim()); current = ''; continue }
    }
    current += char
  }
  if (current.trim() !== '') parts.push(current.trim())
  return parts
}

export function parseValue(raw) {
  const value = String(raw).trim()
  if (value === '' || value === '$' || value === '*') return null
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replace(/''/g, "'")
  if (value.startsWith('(') && value.endsWith(')')) return splitTopLevel(value.slice(1, -1)).map(parseValue)
  if (/^[+-]?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?$/.test(value)) return Number(value)
  return value
}

export function parseIfc(text) {
  const statements = splitStatements(stripComments(text))
  const headerEnd = statements.findIndex((statement) => statement.toUpperCase() === 'ENDSEC')
  const headerStatements = statements.slice(0, headerEnd < 0 ? 0 : headerEnd)
  const dataStatements = statements.slice(headerEnd < 0 ? 0 : headerEnd + 1)
  const header = {}
  for (const statement of headerStatements) {
    const match = statement.match(/^([A-Z_]+)\s*\((.*)\)$/s)
    if (match !== null) header[match[1]] = splitTopLevel(match[2]).map(parseValue)
  }
  const entities = new Map()
  for (const statement of dataStatements) {
    const match = statement.match(/^#(\d+)\s*=\s*([A-Za-z0-9_]+)\s*\((.*)\)$/s)
    if (match === null) continue
    entities.set(Number(match[1]), { id: Number(match[1]), type: match[2].toUpperCase(), args: splitTopLevel(match[3]).map(parseValue) })
  }
  return { header, entities }
}

function firstString(value) {
  if (typeof value === 'string') return value
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0]
  return ''
}

function pointOf(value) {
  if (!Array.isArray(value) || value.length < 3) return undefined
  const point = value.slice(0, 3).map(Number)
  return point.every(Number.isFinite) ? point : undefined
}

function refId(value) {
  return typeof value === 'string' && /^#\d+$/.test(value) ? Number(value.slice(1)) : undefined
}

function typedValue(value) {
  if (typeof value !== 'string') return value
  const match = value.match(/^([A-Z0-9_]+)\((.*)\)$/s)
  if (match === null) return value
  return parseValue(match[2])
}

function categoryOf(type) {
  if (['IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCDOOR', 'IFCWINDOW', 'IFCSLAB', 'IFCROOF', 'IFCSTAIR', 'IFCSTAIRFLIGHT', 'IFCRAMP', 'IFCRAMPFLIGHT', 'IFCCURTAINWALL'].includes(type)) return 'architectural'
  if (['IFCBEAM', 'IFCCOLUMN', 'IFCFOOTING', 'IFCMEMBER', 'IFCPLATE'].includes(type)) return 'structural'
  if (['IFCPIPESEGMENT', 'IFCDUCTSEGMENT', 'IFCCABLECARRIERSEGMENT'].includes(type)) return 'mep'
  return 'other'
}

const SPATIAL_TYPES = ['IFCSITE', 'IFCBUILDING', 'IFCBUILDINGSTOREY', 'IFCSPACE']
const ELEMENT_TYPES = [
  'IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCDOOR', 'IFCWINDOW', 'IFCSLAB', 'IFCBEAM', 'IFCCOLUMN',
  'IFCFOOTING', 'IFCROOF', 'IFCSTAIR', 'IFCSTAIRFLIGHT', 'IFCRAMP', 'IFCRAMPFLIGHT', 'IFCCURTAINWALL',
  'IFCMEMBER', 'IFCPLATE', 'IFCPIPESEGMENT', 'IFCDUCTSEGMENT', 'IFCCABLECARRIERSEGMENT',
]

export function inspectIfc(text, path = '') {
  const parsed = parseIfc(text)
  const schema = Array.isArray(parsed.header.FILE_SCHEMA?.[0]) ? parsed.header.FILE_SCHEMA[0][0] : firstString(parsed.header.FILE_SCHEMA)
  const typeCounts = {}
  const projects = []
  const spatial = []
  const elements = {}
  const points = []
  const units = []
  let propertySets = 0
  let containedElements = 0
  for (const entity of parsed.entities.values()) {
    typeCounts[entity.type] = (typeCounts[entity.type] || 0) + 1
    if (entity.type === 'IFCPROJECT') projects.push({ id: entity.id, name: firstString(entity.args[2]), longName: firstString(entity.args[5]) })
    else if (SPATIAL_TYPES.includes(entity.type)) {
      const entry = { id: entity.id, type: entity.type, name: firstString(entity.args[2]) }
      if (entity.type === 'IFCBUILDINGSTOREY') entry.elevation = Number(entity.args[9])
      spatial.push(entry)
    }
    else if (ELEMENT_TYPES.includes(entity.type)) elements[entity.type] = (elements[entity.type] || 0) + 1
    else if (entity.type === 'IFCCARTESIANPOINT') {
      const point = pointOf(entity.args[0])
      if (point !== undefined) points.push(point)
    } else if (entity.type === 'IFCSIUNIT' || entity.type === 'IFCCONVERSIONBASEDUNIT') {
      const prefix = firstString(entity.args[2])
      const unit = firstString(entity.args[3]) || firstString(entity.args[1])
      units.push([prefix, unit].filter(Boolean).join(' '))
    } else if (entity.type === 'IFCPROPERTYSET') propertySets += 1
    else if (entity.type === 'IFCRELCONTAINEDINSPATIALSTRUCTURE') containedElements += Array.isArray(entity.args[4]) ? entity.args[4].length : 0
  }
  const bounds = points.length === 0 ? undefined : points.reduce((acc, point) => ({
    min: [Math.min(acc.min[0], point[0]), Math.min(acc.min[1], point[1]), Math.min(acc.min[2], point[2])],
    max: [Math.max(acc.max[0], point[0]), Math.max(acc.max[1], point[1]), Math.max(acc.max[2], point[2])],
  }), { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] })
  const storeys = spatial.filter((entry) => entry.type === 'IFCBUILDINGSTOREY')
  const entities = Array.from(parsed.entities.values())
  const byId = new Map(entities.map((entity) => [entity.id, entity]))
  const properties = []
  const propertySetsById = new Map()
  let propertyValues = 0
  for (const entity of entities) {
    if (entity.type !== 'IFCPROPERTYSET') continue
    const values = []
    for (const ref of Array.isArray(entity.args[4]) ? entity.args[4] : []) {
      const property = byId.get(refId(ref))
      if (property === undefined || property.type !== 'IFCPROPERTYSINGLEVALUE') continue
      const value = typedValue(property.args[2])
      values.push({ name: firstString(property.args[0]), value: typeof value === 'string' ? value.slice(0, 160) : value })
      propertyValues += 1
    }
    const set = { id: entity.id, name: firstString(entity.args[2]), values: values.slice(0, 40) }
    properties.push(set)
    propertySetsById.set(entity.id, set)
  }
  const propertyAssociations = []
  const associationByObject = new Map()
  for (const entity of entities) {
    if (entity.type !== 'IFCRELDEFINESBYPROPERTIES') continue
    const psetId = refId(entity.args[5])
    const pset = propertySetsById.get(psetId)
    if (pset === undefined) continue
    for (const objectRef of Array.isArray(entity.args[4]) ? entity.args[4] : []) {
      const objectId = refId(objectRef)
      if (objectId === undefined) continue
      const objectEntity = byId.get(objectId)
      const key = objectId
      if (!associationByObject.has(key)) associationByObject.set(key, {
        objectId,
        objectType: objectEntity?.type || '',
        objectName: objectEntity === undefined ? '' : firstString(objectEntity.args[2]),
        sets: [],
      })
      const link = associationByObject.get(key)
      if (!link.sets.includes(pset.name)) link.sets.push(pset.name)
    }
  }
  for (const entry of associationByObject.values()) propertyAssociations.push(entry)
  const spatialTree = (() => {
    const ids = new Set(spatial.map((entry) => entry.id))
    const children = new Map()
    for (const entity of entities) {
      if (entity.type !== 'IFCRELAGGREGATES') continue
      const parent = refId(entity.args[4])
      if (parent === undefined || ids.has(parent) === false) continue
      const related = Array.isArray(entity.args[5]) ? entity.args[5].map(refId).filter((id) => id !== undefined && ids.has(id)) : []
      if (!children.has(parent)) children.set(parent, [])
      children.get(parent).push(...related)
    }
    const childIds = new Set()
    for (const list of children.values()) for (const child of list) childIds.add(child)
    let roots = Array.from(ids).filter((id) => childIds.has(id) === false)
    if (roots.length === 0 && ids.size > 0) roots = [Array.from(ids)[0]]
    let depth = 0
    for (const root of roots) {
      const stack = [[root, 1]]
      while (stack.length > 0) {
        const [id, level] = stack.pop()
        depth = Math.max(depth, level)
        for (const child of children.get(id) || []) stack.push([child, level + 1])
      }
    }
    const byId = new Map(spatial.map((entry) => [entry.id, entry]))
    const build = (id, level, path) => {
      const entry = byId.get(id) || { id, type: '', name: '#' + id }
      const node = { id, type: entry.type, name: entry.name, level, children: [] }
      if (Number.isFinite(entry.elevation)) node.elevation = entry.elevation
      for (const child of children.get(id) || []) {
        if (path.includes(child)) { node.children.push({ id: child, name: '#' + child, cycle: true, children: [] }); continue }
        node.children.push(build(child, level + 1, path.concat(id)))
      }
      return node
    }
    return { nodes: ids.size, roots: roots.length, depth, relations: children.size, tree: roots.map((root) => build(root, 1, [])) }
  })()
  const classification = { architectural: 0, structural: 0, mep: 0, other: 0 }
  for (const [type, count] of Object.entries(elements)) classification[categoryOf(type)] += count
  const elevations = storeys.map((storey) => Number(storey.elevation)).filter(Number.isFinite)
  const duplicateElevations = elevations.filter((value, index) => elevations.indexOf(value) !== index)
  const nonMonotonic = elevations.some((value, index) => index > 0 && value < elevations[index - 1])
  const elevationConsistency = { count: elevations.length, duplicate: Array.from(new Set(duplicateElevations)), nonMonotonic }
  return {
    ok: true,
    ifc: {
      path,
      schema,
      entities: parsed.entities.size,
      types: typeCounts,
      projects,
      site: spatial.filter((entry) => entry.type === 'IFCSITE'),
      buildings: spatial.filter((entry) => entry.type === 'IFCBUILDING'),
      storeys,
      spaces: spatial.filter((entry) => entry.type === 'IFCSPACE').length,
      elements,
      elementCount: Object.values(elements).reduce((sum, value) => sum + value, 0),
      classification,
      spatialTree,
      containedElements,
      propertySets,
      properties: properties.slice(0, 100),
      propertyAssociations: propertyAssociations.slice(0, 200),
      propertyValues,
      elevationConsistency,
      units: Array.from(new Set(units)),
      points: points.length,
      coordinates: points.slice(0, 5000),
      bounds,
      bytes: Buffer.byteLength(String(text), 'utf8'),
    },
  }
}

export function preflightIfc(ifc) {
  const findings = []
  if (ifc === undefined) return { ok: false, error: 'preflight 需要 IFC 数据。' }
  if (!ifc.schema) findings.push({ ruleId: 'ifc.schema', severity: 'warning', where: 'ifc.schema', expected: 'IFC2X3 / IFC4 / IFC4X3', actual: 'missing', fix: '确认 IFC 文件含 FILE_SCHEMA。' })
  if (!(ifc.entities > 0)) findings.push({ ruleId: 'ifc.entities', severity: 'error', where: 'ifc.entities', expected: '> 0', actual: '0', fix: '文件可能为空或不是 IFC。' })
  if (ifc.projects.length === 0) findings.push({ ruleId: 'ifc.project', severity: 'error', where: 'ifc.projects', expected: '>= 1 IFCPROJECT', actual: '0', fix: '确认导出包含项目根节点。' })
  if (ifc.buildings.length === 0) findings.push({ ruleId: 'ifc.building', severity: 'warning', where: 'ifc.buildings', expected: '>= 1 IFCBUILDING', actual: '0', fix: '确认空间结构完整。' })
  if (ifc.storeys.length === 0) findings.push({ ruleId: 'ifc.storey', severity: 'warning', where: 'ifc.storeys', expected: '>= 1 IFCBUILDINGSTOREY', actual: '0', fix: '确认楼层/标高已导出。' })
  if (ifc.units.length === 0) findings.push({ ruleId: 'ifc.units', severity: 'warning', where: 'ifc.units', expected: 'length unit', actual: 'missing', fix: '确认单位上下文已导出。' })
  if (ifc.elementCount === 0) findings.push({ ruleId: 'ifc.elements', severity: 'warning', where: 'ifc.elements', expected: 'building elements', actual: '0', fix: '确认构件已导出；纯空间模型可接受。' })
  if (ifc.points === 0) findings.push({ ruleId: 'ifc.geometry', severity: 'warning', where: 'ifc.points', expected: 'IFCCARTESIANPOINT', actual: '0', fix: '确认几何/放置点已导出。' })
  if (ifc.propertySets === 0) findings.push({ ruleId: 'ifc.properties', severity: 'info', where: 'ifc.propertySets', expected: 'property sets when required', actual: '0', fix: '确认模型是否需要属性集；需要时从 BIM 导出。' })
  if (ifc.spatialTree !== undefined && ifc.spatialTree.relations === 0 && ifc.spatialTree.nodes > 1) findings.push({ ruleId: 'ifc.spatial', severity: 'warning', where: 'ifc.spatialTree', expected: 'IFCRELAGGREGATES spatial hierarchy', actual: '0 relations', fix: '确认项目/建筑/楼层聚合关系已导出。' })
  if (ifc.elevationConsistency !== undefined && (ifc.elevationConsistency.duplicate.length > 0 || ifc.elevationConsistency.nonMonotonic)) {
    findings.push({ ruleId: 'ifc.elevation', severity: 'warning', where: 'ifc.elevationConsistency', expected: 'unique, monotonic storey elevations', actual: ifc.elevationConsistency.duplicate.length > 0 ? 'duplicate ' + ifc.elevationConsistency.duplicate.join(', ') : 'non-monotonic', fix: '检查楼层标高/顺序。' })
  }
  if (ifc.bounds !== undefined) {
    const span = Math.max(...ifc.bounds.max.map((value, index) => value - ifc.bounds.min[index]))
    if (span > 1e9) findings.push({ ruleId: 'ifc.bounds', severity: 'warning', where: 'ifc.bounds', expected: 'reasonable project extents', actual: String(span), fix: '检查单位（mm/m）与项目原点。' })
  }
  const errors = findings.filter((finding) => finding.severity === 'error').length
  const warnings = findings.filter((finding) => finding.severity === 'warning').length
  return {
    ok: true,
    verdict: errors > 0 ? 'fail' : warnings > 0 ? 'warn' : 'pass',
    score: Math.max(0, Math.min(100, 100 - errors * 20 - warnings * 8)),
    findings,
    counts: { errors, warnings, infos: findings.length - errors - warnings },
    manual: ['确认项目/楼层/空间层级与坐标原点', '确认构件分类、属性集与单位一致', '确认专业规范/碰撞/合规不在本工具范围'],
  }
}

export function renderIfcInspect(value) {
  if (value === null || value === undefined || value.ok !== true) return '# IFC inspect\n\n' + String(value?.error || 'No result.')
  const ifc = value.ifc
  const lines = [
    '# IFC inspect · ' + (ifc.schema || 'unknown schema'),
    '',
    '- entities: ' + String(ifc.entities) + ' · points: ' + String(ifc.points) + ' · units: ' + (ifc.units.join(', ') || 'missing'),
    '- projects: ' + String(ifc.projects.length) + ' · buildings: ' + String(ifc.buildings.length) + ' · storeys: ' + String(ifc.storeys.length) + ' · spaces: ' + String(ifc.spaces),
    '- elements: ' + String(ifc.elementCount) + ' · property sets: ' + String(ifc.propertySets),
  ]
  if (ifc.bounds !== undefined) lines.push('- bounds: ' + ifc.bounds.min.join(', ') + ' → ' + ifc.bounds.max.join(', '))
  if (ifc.spatialTree !== undefined) lines.push('- spatial tree: nodes ' + String(ifc.spatialTree.nodes) + ' · depth ' + String(ifc.spatialTree.depth) + ' · roots ' + String(ifc.spatialTree.roots) + ' · contained ' + String(ifc.containedElements))
  if (ifc.classification !== undefined) lines.push('- classification: architectural ' + String(ifc.classification.architectural) + ' · structural ' + String(ifc.classification.structural) + ' · MEP ' + String(ifc.classification.mep) + ' · other ' + String(ifc.classification.other))
  if (ifc.properties !== undefined) lines.push('- properties: ' + String(ifc.properties.length) + ' sets · ' + String(ifc.propertyValues) + ' values')
  if (Array.isArray(ifc.propertyAssociations) && ifc.propertyAssociations.length > 0) {
    lines.push('- property links: ' + ifc.propertyAssociations.slice(0, 8).map((entry) => (entry.objectName || '#' + entry.objectId) + ' → ' + entry.sets.join('/')).join('; '))
  }
  if (ifc.elevationConsistency !== undefined) lines.push('- storey elevations: ' + String(ifc.elevationConsistency.count) + ' · ' + (ifc.elevationConsistency.duplicate.length > 0 || ifc.elevationConsistency.nonMonotonic ? 'inconsistent' : 'consistent'))
  if (ifc.projects.length > 0) lines.push('- project names: ' + ifc.projects.slice(0, 8).map((project) => project.name || '#' + project.id).join(', '))
  if (ifc.storeys.length > 0) lines.push('- storeys: ' + ifc.storeys.slice(0, 12).map((storey) => storey.name || '#' + storey.id).join(', '))
  return lines.join('\n')
}

export function renderIfcPreflight(value) {
  if (value === null || value === undefined || value.ok !== true) return '# IFC preflight\n\n' + String(value?.error || 'No result.')
  const lines = ['# IFC preflight · ' + String(value.verdict).toUpperCase(), '', '- score: ' + String(value.score) + '/100', '- errors: ' + String(value.counts.errors) + ' · warnings: ' + String(value.counts.warnings)]
  for (const finding of value.findings) lines.push('- [' + finding.severity + '] `' + finding.ruleId + '` ' + finding.where + ' · expected ' + finding.expected + ' · actual ' + finding.actual)
  if (value.manual.length > 0) {
    lines.push('', '## Manual')
    for (const item of value.manual) lines.push('- ' + item)
  }
  return lines.join('\n')
}
