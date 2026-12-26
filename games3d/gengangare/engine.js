// GENGÅNGARE: 3D-motor med planspeglat vatten och flera skuggkastande lampor. Ren WebGL2, inga bibliotek.
'use strict';
const V={add:(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul:(a,s)=>[a[0]*s,a[1]*s,a[2]*s],dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],len:a=>Math.hypot(...a),norm:a=>{const l=Math.hypot(...a)||1;return[a[0]/l,a[1]/l,a[2]/l]},cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]};
const M4={
 I:()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]),
 mul(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o},
 persp(f,as,n,fr){const t=1/Math.tan(f/2),o=new Float32Array(16);o[0]=t/as;o[5]=t;o[10]=(fr+n)/(n-fr);o[11]=-1;o[14]=2*fr*n/(n-fr);return o},
 look(e,d,up){const z=V.mul(V.norm(d),-1),x=V.norm(V.cross(up,z)),y=V.cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-V.dot(x,e),-V.dot(y,e),-V.dot(z,e),1])},
 trs(p,yaw=0,s=1,pitch=0,roll=0){return M4.mul(M4.T(p),M4.mul(M4.euler(pitch,yaw,roll),new Float32Array([s,0,0,0,0,s,0,0,0,0,s,0,0,0,0,1])))},
 T:p=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,p[0],p[1],p[2],1]),
 euler(x,y,z){const a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),e=Math.cos(z),f=Math.sin(z);// Y*X*Z
  return new Float32Array([c*e+d*b*f,a*f,-d*e+c*b*f,0,-c*f+d*b*e,a*e,d*f+c*b*e,0,d*a,-b,c*a,0,0,0,0,1])},
 inv(m){const o=new Float32Array(16),[a,b,c,d,e,f,g,h,i,j,k,l,n,p,q,r]=m,A=a*f-b*e,B=a*g-c*e,C=a*h-d*e,D=b*g-c*f,E=b*h-d*f,F=c*h-d*g,G=i*p-j*n,H=i*q-k*n,I=i*r-l*n,J=j*q-k*p,K=j*r-l*p,L=k*r-l*q;let t=1/(A*L-B*K+C*J+D*I-E*H+F*G);
  o.set([(f*L-g*K+h*J)*t,(c*K-b*L-d*J)*t,(p*F-q*E+r*D)*t,(k*E-j*F-l*D)*t,(g*I-e*L-h*H)*t,(a*L-c*I+d*H)*t,(q*C-n*F-r*B)*t,(i*F-k*C+l*B)*t,(e*K-f*I+h*G)*t,(b*I-a*K-d*G)*t,(n*E-p*C+r*A)*t,(j*C-i*E-l*A)*t,(f*H-e*J-g*G)*t,(a*J-b*H+c*G)*t,(p*B-n*D-q*A)*t,(i*D-j*B+k*A)*t]);return o}
};
const VS=`#version 300 es
precision highp float;
layout(location=0)in vec3 aP;layout(location=1)in vec4 aN;layout(location=2)in vec2 aMV;layout(location=3)in vec2 aU;layout(location=4)in uvec4 aBI;layout(location=5)in vec4 aBW;
uniform mat4 uVP,uM;uniform float uS,uT;uniform int uKind;uniform mat4 uB[20];uniform vec3 uEye;
invariant gl_Position;out vec3 wp,op,nn;out vec2 uv;out float ao,var;flat out int mat;
void main(){vec3 p=aP*uS;op=p;vec3 n=aN.xyz;mat=int(aMV.x+.5);var=aMV.y/255.;
 if(uKind==4){mat4 b=uB[aBI.x]*aBW.x+uB[aBI.y]*aBW.y+uB[aBI.z]*aBW.z+uB[aBI.w]*aBW.w;p=(b*vec4(p,1)).xyz;n=mat3(b)*n;}
 vec4 w=uM*vec4(p,1);n=mat3(uM)*n;
 wp=w.xyz;nn=n;ao=aN.w;uv=aU;gl_Position=uVP*w;}`;
