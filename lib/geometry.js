import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const SCRIPT = join(import.meta.dirname, 'ifc_geometry.py')

export function extractIfcMesh(path) {
  if (existsSync(SCRIPT) === false) return { ok: false, error: 'IFC 几何脚本缺失。' }
  try {
    const output = execFileSync('python', [SCRIPT, path], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 180000,
      maxBuffer: 64 * 1024 * 1024,
    })
    const parsed = JSON.parse(output)
    if (parsed === null || parsed.ok !== true) return { ok: false, error: parsed && parsed.error ? parsed.error : 'IFC 几何解析失败。' }
    return parsed
  } catch (error) {
    return { ok: false, error: 'IFC 几何引擎不可用：' + String(error && error.message ? error.message : error) }
  }
}
