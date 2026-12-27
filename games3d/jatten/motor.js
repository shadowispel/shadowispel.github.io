// VÄCK INTE JÄTTEN: motorn. Ansiktet, tusentals hårstrån som går att klippa, föremål, partiklar och sovrummet runt omkring.
'use strict';
const V={add:(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul:(a,s)=>[a[0]*s,a[1]*s,a[2]*s],dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],len:a=>Math.hypot(a[0],a[1],a[2]),norm:a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return[a[0]/l,a[1]/l,a[2]/l]},cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],mix:(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]};
const M4={
 I:()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]),
 mul(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o},
 persp(f,as,n,fr){const t=1/Math.tan(f/2),o=new Float32Array(16);o[0]=t/as;o[5]=t;o[10]=(fr+n)/(n-fr);o[11]=-1;o[14]=2*fr*n/(n-fr);return o},
 orto(r,n,f){const o=new Float32Array(16);o[0]=1/r;o[5]=1/r;o[10]=-2/(f-n);o[14]=-(f+n)/(f-n);o[15]=1;return o},
 look(e,d,up){const z=V.mul(V.norm(d),-1),x=V.norm(V.cross(up,z)),y=V.cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-V.dot(x,e),-V.dot(y,e),-V.dot(z,e),1])},
 T:p=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,p[0],p[1],p[2],1]),S:(x,y=x,z=x)=>new Float32Array([x,0,0,0,0,y,0,0,0,0,z,0,0,0,0,1]),
 euler(x,y,z){const a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),e=Math.cos(z),f=Math.sin(z);return new Float32Array([c*e+d*b*f,a*f,-d*e+c*b*f,0,-c*f+d*b*e,a*e,d*f+c*b*e,0,d*a,-b,c*a,0,0,0,0,1])},
 bas(p,f,u){const z=V.norm(f),x=V.norm(V.cross(u,z)),y=V.cross(z,x);return new Float32Array([...x,0,...y,0,...z,0,...p,1])},
 trs(p,yaw=0,s=1,pitch=0,roll=0){return M4.mul(M4.T(p),M4.mul(M4.euler(pitch,yaw,roll),M4.S(s)))},
 kedja(...m){return m.reduce((a,b)=>M4.mul(a,b))}
};
const SK=1.5; // jättens storlek
const SOL=V.norm([.62,.66,.34]);
const LJUS=`uniform highp sampler2DShadow uS0,uS1;uniform mat4 uM0,uM1;uniform vec3 uEye;uniform sampler2D uNoise;uniform float uT;
const vec3 SOL=vec3(${SOL.map(v=>v.toFixed(4))});
float sk(vec3 p,vec3 n){vec4 q=uM0*vec4(p+n*.05,1);vec3 c=q.xyz*.5+.5;float px=1./2048.;if(all(lessThan(abs(c.xy-.5),vec2(.48)))){float s=0.;for(int i=0;i<4;i++)s+=texture(uS0,vec3(c.xy+(vec2(i&1,i>>1)-.5)*1.6*px,c.z-.0006));return s*.25;}
 q=uM1*vec4(p+n*.12,1);c=q.xyz*.5+.5;if(any(greaterThan(abs(c.xy-.5),vec2(.49))))return 1.;return texture(uS1,vec3(c.xy,c.z-.0012));}
vec3 himmel(vec3 n){return mix(vec3(.36,.27,.23),vec3(.40,.47,.56),n.y*.5+.5)+vec3(.30,.24,.16)*max(dot(n,normalize(vec3(.7,.35,.4))),0.);}
vec3 dis(vec3 c,float d){return mix(c,vec3(.55,.52,.50),(1.-exp(-max(d-40.,0.)*.0013)));}`;
const TVS=`#version 300 es
layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec4 aC;layout(location=3)in float aM;uniform mat4 uVP;uniform float uS,uT,uAnd;out vec3 wp,nn;out vec4 co;flat out int ma;invariant gl_Position;
void main(){vec3 p=aP*uS;co=aC;ma=int(aM+.5);if(ma==1){p.y+=smoothstep(58.,75.,p.z)*(1.9*uAnd);}else{vec3 q=(p/${SK}-vec3(0,20,21.2))*vec3(.10,.2,.32);float m=exp(-dot(q,q));p+=vec3(0,.16*sin(uT*46.),.34*sign(p.z-31.8))*m*max(uAnd-.55,0.)*1.4;}
 wp=p;nn=aN;gl_Position=uVP*vec4(p,1);}`;