const NOISE=`uniform sampler2D uNoise;vec4 N(vec2 p){return texture(uNoise,p);}`;
const LIGHT=`uniform mat4 uSM;uniform highp sampler2DShadow uShadow;uniform vec3 uFP,uFD;uniform float uFI,uCone;
uniform int uGN;uniform vec3 uGP[5],uGD[5];uniform float uGI[5];uniform mat4 uGM[5];uniform highp sampler2DShadow uGS;
float coneOf(vec3 p,vec3 P,vec3 D,float k){vec3 d=p-P;float l=length(d);float c=dot(d/l,D);if(c<.55*k)return 0.;float a=acos(clamp(c,-1.,1.))*k;float s=pow(smoothstep(.50,.10,a),1.6)*.62+smoothstep(.19,.02,a)*.55;s*=1.+.16*sin(a*70.)*smoothstep(.34,.1,a);return s/(1.+.10*l+.042*l*l);}
float cone(vec3 p){return coneOf(p,uFP,uFD,uCone);}
float shad(vec3 p,float r){vec4 q=uSM*vec4(p,1);if(q.w<=0.)return 0.;vec3 c=q.xyz/q.w*.5+.5;if(any(greaterThan(abs(c.xy-.5),vec2(.5))))return 0.;float s=0.;for(int i=0;i<4;i++){float g=float(i)*1.571+r;s+=texture(uShadow,vec3(c.xy+vec2(cos(g),sin(g))*.0011,c.z-.00012));}return s*.25;}
float gsh(int i,vec3 p){vec4 q=uGM[i]*vec4(p,1);if(q.w<=0.)return 0.;vec3 c=q.xyz/q.w*.5+.5;if(any(greaterThan(abs(c.xy-.5),vec2(.495))))return 0.;return texture(uGS,vec3((c.xy+vec2(i%3,i/3))*vec2(1./3.,.5),c.z-.0003));}`;
const FS=`#version 300 es
precision highp float;precision highp int;
in vec3 wp,op,nn;in vec2 uv;in float ao,var;flat in int mat;out vec4 O;
uniform int uKind;uniform sampler2D uLM,uAtlas;uniform vec3 uEye;uniform vec2 uProbe;uniform float uT,uLamp,uEm,uDarkR,uWet,uBase;uniform vec2 uDarkC;uniform vec4 uAdd;uniform float uClip,uFull,uWatY,uFog;
${NOISE}${LIGHT}
bool hall(vec3 p){return p.x>9.9&&p.x<32.1&&p.z>2.9&&p.z<17.1;}
vec3 ecol(vec3 p){if(hall(p))return mix(vec3(.10,.62,.60),vec3(.34,.50,.95),smoothstep(-.1,1.7,p.y));if(p.x>31.&&p.z>21.)return vec3(1.1,.13,.06);if(p.x>25.&&p.x<30.&&p.z>21.&&p.z<25.)return vec3(1.5,.45,.10);if(p.x>33.&&p.z<13.)return vec3(.45,.75,1.1);if(p.x<5.&&p.z>17.)return vec3(.45,.65,1.);if(p.x<9.&&p.z<16.&&p.z>10.)return vec3(.40,.52,.95);return vec3(.16,.62,.27);}
float caus(vec2 p,float t){vec2 q=p*.55;float a=N(q*.35+vec2(t*.021,t*.013)).g,b=N(q*.35*1.3+vec2(-t*.017,t*.023)+.4).g;return pow(1.-abs(a-b)*3.2>0.?1.-abs(a-b)*3.2:0.,4.);}
void main(){
#ifdef CUT
 if(uClip>-50.&&wp.y<uClip)discard;
#endif

 vec3 n=normalize(nn);vec3 vd=uEye-wp;float dist=length(vd);vd/=dist;if(dot(n,vd)<0.)n=-n;

 bool dynm=uKind==2||uKind==4;vec3 P=dynm?op:wp;vec3 gn=dynm?normalize(cross(dFdx(op),dFdy(op))):n;vec3 an=abs(gn);
 vec2 q=an.y>.6?P.xz:(an.x>an.z?P.zy:P.xy);
 vec3 lm=uKind==0?texture(uLM,uv).rgb:(uKind==5?vec3(.35,.3,1.)*uAdd.x+vec3(0,0,1.-uAdd.x):(dynm?vec3(uProbe,ao):vec3(uv,ao)));
 float L=lm.r*lm.r,E=lm.g*lm.g,A=lm.b*lm.b;if(dynm)A=ao;
 vec4 n1=N(q*.31),n2=N(q*1.7+.3),n3=N(q*7.3);float big=n1.r,med=n2.g,fine=n3.b;
 vec3 c=vec3(.4);float ro=.7,sp=.04,h=0.;vec3 em=vec3(0);float sss=0.;
 float streak=an.y>.6?.42:N(vec2(q.x*1.1,q.y*.09)).a;
 vec2 tid;float tr=0.,tg=0.;
#define TILE(S) {vec2 tq=q*S;vec2 f=abs(fract(tq)-.5);tg=smoothstep(.462,.49,max(f.x,f.y));tid=floor(tq);tr=fract(sin(dot(tid,vec2(12.9,78.2)))*43758.);}
 if(mat==0){TILE(vec2(5.,5.));float lo=step(q.y,1.4);float pe=smoothstep(.60,.615,big*.62+med*.42+smoothstep(2.0,2.5,q.y)*.05);vec3 up=mix(vec3(.46,.44,.36),vec3(.25,.24,.22),pe)*(.75+.4*med);vec3 ti=mix(vec3(.40,.235,.045)*(.75+.35*tr),vec3(.13,.11,.08),tg);if(tr>.985)ti=vec3(.14,.12,.10);c=mix(up,ti,lo);c*=1.-.5*smoothstep(.48,.68,streak);ro=mix(.85,mix(.15,.8,tg),lo);sp=.05;h=lo*(-tg*.0024)+(1.-lo)*(fine*.0008-pe*.003);}
 else if(mat==1){float a=N(q*5.1).b,b=N(q*9.7+.2).a;c=vec3(.27,.255,.23);c=mix(c,vec3(.09,.085,.08),smoothstep(.56,.60,a));c=mix(c,vec3(.42,.38,.31),smoothstep(.60,.64,b));c*=.65+.6*med;ro=.32;vec2 f=abs(fract(q*.5)-.5);c*=1.-.6*smoothstep(.492,.497,max(f.x,f.y));sp=.05;}
 else if(mat==2){TILE(vec2(1.66,1.66));c=mix(vec3(.40,.39,.35)*(.7+.35*med),vec3(.12),tg);float s=smoothstep(.53,.66,n1.a);c=mix(c,vec3(.17,.12,.065),s*.7);h=-tg*.003+fine*.001;ro=.9;}
 else if(mat==3){TILE(vec2(6.6,6.6));bool H=hall(P);c=mix(vec3(.50,.53,.50)*(.82+.2*tr),vec3(.12,.12,.10),tg);if(H&&q.y<1.21)c=mix(vec3(.03,.26,.27)*(.7+.6*tr),vec3(.10,.12,.11),tg);if(H&&q.y>3.3&&q.y<3.6)c=mix(vec3(.42,.18,.03)*(.7+.5*tr),vec3(.12),tg);if(tr>.985)c=vec3(.15,.14,.12)*(.6+fine);c*=1.-.6*smoothstep(.48,.7,streak);h=-tg*.0024+tr*.0004;ro=mix(.13,.8,tg);sp=.05;}
 else if(mat==4){TILE(vec2(13.,13.));c=mix(mix(vec3(.20,.29,.28),vec3(.35,.38,.34),step(.6,tr))*(.7+.4*tr),vec3(.09,.09,.08),tg);c*=.7+.5*med;h=-tg*.0014;ro=.34;sp=.05;}
 else if(mat==5){vec2 b=abs(fract(q*vec2(.8,1.65))-.5);c=vec3(.225,.225,.215)*(.55+.55*med+.35*big);float g=smoothstep(.485,.497,max(b.x,b.y));c*=1.-.45*g;h=-g*.003+fine*.0022+med*.002;c*=1.-.5*smoothstep(.5,.7,streak);ro=.88;}
 else if(mat==7){c=vec3(.50,.50,.46);float ru=smoothstep(.62,.70,n2.r*.6+n1.g*.45);c=mix(c,vec3(.17,.07,.03),ru);ro=mix(.22,.85,ru);h=ru*.0008;c*=.75+.35*med;}
 else if(mat==8){c=mix(vec3(.075,.06,.05),vec3(.20,.085,.035),smoothstep(.4,.62,med*.6+big*.45))*(.6+.8*fine);ro=.72;h=fine*.0016+med*.001;}
 else if(mat==9){c=vec3(.21,.215,.22)*(.7+.5*med);sp=.22;ro=.30+.3*fine;float ru=smoothstep(.62,.72,n2.r*.6+n1.g*.45);if(uKind==0)c=mix(c,vec3(.15,.07,.035),ru);}
 else if(mat==10){float g=N(vec2(q.x*.6,q.y*9.)+var).r;vec2 f=abs(fract(q*vec2(.0,9.))-.5);c=mix(vec3(.30,.185,.095),vec3(.15,.085,.04),g)*(.7+.4*var);if(uKind==0){c*=1.-.8*smoothstep(.45,.49,f.y);h=-smoothstep(.45,.49,f.y)*.004;}h+=g*.0008;ro=.65;}
 else if(mat==11){c=vec3(.42,.40,.34)*(.8+.3*med);ro=.95;h=fine*.002;sss=.3;}
 else if(mat==12){c=vec3(.022);ro=.35;}else if(mat==13){c=vec3(.02,.03,.04);ro=.04;sp=.09;em=vec3(.05,.08,.16)*uEm*(.4+.6*big);}
 else if(mat==14){c=vec3(.25,.165,.09)*(.7+.4*med);ro=.9;}else if(mat==15){c=vec3(.34,.030,.022)*(.7+.5*med);ro=.3;}
 else if(mat==16){c=vec3(.40,.25,.08)*(.6+.6*med);sp=.5;ro=.30;}
 else if(mat==20){c=vec3(.58,.57,.52)*(.8+.25*med);ro=.15;}else if(mat==21){c=vec3(.52,.48,.37)*(.8+.3*med);ro=.95;}
 else if(mat==19){c=vec3(.2);}
 else if(mat==22){float v1=abs(n2.r-.5)+abs(N(q*3.1).g-.5);float vein=smoothstep(.10,.02,v1);c=mix(vec3(.31,.285,.25),vec3(.22,.235,.225),smoothstep(.35,.65,med));c=mix(c,vec3(.16,.20,.22),vein*(.25+.4*uAdd.y));c=mix(c,vec3(.24,.27,.22),smoothstep(.5,.7,n1.r+.15*fine)*.6*uAdd.y);h=(fine*.5+med*.4)*.00032;ro=.30;sp=.05;sss=.5;c*=.4+.6*ao;}
 else if(mat==24){float w=N(q*22.).b;c=mix(vec3(.018,.026,.048),vec3(.034,.045,.072),w);float we=smoothstep(.35,.65,med+.25*(1.-op.y));c*=1.-.45*we;c=mix(c,vec3(.10,.11,.075),smoothstep(.55,.72,n1.g*.7+fine*.3)*.6*uAdd.y);ro=mix(.85,.32,we);h=w*.0005+med*.0012;c*=.45+.55*ao;}
 else if(mat==25){c=vec3(.40,.36,.26)*(.6+.5*var);ro=.16;sp=.05;}
 else if(mat==26){c=vec3(.52,.53,.49)*(.8+.3*med);ro=.05;sp=.07;em=c*.045*uAdd.w;}
 else if(mat==27){c=vec3(.030,.006,.008)*(.6+.8*med);ro=.14;}
 else if(mat==28){vec3 k=var>.5?vec3(.42,.17,.025):vec3(.035,.24,.25);if(P.x>31.)k=vec3(.05,.20,.22);c=k*(.7+.4*med);float ru=smoothstep(.61,.68,n2.r*.6+n1.g*.45);c=mix(c,vec3(.16,.075,.035),ru);ro=mix(.30,.8,ru);h=-ru*.0006;}
 else if(mat==29){c=var>.66?vec3(.40,.38,.32):(var>.33?vec3(.36,.05,.03):vec3(.04,.14,.24));c*=.6+.5*med;ro=.35;}
 else if(mat==30){c=vec3(.05);em=uKind==2?(uAdd.y>.5?vec3(.05,1.1,.25):vec3(1.5,.08,.04)*(.75+.25*sin(uT*3.)))*uAdd.x:(P.y<0.?vec3(.25,1.5,1.4)*1.5*uEm:vec3(.55,.9,1.2)*uEm);}
 else if(mat==31){float w=N(q*.25+uT*.002).r;c=vec3(.01);ro=.05;sp=.08;em=vec3(.10,.16,.34)*(.5+.9*w)*uEm*(P.x<9.9?1.8:1.);}
 else if(mat==32){c=vec3(.014);ro=.22;sp=.06;}
 else if(mat==33){c=vec3(.3);em=vec3(1.,.86,.55)*5.*uAdd.x;}
 else if(mat==35){c=vec3(.16,.19,.19)*(.6+.8*fine);ro=.05;sp=.07;}
 else if(mat==34){TILE(vec2(8.,8.));c=mix(vec3(.13,.40,.40)*(.8+.3*tr),vec3(.16,.20,.18),tg);if(an.y>.6){for(int k=0;k<4;k++){float zc=7.+2.*float(k);if(abs(P.z-zc)<.13&&P.x>16.&&P.x<29.)c=mix(vec3(.02,.05,.07),vec3(.06),tg);}}float al=smoothstep(.45,.65,n1.g*.6+med*.4+smoothstep(-.9,-2.6,P.y)*.10);c=mix(c,vec3(.045,.060,.028),al*.85);h=-tg*.0018;ro=mix(.2,.7,max(tg,al));}
 if(uKind==5){c=texture(uAtlas,uv).rgb;c*=c;ro=.8;h=0.;em=c*uAdd.y;}
 if(an.y>.6&&n.y>.6&&!dynm&&(mat==1||mat==4||mat==5||mat==34)){float wet=smoothstep(.47,.60,n1.b+.05*med)*uWet;if(mat==34)wet=max(wet,smoothstep(-2.3,-2.59,P.y));c*=1.-.45*wet;ro=mix(ro,.05,wet);h*=1.-wet;}
 // ytstruktur
 vec3 dx=dFdx(wp),dy=dFdy(wp);vec3 r1=cross(dy,n),r2=cross(n,dx);float dt=dot(dx,r1);float fade=clamp(1.6-dist*.11,0.,1.);vec3 sg=sign(dt)*(dFdx(h)*r1+dFdy(h)*r2)*fade;n=normalize(abs(dt)*n-sg*1.3+1e-9);
 float lampL=uLamp*(1.-smoothstep(uDarkR-2.,uDarkR,distance(wp.xz,uDarkC)));
 vec3 ec=ecol(wp);if(hall(wp)&&uFull>.5){float k=caus(wp.y<-.05?wp.xz+wp.y*.4:(an.y>.6?wp.xz:vec2(wp.x+wp.z,wp.y*1.6)),uT);ec*=wp.y<-.05?.35+2.4*k:.65+1.5*k*smoothstep(6.5,1.,wp.y);}
 vec3 lit=c*(L*vec3(1.05,1.0,.72)*1.15*lampL+E*ec*.62*uEm+A*A*uBase*vec3(.7,.85,1.));
 float nr=A*.018*exp(-dist*.75);lit+=c*nr*uBase*90.;
 if(uFI>.001){vec3 l=uFP-wp;float ld=length(l);l/=ld;float cn=cone(wp);if(cn>.002){float s=shad(wp+n*(.008+.004*ld),fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.)*6.28);float nl=dot(n,l);float df=mix(max(nl,0.),max((nl+.4)/1.4,0.),sss);
   vec3 hv=normalize(l+vd);float a=ro*ro;a*=a;float nh=max(dot(n,hv),0.);float dn=nh*nh*(a-1.)+1.;float D=a/(3.14*dn*dn+1e-5);float k=ro*.5+.1;float nv=max(dot(n,vd),.04);float G=1./((nv*(1.-k)+k)*(max(nl,.04)*(1.-k)+k)*4.);float F=sp+(1.-sp)*pow(1.-max(dot(hv,vd),0.),5.);
   vec3 fc=vec3(1.,.93,.78)*cn*s*uFI*6.4;lit+=fc*(c*df*mix(.45,1.,A)+(sp>.2?c*2.:vec3(1))*min(D*G*F,4.)*max(nl,0.));if(mat==26)lit+=fc*.22*pow(max(dot(vd,l),0.),40.);}}
 for(int i=0;i<uGN;i++){if(uGI[i]<.01)continue;vec3 l=uGP[i]-wp;float ld=length(l);if(ld>17.)continue;l/=ld;float cn=coneOf(wp,uGP[i],uGD[i],1.);if(cn<.002)continue;float s=gsh(i,wp+n*(.012+.006*ld));float nl=dot(n,l);vec3 hv=normalize(l+vd);float a=ro*ro;a*=a;float nh=max(dot(n,hv),0.),dn=nh*nh*(a-1.)+1.;float D=a/(3.14*dn*dn+1e-5);lit+=vec3(1.,.84,.55)*cn*s*uGI[i]*6.4*(c*mix(max(nl,0.),max((nl+.4)/1.4,0.),sss)+min(D*sp*.8,3.)*max(nl,0.));}
 if(mat==17)em=vec3(1.3,1.25,.95)*2.6*lampL+c*.01;if(mat==18)em=(ec.r>1.4?vec3(1.6,.5,.1)*(.8+.35*sin(uT*7.+wp.z*9.)*sin(uT*3.1)):vec3(.06,.42,.16))*uEm;
 lit+=em;lit*=1.+uAdd.z;
 float fg=1.-exp(-pow(dist*uFog,1.6));lit=mix(lit,vec3(.0035,.0042,.0045)*(uEm+3.*lampL),fg);O=vec4(lit,1);}`;
