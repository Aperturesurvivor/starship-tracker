"""Packs a simulated cloud with its sunlight into one grey image of slices.
Top: density and sunlight, 256 x 128 x 144. Bottom, at half size: open sky, dust, distance to the smoke."""
import taichi as ti, numpy as np, sys, math, os, glob, json
from PIL import Image
from scipy.ndimage import label, distance_transform_edt as edt, gaussian_filter as blur
src,out=sys.argv[1],sys.argv[2]; os.makedirs(out,exist_ok=True); N=(256,128,144); ti.init(arch=ti.metal); V3=ti.types.vector(3,ti.f32)
CA,SA=math.cos(math.radians(33.2)),math.sin(math.radians(33.2)); s=(-.6111,.4408,.6574); S=V3([s[0]*CA+s[2]*SA,s[1],-s[0]*SA+s[2]*CA])
q=ti.field(ti.f32,N); lit=ti.field(ti.f32,N); sky=ti.field(ti.f32,N)
@ti.func
def sm(x):
    x=ti.Vector([ti.math.clamp(x[0],0.,N[0]-1.001),ti.math.clamp(x[1],0.,N[1]-1.001),ti.math.clamp(x[2],0.,N[2]-1.001)]); i=ti.cast(ti.floor(x),ti.i32); r=x-i; v=0.
    for o in ti.static(ti.ndrange(2,2,2)): v+=q[i+ti.Vector(o)]*(r[0] if o[0] else 1-r[0])*(r[1] if o[1] else 1-r[1])*(r[2] if o[2] else 1-r[2])
    return ti.math.smoothstep(.10,.42,v)*.55
@ti.func
def depth(I,d,n:ti.i32,h0:ti.f32,g:ti.f32,H:ti.f32):
    x=ti.cast(I,ti.f32); t=0.; h=h0
    for k in range(n):
        x+=d*h
        if x[0]<0 or x[2]<0 or x[1]<0 or x[0]>N[0]-1 or x[1]>N[1]-1 or x[2]>N[2]-1: break
        t+=sm(x)*h*H; h*=g
    return t
@ti.kernel
def light(H:ti.f32):
    for I in ti.grouped(lit): lit[I]=ti.exp(-.25*depth(I,S,64,.6,1.04,H))
    for I in ti.grouped(sky):
        a=0.
        for k in ti.static(range(9)): # sky seen through the smoke in nine directions
            y=1. if k==8 else (.35 if k%2 else .8); w=k*.785; r=ti.sqrt(1-y*y); a+=ti.exp(-.45*depth(I,V3([ti.cos(w)*r,y,ti.sin(w)*r]),12,.8,1.25,H))
        sky[I]=a/9.
def tiles(a,cols): # a: x, y, z in bytes
    nx,ny,nz=a.shape; rows=-(-nz//cols); im=np.zeros((rows*ny,cols*nx),np.uint8)
    for k in range(nz): r,c=divmod(k,cols); im[r*ny:(r+1)*ny,c*nx:(c+1)*nx]=a[:,:,k].T
    return im
b8=lambda a:np.clip(a*255+.5,0,255).astype(np.uint8); half=lambda a:a.reshape(128,2,64,2,72,2).mean((1,3,5))
ax=[np.minimum(np.arange(n),(n-1-np.arange(n))) for n in N]; ax[1]=N[1]-1-np.arange(N[1]) # smoke thins out before the walls of the box, but stays on the ground
wob=blur(np.random.default_rng(4).standard_normal(N).astype(np.float32),4,mode='wrap'); wob*=5/wob.std()
edge=np.clip((np.minimum(np.minimum(ax[0][:,None,None],ax[1][None,:,None]),ax[2][None,None,:])+wob-9)/6,0,1).astype(np.float32)
fs=sorted(glob.glob(src+'/*.npz'),key=lambda p:float(os.path.basename(p)[:-4])); part=int(sys.argv[3]); of=int(sys.argv[4]); total=0
if part==0: json.dump([[float(os.path.basename(p)[:-4]),float(np.load(p)['k'])] for p in fs],open(f'{out}/index.json','w'),separators=(',',':'))
for p0 in fs[part::of]:
    f=os.path.basename(p0)[:-4]; Z=np.load(p0); H=2*float(Z['k'])
    A=Z['q'].astype(np.float32); A[...,0]*=edge[...,None][...,0]; assert A.shape[:3]==N,A.shape; pass
    lb,n0=label(A[...,0]>(.13 if float(f)<4 else .3)); lb=np.where(lb>0,lb,0); cnt=np.bincount(lb.ravel()); cnt[0]=0; keep=cnt>(.04 if float(f)<4 else .2)*cnt.max(); keep[0]=True; near=np.where(keep[lb]&(lb>0),1.,0.).astype(np.float32); from scipy.ndimage import maximum_filter as mx; A[...,0]*=np.where(keep[lb],1,0)*(1 if float(f)<4 else np.clip(blur(mx(near,5),1.),0,1)) # small loose lumps look wrong
    q.from_numpy(A[...,0]); light(H); c=blur(A[...,0],.6); sd=edt(c>.24)-edt(c<=.24); sd=np.where(np.abs(sd)<1.6,np.clip((c-.24)/.16,-1.5,1.5),sd-np.sign(sd)*.5)*H; sd=blur(sd,.85)/(H/2) # metres, inside is positive
    d=half(A[...,0]); occ=A[...,0].reshape(128,2,64,2,72,2).max((1,3,5))>.06; dist=np.where(occ,0,99).astype(np.float32) # metres, in steps of one half-size cell
    for _ in range(16):
        n=dist.copy()
        for ax in range(3):
            for sh in (1,-1): r=np.roll(n,sh,ax); ix=[slice(None)]*3; ix[ax]=0 if sh==1 else -1; r[tuple(ix)]=99; dist=np.minimum(dist,r+2*H)
    dust=half(A[...,1])/np.maximum(d,.12)
    h=np.hstack([tiles(b8(half(sky.to_numpy())),12),tiles(b8(np.clip(dust,0,1)),12)]); h2=np.hstack([tiles(b8(np.clip(dist/(H/2),0,64)/64),12),np.zeros((384,1536),np.uint8)])
    V=Z['v'].astype(np.float32); vv=np.full((384,1536),128,np.uint8)
    for k in range(3): vv[k*96:k*96+96,:768]=tiles(b8(V[...,k]/200+.5),12)
    h2[:,1536:]=vv
    im=np.vstack([tiles(b8((sd+10)/20),12),tiles(b8(lit.to_numpy()),12),h,h2]); p=f'{out}/{f}.webp'; Image.fromarray(im).save(p,quality=78,method=5); total+=os.path.getsize(p)//1024
print('files',len(fs[part::of]),total,'KB')
