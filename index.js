import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import { inspectIfc, preflightIfc, renderIfcInspect, renderIfcPreflight } from './lib/ifc21.js'
import { renderIfcPreview } from './lib/preview.js'
import { extractIfcMesh } from './lib/geometry.js'
import { compareGeometry } from './lib/geometry-diff.js'
import { listIfcHistory, compareIfcHistory } from './lib/history.js'
import { IFC_SKILL_NAME, IFC_SKILL_DESCRIPTION, IFC_SKILL_WHEN_TO_USE, IFC_SKILL_CONTENT } from './lib/skill.js'

export const inject = ['tools', 'designHub']
const log = (...args) => console.warn('[ifc-hub]', ...args)

function projectDirOf(ctx, explicit) {
  if (typeof explicit === 'string' && explicit.trim() !== '') return resolve(explicit.trim())
  try {
    const agents = ctx.get('agents')
    const agent = agents && typeof agents.currentInitiator === 'function' ? agents.currentInitiator() : undefined
    const cwd = agent?.session?.header?.cwd
    if (typeof cwd === 'string' && cwd !== '') return cwd
  } catch { /* optional */ }
  try {
    const directory = ctx.get('workingDirectory')
    if (directory && typeof directory.defaultDirectory === 'string' && directory.defaultDirectory !== '') return directory.defaultDirectory
  } catch { /* optional */ }
  return process.cwd()
}

function toolDefinition(ctx) {
  return {
    name: 'ifc_inspect',
    description:
      'IFC / BIM 只读审阅：读取 schema、项目/场地/建筑/楼层/空间、空间树、构件分类、属性值、属性↔构件关联、单位、属性集数量与 CARTESIAN_POINT 包围盒，并生成点云 SVG 预览与交接预检。' +
      '不做碰撞检测、规范审查、工程量计算或几何求解。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['formats', 'inspect', 'preflight', 'preview', 'mesh', 'geometry-diff'], description: '默认 inspect' },
        projectPath: { type: 'string', description: '可选：项目根目录；默认当前会话工作目录' },
        path: { type: 'string', description: '.ifc 文件路径' },
        comparePath: { type: 'string', description: 'geometry-diff 的第二版 IFC 路径' },
        register: { type: 'boolean', description: '是否把报告登记到 designHub，默认 false' },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render(_args, value) {
        if (value !== null && value !== undefined && Array.isArray(value.formats)) return [{ type: 'text', text: value.formats.join('\n') }]
        if (value !== null && value !== undefined && Array.isArray(value.findings)) return [{ type: 'text', text: renderIfcPreflight(value) }]
        if (value !== null && value !== undefined && value.preview !== undefined) {
          return [{ type: 'text', text: '# IFC preview\n\n- `' + value.preview.relativePath + '`\n- points: ' + String(value.preview.points) + '\n- ' + String(value.preview.bytes) + ' bytes' }]
        }
        if (value !== null && value !== undefined && value.metrics !== undefined) {
          return [{ type: 'text', text: '# IFC geometry diff\n\n- bbox IoU: ' + String(value.bboxIou) + '\n- center shift: ' + String(value.centerShift) + '\n' + value.metrics.map((metric) => '- ' + metric.label + ': ' + String(metric.before) + ' → ' + String(metric.after)).join('\n') }]
        }
        if (value !== null && value !== undefined && value.mesh !== undefined) {
          return [{ type: 'text', text: '# IFC mesh\n\n- vertices: ' + String(value.mesh.vertexCount) + ' · triangles: ' + String(value.mesh.triangleCount) + ' · products: ' + String(value.mesh.products) + (value.mesh.truncated ? ' · truncated' : '') }]
        }
        return [{ type: 'text', text: renderIfcInspect(value) }]
      },
    },
    async execute(args) {
      const options = args !== null && typeof args === 'object' ? args : {}
      const action = typeof options.action === 'string' ? options.action : 'inspect'
      try {
        if (action === 'formats') return { ok: true, formats: ['.ifc', 'IFC2X3', 'IFC4', 'IFC4X3'] }
        if (typeof options.path !== 'string' || options.path.trim() === '') return { ok: false, error: '需要 path（.ifc）。' }
        const projectDir = projectDirOf(ctx, options.projectPath)
        const target = isAbsolute(options.path) ? options.path : resolve(projectDir, options.path)
        let text
        try {
          text = readFileSync(target, 'utf8')
        } catch (error) {
          return { ok: false, error: 'IFC 读取失败：' + String(error && error.message ? error.message : error) }
        }
        const inspected = inspectIfc(text, target)
        if (inspected.ok !== true) return inspected
        if (action === 'mesh') {
          const mesh = extractIfcMesh(target)
          if (mesh.ok !== true) return mesh
          return { ok: true, mesh: { vertexCount: mesh.vertexCount, triangleCount: mesh.triangleCount, products: mesh.products, skipped: mesh.skipped, types: mesh.types, bounds: mesh.bounds, truncated: mesh.truncated } }
        }
        if (action === 'geometry-diff') {
          if (typeof options.comparePath !== 'string' || options.comparePath.trim() === '') return { ok: false, error: 'geometry-diff 需要 comparePath。' }
          const compareTarget = isAbsolute(options.comparePath) ? options.comparePath : resolve(projectDir, options.comparePath)
          const before = extractIfcMesh(target)
          const after = extractIfcMesh(compareTarget)
          if (before.ok !== true) return before
          if (after.ok !== true) return after
          return compareGeometry(before, after)
        }
        if (action === 'preview') {
          const rendered = renderIfcPreview(inspected.ifc)
          if (rendered.ok !== true) return rendered
          const previewDir = join(projectDir, '.engineering-hub', 'previews')
          mkdirSync(previewDir, { recursive: true })
          const previewPath = join(previewDir, 'ifc-' + basename(target).replace(/[^a-zA-Z0-9._-]+/g, '-') + '.svg')
          writeFileSync(previewPath, rendered.svg + '\n', 'utf8')
          return {
            ok: true,
            preview: {
              path: previewPath,
              relativePath: previewPath.startsWith(projectDir) ? previewPath.slice(projectDir.length + 1) : previewPath,
              points: rendered.points,
              bounds: rendered.bounds,
              bytes: Buffer.byteLength(rendered.svg, 'utf8'),
            },
          }
        }
        const result = action === 'preflight' ? preflightIfc(inspected.ifc) : inspected
        if (options.register === true) {
          const registered = registerReport(ctx, projectDir, target, action, result)
          if (registered !== undefined) result.artifact = registered.artifact
          if (registered !== undefined) result.run = registered.run
        }
        return result
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) }
      }
    },
  }
}

