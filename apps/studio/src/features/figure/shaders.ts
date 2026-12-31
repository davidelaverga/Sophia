// The drawing of a figure (docs/plans/table-figures.md): every part is a distance field, so where two meet they are one, and
// any of them is changed without touching the rest. It is lit as the room is, by a window over the left shoulder, and has
// its own shadow and its own light on the floor, so it stands wherever it is put.

export const VERTEX = `#version 300 es
layout(location = 0) in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`

export const FRAGMENT = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uRes; uniform vec3 uBrow,uSkin,uHairC,uTop,uAcc,uGlassC; uniform int uHair,uCloth,uGlasses,uBeard,uAA;
// Turned, tilted, leaning, breathing.
uniform vec4 uHead;
// Its lids, its mouth, its brows, and how much it smiles.
uniform vec4 uFace;
// How wide it is, its nose, and its person's voice.
uniform vec3 uBody;
// How far round all of it is: its cosine and its sine.
uniform vec2 uRound;
// Each arm, the left one as it is seen and the right: how far up it is, how far its hand has swung out, and how far it is
// before the chest.
uniform vec3 uArmL,uArmR;
vec3 round3(vec3 p){ return vec3(p.x*uRound.x-p.z*uRound.y,p.y,p.x*uRound.y+p.z*uRound.x); }
float ell(vec3 p,vec3 r){ float k=length(p/r); return k*(k-1.)/(length(p/(r*r))+1e-5); }
float cap(vec3 p,vec3 a,vec3 b,float r,float s){ vec3 q=b-a; float t=clamp(dot(p-a,q)/dot(q,q),0.,1.); return length(p-a-q*t)-mix(r,s,t); }
float tor(vec3 p,float R,float r,vec3 n){ n=normalize(n); float h=dot(p,n); return length(vec2(length(p-n*h)-R,h))-r; }
float smin(float a,float b,float k){ float h=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); }
float smax(float a,float b,float k){ return -smin(-a,-b,k); }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }

