"""Regenerate the two small project shells with py-aep 0.21.0. No AE installation required."""
import os, sys, tempfile, base64,wave
from pathlib import Path
from py_aep.models.properties.gradient import Gradient,GradientAlphaStop,GradientColorStop
import py_aep as ae
root=Path(__file__).resolve().parents[1]
def keys(prop,values):
 for n,value in enumerate(values):
  prop.set_value_at_time(n/comp.frame_rate,value)
 for k in prop.keyframes:k.out_interpolation_type=ae.KeyframeInterpolationType.HOLD
def group(layer,kind):
 gr=layer['ADBE Root Vectors Group'].add_property('ADBE Vector Group')
 content=gr['ADBE Vectors Group']
 path=content.add_property('ADBE Vector Shape - Group')['ADBE Vector Shape']
 box=ae.Shape([[-960,-540],[960,-540],[960,540],[-960,540]])
 if kind=='Paper':
  path.value=box
  ink=content.add_property('ADBE Vector Graphic - G-Fill')
  ink['ADBE Vector Grad Type'].value=2
  ink['ADBE Vector Grad Start Pt'].value=[0.,0.]
  ink['ADBE Vector Grad End Pt'].value=[1102.5,0.]
  ink['ADBE Vector Grad Colors'].value=Gradient([GradientColorStop(0.,.5,(237/255,)*3),GradientColorStop(1.,.5,(212/255,)*3)],[GradientAlphaStop(0.,.5,1.),GradientAlphaStop(1.,.5,1.)])
  return
 keys(path,[box,box])
 paint=content.add_property('ADBE Vector Graphic - '+kind)
 if kind=='Fill':paint['ADBE Vector Fill Rule'].value=2.
 else:
  for n in ['Cap','Join']:paint['ADBE Vector Stroke Line '+n].value=2.
  keys(paint['ADBE Vector Stroke Width'],[2.,3.])
 keys(paint['ADBE Vector '+kind+' Color'],[[.25,.5,.75,1.],[.75,.5,.25,1.]])
 keys(paint['ADBE Vector '+kind+' Opacity'],[100.,45.])
with tempfile.TemporaryDirectory() as tmp:
 os.chdir(tmp)
 with wave.open('Soundtrack.wav','wb') as w:
  w.setparams((2,2,44100,0,'NONE','')); w.writeframes(b'\0'*(4*4711647))
 out=[]
 for sound in (False,True):
  project=ae.new(platform='macos').project
  comp=project.root_folder.add_comp('Animation',1920,1080,1.,6404*1001/60000,60000/1001)
  if sound:
   src=project.import_file(ae.ImportOptions('Soundtrack.wav'))
   z=comp.add(src);z.name='Soundtrack'
  p=comp.add_shape();p.name='Background';group(p,'Paper')
  layer=comp.add_shape();layer.name='Shapes';group(layer,'Fill');group(layer,'Stroke')
  filename='sound.aep' if sound else 'silent.aep'
  project.save(filename)
  b=Path(filename).read_bytes()
  print(filename,len(b),comp.frame_duration,[(i.name,i.id) for i in comp.layers])
  # Templates are embedded in the TypeScript module.
  out.append('export const '+('withAudio' if sound else 'silent')+'="'+base64.b64encode(b).decode()+'"')
 (root/'src'/'shells.ts').write_text('// Generated with py-aep by scripts/templates.py\n'+'\n'.join(out)+'\n')
