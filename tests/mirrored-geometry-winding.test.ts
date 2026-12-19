import { describe, expect, test } from "bun:test"
import jscad from "@jscad/modeling"
import { convertJscadModelToGltf, convertJscadPlanToGltf } from "../lib"

const extractMeshAttributes = (gltfJson: string) => {
  const gltf = JSON.parse(gltfJson)
  const uri: string = gltf.buffers[0].uri
  const bin = Buffer.from(uri.split(",")[1]!, "base64")

  const readVec3 = (accessorIndex: number): Float32Array => {
    const acc = gltf.accessors[accessorIndex]
    const bv = gltf.bufferViews[acc.bufferView]
    const offset = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0)
    return new Float32Array(bin.buffer, bin.byteOffset + offset, acc.count * 3)
  }

  const attrs = gltf.meshes[0].primitives[0].attributes
  return {
    positions: readVec3(attrs.POSITION),
    normals: readVec3(attrs.NORMAL),
    colors: attrs.COLOR_0 !== undefined ? readVec3(attrs.COLOR_0) : undefined,
  }
}

const computeSignedVolume = (positions: Float32Array): number => {
  let volume6 = 0
  for (let i = 0; i < positions.length; i += 9) {
    const ax = positions[i]!
    const ay = positions[i + 1]!
    const az = positions[i + 2]!
    const bx = positions[i + 3]!
    const by = positions[i + 4]!
    const bz = positions[i + 5]!
    const cx = positions[i + 6]!
    const cy = positions[i + 7]!
    const cz = positions[i + 8]!
    // det([a, b, c]) = a · (b × c)
    volume6 +=
      ax * (by * cz - bz * cy) +
      ay * (bz * cx - bx * cz) +
      az * (bx * cy - by * cx)
  }
  return volume6 / 6
}

const assertOutwardWindingAndNormals = (
  positions: Float32Array,
  normals: Float32Array,
  expectedCenter: [number, number, number],
  expectedVolume: number,
) => {
  const signedVolume = computeSignedVolume(positions)
  expect(signedVolume).toBeCloseTo(expectedVolume, 4)

  for (let i = 0; i < positions.length; i += 9) {
    const cx = (positions[i]! + positions[i + 3]! + positions[i + 6]!) / 3
    const cy = (positions[i + 1]! + positions[i + 4]! + positions[i + 7]!) / 3
    const cz = (positions[i + 2]! + positions[i + 5]! + positions[i + 8]!) / 3
    const dx = cx - expectedCenter[0]
    const dy = cy - expectedCenter[1]
    const dz = cz - expectedCenter[2]
    const nx = normals[i]!
    const ny = normals[i + 1]!
    const nz = normals[i + 2]!
    expect(dx * nx + dy * ny + dz * nz).toBeGreaterThan(0)
  }
}

describe("mirrored geometry winding and normals", () => {
  test("flips triangle winding and normals outward for mirrorX and negative-scale geom3", async () => {
    const mirrored = jscad.transforms.mirrorX(
      jscad.primitives.cuboid({ size: [2, 4, 6] }),
    )
    const result = await convertJscadModelToGltf(
      { geometries: [{ geom: mirrored }] },
      { format: "gltf" },
    )
    const { positions, normals } = extractMeshAttributes(result.data as string)
    assertOutwardWindingAndNormals(positions, normals, [0, 0, 0], 48)
  })

  test("handles double-mirroring (positive det), triple-mirroring (negative det), and axisTransform", async () => {
    const doubleMirrored = jscad.transforms.mirrorY(
      jscad.transforms.mirrorX(jscad.primitives.cuboid({ size: [2, 2, 2] })),
    )
    const doubleResult = await convertJscadModelToGltf(
      { geometries: [{ geom: doubleMirrored }] },
      { format: "gltf" },
    )
    const doubleAttrs = extractMeshAttributes(doubleResult.data as string)
    assertOutwardWindingAndNormals(
      doubleAttrs.positions,
      doubleAttrs.normals,
      [0, 0, 0],
      8,
    )

    const tripleMirrored = jscad.transforms.translate(
      [5, 0, 0],
      jscad.transforms.rotateZ(
        Math.PI / 4,
        jscad.transforms.mirrorZ(
          jscad.transforms.mirrorY(
            jscad.transforms.mirrorX(
              jscad.primitives.cuboid({ size: [2, 2, 2] }),
            ),
          ),
        ),
      ),
    )
    const tripleResult = await convertJscadModelToGltf(
      { geometries: [{ geom: tripleMirrored }] },
      { format: "gltf", axisTransform: "jscad_y+ -> gltf_z+" },
    )
    const tripleAttrs = extractMeshAttributes(tripleResult.data as string)
    assertOutwardWindingAndNormals(
      tripleAttrs.positions,
      tripleAttrs.normals,
      [5, 0, 0],
      8,
    )
  })

  test("preserves outward normals via convertJscadPlanToGltf and keeps vertex colors aligned", async () => {
    const planResult = await convertJscadPlanToGltf(
      {
        type: "transform",
        matrix: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
        shape: { type: "cube", size: 2 },
      },
      { format: "gltf" },
    )
    const planAttrs = extractMeshAttributes(planResult.data as string)
    assertOutwardWindingAndNormals(
      planAttrs.positions,
      planAttrs.normals,
      [0, 0, 0],
      8,
    )

    // Verify per-vertex colors stay paired with their transformed vertices after winding reversal
    const coloredTriangle = {
      polygons: [
        {
          vertices: [
            { pos: [1, 0, 0], color: [1, 0, 0] },
            { pos: [0, 1, 0], color: [0, 1, 0] },
            { pos: [0, 0, 1], color: [0, 0, 1] },
          ],
        },
      ],
      transforms: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    }
    const colorResult = await convertJscadModelToGltf(
      { geometries: [{ geom: coloredTriangle }] },
      { format: "gltf" },
    )
    const { positions, colors } = extractMeshAttributes(
      colorResult.data as string,
    )
    expect(colors).toBeDefined()
    for (let i = 0; i < positions.length; i += 3) {
      const [x, y, z] = [positions[i]!, positions[i + 1]!, positions[i + 2]!]
      const [r, g, b] = [colors![i]!, colors![i + 1]!, colors![i + 2]!]
      if (x === -1) expect([r, g, b]).toEqual([1, 0, 0])
      else if (y === 1) expect([r, g, b]).toEqual([0, 1, 0])
      else if (z === 1) expect([r, g, b]).toEqual([0, 0, 1])
      else throw new Error(`Unexpected vertex (${x}, ${y}, ${z})`)
    }
  })
})