const TFS=`#version 300 es
precision highp float;precision highp int;in vec3 wp,nn;in vec4 co;flat in int ma;out vec4 O;${LJUS}uniform sampler2D uHar;uniform float uOga,uFin;
vec3 tri(vec3 p,vec3 b){return texture(uNoise,p.yz).rgb*b.x+texture(uNoise,p.xz).rgb*b.y+texture(uNoise,p.xy).rgb*b.z;}
void main(){vec3 n=normalize(nn),fp=wp/${SK};float d=distance(wp,uEye);vec3 b=pow(abs(n),vec3(4));b/=b.x+b.y+b.z;vec3 v=(uEye-wp)/d;
 if(ma==0){vec2 e=vec2(abs(fp.x)-9.6,fp.z+3.9)/vec2(4.35,3.1*uOga+.0001);if(uOga>.01&&fp.y>18.&&dot(e,e)<1.&&length((vec3(abs(fp.x),fp.yz)-vec3(9.6,16.75,-4.4))/vec3(5.6,4.7,4.6))<1.13)discard;}
 vec3 a=tri(wp*.045,b),c1=tri(wp*.23+.3,b),f=tri(wp*.8+.013*a.gbr*9.,b);vec4 har=texture(uHar,wp.xz*vec2(1./144.,1./162.)+.5);vec3 c;float ro,sss=.0,h=0.;
 if(ma==1){float s=smoothstep(39.,43.,fp.z);vec2 g=fract(wp.xz/vec2(9.));vec3 k=mix(vec3(.80,.78,.74),vec3(.62,.70,.78),smoothstep(.44,.5,abs(fract(wp.x*.16)-.5))*.5);vec3 tk=mix(vec3(.18,.30,.38),vec3(.72,.66,.54),.5*(step(.5,g.x)+step(.5,g.y)));c=mix(k,tk,s);ro=.9;vec2 vv=fract(vec2(wp.x+wp.z,wp.x-wp.z)*3.)-.5;h=(f.b*.03+.012*(vv.x*vv.x-vv.y*vv.y))*smoothstep(30.,6.,d);c*=.86+.28*a.r;har.r=0.;}
 else{float r=co.y,l=co.z;c=mix(vec3(.60,.325,.215),vec3(.50,.245,.155),a.r*.9);c=mix(c,vec3(.60,.185,.125),clamp(r*.42+(c1.g-.5)*.35,0.,1.));c=mix(c,vec3(.47,.135,.115),l*.85);
  float fr=smoothstep(.66,.74,c1.b)*smoothstep(.45,.7,a.g);c=mix(c,vec3(.36,.17,.09),fr*.42*(1.-l));
  float po=smoothstep(.60,.30,f.r);h=(-po*.007+f.g*.0025)*smoothstep(14.,2.,d);c*=1.-.16*po*smoothstep(26.,4.,d);
  if(l>.2)h+=.05*sin(wp.x*5.+3.*c1.r)*l*smoothstep(30.,5.,d);
  float in_=smoothstep(.34,.10,co.x)*step(15.,fp.y)*step(abs(fp.x),7.)*step(fp.z,14.);c=mix(c,vec3(.30,.10,.08),in_*.7);
  // ögonfransarnas linje
  float le=abs(length(vec2(abs(fp.x)-9.6,(fp.z+5.6)*.9))-6.0);c*=1.-.55*smoothstep(.35,.0,le)*step(-1.8,fp.z)*step(18.,fp.y)*step(abs(abs(fp.x)-9.6),4.6)*(1.-uOga);
  c=mix(c,vec3(.20,.12,.08),har.g*.42);ro=mix(.50,.36,l)+.12*f.g;ro-=.12*uFin;sss=.42;}
 vec3 dx=dFdx(wp),dy=dFdy(wp),r1=cross(dy,n),r2=cross(n,dx);float dt=dot(dx,r1);n=normalize(abs(dt)*n-sign(dt)*(dFdx(h)*r1+dFdy(h)*r2)+1e-9);
 float ao=co.x*co.x*(1.-.62*har.r);float s=sk(wp,n)*smoothstep(.0,.35,co.x);float nl=dot(n,SOL);vec3 df=mix(vec3(max(nl,0.)),vec3(max((nl+.5)/1.5,0.),max((nl+.22)/1.22,0.),max((nl+.12)/1.12,0.)),sss*2.);
 vec3 hv=normalize(SOL+v);float a4=ro*ro;a4*=a4;float nh=max(dot(n,hv),0.),q=nh*nh*(a4-1.)+1.;float sp=a4/(q*q+1e-4)*.045*max(nl,0.);
 vec3 amb=himmel(n)*ao;if(ma==0)amb+=vec3(.13,.06,.045)*(1.-ao)*.9+vec3(.07,.045,.035);float fr=pow(1.-max(dot(n,v),0.),4.);
 vec3 L=c*(amb*1.22+vec3(2.02,1.68,1.26)*df*s)+vec3(1.,.9,.75)*sp*s*.9+himmel(reflect(-v,n))*fr*.16*ao;O=vec4(dis(L,d),1);}`;
