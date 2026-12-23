"""Launch cloud: two hot, dusty steam jets leave the trench. u = along the trench, y = up, v = across. Metres and seconds."""
import taichi as ti, numpy as np, time, sys, os
H=float(os.environ.get('H','2.5')); INIT=os.environ.get('INIT'); K=float(os.environ.get('K','1')); T0,T1=float(os.environ.get('T0','-5')),float(os.environ.get('T1','6')); OUT=sys.argv[1]; os.makedirs(OUT,exist_ok=True)
SAVE=[float(x) for x in os.environ.get('SAVE','0.6,2,5.3').split(',')]
LO=(-210.*K,0.,-150.*K); EXT=(520.*K,270.*K,300.*K); NX,NY,NZ=[int(e/H)//8*8 for e in EXT]; print('grid',NX,NY,NZ)
ti.init(arch=ti.metal,device_memory_GB=4)
V3=ti.types.vector(3,ti.f32); N=(NX,NY,NZ)
vel=ti.Vector.field(3,ti.f32,N); v1=ti.Vector.field(3,ti.f32,N); v2=ti.Vector.field(3,ti.f32,N); cur=ti.Vector.field(3,ti.f32,N)
q=ti.Vector.field(3,ti.f32,N); q1=ti.Vector.field(3,ti.f32,N); q2=ti.Vector.field(3,ti.f32,N) # density, dust, heat
p=ti.field(ti.f32,N); p1=ti.field(ti.f32,N); div=ti.field(ti.f32,N)
@ti.func
def cl(i): return ti.Vector([ti.math.clamp(i[0],0,NX-1),ti.math.clamp(i[1],0,NY-1),ti.math.clamp(i[2],0,NZ-1)])
@ti.func
def lerp3(f,x):
    x=ti.Vector([ti.math.clamp(x[0],0.,NX-1.001),ti.math.clamp(x[1],0.,NY-1.001),ti.math.clamp(x[2],0.,NZ-1.001)]); i=ti.cast(ti.floor(x),ti.i32); r=x-i; s=f[i]*0.
    for o in ti.static(ti.ndrange(2,2,2)):
        s+=f[i+ti.Vector(o)]*(r[0] if o[0] else 1-r[0])*(r[1] if o[1] else 1-r[1])*(r[2] if o[2] else 1-r[2])
    return s
@ti.func
def bounds(f,x):
    i=cl(ti.cast(ti.floor(x),ti.i32)); a=f[i]; b=f[i]
    for o in ti.static(ti.ndrange(2,2,2)): c=f[cl(i+ti.Vector(o))]; a=ti.min(a,c); b=ti.max(b,c)
    return a,b
@ti.func
def back(I,dt): # midpoint trace
    x=ti.cast(I,ti.f32); m=x-vel[I]*dt*.5/H; return x-lerp3(vel,m)*dt/H
@ti.kernel
def adv1(f:ti.template(),o:ti.template(),dt:ti.f32):
    for I in ti.grouped(f): o[I]=lerp3(f,back(I,dt))
@ti.kernel
def adv2(f:ti.template(),a:ti.template(),o:ti.template(),dt:ti.f32): # MacCormack with limits
    for I in ti.grouped(f):
        x=back(I,dt); e=.5*(f[I]-lerp3(a,ti.cast(I,ti.f32)+vel[I]*dt/H)); lo,hi=bounds(f,x); o[I]=ti.min(ti.max(a[I]+e,lo),hi)
@ti.func
def hsh(a,b,c):
    s=ti.sin(a*127.1+b*311.7+c*74.7)*43758.5453; return s-ti.floor(s)
@ti.func
def vn(y):
    x=V3([.36*y[0]+.48*y[1]-.8*y[2],-.8*y[0]+.6*y[1],.48*y[0]+.64*y[1]+.6*y[2]]); i=ti.floor(x); f=x-i; f=f*f*(3-2*f); s=0.
    for o in ti.static(ti.ndrange(2,2,2)): s+=hsh(i[0]+o[0],i[1]+o[1],i[2]+o[2])*(f[0] if o[0] else 1-f[0])*(f[1] if o[1] else 1-f[1])*(f[2] if o[2] else 1-f[2])
    return s*2-1
@ti.kernel
def force(t:ti.f32,dt:ti.f32,pw:ti.f32):
    for I in ti.grouped(vel):
        x=V3([LO[0]+(I[0]+.5)*H,(I[1]+.5)*H,LO[2]+(I[2]+.5)*H]); a=q[I]; u=vel[I]
        u[1]+=dt*(a[2]*(11.+15.*ti.math.clamp((t-2.)/4.,0.,1.))*(1.12 if x[0]>0 else .85)-a[0]*.6); a[2]*=ti.exp(-dt*(.045+.10*a[2])); a[0]*=ti.exp(-dt*.010)
        for s in ti.static((1.,-1.)): # trench mouths
            w=1. if s>0 else .82; c=V3([s*40.,8.,0.]); d=x-c; r=ti.sqrt((d[0]*.55)**2+(d[1]*1.0)**2+(d[2]*.62)**2); k=ti.math.clamp((11.-r)/4.,0.,1.)*pw
            if k>0:
                g=V3([x[0]*.07,x[1]*.07-t*3.1,x[2]*.07+t*2.3]); n=V3([vn(g+3.),vn(g+17.),vn(g+31.)])+.6*V3([vn(g*2.3+5.),vn(g*2.3+9.),vn(g*2.3+21.)]); surge=1.+.45*vn(V3([t*2.1,s*7.,1.]))
                tgt=V3([s*92.*w,((72. if s>0 else 58.)+20.*vn(V3([t*1.3,s*3.,5.])))*w,d[2]*1.1])*surge+n*34.; b=1-ti.exp(-dt*22.*k); u+=(tgt-u)*b
                a[0]+=(1.15-a[0])*b; a[2]+=(1.-a[2])*b; a[1]+=((.25+.55*ti.math.clamp((t+.6)/2.,0.,1.))-a[1])*b
        r=ti.sqrt(x[0]**2+x[2]**2); k=ti.math.clamp((26.-r)/8.,0.,1.)*ti.math.clamp((9.-x[1])/4.,0.,1.)*pw # water and steam at the mount
        if k>0 and t<2.:
            b=1-ti.exp(-dt*5.*k); u+=(V3([x[0],14.,x[2]*.6])*1.1-u)*b; a[0]+=(.9-a[0])*b; a[2]+=(.45-a[2])*b
        if a[0]>.03: # small eddies that the grid is too coarse to make by itself, strongest where the gas is fast and hot
            w=(x-V3([0,1,0])*t*6.)/K; m=V3([vn(w*.055+t*.5),vn(w*.055+37.-t*.4),vn(w*.055+71.+t*.4)])+.75*V3([vn(w*.12+11.+t*.8),vn(w*.12+53.-t*.7),vn(w*.12+91.+t*.9)])+.9*V3([vn(w*.26+5.+t),vn(w*.26+23.-t),vn(w*.26+61.+t)])+.8*V3([vn(w*.55+7.+t),vn(w*.55+29.-t),vn(w*.55+67.+t)]); u+=m*dt*(2.+34.*a[2]+.70*ti.min(u.norm(),70.))*ti.math.clamp((10.-t)/6.,.12,1.)
        sp=u.norm(); dirt=ti.math.clamp((6.-x[1])/6.,0.,1.)*ti.math.clamp((sp-16.)/40.,0.,1.); a[0]+=dt*dirt*.8*(1.2-a[0]); a[1]+=dt*dirt*4.5*(1.-a[1]) # scours dust off the ground
        # the rising exhaust pulls air and smoke in at the foot and keeps the column round the vehicle clear
        rr=ti.abs(x[0])-.42*ti.abs(x[2]); foot=13.+ti.math.clamp(rr-16.,0.,400.)*(1.05+.25*vn(V3([x[0]*.03,t*.5,x[2]*.03]))); cl0=ti.math.clamp((x[1]-foot)/16.,0.,1.)*ti.math.clamp((250.-rr)/60.,0.,1.)*ti.math.clamp((t+1.)/1.5,0.,1.)*ti.math.clamp((6.5-t)/3.,0.,1.)
        if cl0>0: b=1-ti.exp(-dt*7.*cl0); u[0]+=(ti.math.sign(x[0])*22.-u[0])*b*.6; u[1]+=(-4.-u[1])*b*.6; a*=ti.exp(-dt*3.2*cl0)
        u*=ti.exp(-dt*(.04+.05*ti.math.clamp((t-6.)/10.,0.,1.)+.0016*u.norm()*ti.math.clamp((t-4.)/3.,0.,1.)))
        q[I]=a; vel[I]=u
@ti.func
def gv(I,a,b,c): return vel[cl(I+ti.Vector([a,b,c]))]
@ti.func
def gc(I,a,b,c): return cur[cl(I+ti.Vector([a,b,c]))].norm()
@ti.kernel
def curl():
    for I in ti.grouped(vel):
        x=gv(I,1,0,0)-gv(I,-1,0,0); y=gv(I,0,1,0)-gv(I,0,-1,0); z=gv(I,0,0,1)-gv(I,0,0,-1)
        cur[I]=V3([y[2]-z[1],z[0]-x[2],x[1]-y[0]])*.5/H
@ti.kernel
def confine(dt:ti.f32,eps:ti.f32):
    for I in ti.grouped(vel):
        e=V3([gc(I,1,0,0)-gc(I,-1,0,0),gc(I,0,1,0)-gc(I,0,-1,0),gc(I,0,0,1)-gc(I,0,0,-1)]); l=e.norm()
        if l>1e-5 and q[I][0]>.01: vel[I]+=dt*eps*H*(e/l).cross(cur[I])
@ti.kernel
def diverge():
    for I in ti.grouped(vel):
        s=0.
        for a in ti.static(range(3)):
            o=ti.Vector.unit(3,a); r=vel[cl(I+o)][a]; l=vel[cl(I-o)][a]
            if a==1 and I[1]==0: l=-vel[I][1]
            s+=r-l
        div[I]=s*.5/H-q[I][2]*.35 # hot gas and flashing water expand
@ti.kernel
def jac(a:ti.template(),b:ti.template()):
    for I in ti.grouped(a):
        s=0.
        for k in ti.static(range(3)):
            for d in ti.static((-1,1)):
                J=I+ti.Vector.unit(3,k)*d
                if J[1]<0: s+=a[I]
                elif J[0]>=0 and J[0]<NX and J[1]<NY and J[2]>=0 and J[2]<NZ: s+=a[J]
        b[I]=(s-div[I]*H*H)/6.
@ti.kernel
def project():
    for I in ti.grouped(vel):
        g=V3([0,0,0])
        for k in ti.static(range(3)): o=ti.Vector.unit(3,k); g[k]=p[cl(I+o)]-p[cl(I-o)]
        u=vel[I]-g*.5/H
        if I[1]==0: u[1]=ti.max(u[1],0.)
        v1[I]=u
@ti.func
def lap(f,I):
    s=V3([0,0,0])
    for k in ti.static(range(3)): o=ti.Vector.unit(3,k); s+=f[cl(I+o)]+f[cl(I-o)]
    return s/6.-f[I]
@ti.kernel
def calm(): # removes only the finest checker pattern, which a shared-point grid cannot see
    for I in ti.grouped(vel): v2[I]=lap(v1,I)
    for I in ti.grouped(vel): vel[I]=v1[I]-.09*lap(v2,I)
if INIT: # go on from the state of the fine box, in a box that is larger
    from scipy.ndimage import map_coordinates as mc
    z=np.load(INIT); k0=float(z['k']); h0=H*k0/K; ax=[(o+(np.arange(n)+.5)*H-o0)/h0-.5 for o,n,o0 in zip(LO,N,(-210.*k0,0.,-150.*k0))]; ax[1]=np.maximum(ax[1],0); g=np.meshgrid(*ax,indexing='ij')
    for F,a in ((q,z['q']),(vel,z['v'])): F.from_numpy(np.stack([mc(a[...,c].astype(np.float32),g,order=1,mode='constant') for c in range(3)],-1))
t=T0; dt=float(os.environ.get('DT','.025')); k=0; s0=time.time(); n=int(round((T1-T0)/dt)); want=sorted(SAVE)
for i in range(n):
    pw=(.16*min(1,max(0,(t+4.6)/1.))+.84*min(1,max(0,(t+2.0)/1.3)))*max(0,1-max(0,t-3.5)/5.5)
    for a,b,c in ((vel,v1,v2),(q,q1,q2)): adv1(a,b,dt); adv2(a,b,c,dt)
    vel.copy_from(v2); q.copy_from(q2); force(t,dt,pw); curl(); confine(dt,.60*min(1,max(.25,(12-t)/8))); diverge()
    for _ in range(28): jac(p,p1); jac(p1,p)
    project(); calm(); t+=dt
    if want and t>=want[0]-1e-4:
        a=q.to_numpy(); v=vel.to_numpy(); np.savez(f'{OUT}/{want[0]:g}.npz',q=a[...,:2].astype(np.float16),v=v.reshape(NX//4,4,NY//4,4,NZ//4,4,3).mean((1,3,5)).astype(np.float16),k=K); w=np.argwhere(a[...,0]>.15)
        if len(w): print(f't {t:.2f} wall {time.time()-s0:.0f}s maxv {np.abs(v).max():.0f} box',[(round(LO[c]+w[:,c].min()*H),round(LO[c]+w[:,c].max()*H)) for c in range(3)],flush=True)
        want.pop(0)
if os.environ.get('LAST'): np.savez(os.environ['LAST'],q=q.to_numpy().astype(np.float16),v=vel.to_numpy().astype(np.float16),k=K)
