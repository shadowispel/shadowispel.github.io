// VÄCK INTE JÄTTEN: 3D-kartan. Hela huvudet sett uppifrån: hår som är kvar står upp, klippta ställen blir gröna.
// Ritas till en egen bild och bara när något nytt har klippts, så den kostar nästan ingenting.
'use strict';
const KFARG=[[.95,.70,.27],[.96,.50,.12],[.83,.24,.14],[.45,.25,.58],[.50,.25,.12],[.80,.36,.52],[.70,.30,.10]],KKLIPPT=[.36,.80,.60];
const KTV=`#version 300 es
layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec4 aC;layout(location=3)in float aM;uniform mat4 uVP;uniform float uS;out vec3 nn,wp;out vec4 co;flat out int ma;
void main(){wp=aP*uS;nn=aN;co=aC;ma=int(aM+.5);gl_Position=uVP*vec4(wp,1);}`;
const KTF=`#version 300 es
precision highp float;precision highp int;in vec3 nn,wp;in vec4 co;flat in int ma;out vec4 O;
void main(){if(ma==1)discard;vec3 n=normalize(nn);vec3 c=mix(vec3(.96,.75,.61),vec3(.84,.43,.40),co.z*.9);c=mix(c,vec3(.45,.22,.18),smoothstep(.34,.10,co.x)*.6);
 float l=max(dot(n,vec3(${SOL.map(v=>v.toFixed(3))})),0.);O=vec4(c*(.42+.30*co.x+.42*l),1);}`;
const KHV=`#version 300 es
layout(location=0)in vec2 aV;layout(location=1)in vec3 iP;layout(location=2)in vec3 iN;layout(location=3)in vec2 iZ;layout(location=4)in vec2 iL;
uniform mat4 uVP;uniform float uKort[7];uniform vec3 uF[7],uKlippt;uniform vec2 uOra;out vec3 nn,cc;
void main(){int z=int(iZ.x+.5);float se=iZ.y,t=aV.x;bool kl=iL.x<uKort[z];vec3 n=normalize(iN),u=normalize(cross(n,abs(n.y)<.9?vec3(0,1,0):vec3(1,0,0))+1e-4),w=cross(n,u);
 vec3 s1=fract(vec3(se*91.7,se*37.3,se*63.1))-.5,bo=s1*.5+vec3(0,-.10,0);if(z==1||z==2)bo+=vec3(sign(iP.x)*.15,0,.2);if(z==6)bo+=vec3(sign(iP.x)*.15,0,-.3);
 float L=kl?.45:iL.x*1.15,r=kl?.34:mix(.36,.44,se);vec3 q=iP;if(z==5)q.x=sign(iP.x)*mix(35.5,42.5,clamp((abs(iP.x)-uOra.x)/(uOra.y-uOra.x),0.,1.)); // hörselgången trycks ihop så att håret ligger på örat
 vec3 p=q+n*t*L+(kl?vec3(0):bo*t*t*L),o=u*cos(aV.y)+w*sin(aV.y);
 nn=normalize(o+n*(.5+t));p+=o*r*(1.-(kl?.35:.72)*t);cc=kl?uKlippt*(.86+.24*se):uF[z]*(.72+.5*fract(se*17.3))*(z==5||z==3?1.15:mix(.55,1.12,t));gl_Position=uVP*vec4(p,1);if(z==3||z==5)gl_Position.z-=.35*gl_Position.w;}`; // håret i näsa och öron syns rakt igenom