function registerReport(ctx, projectDir, target, kind, report) {
  const hub = ctx.get('designHub')
  if (hub === undefined || hub === null) return undefined
  const reports = join(projectDir, '.engineering-hub', 'reports')
  mkdirSync(reports, { recursive: true })
  const reportPath = join(reports, 'ifc-' + kind + '-' + randomUUID().slice(0, 8) + '.json')
  writeFileSync(reportPath, JSON.stringify({ target, kind, report, createdAt: new Date().toISOString() }, null, 2) + '\n', 'utf8')
  const run = hub.runs.create({ engine: 'ifc', label: 'IFC ' + kind + ' · ' + basename(target), status: 'succeeded', input: { target, kind } }, projectDir)
  const artifact = hub.artifacts.add({ title: 'IFC ' + kind + ' · ' + basename(target), paths: [reportPath], kind: 'doc', source: 'engineering', runId: run.ok === true ? run.run.id : '', tags: ['ifc', 'bim', kind], notes: 'Generated by ifc-hub P1.', design: { engineering: { domain: 'ifc', target, kind, reportPath } } }, projectDir)
  return {
    artifact: artifact.ok === true ? artifact.artifact : undefined,
    run: run.ok === true ? run.run : undefined,
  }
}

export function apply(ctx) {
  const skills = typeof ctx.get === 'function' ? ctx.get('skills') : undefined
  if (skills && typeof skills.register === 'function') {
    try {
      ctx.effect(() => skills.register({ name: IFC_SKILL_NAME, description: IFC_SKILL_DESCRIPTION, whenToUse: IFC_SKILL_WHEN_TO_USE, content: IFC_SKILL_CONTENT, source: 'runtime' }), 'ifc-hub: ifc-review skill')
    } catch (error) {
      log('skill registration failed', error instanceof Error ? error.message : String(error))
    }
  }
  try {
    ctx.effect(() => ctx.tools.register(toolDefinition(ctx)), 'ifc-hub: tool ifc_inspect')
  } catch (error) {
    log('ifc_inspect registration failed', error instanceof Error ? error.message : String(error))
  }
  ctx.inject(['webServer'], (webCtx) => {
    try {
      const wd = typeof ctx.get === 'function' ? ctx.get('workingDirectory') : undefined
      const defaultProjectDir = wd !== null && wd !== undefined && typeof wd.defaultDirectory === 'string' ? wd.defaultDirectory : process.cwd()
      const designHub = typeof ctx.get === 'function' ? ctx.get('designHub') : undefined
      webCtx.effect(
        () => webCtx.webServer.register({ kind: 'prefix', path: '/ifc-hub', handler: createWebHandler({ defaultProjectDir, designHub }) }),
        'ifc-hub: web routes',
      )
    } catch (error) {
      log('web route registration failed', error instanceof Error ? error.message : String(error))
    }
  })
}