const DVS=VS.replace('out vec3 wp','out vec3 wp');
const DFS=`#version 300 es
precision highp float;in vec3 wp,op,nn;in vec2 uv;in float ao,var;flat in int mat;void main(){if(mat==19){vec3 a=abs(nn);vec2 q=a.x>a.z?wp.zy:wp.xy;vec2 f=abs(fract(vec2(q.x+q.y,q.x-q.y)*14.)-.5);if(max(f.x,f.y)<.43)discard;}if(mat==17||mat==13)discard;}`;
const WVS=`#version 300 es
in vec2 aP;uniform mat4 uVP;uniform vec4 uRect;uniform float uY;out vec3 wp;out vec4 cp;void main(){wp=vec3(mix(uRect.x,uRect.z,aP.x),uY,mix(uRect.y,uRect.w,aP.y));cp=uVP*vec4(wp,1);gl_Position=cp;}`;
const WFS=`#version 300 es
precision highp float;in vec3 wp;in vec4 cp;out vec4 O;uniform sampler2D uNoise,uRefl;uniform vec3 uEye,uRip;uniform float uT,uEm,uHasR,uLamp,uDeep;${LIGHT}
float H(vec2 p){float a=texture(uNoise,p*.045+vec2(uT*.006,uT*.004)).g+.55*texture(uNoise,p*.11-vec2(uT*.011,-uT*.007)).r+.16*texture(uNoise,p*.37+vec2(uT*.02,0.)).b;float d=distance(p,uRip.xy);a+=uRip.z*.5*sin(d*9.-uT*7.)*exp(-d*.55);return a;}
void main(){vec3 v=uEye-wp;float dist=length(v);v/=dist;float e=.05;float h0=H(wp.xz);vec3 n=normalize(vec3((h0-H(wp.xz+vec2(e,0)))*.55,e*1.8,(h0-H(wp.xz+vec2(0,e)))*.55));float F=.03+.97*pow(1.-max(dot(n,v),0.),5.);
 vec2 s=cp.xy/cp.w*.5+.5;vec3 r=uHasR>.5?texture(uRefl,clamp(s+n.xz*vec2(.16,.16),.002,.998)).rgb:vec3(.004,.007,.012)*uEm;
 vec3 deep=mix(vec3(.004,.006,.006),vec3(.004,.040,.040)*uEm+vec3(.01,.03,.03)*uLamp*.4,uDeep);float a=mix(uDeep>.5?.50:.22,.97,clamp(F*1.6,0.,1.));vec3 c=deep*(1.-F)*a+r*clamp(F*1.5+.05,0.,1.);
 vec3 L=normalize(uFP-wp);float g=pow(max(dot(n,normalize(L+v)),0.),420.)*cone(wp)*shad(wp,0.)*uFI;c+=vec3(1.,.93,.8)*g*9.;c+=vec3(.02,.05,.05)*cone(wp)*uFI*shad(wp,0.);for(int i=0;i<uGN;i++){if(uGI[i]<.01)continue;L=normalize(uGP[i]-wp);float k=coneOf(wp,uGP[i],uGD[i],1.)*gsh(i,wp)*uGI[i];c+=vec3(1.,.84,.55)*k*(pow(max(dot(n,normalize(L+v)),0.),300.)*9.+.03);}
 O=vec4(c,a);}`;