// hårstrån: ett rör som böjs av tyngd, vind, spelaren och klippet
const HVS=`#version 300 es
layout(location=0)in vec2 aV;layout(location=1)in vec3 iP;layout(location=2)in vec3 iN;layout(location=3)in vec2 iZ;layout(location=4)in vec2 iL;
uniform mat4 uVP;uniform vec3 uSp,uVind;uniform float uT,uNar;uniform vec3 uEy2;uniform int uLos;out vec3 wp,nn,ta;out float tt;flat out float ze,se;invariant gl_Position;
const float RAD[8]=float[8](.055,.085,.105,.10,.085,.075,.095,.09);const float BOJ[8]=float[8](.12,.52,.55,.34,.40,.30,.75,.4);
void main(){int z=int(iZ.x+.5);ze=iZ.x;se=iZ.y;float L=iL.x,t=aV.x,r=RAD[z]*(.75+.5*se);tt=t;if(se>.985)r*=1.5;
 vec3 n=normalize(iN);vec3 s1=fract(vec3(se*91.7,se*37.3,se*63.1))-.5;vec3 u=normalize(cross(n,abs(n.y)<.9?vec3(0,1,0):vec3(1,0,0))+1e-4),w=cross(n,u);vec3 p,T;
 if(uLos==1){p=iP+n*(t-.5)*L;T=n;}else{
  vec3 fall=vec3(0,-.55,0);if(z==1||z==2)fall+=vec3(sign(iP.x)*.5*smoothstep(0.,6.,abs(iP.x)),0,.55);if(z==6)fall+=vec3(sign(iP.x)*.4,0,-.8);if(z==4)fall+=vec3(sign(iP.x)*1.1,.2,0);
  vec3 bo=(fall+s1*1.5)*BOJ[z];float am=smoothstep(39.,6.,distance(iP,vec3(0,33,25.5)));vec3 vi=uVind*(.10+am*.9);bo+=vi*(.6+.5*sin(uT*7.+se*20.+iP.x))+vec3(sin(uT*1.1+iP.x*.4),0,cos(uT*.9+iP.z*.4))*.05;
  bo+=s1*sin(uT*38.)*iL.y*1.6;vec3 dp=iP-uSp;dp.y*=.5;float dd=length(dp);bo+=normalize(vec3(dp.x,.0,dp.z)+1e-3)*1.5*smoothstep(1.5,.2,dd);
  float K=t*t*L;p=iP+n*(t*L-.05)+bo*K;T=normalize(n+bo*2.*t);float up=dot(p-iP,n);p+=n*max(0.,.08*t-up);}
 vec3 X=normalize(cross(T,u)),Y=cross(T,X);float R=r*(1.-.62*t*step(.35,L));if(uLos==0)R*=uNar>0.?smoothstep(.45,1.7,distance(p,uEy2)):1.;if(uLos==1)R=r*.8*smoothstep(.7,2.8,distance(p,uEy2));vec3 o=X*cos(aV.y)+Y*sin(aV.y);wp=p+o*R;nn=o;ta=T;gl_Position=uVP*vec4(wp,1);if(L<.02)gl_Position=vec4(2,2,2,1);}`;
const HFS=`#version 300 es
precision highp float;in vec3 wp,nn,ta;in float tt;flat in float ze,se;out vec4 O;${LJUS}
const vec3 F[8]=vec3[8](vec3(.115,.055,.03),vec3(.42,.135,.035),vec3(.30,.085,.025),vec3(.035,.026,.024),vec3(.13,.052,.024),vec3(.36,.30,.24),vec3(.36,.15,.06),vec3(.05,.03,.02));
void main(){vec3 T=normalize(ta),n=normalize(nn),v=uEye-wp;float d=length(v);v/=d;int z=int(ze+.5);vec3 c=F[z]*(.6+.8*fract(se*17.3));c*=mix(.75,1.25,tt);bool g=se>.985;float gr=step(.93,fract(se*53.7));c=mix(c,vec3(.55,.52,.48),gr*.8);if(g)c=vec3(.80,.46,.08);
 c*=.85+.3*texture(uNoise,vec2(tt*3.,se*9.)).b;float ao=mix(.30,1.,smoothstep(0.,.85,tt));if(z==0||z==4)ao=mix(.6,1.,tt);if(z==3||z==5)ao*=.7;
 float s=sk(wp,n),tl=dot(T,SOL),nl=max(dot(n,SOL),0.),df=mix(sqrt(max(0.,1.-tl*tl))*.55,nl,.55);vec3 hv=normalize(SOL+v);float th=dot(T,hv),sp=pow(sqrt(max(0.,1.-th*th)),g?28.:46.);float tr=pow(max(dot(-v,SOL),0.),3.);
 vec3 L=c*(himmel(n)*ao*1.15+vec3(2.5,2.1,1.6)*df*s)+(c*.8+vec3(.07))*sp*s*(g?3.:1.25)+c*tr*s*1.5;if(g)L+=vec3(.22,.12,.015)*(.5+.5*sin(uT*4.+se*300.));O=vec4(dis(L,d),1);}`;
// föremål från Blender: färg i hörnen. a: 0 matt … 1 blank, uGlo lyser
const PVS=`#version 300 es
layout(location=0)in vec3 aP;layout(location=1)in vec4 aN;layout(location=2)in vec4 aC;uniform mat4 uVP,uM;uniform float uS;out vec3 wp,nn,op;out vec4 co;out float ao;invariant gl_Position;
void main(){op=aP*uS;vec4 w=uM*vec4(op,1);wp=w.xyz;nn=mat3(uM)*aN.xyz;ao=aN.w;co=aC;gl_Position=uVP*w;}`;
const PFS=`#version 300 es
precision highp float;precision highp int;in vec3 wp,nn,op;in vec4 co;in float ao;out vec4 O;${LJUS}uniform vec4 uFarg;uniform float uGlo,uFas,uSeg;uniform int uTyp;uniform vec3 uBlick;
void main(){vec3 n=normalize(nn),v=uEye-wp;float d=length(v);v/=d;if(dot(n,v)<0.)n=-n;vec3 c=co.rgb*co.rgb;float bl=co.a;c*=.86+.28*texture(uNoise,op.xz*.7+op.y*.6).g;if(uFarg.a>0.)c=mix(c,uFarg.rgb,uFarg.a*step(.9,co.g)*step(.9,co.r)*step(.9,co.b));float em=uGlo;if(uTyp==2){float w=(-op.y)*uSeg+uFas,an=atan(op.z,op.x),sp=w*26.+an;float s3=sin(sp*3.);n=normalize(n+vec3(0,1,0)*cos(sp*3.)*.55);c=mix(vec3(.80,.74,.62),vec3(.62,.07,.05),step(.5,fract(sp/6.2832*1.)))*(.55+.45*smoothstep(-1.,.3,s3));}
 if(uTyp==1){float a=acos(clamp(dot(normalize(op),uBlick),-1.,1.));vec2 q=vec2(atan(op.z,op.x),a);float vn=texture(uNoise,op.xz*.10).r;c=mix(vec3(.86,.80,.74),vec3(.75,.25,.2),smoothstep(.55,.62,texture(uNoise,op.xz*.35+vn*.2).g)*smoothstep(.5,1.1,a)*.6);if(a<.46){float st=texture(uNoise,vec2(q.x*1.2,a*.5)).g;c=mix(vec3(.10,.26,.24),vec3(.30,.42,.20),st);c=mix(c,vec3(.45,.26,.08),smoothstep(.30,.18,a));c*=smoothstep(.46,.40,a);}if(a<.18)c=vec3(.004);bl=1.;}
 float ro=mix(.85,.12,bl),a4=ro*ro;a4*=a4;float s=sk(wp,n),nl=max(dot(n,SOL),0.);vec3 hv=normalize(SOL+v);float nh=max(dot(n,hv),0.),q=nh*nh*(a4-1.)+1.;float f=.04+.96*pow(1.-max(dot(n,v),0.),5.);
 vec3 r=reflect(-v,n);float fo=smoothstep(.86,.95,dot(r,normalize(vec3(.75,.42,.5))));vec3 L=c*(himmel(n)*(.35+.65*ao*ao)+vec3(3.0,2.55,1.95)*nl*s)+vec3(1.,.9,.75)*min(a4/(q*q+1e-4)*.05,6.)*nl*s*2.+(himmel(r)+fo*3.)*bl*mix(f,.35,step(.95,bl)*step(uTyp==1?2.:0.,1.))*.8*ao;float me=step(.9,bl)*step(bl,.97)*step(float(uTyp),.5);L=mix(L,c*(himmel(n)*.35+vec3(1.0,.85,.65)*nl*s)*ao+c*(himmel(r)*(1.1+1.2*smoothstep(-.2,.6,r.y))+fo*3.5)*(.35+.65*ao)+c*min(a4/(q*q+1e-4)*.05,6.)*nl*s*2.,me);L+=c*em;O=vec4(dis(L,d),1);}`;
