// KLASSFOTO: motorn. Ett foto tas i hög kvalitet och projiceras sedan tillbaka på världen: man ser bara det som kameran såg.
'use strict';
const V={add:(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul:(a,s)=>[a[0]*s,a[1]*s,a[2]*s],dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],len:a=>Math.hypot(a[0],a[1],a[2]),norm:a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return[a[0]/l,a[1]/l,a[2]/l]},cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]};
const M4={
 I:()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]),
 mul(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o},
 persp(f,as,n,fr){const t=1/Math.tan(f/2),o=new Float32Array(16);o[0]=t/as;o[5]=t;o[10]=(fr+n)/(n-fr);o[11]=-1;o[14]=2*fr*n/(n-fr);return o},
 look(e,d,up){const z=V.mul(V.norm(d),-1),x=V.norm(V.cross(up,z)),y=V.cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-V.dot(x,e),-V.dot(y,e),-V.dot(z,e),1])},
 T:p=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,p[0],p[1],p[2],1]),
 euler(x,y,z){const a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),e=Math.cos(z),f=Math.sin(z);return new Float32Array([c*e+d*b*f,a*f,-d*e+c*b*f,0,-c*f+d*b*e,a*e,d*f+c*b*e,0,d*a,-b,c*a,0,0,0,0,1])},
 trs(p,yaw=0,s=1,pitch=0,roll=0){return M4.mul(M4.T(p),M4.mul(M4.euler(pitch,yaw,roll),new Float32Array([s,0,0,0,0,s,0,0,0,0,s,0,0,0,0,1])))},
 proj(m,p){const w=m[3]*p[0]+m[7]*p[1]+m[11]*p[2]+m[15];return[(m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12])/w,(m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13])/w,w]}
};
const VSS=`#version 300 es
layout(location=0)in vec3 aP;layout(location=1)in vec4 aN;layout(location=2)in vec2 aMV;layout(location=3)in vec2 aU;layout(location=4)in uvec4 aBI;layout(location=5)in vec4 aBW;
uniform mat4 uVP,uM;uniform float uS;uniform int uKind;uniform mat4 uB[20];invariant gl_Position;
out vec3 wp,op,nn;out vec2 uv;out float ao,var;flat out int mat;
void main(){vec3 p=aP*uS;op=p;vec3 n=aN.xyz;mat=int(aMV.x+.5);var=aMV.y/255.;
 if(uKind==4){mat4 b=uB[aBI.x]*aBW.x+uB[aBI.y]*aBW.y+uB[aBI.z]*aBW.z+uB[aBI.w]*aBW.w;p=(b*vec4(p,1)).xyz;n=mat3(b)*n;}
 vec4 w=uM*vec4(p,1);wp=w.xyz;nn=mat3(uM)*n;ao=aN.w;uv=aU;gl_Position=uVP*w;}`;