const PVS=`#version 300 es
in vec3 aP;uniform mat4 uVP;uniform vec3 uEye;uniform float uT,uPx;out float k;out vec3 wp;void main(){vec3 b=vec3(7,2.6,7);vec3 p=aP*b+vec3(sin(uT*.13+aP.y*40.),sin(uT*.1+aP.x*50.)-uT*.09,cos(uT*.11+aP.z*30.))*.35;p=mod(p-uEye+b*.5,b)-b*.5+uEye;wp=p;gl_Position=uVP*vec4(p,1);k=fract(aP.x*91.);gl_PointSize=clamp(uPx*(.0035+.004*k)/gl_Position.w,1.,7.);}`;
const PFS=`#version 300 es
precision highp float;in float k;in vec3 wp;out vec4 O;${LIGHT}void main(){vec2 d=gl_PointCoord-.5;float a=smoothstep(.5,.1,length(d));O=vec4(vec3(1.,.93,.8)*a*(cone(wp)*shad(wp,0.)*uFI*.42),1.);float g=0.;for(int i=0;i<uGN;i++)if(uGI[i]>.01)g+=coneOf(wp,uGP[i],uGD[i],1.)*gsh(i,wp)*uGI[i];O.rgb+=vec3(1.,.84,.55)*a*g*.42;}`;
const QVS=`#version 300 es
out vec2 v;void main(){v=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);gl_Position=vec4(v*2.-1.,0,1);}`;
const QFS=`#version 300 es
precision highp float;in vec2 v;out vec4 O;uniform sampler2D uC;uniform highp sampler2D uD;uniform mat4 uIVP;uniform vec3 uEye;uniform float uT,uFear,uFade,uRed,uGain,uAsp,uVol;uniform vec4 uSlit;${LIGHT}
float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 p=v-.5;float r2=dot(p,p);vec2 u=v+p*r2*-.05;u+=uFear*.0045*vec2(sin(v.y*21.+uT*9.),cos(v.x*17.+uT*7.));u.x+=uFear*uFear*.012*step(.985,hs(vec2(floor(v.y*60.),floor(uT*18.))));
 float ca=.0012+.006*uFear;vec3 c=vec3(texture(uC,u+p*ca*2.*r2*4.).r,texture(uC,u).g,texture(uC,u-p*ca*2.*r2*4.).b);
 vec3 bl=vec3(0);for(int i=0;i<4;i++){float g=float(i)*1.571+hs(v+uT)*1.5;vec2 o=vec2(cos(g),sin(g)*uAsp);bl+=textureLod(uC,u+o*.006,3.).rgb*.5+textureLod(uC,u+o*.02,5.).rgb*.5;}c+=bl*.25*.13;
 float dz=texture(uD,u).r;vec4 w=uIVP*vec4(u*2.-1.,dz*2.-1.,1);vec3 e=w.xyz/w.w-uEye;float l=length(e);e/=l;
 if(uFI>.01&&uVol>0.){float m=min(l,8.),s=0.,j=hs(gl_FragCoord.xy+fract(uT)*91.);for(int i=0;i<9;i++){float t=m*(float(i)+j)/9.;vec3 q=uEye+e*t;if(t>.25)s+=cone(q)*shad(q,0.);}c+=vec3(.8,.86,.9)*s*m/9.*uFI*.026*uVol;}
 if(uVol>0.)for(int i=0;i<uGN;i++){if(uGI[i]<.01)continue;float m=min(l,16.);vec3 g=uGP[i]-uEye;float b=dot(g,e);if(length(g-e*clamp(b,0.,m))>9.)continue;float s=0.,j=hs(gl_FragCoord.xy+fract(uT)*37.+float(i));for(int k=0;k<8;k++){vec3 q=uEye+e*m*(float(k)+j)/8.;s+=coneOf(q,uGP[i],uGD[i],1.)*gsh(i,q);}c+=vec3(1.,.86,.58)*s*m/8.*uGI[i]*.055*uVol;vec3 hd=g/length(g);float fl=pow(max(dot(hd,e),0.),1400.)*smoothstep(.2,.96,dot(uGD[i],-hd))*step(length(g)-.4,l);c+=vec3(1.,.9,.65)*fl*5.*uGI[i];}
 c*=uGain;c*=1.-smoothstep(.12,.62,r2*(1.+uFear*.9))*.92;c=mix(c,vec3(dot(c,vec3(.4,.4,.2)))*vec3(1.3,.10,.06),uRed);
 if(uSlit.y>0.){float a=atan(p.y,p.x);c+=vec3(1.,.8,.45)*uSlit.y*uSlit.y*.16*smoothstep(.16,.75,r2)*(.94+.06*sin(a*3.+uT*9.));}
 if(uSlit.x>0.){float y=fract(v.y*9.+.2);float s=smoothstep(.36,.30,abs(y-.5))*smoothstep(.40,.36,abs(p.x))*smoothstep(.02,.03,abs(p.x));c*=mix(1.,s,uSlit.x);}
 c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(1./2.2));c+=(hs(gl_FragCoord.xy+fract(uT*1.7)*133.)-.5)*(.035+.05*uFear);O=vec4(c*uFade,1);}`;