// sovrummet, suddigt i fjärran
const RUM=`#version 300 es
precision highp float;in vec2 v;out vec4 O;uniform mat4 uI;uniform vec3 uEye;uniform float uT,uKlocka;
float bx(vec2 p,vec2 c,vec2 h,float s){vec2 d=abs(p-c)-h;return 1.-smoothstep(-s,s,max(d.x,d.y));}
void main(){vec4 q=uI*vec4(v*2.-1.,1,1);vec3 d=normalize(q.xyz/q.w-uEye),lo=vec3(-300,-100,-190),hi=vec3(360,270,470);vec3 t3=max((lo-uEye)/d,(hi-uEye)/d);float t=min(t3.x,min(t3.y,t3.z));vec3 p=uEye+d*t;vec3 c;
 vec3 tap=mix(vec3(.17,.27,.28),vec3(.22,.33,.33),smoothstep(-.3,.3,sin((abs(d.x)*0.+(t==t3.x?p.z:p.x))*.16)));float ju=.55+.45*smoothstep(-90.,200.,p.y);
 if(t==t3.y)c=d.y>0.?vec3(.62,.58,.52):vec3(.20,.12,.07);
 else if(t==t3.x&&d.x>0.){vec2 w=vec2(p.z,p.y);c=tap*.8*ju;float f=bx(w,vec2(120,110),vec2(92,82),4.);float s=bx(w,vec2(120,110),vec2(84,74),4.)*(1.-bx(w,vec2(120,110),vec2(4,80),3.))*(1.-bx(w,vec2(120,125),vec2(90,3.5),3.));c=mix(c,vec3(.75,.70,.62),f);vec3 ut=mix(vec3(1.9,1.75,1.35),vec3(1.2,1.6,2.1),smoothstep(60.,190.,p.y));ut=mix(ut,vec3(.45,.75,.35),smoothstep(66.,50.,p.y+9.*sin(p.z*.06)));c=mix(c,ut*1.6,s);
  float g=bx(w,vec2(18,105),vec2(26,104),7.)+bx(w,vec2(222,105),vec2(26,104),7.);c=mix(c,vec3(.75,.32,.18)*(.6+.4*sin(p.z*.55+sin(p.y*.02)*2.)),min(g,1.));}
 else if(t==t3.x){vec2 w=vec2(p.z,p.y);c=tap*ju*1.25;float f=bx(w,vec2(90,40),vec2(75,130),4.);c=mix(c,vec3(.30,.17,.09)*(1.+.25*sin(p.y*.4+sin(p.z*.05)*3.)),f);c*=1.-.6*bx(w,vec2(90,40),vec2(1.5,128),2.);c=mix(c,vec3(.7,.5,.2),bx(w,vec2(82,40),vec2(3,3),2.)+bx(w,vec2(98,40),vec2(3,3),2.));
  c+=vec3(.75,.50,.24)*bx(w,vec2(240,60),vec2(60,46),20.)*.35;}
 else if(d.z>0.){vec2 w=p.xy;c=tap*ju;float f=bx(w,vec2(-60,120),vec2(66,48),3.);c=mix(c,vec3(.55,.36,.14),f);vec3 tv=mix(vec3(.35,.55,.62),vec3(.25,.38,.16),smoothstep(118.,112.,p.y+14.*sin(p.x*.045)));tv=mix(tv,vec3(.85,.75,.4),1.-smoothstep(6.,8.,length(w-vec2(-30,143))));c=mix(c,tv,bx(w,vec2(-60,120),vec2(58,40),2.));f=bx(w,vec2(180,30),vec2(52,150),3.);c=mix(c,vec3(.52,.47,.40),f);}
 else{c=vec3(.26,.14,.07)*(.8+.3*sin(p.x*.13+2.*sin(p.y*.03)));c*=1.-.5*bx(p.xy,vec2(0,40),vec2(170,3),5.);c=mix(c,tap*ju,smoothstep(96.,104.,p.y-30.*cos(p.x*.011)));}
 // väckarklockan på nattduksbordet
 O=vec4(c*.95,1);}`;