function sendJson(response, status, value) {
  const body = JSON.stringify(value)
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.end(body)
}

function scanIfcFiles(projectDir) {
  const files = []
  const skip = new Set(['node_modules', '.git', '.design-hub', '.engineering-hub', 'dist', 'build', 'coverage'])
  const walk = (dir, depth) => {
    if (depth > 5 || files.length >= 200) return
    let entries
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (files.length >= 200) return
      if (entry.name.startsWith('.') || skip.has(entry.name)) continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) { walk(full, depth + 1); continue }
      if (!/\.ifc$/i.test(entry.name)) continue
      try {
        const stat = statSync(full)
        files.push({ name: entry.name, path: relative(projectDir, full), bytes: stat.size, modified: stat.mtime.toISOString() })
      } catch { /* skip unreadable files */ }
    }
  }
  walk(projectDir, 0)
  return files.sort((left, right) => left.path.localeCompare(right.path))
}

function readJsonBody(request, limit = 64 * 1024) {
  return new Promise((resolve) => {
    let body = ''
    request.on('data', (chunk) => {
      body += chunk
      if (body.length > limit) body = body.slice(0, limit)
    })
    request.on('end', () => {
      try { resolve(JSON.parse(body || '{}')) } catch { resolve(null) }
    })
    request.on('error', () => resolve(null))
  })
}

function resolveProjectPath(projectDir, requested) {
  const target = isAbsolute(requested) ? resolve(requested) : resolve(projectDir, requested)
  if (target !== projectDir && target.startsWith(projectDir + sep) === false) return undefined
  return target
}