const DFSS=`#version 300 es
precision highp float;in vec3 wp;flat in int mat;out vec4 O;void main(){O=vec4(1);}`;
// Fotot: en stark blixt bredvid objektivet, hårda skuggor med mjuk kant, lite studsljus. Allt ligger i materialen.
const FSS=`#version 300 es
precision highp float;precision highp int;in vec3 wp,op,nn;in vec2 uv;in float ao,var;flat in int mat;out vec4 O;
uniform int uKind;uniform sampler2D uNoise,uLM,uAtlas;uniform highp sampler2DShadow uShadow;uniform mat4 uSM;uniform vec3 uEye,uFP;uniform float uHasLM,uBlixt,uOga,uSudd,uSpeg;uniform vec4 uTon;
vec4 N(vec2 p){return texture(uNoise,p);}
float shad(vec3 p){vec4 q=uSM*vec4(p,1);vec3 c=q.xyz/q.w*.5+.5;if(q.w<=0.||any(greaterThan(abs(c.xy-.5),vec2(.499))))return .35;return texture(uShadow,vec3(c.xy,c.z-.00006));}
void main(){vec3 n=normalize(nn),vd=uEye-wp;float dist=length(vd);vd/=dist;if(dot(n,vd)<0.)n=-n;
 bool dyn=uKind==4;vec3 P=dyn?op:wp;vec3 an=abs(dyn?normalize(nn):n);vec2 q=an.y>.6?P.xz:(an.x>an.z?P.zy:P.xy);if(dyn)q=vec2(P.x+P.z*.7,P.y);
 vec4 n1=N(q*.31),n2=N(q*1.7+.3),n3=N(q*7.3);float big=n1.r,med=n2.g,fine=n3.b;float A=uKind==0&&uHasLM>.5?texture(uLM,uv).r:ao;A*=A;
 vec3 c=vec3(.4);float ro=.75,sp=.04,h=0.;vec3 em=vec3(0);float sss=0.;
#include MATERIAL
 vec3 dx=dFdx(wp),dy=dFdy(wp),r1=cross(dy,n),r2=cross(n,dx);float dt=dot(dx,r1);float fade=clamp(1.7-dist*.13,0.,1.);n=normalize(abs(dt)*n-sign(dt)*(dFdx(h)*r1+dFdy(h)*r2)*fade+1e-9);
 vec3 l=uFP-wp;float ld=length(l);l/=ld;float s=shad(wp+n*(.006+.003*ld));float nl=dot(n,l),df=mix(max(nl,0.),max((nl+.45)/1.45,0.),sss);
 vec3 hv=normalize(l+vd);float a=ro*ro;a*=a;float nh=max(dot(n,hv),0.),dn=nh*nh*(a-1.)+1.,D=a/(3.14*dn*dn+1e-5);float F=sp+(1.-sp)*pow(1.-max(dot(hv,vd),0.),5.);
 float fall=uBlixt/(ld*ld*.55+.55);                       // blixten räcker några meter, sedan äter mörkret
 vec3 lit=vec3(1.,.965,.90)*fall*s*(c*df*mix(.35,1.,A)*4.2+min(D*F*.35,3.)*max(nl,0.))+c*A*(.085*uBlixt/(1.+ld*.22+ld*ld*.018))*vec3(1.,.95,.88);
 lit+=em*uBlixt/(1.+ld*.05);O=vec4(lit,1);}`;
// Mörkret: varje punkt i världen slås upp i de senaste fotona.
const VFS=`#version 300 es
precision highp float;precision highp int;in vec3 wp,op,nn;in vec2 uv;in float ao,var;flat in int mat;out vec4 O;
uniform sampler2D uF0,uF1,uNoise;uniform highp sampler2D uD0,uD1;uniform mat4 uP0,uP1;uniform vec4 uL0,uL1;uniform vec3 uEye;uniform float uT,uNara;uniform int uKind;
float lin(float z){return 2.*40.*.05/(40.05-(z*2.-1.)*39.95);}
vec4 slag(mat4 P,sampler2D F,highp sampler2D D,vec4 L){if(L.x<=0.)return vec4(0);vec4 q=P*vec4(wp,1);if(q.w<=.05)return vec4(0);vec2 c=q.xy/q.w*.5+.5;vec2 e=min(c,1.-c);if(min(e.x,e.y)<=0.)return vec4(0);
 vec2 px=1./vec2(textureSize(D,0));float d=9.;for(int i=0;i<4;i++){vec2 o=vec2(i&1,i>>1)*1.4-.7;d=min(d,abs(lin(texture(D,c+o*px).r)-q.w));}
 float k=1.-smoothstep(.022+.010*q.w,.035+.016*q.w,d);k*=smoothstep(0.,.05,min(e.x,e.y));vec3 b=texture(F,c).rgb;return vec4(b*b,k);}
void main(){vec4 a=slag(uP0,uF0,uD0,uL0),b=slag(uP1,uF1,uD1,uL1);float l=dot(a.rgb,vec3(.3,.6,.1));
 // efterbilden: klar, sedan blodröd och kornig, sist ett spöke av sig själv
 vec3 A=mix(vec3(l)*vec3(1.15,.20,.10),a.rgb,uL0.y)*uL0.x*a.a;float lb=dot(b.rgb,vec3(.3,.6,.1));vec3 B=lb*vec3(.30,.40,.62)*uL1.x*b.a;
 float g=texture(uNoise,gl_FragCoord.xy/256.+fract(uT*vec2(7.1,5.3))).b;A*=mix(1.,.35+1.3*g,1.-uL0.y);vec3 c=A+B*(1.-min(1.,uL0.x*a.a*1.5));
 float d=distance(wp,uEye);c+=vec3(.0085,.0095,.0125)*uNara*exp(-d*.95)*(uKind==4?0.:1.)*(.5+g);
#include GLIM
 O=vec4(c,1);}`;