const SPV=`#version 300 es
layout(location=0)in vec2 aV;layout(location=1)in vec4 iP;layout(location=2)in vec4 iC;layout(location=3)in vec2 iR;uniform mat4 uVP;uniform vec3 uH,uU;out vec2 uv;out vec4 co;
void main(){float c=cos(iR.y),s=sin(iR.y);vec2 q=mat2(c,s,-s,c)*aV;vec3 p=iP.xyz+(uH*q.x+uU*q.y)*iP.w;float k=iR.x;uv=(aV*vec2(.5,-.5)+.5+vec2(mod(k,4.),floor(k/4.)))*.25;co=iC;gl_Position=uVP*vec4(p,1);}`;
const SPF=`#version 300 es
precision highp float;in vec2 uv;in vec4 co;out vec4 O;uniform sampler2D uA;void main(){vec4 t=texture(uA,uv);O=vec4(t.rgb*t.rgb*co.rgb,t.a*co.a);}`;
const QVS=`#version 300 es
out vec2 v;void main(){v=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);gl_Position=vec4(v*2.-1.,1,1);}`;
const DFS=`#version 300 es
precision highp float;void main(){}`;
const SLUT=`#version 300 es
precision highp float;in vec2 v;out vec4 O;uniform sampler2D uC;uniform float uLjus,uSvart,uDrom,uVit,uT;uniform vec3 uKant;
void main(){vec2 p=v-.5,u=v+uDrom*.004*vec2(sin(v.y*14.+uT*2.),cos(v.x*12.+uT*2.));vec3 c=texture(uC,u).rgb;vec3 b=textureLod(uC,u,3.).rgb*.4+textureLod(uC,u,4.5).rgb*.35+textureLod(uC,u,6.).rgb*.25;c+=max(b-.75,0.)*.55+b*uDrom*.25;c*=uLjus*(1.-dot(p,p)*.55);
 c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(.4545));float l=dot(c,vec3(.3,.6,.1));c=mix(vec3(l),c,1.12);c=mix(c,c*vec3(1.05,.95,1.12)+.03,uDrom);c=mix(c,uKant,smoothstep(.10,.5,dot(p,p))*step(.001,uKant.r+uKant.g+uKant.b)*.75);c=mix(c,vec3(1),uVit);O=vec4(c*(1.-uSvart),1);}`;

