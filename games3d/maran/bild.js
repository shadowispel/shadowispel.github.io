// MARAN: bildmotor. Blandar path-tracade panoramabilder, en per ljuskälla, i realtid. Används av både Deck- och VR-versionen.
'use strict';
class Bild {
  constructor(cv, xr) {
    const gl = this.gl = cv.getContext('webgl2', { antialias: false, alpha: false, xrCompatible: !!xr, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 saknas');
    this.t = {}; this.m = {}; this.max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const VS = `#version 300 es
out vec2 q;void main(){q=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;gl_Position=vec4(q,0,1);}`;
    const FS = `#version 300 es
precision highp float;precision highp sampler2D;in vec2 q;out vec4 O;
uniform sampler2D gata,hall,lampa,klocka,mobil,pG,pH,pL,pM,sG,sH,uTal,uText;
uniform vec4 vF;uniform mat3 uR;uniform vec4 wB,wP,rP,rS,uK;uniform vec2 uKM;uniform float uS,uSH,uT,uExp,uLid,uAnd,uPuls,uBlur,uSway,uText1,uVR,uMob,uFlar,uKorn;uniform vec3 hP,uEye,k0,k1,k2,m0,m1,m2;uniform vec2 uHu;uniform vec4 uTx;
const float PI=3.14159265;
float hs(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float ns(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(hs(vec2(i,1.7)),hs(vec2(i+1.,1.7)),f);}
vec3 av(vec3 v,float k){v=min(v,.985);v=pow(v,vec3(2.6));return v/(1.-v)/k;}
vec3 T(sampler2D s,vec2 u,float k,float b){return av(texture(s,vec2(u.x,u.y),b).rgb,k);}
float kant(vec2 u,vec2 e){vec2 a=smoothstep(vec2(0),e,u)*smoothstep(vec2(0),e,1.-u);return a.x*a.y;}
bool plan(vec3 d,vec3 a,vec3 b,vec3 c,out vec2 u){vec3 e1=b-a,e2=c-a,n=cross(e1,e2);float t=dot(a-uEye,n)/dot(d,n);if(t<0.)return false;vec3 p=uEye+d*t-a;u=vec2(dot(p,e1)/dot(e1,e1),dot(p,e2)/dot(e2,e2));return u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.;}
vec3 scen(vec3 d,float bl){
 float lo=atan(d.x,d.y)*180./PI,la=asin(clamp(d.z,-1.,1.))*180./PI;
 // täcket andas med dig, gardinen rör sig i draget
 float du=exp(-lo*lo/1500.)*smoothstep(-4.,-26.,la)*smoothstep(-64.,-46.,la);la-=uAnd*du*1.05;
 float ga=smoothstep(-86.,-78.,lo)*smoothstep(-30.,-46.,lo)*smoothstep(34.,10.,la)*smoothstep(-34.,-16.,la);lo+=ga*.32*sin(uT*.7+la*.09+sin(uT*.23)*2.);
 vec2 u=(vec2(lo,la)-vec2(-112,-62))/vec2(224,130);float ut=smoothstep(0.,.02,u.x)*smoothstep(1.,.98,u.x)*smoothstep(0.,.03,u.y)*smoothstep(1.,.985,u.y);u=clamp(u,.001,.999);
 vec3 g=T(gata,u,uK.x,bl),h=T(hall,u,uK.y,bl),l=wB.z>0.?T(lampa,u,uK.z,bl):vec3(0),k=T(klocka,u,uKM.x,bl),m=wB.w>0.?T(mobil,u,uKM.y,bl):vec3(0);
 if(uS>.0){vec2 v=(u-rS.xy)/(rS.zw-rS.xy);float a=kant(v,vec2(.07))*uS;if(a>0.){g=mix(g,T(sG,v,uK.x,bl),a);h=mix(h,uSH>.5?T(sH,v,uK.y,bl):vec3(0),a);}}
 if(wP.x>0.){vec2 c=vec2(lo,la)-uHu;float n=exp(-dot(c,c)/260.);                    // hon andas och huvudet vaggar, knappt
  float w=n*uSway;vec2 z=u;z.x+=w*(ns(uT*.55)-.5)*.0085;z.y+=w*(ns(uT*.41+9.)-.5)*.0065+(1.-n)*sin(uT*1.15)*.0009*uSway;
  vec2 v=(z-rP.xy)/(rP.zw-rP.xy);float a=kant(v,vec2(.05))*wP.x;if(a>0.){g=mix(g,T(pG,v,uK.x,bl),a);h=mix(h,T(pH,v,uK.y,bl),a);l=mix(l,wP.z>0.?T(pL,v,uK.z,bl):l*.0,a);m=mix(m,wP.w>0.?T(pM,v,uKM.y,bl):m*.25,a);k*=1.-a*.4;}}
 vec3 c=g*wB.x+h*wB.y+l*wB.z+k*(.75+.05*sin(uT*50.))+m*wB.w;
 vec2 e;if(plan(d,k0,k1,k2,e)){float s=texture(uTal,vec2(e.x*.5,1.-e.y)).r;c+=vec3(1.,.035,.012)*s*.55;}
 if(uMob>.01&&plan(d,m0,m1,m2,e)){c+=vec3(.55,.72,1.)*uMob*(.25+1.1*texture(uTal,vec2(.5+e.x*.5,1.-e.y)).r)*.75;}
 return c*ut;}
vec3 agx(vec3 c){c=mat3(.6274,.0691,.0164,.3293,.9195,.088,.0433,.0113,.8956)*c;c=mat3(.856627153315983,.137318972929847,.11189821299995,.0951212405381588,.761241990602591,.0767994186031903,.0482516061458583,.101439036467562,.811302368396859)*c;c=clamp((log2(max(c,1e-10))+12.47393)/16.5,0.,1.);
 vec3 a=c*c,b=a*a;c=15.5*b*a-40.14*b*c+31.96*b-6.868*a*c+.4298*a+.1191*c-.00232;c=mat3(1.1271005818144368,-.1413297634984383,-.14132976349843826,-.11060664309660323,1.157823702216272,-.11060664309660294,-.016493938717834573,-.016493938717834257,1.2519364065950405)*c;c=pow(max(c,0.),vec3(2.2));
 c=mat3(1.6605,-.1246,-.0182,-.5876,1.1329,-.1006,-.0728,-.0083,1.1187)*c;c=clamp(c,0.,1.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
void main(){
 vec2 t=vec2(mix(-vF.x,vF.y,q.x*.5+.5),mix(-vF.z,vF.w,q.y*.5+.5));vec3 d=normalize(uR*vec3(t.x,1.,t.y));
 float r2=dot(t,t);
 // ögonlock: övre locket gör nästan hela resan
 float w=mix(1.,.0,uLid),cv=.18*t.x*t.x;float up=mix(-.16,1.35,w)-cv+.012*sin(t.x*23.),lo=mix(-.16,-1.45,w)+cv*.7;float oj=smoothstep(-.02,.20*(.3+w),up-t.y)*smoothstep(-.02,.16*(.3+w),t.y-lo);
 vec3 c=vec3(0);
 if(oj>.002){float bl=uBlur+uLid*2.6;c=scen(d,bl);
  if(uVR<.5){float ca=.0016*r2;vec3 a=scen(normalize(uR*vec3(t.x*(1.+ca),1.,t.y*(1.+ca))),bl+.6);c.r=mix(c.r,a.r,.8);float L=0.;c+=max(a-vec3(.5),0.)*.05;}
  c*=uExp;float Y=dot(c,vec3(.25,.65,.1));c=mix(vec3(Y)*vec3(.86,.97,1.14),c,smoothstep(.0004,.05,Y)*.5+.5);                // mörkerseende tappar färg
  c*=1.-uFlar*.75*smoothstep(.12,1.1,r2*(1.+.25*sin(uT*uPuls*.105)));c*=1.-.35*smoothstep(.2,1.5,r2);
  c=agx(c*16.);
  float n=hs(gl_FragCoord.xy+fract(uT)*vec2(311.,173.))+hs(gl_FragCoord.yx*1.3+fract(uT*1.7)*257.)-1.;c+=n*uKorn*(1.-.55*c);}
 // blundar du syns bara blodet i ögonlocken
 float f=ns(uT*.6+t.x*2.)*.5+ns(uT*.43+t.y*3.+7.)*.5;vec3 in_=vec3(.017,.0045,.004)*(.55+f*.8+.5*uPuls/160.*pow(max(0.,sin(uT*uPuls*.0524)),6.))+(hs(gl_FragCoord.xy*.5+fract(uT)*91.)-.5)*.011;
 c=mix(in_,c,oj);
 if(uText1>.0){vec3 p=vec3(dot(d,vec3(cos(uTx.x),-sin(uTx.x),0)),dot(d,vec3(sin(uTx.x),cos(uTx.x),0)),d.z);if(p.y>0.){vec2 s=vec2(p.x/p.y,p.z/p.y-uTx.y)/uTx.zw;if(abs(s.x)<1.&&abs(s.y)<1.){vec4 x=texture(uText,vec2(s.x,-s.y)*.5+.5);c=mix(c,x.rgb/max(x.a,.001),x.a*uText1);}}}
 O=vec4(c,1);}`;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const p = this.p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; this.u[a] = gl.getUniformLocation(p, a); }
    this.va = gl.createVertexArray(); this.svart = this.tex(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.tal = document.createElement('canvas'); this.tal.width = 512; this.tal.height = 128; this.talT = gl.createTexture(); this.txt = document.createElement('canvas'); this.txt.width = 1024; this.txt.height = 512; this.txtT = gl.createTexture();
    this.klocka('03:07'); this.text('');
  }
  tex(src, w, h) { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, src); this.par(false); return t; }
  par(mip) { const gl = this.gl; for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); }
  // hämtar en bild som vanlig <img>: fungerar även från file:// så länge den inte läses tillbaka
  async en(namn) {
    // först ur paketet (bilder/L.js, R.js), annars som egen fil; en miss får inte stoppa spelet
    const hamta = src => new Promise((ok, fel) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => fel(new Error('bilden ' + namn + ' gick inte att ladda')); im.src = src; });
    const paket = window.BILDER?.[namn], fil = `bilder/${namn}.webp`; let im, fel;
    for (const src of [paket, fil, paket, fil]) { if (!src) continue; try { im = await hamta(src); break; } catch (e) { fel = e; await new Promise(r => setTimeout(r, 400)); } }
    if (!im) throw fel; if (window.BILDER) delete window.BILDER[namn];
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, im); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); this.par(true); this.t[namn] = t;
  }
  async ladda(ogon, steg) {
    if (ogon.includes('R') && !window.PAKET_R) await new Promise(r => { const s = document.createElement('script'); s.src = 'bilder/R.js'; s.onload = s.onerror = r; document.head.append(s); });
    this.meta = window.META; const L = []; for (const n in this.meta) for (const g of (n === 'bas' ? Object.keys(this.meta.bas.skala) : this.meta[n].ljus)) for (const e of ogon) L.push(`${n}_${g}_${e}`);
    let k = 0; const arb = async () => { while (L.length) { await this.en(L.shift()); steg?.(++k); } }; this.antal = L.length; await Promise.all([arb(), arb(), arb()]);
  }
  duk(c, t) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); this.par(false); }
  klocka(s, sms) {
    const c = this.tal, g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#fff';
    // sjusegmentssiffror
    const S = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' }, w = 34, h = 34, b = 7; let x = 26;
    for (const d of s) { if (d === ':') { g.fillRect(x + 2, 44, 8, 8); g.fillRect(x + 2, 76, 8, 8); x += 22; continue; } const y = 26, R = { a: [x + 3, y, w - 6, b], g: [x + 3, y + h - 0, w - 6, b], d: [x + 3, y + 2 * h, w - 6, b], f: [x - 3, y + 4, b, h - 4], b: [x + w - 4, y + 4, b, h - 4], e: [x - 3, y + h + 6, b, h - 5], c: [x + w - 4, y + h + 6, b, h - 5] }; for (const k of S[d]) g.fillRect(...R[k]); x += 47; }
    if (sms) { g.save(); g.translate(384, 64); g.fillStyle = '#666'; g.fillRect(-118, -26, 236, 52); g.fillStyle = '#fff'; g.font = '600 19px sans-serif'; g.textAlign = 'center'; sms.split('\n').forEach((r, i) => g.fillText(r, 0, -4 + i * 22)); g.restore(); }
    this.duk(c, this.talT);
  }
  text(s, o = {}) {
    if (s === this.sT) return; this.sT = s; const c = this.txt, g = c.getContext('2d'); g.clearRect(0, 0, 1024, 512); if (s) { g.fillStyle = '#ece7dc'; g.shadowColor = '#000'; g.shadowBlur = 14; g.textAlign = 'center'; g.textBaseline = 'middle'; const r = s.split('\n'), z = o.stor || 40; g.font = `400 ${z}px Newsreader,Georgia,serif`; r.forEach((a, i) => { g.font = `${i === 0 && o.rubrik ? 500 : 400} ${i === 0 && o.rubrik ? z * 2 : z}px Newsreader,Georgia,serif`; g.fillText(a, 512, 256 + (i - (r.length - 1) / 2) * z * 1.42); }); } this.duk(c, this.txtT);
  }
  // s: tillståndet. v: {fov:[v,h,ner,upp] som tangenter, rot: 3x3 kolumnvis (höger,fram,upp), oga:'L'|'R'}
  rita(s, v) {
    const gl = this.gl, u = this.u, M = this.meta, K = M.bas.skala; gl.useProgram(this.p); gl.bindVertexArray(this.va); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    let n = 0; const b = (k, t) => { if (u[k] === undefined) return; gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t || this.svart); gl.uniform1i(u[k], n++); }, e = v.oga;
    for (const g of ['gata', 'hall', 'lampa', 'klocka', 'mobil']) b(g, this.t[`bas_${g}_${e}`]);
    const p = s.hon && M[s.hon], d = s.rum && M[s.rum], P = g => p && this.t[`${s.hon}_${g}_${e}`];
    b('pG', P('gata')); b('pH', P('hall')); b('pL', P('lampa')); b('pM', P('mobil')); b('sG', d && this.t[`${s.rum}_gata_${e}`]); b('sH', d && this.t[`${s.rum}_hall_${e}`]); b('uTal', this.talT); b('uText', this.txtT);
    const f = (k, ...a) => { if (u[k] !== undefined) gl[`uniform${a.length}f`](u[k], ...a); };
    f('vF', ...v.fov); if (u.uR) gl.uniformMatrix3fv(u.uR, false, v.rot); f('wB', s.gata, s.hall, s.lampa, s.mobil); f('uK', K.gata, K.hall, K.lampa, 1); f('uKM', K.klocka, K.mobil);
    f('wP', p ? 1 : 0, 0, p && P('lampa') ? 1 : 0, p && P('mobil') ? 1 : 0); f('rP', ...(p ? p.ruta : [0, 0, 1, 1])); f('uHu', ...(p && p.rikt || [0, 0])); f('uS', d ? 1 : 0); f('uSH', d && this.t[`${s.rum}_hall_${e}`] ? 1 : 0); f('rS', ...(d ? d.ruta : [0, 0, 1, 1]));
    f('uT', s.t % 1000); f('uExp', s.exp); f('uLid', s.lock); f('uAnd', s.lunga); f('uPuls', s.puls); f('uBlur', s.suddig || 0); f('uSway', s.vagg ?? 1); f('uMob', s.mobil); f('uFlar', s.tunnel || 0); f('uKorn', s.korn ?? .035); f('uVR', v.vr ? 1 : 0);
    const h = v.vr ? (e === 'L' ? -.0315 : .0315) : 0, E = M.bas.oga; f('uEye', E[0] + h, E[1], E[2]); M.bas.klocka.forEach((a, i) => f('k' + i, ...a)); M.bas.mobil.forEach((a, i) => f('m' + i, ...a));
    f('uText1', s.text || 0); f('uTx', s.tx || 0, s.ty ?? -.18, .62, .31);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