float cran(vec3 p){ return smin(ell(p-vec3(0,1.34,-.03),vec3(.405,.43,.43)),ell(p-vec3(0,1.12,.055),vec3(.318,.30,.325)),.24); }
float skinH(vec3 p){
  float d=cran(p); vec3 q=vec3(abs(p.x),p.yz);
  d=smax(d,-ell(q-vec3(.155,1.255,.48),vec3(.12,.085,.075)),.10);
  d=smin(d,ell(p-vec3(0,1.18,.405),vec3(.043,.05,.062)*uBody.y),.07);
  d=smin(d,ell(q-vec3(.405,1.205,-.03),vec3(.05,.095,.075)),.045);
  return d;
}
float face(vec3 p,float w,float top,float low){
  return smin(ell(p-vec3(0,(top+low)*.5+.02,.60),vec3(w,(top-low)*.5,.47)),ell(p-vec3(0,1.,.60),vec3(w*.97,.40,.45)),.1);
}
float curls(vec3 p,float d){
  const float S=.140; float n=1e3; vec3 q=p/S, i=floor(q);
  for(int k=min(uAA,0);k<8;k++){ vec3 g=vec3(k&1,(k>>1)&1,(k>>2)&1); vec3 c=i+g; float h=hash(c);
    n=smin(n,length(q-c-(vec3(h,hash(c+7.),hash(c+13.))-.5)*.30)-(.43+.08*h),.24); }
  return n*S;
}
float hair(vec3 p){
  float d=1e3, z=p.z, y=p.y;
  if(uHair==0) return d;
  if(uHair==1){ d=smin(cran(p)-.038,ell(p-vec3(0,1.66,.04),vec3(.33,.16,.34)),.12); d=smax(d,-face(p,.352,1.56,.62),.05); return smax(d,-(y-1.235-.10*z+.30*smoothstep(.05,-.30,z)),.05); }
  if(uHair==2){ d=smin(cran(p)-.05,ell(p-vec3(.07,1.70,.10),vec3(.36,.17,.36)),.10); d=smin(d,ell(p-vec3(.13,1.665,.34),vec3(.25,.12,.14)),.09);
    d=smax(d,-face(p,.345,1.55,.62),.045); d=smax(d,-cap(p,vec3(-.2,1.86,.5),vec3(-.17,1.84,-.12),.034,.034),.05); return smax(d,-(y-1.215-.10*z+.32*smoothstep(.05,-.30,z)),.05); }
  if(uHair==3){ d=smin(cran(p)-.075,ell(p-vec3(0,1.17,-.10),vec3(.485,.42,.40)),.14); d=smax(d,-face(p,.318,1.50,.40),.05);
    d=smin(d,ell(p-vec3(.10,1.60,.36),vec3(.29,.13,.11)),.09); return smax(d,-(y-.86),.06); }
  if(uHair==4){ float s=cran(p)-.03; s=smax(s,-(y-1.12-.22*z),.06); if(s>.3) return s-.1; float n=smax(curls(p,s),s-.088,.05); d=smin(s-.052,n,.035); return smax(d,-face(p,.352,1.50,.62),.07); }
  if(uHair==5){ d=smax(cran(p)-.035,-face(p,.345,1.54,.62),.045); d=smax(d,-(y-1.08-.3*z),.05);
    return smin(d,smin(ell(p-vec3(0,1.87,-.20),vec3(.175,.155,.175)),tor(p-vec3(0,1.755,-.165),.095,.03,vec3(0,1,-.35)),.02),.03); }
  if(uHair==6){ vec3 q=vec3(abs(p.x),p.yz); d=smin(cran(p)-.07,ell(p-vec3(0,1.02,-.15),vec3(.46,.52,.30)),.16);
    d=smin(d,cap(q,vec3(.40,1.20,.02),vec3(.37,.64,.17),.115,.085),.10); d=smax(d,-face(p,.302,1.53,.30),.05);
    d=smax(d,-cap(p,vec3(0,1.87,.5),vec3(0,1.85,-.10),.03,.03),.06);
    // Under the chin there is none of it: it falls at both sides and behind the neck. Before the neck it was seen as a beard.
    d=smax(d,-ell(p-vec3(0,.69,.20),vec3(.27,.28,.44)),.045); return smax(d,-(y-.55),.06); }
  d=ell(p-vec3(0,1.30,-.05),vec3(.475,.52,.485)); return smax(d,-smin(ell(p-vec3(0,1.22,.60),vec3(.285,.34,.42)),ell(p-vec3(0,1.08,.60),vec3(.25,.25,.42)),.1),.045);
}
// Each arm is one from their shoulder on: it hangs at their side, or goes up with its elbow out and its hand by their head,
// or before the chest. In one side's own space: the other is its mirror.
struct Arm { vec3 elbow; vec3 hand; float up; };
Arm arm(vec3 p){
  vec3 a=p.x<0.?uArmL:uArmR; float u=smoothstep(0.,1.,a.x);
  vec3 e=mix(vec3(.725,.80,.08),vec3(.56,.36,.34),a.z), h=mix(vec3(.765+a.y*.17,1.68-abs(a.y)*.03,.10),vec3(.095+max(a.y,0.)*.16,.72,.60),a.z);
  // On its way the hand goes round by the outside: an arm keeps its length.
  vec3 by=vec3(.34,.04,.16)*u*(1.-u)*4.*(1.-a.z*.75);
  return Arm(mix(vec3(.45,.24,.02),e,u),mix(vec3(.462,-.10,.08),h,u)+by,u);
}
float palm(vec3 p,Arm a){
  vec3 y=normalize(a.hand-a.elbow), x=normalize(cross(y,vec3(0,0,1))), z=cross(x,y), q=vec3(abs(p.x),p.yz)-a.hand; q=vec3(dot(q,x),dot(q,y),dot(q,z));
  float k=clamp(floor(q.x/.052)+.5,-1.5,1.5);
  float d=smin(cap(q,vec3(0,-.20,0),vec3(0,-.02,0),.064,.068),ell(q-vec3(0,.055,0),vec3(.098,.105,.056)),.05);
  d=smin(d,cap(q,vec3(k*.046,.10,0),vec3(k*.066,.215-abs(k-.25)*.018,.006),.029,.026),.022);
  return smin(d,cap(q,vec3(-.062,.02,.01),vec3(-.148,.095,.03),.030,.027),.03);
}
float torso(vec3 p){
  float w=uBody.x; vec3 q=vec3(abs(p.x),p.yz);
  float d=smin(cap(p,vec3(-.27-w,.53,-.03),vec3(.27+w,.53,-.03),.20,.20),ell(p-vec3(0,.24,-.02),vec3(.40+w,.46,.29+.006*uHead.w)),.16);
  d=smin(d,cap(p,vec3(0,.60,-.04),vec3(0,.76,-.04),.20,.15),.12);
  Arm a=arm(p); vec3 wrist=mix(a.elbow,a.hand,.62);
  return smin(d,smin(cap(q,vec3(.40+w,.51,-.02),a.elbow+vec3(w,0,0),.135,mix(.130,.106,a.up)),cap(q,a.elbow+vec3(w,0,0),wrist+vec3(w,0,0),mix(.130,.106,a.up),mix(.125,.094,a.up)),.05),.07);
}
float cut(vec3 p,float d){ return smax(d,-(p.y-.004),.05); }
void put(inout vec2 m,float d,float id){ if(d<m.x) m=vec2(d,id); }
vec3 toHead(vec3 p){ p-=vec3(0,.92,-.03); p.xz*=rot(uHead.x); p.yz*=rot(uHead.y); p.xy*=rot(uHead.z); return p+vec3(0,.92,-.03); }
vec2 map(vec3 at){
  vec3 p=round3(at);
  vec2 m=vec2(1e3,0.);
  vec3 h=toHead(p); float s=skinH(h);
  float neck=cap(p,vec3(0,.70,-.05),vec3(0,1.04,-.03),.148,.142);
  put(m,smin(s,neck,.09),1.);
  float T=torso(p);
  if(uCloth==0){ float d=smax(T,-smax(cap(p,vec3(0,.74,-.05),vec3(0,1.1,.02),.150,.150),-(p.y-.70),.02),.02); put(m,cut(p,smin(d,tor(p-vec3(0,.785,-.04),.160,.026,vec3(0,1,-.20)),.015)),3.); }
  else if(uCloth==1){ float d=smin(T,cap(p,vec3(0,.70,-.05),vec3(0,.88,-.03),.182,.178),.04); put(m,cut(p,smin(d,tor(p-vec3(0,.895,-.03),.152,.046,vec3(0,1,-.12)),.022)),3.); }
  else if(uCloth==2){ float d=smax(T-.02,-cap(p,vec3(0,.74,-.02),vec3(0,1.1,.06),.19,.19),.03);
    d=smin(d,smin(tor(p-vec3(0,.80,-.10),.24,.08,vec3(0,1,-.38)),ell(p-vec3(0,.78,-.30),vec3(.27,.17,.14)),.08),.05); put(m,cut(p,d),3.);
    put(m,tor(p-vec3(0,.785,-.04),.160,.028,vec3(0,1,-.2)),4.);
    vec3 q=vec3(abs(p.x),p.yz); put(m,smin(cap(q,vec3(.085,.70,.27),vec3(.10,.60,.335),.014,.014),cap(q,vec3(.10,.60,.335),vec3(.096,.49,.338),.014,.016),.01),4.); }
  else { put(m,cut(p,smin(smax(T,-cap(p,vec3(0,.76,-.05),vec3(0,1.1,.02),.150,.150),.02),tor(p-vec3(0,.785,-.04),.158,.024,vec3(0,1,-.22)),.015)),4.);
    float e=abs(p.x)-.02-.30*max(p.y-.26,0.); float V=max(e,-p.z-.02);
    float J=smax(T-.035,-V,.02); J=smax(J,-cap(p,vec3(0,.72,-.08),vec3(0,1.1,0),.20,.20),.02); put(m,cut(p,J),3.);
    float L=abs(T-.05)-.014; float l=smax(smax(L,-e,.012),e-(.03+.16*clamp((p.y-.26)/.42,0.,1.)*(p.y>.60?.75:1.)),.012);
    put(m,smax(smax(l,-p.z,.02),.27-p.y,.02),3.); }
  Arm own=arm(p); if(own.up>.02){ float far=length(vec3(abs(p.x),p.yz)-own.hand)-.40; put(m,far>.16?far:max(palm(p,own),-p.y),1.1); }
  if(uHair==7){ float d=smin(hair(h),smin(cap(p,vec3(0,.72,-.05),vec3(0,1.02,-.03),.33,.28),ell(p-vec3(.02,.70,.12),vec3(.37,.15,.28)),.1),.16);
    d=smax(d,-smin(ell(h-vec3(0,1.22,.60),vec3(.285,.34,.42)),ell(h-vec3(0,1.08,.60),vec3(.25,.25,.42)),.1),.045);
    d=smin(d,tor(p-vec3(0,.80,.18),.24,.045,vec3(.12,1.,-.45)),.05); put(m,d,2.); }
  else { float d=hair(h); if(d<.05&&uHair!=4){ float a=atan(h.x,h.z); d+=(uHair==3||uHair==6)?.0042*sin(a*30.+h.y*2.)*smoothstep(1.80,1.60,h.y):uHair==5?.003*sin(a*40.):.0034*sin((h.x*.9+h.z*.55+h.y*.25)*52.); } put(m,d,2.); }
  if(uBeard==1){ float ax=abs(h.x), top=1.005+.25*smoothstep(.17,.40,ax); float d=smax(cran(h)-.020-.012*smoothstep(1.1,.9,h.y),h.y-top,.035);
    d=smax(d,-h.z-.02+.10*smoothstep(1.1,1.25,h.y),.05); float mu=smax(length(vec2(max(ax-.075,0.),h.y-1.098+ax*ax*2.2))-.021,abs(s)-.016,.014); mu=max(mu,.05-h.z);
    put(m,smin(d,mu,.03)+.0022*sin(h.x*70.+h.y*22.),2.); }
  // What is on the face is on its skin: it never floats over it, nor sinks.
  if(h.z>.1){
    // Shut, they are a line that is seen: down in the middle as one sleeps, and up as one laughs.
    vec2 e=vec2(abs(h.x)-.15,h.y-1.262); float shut=smoothstep(.55,.85,uFace.x), glad=smoothstep(.95,1.2,uFace.w)*2.-1.; float open=max(.17*shut+.06*(1.-shut),1.-uFace.x);
    e.y+=shut*glad*(8.*e.x*e.x-.007);
    put(m,smax(ell(vec3(e,0.),vec3(.040+.007*shut,.058*open,1.)),abs(s+.002)-.012,.012),5.);
    float bx=abs(h.x)-.152; put(m,smax(length(vec2(max(abs(bx)-.055,0.),h.y-1.392-uFace.z+bx*bx*4.5))-.0135,abs(s)-.010,.010),2.5);
    float my=h.y-1.052-uFace.w*.030*(h.x*h.x/.0067-.6); float mo=uFace.y;
    put(m,smax(length(vec2(max(abs(h.x)-(.074-.03*mo),0.),my/(1.+mo*3.2)))-(.0085+.004*mo),abs(s)-.007,.006),6.);
  }
  if(uGlasses>0){ vec3 q=vec3(abs(h.x),h.yz); vec3 c=q-vec3(.158,1.256,.415-.10*q.x);
    float r=uGlasses==1?abs(length(c.xy/vec2(1.12,.98))-.100):abs(length(max(abs(c.xy)-vec2(.055,.035),0.))-.050);
    put(m,length(vec2(r,c.z))-.0125,7.);
    put(m,cap(q,vec3(0,1.292,.418),vec3(.052,1.276,.41),.011,.011),7.); put(m,cap(q,vec3(.27,1.275,.385),vec3(.425,1.265,-.02),.0105,.0105),7.); }
  return m;
}
// The body is asked for in four places only, in loops whose start the compiler can't know: it would write all of it out again
// for each turn, and the first figure would take half a minute to come.
#define FROM min(uAA,0)
vec3 nor(vec3 p){ vec3 n=vec3(0.); for(int i=FROM;i<4;i++){ vec3 e=vec3(((i+3)>>1)&1,(i>>1)&1,i&1)*2.-1.; n+=e*map(p+e*.0016).x; } return normalize(n); }
float shade(vec3 p,vec3 l){ float r=1.,t=.03; for(int i=FROM;i<26;i++){ float d=map(p+l*t).x; r=min(r,.5+.5*d/(.13*t)); if(r<0.) break; t+=clamp(d,.018,.14); if(t>2.4) break; } r=max(r,0.); return r*r*(3.-2.*r); }
float ao(vec3 p,vec3 n){ float a=0.,w=1.; for(int i=FROM;i<5;i++){ float h=.045*float(i+1); a+=w*(h-map(p+n*h).x); w*=.72; } return clamp(1.-1.9*a,0.,1.); }
vec3 lin(vec3 c){ c=pow(c,vec3(2.2)); return mix(vec3(dot(c,vec3(.3,.6,.1))),c,.86); }
const vec3 KEY=normalize(vec3(-.62,.78,.70)), RIM=normalize(vec3(.75,.55,-.75));
// The window, in what shines.
float win(vec3 r,float s){ vec3 x=normalize(cross(vec3(0,1,0),KEY)), y=cross(KEY,x); vec2 q=vec2(dot(r,x),dot(r,y)); float f=max(dot(r,KEY),0.);
  vec2 b=smoothstep(vec2(.26,.32)+s,vec2(.26,.32)-s,abs(q)); float bar=1.-.55*(1.-smoothstep(.0,.03+s,abs(q.x)))*step(s,.12); return b.x*b.y*bar*step(0.,f); }
