import numpy as np, subprocess
from scipy.signal import butter, lfilter
sr=44100; bpm=108; spb=60/bpm; beats=48
rng=np.random.default_rng(3)
n=int(sr*spb*beats)+sr
x=np.zeros(n)
def put(t,s,g=1.0):
    i=int(t*sr); s=s[:max(0,n-i)]; x[i:i+len(s)]+=s*g
tk=np.arange(int(.35*sr))/sr
kick=np.sin(2*np.pi*(50*tk+ 90*(1-np.exp(-tk*30))/30*1.0))*np.exp(-tk*9)
tn=np.arange(int(.25*sr))/sr
b,a=butter(2,[1500/(sr/2),6000/(sr/2)],'band')
snare=lfilter(b,a,rng.standard_normal(len(tn)))*np.exp(-tn*22)*1.4+np.sin(2*np.pi*190*tn)*np.exp(-tn*25)*.4
th=np.arange(int(.06*sr))/sr
b2,a2=butter(2,7500/(sr/2),'high')
hat=lfilter(b2,a2,rng.standard_normal(len(th)))*np.exp(-th*70)*.35
def bass(f,d):
    t=np.arange(int(d*sr))/sr
    return (np.sin(2*np.pi*f*t)+.25*np.sin(4*np.pi*f*t))*np.minimum(1,t*80)*np.exp(-t*2.2)
def stab(freqs,d=.22):
    t=np.arange(int(d*sr))/sr
    s=sum(np.sign(np.sin(2*np.pi*f*t))*.5+np.sin(2*np.pi*f*t) for f in freqs)
    b3,a3=butter(2,2200/(sr/2)); return lfilter(b3,a3,s)*np.exp(-t*14)*.12
step=spb/4
for bar in range(beats//4):
    t0=bar*4*spb
    for k in range(4): put(t0+k*spb,kick,1.0)
    for s in (3,6,11,14): put(t0+s*step,snare,.6)       # dembow pattern
    for s in range(0,16,2): put(t0+s*step,hat,1.0)
    put(t0,bass(55,.45),.9); put(t0+10*step,bass(55,.3),.8)
    ch=[220,261.6,329.6] if bar%2==0 else [196,246.9,293.7]   # Am, G
    if bar%2==1: put(t0+10*step,bass(49,.3),.8)
    put(t0+6*step,stab(ch)); put(t0+14*step,stab(ch))
x/=np.max(np.abs(x))*1.15
def beatseg(a,b): return x[int(a*spb*sr):int(b*spb*sr)]
loop=np.concatenate([beatseg(0,16)]+[beatseg(16,20)]*4+[beatseg(20,36)])
jump=np.concatenate([beatseg(0,8),beatseg(24,40)])
for name,sig in (('loop-4-beat',loop),('beat-jump',jump)):
    sig=sig.copy(); fade=int(.01*sr); sig[-fade:]*=np.linspace(1,0,fade)
    np.save(name+'.npy',sig)
    p=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','f32le','-ar',str(sr),'-ac','1','-i','-','-b:a','96k',f'/home/user/workspace/dj-controller-explorer/assets/audio/examples/{name}.mp3'],stdin=subprocess.PIPE)
    p.communicate(sig.astype('<f4').tobytes())