const QVS=`#version 300 es
out vec2 v;void main(){v=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);gl_Position=vec4(v*2.-1.,0,1);}`;
const FRAMK=`#version 300 es
precision highp float;in vec2 v;out vec4 O;uniform sampler2D uC,uNoise;uniform float uT,uAsp;
void main(){vec2 p=v-.5;float r=dot(p,p);vec3 c=vec3(texture(uC,v+p*r*.006).r,texture(uC,v).g,texture(uC,v-p*r*.006).b);
 vec3 bl=textureLod(uC,v,4.).rgb*.45+textureLod(uC,v,5.5).rgb*.35+textureLod(uC,v,7.).rgb*.2;c+=max(bl-.10,0.)*vec3(.34,.16,.09);      // halation: rött läckage runt högdagrarna
 c*=1.-r*1.05;c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(.4545));
 c=mix(c,c*c*(3.-2.*c),.35);c=c*vec3(1.03,1.,.90)+vec3(.012,.012,.022)*(1.-c);float l=dot(c,vec3(.3,.6,.1));c=mix(vec3(l),c,.86);  // urblekt färgfilm från 70-talet
 float g=texture(uNoise,v*vec2(uAsp,1.)*5.3+uT).b+texture(uNoise,v*vec2(uAsp,1.)*9.1-uT).g-1.;c+=g*.075*(1.-.6*l);O=vec4(clamp(c,0.,1.),1);}`;
const SLUT=`#version 300 es
precision highp float;in vec2 v;out vec4 O;uniform sampler2D uC,uNoise;uniform float uT,uBlink,uRadd,uSvart,uFoto,uAsp;uniform vec3 uKant;
float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 p=v-.5;float r=dot(p,p);vec2 u=v+uRadd*.0018*vec2(sin(v.y*19.+uT*8.),cos(v.x*15.+uT*6.));vec3 c=texture(uC,u).rgb;if(uFoto<.5){c=pow(clamp(c,0.,1.),vec3(.5));}
 c*=1.-smoothstep(.16,.62,r*(1.+uRadd*.8))*.85;c+=uKant*smoothstep(.12,.45,r);c+=(hs(gl_FragCoord.xy+fract(uT*1.7)*133.)-.5)*(.030+.03*uRadd)*(1.-uFoto*.6);c=mix(c,vec3(1.,.985,.95),uBlink);O=vec4(c*(1.-uSvart),1);}`;
const KOPIA=`#version 300 es
precision highp float;in vec2 v;out vec4 O;uniform sampler2D uC;uniform float uK;void main(){O=vec4(texture(uC,vec2(v.x,v.y)).rgb*uK,1);}`;