vec4 one(vec2 uv){
  float edge=smoothstep(1.17,.86,abs(uv.x))*smoothstep(-1.18,-.98,uv.y);
  vec3 ro=vec3(0,1.42,8.6), at=vec3(0,.985,0); vec3 f=normalize(at-ro), r=normalize(cross(f,vec3(0,1,0))), u=cross(r,f);
  vec3 rd=normalize(f*7.55+r*uv.x+u*uv.y);
  float t=7.4; vec2 m=vec2(0.); bool hit=false;
  // Drawn plainly, once for each dot, its edge has no steps either: a way that goes by it is the more of it the nearer it went.
  float wide=2.36*8.6/7.55/uRes.y, over=1.; vec4 by=vec4(1e3,0.,0.,0.);
  for(int i=FROM;i<90;i++){ m=map(ro+rd*t); if(m.x<.0008){ hit=true; break; } if(m.x<by.x) by=vec4(m,t,0.); t+=m.x*.80; if(t>10.4) break; }
  if(!hit&&uAA<2&&by.x<wide){ hit=true; m=by.xy; t=by.z; over=1.-by.x/wide; }
  float voice=uBody.z;
  if(!hit&&rd.y>=0.) return vec4(0.);
  vec3 p=ro+rd*(hit?t:-ro.y/rd.y), n=hit?nor(p):vec3(0,1,0);
  float sh=shade(p+n*(hit?.006:.01),KEY), oc=ao(p,n);
  if(!hit){
    float s=sh, c=1.-oc; float a=clamp((1.-s)*.20+c*.34,0.,.6)*exp(-dot(p.xz,p.xz)*.42)*edge;
    float g=voice*.62*exp(-dot(p.xz,p.xz)*1.5)*edge; vec3 dark=vec3(.17,.155,.22);
    return vec4(dark*a*(1.-g)+vec3(1.,.72,.44)*g*.9,max(a*(1.-g),g*.62));
  }
  float id=m.y;
  vec3 alb=id<1.5?lin(uSkin):id<2.2?lin(uHairC):id<2.7?lin(uBrow):id<3.5?lin(uTop):id<4.5?lin(uAcc):id<5.5?vec3(.016,.014,.022):id<6.5?lin(uSkin)*vec3(.30,.16,.17):lin(uGlassC);
  vec3 h=toHead(round3(p));
  if(id<1.05){ // A little blood in the cheeks, the nose and the ears: without it it is plastic.
    float bl=exp(-dot((vec2(abs(h.x),h.y)-vec2(.235,1.13))/vec2(.085,.06),(vec2(abs(h.x),h.y)-vec2(.235,1.13))/vec2(.085,.06)))*smoothstep(.0,.25,h.z)+.6*exp(-dot((h-vec3(0,1.18,.46))/vec3(.05,.045,.09),(h-vec3(0,1.18,.46))/vec3(.05,.045,.09)))+.5*smoothstep(.40,.45,abs(h.x));
    alb=mix(alb,alb*vec3(1.12,.70,.66),clamp(bl,0.,1.)*.42); }
  float nl=dot(n,KEY), fr=pow(1.-max(dot(n,-rd),0.),4.); vec3 rf=reflect(rd,n);
  bool sk=id<1.5||(id>5.5&&id<6.5);
  vec3 dif=sk?vec3(smoothstep(-.42,1.,nl),smoothstep(-.20,1.,nl),smoothstep(-.12,1.,nl)):vec3(max(nl*.86+.14,0.)); 
  vec3 shc=sk?mix(vec3(.62,.30,.24)*.45,vec3(1.),sh):vec3(mix(.10,1.,sh));
  vec3 L=dif*shc*vec3(1.30,1.24,1.16);
  L+=mix(vec3(.50,.47,.50),vec3(.80,.80,.90),n.y*.5+.5)*.92*oc;
  L+=max(dot(n,RIM),0.)*vec3(.62,.62,.80)*.55*oc;
  L+=voice*vec3(1.,.62,.32)*(.55*clamp(-n.y*.5+.55,0.,1.)*exp(-p.y*1.1)*1.8+.10);
  vec3 c=alb*L*.80;
  float sp=id<1.5?.16*win(rf,.30):id<2.7?(uHair==7?0.:.15*win(rf,.62)+.05*fr):id<4.5?0.:id<5.5?1.*win(rf,.05)+.18*fr:id<6.5?.1*win(rf,.3):.65*win(rf,.10)+.2*fr;
  c+=sp*mix(.25,1.,sh)*vec3(1.,.98,.94)*oc;
  if(id>2.7&&id<4.5||(id<2.7&&id>1.5&&uHair==7)) c+=alb*fr*.75*oc+fr*.035;  // the nap of the cloth
  if(id<1.5) c+=lin(uSkin)*vec3(1.,.55,.45)*fr*.35*oc;
  if(id>4.5&&id<5.5){ vec2 e=vec2(abs(h.x)-.15,h.y-1.262); vec2 q=vec2(h.x-sign(h.x)*.15+.011,e.y-.021)/vec2(.0112,.0132); c=mix(c,vec3(1.),smoothstep(1.15,.85,length(q))*(1.-uFace.x)); }
  c=1.-exp(-c*1.62); c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.06); c=pow(clamp(c,0.,1.),vec3(1./2.2));
  return vec4(c,1.)*over;
}
void main(){
  vec4 s=vec4(0.); int n=uAA;
  for(int i=0;i<n;i++) for(int j=0;j<n;j++){ vec2 q=(gl_FragCoord.xy+(vec2(i,j)+.5)/float(n)-.5-uRes*vec2(.5,.5)); s+=one(q/uRes.y*2.36); }
  o=s/float(n*n);
}`