class Motor{
 constructor(cv){this.cv=cv;const gl=this.gl=cv.getContext('webgl2',{antialias:false,alpha:false,preserveDrawingBuffer:!!window.TITT,powerPreference:'high-performance'});if(!gl)throw Error('Webbläsaren saknar WebGL2');this.hdr=!!gl.getExtension('EXT_color_buffer_float');this.mesh={};this.kval=1;
  const pr=(vs,fs)=>{const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);if(!gl.getShaderParameter(h,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(h)+s.slice(0,90));gl.attachShader(p,h)}gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));const u={},n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);for(let i=0;i<n;i++){const a=gl.getActiveUniform(p,i);u[a.name.replace('[0]','')]=gl.getUniformLocation(p,a.name)}return{p,u}};
  const X=window.SHD||{},tv=X.TVS||TVS,hv=X.HVS||HVS;this.pT=pr(tv,X.TFS||TFS);this.pTd=pr(tv,DFS);this.pH=pr(hv,X.HFS||HFS);this.pHd=pr(hv,DFS);this.pP=pr(PVS,X.PFS||PFS);this.pPd=pr(PVS,DFS);this.pR=pr(QVS,X.RUM||RUM);this.pS=pr(SPV,SPF);this.pX=pr(QVS,X.SLUT||SLUT);this.tom=gl.createVertexArray();
  this.brus();this.s0=this.dt(2048);this.s1=this.dt(2048);this.f0=this.fb(null,this.s0);this.f1=this.fb(null,this.s1);this.m0=this.m1=M4.I();this.nr=0;this.harT=this.bild(()=>gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,96,108,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(96*108*4)),false,true);
  this.ark=this.bild(()=>gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4)));
  // sprajtbuffert
  this.spN=700;this.spD=new Float32Array(this.spN*10);const va=this.spVA=gl.createVertexArray();gl.bindVertexArray(va);this.buf(new Float32Array([-1,-1,1,-1,-1,1,1,1]));gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);this.spB=this.buf(this.spD,gl.DYNAMIC_DRAW);[[1,4,0],[2,4,16],[3,2,32]].forEach(([l,n,o])=>{gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,n,gl.FLOAT,false,40,o);gl.vertexAttribDivisor(l,1)});gl.bindVertexArray(null)}
 buf(d,use,t){const gl=this.gl,b=gl.createBuffer();t=t||gl.ARRAY_BUFFER;gl.bindBuffer(t,b);gl.bufferData(t,d,use||gl.STATIC_DRAW);return b}
 dt(n){const gl=this.gl,t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,n,n);this.par(gl.LINEAR,gl.LINEAR,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);return t}
 par(a,b,w){const gl=this.gl;gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,a);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,b);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,w);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,w)}
 fb(c,d){const gl=this.gl,f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);if(c)gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,c,0);else gl.drawBuffers([gl.NONE]);if(d)gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,d,0);return f}
 bild(up,rep,utan){const gl=this.gl,t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);up();if(utan){this.par(gl.LINEAR,gl.LINEAR,gl.CLAMP_TO_EDGE);return t}gl.generateMipmap(gl.TEXTURE_2D);this.par(gl.LINEAR_MIPMAP_LINEAR,gl.LINEAR,rep?gl.REPEAT:gl.CLAMP_TO_EDGE);const e=gl.getExtension('EXT_texture_filter_anisotropic');if(e)gl.texParameterf(gl.TEXTURE_2D,e.TEXTURE_MAX_ANISOTROPY_EXT,4);return t}
 brus(){const S=256,gl=this.gl,d=new Uint8Array(S*S*4);let s=7;const rn=()=>(s=(s*16807)%2147483647)/2147483647;for(let ch=0;ch<4;ch++){const o=new Float32Array(S*S);let am=1,mn=9,mx=-9;for(let f=[4,5,8,6][ch];f<=128;f*=2){const g=new Float32Array(f*f).map(rn);for(let y=0;y<S;y++)for(let x=0;x<S;x++){const X=x*f/S,Y=y*f/S,i=X|0,j=Y|0;let a=X-i,b=Y-j;a=a*a*(3-2*a);b=b*b*(3-2*b);const i1=(i+1)%f,j1=(j+1)%f;o[y*S+x]+=am*((g[j*f+i]*(1-a)+g[j*f+i1]*a)*(1-b)+(g[j1*f+i]*(1-a)+g[j1*f+i1]*a)*b)}am*=.52}for(const v of o){mn=Math.min(mn,v);mx=Math.max(mx,v)}for(let i=0;i<S*S;i++)d[i*4+ch]=255*(o[i]-mn)/(mx-mn)}this.nT=this.bild(()=>gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,S,S,0,gl.RGBA,gl.UNSIGNED_BYTE,d),true)}
 varld(b,W){const gl=this.gl,o=W.off,va=this.tVA=gl.createVertexArray();gl.bindVertexArray(va);this.buf(new Int16Array(b,o.p[0],o.p[1]));gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.SHORT,false,8,0);this.buf(new Uint8Array(b,o.c[0],o.c[1]));gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.BYTE,true,8,0);gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,4,gl.UNSIGNED_BYTE,true,8,3);gl.enableVertexAttribArray(3);gl.vertexAttribPointer(3,1,gl.UNSIGNED_BYTE,false,8,6);this.buf(new Uint32Array(b,o.i[0],o.i[1]),0,gl.ELEMENT_ARRAY_BUFFER);gl.bindVertexArray(null);this.tN=o.i[1];this.tS=W.s}
 // st: Float32Array N*8 (pos, normal, zon, frö) sorterad i rutor; dyn: N*2 (längd, darr)
 har(st,dyn,rutor){const gl=this.gl;this.rutor=rutor;this.hS=this.buf(st);this.hD=this.buf(dyn,gl.DYNAMIC_DRAW);this.hNat=(window.SHD?.NAT||[[8,7],[4,4],[3,3]]).map(([n,m])=>{const v=[],ix=[];for(let i=0;i<=n;i++)for(let j=0;j<m;j++)v.push(i/n,j/m*Math.PI*2);for(let i=0;i<n;i++)for(let j=0;j<m;j++){const a=i*m+j,b=i*m+(j+1)%m;ix.push(a,b,a+m,b,b+m,a+m)}for(let j=1;j<m-1;j++)ix.push(n*m,n*m+j,n*m+j+1);const va=gl.createVertexArray();gl.bindVertexArray(va);this.buf(new Float32Array(v));gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);this.buf(new Uint16Array(ix),0,gl.ELEMENT_ARRAY_BUFFER);for(let l=1;l<5;l++){gl.enableVertexAttribArray(l);gl.vertexAttribDivisor(l,1)}gl.bindVertexArray(null);return{va,c:ix.length}});this.lN=600;this.lS=new Float32Array(this.lN*8);this.lD=new Float32Array(this.lN*2);this.lSB=this.buf(this.lS,gl.DYNAMIC_DRAW);this.lDB=this.buf(this.lD,gl.DYNAMIC_DRAW);this.los=0}
 harUpp(dyn,a,b){const gl=this.gl;gl.bindBuffer(gl.ARRAY_BUFFER,this.hD);gl.bufferSubData(gl.ARRAY_BUFFER,a*8,dyn,a*2,(b-a)*2)}
 harKarta(d){const gl=this.gl;gl.bindTexture(gl.TEXTURE_2D,this.harT);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,96,108,gl.RGBA,gl.UNSIGNED_BYTE,d)}
 losUpp(){const gl=this.gl;gl.bindBuffer(gl.ARRAY_BUFFER,this.lSB);gl.bufferSubData(gl.ARRAY_BUFFER,0,this.lS,0,this.los*8);gl.bindBuffer(gl.ARRAY_BUFFER,this.lDB);gl.bufferSubData(gl.ARRAY_BUFFER,0,this.lD,0,this.los*2)}
 hPek(S,D,o){const gl=this.gl;gl.bindBuffer(gl.ARRAY_BUFFER,S);gl.vertexAttribPointer(1,3,gl.FLOAT,false,32,o*32);gl.vertexAttribPointer(2,3,gl.FLOAT,false,32,o*32+12);gl.vertexAttribPointer(3,2,gl.FLOAT,false,32,o*32+24);gl.bindBuffer(gl.ARRAY_BUFFER,D);gl.vertexAttribPointer(4,2,gl.FLOAT,false,8,o*8)}
 modeller(MO){const gl=this.gl,bin=unB(MO.bin);for(const k in MO.meta){const m=MO.meta[k],va=gl.createVertexArray();gl.bindVertexArray(va);this.buf(new Uint8Array(bin,m.v,m.n*16));gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.SHORT,false,16,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.BYTE,true,16,8);gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,4,gl.UNSIGNED_BYTE,true,16,12);this.buf(new Uint16Array(bin,m.i,m.c),0,gl.ELEMENT_ARRAY_BUFFER);this.mesh[k]={va,c:m.c,s:m.s,h:m.h}}gl.bindVertexArray(null);MO.bin=null}
 sprajter(cv){const gl=this.gl;this.ark=this.bild(()=>gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,cv))}
 storlek(){const gl=this.gl,cv=this.cv,k=Math.min(devicePixelRatio||1,1.6)*[.7,1,1.25][this.kval]*(this.skala||1),W=Math.max(320,Math.min(2200,Math.round(cv.clientWidth*k))),H=Math.max(200,Math.round(W*cv.clientHeight/Math.max(1,cv.clientWidth)));if(W===this.W&&H===this.H&&this.aK===this.kval)return;this.aK=this.kval;this.W=cv.width=W;this.H=cv.height=H;if(this.vT){gl.deleteTexture(this.vT);gl.deleteRenderbuffer(this.rC);gl.deleteRenderbuffer(this.rD);gl.deleteFramebuffer(this.vF);gl.deleteFramebuffer(this.mF)}
  const f=this.hdr?gl.RGBA16F:gl.RGBA8,n=Math.min([0,4,4][this.kval],gl.getParameter(gl.MAX_SAMPLES));this.vT=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.vT);gl.texStorage2D(gl.TEXTURE_2D,Math.floor(Math.log2(Math.max(W,H)))+1,f,W,H);this.par(gl.LINEAR_MIPMAP_LINEAR,gl.LINEAR,gl.CLAMP_TO_EDGE);this.vF=this.fb(this.vT);
  this.mF=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.mF);const rb=(F,a)=>{const r=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,r);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,n,F,W,H);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,a,gl.RENDERBUFFER,r);return r};this.rC=rb(f,gl.COLOR_ATTACHMENT0);this.rD=rb(gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT)}
 bind(P,L){const gl=this.gl;L.forEach(([n,t],i)=>{if(P.u[n]){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniform1i(P.u[n],i)}})}
 f(P,o){const gl=this.gl;for(const k in o){const l=P.u[k],v=o[k];if(!l)continue;if(typeof v==='number')gl.uniform1f(l,v);else if(v.length===3)gl.uniform3fv(l,v);else if(v.length===4)gl.uniform4fv(l,v);else gl.uniformMatrix4fv(l,false,v)}}
 // ritar allt i ett pass. mitt/rad: begränsar håret i skuggpassen. plan: synpyramid
 scen(s,VP,djup,mitt,rad,plan){const gl=this.gl,bas=djup?{}:{uM0:this.m0,uM1:this.m1,uEye:s.p,uT:s.t},tx=djup?[]:[['uNoise',this.nT],['uS0',this.s0],['uS1',this.s1],['uHar',this.harT]];
  let P;
  P=djup?this.pPd:this.pP;gl.useProgram(P.p);this.bind(P,tx);this.f(P,{...bas,uVP:VP});for(const q of s.saker){const m=this.mesh[q.m];if(!m||djup&&q.utanskugga)continue;if(mitt&&!q.stor){const x=q.M[12]-mitt[0],z=q.M[14]-mitt[2];if(x*x+z*z>rad*rad*2)continue}gl.uniformMatrix4fv(P.u.uM,false,q.M);gl.uniform1f(P.u.uS,m.s);if(!djup){gl.uniform4fv(P.u.uFarg,q.farg||[0,0,0,0]);gl.uniform1f(P.u.uGlo,q.glo||0);gl.uniform1i(P.u.uTyp,q.typ||0);if(q.blick)gl.uniform3fv(P.u.uBlick,q.blick);if(q.typ===2){gl.uniform1f(P.u.uFas,q.fas);gl.uniform1f(P.u.uSeg,Math.hypot(q.M[4],q.M[5],q.M[6]))}}gl.bindVertexArray(m.va);gl.drawElements(gl.TRIANGLES,m.c,gl.UNSIGNED_SHORT,0)}
  P=djup?this.pHd:this.pH;gl.useProgram(P.p);this.bind(P,tx);this.f(P,{...bas,uVP:VP,uSp:s.sp||[0,-99,0],uNar:djup?0:1,uEy2:s.p,uVind:s.vind,uT:s.t});gl.uniform1i(P.u.uLos,0);let nu=null;const H0=[8,13,26][this.kval];
  if(!djup)for(const r of this.rutor)r.d=Math.hypot(r.c[0]-s.p[0],r.c[1]-s.p[1],r.c[2]-s.p[2]);const ru=djup?this.rutor:this.rutor.slice().sort((a,b)=>a.d-b.d);
  for(const r of ru){const dx=r.c[0]-s.p[0],dy=r.c[1]-s.p[1],dz=r.c[2]-s.p[2],d=Math.hypot(dx,dy,dz);if(mitt){const x=r.c[0]-mitt[0],z=r.c[2]-mitt[2];if(Math.max(Math.abs(x),Math.abs(z))>rad*1.35+6)continue}if(plan&&plan.some(q=>q[0]*r.c[0]+q[1]*r.c[1]+q[2]*r.c[2]+q[3]<-r.r))continue;
   const N=this.hNat[!djup&&d<H0+r.r?0:d<H0*3+r.r&&!djup?1:2];if(nu!==N){gl.bindVertexArray(N.va);nu=N}this.hPek(this.hS,this.hD,r.a);gl.drawElementsInstanced(gl.TRIANGLES,N.c,gl.UNSIGNED_SHORT,0,r.n)}
  if(this.los&&!s.utanlos){gl.uniform1i(P.u.uLos,1);const N=this.hNat[1];gl.bindVertexArray(N.va);this.hPek(this.lSB,this.lDB,0);gl.drawElementsInstanced(gl.TRIANGLES,N.c,gl.UNSIGNED_SHORT,0,this.los)}
  P=djup?this.pTd:this.pT;gl.useProgram(P.p);this.bind(P,tx);this.f(P,{...bas,uVP:VP,uS:this.tS,uT:s.t,uAnd:s.and,uOga:s.oga,uFin:s.fin||0});gl.enable(gl.CULL_FACE);gl.bindVertexArray(this.tVA);gl.drawElements(gl.TRIANGLES,this.tN,gl.UNSIGNED_INT,0);gl.disable(gl.CULL_FACE);}
 skugga(s,F,rad,mitt){const gl=this.gl,k=rad*2/2048,S=M4.look([0,0,0],V.mul(SOL,-1),[0,1,0]);const q=[S[0]*mitt[0]+S[4]*mitt[1]+S[8]*mitt[2],S[1]*mitt[0]+S[5]*mitt[1]+S[9]*mitt[2],S[2]*mitt[0]+S[6]*mitt[1]+S[10]*mitt[2]];S[12]=-Math.round(q[0]/k)*k;S[13]=-Math.round(q[1]/k)*k;S[14]=-q[2];const m=M4.mul(M4.orto(rad,-150,150),S);gl.bindFramebuffer(gl.FRAMEBUFFER,F);gl.viewport(0,0,2048,2048);gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.5,2);this.scen(s,m,true,mitt,rad);gl.disable(gl.POLYGON_OFFSET_FILL);return m}
 // s: {p,d,up,fov,t,and,oga,vind,sp,saker,sprajt:n,ljus,svart,drom,vit,kant,fin}
 rita(s){const gl=this.gl;this.storlek();gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.BLEND);gl.depthFunc(gl.LEQUAL);this.nr++;const up=s.up||[0,1,0],d=V.norm(s.d);
  if(this.nr%[14,8,6][this.kval]===1||s.hel)this.m1=this.skugga({...s,utanlos:1},this.f1,92,[0,12,0]);const nm=V.add(s.sm||s.p,V.mul(d,s.sm?0:9));this.m0=this.skugga(s,this.f0,s.srad||15,nm);
  const VM=M4.look(s.p,d,up),PM=M4.persp(s.fov,this.W/this.H,.08,700),VP=M4.mul(PM,VM),rad=i=>[VP[i],VP[4+i],VP[8+i],VP[12+i]],w=rad(3),plan=[0,1].flatMap(i=>{const r=rad(i);return[w.map((v,j)=>v+r[j]),w.map((v,j)=>v-r[j])]}).map(p=>{const l=Math.hypot(p[0],p[1],p[2]);return p.map(v=>v/l)});
  gl.bindFramebuffer(gl.FRAMEBUFFER,this.mF);gl.viewport(0,0,this.W,this.H);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);this.scen(s,VP,false,null,0,plan);
  const x=[VM[0],VM[4],VM[8]],y=[VM[1],VM[5],VM[9]],th=Math.tan(s.fov/2),as=this.W/this.H,B=new Float32Array([x[0]*th*as,x[1]*th*as,x[2]*th*as,0,y[0]*th,y[1]*th,y[2]*th,0,0,0,0,0,s.p[0]+d[0],s.p[1]+d[1],s.p[2]+d[2],1]);
  gl.useProgram(this.pR.p);this.f(this.pR,{uI:B,uEye:s.p,uT:s.t});gl.bindVertexArray(this.tom);gl.drawArrays(gl.TRIANGLES,0,3);
  if(s.sprajt){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.useProgram(this.pS.p);this.bind(this.pS,[['uA',this.ark]]);this.f(this.pS,{uVP:VP,uH:x,uU:y});gl.bindBuffer(gl.ARRAY_BUFFER,this.spB);gl.bufferSubData(gl.ARRAY_BUFFER,0,this.spD,0,s.sprajt*10);gl.bindVertexArray(this.spVA);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,s.sprajt);gl.depthMask(true);gl.disable(gl.BLEND)}
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,this.mF);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,this.vF);gl.blitFramebuffer(0,0,this.W,this.H,0,0,this.W,this.H,gl.COLOR_BUFFER_BIT,gl.NEAREST);gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER,[gl.COLOR_ATTACHMENT0,gl.DEPTH_ATTACHMENT]);gl.bindTexture(gl.TEXTURE_2D,this.vT);gl.generateMipmap(gl.TEXTURE_2D);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.disable(gl.DEPTH_TEST);gl.useProgram(this.pX.p);this.bind(this.pX,[['uC',this.vT]]);this.f(this.pX,{uLjus:s.ljus||1,uSvart:s.svart||0,uDrom:s.drom||0,uVit:s.vit||0,uT:s.t,uKant:s.kant||[0,0,0]});gl.bindVertexArray(this.tom);gl.drawArrays(gl.TRIANGLES,0,3);this.VP=VP}
}
function unB(s){const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a.buffer}