class Motor{
 constructor(cv,mat){this.cv=cv;const gl=this.gl=cv.getContext('webgl2',{antialias:false,alpha:false,preserveDrawingBuffer:!!window.TITT,powerPreference:'high-performance'});if(!gl)throw Error('Webbläsaren saknar WebGL2');this.hdr=!!gl.getExtension('EXT_color_buffer_float');gl.getExtension('EXT_float_blend');this.mesh={};this.kval=1;
  const pr=(vs,fs)=>{fs=fs.replace('#include MATERIAL',mat.foto).replace('#include GLIM',mat.glim);const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);if(!gl.getShaderParameter(h,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(h));gl.attachShader(p,h)}gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));const u={},n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);for(let i=0;i<n;i++){const a=gl.getActiveUniform(p,i);u[a.name.replace('[0]','')]=gl.getUniformLocation(p,a.name)}return{p,u}};
  this.djup=pr(VSS,DFSS);this.fotoP=pr(VSS,FSS);this.syn=pr(VSS,VFS);this.framk=pr(QVS,FRAMK);this.slut=pr(QVS,SLUT);this.kopia=pr(QVS,KOPIA);this.tom=gl.createVertexArray();gl.vertexAttribI4ui(4,0,0,0,0);gl.vertexAttrib4f(5,1,0,0,0);
  this.brus();this.sten=this.dt(2048,2048,true);this.sFB=this.fb(null,this.sten);
  this.FW=1600;this.FH=1000;const F=()=>{const c=this.ct(this.FW,this.FH,gl.RGBA8,true),d=this.dt(this.FW,this.FH);return{c,d,fb:this.fb(c,d),cfb:this.fb(c),pm:M4.I()}};this.foton=[F(),F()];
  const hf=this.hdr?gl.RGBA16F:gl.RGBA8;this.ack=this.ct(this.FW,this.FH,hf,true);this.ackFB=this.fb(this.ack);this.ett=this.ct(this.FW,this.FH,hf,false);this.ettFB=this.fb(this.ett,this.foton[0].d);
  this.tum=this.ct(320,200,gl.RGBA8,false);this.tumFB=this.fb(this.tum);this.lm=this.ct(1,1,gl.RGBA8,false);this.atlas=this.ct(1,1,gl.RGBA8,false);this.hasLM=0;this.nr=0;this.liv=[0,0]}
 ct(w,h,f,mip){const gl=this.gl,t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,mip?Math.floor(Math.log2(Math.max(w,h)))+1:1,f,w,h);this.par(mip?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR,gl.LINEAR,gl.CLAMP_TO_EDGE);return t}
 par(a,b,w){const gl=this.gl;gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,a);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,b);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,w);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,w)}
 dt(w,h,cmp){const gl=this.gl,t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,w,h);const f=cmp?gl.LINEAR:gl.NEAREST;this.par(f,f,gl.CLAMP_TO_EDGE);if(cmp){gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL)}return t}
 fb(c,d){const gl=this.gl,f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);if(c)gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,c,0);else gl.drawBuffers([gl.NONE]);if(d)gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,d,0);return f}
 brus(){const S=256,gl=this.gl,d=new Uint8Array(S*S*4);let s=7;const rn=()=>(s=(s*16807)%2147483647)/2147483647;for(let ch=0;ch<4;ch++){const o=new Float32Array(S*S);let am=1,mn=9,mx=-9;for(let f=[4,5,8,6][ch];f<=128;f*=2){const g=new Float32Array(f*f).map(rn);for(let y=0;y<S;y++)for(let x=0;x<S;x++){const X=x*f/S,Y=y*f/S,i=X|0,j=Y|0;let a=X-i,b=Y-j;a=a*a*(3-2*a);b=b*b*(3-2*b);const i1=(i+1)%f,j1=(j+1)%f;o[y*S+x]+=am*((g[j*f+i]*(1-a)+g[j*f+i1]*a)*(1-b)+(g[j1*f+i]*(1-a)+g[j1*f+i1]*a)*b)}am*=.52}for(const v of o){mn=Math.min(mn,v);mx=Math.max(mx,v)}for(let i=0;i<S*S;i++)d[i*4+ch]=255*(o[i]-mn)/(mx-mn)}
  this.nTex=this.bild(()=>gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,S,S,0,gl.RGBA,gl.UNSIGNED_BYTE,d),true)}
 bild(up,rep){const gl=this.gl,t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);up();gl.generateMipmap(gl.TEXTURE_2D);this.par(gl.LINEAR_MIPMAP_LINEAR,gl.LINEAR,rep?gl.REPEAT:gl.CLAMP_TO_EDGE);const e=gl.getExtension('EXT_texture_filter_anisotropic');if(e)gl.texParameterf(gl.TEXTURE_2D,e.TEXTURE_MAX_ANISOTROPY_EXT,8);return t}
 // d:{p,n,m,r,ao,uv,ix,bi,bw} vanliga listor (prototypen och skyltar)
 add(namn,d){const gl=this.gl,N=d.p.length/3,va=gl.createVertexArray();gl.bindVertexArray(va);const at=(l,n,a,int)=>{gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,a,gl.STATIC_DRAW);gl.enableVertexAttribArray(l);int?gl.vertexAttribIPointer(l,n,gl.UNSIGNED_BYTE,0,0):gl.vertexAttribPointer(l,n,gl.FLOAT,false,0,0)};
  const nn=new Float32Array(N*4),mv=new Float32Array(N*2);for(let i=0;i<N;i++){nn.set([d.n[i*3],d.n[i*3+1],d.n[i*3+2],d.ao?d.ao[i]:1],i*4);mv.set([d.m[i],d.r?d.r[i]:128],i*2)}at(0,3,new Float32Array(d.p));at(1,4,nn);at(2,2,mv);at(3,2,new Float32Array(d.uv||N*2));if(d.bi&&d.bi.length){at(4,4,new Uint8Array(d.bi),true);at(5,4,new Float32Array(d.bw))}
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(d.ix),gl.STATIC_DRAW);gl.bindVertexArray(null);this.mesh[namn]={va,c:d.ix.length,t:gl.UNSIGNED_INT,s:1}}
 // färdiga modeller från Blender
 async ladda(MO){const gl=this.gl,un=s=>{const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a},bin=un(MO.bin).buffer;for(const k in MO.meta){const m=MO.meta[k],S=m.k?24:16,va=gl.createVertexArray();gl.bindVertexArray(va);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Uint8Array(bin,m.v,m.n*S),gl.STATIC_DRAW);for(const[l,n,t,nm,o]of[[0,3,gl.SHORT,false,0],[2,2,gl.UNSIGNED_BYTE,false,6],[1,4,gl.BYTE,true,8],[3,2,gl.UNSIGNED_SHORT,true,12]]){gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,n,t,nm,S,o)}
   if(m.k){gl.enableVertexAttribArray(4);gl.vertexAttribIPointer(4,4,gl.UNSIGNED_BYTE,S,16);gl.enableVertexAttribArray(5);gl.vertexAttribPointer(5,4,gl.UNSIGNED_BYTE,true,S,20)}const ix=m.b?new Uint32Array(bin,m.i,m.c):new Uint16Array(bin,m.i,m.c);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,ix,gl.STATIC_DRAW);this.mesh[k]={va,c:m.c,t:m.b?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,s:m.s}}
  gl.bindVertexArray(null);if(MO.lm){const d=un(MO.lm),b=await createImageBitmap(new Blob([d],{type:'image/png'}),{colorSpaceConversion:'none',premultiplyAlpha:'none'});this.lm=this.bild(()=>gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,b));this.hasLM=1}MO.bin=MO.lm=null}
 skyltar(cv){const gl=this.gl;this.atlas=this.bild(()=>gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,cv))}
 bind(P,L){const gl=this.gl;L.forEach(([n,t],i)=>{if(P.u[n]){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniform1i(P.u[n],i)}})}
 // saker: [{m:meshnamn,mat,bones,ton:[r,g,b,sudd],oga}]
 scen(P,VP,saker,i=0){const gl=this.gl,u=P.u;gl.uniformMatrix4fv(u.uVP,false,VP);const I=M4.I();for(const s of saker){const m=this.mesh[s.m];if(!m)continue;const k=s.bones?4:s.kind??0;gl.uniform1i(u.uKind,k);gl.uniformMatrix4fv(u.uM,false,s.mat||I);gl.uniform1f(u.uS,m.s);if(s.bones)gl.uniformMatrix4fv(u.uB,false,s.var&&i>=0?s.var[i%s.var.length]:s.bones);if(u.uTon)gl.uniform4fv(u.uTon,s.ton||[1,1,1,0]);if(u.uOga)gl.uniform1f(u.uOga,s.oga||0);gl.bindVertexArray(m.va);gl.drawElements(gl.TRIANGLES,m.c,m.t,0)}}
 kvad(){const gl=this.gl;gl.bindVertexArray(this.tom);gl.drawArrays(gl.TRIANGLES,0,3)}
 // tar ett foto: k={p,d,up,fov}. Flera delexponeringar ger mjuka skuggor och släta kanter.
 foto(k,saker,opt={}){const gl=this.gl,n=opt.n||[6,10,16][this.kval],W=this.FW,H=this.FH;this.nr^=1;const F=this.foton[this.nr];F.t=Math.random();const up=k.up||[0,1,0],d=V.norm(k.d),x=V.norm(V.cross(d,up)),y=V.cross(x,d),VM=M4.look(k.p,d,up),PM=M4.persp(k.fov,W/H,.05,40);F.pm=M4.mul(PM,VM);
  gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.clearColor(0,0,0,1);
  gl.bindFramebuffer(gl.FRAMEBUFFER,this.ackFB);gl.clear(gl.COLOR_BUFFER_BIT);
  for(let i=0;i<n;i++){const g=i*2.39996,r=Math.sqrt((i+.5)/n)*.034,fp=V.add(k.p,V.add(V.mul(x,.17+Math.cos(g)*r),V.mul(y,.13+Math.sin(g)*r)));const sm=M4.mul(M4.persp(Math.min(2.4,k.fov*1.55),1,.09,26),M4.look(fp,d,up));
   gl.bindFramebuffer(gl.FRAMEBUFFER,this.sFB);gl.viewport(0,0,2048,2048);gl.clear(gl.DEPTH_BUFFER_BIT);gl.useProgram(this.djup.p);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.6,3);this.scen(this.djup,sm,saker,i);gl.disable(gl.POLYGON_OFFSET_FILL);
   gl.bindFramebuffer(gl.FRAMEBUFFER,this.ettFB);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,F.d,0);gl.viewport(0,0,W,H);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);const J=PM.slice();if(i<n-1){J[8]+=((i*.618)%1-.5)*2/W;J[9]+=((i*.382+.3)%1-.5)*2/H}
   const P=this.fotoP,u=P.u;gl.useProgram(P.p);this.bind(P,[['uNoise',this.nTex],['uLM',this.lm],['uShadow',this.sten],['uAtlas',this.atlas]]);gl.uniformMatrix4fv(u.uSM,false,sm);gl.uniform3fv(u.uEye,k.p);gl.uniform3fv(u.uFP,fp);gl.uniform1f(u.uHasLM,this.hasLM);gl.uniform1f(u.uBlixt,opt.blixt||1);this.scen(P,M4.mul(J,VM),saker,i);
   gl.bindFramebuffer(gl.FRAMEBUFFER,this.ackFB);gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);gl.useProgram(this.kopia.p);this.bind(this.kopia,[['uC',this.ett]]);gl.uniform1f(this.kopia.u.uK,1/n);this.kvad();gl.disable(gl.BLEND);gl.enable(gl.DEPTH_TEST)}
  gl.disable(gl.DEPTH_TEST);gl.bindTexture(gl.TEXTURE_2D,this.ack);gl.generateMipmap(gl.TEXTURE_2D);gl.bindFramebuffer(gl.FRAMEBUFFER,F.cfb);gl.useProgram(this.framk.p);this.bind(this.framk,[['uC',this.ack],['uNoise',this.nTex]]);gl.uniform1f(this.framk.u.uT,F.t);gl.uniform1f(this.framk.u.uAsp,W/H);this.kvad();gl.bindTexture(gl.TEXTURE_2D,F.c);gl.generateMipmap(gl.TEXTURE_2D);return F}
 // liten kopia av senaste fotot till kontaktkartan
 miniatyr(){const gl=this.gl,b=new Uint8Array(320*200*4);gl.bindFramebuffer(gl.FRAMEBUFFER,this.tumFB);gl.viewport(0,0,320,200);gl.disable(gl.DEPTH_TEST);gl.useProgram(this.kopia.p);this.bind(this.kopia,[['uC',this.foton[this.nr].c]]);gl.uniform1f(this.kopia.u.uK,1);this.kvad();gl.readPixels(0,0,320,200,gl.RGBA,gl.UNSIGNED_BYTE,b);const c=document.createElement('canvas');c.width=320;c.height=200;const im=new ImageData(320,200);for(let y=0;y<200;y++)im.data.set(b.subarray((199-y)*1280,(200-y)*1280),y*1280);c.getContext('2d').putImageData(im,0,0);return c}
 storlek(){const gl=this.gl,cv=this.cv,k=Math.min(devicePixelRatio||1,1.5)*[.7,1,1][this.kval],W=Math.max(320,Math.min(1920,Math.round(cv.clientWidth*k))),H=Math.max(200,Math.round(W*cv.clientHeight/Math.max(1,cv.clientWidth)));if(W===this.W&&H===this.H)return;this.W=cv.width=W;this.H=cv.height=H;if(this.vT){gl.deleteTexture(this.vT);gl.deleteTexture(this.vD);gl.deleteFramebuffer(this.vFB)}this.vT=this.ct(W,H,this.hdr?gl.RGBA16F:gl.RGBA8,false);this.vD=this.dt(W,H);this.vFB=this.fb(this.vT,this.vD)}
 // s: {p,d,fov,liv:[styrka,färg],gam:styrka,t,nara,blink,radd,svart,kant,helfoto}
 rita(s,saker){const gl=this.gl;this.storlek();const F=this.foton[this.nr],G=this.foton[this.nr^1];let kalla=F.c;
  if(!s.helfoto){const VP=M4.mul(M4.persp(s.fov,this.W/this.H,.05,40),M4.look(s.p,s.d,s.up||[0,1,0]));gl.bindFramebuffer(gl.FRAMEBUFFER,this.vFB);gl.viewport(0,0,this.W,this.H);gl.enable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);const P=this.syn,u=P.u;gl.useProgram(P.p);this.bind(P,[['uF0',F.c],['uD0',F.d],['uF1',G.c],['uD1',G.d],['uNoise',this.nTex]]);gl.uniformMatrix4fv(u.uP0,false,F.pm);gl.uniformMatrix4fv(u.uP1,false,G.pm);gl.uniform4fv(u.uL0,[s.liv[0],s.liv[1],0,0]);gl.uniform4fv(u.uL1,[s.gam,0,0,0]);gl.uniform3fv(u.uEye,s.p);gl.uniform1f(u.uT,s.t);gl.uniform1f(u.uNara,s.nara);this.scen(P,VP,saker,-1);kalla=this.vT}
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.W,this.H);gl.disable(gl.DEPTH_TEST);gl.useProgram(this.slut.p);this.bind(this.slut,[['uC',kalla],['uNoise',this.nTex]]);const q=this.slut.u;for(const[k,v]of[['uT',s.t],['uBlink',s.blink],['uRadd',s.radd],['uSvart',s.svart],['uFoto',s.helfoto?1:0],['uAsp',this.W/this.H]])gl.uniform1f(q[k],v);gl.uniform3fv(q.uKant,s.kant||[0,0,0]);this.kvad()}
}