function createWebHandler(options = {}) {
  const defaultProjectDir = typeof options.defaultProjectDir === 'string' ? options.defaultProjectDir : process.cwd()
  return async function handle(request, response) {
    const method = String(request?.method ?? 'GET').toUpperCase()
    let url
    try { url = new URL(String(request?.url ?? '/'), 'http://ifc-hub.local') } catch { url = new URL('http://ifc-hub.local/') }
    if (method === 'POST' && url.pathname === '/ifc-hub/report') {
      const body = await readJsonBody(request)
      if (body === null) { sendJson(response, 400, { ok: false, error: 'JSON body 无效。' }); return }
      const projectDir = resolve(String(body.project || defaultProjectDir))
      const requested = typeof body.path === 'string' ? body.path : ''
      if (requested === '') { sendJson(response, 400, { ok: false, error: '需要 path。' }); return }
      const target = resolveProjectPath(projectDir, requested)
      if (target === undefined) { sendJson(response, 403, { ok: false, error: '路径必须位于项目目录内。' }); return }
      let text
      try { text = readFileSync(target, 'utf8') } catch (error) {
        sendJson(response, 404, { ok: false, error: 'IFC 读取失败：' + String(error && error.message ? error.message : error) })
        return
      }
      if (options.designHub === undefined || options.designHub === null) {
        sendJson(response, 503, { ok: false, error: 'designHub 服务不可用。' })
        return
      }
      const inspected = inspectIfc(text, target)
      const report = { ok: true, ifc: inspected.ifc, preflight: preflightIfc(inspected.ifc) }
      const registered = registerReport({ get: (name) => name === 'designHub' ? options.designHub : undefined }, projectDir, target, 'inspect', report)
      sendJson(response, 200, { ok: true, artifact: registered && registered.artifact, run: registered && registered.run })
      return
    }
    if (method !== 'GET' && method !== 'HEAD') {
      response.setHeader('allow', 'GET, HEAD, POST')
      sendJson(response, 405, { ok: false, error: 'IFC 接口只支持 GET/HEAD/POST report。' })
      return
    }
    const projectDir = resolve(String(url.searchParams.get('project') || defaultProjectDir))
    if (url.pathname === '/ifc-hub/files') {
      sendJson(response, 200, { ok: true, project: projectDir, files: scanIfcFiles(projectDir) })
      return
    }
    if (url.pathname === '/ifc-hub/history' || url.pathname === '/ifc-hub/history/compare') {
      const requestedHistory = String(url.searchParams.get('path') || '')
      if (requestedHistory === '') { sendJson(response, 400, { ok: false, error: '需要 path。' }); return }
      const targetHistory = resolveProjectPath(projectDir, requestedHistory)
      if (targetHistory === undefined) { sendJson(response, 403, { ok: false, error: '路径必须位于项目目录内。' }); return }
      if (url.pathname === '/ifc-hub/history/compare') {
        const before = String(url.searchParams.get('before') || '')
        const after = String(url.searchParams.get('after') || '')
        if (before === '' || after === '') { sendJson(response, 400, { ok: false, error: '需要 before/after。' }); return }
        sendJson(response, 200, compareIfcHistory(options.designHub, projectDir, targetHistory, before, after))
        return
      }
      sendJson(response, 200, listIfcHistory(options.designHub, projectDir, targetHistory))
      return
    }
    const requested = String(url.searchParams.get('path') || '')
    if (requested === '') { sendJson(response, 400, { ok: false, error: '需要 path。' }); return }
    const target = resolveProjectPath(projectDir, requested)
    if (target === undefined) {
      sendJson(response, 403, { ok: false, error: '路径必须位于项目目录内。' })
      return
    }
    let text
    try { text = readFileSync(target, 'utf8') } catch (error) {
      sendJson(response, 404, { ok: false, error: 'IFC 读取失败：' + String(error && error.message ? error.message : error) })
      return
    }
    const inspected = inspectIfc(text, target)
    if (url.pathname === '/ifc-hub/geometry/compare') {
      const beforePath = String(url.searchParams.get('before') || '')
      const afterPath = String(url.searchParams.get('after') || '')
      if (beforePath === '' || afterPath === '') { sendJson(response, 400, { ok: false, error: '需要 before/after 路径。' }); return }
      const beforeTarget = resolveProjectPath(projectDir, beforePath)
      const afterTarget = resolveProjectPath(projectDir, afterPath)
      if (beforeTarget === undefined || afterTarget === undefined) { sendJson(response, 403, { ok: false, error: '路径必须位于项目目录内。' }); return }
      const beforeMesh = extractIfcMesh(beforeTarget)
      const afterMesh = extractIfcMesh(afterTarget)
      if (beforeMesh.ok !== true) { sendJson(response, 422, beforeMesh); return }
      if (afterMesh.ok !== true) { sendJson(response, 422, afterMesh); return }
      sendJson(response, 200, compareGeometry(beforeMesh, afterMesh))
      return
    }
    if (url.pathname === '/ifc-hub/mesh') {
      const mesh = extractIfcMesh(target)
      sendJson(response, mesh.ok === true ? 200 : 422, mesh)
      return
    }
    if (url.pathname === '/ifc-hub/preview') {
      const preview = renderIfcPreview(inspected.ifc)
      if (preview.ok !== true) { sendJson(response, 400, preview); return }
      response.statusCode = 200
      response.setHeader('content-type', 'image/svg+xml; charset=utf-8')
      response.setHeader('cache-control', 'no-store')
      response.end(preview.svg)
      return
    }
    if (url.pathname !== '/ifc-hub/inspect') { sendJson(response, 404, { ok: false, error: 'unknown route' }); return }
    const preflight = preflightIfc(inspected.ifc)
    sendJson(response, 200, { ok: true, ifc: inspected.ifc, preflight })
  }
}

export { toolDefinition, registerReport }
