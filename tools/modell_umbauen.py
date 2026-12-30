import onnx, numpy as np, onnxruntime as ort
from onnx import numpy_helper as nh, helper as h, TensorProto as T, shape_inference
m=onnx.load('m/ppms.onnx'); g=m.graph
out=g.output[0].name; prod={o:n for n in g.node for o in n.output}
n=prod[out]; print(n.op_type,n.input,[ (a.name,h.get_attribute_value(a)) for a in n.attribute]); 
x=n.input[0]
for _ in range(3): p=prod.get(x); print('  <-',p.op_type,p.input[:3]) ; x=p.input[0]
si=shape_inference.infer_shapes(m); print([ (v.name,[d.dim_value for d in v.type.tensor_type.shape.dim]) for v in si.graph.value_info if v.name==n.input[0]])
GR={'door':[14,58],'glass':[8,63,147,1,2,4,6,9,11,13,16,20,25,29,32,48,52,68,72,79,94],'solid':[0,22,27,42,43,89,100,134,144,146,148],'floor':[3,28],'ceil':[5],'curtain':[18]}
W=np.zeros((6,150,1,1),np.float32)
for i,(k,v) in enumerate(GR.items()): W[i,v]=1
raw=n.input[0]
# letzten Resize ersetzen: Logits auf 256x256, Softmax, Klassen zu 6 Gruppen zusammenfassen
g.node.remove(n)
mode=[a for a in n.attribute]
g.initializer.extend([nh.from_array(np.array([1,150,256,256],np.int64),'grp_size'),nh.from_array(W,'grp_w')])
r=h.make_node('Resize',[raw,'','','grp_size'],['grp_r']); r.attribute.extend(mode)
g.node.extend([r,h.make_node('Softmax',['grp_r'],['grp_s'],axis=1),h.make_node('Conv',['grp_s','grp_w'],['groups'])])
del g.output[:]; g.output.extend([h.make_tensor_value_info('groups',T.FLOAT,[1,6,256,256])])
onnx.checker.check_model(m); onnx.save(m,'m/groups_fp32.onnx')
# Gewichte als fp16 ablegen, beim Laden wieder nach fp32 (halbe Dateigröße)
new=[]; casts=[]
for t in list(g.initializer):
    a=nh.to_array(t)
    if t.data_type==T.FLOAT and a.size>256:
        g.initializer.remove(t); g.initializer.append(nh.from_array(a.astype(np.float16),t.name+'_h')); casts.append(h.make_node('Cast',[t.name+'_h'],[t.name],to=T.FLOAT))
cn=0
for nd in list(g.node):
    if nd.op_type=='Constant':
        a=h.get_attribute_value(nd.attribute[0])
        if isinstance(a,onnx.TensorProto) and a.data_type==T.FLOAT:
            v=nh.to_array(a)
            if v.size>256: g.node.remove(nd); g.initializer.append(nh.from_array(v.astype(np.float16),nd.output[0]+'_h')); casts.append(h.make_node('Cast',[nd.output[0]+'_h'],[nd.output[0]],to=T.FLOAT)); cn+=1
for i,c in enumerate(casts): g.node.insert(i,c)
onnx.checker.check_model(m); onnx.save(m,'m/openings.onnx'); print(len(casts),cn)
import os,time; print(os.path.getsize('m/openings.onnx'))
x=np.random.rand(1,3,512,512).astype(np.float32); A=ort.InferenceSession('m/groups_fp32.onnx'); B=ort.InferenceSession('m/openings.onnx'); i=A.get_inputs()[0].name
a=A.run(None,{i:x})[0]; t=time.time(); b=B.run(None,{i:x})[0]; print(time.time()-t,a.shape,np.abs(a-b).max(),i)
