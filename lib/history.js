import { readFileSync } from 'node:fs'
import { basename } from 'node:path'

function firstFile(artifact) {
  return Array.isArray(artifact.files) ? artifact.files[0] : undefined
}

export function readReportArtifact(artifact) {
  const file = firstFile(artifact)
  if (file === undefined || typeof file.path !== 'string') return undefined
  try {
    const parsed = JSON.parse(readFileSync(file.path, 'utf8'))
    return parsed && parsed.report ? parsed.report : undefined
  } catch { return undefined }
}

export function summarizeIfcReport(report) {
  const ifc = report && report.ifc ? report.ifc : {}
  const preflight = report && report.preflight ? report.preflight : {}
  return {
    domain: 'ifc',
    schema: ifc.schema || '',
    entities: ifc.entities || 0,
    projects: Array.isArray(ifc.projects) ? ifc.projects.length : 0,
    buildings: Array.isArray(ifc.buildings) ? ifc.buildings.length : 0,
    storeys: Array.isArray(ifc.storeys) ? ifc.storeys.length : 0,
    spaces: ifc.spaces || 0,
    elements: ifc.elementCount || 0,
    propertyValues: ifc.propertyValues || 0,
    spatialDepth: ifc.spatialTree ? ifc.spatialTree.depth : 0,
    classification: ifc.classification || null,
    elevationConsistent: ifc.elevationConsistency ? (ifc.elevationConsistency.duplicate.length === 0 && ifc.elevationConsistency.nonMonotonic === false) : null,
    bounds: ifc.bounds || null,
    verdict: preflight.verdict || '',
    score: preflight.score === undefined ? null : preflight.score,
    findings: Array.isArray(preflight.findings) ? preflight.findings : [],
  }
}

export function listIfcHistory(hub, projectDir, target) {
  if (hub === undefined || hub === null) return { ok: false, error: 'designHub 服务不可用。' }
  const listed = hub.artifacts.list({}, projectDir)
  if (listed.ok !== true) return listed
  const reports = (listed.artifacts || []).filter((artifact) => {
    const meta = artifact.design && artifact.design.engineering
    if (meta && meta.domain === 'ifc') return typeof meta.target === 'string' && meta.target === target
    return Array.isArray(artifact.tags) && artifact.tags.includes('ifc') && String(artifact.title).includes(basename(target))
  }).map((artifact) => {
    const report = readReportArtifact(artifact)
    return {
      id: artifact.id,
      title: artifact.title,
      createdAt: artifact.createdAt,
      runId: artifact.runId,
      status: artifact.status,
      summary: report ? summarizeIfcReport(report) : null,
    }
  }).sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)))
  return { ok: true, target, reports }
}

export function compareIfcHistory(hub, projectDir, target, beforeId, afterId) {
  const listed = hub.artifacts.list({}, projectDir)
  if (listed.ok !== true) return listed
  const byId = new Map((listed.artifacts || []).map((artifact) => [artifact.id, artifact]))
  const before = byId.get(beforeId)
  const after = byId.get(afterId)
  if (before === undefined || after === undefined) return { ok: false, error: '未知历史报告 id。' }
  const beforeReport = readReportArtifact(before)
  const afterReport = readReportArtifact(after)
  if (beforeReport === undefined || afterReport === undefined) return { ok: false, error: '历史报告不可读。' }
  const left = summarizeIfcReport(beforeReport)
  const right = summarizeIfcReport(afterReport)
  const metrics = [
    ['schema', 'schema'], ['entities', '实体'], ['projects', '项目'], ['buildings', '建筑'], ['storeys', '楼层'],
    ['spaces', '空间'], ['elements', '构件'], ['propertyValues', '属性值'], ['spatialDepth', '空间深度'],
    ['elevationConsistent', '标高一致'], ['verdict', '预检结论'], ['score', '预检分'],
  ].map(([key, label]) => ({ key, label, before: left[key], after: right[key], changed: JSON.stringify(left[key]) !== JSON.stringify(right[key]) }))
  const keyOf = (finding) => String(finding.ruleId) + '|' + String(finding.where) + '|' + String(finding.actual)
  const beforeKeys = new Set(left.findings.map(keyOf))
  const afterKeys = new Set(right.findings.map(keyOf))
  return {
    ok: true,
    target,
    before: { id: beforeId, title: before.title, createdAt: before.createdAt, summary: left },
    after: { id: afterId, title: after.title, createdAt: after.createdAt, summary: right },
    metrics,
    changes: metrics.filter((metric) => metric.changed),
    findings: {
      added: right.findings.filter((finding) => beforeKeys.has(keyOf(finding)) === false),
      removed: left.findings.filter((finding) => afterKeys.has(keyOf(finding)) === false),
    },
  }
}
