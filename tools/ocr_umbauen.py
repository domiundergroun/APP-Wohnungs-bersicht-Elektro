"""Bereitet die Texterkennung für die Schnellaufnahme des Verteilers vor.

PP-OCRv5 mobile (PaddleOCR, Apache 2.0) von Hugging Face:
  PaddlePaddle/PP-OCRv5_mobile_det_onnx        inference.onnx  → det.onnx
  PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx  inference.onnx  → rec.onnx, inference.yml → rec.yml
Aufruf: python3 tools/ocr_umbauen.py <Ordner mit det.onnx, rec.onnx, rec.yml>
Gewichte werden in halber Genauigkeit gespeichert und beim Rechnen zurückgewandelt. Das halbiert die Dateien, gerechnet wird wie zuvor.
"""
import sys, os
import numpy as np, onnx, yaml
from onnx import numpy_helper as nh, helper, TensorProto

src, out = sys.argv[1], 'app/src/main/assets/modell'
for name in ('det', 'rec'):
    m = onnx.load(os.path.join(src, name + '.onnx')); g = m.graph; casts = []
    for t in list(g.initializer):
        if t.data_type != TensorProto.FLOAT or np.prod(t.dims) < 256: continue
        a = nh.to_array(t); assert np.abs(a).max() < 65000
        h = nh.from_array(a.astype(np.float16), t.name + '_h'); g.initializer.remove(t); g.initializer.append(h)
        casts.append(helper.make_node('Cast', [h.name], [t.name], to=TensorProto.FLOAT))
    # Manche Modelle halten Gewichte als Constant-Knoten
    for n in list(g.node):
        if n.op_type != 'Constant' or not n.attribute or n.attribute[0].name != 'value': continue
        t = n.attribute[0].t
        if t.data_type != TensorProto.FLOAT or np.prod(t.dims) < 256: continue
        h = nh.from_array(nh.to_array(t).astype(np.float16), n.output[0] + '_h'); g.node.remove(n); g.initializer.append(h)
        casts.append(helper.make_node('Cast', [h.name], [n.output[0]], to=TensorProto.FLOAT))
    for c in reversed(casts): g.node.insert(0, c)
    m.ir_version = max(m.ir_version, 8)  # vorher müssten alle Gewichte auch Eingänge sein
    onnx.checker.check_model(m); onnx.save(m, f'{out}/ocr_{name}.onnx'); print(name, len(casts), os.path.getsize(f'{out}/ocr_{name}.onnx'))
chars = yaml.safe_load(open(os.path.join(src, 'rec.yml'), encoding='utf-8'))['PostProcess']['character_dict']
open(f'{out}/ocr_zeichen.txt', 'w', encoding='utf-8').write('\n'.join(chars))
