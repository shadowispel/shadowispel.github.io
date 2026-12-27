// VÄCK INTE JÄTTEN 2: DEJTEN. Grafiken som är annorlunda: hår som kan färgas och lockas, hennes hy, salongen och restaurangen.
// Varje strå bär en kod i iL.y: färg (ental) + lockighet 0–9 (tiotal) + vad som är kvar att göra (hundratal: 1 klipp, 2 färg, 4 lock).
'use strict';
{const byt=(s,L)=>{for(const[a,b]of L){if(!s.includes(a))throw Error('motor2: hittar inte '+a.slice(0,40));s=s.replace(a,b)}return s};
const PAL=`const vec3 DY[10]=vec3[10](vec3(0),vec3(.98,.10,.36),vec3(.015,.56,.60),vec3(.34,.10,.82),vec3(.98,.50,.06),vec3(.82,.02,.03),vec3(.20,.86,.46),vec3(.05,.24,.98),vec3(.78,.80,.88),vec3(1.));
vec3 regn(float h){return pow(clamp(abs(mod(h*6.+vec3(0,4,2),6.)-3.)-1.,0.,1.),vec3(1.6))*.95+.02;}`;
const SHD=window.SHD={NAT:[[20,6],[6,4],[3,3]]};
SHD.TVS=byt(TVS,[['out vec3 wp,nn;','uniform mat4 uMod;uniform float uUtan;out vec3 wp,nn,lp;'],['if(ma==1){p.y+=smoothstep(58.,75.,p.z)*(1.9*uAnd);}','if(ma==1){p.y+=smoothstep(58.,75.,p.z)*(1.9*uAnd);}else if(ma==2){}'],['vec3(0,20,21.2)','vec3(0,18.6,20.4)'],['wp=p;nn=aN;gl_Position=uVP*vec4(p,1);','lp=p;wp=(uMod*vec4(p,1)).xyz;nn=mat3(uMod)*aN;gl_Position=uVP*vec4(wp,1);if(ma==1&&uUtan>.5)gl_Position=vec4(2,2,2,1);']]);
SHD.TFS=byt(TFS,[['in vec3 wp,nn;','in vec3 wp,nn,lp;uniform float uKon,uUtan;uniform sampler2D uFargK;'],['void main(){vec3 n=normalize(nn),fp=wp/','void main(){if(ma==1&&uUtan>.5)discard;vec3 n=normalize(nn),fp=lp/'],
 ['vec4 har=texture(uHar,wp.xz','vec4 har=texture(uHar,lp.xz'],['vec3 c;float ro,sss=.0,h=0.;','vec3 c;float ro,sss=.0,h=0.;if(uKon<.5)har=vec4(0);'],
 // pläden: rosa och krämvit, kudden persika
 ['mix(vec3(.80,.78,.74),vec3(.62,.70,.78)','mix(vec3(.88,.70,.68),vec3(.93,.84,.80)'],['mix(vec3(.18,.30,.38),vec3(.72,.66,.54)','mix(vec3(.55,.12,.26),vec3(.90,.72,.66)'],
 // hårmassan under stråna får stråns färg
 ['har.r=0.;}\n else{','har.r=0.;}\n else if(ma==2){vec3 k=texture(uFargK,lp.xz*vec2(1./144.,1./162.)+.5).rgb;k*=k;float st=texture(uNoise,vec2(wp.x*.9+wp.y*.5,wp.z*.9-wp.y*.4)).g;c=k*(.42+.75*st*st+.25*c1.b);ro=.50;h=st*.05*smoothstep(26.,4.,d);har.r*=.55;}\n else{'],
 // hennes hy är ljusare, med rosiga kinder, fräknar, ögonskugga och läppstift
 ['c=mix(c,vec3(.47,.135,.115),l*.85);','if(uKon>.5){c=mix(vec3(.74,.43,.31),vec3(.66,.345,.235),a.r*.9);c=mix(c,vec3(.80,.21,.19),clamp(r*.62+(c1.g-.5)*.16,0.,1.));float og=length(vec2(abs(fp.x)-9.6,(fp.z+4.6)*1.1));c=mix(c,vec3(.50,.20,.52),.55*smoothstep(6.4,3.8,og)*smoothstep(-1.2,-5.,fp.z)*step(15.,fp.y));c=mix(c,vec3(.62,.025,.075),l*.95);}else c=mix(c,vec3(.47,.135,.115),l*.85);'],
 ['float fr=smoothstep(.66,.74,c1.b)*smoothstep(.45,.7,a.g);','float fr=smoothstep(.66,.74,c1.b)*smoothstep(.45,.7,a.g);if(uKon>.5)fr*=smoothstep(12.,4.,length(vec2(max(abs(fp.x)-9.,0.),fp.z-5.)))*1.3;'],
 ['ro=mix(.50,.36,l)','ro=mix(.50,uKon>.5?.17:.36,l)'],['vec3(2.02,1.68,1.26)*df*s','vec3(2.14,1.64,1.30)*df*s']]);
SHD.HVS=`#version 300 es
layout(location=0)in vec2 aV;layout(location=1)in vec3 iP;layout(location=2)in vec3 iN;layout(location=3)in vec2 iZ;layout(location=4)in vec2 iL;
uniform mat4 uVP;uniform vec3 uSp,uVind;uniform float uT,uNar;uniform vec3 uEy2;uniform int uLos;uniform float uOga;out vec3 wp,nn,ta;out float tt;flat out float ze,se,fa,kv,lk;invariant gl_Position;
const float RAD[8]=float[8](.085,.060,.052,.100,.112,.112,.090,.09);const float BOJ[8]=float[8](.42,.16,.20,.34,.40,.40,.24,.4);
void main(){int z=int(iZ.x+.5);ze=iZ.x;se=iZ.y;float kod=floor(iL.y),dar=iL.y-kod;fa=mod(kod,10.);lk=mod(floor(kod*.1),10.)/9.;kv=floor(kod*.01);float L=iL.x,t=aV.x,r=RAD[z]*(.75+.5*se)*(1.+.30*lk);tt=t;
 vec3 n=normalize(iN),P0=iP;if(z==2&&uOga>.001){float o=uOga*uOga;P0.z=mix(iP.z,-13.4-iP.z*.92,o);P0.y+=.35*o;n=normalize(vec3(n.x,n.y+.25*o,n.z*(1.-2.*o)));}vec3 s1=fract(vec3(se*91.7,se*37.3,se*63.1))-.5;vec3 u=normalize(cross(n,abs(n.y)<.9?vec3(0,1,0):vec3(1,0,0))+1e-4),w=cross(n,u);vec3 p,T;
 if(uLos==1){p=P0+n*(t-.5)*L;T=n;}else{
  vec3 fall=vec3(0,-.30,0);if(z==0)fall+=vec3(sign(iP.x)*.25,-.05,.5);
  vec3 bo=(fall+s1*1.05)*BOJ[z];if(z==2)bo=vec3(0,mix(-.22,1.15,lk),0)+s1*.12;
  bo+=uVind*(.2+.8*se)+vec3(sin(uT*1.1+iP.x*.4),0,cos(uT*.9+iP.z*.4))*.045;
  bo+=s1*sin(uT*38.)*dar*1.8;vec3 dp=iP-uSp;dp.y*=.5;float dd=length(dp);bo+=normalize(vec3(dp.x,.0,dp.z)+1e-3)*1.5*smoothstep(1.5,.2,dd);
  float K=t*t*L;p=P0+n*(t*L*(z==2?1.:1.-.26*lk)-.05)+bo*K;T=normalize(n+bo*2.*t);float up=dot(p-P0,n);p+=n*max(0.,.08*t-up);
  if(lk>0.&&z!=2){float va=7.+3.*se,a=t*va+se*40.,ra=lk*(.15+.12*se+.035*min(L,4.))*smoothstep(0.,.3,t);p+=(u*cos(a)+w*sin(a))*ra;T=normalize(T*max(L,.3)+(w*cos(a)-u*sin(a))*ra*va);}}
 vec3 X=normalize(cross(T,u)+1e-5),Y=cross(T,X);float R=r*(1.-.58*t*step(.35,L));if(uLos==0)R*=uNar>0.?smoothstep(.45,1.7,distance(p,uEy2)):1.;if(uLos==1)R=r*.8*smoothstep(.7,2.8,distance(p,uEy2));vec3 o=X*cos(aV.y)+Y*sin(aV.y);wp=p+o*R;nn=o;ta=T;gl_Position=uVP*vec4(wp,1);if(L<.02)gl_Position=vec4(2,2,2,1);}`;
SHD.HFS=`#version 300 es
precision highp float;in vec3 wp,nn,ta;in float tt;flat in float ze,se,fa,kv,lk;out vec4 O;${LJUS}uniform float uSteg;${PAL}
void main(){vec3 T=normalize(ta),n=normalize(nn),v=uEye-wp;float d=length(v);v/=d;int z=int(ze+.5),f=int(fa+.5);float br=fract(se*17.3);
 vec3 c=mix(vec3(.21,.098,.045),vec3(.31,.165,.075),br);if(z==1)c=vec3(.13,.055,.03)*(.7+.6*br);if(z==2)c=vec3(.018,.012,.016);
 vec3 dy=DY[f];if(f==9)dy=regn(wp.x*.013+wp.z*.017+tt*.30);bool gu=f==4||f==8;if(f>0)c=mix(c,dy*(.62+.62*br),z==1||z==2?.85:smoothstep(-.05,.22,tt));
 c*=mix(.78,1.22,tt)*(.85+.3*texture(uNoise,vec2(tt*3.,se*9.)).b);float ao=mix(f>0?.44:.32,1.,smoothstep(0.,.85,tt));if(z<3)ao=mix(.62,1.,tt);
 float s=sk(wp,n),tl=dot(T,SOL),nl=max(dot(n,SOL),0.),df=mix(sqrt(max(0.,1.-tl*tl))*.55,nl,.55);vec3 hv=normalize(SOL+v);float th=dot(T,hv),sp=pow(sqrt(max(0.,1.-th*th)),gu?26.:40.);float tr=pow(max(dot(-v,SOL),0.),3.);
 vec3 L=c*(himmel(n)*ao*1.22+vec3(2.6,2.08,1.62)*df*s)+(c*.8+vec3(f>0?.12:.06))*sp*s*(gu?2.6:1.4)+c*tr*s*1.6;
 // topparna glimmar där verktyget i handen har något att göra
 if(uSteg>0.&&mod(floor(kv/uSteg),2.)>.5){float pu=.5+.5*sin(uT*3.4-d*.45+se*2.);vec3 g=uSteg<1.5?vec3(1.,.78,.30):uSteg<2.5?vec3(.35,.85,1.):vec3(1.,.45,.85);L+=g*smoothstep(.55,1.,tt)*(.22+.62*pu)*smoothstep(30.,5.,d);}
 O=vec4(dis(L,d),1);}`;
// salongen i kvällssol. uScen=1: restaurangen på dejten
SHD.RUM=`#version 300 es
precision highp float;in vec2 v;out vec4 O;uniform mat4 uI;uniform vec3 uEye;uniform float uT,uScen,uAsp;
float bx(vec2 p,vec2 c,vec2 h,float s){vec2 d=abs(p-c)-h;return 1.-smoothstep(-s,s,max(d.x,d.y));}
float ru(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5);}
float hj(vec2 p){p.y+=.25;p.x=abs(p.x);if(p.y+p.x>1.)return sqrt(dot(p-vec2(.25,.75),p-vec2(.25,.75)))-.35355;return sqrt(min(dot(p-vec2(0,1),p-vec2(0,1)),dot(p-.5*max(p.x+p.y,0.),p-.5*max(p.x+p.y,0.))))*sign(p.x-p.y);}
void main(){vec3 c;
 if(uScen>.5){vec2 p=(v-.5)*vec2(uAsp,1);c=mix(vec3(.10,.018,.075),vec3(.32,.075,.12),smoothstep(-.5,.5,-p.y+.2*sin(p.x*2.)));
  for(int l=0;l<3;l++){float k=5.+float(l)*3.5;vec2 q=p*k+vec2(uT*.03*float(l+1),float(l)*3.7),g=floor(q);for(int i=0;i<9;i++){vec2 o=g+vec2(i%3-1,i/3-1);float r=ru(o+float(l)*9.);if(r<.42)continue;vec2 m=o+.5+.45*(vec2(ru(o+1.3),ru(o+7.1))-.5)*1.6;float s=.16+.24*ru(o+3.3),e=length(q-m);vec3 f=mix(vec3(1.,.55,.18),vec3(1.,.25,.45),ru(o+5.));c+=f*(smoothstep(s,s-.05,e)*.16+smoothstep(s,s-.03,e)*smoothstep(s-.09,s,e)*.12)*(.6+.4*sin(uT*(.6+r)+r*30.));}}
  float x=p.x*1.6;for(int i=0;i<2;i++){float y=.40-.07*float(i)-.10*(1.-cos(x*(2.1+float(i))+float(i)*2.));float e=abs(p.y-y);c*=1.-.6*smoothstep(.003,.0,e);vec2 b=vec2((fract(p.x*9.)-.5)/9.,p.y-y+.012);c+=vec3(1.6,1.0,.45)*(smoothstep(.013,.006,length(b))*2.+.012/(length(b)*18.+.12)*.5);}O=vec4(c,1);return;}
 vec4 q=uI*vec4(v*2.-1.,1,1);vec3 d=normalize(q.xyz/q.w-uEye),lo=vec3(-300,-100,-190),hi=vec3(360,270,470);vec3 t3=max((lo-uEye)/d,(hi-uEye)/d);float t=min(t3.x,min(t3.y,t3.z));vec3 p=uEye+d*t;
 float ju=.62+.42*smoothstep(-90.,200.,p.y);float sx=t==t3.x?p.z:p.x;vec3 tap=mix(vec3(.80,.36,.42),vec3(.90,.52,.52),smoothstep(-.12,.12,sin(sx*.13)));tap=mix(tap,vec3(.86,.78,.70),smoothstep(-18.,-24.,p.y));tap*=1.-.5*bx(vec2(0,p.y),vec2(0,-20),vec2(9,2.),2.);
 if(t==t3.y){if(d.y>0.)c=vec3(.86,.70,.64)+vec3(.5,.3,.16)*smoothstep(130.,20.,length(p.xz-vec2(20,120)))*.8;else{vec2 g=floor(p.xz/46.);c=mix(vec3(.66,.44,.40),vec3(.86,.76,.70),mod(g.x+g.y,2.));}}
 else if(t==t3.x&&d.x>0.){vec2 w=vec2(p.z,p.y);c=tap*ju;vec2 a=(w-vec2(120,96))/vec2(98,92);float bo=max(max(abs(a.x)-1.,-1.-a.y),length(vec2(a.x,max(a.y-.1,0.)*1.12))-1.);c=mix(c,vec3(.95,.88,.78),smoothstep(.10,.07,bo));
  vec3 ut=mix(vec3(2.3,1.05,.42),vec3(.55,.34,.90),smoothstep(50.,185.,p.y));ut+=vec3(1.9,1.2,.45)*smoothstep(26.,20.,length(w-vec2(150,84)))+vec3(.9,.42,.12)*smoothstep(95.,10.,length(w-vec2(150,84)));float be=62.+20.*sin(p.z*.034)+9.*sin(p.z*.083+1.);ut=mix(ut,vec3(.42,.20,.48),smoothstep(be+1.5,be-1.5,p.y));be=44.+11.*sin(p.z*.05+2.);ut=mix(ut,vec3(.22,.11,.30),smoothstep(be+1.,be-1.,p.y));
  float sp=max(bx(w,vec2(120,96),vec2(2.4,95),1.),max(bx(w,vec2(120,60),vec2(98,2.),1.),bx(w,vec2(120,108),vec2(98,2.),1.)));c=mix(c,mix(ut*1.35,vec3(.95,.88,.78),sp),smoothstep(.0,-.02,bo));
  float g=bx(w,vec2(4,100),vec2(30,112),7.)+bx(w,vec2(236,100),vec2(30,112),7.);c=mix(c,vec3(.10,.42,.46)*(.7+.45*sin(p.z*.5+sin(p.y*.02)*2.)),min(g,1.));}
 else if(t==t3.x){vec2 w=vec2(p.z,p.y);c=tap*ju;vec2 m=w-vec2(70,76);float r=length(m);vec3 sp=mix(vec3(.62,.50,.60),vec3(1.05,.78,.66),smoothstep(-60.,70.,m.y+m.x*.5));c=mix(c,sp,smoothstep(74.,72.,r));c=mix(c,vec3(.80,.56,.20)*(1.+.3*sin(atan(m.y,m.x)*3.)),smoothstep(4.5,3.5,abs(r-76.)));float an=atan(m.y,m.x)/6.2832*18.;vec2 b=vec2((fract(an)-.5)*6.2832*88./18.,r-88.);c+=vec3(2.1,1.5,.8)*smoothstep(6.5,4.,length(b))+vec3(.9,.5,.22)*exp(-length(b)*.09)*.7;
  for(int i=0;i<2;i++){float y=40.+62.*float(i);c=mix(c,vec3(.93,.84,.74),bx(w,vec2(262,y),vec2(74,3.),1.5));float fx=floor((p.z-190.)/15.),h=16.+18.*ru(vec2(fx,i));vec3 f=.5+.45*cos(6.28*(ru(vec2(fx,i+3))*.6+vec3(.92,.35,.15)));c=mix(c,f,bx(vec2(mod(p.z-190.,15.),p.y),vec2(7.5,y+3.+h*.5),vec2(4.6,h*.5),1.2)*step(190.,p.z)*step(p.z,334.));}}
 else if(d.z>0.){vec2 w=p.xy;c=tap*ju;float h=hj(vec2(w.x+20.,w.y-96.)/78.)*78.;c+=vec3(2.6,.50,1.1)*smoothstep(4.2,2.2,abs(h))+vec3(1.1,.16,.42)*exp(-abs(h)*.045)*.8;float f=bx(w,vec2(200,26),vec2(54,146),3.);c=mix(c,vec3(.93,.84,.76),f);c=mix(c,vec3(.78,.56,.2),bx(w,vec2(160,20),vec2(4,4),1.5));}
 else c=tap*ju*.9;
 O=vec4(c*.95,1);}`;
SHD.SLUT=byt(SLUT,[['c=mix(vec3(l),c,1.12);','c=mix(vec3(l),c,1.20)*vec3(1.025,.985,1.01);']]);
// mindre dis på långt håll, så att färgerna håller även uppifrån och på dejten
SHD.PFS=PFS;for(const k of['TFS','HFS','PFS'])SHD[k]=byt(SHD[k],[['.0013','.0003']]);
// ---------- kartan: orange = inget gjort, gul = en bit kvar, grön = klart ----------
SHD.KHV=`#version 300 es
layout(location=0)in vec2 aV;layout(location=1)in vec3 iP;layout(location=2)in vec3 iN;layout(location=3)in vec2 iZ;layout(location=4)in vec2 iL;
uniform mat4 uVP;uniform float uKort[7];uniform vec3 uF[7],uKlippt;uniform vec2 uOra;out vec3 nn,cc;const int BE[8]=int[8](${[...R2.BEHOV,0].join(',')});
void main(){int z=int(iZ.x+.5);float se=iZ.y,t=aV.x;int kv=int(floor(iL.y)*.01);bool kl=kv==0;vec3 n=normalize(iN),u=normalize(cross(n,abs(n.y)<.9?vec3(0,1,0):vec3(1,0,0))+1e-4),w=cross(n,u);
 vec3 s1=fract(vec3(se*91.7,se*37.3,se*63.1))-.5;float L=z<3?iL.x*1.1:1.3,r=z==2?.30:z==1?.34:.52;vec3 p=iP+n*t*L+s1*.5*t*t*L,o=u*cos(aV.y)+w*sin(aV.y);nn=normalize(o+n*(.5+t)+vec3(0,.7,0));p+=o*r*(1.-.6*t);
 cc=(kl?uKlippt:kv==BE[z]?vec3(.97,.50,.16):vec3(1.,.80,.20))*(.74+.42*fract(se*17.3))*mix(.66,1.1,t);gl_Position=uVP*vec4(p,1);}`;
SHD.KTF=byt(KTF_(),[['c=mix(c,vec3(.45,.22,.18)','if(ma==2)c=vec3(.42,.24,.13);c=mix(c,vec3(.45,.22,.18)'],['vec3(.84,.43,.40)','vec3(.88,.20,.30)']]);
function KTF_(){return`#version 300 es
precision highp float;precision highp int;in vec3 nn,wp;in vec4 co;flat in int ma;out vec4 O;
void main(){if(ma==1)discard;vec3 n=normalize(nn);vec3 c=mix(vec3(.96,.75,.61),vec3(.84,.43,.40),co.z*.9);c=mix(c,vec3(.45,.22,.18),smoothstep(.34,.10,co.x)*.6);
 float l=max(dot(n,vec3(${SOL.map(v=>v.toFixed(3))})),0.);O=vec4(c*(.42+.30*co.x+.42*l),1);}`}
// ---------- motorn: färgkartan, och jätten som gäst på dejten ----------
const scen0=Motor.prototype.scen,varld0=Motor.prototype.varld,rita0=Motor.prototype.rita;
Motor.prototype.varld=function(b,W){varld0.call(this,b,W);const gl=this.gl;for(const P of[this.pT,this.pTd]){gl.useProgram(P.p);gl.uniformMatrix4fv(P.u.uMod,false,M4.I());if(P.u.uKon)gl.uniform1f(P.u.uKon,1)}if(!this.fkT){this.fkT=this.bild(()=>gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,96,108,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(96*108*4)),false,true);gl.useProgram(this.pT.p);gl.uniform1i(this.pT.u.uFargK,5)}};
Motor.prototype.fargKarta=function(d){const gl=this.gl;gl.activeTexture(gl.TEXTURE0+5);gl.bindTexture(gl.TEXTURE_2D,this.fkT);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,96,108,gl.RGBA,gl.UNSIGNED_BYTE,d);gl.activeTexture(gl.TEXTURE0)};
Motor.prototype.gast=function(b,W){const her={va:this.tVA,n:this.tN,s:this.tS};varld0.call(this,b,W);this.han={va:this.tVA,n:this.tN,s:this.tS};this.tVA=her.va;this.tN=her.n;this.tS=her.s};
Motor.prototype.scen=function(s,VP,djup,mitt,rad,plan){const gl=this.gl,P=djup?this.pTd:this.pT;gl.activeTexture(gl.TEXTURE0+5);gl.bindTexture(gl.TEXTURE_2D,this.fkT);gl.activeTexture(gl.TEXTURE0);for(const H of[this.pH,this.pHd]){gl.useProgram(H.p);gl.uniform1f(H.u.uOga,s.oga||0)}if(!djup){gl.useProgram(this.pH.p);gl.uniform1f(this.pH.u.uSteg,s.steg??this.steg??0);}gl.useProgram(P.p);gl.uniform1f(P.u.uUtan,s.dejt?1:0);
 scen0.call(this,s,VP,djup,mitt,rad,plan);const H=this.han;if(!s.dejt||!H)return;gl.useProgram(P.p);gl.uniformMatrix4fv(P.u.uMod,false,s.dejt);gl.uniform1f(P.u.uS,H.s);if(!djup){gl.uniform1f(P.u.uKon,0);gl.uniform1f(P.u.uOga,s.hoga??1)}gl.enable(gl.CULL_FACE);gl.bindVertexArray(H.va);gl.drawElements(gl.TRIANGLES,H.n,gl.UNSIGNED_INT,0);gl.disable(gl.CULL_FACE);gl.uniformMatrix4fv(P.u.uMod,false,M4.I());if(!djup)gl.uniform1f(P.u.uKon,1)};
Motor.prototype.rita=function(s){const gl=this.gl;gl.useProgram(this.pR.p);gl.uniform1f(this.pR.u.uScen,s.dejt?1:0);gl.uniform1f(this.pR.u.uAsp,this.cv.clientWidth/Math.max(1,this.cv.clientHeight));rita0.call(this,s)}}
