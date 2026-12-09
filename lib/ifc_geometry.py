"""Tessellate IFC geometry to a compact mesh JSON for the Design Hub viewer."""
import json
import sys

import ifcopenshell
import ifcopenshell.geom

MAX_VERTICES = 240000
MAX_TRIANGLES = 320000


def main(path: str) -> None:
    model = ifcopenshell.open(path)
    settings = ifcopenshell.geom.settings()
    try:
        settings.set("use-world-coords", True)
    except Exception:
        pass
    try:
        settings.set("weld-vertices", True)
    except Exception:
        pass

    vertices = []
    indices = []
    bounds = None
    products = 0
    skipped = 0
    types = {}
    for product in model.by_type("IfcProduct"):
        if getattr(product, "Representation", None) is None:
            continue
        try:
            shape = ifcopenshell.geom.create_shape(settings, product)
        except Exception:
            skipped += 1
            continue
        geometry = shape.geometry
        raw_verts = list(geometry.verts or [])
        raw_faces = list(geometry.faces or [])
        if len(raw_verts) < 3 or len(raw_faces) < 3:
            continue
        base = len(vertices) // 3
        count = min(len(raw_verts) // 3, MAX_VERTICES - len(vertices) // 3)
        for i in range(count):
            x = float(raw_verts[i * 3])
            y = float(raw_verts[i * 3 + 1])
            z = float(raw_verts[i * 3 + 2])
            vertices.extend([x, y, z])
            if bounds is None:
                bounds = [x, y, z, x, y, z]
            else:
                bounds[0] = min(bounds[0], x)
                bounds[1] = min(bounds[1], y)
                bounds[2] = min(bounds[2], z)
                bounds[3] = max(bounds[3], x)
                bounds[4] = max(bounds[4], y)
                bounds[5] = max(bounds[5], z)
        for i in range(0, min(len(raw_faces), (MAX_TRIANGLES - len(indices) // 3) * 3), 3):
            a, b, c = int(raw_faces[i]), int(raw_faces[i + 1]), int(raw_faces[i + 2])
            if a < count and b < count and c < count:
                indices.extend([base + a, base + b, base + c])
        products += 1
        type_name = product.is_a()
        types[type_name] = types.get(type_name, 0) + 1
        if len(vertices) // 3 >= MAX_VERTICES or len(indices) // 3 >= MAX_TRIANGLES:
            break

    result = {
        "ok": True,
        "format": "mesh-json",
        "vertices": vertices,
        "indices": indices,
        "vertexCount": len(vertices) // 3,
        "triangleCount": len(indices) // 3,
        "products": products,
        "skipped": skipped,
        "types": types,
        "bounds": None if bounds is None else {"min": bounds[0:3], "max": bounds[3:6]},
        "truncated": len(vertices) // 3 >= MAX_VERTICES or len(indices) // 3 >= MAX_TRIANGLES,
    }
    json.dump(result, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    except Exception as error:
        json.dump({"ok": False, "error": str(error)}, sys.stdout, ensure_ascii=False)
        sys.exit(0)