class Engine{
 constructor(cv){this.cv=cv;const gl=this.gl=cv.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:false});if(!gl)throw Error('WebGL2 saknas');
  this.hdr=!!gl.getExtension('EXT_color_buffer_float');gl.getExtension('OES_texture_float_linear');this.scale=1;this.msaa=4;this.vol=1;this.meta=MODELS.meta;this.mesh={};
  const pr=(v,f,b)=>{const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);if(!gl.getShaderParameter(h,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(h));gl.attachShader(p,h)}gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));const u={},n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);for(let i=0;i<n;i++){const a=gl.getActiveUniform(p,i),nm=a.name.replace('[0]','');u[nm]=gl.getUniformLocation(p,a.name)}return{p,u}};
  this.main=pr(VS,FS);this.cut=pr(VS,FS.replace('#version 300 es','#version 300 es\n#define CUT'));this.depth=pr(DVS,DFS);this.pts=pr(PVS,PFS);this.post=pr(QVS,QFS);this.wat=pr(WVS,WFS);
  this.SZ=1536;this.sTex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.sTex);gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,this.SZ,this.SZ);for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE],[gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
  this.sFB=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.sFB);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,this.sTex,0);gl.drawBuffers([gl.NONE]);
  this.GW=2304;this.GH=1536;this.gTex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.gTex);gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,this.GW,this.GH);for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE],[gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);this.gFB=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.gFB);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,this.gTex,0);gl.drawBuffers([gl.NONE]);this.gm=new Float32Array(80);this.gk=0;this.pre=1;this.refl=1;
  this.noise();const pd=new Float32Array(1500);for(let i=0;i<1500;i++)pd[i]=Math.random();this.pVAO=gl.createVertexArray();gl.bindVertexArray(this.pVAO);const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,pd,gl.STATIC_DRAW);const l=gl.getAttribLocation(this.pts.p,'aP');gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,3,gl.FLOAT,false,0,0);this.wVAO=gl.createVertexArray();gl.bindVertexArray(this.wVAO);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,1,1,0,0,1,1,0,1]),gl.STATIC_DRAW);const wl=gl.getAttribLocation(this.wat.p,'aP');gl.enableVertexAttribArray(wl);gl.vertexAttribPointer(wl,2,gl.FLOAT,false,0,0);this.empty=gl.createVertexArray();gl.bindVertexArray(null);gl.vertexAttribI4ui(4,0,0,0,0);
 }
 noise(){const S=256,gl=this.gl,d=new Uint8Array(S*S*4);for(let ch=0;ch<4;ch++){const o=new Float32Array(S*S);let am=1,mn=9,mx=-9;for(let f=[4,5,8,6][ch];f<=128;f*=2){const g=new Float32Array(f*f).map(()=>Math.random());for(let y=0;y<S;y++)for(let x=0;x<S;x++){const X=x*f/S,Y=y*f/S,i=X|0,j=Y|0;let a=X-i,b=Y-j;a=a*a*(3-2*a);b=b*b*(3-2*b);const i1=(i+1)%f,j1=(j+1)%f;o[y*S+x]+=am*((g[j*f+i]*(1-a)+g[j*f+i1]*a)*(1-b)+(g[j1*f+i]*(1-a)+g[j1*f+i1]*a)*b)}am*=.52}for(const v of o){mn=Math.min(mn,v);mx=Math.max(mx,v)}for(let i=0;i<S*S;i++)d[i*4+ch]=255*(o[i]-mn)/(mx-mn)}
  this.nTex=this.tex(()=>gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,S,S,0,gl.RGBA,gl.UNSIGNED_BYTE,d),true)}
 tex(up,rep){const gl=this.gl,t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);up();gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);const w=rep?gl.REPEAT:gl.CLAMP_TO_EDGE;gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,w);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,w);const e=gl.getExtension('EXT_texture_filter_anisotropic');if(e)gl.texParameterf(gl.TEXTURE_2D,e.TEXTURE_MAX_ANISOTROPY_EXT,4);return t}
 async load(){const gl=this.gl,un=s=>{const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a};const bin=un(MODELS.bin).buffer;
  for(const k in this.meta){if(k==='world')continue;const m=this.meta[k],st=m.k?28:20,va=gl.createVertexArray();gl.bindVertexArray(va);const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,new Uint8Array(bin,m.v,m.n*(m.k?24:16)),gl.STATIC_DRAW);const S=m.k?24:16;
   gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.SHORT,false,S,0);gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,2,gl.UNSIGNED_BYTE,false,S,6);
   gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.BYTE,true,S,8);gl.enableVertexAttribArray(3);gl.vertexAttribPointer(3,2,gl.UNSIGNED_SHORT,true,S,12);
   if(m.k){gl.enableVertexAttribArray(4);gl.vertexAttribIPointer(4,4,gl.UNSIGNED_BYTE,S,16);gl.enableVertexAttribArray(5);gl.vertexAttribPointer(5,4,gl.UNSIGNED_BYTE,true,S,20)}
   let ix=m.b?new Uint32Array(bin,m.i,m.c):new Uint16Array(bin,m.i,m.c);const o={va,c:m.c,t:m.b?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,s:m.s,skin:m.k};
   if(k==='props'){const pv=new Int16Array(bin,m.v,m.n*8),bk=new Map();for(let i=0;i<ix.length;i+=3){const a=ix[i]*8,x=pv[a]*m.s,z=pv[a+2]*m.s,q=(x/5|0)+100*(z/5|0);let e=bk.get(q);if(!e)bk.set(q,e={l:[],lo:[1e9,0,1e9],hi:[-1e9,2.5,-1e9]});for(let j=0;j<3;j++){const b=ix[i+j];e.l.push(b);const X=pv[b*8]*m.s,Z=pv[b*8+2]*m.s;e.lo[0]=Math.min(e.lo[0],X);e.hi[0]=Math.max(e.hi[0],X);e.lo[2]=Math.min(e.lo[2],Z);e.hi[2]=Math.max(e.hi[2],Z)}}const n=new Uint32Array(ix.length);let p=0;o.ch=[];for(const e of bk.values()){n.set(e.l,p);o.ch.push({o:p*4,c:e.l.length,lo:e.lo,hi:e.hi});p+=e.l.length}ix=n}
   const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,ix,gl.STATIC_DRAW);this.mesh[k]=o}
  gl.bindVertexArray(null);const im=await createImageBitmap(new Blob([un(MODELS.light)],{type:'image/png'}),{colorSpaceConversion:'none',premultiplyAlpha:'none'});this.lm=this.tex(()=>gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,im));MODELS.bin=MODELS.light=null}
 // skyltar och lappar: [{p,u,v,uv:[x0,y0,x1,y1]}] ritade ur en canvas
 labels(cv,qs){const gl=this.gl;this.atlas=this.tex(()=>gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,cv));this.acv=cv;const N=qs.length,b=new ArrayBuffer(N*4*16),I=new Int16Array(b),U=new Uint16Array(b),C=new Int8Array(b),D=new Uint8Array(b),ix=[];const s=1/600;qs.forEach((q,k)=>{const n=V.norm(V.cross(q.u,q.v));[[0,0],[1,0],[1,1],[0,1]].forEach(([a,c],j)=>{const o=(k*4+j)*16,P=V.add(V.add(q.p,V.mul(q.u,a)),V.mul(q.v,c));for(let i=0;i<3;i++){I[o/2+i]=Math.round(P[i]/s);C[o+8+i]=n[i]*127}D[o+6]=21;C[o+11]=127;U[o/2+6]=65535*(a?q.uv[2]:q.uv[0]);U[o/2+7]=65535*(c?q.uv[1]:q.uv[3])});const z=k*4;ix.push(z,z+1,z+2,z,z+2,z+3)});
  const va=gl.createVertexArray();gl.bindVertexArray(va);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,b,gl.STATIC_DRAW);for(const[l,n,t,nm,o]of[[0,3,gl.SHORT,false,0],[2,2,gl.UNSIGNED_BYTE,false,6],[1,4,gl.BYTE,true,8],[3,2,gl.UNSIGNED_SHORT,true,12]]){gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,n,t,nm,16,o)}gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(ix),gl.STATIC_DRAW);gl.bindVertexArray(null);this.mesh.labels={va,c:ix.length,t:gl.UNSIGNED_SHORT,s}}
 resize(){const gl=this.gl,cv=this.cv,dpr=Math.min(devicePixelRatio||1,1.5),W=Math.max(320,Math.min(1920,Math.round(cv.clientWidth*dpr*this.scale))),H=Math.max(200,Math.round(W*cv.clientHeight/Math.max(1,cv.clientWidth)));if(W===this.W&&H===this.H&&this.ms===this.msaa)return;this.W=W;this.H=H;this.ms=this.msaa;cv.width=W;cv.height=H;for(const x of this.rt||[])x();const cf=this.hdr?gl.RGBA16F:gl.RGBA8;
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,Math.floor(Math.log2(Math.max(W,H)))+1,cf,W,H);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  const d=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,d);gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,W,H);for(const k of[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);
  this.rFB=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.rFB);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,d,0);this.cT=t;this.dT=d;const f1=this.rFB;this.rt=[()=>{gl.deleteTexture(t);gl.deleteTexture(d);gl.deleteFramebuffer(f1)}];
  {const w=this.RW=W>>1,h=this.RH=H>>1,t2=gl.createTexture(),f2=gl.createFramebuffer(),d2=gl.createRenderbuffer();gl.bindTexture(gl.TEXTURE_2D,t2);gl.texStorage2D(gl.TEXTURE_2D,1,cf,w,h);for(const k of[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.bindFramebuffer(gl.FRAMEBUFFER,f2);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t2,0);gl.bindRenderbuffer(gl.RENDERBUFFER,d2);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,d2);this.fFB=f2;this.fT=t2;this.rt.push(()=>{gl.deleteTexture(t2);gl.deleteFramebuffer(f2);gl.deleteRenderbuffer(d2)})}
  this.mFB=null;if(this.msaa>1){const fb=this.mFB=gl.createFramebuffer(),a=gl.createRenderbuffer(),b=gl.createRenderbuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.bindRenderbuffer(gl.RENDERBUFFER,a);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,this.msaa,cf,W,H);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,a);gl.bindRenderbuffer(gl.RENDERBUFFER,b);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,this.msaa,gl.DEPTH_COMPONENT24,W,H);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,b);this.rt.push(()=>{gl.deleteRenderbuffer(a);gl.deleteRenderbuffer(b);gl.deleteFramebuffer(fb)});if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)this.mFB=null}}
 vis(vp,c,eye,far){const x=Math.max(c.lo[0]-eye[0],0,eye[0]-c.hi[0]),z=Math.max(c.lo[2]-eye[2],0,eye[2]-c.hi[2]);if(x*x+z*z>far*far)return false;for(const[a,s]of[[0,1],[0,-1],[3,0]]){let out=true;for(let i=0;i<8&&out;i++){const X=i&1?c.hi[0]:c.lo[0],Y=i&2?c.hi[1]:c.lo[1],Z=i&4?c.hi[2]:c.lo[2],w=vp[3]*X+vp[7]*Y+vp[11]*Z+vp[15];if(a===3){if(w>0)out=false}else{const q=vp[0]*X+vp[4]*Y+vp[8]*Z+vp[12];if(q*s<=w)out=false}}if(out)return false}return true}
 // s: eye,dir,fov,items:[{m,mat,bones,probe,add,ns}],fp,fd,fi,t,...
 draw(s){const gl=this.gl;this.resize();const asp=this.W/this.H,vp=M4.mul(M4.persp(s.fov,asp,.04,60),M4.look(s.eye,s.dir,s.up||[0,1,0])),sm=M4.mul(M4.persp(s.wide?1.9:1.02,1,s.wide?.05:.12,s.wide?8:24),M4.look(s.fp,s.fd,[0,1,0]));
  gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);
  const pass=(P,VP,eye,far,sh,own,refl)=>{const u=P.u;gl.uniformMatrix4fv(u.uVP,false,VP);const I=M4.I();const go=(k,kind,mat,it)=>{const m=this.mesh[k];gl.uniform1i(u.uKind,kind);gl.uniformMatrix4fv(u.uM,false,mat||I);gl.uniform1f(u.uS,m.s*(kind===5?32767/32767:1));if(it&&it.bones)gl.uniformMatrix4fv(u.uB,false,it.bones);if(!sh){gl.uniform2fv(u.uProbe,it&&it.probe||[0,0]);gl.uniform4fv(u.uAdd,it&&it.add||[0,0,0,0])}gl.bindVertexArray(m.va);if(m.ch){for(const c of m.ch)if(this.vis(VP,c,eye,far))gl.drawElements(gl.TRIANGLES,c.c,m.t,c.o)}else gl.drawElements(gl.TRIANGLES,m.c,m.t,0)};
   go('shell',0);go('props',1);for(const it of s.items)if(!(sh&&it.ns)&&!(sh&&it.g!=null&&it.g===own)&&(refl||!it.ro))go(it.m,it.bones?4:2,it.mat,it);if(!sh)go('labels',5,null,{add:[.7,s.labelGlow||0,0,0]})};
  const GL=s.gl||[],act=GL.map((g,i)=>i).filter(i=>GL[i].i>.01);if(act.length){const u=this.depth.u;gl.bindFramebuffer(gl.FRAMEBUFFER,this.gFB);gl.useProgram(this.depth.p);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(2,4);gl.enable(gl.SCISSOR_TEST);gl.uniform1f(u.uT,s.t);for(let k=0;k<Math.min(2,act.length);k++){const i=act[this.gk++%act.length],g=GL[i],m=M4.mul(M4.persp(1.06,1,.10,22),M4.look(g.p,g.d,[0,1,0]));this.gm.set(m,i*16);const x=(i%3)*768,y=(i/3|0)*768;gl.viewport(x,y,768,768);gl.scissor(x,y,768,768);gl.clear(gl.DEPTH_BUFFER_BIT);pass(this.depth,m,g.p,17,true,i)}gl.disable(gl.SCISSOR_TEST);gl.disable(gl.POLYGON_OFFSET_FILL)}
  if(s.fi>.001){gl.bindFramebuffer(gl.FRAMEBUFFER,this.sFB);gl.viewport(0,0,this.SZ,this.SZ);gl.clear(gl.DEPTH_BUFFER_BIT);gl.useProgram(this.depth.p);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.5,3);gl.uniform1f(this.depth.u.uT,s.t);gl.uniform3fv(this.depth.u.uEye,s.eye);pass(this.depth,sm,s.fp,20,true);gl.disable(gl.POLYGON_OFFSET_FILL)}
  const gp3=new Float32Array(15),gd3=new Float32Array(15),gi1=new Float32Array(5);const light=P=>{const u=P.u;[[this.nTex,'uNoise'],[this.lm,'uLM'],[this.sTex,'uShadow'],[this.atlas,'uAtlas'],[this.gTex,'uGS',6]].forEach(([t,n,ii],i)=>{i=ii??i;if(u[n]){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniform1i(u[n],i)}});gl.uniformMatrix4fv(u.uSM,false,sm);gl.uniform3fv(u.uFP,s.fp);gl.uniform3fv(u.uFD,s.fd);gl.uniform1f(u.uFI,s.fi);gl.uniform1f(u.uCone,s.wide?.5:1);gl.uniform3fv(u.uEye,s.eye);gl.uniform1f(u.uT,s.t);gl.uniform1i(u.uGN,GL.length);for(let i=0;i<GL.length;i++)if(u.uGP){gp3.set(GL[i].p,i*3);gd3.set(GL[i].d,i*3);gi1[i]=GL[i].i}gl.uniform3fv(u.uGP,gp3);gl.uniform3fv(u.uGD,gd3);gl.uniform1fv(u.uGI,gi1);gl.uniformMatrix4fv(u.uGM,false,this.gm)};
  let u;const setup=P=>{u=P.u;gl.useProgram(P.p);light(P);gl.uniform1f(u.uLamp,s.lamp);gl.uniform1f(u.uEm,s.em);gl.uniform1f(u.uDarkR,s.darkR);gl.uniform2fv(u.uDarkC,s.darkC);gl.uniform1f(u.uWet,1);gl.uniform1f(u.uBase,s.base);gl.uniform1f(u.uFull,s.full);gl.uniform1f(u.uFog,s.fog);gl.uniform1f(u.uClip,-99)};gl.clearColor(0,0,0,1);
  const w=s.water,see=w&&(!w.pool||(s.eye[0]>9&&s.eye[0]<33&&s.eye[2]>2&&s.eye[2]<18.5))&&s.eye[1]>w.y,rf=see&&this.refl&&this.W>700;
  if(rf){setup(this.cut);const R=new Float32Array([1,0,0,0,0,-1,0,0,0,0,1,0,0,2*w.y,0,1]);gl.bindFramebuffer(gl.FRAMEBUFFER,this.fFB);gl.viewport(0,0,this.RW,this.RH);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniform1f(u.uClip,w.y);gl.uniform3fv(u.uEye,[s.eye[0],2*w.y-s.eye[1],s.eye[2]]);pass(this.cut,M4.mul(vp,R),s.eye,w.pool?26:14,false,null,true);}
  gl.bindFramebuffer(gl.FRAMEBUFFER,this.mFB||this.rFB);gl.viewport(0,0,this.W,this.H);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  // först bara djup, sedan färg: varje bildpunkt skuggas en gång
  if(this.pre){gl.useProgram(this.depth.p);gl.colorMask(false,false,false,false);pass(this.depth,vp,s.eye,30,true);gl.colorMask(true,true,true,true)}
  setup(this.main);gl.depthFunc(gl.LEQUAL);pass(this.main,vp,s.eye,30,false);
  if(see||w&&!w.pool){const q=this.wat;gl.useProgram(q.p);light(q);u=q.u;gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,this.fT);gl.uniform1i(u.uRefl,5);gl.uniformMatrix4fv(u.uVP,false,vp);gl.uniform1f(u.uHasR,rf?1:0);gl.uniform1f(u.uEm,s.em);gl.uniform1f(u.uLamp,s.lamp);gl.uniform3fv(u.uRip,s.rip||[0,0,0]);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.bindVertexArray(this.wVAO);for(const[r,y,d]of w.r){gl.uniform4fv(u.uRect,r);gl.uniform1f(u.uY,y);gl.uniform1f(u.uDeep,d);gl.drawArrays(gl.TRIANGLES,0,6)}gl.disable(gl.BLEND)}
  gl.useProgram(this.pts.p);light(this.pts);gl.uniformMatrix4fv(this.pts.u.uVP,false,vp);gl.uniform1f(this.pts.u.uPx,this.H);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);gl.depthMask(false);gl.bindVertexArray(this.pVAO);if(s.fi>.01)gl.drawArrays(gl.POINTS,0,500);gl.depthMask(true);gl.disable(gl.BLEND);
  if(this.mFB){gl.bindFramebuffer(gl.READ_FRAMEBUFFER,this.mFB);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,this.rFB);gl.blitFramebuffer(0,0,this.W,this.H,0,0,this.W,this.H,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST)}
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.disable(gl.DEPTH_TEST);gl.useProgram(this.post.p);u=this.post.u;light(this.post);gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,this.cT);gl.generateMipmap(gl.TEXTURE_2D);gl.uniform1i(u.uC,4);gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,this.dT);gl.uniform1i(u.uD,5);gl.uniformMatrix4fv(u.uIVP,false,M4.inv(vp));for(const[k,v]of[['uFear',s.fear],['uFade',s.fade],['uRed',s.red],['uGain',s.gain],['uAsp',asp],['uVol',this.vol]])gl.uniform1f(u[k],v);gl.uniform4fv(u.uSlit,[s.slit,s.glare||0,0,0]);gl.bindVertexArray(this.empty);gl.drawArrays(gl.TRIANGLES,0,3);gl.bindVertexArray(null);this.lastVP=vp}
}