const KHF=`#version 300 es
precision highp float;in vec3 nn,cc;out vec4 O;void main(){float l=max(dot(normalize(nn),vec3(${SOL.map(v=>v.toFixed(3))})),0.);O=vec4(min(cc*(.62+.55*l),1.),1);}`;
const KQF=`#version 300 es
precision highp float;in vec2 v;out vec4 O;uniform sampler2D uC;uniform vec2 uR;uniform float uRad,uBg,uKant;
void main(){vec2 q=abs((v-.5)*uR)-uR*.5+uRad;float d=length(max(q,0.))+min(max(q.x,q.y),0.)-uRad,m=1.-smoothstep(-1.,.5,d);
 vec4 a=texture(uC,v);float k=0.;for(int i=0;i<8;i++){float w=float(i)*.7854;k=max(k,texture(uC,v+vec2(cos(w),sin(w))*uKant/uR).a);}
 vec3 bg=mix(vec3(.10,.22,.40),vec3(.05,.11,.22),length(v-.5)*1.3);float A=max(uBg,k);vec3 c=mix(bg,vec3(1.,.98,.94),k);c=c*(1.-a.a)+a.rgb;O=vec4(c,A*m);}`;
class Karta{
 constructor(mo,vb){this.mo=mo;this.vb=vb;const gl=mo.gl;this.w=720;this.h=800;
  const pr=(a,b)=>{const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,a],[gl.FRAGMENT_SHADER,b]]){const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);if(!gl.getShaderParameter(h,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(h));gl.attachShader(p,h)}gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return{p,u:new Proxy({},{get:(o,n)=>n in o?o[n]:(o[n]=gl.getUniformLocation(p,n))})}};
  this.pT=pr(KTV,window.SHD?.KTF||KTF);this.pH=pr(window.SHD?.KHV||KHV,KHF);this.pQ=pr(QVS,KQF);
  this.t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.t);gl.texStorage2D(gl.TEXTURE_2D,5,gl.RGBA8,this.w,this.h);mo.par(gl.LINEAR_MIPMAP_LINEAR,gl.LINEAR,gl.CLAMP_TO_EDGE);this.fT=mo.fb(this.t);
  this.fM=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.fM);for(const[f,a]of[[gl.RGBA8,gl.COLOR_ATTACHMENT0],[gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT]]){const r=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,r);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,Math.min(4,gl.getParameter(gl.MAX_SAMPLES)),f,this.w,this.h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,a,gl.RENDERBUFFER,r)}gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  // uppifrån, en aning från hakan så att näsborrarna också syns
  const o=[0,268,92],m=[0,8,-.5];this.VP=M4.mul(M4.persp(.485,this.w/this.h,120,420),M4.look(o,V.norm(V.sub(m,o)),[0,0,-1]));let a=99,b=0;for(let i=0;i<vb.N;i++)if(vb.zon[i]===5){const x=Math.abs(vb.st[i*8]);a=Math.min(a,x);b=Math.max(b,x)}this.ora=[a,b];this.sum=-1;this.vila=0;this.rT=0}
 // ritar om huvudet till den egna bilden
 rita(){const gl=this.mo.gl,mo=this.mo;gl.bindFramebuffer(gl.FRAMEBUFFER,this.fM);gl.viewport(0,0,this.w,this.h);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.BLEND);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  let P=this.pT;gl.useProgram(P.p);gl.uniformMatrix4fv(P.u.uVP,false,this.VP);gl.uniform1f(P.u.uS,mo.tS);gl.enable(gl.CULL_FACE);gl.bindVertexArray(mo.tVA);gl.drawElements(gl.TRIANGLES,mo.tN,gl.UNSIGNED_INT,0);gl.disable(gl.CULL_FACE);
  P=this.pH;gl.useProgram(P.p);gl.uniformMatrix4fv(P.u.uVP,false,this.VP);gl.uniform1fv(P.u.uKort,ZON.map(z=>z.l[0]*.9));gl.uniform3fv(P.u.uF,KFARG.flat());gl.uniform3fv(P.u.uKlippt,KKLIPPT);gl.uniform2fv(P.u.uOra,this.ora);const N=mo.hNat[2];gl.bindVertexArray(N.va);mo.hPek(mo.hS,mo.hD,0);gl.drawElementsInstanced(gl.TRIANGLES,N.c,gl.UNSIGNED_SHORT,0,this.vb.N);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,this.fM);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,this.fT);gl.blitFramebuffer(0,0,this.w,this.h,0,0,this.w,this.h,gl.COLOR_BUFFER_BIT,gl.NEAREST);gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER,[gl.COLOR_ATTACHMENT0,gl.DEPTH_ATTACHMENT]);gl.bindTexture(gl.TEXTURE_2D,this.t);gl.generateMipmap(gl.TEXTURE_2D);gl.bindFramebuffer(gl.FRAMEBUFFER,null)}
 // punkt i världen → plats på kartan, 0–1
 plats(x,y,z){const m=this.VP,w=m[3]*x+m[7]*y+m[11]*z+m[15];return[(m[0]*x+m[4]*y+m[8]*z+m[12])/w*.5+.5,.5-(m[1]*x+m[5]*y+m[9]*z+m[13])/w*.5]}
 // en gång per bildruta, efter att spelet har ritats
 tick(dt,G,stor){const mo=this.mo,gl=mo.gl,s=this.vb.andr??this.vb.rensat.reduce((a,b)=>a+b,0);this.vila-=dt;if(s!==this.sum&&this.vila<=0||this.G!==G){this.sum=s;this.G=G;this.vila=stor?.3:.7;this.rita()}
  const el=$(stor?'kbild':'minik');if((this.rT-=dt)<=0||this.stor!==stor){this.rT=.4;this.stor=stor;this.r=el.getBoundingClientRect()}const r=this.r;if(r.width<8)return;const k=mo.W/mo.cv.clientWidth,W=Math.round(r.width*k),H=Math.round(r.height*k);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(Math.round(r.left*k),Math.round(mo.H-r.bottom*k),W,H);gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);const P=this.pQ;gl.useProgram(P.p);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.t);gl.uniform1i(P.u.uC,0);gl.uniform2f(P.u.uR,W,H);gl.uniform1f(P.u.uRad,(stor?22:18)*k);gl.uniform1f(P.u.uBg,stor?1:.72);gl.uniform1f(P.u.uKant,(stor?3:1.6)*k);gl.bindVertexArray(mo.tom);gl.drawArrays(gl.TRIANGLES,0,3);gl.disable(gl.BLEND);
  this.marken(el,G,stor);if(stor)this.lista(G)}
 marken(el,G){const p=G.p,a=this.plats(p.x,p.y+1,p.z),b=this.plats(p.x+Math.sin(p.yaw)*6,p.y+1,p.z+Math.cos(p.yaw)*6),d=el.querySelector('.du'),q=el.clientHeight/el.clientWidth;d.style.left=a[0]*100+'%';d.style.top=a[1]*100+'%';d.style.transform=`rotate(${Math.atan2(b[0]-a[0],(a[1]-b[1])*q)}rad)`;
  const st=G.stationer();if(el._n!==st.length){el._n=st.length;for(const e of el.querySelectorAll('.vagp'))e.remove();for(const s of st){const e=document.createElement('i'),c=this.plats(s.x,this.vb.topp(s.x,s.z)+1,s.z);e.className='vagp';e.style.left=c[0]*100+'%';e.style.top=c[1]*100+'%';el.prepend(e)}}}
 lista(G){const K=$('kzon');if(!K.children.length)ZON.forEach((z,i)=>{const r=document.createElement('div');r.innerHTML='<i></i><b></b><em></em><u><s></s></u>';r.children[0].style.background=`rgb(${KFARG[i].map(v=>v*255|0)})`;r.children[1].textContent=z.n;K.append(r)});
  const t='Hela jätten: '+Math.floor(G.allt*100)+' % klippt';if($('kallt').textContent!==t)$('kallt').textContent=t;ZON.forEach((z,i)=>{const r=K.children[i],k=G.klart(i),s=k>=1?'Klar!':Math.floor(k*100)+' %';if(r._k===k)return;r._k=k;r.classList.toggle('klar',k>=1);r.children[2].textContent=s;r.children[3].firstChild.style.transform=`scaleX(${k})`})}
}
