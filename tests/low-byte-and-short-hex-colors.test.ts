import { describe, expect, it } from "bun:test"
import * as jscadModeling from "@jscad/modeling"
import { Buffer } from "node:buffer"
import { convertJscadModelToGltf } from "../lib/index"

interface GltfColorSubset {
  meshes: Array<{ primitives: Array<{ attributes: { COLOR_0?: number } }> }>
  accessors: Array<{ bufferView: number }>
  bufferViews: Array<{ byteOffset: number; byteLength: number }>
  buffers: Array<{ uri: string }>
  materials?: Array<{
    pbrMetallicRoughness?: {
      baseColorFactor?: [number, number, number, number]
    }
  }>
}

function readFirstVertexColor(gltfJson: string): [number, number, number] {
  const parsed = JSON.parse(gltfJson) as GltfColorSubset
  const accessorIdx = parsed.meshes[0]?.primitives[0]?.attributes.COLOR_0
  if (accessorIdx === undefined) {
    throw new Error("Missing COLOR_0 accessor")
  }
  const bufferView =
    parsed.bufferViews[parsed.accessors[accessorIdx]!.bufferView]!
  const base64 = parsed.buffers[0]!.uri.split(",")[1]!
  const raw = Buffer.from(base64, "base64")
  const floats = new Float32Array(
    raw.buffer,
    raw.byteOffset + bufferView.byteOffset,
    bufferView.byteLength / 4,
  )
  return [floats[0]!, floats[1]!, floats[2]!]
}

describe("low-byte hex, 4-digit #rgba, and rgb(1,1,1) color scaling", () => {
  it("scales 0x01 hex bytes as 1/255 instead of clamping to 1.0", async () => {
    const geom = jscadModeling.primitives.cuboid({ size: [1, 1, 1] })
    const result = await convertJscadModelToGltf(
      { geometries: [{ geom, color: "#0180ff" }] },
      { format: "gltf" },
    )
    const [r, g, b] = readFirstVertexColor(String(result.data))
    expect(r).toBeCloseTo(1 / 255, 5)
    expect(g).toBeCloseTo(128 / 255, 5)
    expect(b).toBeCloseTo(1, 5)
  })

  it("supports 4-digit #rgba shorthand and scales rgb(1, 1, 1) in [0, 255]", async () => {
    const geom = jscadModeling.primitives.cuboid({ size: [1, 1, 1] })

    const shortRgba = await convertJscadModelToGltf(
      { geometries: [{ geom, material: { color: "#f00f" } }] },
      { format: "gltf" },
    )
    const parsedShort = JSON.parse(String(shortRgba.data)) as GltfColorSubset
    const shortFactor =
      parsedShort.materials?.[0]?.pbrMetallicRoughness?.baseColorFactor
    expect(shortFactor?.[0]).toBeCloseTo(1, 5)
    expect(shortFactor?.[1]).toBeCloseTo(0, 5)
    expect(shortFactor?.[2]).toBeCloseTo(0, 5)

    const lowRgb = await convertJscadModelToGltf(
      { geometries: [{ geom, material: { color: "rgb(1, 1, 1)" } }] },
      { format: "gltf" },
    )
    const parsedLow = JSON.parse(String(lowRgb.data)) as GltfColorSubset
    const lowFactor =
      parsedLow.materials?.[0]?.pbrMetallicRoughness?.baseColorFactor
    expect(lowFactor?.[0]).toBeLessThan(0.01)
    expect(lowFactor?.[0]).toBeGreaterThan(0)
    expect(lowFactor?.[1]).toBeCloseTo(lowFactor![0], 6)
    expect(lowFactor?.[2]).toBeCloseTo(lowFactor![0], 6)
  })

  it("rejects malformed 8-character hex with non-hex alpha digits", async () => {
    const geom = jscadModeling.primitives.cuboid({ size: [1, 1, 1] })
    await expect(
      convertJscadModelToGltf(
        { geometries: [{ geom, material: { color: "#ff0000zz" } }] },
        { format: "gltf" },
      ),
    ).rejects.toThrow()
  })
})
