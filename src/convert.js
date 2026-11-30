// Turns the published model.safetensors into the two files the extension runs on: the fp16 token
// embedding table and the external ONNX weight blob. Pure logic over a reader and a
// writer, so the same code runs in the worker (OPFS) and in the node test (plain files).
import { Sha256, f32ToF16 } from "./sha256.js";

// read(offset, length) -> Uint8Array (a fresh or reusable buffer, valid until the next call)
export function parseSafetensors(read) {
  const head = read(0, 8);
  const n = Number(new DataView(head.buffer, head.byteOffset, 8).getBigUint64(0, true));
  if (!(n > 0 && n < 100e6)) throw new Error("模型文件头不正确");
  const meta = JSON.parse(new TextDecoder().decode(read(8, n)));
  return { base: 8 + n, tensors: meta };
}

function tensorInfo(st, name, shape) {
  const t = st.tensors[name];
  if (!t || t.dtype !== "F32") throw new Error(`模型文件里没有预期的张量 ${name}`);
  if (shape && (t.shape.length !== shape.length || t.shape.some((x, i) => x !== shape[i]))) throw new Error(`张量 ${name} 的形状与预期不符`);
  return { offset: st.base + t.data_offsets[0], bytes: t.data_offsets[1] - t.data_offsets[0], shape: t.shape };
}

const BLOCK = 8 << 20; // bytes of float32 handled at a time

// Converts a run of float32 at [offset, offset+bytes) to float16, feeding `write` and `sha` in order.
function convertRun(read, offset, bytes, write, sha, tick) {
  for (let o = 0; o < bytes; o += BLOCK) {
    const len = Math.min(BLOCK, bytes - o);
    const src = read(offset + o, len);
    const f32 = new Float32Array(src.buffer.slice(src.byteOffset, src.byteOffset + len));
    const out = new Uint16Array(len / 4);
    f32ToF16(f32, out);
    const b = new Uint8Array(out.buffer);
    write(b); sha.update(b); tick(len);
  }
}

export function buildEmbeddings(read, st, spec, write, tick = () => {}) {
  const t = tensorInfo(st, spec.tensor, [spec.rows, spec.dim]);
  const sha = new Sha256();
  convertRun(read, t.offset, t.bytes, write, sha, tick);
  if (sha.hex() !== spec.sha256) throw new Error("词表向量转换结果与参考不一致");
}

export function buildWeights(read, st, spec, write, tick = () => {}) {
  const sha = new Sha256();
  let at = 0;
  for (const r of spec.tensors) {
    if (r.offset !== at) throw new Error("权重清单不连续");
    const t = tensorInfo(st, r.tensor, r.shape);
    const fp32 = r.dtype === "F32";
    if (t.bytes !== r.bytes * (fp32 ? 1 : 2) || (fp32 && r.transpose)) throw new Error(`张量 ${r.tensor} 的格式与清单不符`);
    if (fp32) {
      const bytes = read(t.offset, t.bytes);
      write(bytes); sha.update(bytes); tick(t.bytes);
    } else if (!r.transpose) convertRun(read, t.offset, t.bytes, write, sha, tick);
    else {
      // The graph wants this matrix transposed (the exporter folded Linear into MatMul).
      const [rows, cols] = t.shape;
      const src = read(t.offset, t.bytes);
      const a = new Float32Array(src.buffer.slice(src.byteOffset, src.byteOffset + t.bytes)), b = new Float32Array(a.length);
      for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) b[j * rows + i] = a[i * cols + j];
      const out = new Uint16Array(b.length); f32ToF16(b, out);
      const bytes = new Uint8Array(out.buffer);
      write(bytes); sha.update(bytes); tick(t.bytes);
    }
    at += r.bytes;
  }
  if (at !== spec.bytes || sha.hex() !== spec.sha256) throw new Error("权重转换结果与参考不一致");
}

export const sourceBytes = (st, manifest) => tensorInfo(st, manifest.embeddings.tensor).bytes
  + manifest.weights.tensors.reduce((a, r) => a + r.bytes * (r.dtype === "F32" ? 1 : 2), 0);
