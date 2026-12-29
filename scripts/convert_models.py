"""Build two of the ONNX models in public/models from their published weights.

    pip install onnx numpy
    python scripts/convert_models.py colorize colorization_release_v2-9b330a0b.pth public/models/colorize-v1.onnx
    python scripts/convert_models.py shrink u2net.onnx public/models/cutout-best-v1.onnx

Sources:
  https://colorizers.s3.us-east-2.amazonaws.com/colorization_release_v2-9b330a0b.pth
  https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net.onnx

Weights are stored as 8-bit integers, one scale per channel, and turned back into
floats when the model loads. That makes the files about a quarter of the size.
The third, cutout-quick-v1.onnx, is rembg's u2netp.onnx unchanged. It is small already, and 8-bit
weights ruin its masks.

Browsers keep these files for a year, so raise the version in the name when one changes.
"""

import pickle
import sys
from collections import OrderedDict

import numpy as np
import onnx
import onnx.version_converter
from onnx import TensorProto, helper, numpy_helper


class Storage:
    def __init__(self, key, size):
        self.key, self.size, self.data = key, size, None


def read_pth(path):
    """Read a pre-1.6 PyTorch state dict without PyTorch, and without running its code."""
    storages = {}

    class Reader(pickle.Unpickler):
        def find_class(self, module, name):
            if name == "OrderedDict":
                return OrderedDict
            if name == "_rebuild_tensor_v2":
                return lambda storage, offset, size, *_: (storage, offset, size)
            if name == "_rebuild_tensor":
                return lambda storage, offset, size, _stride: (storage, offset, size)
            if module == "torch" and name.endswith("Storage"):
                return name
            raise pickle.UnpicklingError(f"unexpected {module}.{name}")

        def persistent_load(self, saved):
            _, kind, key, _, size = saved[:5]
            return storages.setdefault(key, Storage(kind, size))

    with open(path, "rb") as file:
        for _ in range(3):  # magic number, protocol, system info
            pickle.load(file)
        state = Reader(file).load()
        for key in pickle.load(file):
            size = int(np.fromfile(file, "<i8", 1)[0])
            kind = "<f4" if storages[key].key == "FloatStorage" else "<i8"
            storages[key].data = np.fromfile(file, kind, size)
    return {
        name: storage.data[offset : offset + int(np.prod(size))].reshape(size)
        for name, (storage, offset, size) in state.items()
    }


def build_colorizer(weights):
    """The ECCV 2016 network from richzhang/colorization, as an ONNX graph."""
    nodes, initializers = [], []
    current = "lightness"

    def add(kind, tensors=(), **attributes):
        nonlocal current
        names = []
        for name, value in tensors:
            initializers.append(numpy_helper.from_array(value, name))
            names.append(name)
        output = f"t{len(nodes)}"
        nodes.append(helper.make_node(kind, [current, *names], [output], **attributes))
        current = output

    def tensors(prefix, *parts):
        return [(f"{prefix}.{part}", weights[f"{prefix}.{part}"]) for part in parts]

    add("Sub", [("mean", np.float32(50))])
    add("Div", [("range", np.float32(100))])
    strides = {1: [1, 2], 2: [1, 2], 3: [1, 1, 2]}
    for block in range(1, 8):
        dilation = 2 if block in (5, 6) else 1
        for i, stride in enumerate(strides.get(block, [1, 1, 1])):
            add(
                "Conv",
                tensors(f"model{block}.{i * 2}", "weight", "bias"),
                strides=[stride] * 2,
                pads=[dilation] * 4,
                dilations=[dilation] * 2,
            )
            add("Relu")
        norm = f"model{block}.{len(strides.get(block, [1, 1, 1])) * 2}"
        add(
            "BatchNormalization",
            tensors(norm, "weight", "bias", "running_mean", "running_var"),
            epsilon=1e-5,
        )
    add("ConvTranspose", tensors("model8.0", "weight", "bias"), strides=[2, 2], pads=[1] * 4)
    add("Relu")
    for i in (2, 4):
        add("Conv", tensors(f"model8.{i}", "weight", "bias"), pads=[1] * 4)
        add("Relu")
    add("Conv", tensors("model8.6", "weight", "bias"))
    add("Softmax", axis=1)
    add("Conv", tensors("model_out", "weight"))
    add("Mul", [("ab_range", np.float32(110))])
    nodes[-1].output[0] = "ab"
    graph = helper.make_graph(
        nodes,
        "colorize",
        [helper.make_tensor_value_info("lightness", TensorProto.FLOAT, [1, 1, 224, 224])],
        [helper.make_tensor_value_info("ab", TensorProto.FLOAT, [1, 2, 56, 56])],
        initializers,
    )
    return helper.make_model(graph, opset_imports=[helper.make_opsetid("", 13)], ir_version=8)


def shrink(model):
    """Store large convolution weights as int8 with a scale per output channel."""
    if model.opset_import[0].version < 13:
        model = onnx.version_converter.convert_version(model, 13)
    graph = model.graph
    for node in [n for n in graph.node if n.op_type == "Constant"]:
        node.attribute[0].t.name = node.output[0]
        graph.initializer.append(node.attribute[0].t)
        graph.node.remove(node)
    axes = {n.input[1]: 0 if n.op_type == "Conv" else 1 for n in graph.node if "Conv" in n.op_type}
    added, kept = [], []
    for tensor in list(graph.initializer):
        value = numpy_helper.to_array(tensor)
        if tensor.name not in axes or value.dtype != np.float32 or value.size < 1024:
            kept.append(tensor)
            continue
        axis = axes[tensor.name]
        others = tuple(i for i in range(value.ndim) if i != axis)
        scale = np.maximum(np.abs(value).max(axis=others) / 127, 1e-12).astype(np.float32)
        shape = [-1 if i == axis else 1 for i in range(value.ndim)]
        small = np.clip(np.round(value / scale.reshape(shape)), -127, 127).astype(np.int8)
        kept += [
            numpy_helper.from_array(small, f"{tensor.name}_int8"),
            numpy_helper.from_array(scale, f"{tensor.name}_scale"),
        ]
        added.append(
            helper.make_node(
                "DequantizeLinear",
                [f"{tensor.name}_int8", f"{tensor.name}_scale"],
                [tensor.name],
                axis=axis,
            )
        )
    nodes = added + list(graph.node)
    names = {tensor.name for tensor in graph.initializer}
    used = {name for node in nodes for name in node.input}
    kept = [tensor for tensor in kept if tensor.name in used]
    inputs = [value for value in graph.input if value.name not in names]
    for field, values in ((graph.initializer, kept), (graph.node, nodes), (graph.input, inputs)):
        del field[:]
        field.extend(values)
    onnx.checker.check_model(model)
    return model


if __name__ == "__main__":
    if len(sys.argv) != 4 or sys.argv[1] not in ("colorize", "shrink"):
        sys.exit(__doc__)
    command, source, target = sys.argv[1:]
    full = build_colorizer(read_pth(source)) if command == "colorize" else onnx.load(source)
    onnx.save(shrink(full), target)
