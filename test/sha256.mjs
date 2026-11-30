// SHA-256 against node's, and float32 -> float16 against the reference files written by numpy.
import { createHash } from "node:crypto";
import { Sha256, f32ToF16 } from "../src/sha256.js";
let bad = 0; const check = (ok, what) => { console.log(ok ? "ok  " : "FAIL", what); if (!ok) bad++; };
for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 1 << 20]) {
  const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = (i * 131 + 7) & 255;
  const h = new Sha256(); for (let o = 0; o < n || o === 0; o += 777) { h.update(b.subarray(o, Math.min(n, o + 777))); if (!n) break; }
  if (h.hex() !== createHash("sha256").update(b).digest("hex")) { bad++; console.log("FAIL sha256 length", n); }
}
check(!bad, "sha256 matches node for 11 lengths, fed in pieces");
// Ties round to even; overflow goes to infinity; subnormals round correctly. (Whole-file equality with numpy is in convert.mjs.)
const cases = new Float32Array([0, -0, 1, -1, 65504, 65520, 65519.99, 1e-8, 2 ** -24, 2 ** -25, 3 * 2 ** -25, 1 + 2 ** -11, 1 + 3 * 2 ** -11, 1 + 2 ** -10, Infinity, -Infinity, NaN, 1e10]);
const want = [0, 0x8000, 0x3c00, 0xbc00, 0x7bff, 0x7c00, 0x7bff, 0, 1, 0, 2, 0x3c00, 0x3c02, 0x3c01, 0x7c00, 0xfc00, 0x7e00, 0x7c00];
const got = new Uint16Array(cases.length); f32ToF16(cases, got);
check(want.every((w, i) => w === got[i]), "float16 edge cases: " + [...got].map((x) => x.toString(16)).join(" "));
process.exit(bad ? 1 : 0);
