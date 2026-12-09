export const IFC_SKILL_NAME = 'ifc-review'
export const IFC_SKILL_DESCRIPTION =
  'IFC / BIM 只读审阅：属性/空间树/构件、IfcOpenShell 三角网格、几何摘要对比、点云预览；不做碰撞、规范审查或工程量。'
export const IFC_SKILL_WHEN_TO_USE =
  '当任务涉及 .ifc 文件交接、BIM 模型结构/楼层/构件/单位审阅时使用；纯 PCB、CAD STEP 或 UI 不适用。'
export const IFC_SKILL_CONTENT = `# IFC Review

把 IFC 模型从“能打开”推进到“项目/楼层/空间/构件/单位可检查”。它不是 BIM 碰撞或规范审查工具。

## 流程

1. \`ifc_inspect({ action: 'inspect', path: 'model.ifc' })\` 读取 schema、项目、建筑、楼层、空间、空间树、构件分类、属性值、属性↔构件关联、单位与点坐标包围盒。
2. 检查楼层名称/标高、构件分类、属性集值、单位与项目原点。
3. \`ifc_inspect({ action: 'preview', path: 'model.ifc' })\` 生成点云 SVG 预览（不是 BIM 渲染）。
4. \`ifc_inspect({ action: 'preflight', path: 'model.ifc' })\` 做交接预检。
5. 需要留档时传 \`register: true\`，通过 designHub 登记 JSON 报告、Run 与 Artifact。

## 预检

- 无 schema → warning
- 无实体 → error
- 无 IFCPROJECT → error
- 无 IFCBUILDING / IFCBUILDINGSTOREY → warning
- 无空间聚合关系 → warning
- 楼层标高重复/非单调 → warning
- 无长度单位 → warning
- 无构件 → warning
- 无属性集 → info
- 无 IFCCARTESIANPOINT → warning
- 包围盒跨度异常大 → warning

## 边界

- 只解析 IFC 实体、空间结构、属性与点坐标；三角网格由 IfcOpenShell 生成。
- 不做碰撞检测、规范审查、工程量、4D/5D 或几何布尔。
- 几何对比是包围盒/体积/面积/三角面摘要，不是逐面几何对齐。
- 不修改 IFC，不转换格式。
- 点坐标包围盒不是精确几何包围盒。`

export const IFC_TOOL_DESCRIPTION =
  'IFC / BIM 只读审阅：项目/场地/建筑/楼层/空间、构件、单位、属性集与点坐标包围盒，并做交接预检。'
