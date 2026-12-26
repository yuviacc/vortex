import ctypes as c, re
E=c.CDLL("libEGL.so.1")
G=c.CDLL("libGLESv2.so.2")
p,i,s=c.c_void_p,c.c_int,c.c_char_p
def wrap(lib,name,result,*types):
 f=getattr(lib,name);f.argtypes=types;f.restype=result;return f
def egl(*args):return wrap(E,*args)
def gl(*args):return wrap(G,*args)
display=egl('eglGetDisplay',p,p)(None)
assert egl("eglInitialize",i,p,p,p)(display,None,None)
active=p()
n=i()
assert egl("eglChooseConfig",i,p,p,p,i,p)(display,(i*5)(0x3040,64,0x3033,1,0x3038),c.byref(active),1,c.byref(n)) and n.value
ctx=egl("eglCreateContext",p,p,p,p,p)(display,active,None,(i*3)(0x3098,3,0x3038))
assert egl("eglMakeCurrent",i,p,p,p,p)(display,None,None,ctx)
print(gl('glGetString',s,i)(0x1F02))
from pathlib import Path
source=(Path(__file__).resolve().parents[1]/'dist'/'webgl.js').read_text()
vs,prefix,*shaders=re.findall(r'`([^`]+)`',source)
def shader(kind,source):
 obj=gl('glCreateShader',i,i)(kind)
 gl('glShaderSource',None,i,i,p,p)(obj,1,c.byref(s(source.encode())),None)
 gl('glCompileShader',None,i)(obj)
 ok=i()
 gl('glGetShaderiv',None,i,i,p)(obj,0x8b81,c.byref(ok))
 if not ok.value:
  msg=c.create_string_buffer(4096);gl('glGetShaderInfoLog',None,i,i,p,p)(obj,4096,None,msg);raise ValueError(msg.value)
 return obj
v=shader(0x8b31,vs)
programs=[]
for a in shaders:
 f=shader(0x8b30,prefix+a)
 prog=gl('glCreateProgram',i)()
 for obj in [v,f]:gl('glAttachShader',None,i,i)(prog,obj)
 gl('glLinkProgram',None,i)(prog)
 ok=i()
 gl('glGetProgramiv',None,i,i,p)(prog,0x8b82,c.byref(ok))
 assert ok.value
 programs.append(prog)
print('Compiled + linked',len(shaders),'passes')
F=c.c_float
W=144;H=96
def bind(unit,buf):
 gl('glActiveTexture',None,i)(33984+unit)
 gl('glBindTexture',None,i,i)(3553,buf)
def make(channels=4,data=None,nearest=False):
 t=i();fb=i()
 gl('glGenTextures',None,i,p)(1,c.byref(t));bind(0,t)
 for par,n in [(0x2801,9728 if nearest else 9729),(0x2800,9728 if nearest else 9729),(0x2802,33071),(0x2803,33071)]:
  gl('glTexParameteri',None,i,i,i)(3553,par,n)
 gl('glTexImage2D',None,i,i,i,i,i,i,i,i,p)(3553,0,0x881a if channels==4 else 0x822d,W,H,0,0x1908 if channels==4 else 0x1903,0x1406,data)
 gl('glGenFramebuffers',None,i,p)(1,c.byref(fb));gl('glBindFramebuffer',None,i,i)(36160,fb)
 gl('glFramebufferTexture2D',None,i,i,i,i,i)(36160,36064,3553,t,0)
 assert gl('glCheckFramebufferStatus',i,i)(36160)==36053
 return t,fb
ob=(F*(W*H*4))()
for y in range(H):
 for x in range(71,74):ob[4*(y*W+x)]=1
domain=make(data=ob,nearest=True)
vel,mid,spin,div,pr,q,dye,back=make(),make(),make(1),make(1),make(1),make(1),make(),make()
def draw(ii,dest,a,b=None,wall=True,source=True):
 prg=programs[ii]
 gl('glUseProgram',None,i)(prg)
 gl('glBindFramebuffer',None,i,i)(36160,dest[1])
 gl('glViewport',None,i,i,i,i)(0,0,W,H)
 bind(0,a[0]);bind(1,b[0] if b else 0);bind(2,domain[0]);bind(3,dye[0] if ii==2 else 0)
 def loc(v):return gl('glGetUniformLocation',i,i,s)(prg,v.encode())
 for k,n in dict(tex=0,aux=1,domain=2,prior=3,count=int(source),obstacles=int(wall),hasSources=0).items():gl('glUniform1i',None,i,i)(loc(k),n)
 for k,n in dict(strength=1.,dt=.025,aspect=1.5,decay=.996,confinement=5.,gravity=0.,buoyancy=0.,keep=1.,fade=1.).items():gl('glUniform1f',None,i,F)(loc(k),n)
 for k,xy in [('size',(1/W,1/H)),('ink[0]',(.06,.32)),('inkMix',(0.,1.))]:gl('glUniform2f',None,i,F,F)(loc(k),*xy)
 gl('glUniform4f',None,i,F,F,F,F)(loc("jets[0]"),.34,.5,.78,0)
 gl('glDrawArrays',None,i,i,i)(4,0,3)
 code=gl('glGetError',i)()
 assert not code,(ii,code)
def simulate(solid):
 global pr,q,dye,back,mid,spin,vel,div
 for buf in (pr,q,dye,back,mid,spin,vel,div):
  gl('glBindFramebuffer',None,i,i)(36160,buf[1]);gl('glClearColor',None,F,F,F,F)(0,0,0,0);gl('glClear',None,i)(16384)
 for k in range(26):
  draw(1,spin,vel,wall=solid)
  draw(2,mid,vel,spin,solid,k<17)
  draw(3,div,mid,wall=solid)
  for n in range(14):
   draw(4,q,pr,div,solid);pr,q=q,pr
  draw(5,vel,pr,mid,solid)
  draw(6,back,dye,vel,solid)
  dye,back=back,dye
 arr=(F*(W*H*4))()
 gl('glReadPixels',None,i,i,i,i,i,i,p)(0,0,W,H,0x1908,0x1406,arr)
 col=sum(arr[2::4]);total=sum(arr[::4])
 assert total>0 and abs(total-col)<.1
 return sum(arr[4*j] for j in range(W*H) if j%W>75)
closed=simulate(True)
opened=simulate(False)
print('GPU shader pipeline via Mesa GLES, pigment beyond wall:',closed,'vs. no wall:',opened)
assert closed==0 and opened>1
