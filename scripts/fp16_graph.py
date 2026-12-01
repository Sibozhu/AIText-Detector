"""Write models_ms/encoder_graph_fp16.onnx: the same graph as encoder_graph.onnx, computing in float16.

The extension uses it on WebGPU adapters with the shader-f16 feature. The rotary position block stays float32. It reads the same external
weight file (weights_fp16.bin) at the same offsets and keeps float32 inputs and outputs, so nothing
else changes. encoder_graph.onnx casts every float16 weight to float32 and computes in float32.

    python3 -m pip install onnx onnxconverter-common
    python3 scripts/fp16_graph.py
"""
import collections
from pathlib import Path

import onnx
from onnx import TensorProto, helper
from onnxconverter_common import float16

root = Path(__file__).resolve().parents[1] / "models_ms"
model = onnx.load(root / "encoder_graph.onnx", load_external_data=False)
graph = model.graph

# The float32 tensors in the weight file (norm weights, biases) stay float32 on disk. During the
# conversion they stand in as float32 graph inputs, which get a Cast each; then they are initializers again.
kept = {}
for tensor in [t for t in graph.initializer if t.data_type == TensorProto.FLOAT]:
    kept[tensor.name] = TensorProto()
    kept[tensor.name].CopyFrom(tensor)
    graph.initializer.remove(tensor)
    graph.input.append(helper.make_tensor_value_info(tensor.name, TensorProto.FLOAT, list(tensor.dims)))
# The graph already holds float16 weights, which the converter takes as a sign it has run before.
model = float16.convert_float_to_float16(model, keep_io_types=True, disable_shape_infer=True, check_fp16_ready=False)
graph = model.graph
for value in [i for i in graph.input if i.name in kept]:
    graph.input.remove(value)
graph.initializer.extend(kept.values())

# Drop the Cast that widened each float16 weight.
renamed = {}
for node in [n for n in graph.node if n.op_type == "Cast" and n.input[0].endswith("__f16")]:
    renamed[node.output[0]] = node.input[0]
    graph.node.remove(node)
for node in graph.node:
    for index, name in enumerate(node.input):
        if name in renamed:
            node.input[index] = renamed[name]

# Casts to float32 inside the graph (masks) feed float16 maths now. Only the casts on the outputs stay float32.
outputs = {o.name for o in graph.output}
for node in graph.node:
    if node.op_type == "Cast" and not set(node.output) & outputs:
        for attribute in node.attribute:
            if attribute.name == "to" and attribute.i == TensorProto.FLOAT:
                attribute.i = TensorProto.FLOAT16

# The rotary position block stays float32: position times frequency needs more than float16's 11 bits, and the
# error grows with the position (at 2,048 tokens the per-token logits moved by 0.09 on average, 0.002 with this).
# Its nodes and its frequency table come back from the float32 graph; the casts that end the block now produce float16.
ROTARY = "/encoder/rotary_emb/"
original = onnx.load(root / "encoder_graph.onnx", load_external_data=False).graph
float32_nodes = {n.name: n for n in original.node if n.name.startswith(ROTARY)}
table = next(n for n in original.node if n.op_type == "Constant" and n.output[0] == float32_nodes[ROTARY + "Expand"].input[0])
float32_nodes[table.name] = table
inside = {o for n in float32_nodes.values() for o in n.output}
for node in graph.node:
    if node.name in float32_nodes:
        node.CopyFrom(float32_nodes[node.name])
for node in graph.node:
    if node.name in float32_nodes or not inside & set(node.input):
        continue
    for name in inside & set(node.input):
        exit_cast = next(n for n in graph.node if name in n.output)
        if exit_cast.op_type != "Cast":
            raise SystemExit(f"{exit_cast.name} leaves the float32 block without a Cast.")
        exit_cast.attribute[0].i = TensorProto.FLOAT16

external = lambda g: sorted((t.name.removesuffix("__f16"), t.data_type, tuple((e.key, e.value) for e in t.external_data)) for t in g.initializer)
if external(graph) != external(onnx.load(root / "encoder_graph.onnx", load_external_data=False).graph):
    raise SystemExit("The float16 graph must read the same tensors from the weight file.")
floats = {(v.name, v.type.tensor_type.elem_type) for v in [*graph.input, *graph.output] if v.type.tensor_type.elem_type != TensorProto.INT64}
if any(kind != TensorProto.FLOAT for _, kind in floats):
    raise SystemExit("Inputs and outputs must stay float32.")
onnx.save(model, root / "encoder_graph_fp16.onnx")
print(f"wrote {root / 'encoder_graph_fp16.onnx'}: {len(graph.node)} nodes,", dict(collections.Counter(n.op_type for n in graph.node).most_common(4)))
