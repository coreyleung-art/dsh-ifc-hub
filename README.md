# IFC Hub · IFC / BIM 只读审阅

> Design Hub 的独立 BIM 交换文件审阅包 P0。不做碰撞检测、规范审查。

## 能力

- 解析 `ISO-10303-21` IFC 物理文件
- schema：IFC2X3 / IFC4 / IFC4X3
- 项目/场地/建筑/楼层/空间
- 空间树：IFCRELAGGREGATES 层级、根节点、深度、包含构件数
- 属性值抽取：IFCPROPERTYSET → IFCPROPERTYSINGLEVALUE（IFCLABEL/IFCREAL/IFCBOOLEAN 等）
- 属性↔构件关联：IFCRELDEFINESBYPROPERTIES
- 构件分类：architectural / structural / MEP / other
- 楼层标高一致性：重复/非单调检测
- 常见构件统计：墙、门、窗、板、梁、柱、基础、屋顶、楼梯、幕墙、管道/风管/桥架等
- IFCSIUNIT / IFCCONVERSIONBASEDUNIT 单位
- IFCPROPERTYSET 数量
- CARTESIAN_POINT 坐标与近似包围盒
- 交接预检：schema/实体/项目/建筑/楼层/空间树/标高一致性/单位/构件/属性集/几何点/坐标跨度
- 可选通过 `designHub` 登记 JSON 报告、Run 与 Artifact

## 工具

```js
ifc_inspect({ action: 'formats' })
ifc_inspect({ action: 'inspect', path: 'model.ifc' })
ifc_inspect({ action: 'preflight', path: 'model.ifc', register: true })
ifc_inspect({ action: 'preview', path: 'model.ifc' })
```

## 边界

- 不做碰撞检测/规范审查/工程量/4D/5D
- 不解析几何布尔、B-rep、材质渲染
- 不修改 IFC、不转格式
- 点坐标包围盒不是精确几何包围盒

## 测试

```bash
node tests/ifc.test.mjs
```
