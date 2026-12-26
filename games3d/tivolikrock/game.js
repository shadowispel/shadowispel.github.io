import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {Reflector} from 'three/addons/objects/Reflector.js';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const {sin,cos,PI,abs,min,max,hypot,random,sqrt,atan2,floor}=Math;
const clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t,rnd=(a,b)=>a+random()*(b-a),damp=(a,b,k,dt)=>lerp(a,b,1-Math.exp(-k*dt));
const V3=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const PCOL=['#ff3527','#0fb8b0'],PNAME=['Röd','Turkos'];
// ---------- RENDERARE ----------
const R=new THREE.WebGLRenderer({canvas:$('#c'),antialias:false,alpha:true,powerPreference:'high-performance'});
R.toneMapping=THREE.ACESFilmicToneMapping;R.toneMappingExposure=1.08;R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFShadowMap;
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(42,1.6,.5,600);
scene.fog=new THREE.FogExp2('#6a4f7c',.0034);
const comp=new EffectComposer(R,new THREE.WebGLRenderTarget(1280,800,{type:THREE.HalfFloatType,samples:4}));
const bloom=new UnrealBloomPass(new THREE.Vector2(640,400),.42,.55,1.0);
{const f=bloom.setSize.bind(bloom);bloom.setSize=(w,h)=>f(w*.6,h*.6)}
comp.addPass(new RenderPass(scene,cam));comp.addPass(bloom);comp.addPass(new OutputPass());
// färggradering: mättnad, kontrast och lätt vinjett
comp.addPass(new ShaderPass({uniforms:{tDiffuse:{value:null}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
fragmentShader:`uniform sampler2D tDiffuse;varying vec2 u;void main(){vec3 c=texture2D(tDiffuse,u).rgb;c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.36);c=clamp(c,0.,1.);c=mix(c,c*c*(3.-2.*c),.42);vec2 d=u-.5;c*=1.-.55*dot(d,d);gl_FragColor=vec4(c,1.);}`}));
let q=1;
function resize(){const w=innerWidth||1280,h=innerHeight||800,pr=min(devicePixelRatio||1,1.5)*q;R.setPixelRatio(pr);R.setSize(w,h,false);comp.setPixelRatio(pr);comp.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix()}
addEventListener('resize',resize);
// ---------- HIMMEL ----------
const NOISE=`float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}`;
const skyU={t:{value:0}};
const sky=new THREE.Mesh(new THREE.SphereGeometry(500,48,24),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:skyU,
vertexShader:`varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
fragmentShader:NOISE+`varying vec3 d;uniform float t;void main(){vec3 v=normalize(d);float h=v.y;
vec3 c=mix(vec3(1.,.50,.22),vec3(.78,.24,.30),smoothstep(-.02,.13,h));c=mix(c,vec3(.17,.14,.40),smoothstep(.10,.34,h));c=mix(c,vec3(.018,.04,.15),smoothstep(.3,.85,h));
float sd=max(0.,dot(v,normalize(vec3(-.55,.05,-1.))));c+=vec3(1.,.42,.12)*(pow(sd,7.)*.42+pow(sd,60.)*.9);
vec2 p=v.xz/(abs(h)+.16);float cl=fbm(p*1.1+vec2(t*.008,0.));cl=smoothstep(.46,.82,cl)*smoothstep(.015,.12,h);
c=mix(c,mix(vec3(1.,.42,.28),vec3(.32,.2,.44),smoothstep(.05,.45,h)),cl*.62);
vec2 g=vec2(atan(v.z,v.x)*70.,h*110.);vec2 id=floor(g);float s=h2(id);float st=step(.965,s)*smoothstep(.42,.05,length(fract(g)-.5))*(.6+.4*sin(t*2.+s*90.));c+=st*smoothstep(.2,.5,h)*(1.-cl)*1.3;
float m=dot(v,normalize(vec3(.62,.42,-.8)));c=mix(c,vec3(1.35,1.25,1.05)*(.86+.14*fbm(v.xy*34.)),smoothstep(.9988,.9991,m));c+=vec3(.5,.45,.5)*pow(max(m,0.),300.)*.5;
gl_FragColor=vec4(c,1.);}`}));sky.frustumCulled=false;sky.renderOrder=-10;scene.add(sky);
// miljöljus för blanka ytor
{const e=new THREE.Scene();e.add(sky.clone());const b=(x,y,z,w,h,c,k)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(k),side:2}));m.position.set(x,y,z);m.lookAt(0,0,0);e.add(m)};
b(0,60,20,60,26,'#fff0dc',5);b(-60,30,10,16,50,'#ffb066',4);b(60,34,0,14,50,'#8fd4ff',3);b(0,18,70,90,8,'#ffdcae',3);for(let i=0;i<14;i++){const a=i/14*PI*2;b(cos(a)*50,12,sin(a)*50,3,3,'#ffd28a',14)}
const f=new THREE.Mesh(new THREE.CircleGeometry(400,24),new THREE.MeshBasicMaterial({color:'#3a2c38'}));f.rotation.x=-PI/2;f.position.y=-8;e.add(f);
const g=new THREE.PMREMGenerator(R);scene.environment=g.fromScene(e,.02,.1,900).texture;scene.environmentIntensity=.5}
scene.add(new THREE.HemisphereLight('#b9b6ff','#8a5a44',.62));
const sun=new THREE.DirectionalLight('#ffe6c4',2.7);sun.position.set(14,34,20);sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);Object.assign(sun.shadow.camera,{left:-27,right:27,top:24,bottom:-24,near:5,far:90});sun.shadow.bias=-.0006;sun.shadow.normalBias=.04;sun.shadow.radius=3;scene.add(sun);
const rim=new THREE.DirectionalLight('#ff8a55',1.5);rim.position.set(-26,14,-40);scene.add(rim);
// ---------- VATTEN ----------
const water=new Reflector(new THREE.PlaneGeometry(900,900),{textureWidth:640,textureHeight:400,clipBias:.01,multisample:0,shader:{name:'w',uniforms:{color:{value:null},tDiffuse:{value:null},textureMatrix:{value:null},t:{value:0}},
vertexShader:`uniform mat4 textureMatrix;varying vec4 u;varying vec3 w;void main(){u=textureMatrix*vec4(position,1.);w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
fragmentShader:NOISE+`uniform sampler2D tDiffuse;uniform float t;varying vec4 u;varying vec3 w;
float hh(vec2 p){return ns(p*.55+vec2(t*.35,t*.2))+.55*ns(p*1.4-vec2(t*.5,-t*.33))+.25*ns(p*3.3+vec2(-t*.6,t*.7));}
void main(){vec2 p=w.xz;float e=.12;float h=hh(p);vec2 n=vec2(hh(p+vec2(e,0.))-h,hh(p+vec2(0.,e))-h)/e;
vec3 V=cameraPosition-w;float D=length(V);V/=D;float k=1./(1.+D*.012);
vec4 c=u;c.xy+=n*vec2(.045,.08)*k*c.w;vec3 r=texture2DProj(tDiffuse,c).rgb;
vec3 N=normalize(vec3(-n.x*.15,1.,-n.y*.15));float f=.12+.88*pow(1.-max(dot(N,V),0.),3.2);
vec3 b=mix(vec3(.012,.07,.12),vec3(.03,.20,.24),smoothstep(.6,1.3,h));
vec3 o=mix(b,r,clamp(f+.16,0.,.92));o+=vec3(1.,.75,.5)*pow(max(0.,dot(reflect(-V,N),normalize(vec3(-.5,.16,-.85)))),120.)*.8;
float fo=smoothstep(110.,420.,length(p));o=mix(o,vec3(.62,.27,.22),fo*.7);gl_FragColor=vec4(o,1.);}`}});
water.rotation.x=-PI/2;water.position.y=-4;scene.add(water);
{const f=water.onBeforeRender;let n=0;water.onBeforeRender=function(...a){if(water.off||(n++%2&&!water.force))return;const s=R.shadowMap.enabled;f.apply(this,a);}}
// ---------- MODELLER ----------
const M={},bulbA=new THREE.MeshBasicMaterial({vertexColors:true}),bulbB=bulbA.clone(),neon=bulbA.clone();neon.color.setScalar(1.7);
const MAT={matte:new THREE.MeshStandardMaterial({vertexColors:true,side:2,roughness:.85}),gloss:new THREE.MeshStandardMaterial({vertexColors:true,roughness:.33}),metal:new THREE.MeshStandardMaterial({vertexColors:true,roughness:.2,metalness:1}),rubber:new THREE.MeshStandardMaterial({vertexColors:true,roughness:.55}),glass:new THREE.MeshStandardMaterial({vertexColors:true,roughness:.05}),bulbA,bulbB,neon,paint:new THREE.MeshStandardMaterial({vertexColors:true,roughness:.35,color:'#ffc23d'})};
const PAINT=PCOL.map(c=>new THREE.MeshPhysicalMaterial({vertexColors:true,color:c,roughness:.38,metalness:.15,clearcoat:1,clearcoatRoughness:.05}));
async function loadModels(){const rs=await fetch('tivoli.glb');if(!rs.ok)throw Error('kunde inte hämta banan ('+rs.status+')');const u=new Uint8Array(await rs.arrayBuffer());
 const g=await new GLTFLoader().parseAsync(u.buffer,'');for(const o of [...g.scene.children]){const parts=[];o.traverse(m=>{if(m.isMesh){parts.push([m.geometry,m.material.name.split('.')[0]])}});M[o.name]=parts}}
function mk(name,o={}){const g=new THREE.Group();for(const[geo,mn]of M[name]){const m=new THREE.Mesh(geo,mn==='paint'&&o.paint||MAT[mn]);m.castShadow=!!o.cast&&!/bulb|neon/.test(mn);m.receiveShadow=o.recv!==false;g.add(m)}return g}
function inst(name,list,o={}){const g=new THREE.Group(),d=new THREE.Object3D();for(const[geo,mn]of M[name]){const m=new THREE.InstancedMesh(geo,o.mat?.[mn]||MAT[mn],list.length);list.forEach((p,i)=>{d.position.set(p[0],p[1],p[2]);d.rotation.set(0,p[3]||0,0);d.scale.setScalar(p[4]||1);d.updateMatrix();m.setMatrixAt(i,d.matrix);if(p[5])m.setColorAt(i,new THREE.Color(p[5]))});m.castShadow=!!o.cast;m.receiveShadow=true;if(o.dyn)m.frustumCulled=false;else m.computeBoundingSphere();g.add(m)}return g}
// ---------- TIVOLIT ----------
const park={},spin=[];
function buildPark(){
 const add=(n,x,y,z,ry=0,s=1)=>{const g=mk(n,{recv:false});g.position.set(x,y,z);g.rotation.y=ry;g.scale.setScalar(s);scene.add(g);return g},face=(x,z)=>atan2(-x,-z),G=-.9;
 const quay=add('quay',0,-.6,0),land=add('land',0,-.6,0);quay.children.forEach(m=>m.receiveShadow=true);
 const F=V3(-23,G,-54);add('ferris_static',F.x,F.y,F.z,.36);const w=new THREE.Group();w.position.set(F.x,F.y+17,F.z);w.rotation.y=.36;scene.add(w);const wh=mk('ferris_wheel');w.add(wh);park.wheel=wh;
 park.gon=inst('gondola',Array.from({length:16},()=>[0,0,0]),{dyn:1});const gc=['#e8392f','#17a8a0','#ffc23d','#ff7fae'];park.gon.children.forEach(m=>{if(m.material===MAT.paint){m.material=MAT.paint.clone();m.material.color.set('#fff');for(let i=0;i<16;i++)m.setColorAt(i,new THREE.Color(gc[i%4]))}});w.add(park.gon);
 add('tent',24,G,-56,-.35,1.15);add('carousel_base',2,G,-48);park.car=add('carousel_spin',2,G,-48);
 const pol=(a,r)=>[sin(a)*r,-cos(a)*r];
 [['stand_popcorn',-.62],['stand_candy',.05-.42],['stand_glass',.42],['stand_popcorn',1.02],['stand_candy',.68],['stand_glass',-.95]].forEach(([n,a])=>{const[x,z]=pol(a,33.5);add(n,x,-.6,z,face(x,z),1.05)});
 const L=[];for(let i=0;i<=16;i++){const a=-1.72+3.44*i/16,[x,z]=pol(a,26.6);L.push([x,-.6,z,face(x,z)])}scene.add(inst('lamp',L));
 // ljusslingor
 const Bp=[],pts=[];for(let i=0;i<L.length-1;i++){for(let k=0;k<14;k++){const t=k/14,x=lerp(L[i][0],L[i+1][0],t),z=lerp(L[i][2],L[i+1][2],t),y=4.55-1.1*4*t*(1-t);pts.push(V3(x,y,z));if(k)Bp.push([x,y-.1,z])}}
 const wire=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:'#1b2030'}));scene.add(wire);
 const bc=['#ffb13d','#ff5a4a','#4fe0d2','#ffd98a','#ff86b5'];const bg=new THREE.IcosahedronGeometry(.13,1);[bulbA,bulbB].forEach((mm,h)=>{const li=Bp.filter((_,i)=>i%2===h),m=new THREE.InstancedMesh(bg,new THREE.MeshBasicMaterial(),li.length),d=new THREE.Object3D();li.forEach((p,i)=>{d.position.set(...p);d.updateMatrix();m.setMatrixAt(i,d.matrix);m.setColorAt(i,new THREE.Color(bc[(i*2+h)%5]))});m.computeBoundingSphere();park['str'+h]=m.material;scene.add(m)});
 // träd på marken
 land.updateMatrixWorld(true);const rc=new THREE.Raycaster(),dn=V3(0,-1,0),lm=land.children[0],T={tree_a:[],tree_b:[],pine:[]};let sd=9;const rr=()=>(sd=(sd*16807)%2147483647)/2147483647;
 const busy=[[-23,-54,13],[24,-56,14],[2,-48,10.5]];
 for(let i=0;i<230;i++){const a=(rr()*2-1)*1.85,r=i<60?41+rr()*18:58+rr()*68,[x,z]=pol(a,r);if(busy.some(b=>hypot(x-b[0],z-b[1])<b[2]))continue;rc.set(V3(x,80,z),dn);const h=rc.intersectObject(lm)[0];if(!h||h.point.y<-1.6)continue;const n=r>62||rr()<.25?'pine':rr()<.5?'tree_a':'tree_b';T[n].push([x,h.point.y-.1,z,rr()*6,(n==='pine'?1.1:.95)+rr()*.75])}
 for(const n in T)scene.add(inst(n,T[n]));
 // berg-och-dalbana
 const cp=[];for(let i=0;i<=11;i++){const a=-1.15+2.3*i/11;const[x,z]=pol(a,70+4*sin(i*1.3));cp.push(V3(x,[9,16,26,12,20,8,24,13,29,11,18,9][i],z))}for(let i=11;i>=0;i--){const a=-1.1+2.2*i/11,[x,z]=pol(a,80);cp.push(V3(x,[12,18,14,22,13,17,12,20,15,21,14,12][i],z))}
 const cv=new THREE.CatmullRomCurve3(cp,true,'centripetal');park.curve=cv;const N=700,P=cv.getSpacedPoints(N),up=V3(0,1,0),A=[],Bb=[],tie=[],sup=[];
 for(let i=0;i<N;i++){const t=P[(i+1)%N].clone().sub(P[i]).normalize(),s=t.clone().cross(up).normalize();A.push(P[i].clone().addScaledVector(s,.55));Bb.push(P[i].clone().addScaledVector(s,-.55));if(i%3===0)tie.push([P[i],atan2(t.x,t.z)]);if(i%16===0)sup.push(P[i])}
 const rm=new THREE.MeshStandardMaterial({color:'#ff5a3c',roughness:.35,metalness:.2});for(const l of[A,Bb])scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(l,true),N,.13,5,true),rm));
 const d=new THREE.Object3D(),tm=new THREE.InstancedMesh(new THREE.BoxGeometry(1.5,.12,.22),new THREE.MeshStandardMaterial({color:'#fff1d6'}),tie.length);tie.forEach(([p,a],i)=>{d.position.copy(p);d.position.y-=.15;d.rotation.set(0,a,0);d.updateMatrix();tm.setMatrixAt(i,d.matrix)});scene.add(tm);
 const sm=new THREE.InstancedMesh(new THREE.CylinderGeometry(.14,.2,1,6),new THREE.MeshStandardMaterial({color:'#e9dcc6'}),sup.length);sup.forEach((p,i)=>{d.position.set(p.x,p.y/2-1.2,p.z);d.rotation.set(0,0,0);d.scale.set(1,p.y+2,1);d.updateMatrix();sm.setMatrixAt(i,d.matrix)});sm.frustumCulled=false;scene.add(sm);
 const cb=new THREE.InstancedMesh(bg,park.str0,tie.length);tie.forEach(([p],i)=>{d.position.copy(p);d.position.y-=.45;d.scale.setScalar(1.25);d.updateMatrix();cb.setMatrixAt(i,d.matrix);cb.setColorAt(i,new THREE.Color(i%2?'#ffc46b':'#ff8a5a'))});scene.add(cb);
 park.train=[0,1,2,3].map(()=>{const g=mk('train',{recv:false});g.scale.setScalar(1.25);scene.add(g);return g});park.tu=0;
 park.ball=[[-46,34,-85,1.6],[38,42,-95,1.9],[72,28,-60,1.4],[-80,30,-40,1.3]].map(([x,y,z,s],i)=>{const g=add('balloon',x,y,z,i,s);g.userData={x,y,z,i};return g});
 park.swan=[0,1,2,3].map(i=>add('swan',0,-4,0,0,1.15));
}
let bulbT=0;
function animPark(t,dt){skyU.t.value=t;water.material.uniforms.t.value=t;if(!park.wheel)return;
 const f=(sin(t*3.2)+1)/2;bulbA.color.setScalar(lerp(.75,2.5,f));bulbB.color.setScalar(lerp(2.5,.75,f));park.str0.color.setScalar(lerp(1.2,2.7,f));park.str1.color.setScalar(lerp(2.7,1.2,f));
 park.wheel.rotation.z=t*.12;const d=anim0;for(let i=0;i<16;i++){const a=t*.12+i/16*PI*2;d.position.set(cos(a)*14,sin(a)*14,0);d.rotation.set(0,0,sin(t*1.1+i)*.06);d.updateMatrix();for(const m of park.gon.children){m.setMatrixAt(i,d.matrix);m.instanceMatrix.needsUpdate=true}}
 park.car.rotation.y=t*.35;
 const p0=park.curve.getPointAt(park.tu%1);park.tu+=dt*(.012+.0016*(30-p0.y));park.train.forEach((g,i)=>{const u=(park.tu-i*.0085+1)%1,p=park.curve.getPointAt(u),n=park.curve.getTangentAt(u);g.position.copy(p);g.lookAt(p.x+n.x,p.y+n.y,p.z+n.z)});
 for(const b of park.ball){const u=b.userData;b.position.set(u.x+sin(t*.05+u.i*2)*8,u.y+sin(t*.3+u.i)*1.5,u.z);b.rotation.y=t*.05+u.i}
 park.swan.forEach((s,i)=>{const a=t*.05*(i%2?1:-1)+i*2.1,r=21.2+(i%2)*1.6,x=sin(a)*r*1.0,z=cos(a)*r*.92;s.position.set(x,-4.05+sin(t*1.3+i)*.07,z);s.rotation.set(0,a+(i%2?PI/2:-PI/2),sin(t+i)*.03)})}
const anim0=new THREE.Object3D();
// ---------- PARTIKLAR ----------
function pool(n,add){const g=new THREE.BufferGeometry(),p=new Float32Array(n*3),c=new Float32Array(n*4),s=new Float32Array(n);g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('c',new THREE.BufferAttribute(c,4));g.setAttribute('s',new THREE.BufferAttribute(s,1));
 const m=new THREE.Points(g,new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:add?THREE.AdditiveBlending:THREE.NormalBlending,uniforms:{k:{value:800}},vertexShader:`attribute vec4 c;attribute float s;varying vec4 v;uniform float k;void main(){v=c;vec4 q=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*q;gl_PointSize=min(s*k/max(.1,-q.z),160.)*step(2.5,-q.z);}`,fragmentShader:`varying vec4 v;void main(){float d=length(gl_PointCoord-.5)*2.;float a=${add?'pow(max(0.,1.-d),1.6)':'smoothstep(1.,.35,d)'};if(a<.01)discard;gl_FragColor=vec4(v.rgb,v.a*a);}`}));m.frustumCulled=false;m.renderOrder=5;scene.add(m);
 const P=Array.from({length:n},()=>({l:0}));let i=0;const col=new THREE.Color();
 return{m,add(x,y,z,vx,vy,vz,o){const a=P[i=(i+1)%n];col.set(o.c||'#fff');Object.assign(a,{x,y,z,vx,vy,vz,l:o.l||.6,L:o.l||.6,s:o.s||.3,g:o.g??12,gr:o.gr||0,r:col.r*(o.k||1),gg:col.g*(o.k||1),b:col.b*(o.k||1),a:o.a||1,d:o.d||1})},
 tick(dt){for(let j=0;j<n;j++){const a=P[j];if(a.l>0){a.l-=dt;a.vy-=a.g*dt;const f=Math.exp(-a.d*dt);a.vx*=f;a.vy*=f;a.vz*=f;a.x+=a.vx*dt;a.y+=a.vy*dt;a.z+=a.vz*dt;const u=max(0,a.l/a.L);p[j*3]=a.x;p[j*3+1]=a.y;p[j*3+2]=a.z;c[j*4]=a.r;c[j*4+1]=a.gg;c[j*4+2]=a.b;c[j*4+3]=a.a*min(1,u*1.8);s[j]=a.s*(1+a.gr*(1-u))}else s[j]=0}for(const k of['position','c','s'])g.attributes[k].needsUpdate=true}}}
const sparks=pool(1400,true),smoke=pool(420,false);
const conf=(()=>{const n=360,m=new THREE.InstancedMesh(new THREE.PlaneGeometry(.26,.16),new THREE.MeshStandardMaterial({side:2,roughness:.5}),n),P=Array.from({length:n},()=>({l:0,x:0,y:-99,z:0,vx:0,vy:0,vz:0,r:0,w:0})),d=new THREE.Object3D(),C=['#ff4a3d','#14bdb6','#ffc83d','#fff1d6','#ff7fae'].map(c=>new THREE.Color(c));m.frustumCulled=false;for(let i=0;i<n;i++)m.setColorAt(i,C[i%5]);scene.add(m);let i=0;
 return{burst(x,y,z,k,p=10){for(let j=0;j<k;j++){const a=P[i=(i+1)%n],t=random()*PI*2,q=sqrt(random())*p;Object.assign(a,{l:3.5,x,y,z,vx:cos(t)*q,vz:sin(t)*q,vy:rnd(.5,1.5)*p,r:random()*6,w:rnd(-12,12)})}},
 tick(dt){for(let j=0;j<n;j++){const a=P[j];if(a.l>0){a.l-=dt;const f=Math.exp(-1.6*dt);a.vx*=f;a.vz*=f;a.vy=max(a.vy-14*dt,-3);a.x+=(a.vx+sin(a.r)*.8)*dt;a.y+=a.vy*dt;a.z+=a.vz*dt;a.r+=a.w*dt;d.position.set(a.x,a.y,a.z);d.rotation.set(a.r,a.r*.7,a.r*.4);d.scale.setScalar(min(1,a.l*2))}else d.scale.setScalar(0);d.updateMatrix();m.setMatrixAt(j,d.matrix)}m.instanceMatrix.needsUpdate=true}}})();
const Fx={burst(x,y,z,n,o={}){for(let i=0;i<n;i++){const a=random()*PI*2,p=rnd(.3,1)*(o.p||9);sparks.add(x,y,z,cos(a)*p,rnd(.1,1)*(o.up||o.p||9),sin(a)*p,{c:Array.isArray(o.c)?o.c[i%o.c.length]:o.c||'#ffc25a',k:o.k||3,l:rnd(.3,.8)*(o.l||1),s:o.s||.32,g:o.g??16})}},
 puff(x,y,z,n,o={}){for(let i=0;i<n;i++){const a=random()*PI*2,p=rnd(.2,1)*(o.p||3);smoke.add(x+rnd(-.3,.3),y,z+rnd(-.3,.3),cos(a)*p,rnd(.3,1)*(o.up||1.5),sin(a)*p,{c:o.c||'#e8d9cf',a:o.a||.4,l:rnd(.4,.9)*(o.l||1),s:rnd(.5,1)*(o.s||1),g:o.g??-1,gr:1.6,d:2.5})}},
 splash(x,z){for(let i=0;i<70;i++){const a=random()*PI*2,p=rnd(1,6);smoke.add(x+cos(a),-3.8,z+sin(a),cos(a)*p,rnd(5,19),sin(a)*p,{c:random()<.5?'#dff6ff':'#8fd3e8',a:.85,l:rnd(.7,1.4),s:rnd(.25,.7),g:22,d:.4})}for(let i=0;i<24;i++){const a=i/24*PI*2;smoke.add(x+cos(a)*1.5,-3.7,z+sin(a)*1.5,cos(a)*9,.6,sin(a)*9,{c:'#e8faff',a:.6,l:.9,s:1.3,g:0,d:2,gr:1})}},
 fw(){const x=rnd(-40,40),y=rnd(24,40),z=rnd(-70,-40),c=[['#ff5a4a','#ffd27a'],['#4fe8dc','#fff'],['#ffc83d','#ff7fae'],['#ff86c0','#fff0c0']][floor(random()*4)];for(let i=0;i<90;i++){const u=rnd(-1,1),a=random()*PI*2,r=sqrt(1-u*u),p=rnd(13,16);sparks.add(x,y,z,cos(a)*r*p,u*p,sin(a)*r*p,{c:c[i%2],k:4,l:rnd(1,1.8),s:1.2,g:5,d:1.1})}Snd.fw()}};

// ---------- LJUD: allt är syntetiserat, inga ljudfiler ----------
const Snd=(()=>{
let C,mst,mus,nz,eng=[],on=true,next=0,step=0,rate=1,playing=false;
const N=n=>440*2**((n-69)/12);
function init(){ if(C){C.resume();return} try{C=new(window.AudioContext||window.webkitAudioContext)()}catch{return}
 const cp=C.createDynamicsCompressor(); mst=C.createGain();mst.gain.value=Spelhallen.isMuted()?0:.8;mst.connect(cp).connect(C.destination);
 mus=C.createGain();mus.gain.value=.3;mus.connect(mst);
 nz=C.createBuffer(1,C.sampleRate,C.sampleRate);const d=nz.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
 for(let i=0;i<2;i++){const o=C.createOscillator(),o2=C.createOscillator(),f=C.createBiquadFilter(),g=C.createGain();o.type='sawtooth';o2.type='triangle';f.type='lowpass';f.frequency.value=300;g.gain.value=0;o.connect(f);o2.connect(f);f.connect(g).connect(mst);o.start();o2.start();eng.push({o,o2,f,g})}
 next=C.currentTime+.1;setInterval(sched,60)}
function tone(f,t,d,ty,v,out=mst,f2){const o=C.createOscillator(),g=C.createGain();o.type=ty;o.frequency.setValueAtTime(f,t);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t+d);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.008);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g).connect(out);o.start(t);o.stop(t+d+.02)}
function noise(t,d,v,f0,f1,q=1,ty='bandpass',out=mst){const s=C.createBufferSource(),f=C.createBiquadFilter(),g=C.createGain();s.buffer=nz;s.loop=true;f.type=ty;f.Q.value=q;f.frequency.setValueAtTime(f0,t);f.frequency.exponentialRampToValueAtTime(f1,t+d);g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+d);s.connect(f).connect(g).connect(out);s.start(t,Math.random()*.5);s.stop(t+d+.02)}
// Egen liten tivolivals. Ackord per takt + melodi i åttondelar (0 = paus)
const Ch=[[48,64,67],[43,64,67],[41,65,69],[43,65,71],[48,64,67],[45,64,69],[50,65,69],[43,65,71],[48,64,67],[52,68,71],[45,64,69],[41,65,69],[48,64,67],[43,65,71],[48,64,67],[43,65,71],
 [41,65,69],[43,65,71],[40,64,67],[45,64,69],[50,66,69],[50,66,72],[43,67,71],[43,65,71],[48,64,67],[43,64,67],[41,65,69],[42,66,69],[43,64,67],[43,65,71],[48,64,67],[48,64,67]];
const Me=[76,0,79,78,79,0, 84,0,79,0,76,0, 77,0,81,80,81,0, 79,0,0,0,74,0, 76,0,79,78,79,0, 88,0,84,0,81,0, 81,83,84,83,81,77, 79,0,0,0,0,0, 76,0,79,78,79,0, 83,0,80,0,76,0, 81,0,84,83,84,0, 81,0,77,0,72,0, 79,0,76,79,84,0, 83,0,79,81,83,0, 84,0,0,79,76,79, 84,0,0,0,0,0,
 81,81,84,0,81,0, 79,79,83,0,79,0, 76,79,84,0,79,0, 76,0,72,0,0,0, 78,78,81,0,78,0, 84,0,81,0,78,0, 79,81,83,84,86,88, 86,0,83,0,79,0, 76,0,79,78,79,0, 84,0,88,0,84,0, 81,83,84,0,81,0, 78,81,84,0,81,0, 79,84,88,0,84,0, 86,0,83,0,79,83, 84,0,88,0,84,0, 84,0,0,0,0,0];
function sched(){ if(C.state!=='running')return; if(next<C.currentTime-.3)next=C.currentTime+.05;
 while(next<C.currentTime+.18){const e=60/176/2/rate; if(playing&&on){const bar=(step/6|0)%32,b=step%6,c=Ch[bar],t=next;
  if(b===0){tone(N(c[0]),t,.34,'triangle',.5,mus);tone(N(c[0]-12),t,.25,'sine',.45,mus);noise(t,.09,.25,160,60,1,'lowpass',mus)}
  if(b===2||b===4){tone(N(c[1]),t,.13,'square',.09,mus);tone(N(c[2]),t,.13,'square',.09,mus);noise(t,.04,.12,7000,6000,1,'highpass',mus)}
  const m=Me[bar*6+b]; if(m){let l=1;while(l<6-b&&!Me[bar*6+b+l])l++;const d=Math.min(l*e*1.05,.6);tone(N(m),t,d,'square',.12,mus);tone(N(m)*1.006,t,d,'triangle',.24,mus);tone(N(m+12),t,d*.7,'sine',.1,mus)}
  if((step/192|0)%2&&b%2===1)tone(N(c[1+(b>>1)%2]+24),t,.09,'triangle',.13,mus)} step++;next+=e}}
const S={init,vol(){const v=Spelhallen.isMuted()?0:.8;if(C&&mst.gain.value!==v)mst.gain.value=v},get muted(){return !on},toggle(){on=!on;return on},music(p,r=1){playing=p;rate=r},
 engine(i,sp,bo,act){if(!C)return;const e=eng[i],t=C.currentTime,f=46+sp*5.2+bo*30+i*7;e.o.frequency.setTargetAtTime(f,t,.05);e.o2.frequency.setTargetAtTime(f*2.01,t,.05);e.f.frequency.setTargetAtTime(240+sp*45+bo*900,t,.06);e.g.gain.setTargetAtTime(act?.035+Math.min(sp,20)*.0022+bo*.03:0,t,.08)}};
const fx={hit(p=1){const t=C.currentTime;noise(t,.16+.1*p,.7*p,900,120,.7,'lowpass');tone(170,t,.22,'sine',.7*p,mst,45);tone(520+Math.random()*200,t,.1,'triangle',.18*p,mst,220)},
 wall(p=.5){const t=C.currentTime;tone(240,t,.12,'triangle',.3*p,mst,110);noise(t,.08,.25*p,500,150,1,'lowpass')},
 turbo(){noise(C.currentTime,.45,.32,500,3200,1.2)},hop(){tone(260,C.currentTime,.18,'square',.09,mst,620)},land(){noise(C.currentTime,.1,.25,300,80,1,'lowpass')},
 pick(){const t=C.currentTime;[72,76,79,84].forEach((n,i)=>tone(N(n),t+i*.05,.16,'triangle',.25))},ticket(){const t=C.currentTime;tone(N(88),t,.09,'square',.1);tone(N(93),t+.07,.22,'square',.1)},
 punch(){noise(C.currentTime,.25,.35,2500,300,1);tone(120,C.currentTime,.2,'sawtooth',.2,mst,500)},boom(){const t=C.currentTime;noise(t,.7,1,1400,60,.5,'lowpass');tone(110,t,.6,'sine',.9,mst,28);for(let i=0;i<8;i++)noise(t+.05+Math.random()*.4,.04,.25,3000,1500,3)},
 grow(){tone(120,C.currentTime,.5,'square',.13,mst,480)},shield(){tone(400,C.currentTime,.5,'sine',.3,mst,1200)},splat(){noise(C.currentTime,.25,.4,900,150,2)},
 pin(){const t=C.currentTime;[90,86,90].forEach((n,i)=>tone(N(n),t+i*.045,.12,'square',.1));tone(200,t,.12,'sine',.4,mst,80)},
 splash(){const t=C.currentTime;noise(t,.9,.8,2200,250,.5,'lowpass');noise(t+.1,.6,.3,5000,900,1);tone(300,t,.35,'sine',.3,mst,70)},
 crumble(){noise(C.currentTime,.35,.3,400,100,1.5)},cnt(hi){tone(N(hi?84:72),C.currentTime,hi?.6:.2,'square',.16);tone(N(hi?91:79),C.currentTime,hi?.6:.2,'triangle',.2)},
 ui(){tone(N(79),C.currentTime,.07,'triangle',.2)},ok(){const t=C.currentTime;tone(N(79),t,.09,'triangle',.25);tone(N(84),t+.07,.16,'triangle',.25)},
 win(){const t=C.currentTime;[[67,0],[72,.13],[76,.26],[79,.39],[76,.58],[79,.7],[84,.84]].forEach(([n,d],i)=>{for(const k of[0,4,7])tone(N(n+(k?k-12:0)),t+d,i>5?1.1:.2,k?'triangle':'square',k?.12:.14)});crowd()},
 fw(){const t=C.currentTime;tone(500,t,.3,'sine',.06,mst,1500);noise(t+.3,.5,.3,1800,200,.6,'lowpass')}};
function crowd(){const t=C.currentTime;for(let i=0;i<3;i++)noise(t+i*.1,1.6,.16,700+i*300,1100+i*250,.8)}
for(const k in fx)S[k]=(...a)=>{if(C&&C.state==='running')fx[k](...a)};
return S})();

// ---------- KONTROLLER ----------
// Varje enhet normaliseras till {x,y, a,b,x_,y_,start + kanter}. a=✕/A b=○/B u=□/X t=△/Y
const Inp=(()=>{const D={},keys=new Set,hit=new Set;
addEventListener('keydown',e=>{if(!e.repeat){keys.add(e.code);hit.add(e.code)}if(/Arrow|Space|Enter|Tab|Backspace/.test(e.code))e.preventDefault();Snd.init()});
addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>keys.clear());addEventListener('pointerdown',()=>{Snd.init();hit.add('CLICK')});
const KB={kb1:{l:'KeyA',r:'KeyD',up:'KeyW',dn:'KeyS',a:'Space',b:'KeyQ',u:'KeyE',t:'KeyR',start:'Escape'},kb2:{l:'ArrowLeft',r:'ArrowRight',up:'ArrowUp',dn:'ArrowDown',a:'Enter',b:'ShiftRight',u:'Minus',t:'Backspace',start:'KeyP'}};
const B=['a','b','u','t','start','l','r','up','dn'];
function upd(id,s,name,pad){const d=D[id]||(D[id]={id,p:{},at:{}});d.name=name;d.pad=pad;d.live=true;d.x=s.x;d.y=s.y;d.e={};for(const k of B){d.e[k]=!!s[k]&&!d.p[k];if(d.e[k])d.at[k]=performance.now();d.p[k]=!!s[k]}d.s=s}
return{D,poll(){for(const k in D)D[k].live=false;
 for(const id in KB){const m=KB[id],s={},on=k=>keys.has(m[k])||hit.has(m[k]);for(const k of B)s[k]=on(k);if(id==='kb1'&&hit.has('CLICK')&&S.state==='title')s.a=true;s.x=(s.r?1:0)-(s.l?1:0);s.y=(s.dn?1:0)-(s.up?1:0);const h=hypot(s.x,s.y);if(h>1){s.x/=h;s.y/=h}upd(id,s,id==='kb1'?'Tangentbord (WASD)':'Tangentbord (pilar)')}hit.clear();
 let gps=[];try{gps=[...navigator.getGamepads()]}catch{}
 for(const g of gps){if(!g||!g.connected)continue;const sony=/054c|sony|dualshock|dualsense|ps4|^wireless controller/i.test(g.id),std=g.mapping==='standard',bt=i=>{const b=g.buttons[i];return !!b&&(b.pressed||b.value>.4)},ax=i=>g.axes[i]||0;
  if(g.buttons.length<6||/motion|touchpad/i.test(g.id))continue;
  const s={a:bt(0)||bt(7)||(!std&&bt(5)),b:bt(1)||bt(4),start:bt(9)};if(sony&&!std){s.u=bt(3);s.t=bt(2)}else{s.u=bt(2)||(std&&bt(5));s.t=bt(3)}
  let x=ax(0),y=ax(1);const h=hypot(x,y);if(h<.2)x=y=0;else{const k=min(1,(h-.2)/.72)/h;x*=k;y*=k}
  let l=std&&bt(14),r=std&&bt(15),u=std&&bt(12),d=std&&bt(13);if(!std&&g.axes.length>=8){l=ax(6)<-.5;r=ax(6)>.5;u=ax(7)<-.5;d=ax(7)>.5}
  if(l)x=-1;if(r)x=1;if(u)y=-1;if(d)y=1;s.x=x;s.y=y;const pd=D['gp'+g.index]?.p||{};s.l=x<(pd.l?-.35:-.6);s.r=x>(pd.r?.35:.6);s.up=y<(pd.up?-.35:-.6);s.dn=y>(pd.dn?.35:.6);
  upd('gp'+g.index,s,sony?'PS4-kontroll':/28de|steam|valve/i.test(g.id)?'Steam Deck':'Handkontroll',g)}},
 all(){return Object.values(D).filter(d=>d.live)},
 // Steam kan visa samma fysiska kontroll två gånger; samtidiga tryck räknas därför som en och samma.
 twin(d,taken){return taken.some(o=>o&&o!==d.id&&D[o]&&abs((D[o].at.a||0)-(d.at.a||-1e9))<110)},
 rumble(id,a,ms){const d=D[id],v=d&&d.pad&&d.pad.vibrationActuator;if(v&&v.playEffect)try{v.playEffect('dual-rumble',{duration:ms,strongMagnitude:min(1,a),weakMagnitude:min(1,a*.7)}).catch(()=>{})}catch{}}}})();

// ---------- BANOR ----------
const HX=1.92,HW=HX*sqrt(3),HR=HX*1.5,stage={knuff:new THREE.Group(),boll:new THREE.Group(),jakt:new THREE.Group()};
for(const k in stage){stage[k].visible=false;scene.add(stage[k])}
const FX=17,FZ=10.5,FC=5,JR=14.5;
function cv(w,h,f){const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t}
function starPath(g,x,y,R,r,n=5){g.beginPath();for(let i=0;i<n*2;i++){const a=i*PI/n-PI/2,q=i%2?r:R;g.lineTo(x+cos(a)*q,y+sin(a)*q)}g.closePath()}
function planks(g,w,h,cs,ph=32){let s=3;const rr=()=>(s=(s*16807)%2147483647)/2147483647;for(let y=0;y<h;y+=ph){let x=-rr()*300;while(x<w){const l=180+rr()*260;g.fillStyle=cs[floor(rr()*cs.length)];g.fillRect(x,y,l,ph);g.globalAlpha=.09;for(let i=0;i<5;i++){g.fillStyle=rr()<.5?'#000':'#fff';g.fillRect(x+rr()*l*.4,y+rr()*ph,l*(.3+rr()*.5),1.5)}g.globalAlpha=1;g.fillStyle='#0005';g.fillRect(x,y,2,ph);g.fillRect(x,y,l,1.5);x+=l}}}
function rrShape(hx,hz,r){const s=new THREE.Shape();s.moveTo(-hx+r,-hz);s.lineTo(hx-r,-hz);s.absarc(hx-r,-hz+r,r,-PI/2,0);s.lineTo(hx,hz-r);s.absarc(hx-r,hz-r,r,0,PI/2);s.lineTo(-hx+r,hz);s.absarc(-hx+r,hz-r,r,PI/2,PI);s.lineTo(-hx,-hz+r);s.absarc(-hx+r,-hz+r,r,PI,PI*1.5);return s}
class Loop extends THREE.Curve{constructor(p){super();this.p=p}getPoint(t,o=V3()){const n=this.p.length,f=((t%1)+1)%1*n,i=floor(f)%n;return o.lerpVectors(this.p[i],this.p[(i+1)%n],f-floor(f))}}
const tiles=[],pins=[],bulbGeo=new THREE.IcosahedronGeometry(.13,1);let hexM,disc,tileD=new THREE.Object3D(),goals=[],ball;
function floorMesh(shape,tex,hx,hz){const g=new THREE.ShapeGeometry(shape,24),p=g.attributes.position,uv=g.attributes.uv;for(let i=0;i<p.count;i++)uv.setXY(i,(p.getX(i)+hx)/(2*hx),(p.getY(i)+hz)/(2*hz));const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({map:tex,roughness:.42,metalness:0,envMapIntensity:.7}));m.rotation.x=-PI/2;m.receiveShadow=true;return m}
function skirt(gr,shape,y=-1.6){const g=new THREE.ExtrudeGeometry(shape,{depth:1.55,bevelEnabled:true,bevelSize:.35,bevelThickness:.05,bevelSegments:1,curveSegments:20});const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:'#24365f',roughness:.5}));m.rotation.x=-PI/2;m.position.y=y-.06;gr.add(m)}
function rail(gr,pts,gap){const c=new Loop(pts),L=c.getLength(),seg=Math.round(L/1.6)*2,cs=['#ff4a3d','#fff1d6'].map(x=>new THREE.MeshPhysicalMaterial({color:x,roughness:.35,clearcoat:.7}));const by=[[],[]];
 for(let i=0;i<seg;i++){const a=c.getPointAt(i/seg),b=c.getPointAt((i+1)/seg),m=a.clone().add(b).multiplyScalar(.5);if(gap&&gap(m))continue;by[i%2].push([a,b])}
 by.forEach((l,k)=>{const m=new THREE.InstancedMesh(new THREE.CapsuleGeometry(.42,1,3,10),cs[k],l.length),d=new THREE.Object3D();l.forEach(([a,b],i)=>{d.position.copy(a).add(b).multiplyScalar(.5);d.position.y=.42;d.quaternion.setFromUnitVectors(V3(0,1,0),b.clone().sub(a).normalize());d.scale.set(1,a.distanceTo(b)/1.55,1);d.updateMatrix();m.setMatrixAt(i,d.matrix)});m.receiveShadow=true;gr.add(m)});
 const n=Math.round(L/1.1),li=[];for(let i=0;i<n;i++){const p=c.getPointAt(i/n);if(!(gap&&gap(p)))li.push(p)}const bm=[0,1].map(h=>{const q=li.filter((_,i)=>i%2===h),m=new THREE.InstancedMesh(bulbGeo,park['str'+h],q.length),d=new THREE.Object3D();q.forEach((p,i)=>{d.position.set(p.x,.92,p.z);d.updateMatrix();m.setMatrixAt(i,d.matrix);m.setColorAt(i,new THREE.Color('#ffc46b'))});gr.add(m)})}
function legs(gr,l){const m=new THREE.InstancedMesh(new THREE.CylinderGeometry(.5,.6,5,12),new THREE.MeshStandardMaterial({color:'#5d3a28'}),l.length),d=new THREE.Object3D();l.forEach(([x,z],i)=>{d.position.set(x,-4,z);d.updateMatrix();m.setMatrixAt(i,d.matrix)});gr.add(m)}
function buildStages(){
 // Knuff
 for(let q=-3;q<=3;q++)for(let r=-3;r<=3;r++){const k=max(abs(q),abs(r),abs(q+r));if(k<=3)tiles.push({x:HW*(q+r/2),z:HR*r,k,s:0,t:0,y:0,vy:0,d:random(),c:new THREE.Color(k===3?'#ff6a55':k===2?'#fff1d6':k===1?'#2fc4bb':'#ffc83d')})}
 hexM=inst('hex',tiles.map(t=>[t.x,0,t.z]),{dyn:1});hexM.children.forEach(m=>{m.material=m.material.clone();tiles.forEach((t,i)=>m.setColorAt(i,t.c))});stage.knuff.add(hexM);
 // Krockboll
 const s=rrShape(FX+.35,FZ+.35,FC+.35);
 stage.boll.add(floorMesh(s,cv(2048,1280,(g,w,h)=>{planks(g,w,h,['#c98a4e','#bf7f45','#d39658','#b97840']);const k=w/(2*FX+.7),X=x=>w/2+x*k,Y=z=>h/2+z*(h/(2*FZ+.7)),kz=h/(2*FZ+.7);
  for(const[d,c]of[[-1,'#ff3527'],[1,'#0fb8b0']]){g.fillStyle=c;g.globalAlpha=.42;g.fillRect(d<0?0:X(FX-6),0,X(-FX+6),h);g.globalAlpha=.9;g.fillRect(d<0?X(-FX-.4):X(FX-2.6),Y(-3.6),3*k,7.2*kz)}
  g.globalAlpha=1;g.strokeStyle='#fff1d6';g.lineWidth=12;g.strokeRect(X(-FX+6),-20,X(FX-6)-X(-FX+6),h+40);g.beginPath();g.moveTo(w/2,0);g.lineTo(w/2,h);g.stroke();for(const x of[-FX,FX])g.strokeRect(X(x-2.6),Y(-3.6),5.2*k,7.2*kz);
  g.fillStyle='#1f3a68';g.beginPath();g.arc(w/2,h/2,4*k,0,7);g.fill();g.stroke();g.fillStyle='#ffc83d';starPath(g,w/2,h/2,3.1*k,1.4*k);g.fill()}),FX+.35,FZ+.35));skirt(stage.boll,s);
 rail(stage.boll,rrShape(FX+.42,FZ+.42,FC+.42).getPoints(14).map(p=>V3(p.x,0,p.y)),p=>abs(p.x)>FX-.2&&abs(p.z)<3.7);
 legs(stage.boll,[[-13,-8],[0,-9],[13,-8],[-13,8],[0,9],[13,8]]);
 for(const d of[-1,1]){const g=mk('goal',{cast:true,paint:PAINT[d<0?0:1]});g.position.set(d*(FX+.1),0,0);g.rotation.y=-d*PI/2;stage.boll.add(g);const e=new THREE.Mesh(new THREE.BoxGeometry(3,1.5,7.6),new THREE.MeshStandardMaterial({color:'#24365f',roughness:.5}));e.position.set(d*(FX+1.5),-.8,0);stage.boll.add(e)}
 ball={o:mk('ball',{cast:true}),x:0,y:1.3,z:0,vx:0,vy:0,vz:0,r:1.3};stage.boll.add(ball.o);
 // Biljettjakten
 const c2=new THREE.Shape();c2.absarc(0,0,JR+.35,0,PI*2);
 stage.jakt.add(floorMesh(c2,cv(1600,1600,(g,w,h)=>{const n=24;for(let i=0;i<n;i++){g.fillStyle=i%2?'#e9d3ae':'#c4473d';g.beginPath();g.moveTo(w/2,h/2);g.arc(w/2,h/2,w,i/n*PI*2,(i+1)/n*PI*2);g.fill()}const ring=(r,c,l)=>{g.strokeStyle=c;g.lineWidth=l;g.beginPath();g.arc(w/2,h/2,r*w/2,0,7);g.stroke()};ring(.93,'#1f3a68',70);ring(.93,'#ffc83d',10);for(let i=0;i<32;i++){const a=i/32*PI*2;g.fillStyle='#fff1d6';starPath(g,w/2+cos(a)*.93*w/2,h/2+sin(a)*.93*h/2,20,9);g.fill()}ring(.52,'#ffc83d',12);ring(.30,'#1f3a68',26)}),JR+.35,JR+.35));skirt(stage.jakt,c2);
 rail(stage.jakt,Array.from({length:96},(_,i)=>V3(cos(i/96*PI*2)*(JR+.42),0,sin(i/96*PI*2)*(JR+.42))));legs(stage.jakt,[0,1,2,3,4,5].map(i=>[cos(i*PI/3)*11,sin(i*PI/3)*11]));
 disc=new THREE.Mesh(new THREE.CylinderGeometry(3.9,4.05,.1,64),[new THREE.MeshStandardMaterial({color:'#ffc83d',metalness:.8,roughness:.3}),new THREE.MeshStandardMaterial({roughness:.3,map:cv(512,512,(g,w)=>{g.fillStyle='#1f3a68';g.fillRect(0,0,w,w);g.strokeStyle='#ffc83d';g.lineWidth=22;for(let i=0;i<8;i++){g.beginPath();for(let t=0;t<30;t++){const a=i/8*PI*2+t*.05,r=30+t*7.4;g.lineTo(w/2+cos(a)*r,w/2+sin(a)*r)}g.stroke()}g.fillStyle='#fff1d6';starPath(g,w/2,w/2,70,30);g.fill()})}),new THREE.MeshStandardMaterial()]);disc.position.y=-.02;disc.receiveShadow=true;stage.jakt.add(disc);
 for(let i=0;i<3;i++){const a=i/3*PI*2+PI/6,o=mk('pin',{cast:true});o.position.set(cos(a)*8.6,0,sin(a)*8.6);stage.jakt.add(o);pins.push({x:o.position.x,z:o.position.z,o,p:0})}
}
// ---------- BILAR ----------
const CH=['fox','bear','frog','bunny'],CN={fox:'Räven',bear:'Björnen',frog:'Grodan',bunny:'Kaninen'};
const radial=cv(128,128,g=>{const d=g.createRadialGradient(64,64,0,64,64,64);d.addColorStop(0,'#fff');d.addColorStop(1,'#000');g.fillStyle=d;g.fillRect(0,0,128,128)}),flameG=new THREE.ConeGeometry(.17,1.5,12,1,true).rotateX(-PI/2).translate(0,0,-.75);
class Car{constructor(i){this.i=i;this.g=new THREE.Group;this.b=new THREE.Group;this.g.add(this.b);this.b.add(mk('car',{cast:true,paint:PAINT[i]}));scene.add(this.g);
  this.ring=new THREE.Mesh(new THREE.RingGeometry(1.62,1.82,48),new THREE.MeshBasicMaterial({color:new THREE.Color(PCOL[i]).multiplyScalar(1.5),transparent:true,opacity:.9,depthWrite:false}));this.ring.rotation.x=-PI/2;this.ring.renderOrder=1;scene.add(this.ring);
  this.beam=new THREE.Mesh(new THREE.PlaneGeometry(4.4,6),new THREE.MeshBasicMaterial({map:radial,color:'#6b5230',transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}));this.beam.rotation.x=-PI/2;this.beam.position.set(0,.03,3.6);this.g.add(this.beam);
  this.fl=[-.36,.36].map(x=>{const m=new THREE.Mesh(flameG,new THREE.MeshBasicMaterial({color:new THREE.Color('#ff9a3c').multiplyScalar(3),transparent:true,opacity:.85,blending:THREE.AdditiveBlending,depthWrite:false}));m.position.set(x,.62,-1.5);this.b.add(m);return m});
  this.bub=new THREE.Mesh(new THREE.SphereGeometry(2.05,32,20),new THREE.MeshPhysicalMaterial({color:'#9fefff',transparent:true,opacity:.26,roughness:.05,metalness:.1,emissive:'#3fc8e8',emissiveIntensity:.35,depthWrite:false}));this.bub.position.y=1;this.g.add(this.bub);
  this.tag=new THREE.Sprite(new THREE.SpriteMaterial({map:cv(128,160,(g,w)=>{g.fillStyle=PCOL[i];g.beginPath();g.roundRect(8,8,112,104,34);g.fill();g.beginPath();g.moveTo(40,108);g.lineTo(64,150);g.lineTo(88,108);g.fill();g.fillStyle='#fff';g.font='900 82px "Baloo 2",sans-serif';g.textAlign='center';g.fillText(i+1,64,90)}),depthTest:false,transparent:true}));this.tag.scale.set(1.2,1.5,1);this.tag.position.y=4.3;this.tag.renderOrder=9;this.g.add(this.tag);
  this.setCh(CH[i]);this.spawn(0,0,0)}
 setCh(c){if(this.ch===c)return;this.ch=c;if(this.drv)this.b.remove(this.drv,this.head);this.drv=mk(c+'_body',{cast:true,paint:PAINT[this.i]});this.head=mk(c+'_head',{cast:true,paint:PAINT[this.i]});this.head.position.set(0,1.55,-.42);this.b.add(this.drv,this.head)}
 spawn(x,z,a){Object.assign(this,{x,y:0,z,vx:0,vy:0,vz:0,a,av:0,r:1.42,m:1,boost:1,on:false,item:null,giant:0,shield:0,stick:0,stun:0,hopT:0,out:false,outT:0,air:false,sz:1,tx:0,tz:0,sq:0,sqv:0,inp:{x:0,y:0},joy:0,flat:0})}
 get sp(){return hypot(this.vx,this.vz)}
 step(dt,md){const c=this,I=c.inp,fx=sin(c.a),fz=cos(c.a);c.stun=max(0,c.stun-dt);c.hopT-=dt;c.giant=max(0,c.giant-dt);c.shield=max(0,c.shield-dt);c.stick=max(0,c.stick-dt);c.flat=max(0,c.flat-dt);
  c.r=c.giant?2.15:1.42;c.m=c.giant?2.8:1;const fl=c.out?-99:md.floor(c.x,c.z),gr=c.y<=fl+.02&&fl>-9;
  const mag=min(1,hypot(I.x,I.y)),ctl=c.stun>0?.18:1;let al=0;
  if(mag>.05&&!c.out){const ta=atan2(I.x,I.y);let d=ta-c.a;d=atan2(sin(d),cos(d));al=cos(d);const want=clamp(d*9,-6.6,6.6)*ctl;c.av=damp(c.av,want,c.stun>0?2:14,dt)}else c.av=damp(c.av,0,c.stun>0?1.6:9,dt);
  c.a+=c.av*dt;
  const wasOn=c.on;c.on=!!I.a&&c.boost>(wasOn?0:.12)&&c.stun<=0&&!c.out;if(c.on&&!wasOn){c.vx+=fx*4.5;c.vz+=fz*4.5;c.boost-=.07;if(!demo)Snd.turbo()}
  c.boost=clamp(c.boost+(c.on?-.62:.21)*dt,0,1);
  if(gr){const slow=c.stick>0?.42:1,f=(c.on?41:mag*lerp(.35,1,max(0,al))*25)*ctl*slow;c.vx+=fx*f*dt;c.vz+=fz*f*dt;
   let vf=c.vx*fx+c.vz*fz,vs=c.vx*fz-c.vz*fx;vf*=Math.exp(-(c.stun>0?2:c.on?1.95:1.75)/slow*dt);vs*=Math.exp(-(c.stun>0?2:4.2)*dt);c.vx=fx*vf+fz*vs;c.vz=fz*vf-fx*vs;
   if(abs(vs)>5&&random()<.35)Fx.puff(c.x-fx,c.y+.15,c.z-fz,1,{a:.22,s:.8})}
  if(I.eb&&gr&&c.hopT<=0&&c.stun<=.05&&!c.out){c.vy=9.6;c.hopT=.85;c.sqv=5;if(!demo)Snd.hop();Fx.puff(c.x,.1,c.z,8,{p:4})}
  if(I.eu&&c.item&&!c.out&&c.stun<=0)useItem(c);
  c.x+=c.vx*dt;c.z+=c.vz*dt;c.y+=c.vy*dt;c.vy-=27*dt;const f2=c.out?-99:md.floor(c.x,c.z);
  if(f2>-9&&c.y<=f2&&c.y>f2-.7){if(c.vy<-6){c.sqv=-6;if(!demo)Snd.land();Fx.puff(c.x,.1,c.z,6,{p:4})}c.y=f2;c.vy=max(0,c.vy);c.air=false}else c.air=c.y>f2+.05;
  if(c.y<-.7&&!c.out){c.out=true;c.outT=0}
  if(c.out){c.outT+=dt;c.vx*=Math.exp(-dt);c.vz*=Math.exp(-dt);if(c.y<-4.2&&!c.wet){c.wet=true;Fx.splash(c.x,c.z);if(!demo)Snd.splash()}if(c.y<-9)c.y=-9,c.vy=0}else c.wet=false;
  md.confine(c,c.r,false)}
 draw(dt,t){const c=this,fx=sin(c.a),fz=cos(c.a),ax=(c.vx-(c.px||0))/max(dt,.004),az=(c.vz-(c.pz||0))/max(dt,.004);c.px=c.vx;c.pz=c.vz;
  const lf=clamp((ax*fx+az*fz)*-.006,-.2,.2)-(c.on?.09:0),ls=clamp(c.av*c.sp*-.0032,-.2,.2);c.tx=damp(c.tx,lf+(c.air?clamp(-c.vy*.03,-.3,.3):0),9,dt);c.tz=damp(c.tz,-ls,9,dt);
  c.sqv+=(-c.sq*260-c.sqv*13)*min(dt,.03);c.sq=clamp(c.sq+c.sqv*min(dt,.03),-.35,.35);c.sz=damp(c.sz,c.giant?1.55:1,9,dt);
  c.g.position.set(c.x,c.y,c.z);c.g.rotation.y=c.a;c.b.rotation.set(c.tx+(c.out?min(c.outT*1.6,1.2):0),0,c.tz+sin(t*31)*.006);const k=c.flat>0?.45:1;c.b.scale.set(c.sz*(1-c.sq*.4)*(2-k)**.4,c.sz*(1+c.sq)*k,c.sz*(1-c.sq*.4)*(2-k)**.4);
  c.b.position.y=c.joy?abs(sin(t*7+c.i))*.5:0;
  const o=cars[1-c.i];let la=atan2(o.x-c.x,o.z-c.z)-c.a;la=clamp(atan2(sin(la),cos(la)),-.9,.9);if(c.joy||S.state==='lobby')la=sin(t*1.5+c.i)*.25;c.hy=damp(c.hy||0,la,6,dt);c.head.rotation.set(sin(t*5+c.i*2)*.04-c.tx*1.4+(c.stun>0?sin(t*28)*.25:0),c.hy,-c.tz*1.8+(c.stun>0?cos(t*24)*.25:0));c.drv.rotation.z=-c.tz*.5;
  c.fl.forEach((m,i)=>{m.visible=c.on;m.scale.set(1,1,rnd(.7,1.4))});if(c.on&&dt>0){const w=c.sz;sparks.add(c.x-fx*2*w,c.y+.62*w,c.z-fz*2*w,c.vx*.2-fx*5+rnd(-1,1),rnd(0,2),c.vz*.2-fz*5+rnd(-1,1),{c:'#ffa040',k:3,l:.4,s:.6,g:2})}
  if(c.sp>9&&random()<.12&&dt>0)sparks.add(c.x-fx*1.3,c.y+2.9*c.sz,c.z-fz*1.3,rnd(-2,2),rnd(1,4),rnd(-2,2),{c:'#bfe6ff',k:4,l:.25,s:.22});
  c.bub.visible=c.shield>0&&(c.shield>1.2||sin(t*30)>0);c.bub.scale.setScalar(c.sz*(1+sin(t*6)*.025));if(c.y>99)c.y=99;const fl=c.out?-99:mode?mode.floor(c.x,c.z):0;c.ring.visible=fl>-9&&S.state!=='title';c.ring.position.set(c.x,.045,c.z);c.ring.scale.setScalar(c.sz*(1-min(.3,c.y*.1)));c.ring.material.opacity=c.stick>0?.3:.9;c.beam.visible=c.y<.4&&fl>-9;c.tag.visible=tagT>0&&S.state!=='lobby'&&!demo;c.tag.position.y=4.2*c.sz+sin(t*4)*.12}}
// ---------- SAKER ----------
const ITN={glove:'Boxhandske',popcorn:'Popcornbomb',giant:'Jättebil',candy:'Sockervadd',shield:'Bubbla'},ITEMS=Object.keys(ITN),icons={};
let gifts=[],shots=[],pud=[],giftT=4,tix=[];
const drop=o=>scene.remove(o.o);
function clearThings(){[...gifts,...shots,...pud,...tix].forEach(drop);gifts=[];shots=[];pud=[];tix=[];giftT=3.5}
function freeSpot(m=2.5){for(let i=0;i<40;i++){const[x,z]=mode.spot();if(mode.floor(x,z)<-9)continue;if(cars.some(c=>hypot(c.x-x,c.z-z)<m+1))continue;if(mode===MD.jakt&&pins.some(p=>hypot(p.x-x,p.z-z)<2.6))continue;return[x,z]}return[0,0]}
function useItem(c){const fx=sin(c.a),fz=cos(c.a),it=c.item;c.item=null;const snd=!demo;
 if(it==='glove'){const o=mk('glove',{cast:true});o.rotation.y=c.a;scene.add(o);shots.push({k:it,o,by:c,x:c.x+fx*2,y:c.y+1,z:c.z+fz*2,vx:fx*30+c.vx*.3,vz:fz*30+c.vz*.3,vy:0,t:1.1});c.vx-=fx*5;c.vz-=fz*5;snd&&Snd.punch()}
 if(it==='popcorn'){const o=mk('popcorn',{cast:true});o.scale.setScalar(1.3);scene.add(o);const e=cars[1-c.i],d=clamp(hypot(e.x-c.x,e.z-c.z),4,13);shots.push({k:it,o,by:c,x:c.x,y:c.y+2,z:c.z,vx:fx*d,vz:fz*d,vy:11,t:3});snd&&Snd.hop()}
 if(it==='giant'){c.giant=6.5;c.sqv=9;snd&&Snd.grow()}
 if(it==='shield'){c.shield=5.5;snd&&Snd.shield()}
 if(it==='candy'){for(const s of[-1,0,1]){const x=c.x-fx*3.2+fz*s*2.3,z=c.z-fz*3.2-fx*s*2.3;if(mode.floor(x,z)<-9||(mode===MD.jakt&&hypot(x,z)>JR-1.6)||(mode===MD.boll&&(abs(x)>FX-1.6||abs(z)>FZ-1.6)))continue;const o=mk('candy');o.position.set(x,.02,z);o.scale.setScalar(.01);o.rotation.y=random()*6;scene.add(o);pud.push({o,x,z,t:9,by:c,g:.7})}snd&&Snd.splat()}}
function boom(x,y,z,by){Fx.burst(x,y+.5,z,60,{p:15,up:13,c:['#ffd98a','#ff8a3c'],s:.5});Fx.puff(x,y+.5,z,22,{p:9,up:5,s:2.6,c:'#fff0d0',a:.6});for(let i=0;i<40;i++){const a=random()*PI*2,p=rnd(3,13);smoke.add(x,y+.6,z,cos(a)*p,rnd(5,14),sin(a)*p,{c:random()<.5?'#fff3cf':'#ffdf8a',a:1,l:rnd(.7,1.4),s:rnd(.28,.5),g:24,d:.3})}
 shake(.8);if(!demo)Snd.boom();for(const c of cars){const d=hypot(c.x-x,c.z-z);if(d<5.6&&!c.out){const k=1-d/7,n=d||1;hurt(c,(c.x-x)/n,(c.z-z)/n,21*k,8*k,by)}}if(mode===MD.boll){const d=hypot(ball.x-x,ball.z-z);if(d<6){const n=d||1,k=1-d/8;ball.vx+=(ball.x-x)/n*24*k;ball.vz+=(ball.z-z)/n*24*k;ball.vy+=8*k}}}
function hurt(c,nx,nz,p,lift,by){if(c.shield>0){Fx.burst(c.x+nx*-2,c.y+1,c.z-nz*2,10,{c:'#9fefff'});p*=.12;lift=0}else{c.stun=max(c.stun,clamp(p*.028,.12,.75));c.av+=rnd(-1,1)*p*.5;mode.onHurt&&mode.onHurt(c,p)}p/=c.giant?1.9:1;c.vx+=nx*p;c.vz+=nz*p;if(lift&&!c.giant)c.vy=max(c.vy,lift);rumble(c,p/22,180)}
const rumble=(c,a,ms)=>{const d=S.dev[c.i];if(d&&!demo)Inp.rumble(d,a,ms)};
function things(dt,t){
 if(S.live){giftT-=dt;if(giftT<=0&&gifts.length<3){giftT=rnd(4,6.5);const[x,z]=freeSpot(),o=mk('gift',{cast:true});scene.add(o);gifts.push({o,x,z,y:16,vy:0,t:0})}}
 gifts=gifts.filter(g=>{g.t+=dt;g.vy-=26*dt;g.vy=max(g.vy,-13);g.y+=g.vy*dt;const f=mode.floor(g.x,g.z)+.75;if(g.y<f&&g.y>f-1.2){g.y=f;if(g.vy<-3){g.vy*=-.42;Fx.puff(g.x,.2,g.z,5)}else g.vy=0}g.o.position.set(g.x,g.y+(g.vy===0?.12+sin(t*3)*.1:0),g.z);g.o.rotation.y=t*1.2;if(g.y<-6){drop(g);return false}
  for(const c of cars)if(!c.out&&hypot(c.x-g.x,c.z-g.z)<c.r+.9&&abs(c.y-g.y+.7)<2){if(!c.item||c.bot<0){c.item=pickItem(c);c.itT=0;Fx.burst(g.x,g.y+.4,g.z,26,{c:['#ff7ba0','#ffc83d','#fff'],p:7});if(!demo)Snd.pick();drop(g);return false}}return true});
 shots=shots.filter(s=>{s.t-=dt;if(s.k==='popcorn')s.vy-=22*dt;s.x+=s.vx*dt;s.y+=s.vy*dt;s.z+=s.vz*dt;s.o.position.set(s.x,s.y,s.z);const e=cars[1-s.by.i];
  if(s.k==='glove'){s.o.rotation.z+=dt*14;sparks.add(s.x,s.y,s.z,0,0,0,{c:'#ff6a4a',k:2,l:.3,s:.8,g:0});const n=hypot(s.vx,s.vz);
   if(!e.out&&hypot(e.x-s.x,e.z-s.z)<e.r+.6&&abs(e.y+1-s.y)<1.8){hurt(e,s.vx/n,s.vz/n,20,4,s.by);bang(s.x,1,s.z,1);kick('KAPOW!');drop(s);return false}
   if(mode===MD.boll&&hypot(ball.x-s.x,ball.z-s.z)<2.1&&ball.y<3){ball.vx+=s.vx/n*20;ball.vz+=s.vz/n*20;ball.vy+=5;bang(s.x,1,s.z,.8);drop(s);return false}
   if(mode===MD.jakt)for(const p of pins)if(hypot(p.x-s.x,p.z-s.z)<1.8){p.p=1;Snd.pin();drop(s);return false}
  }else{s.o.rotation.x+=dt*6;if((s.y<.9&&mode.floor(s.x,s.z)>-9)||(!e.out&&hypot(e.x-s.x,e.z-s.z)<e.r+.4&&abs(e.y+1-s.y)<1.6&&s.t<2.75)){boom(s.x,max(.2,s.y-.5),s.z,s.by);drop(s);return false}if(s.y<-4){Fx.splash(s.x,s.z);drop(s);return false}}
  if(s.t<=0){Fx.puff(s.x,s.y,s.z,8);drop(s);return false}return true});
 pud=pud.filter(p=>{p.t-=dt;p.g-=dt;if(p.t<0||mode.floor(p.x,p.z)<-9){drop(p);return false}const k=min(1,p.o.scale.x+dt*5)*(p.t<.4?.8:1);p.o.scale.setScalar(k);for(const c of cars)if((c!==p.by||p.g<0)&&c.y<.4&&c.shield<=0&&hypot(c.x-p.x,c.z-p.z)<1.6+c.r*.4){if(c.stick<=0&&!demo)Snd.splat();c.stick=.35;if(random()<.3)Fx.puff(c.x,.4,c.z,1,{c:'#ff9cc8',a:.8,s:.6})}return true})}
function pickItem(c){const l=mode===MD.boll?['glove','popcorn','giant','candy','giant','glove']:ITEMS;return l[floor(random()*l.length)]}
function bang(x,y,z,p){Fx.burst(x,y,z,floor(14+26*p),{p:8+8*p,c:['#ffd98a','#ff8a4a','#fff']});Fx.puff(x,y,z,floor(5*p)+3,{p:5});shake(.18+.45*p);if(!demo)Snd.hit(p)}
function hitCars(a,b){const dy=b.y-a.y;if(a.out||b.out)return;const dx=b.x-a.x,dz=b.z-a.z,d=hypot(dx,dz)||.01,RR=a.r+b.r;if(d>=RR)return;
 for(const[u,l]of[[a,b],[b,a]]){const h=u.y-l.y;if(h>.55&&h<2.2*(l.giant?1.6:1)&&u.vy<-1&&d<RR*.8){u.vy=9;if(l.shield<=0){l.flat=1;l.stun=1;l.vx*=.3;l.vz*=.3;mode.onHurt&&mode.onHurt(l,16);kick('MOS!');rumble(l,1,300)}bang(l.x,1.5,l.z,.8);return}}
 if(abs(dy)>1.25)return;const nx=dx/d,nz=dz/d,ov=RR-d,ia=1/a.m,ib=1/b.m,s=ia+ib;a.x-=nx*ov*ia/s;a.z-=nz*ov*ia/s;b.x+=nx*ov*ib/s;b.z+=nz*ov*ib/s;
 const va=a.vx*nx+a.vz*nz,vb=b.vx*nx+b.vz*nz,rel=va-vb;if(rel<=0)return;const j=(rel>12?1.3:1.5)*rel/s;a.vx-=j*ia*nx;a.vz-=j*ia*nz;b.vx+=j*ib*nx;b.vz+=j*ib*nz;
 if(rel<4)return;const A=va,Bv=-vb;for(const[o,v,e,q]of[[a,A,b,1],[b,Bv,a,-1]]){const other=o===a?Bv:A;if(v>other-1&&v>4){const p=(v-3)*clamp((v-other*.75)/v,.2,1)*(o.on?.68:.38)*(o.giant?1.5:1);hurt(e,nx*q,nz*q,p,o.on?3.2:0,o);if(e.shield>0){o.vx-=nx*q*9;o.vz-=nz*q*9}}}
 const p=clamp((rel-3)/22,.1,1);bang((a.x+b.x)/2,1+a.y,(a.z+b.z)/2,p);a.sqv=b.sqv=-5*p-1;rumble(a,p*.7,120);rumble(b,p*.7,120);if(p>.62){slow(.07,.12);kick(['PANG!','KRASCH!','SMACK!','DUNS!'][floor(random()*4)])}}
// ---------- GRENAR ----------
const noConf=()=>{};
const MD={
knuff:{name:'Knuffen',win:[4,3],unit:'rundor',desc:'Knuffa ner din motståndare i vattnet. Plattorna rasar utifrån och in!',goal:n=>`Först till ${n} vinner.`,cam:[21.5,24.5],
 reset(){tiles.forEach(t=>{t.s=0;t.y=S.state==='count'||demo?-7-t.k*2.5-t.d*3:0;t.vy=0;t.t=0});this.next=4;this.el=0;cars[0].spawn(-HW*2,0,PI/2);cars[1].spawn(HW*2,0,-PI/2)},
 floor(x,z){let b=null,m=9;for(const t of tiles){const d=hypot(t.x-x,t.z-z);if(d<m){m=d;b=t}}return b&&m<HX*1.08&&b.s<2?0:-99},
 confine:noConf,spot(){const t=tiles.filter(t=>!t.s&&t.k<3);const p=t[floor(random()*t.length)]||tiles[18];return[p.x,p.z]},
 up(dt,t){if(S.live){this.el+=dt;this.next-=dt;if(this.next<=0){const o=tiles.filter(t=>!t.s&&t.k>0),k=max(0,...o.map(t=>t.k)),l=o.filter(t=>t.k===k);const n=this.el>40?2:1;for(let i=0;i<n&&l.length;i++){const p=l.splice(floor(random()*l.length),1)[0];p.s=1;p.t=1.7}this.next=max(.55,2.1-this.el*.035)}}
  tiles.forEach((p,i)=>{let sh=0;if(p.s===1){p.t-=dt;sh=.07;if(p.t<=0){p.s=2;p.vy=0;if(!demo)Snd.crumble();Fx.puff(p.x,0,p.z,8,{p:4})}}if(p.s===2&&p.y>-14){const w=p.y>-4;p.vy-=22*dt;p.y+=p.vy*dt;if(w&&p.y<=-4)Fx.splash(p.x,p.z)}if(p.s===0&&p.y<0){p.y=min(0,p.y+dt*(3-p.y*2.6))}
   tileD.position.set(p.x+rnd(-sh,sh),p.y+(p.s?0:sin(t*1.4+p.x)*.0),p.z+rnd(-sh,sh));tileD.rotation.set(p.s===2?p.y*.06*(p.d-.5):0,0,p.s===2?p.y*.08:0);tileD.updateMatrix();const f=p.s===1&&sin(t*22)>0;for(const m of hexM.children){m.setMatrixAt(i,tileD.matrix);m.setColorAt(i,f?tWarn:p.c)}});for(const m of hexM.children){m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true}
  if(S.live){const o=cars.filter(c=>c.out);if(o.length){const l=o.sort((a,b)=>b.outT-a.outT)[0];point(1-l.i,'PLASK!')}}},
 bot(c,o){const r=hypot(c.x,c.z),or=hypot(o.x,o.z),ahead=this.floor(c.x+c.vx*.38,c.z+c.vz*.38)<-9,n=tiles.filter(t=>!t.s).sort((a,b)=>hypot(a.x-c.x,a.z-c.z)+a.k*1.2-hypot(b.x-c.x,b.z-c.z)-b.k*1.2)[0]||tiles[18];
  if(ahead||this.floor(c.x+c.vx*.15,c.z+c.vz*.15)<-9)return{x:n.x*.6-c.x,z:n.z*.6-c.z,a:false};const g=gifts.find(g=>g.y<3&&hypot(g.x-c.x,g.z-c.z)<7);if(g&&!c.item)return{x:g.x-c.x,z:g.z-c.z};
  const d=hypot(o.x-c.x,o.z-c.z),al=((o.x-c.x)*sin(c.a)+(o.z-c.z)*cos(c.a))/d;return{x:o.x+o.vx*.2-c.x,z:o.z+o.vz*.2-c.z,a:al>.95&&d<7&&(r<or+1||d<3.5)&&r<8,i:al>.94&&d<9}}},
boll:{name:'Krockboll',win:[4,3],unit:'mål',time:120,desc:'Fotboll med radiobilar. Putta in jättebollen i motståndarens mål!',goal:n=>`Först till ${n} mål vinner.`,cam:[21.5,25],
 reset(){cars[0].spawn(-9,0,PI/2);cars[1].spawn(9,0,-PI/2);Object.assign(ball,{x:0,y:5,z:0,vx:0,vy:0,vz:rnd(-1,1)});this.gt=0},
 floor:()=>0,spot:()=>[rnd(-13,13),rnd(-8,8)],
 confine(o,r,isB){const ax=abs(o.x),az=abs(o.z),sx=Math.sign(o.x)||1,sz=Math.sign(o.z)||1;let nx=0,nz=0,p=0;const dx=ax-(FX-FC),dz=az-(FZ-FC),d=hypot(dx,dz);
  if(isB&&az<3.5&&ax>FX-r&&o.y<3.2){const m=3.4-r*.75;if(az>m){o.z=sz*m;o.vz*=-.4}if(ax>FX+1.2){o.x=sx*(FX+1.2);o.vx*=-.2}return}
  if(dx>0&&dz>0){if(d>FC-r){p=d-FC+r;nx=-sx*dx/d;nz=-sz*dz/d}}else if(ax>FX-r){p=ax-FX+r;nx=-sx}else if(az>FZ-r){p=az-FZ+r;nz=-sz}
  if(p>0){o.x+=nx*p;o.z+=nz*p;const v=o.vx*nx+o.vz*nz;if(v<0){const e=isB?1.82:1.55;o.vx-=e*v*nx;o.vz-=e*v*nz;if(v<-5){if(!demo)Snd.wall(min(1,-v/18));Fx.burst(o.x-nx*r,.8,o.z-nz*r,6,{p:5});if(!isB){o.sqv=-3;rumble(o,.3,80)}}}}},
 phys(dt){const b=ball;b.vy=min(b.vy,9.5)-22*dt;if(b.y>4.2&&b.vy>0)b.vy*=.8;const f=Math.exp(-.42*dt);b.vx*=f;b.vz*=f;const s=hypot(b.vx,b.vz);if(s>30){b.vx*=30/s;b.vz*=30/s}b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;if(b.y<b.r){b.y=b.r;b.vy=b.vy<-2.5?-b.vy*.62:0}
  this.confine(b,b.r,true);
  for(const c of cars){const dx=b.x-c.x,dy=b.y-(c.y+.75*c.sz),dz=b.z-c.z,d=hypot(dx,dy,dz)||.01,RR=b.r+c.r*.95;if(d<RR){const nx=dx/d,ny=dy/d,nz=dz/d;b.x+=nx*(RR-d);b.z+=nz*(RR-d);b.y=max(b.r,b.y+ny*(RR-d));const rv=(b.vx-c.vx)*nx+(b.vy-c.vy)*ny+(b.vz-c.vz)*nz;if(rv<0){const j=-rv*(c.on?1.95:1.62);b.vx+=j*nx;b.vz+=j*nz;b.vy+=j*max(ny,0)*.6+(c.on?abs(rv)*.16:0);c.vx+=rv*nx*.22;c.vz+=rv*nz*.22;if(rv<-5){const p=min(1,-rv/24);Fx.burst(b.x-nx*1.3,b.y,b.z-nz*1.3,12,{p:9,c:PCOL[c.i]});shake(p*.3);if(!demo)Snd.hit(p*.7);rumble(c,p*.6,90)}}}}
  if(S.live&&abs(b.x)>FX+.75&&b.y<3.4){const w=b.x>0?0:1;conf.burst(b.x,2,b.z,160,13);Fx.burst(b.x,2,b.z,80,{p:16,c:[PCOL[w],'#ffc83d'],s:.5});shake(.9);point(w,'MÅL!')}},
 up(dt,t){const b=ball;b.o.position.set(b.x,b.y,b.z);const ax=V3(b.vz,0,-b.vx),l=ax.length();if(l>.05)b.o.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(ax.divideScalar(l),l/b.r*dt))},
 bot(c,o){const b=ball,gx=c.i?-FX:FX,px=b.x+b.vx*.25,pz=b.z+b.vz*.25;let ux=gx-px,uz=-pz;const l=hypot(ux,uz)||1;ux/=l;uz/=l;const bx=px-ux*3.4,bz=pz-uz*3.4,beh=((px-c.x)*ux+(pz-c.z)*uz);const d=hypot(px-c.x,pz-c.z);if(beh>d*.72)return{x:px-c.x,z:pz-c.z,a:d<9&&beh>d*.9,i:d<10};const sd=((c.x-px)*uz-(c.z-pz)*ux)>0?1:-1;return{x:bx+uz*sd*(beh<0?3:0)-c.x,z:bz-ux*sd*(beh<0?3:0)-c.z,a:beh<-6}}},
jakt:{name:'Biljettjakten',win:[1,1],unit:'biljetter',time:75,desc:'Samla flest guldbiljetter. Kör på motståndaren så tappar hen sina!',goal:()=>'75 sekunder. Flest biljetter vinner.',cam:[21.5,24.5],
 reset(){cars[0].spawn(-9,3,PI/2);cars[1].spawn(9,3,-PI/2);this.nt=0;tix.forEach(drop);tix=[]},
 floor:()=>0,spot(){const a=random()*PI*2,r=sqrt(random())*12.3;return[cos(a)*r,sin(a)*r]},
 confine(o,r){let d=hypot(o.x,o.z);if(d>JR-r){const nx=-o.x/d,nz=-o.z/d,p=d-JR+r;o.x+=nx*p;o.z+=nz*p;const v=o.vx*nx+o.vz*nz;if(v<0){o.vx-=1.6*v*nx;o.vz-=1.6*v*nz;if(v<-5){if(!demo)Snd.wall(min(1,-v/18));Fx.burst(o.x-nx*r,.8,o.z-nz*r,6,{p:5});o.sqv=-3;rumble(o,.3,80)}}}
  for(const p of pins){const dx=o.x-p.x,dz=o.z-p.z;d=hypot(dx,dz)||.01;const RR=r+1.15;if(d<RR&&o.y<1.5){const nx=dx/d,nz=dz/d;o.x=p.x+nx*RR;o.z=p.z+nz*RR;const v=o.vx*nx+o.vz*nz;o.vx+=(max(9,-v*.7)-v)*nx;o.vz+=(max(9,-v*.7)-v)*nz;p.p=1;o.sqv=-4;Fx.burst(p.x+nx*1.3,1,p.z+nz*1.3,14,{p:8});if(!demo)Snd.pin();shake(.2);rumble(o,.5,100)}}},
 phys(dt){for(const c of cars){const d=hypot(c.x,c.z);if(d<3.9&&c.y<.1){const w=2.6;c.vx+=(c.z*w-c.vx)*.9*dt;c.vz+=(-c.x*w-c.vz)*.9*dt;c.a+=w*.35*dt}}},
 add(x,z,vx=0,vz=0,vy=0,y=.9,lk=0){const o=mk('ticket',{cast:true});scene.add(o);tix.push({o,x,y,z,vx,vy,vz,lk,t:random()*6})},
 onHurt(c,p){if(!S.live||T-(c.lossT||-9)<1.4)return;const s=S.score[c.i],n=min(s,p>12?max(3,floor(s*.22)):p>6?max(2,floor(s*.12)):p>3?1:0,9);for(let i=0;i<n;i++){const a=random()*PI*2;this.add(c.x,c.z,cos(a)*7,sin(a)*7,9,1.5,.7)}if(n){S.score[c.i]-=n;c.lossT=T;hud()}},
 up(dt,t){disc.rotation.y+=2.6*dt;pins.forEach(p=>{p.p=max(0,p.p-dt*4);p.o.scale.set(1+p.p*.16,1-p.p*.12,1+p.p*.16)});
  if(S.live){this.nt-=dt;if(this.nt<=0&&tix.length<9){this.nt=rnd(.8,1.6);const[x,z]=freeSpot(1.5);this.add(x,z,0,0,0,9)}}
  tix=tix.filter(k=>{k.t+=dt;k.lk-=dt;k.vy-=24*dt;k.x+=k.vx*dt;k.y+=k.vy*dt;k.z+=k.vz*dt;const d=hypot(k.x,k.z);if(d>JR-.8){k.x*=(JR-.8)/d;k.z*=(JR-.8)/d;k.vx*=-.5;k.vz*=-.5}if(k.y<.9){k.y=.9;k.vy=k.vy<-4?-k.vy*.45:0;k.vx*=Math.exp(-6*dt);k.vz*=Math.exp(-6*dt)}k.o.position.set(k.x,k.y+sin(k.t*3)*.12,k.z);k.o.rotation.y=k.t*2.4;
   if(k.lk<=0&&S.live)for(const c of cars)if(hypot(c.x-k.x,c.z-k.z)<c.r+.7&&abs(c.y-k.y+.9)<2){S.score[c.i]++;hud(c.i);Fx.burst(k.x,k.y,k.z,14,{c:'#ffd76a',p:6});if(!demo)Snd.ticket();drop(k);if(S.over){finish(c.i)}return false}return true})},
 bot(c,o){let b=null,m=1e9;for(const k of tix){const d=hypot(k.x-c.x,k.z-c.z);if(d<m){m=d;b=k}}const d=hypot(o.x-c.x,o.z-c.z);if(S.score[o.i]>S.score[c.i]&&d<8||!b)b=o;const D=hypot(b.x-c.x,b.z-c.z)||1,al=((b.x-c.x)*sin(c.a)+(b.z-c.z)*cos(c.a))/D;return{x:b.x-c.x,z:b.z-c.z,a:al>.94&&D>4&&c.boost>.4,i:d<9}}}};
const tWarn=new THREE.Color('#ff2a10').multiplyScalar(1.6);
// ---------- SPELFLÖDE ----------
const S={state:'load',dev:[null,null],ready:[false,false],bot:-1,score:[0,0],stars:[0,0],live:false,sel:0,list:null,li:0,time:0,over:false,pick:[0,1]};
let cars=[],mode=null,demo=false,tagT=0,sh=0,slowT=0,slowK=1,T=0,tq=[];
const later=(s,f)=>tq.push([s,f]),shake=a=>{if(!demo)sh=min(1.1,max(sh,a))},slow=(s,k)=>{if(!demo){slowT=s;slowK=k}};
function show(...ids){$$('.ui').forEach(u=>u.classList.toggle('on',ids.includes(u.id)))}
function ban(a='',b='',ms=0){const e=$('#ban');e.classList.remove('pop');void e.offsetWidth;e.children[0].textContent=a;e.children[1].textContent=b;if(a)e.classList.add('pop');ban.k=(ban.k||0)+1;const k=ban.k;if(ms)later(ms,()=>{if(ban.k===k)ban()})}
function kick(s){if(!demo&&S.live)ban(s,'',.55)}
function setMode(id){mode=MD[id];for(const k in stage)stage[k].visible=k===id;clearThings()}
const nm=i=>CN[cars[i].ch]+(S.bot===i?' (dator)':'');
function hud(pop=-1){['l','r'].forEach((k,i)=>{const e=$('#hud .pl.'+k);e.children[0].textContent=nm(i)+(S.list?' '+'★'.repeat(S.stars[i]):'');e.children[1].textContent=S.score[i];if(i===pop&&e.animate)e.animate([{transform:'scale(1.18)'},{transform:'none'}],220)})}
function title(){S.state='title';demo=true;S.dev=[null,null];S.bot=-1;S.list=null;S.live=true;S.score=[0,0];cars.forEach(c=>{c.bot=1;c.joy=0});setMode('boll');mode.reset();show('title');ban();Snd.music(true,.92)}
function lobby(){tq=[];S.go=false;S.state='lobby';demo=false;S.live=false;S.ready=[false,false];setMode('boll');ball.o.visible=false;cars[0].spawn(-4.5,3,.28);cars[1].spawn(4.5,3,-.28);show('lobby');ban();lobUI();Snd.music(true,.92)}
function lobUI(){['a','b'].forEach((k,i)=>{const e=$('.slot.'+k),d=S.dev[i];e.classList.toggle('ok',S.ready[i]);const n=cars[i].ch;
 e.innerHTML=S.bot===i?`<div class="big">${CN[n]}</div>Datorn kör`:!d?`<div class="big">Spelare ${i+1}</div>Tryck på <b class="key">A / ✕</b> på din kontroll<br>eller <b class="key">mellanslag</b> / <b class="key">Enter</b>`:S.ready[i]?`<div class="big">Redo!</div>${CN[n]}`:`<div class="big">◀ ${CN[n]} ▶</div>${Inp.D[d]?.name||''} · <b class="key">A / ✕</b> Redo`});
 $('#lf').innerHTML=S.dev[0]&&!S.dev[1]?'Ingen kompis här? Tryck <b class="key">Y / △</b> (R på tangentbordet) för att möta datorn':'Välj med spaken · <b class="key">B / ○</b> ångrar'}
function modes(){S.state='modes';S.list=null;show('modes');ban();$$('.card').forEach((c,i)=>c.classList.toggle('sel',i===S.sel))}
const ORDER=['knuff','boll','jakt'];
function choose(i){Snd.ok();if(i===0){S.list=['knuff','boll','jakt'];S.li=0;S.stars=[0,0];startMatch(S.list[0])}else{S.list=null;startMatch(ORDER[i-1])}}
function startMatch(id){tq=[];setMode(id);ball.o.visible=true;demo=false;S.id=id;S.score=[0,0];S.over=false;S.live=false;S.time=mode.time||0;cars.forEach((c,i)=>{c.joy=0;c.bot=S.bot===i?1:0});S.state='intro';mode.reset();S.it=0;tagT=99;
 $('#intro h2').textContent=(S.list?`Gren ${S.li+1}: `:'')+mode.name;$('#intro p').textContent=mode.desc+' '+mode.goal(target());show('intro');ban();hud();$('#time').textContent='';$('#time').className='num';Snd.music(true,1)}
const target=()=>mode.win[S.list?1:0];
function count(first){S.state='count';S.live=false;clearThings();mode.reset();show('hud');hud();tagT=99;const seq=first?['3','2','1']:['Redo?'];seq.forEach((s,i)=>later(i*.75+.35,()=>{ban(s);Snd.cnt(false)}));later(seq.length*.75+.35,()=>{ban('KÖR!','',.6);Snd.cnt(true);S.state='play';S.live=true;tagT=2.5})}
function point(w,word){if(!S.live)return;if(demo){S.live=false;later(1.6,()=>{if(demo){mode.reset();S.live=true}});return}
 S.live=false;S.score[w]++;hud(w);slow(.7,.28);shake(.5);S.focus=mode===MD.boll?ball:cars[1-w];const done=S.score[w]>=target()||S.over;ban(word,done?'':`Poäng till ${CN[cars[w].ch]}!`,1.9);Snd[done?'win':'pick']();if(!done)cars[w].joy=1;later(done?1.6:2.4,()=>{S.focus=null;cars[w].joy=0;done?finish(w):count(false)})}
function hem(){location.href='../../index.html'}
function finish(w){if(!S.list||S.stars[w]>=1||S.li>=2)Spelhallen.submit('tivolikrock',0);S.live=false;S.focus=null;if(S.list){S.stars[w]++;hud()}S.w=w;clearThings();const lastOf=!S.list||S.stars[w]>=2||S.li>=2;S.final=lastOf;S.state='end';S.et=0;mode.reset();const c=cars[w],l=cars[1-w];if(mode===MD.knuff)tiles.forEach(t=>{t.y=0;t.s=0});ball.o.visible=false;c.spawn(0,1.5,0);c.joy=1;l.spawn(-5.5,-3.2,.7);l.flat=1e9;Snd.win();conf.burst(0,5,2,200,14);
 $('#end h2').textContent=`${CN[c.ch]} vinner${S.list&&lastOf?' tivolipriset':''}!`;$('#end p').textContent=S.list?`Ställning: ${CN[cars[0].ch]} ${S.stars[0]} – ${S.stars[1]} ${CN[cars[1].ch]}`:`${S.score[0]} – ${S.score[1]} ${mode.unit}`;
 opts('#end',S.list&&!lastOf?[['Nästa gren',()=>{S.li++;startMatch(S.list[S.li])}],['Avsluta',()=>modes2()]]:[['Kör igen',()=>choose(S.list?0:1+ORDER.indexOf(S.id))],['Välj gren',()=>modes2()],['Byt förare',()=>lobby()]]);show();later(.9,()=>show('end'))}
function modes2(){cars.forEach(c=>{c.joy=0;c.flat=0});modes()}
let O={l:[],i:0};function opts(q,l){O={l,i:0,q};const e=$(q+' .opt');e.innerHTML=l.map(o=>`<b>${typeof o[0]==='function'?o[0]():o[0]}</b>`).join('');e.children[0].classList.add('sel')}
function optNav(d){if(!d)return;O.i=(O.i+d+O.l.length)%O.l.length;[...$(O.q+' .opt').children].forEach((b,i)=>b.classList.toggle('sel',i===O.i));Snd.ui()}
function pause(note=''){S.back=S.state;S.state='pause';$('#pn').textContent=note;S.lost=!!note;opts('#pause',[['Fortsätt',resume],[()=>'Musik: '+(Snd.muted?'av':'på'),()=>{Snd.toggle();const i=O.i;opts('#pause',O.l);optNav(i)}],['Helskärm',()=>{document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.().catch(()=>{})}],['Avsluta matchen',()=>{tq=[];S.live=false;modes2()}],['Till Spelhallen',hem]]);show('pause')}
function resume(){S.state=S.back;show(S.back==='intro'?'intro':'hud')}
function menuInput(){const ds=Inp.all(),mine=ds.filter(d=>S.dev.includes(d.id)),any=k=>mine.some(d=>d.e[k]);
 if(S.state==='title'){const d=ds.find(d=>d.e.a||d.e.start);if(d){Snd.init();Snd.ok();S.dev[0]=d.id;d.at.a=performance.now();lobby()}return}
 if(S.state==='lobby'){for(const d of ds){const i=S.dev.indexOf(d.id);if(i<0){if(d.e.a){const f=S.dev.indexOf(null);if(f>=0&&!Inp.twin(d,S.dev)){if(S.bot===f)S.bot=-1,S.ready[f]=false;S.dev[f]=d.id;cars[f].sqv=6;Snd.ok();Inp.rumble(d.id,.6,150);lobUI()}}continue}
   if(!S.ready[i]&&(d.e.l||d.e.r)){const o=CH.indexOf(cars[1-i].ch);let k=CH.indexOf(cars[i].ch);do k=(k+(d.e.r?1:3))%4;while(k===o);cars[i].setCh(CH[k]);cars[i].sqv=7;Snd.ui();lobUI()}
   else if(d.e.a&&!S.ready[i]){S.ready[i]=true;cars[i].joy=1;Snd.ok();lobUI()}
   else if(d.e.b){if(S.ready[i]){S.ready[i]=false;cars[i].joy=0}else if(S.bot>=0){S.bot=-1;S.ready[1]=false;cars[1].joy=0}else if(i===0)return title();else S.dev[i]=null;Snd.ui();lobUI()}
   else if(d.e.t&&i===0&&!S.dev[1]){S.bot=S.bot===1?-1:1;S.ready[1]=S.bot===1;cars[1].joy=S.bot===1?1:0;cars[1].sqv=6;Snd.ok();lobUI()}}
  if(S.ready[0]&&S.ready[1]&&!S.go){S.go=true;later(.7,()=>{S.go=false;if(S.state==='lobby'&&S.ready[0]&&S.ready[1]){cars.forEach(c=>c.joy=0);modes()}})}return}
 if(S.state==='modes'){const d=(any('r')?1:0)-(any('l')?1:0);if(d){S.sel=(S.sel+d+4)%4;$$('.card').forEach((c,i)=>c.classList.toggle('sel',i===S.sel));Snd.ui()}if(any('a'))choose(S.sel);else if(any('b'))lobby();return}
 if(S.state==='pause'){if(S.lost){const m=S.dev.findIndex(d=>d&&!Inp.D[d]?.live);if(m<0){S.lost=false;$('#pn').textContent='Kontrollen är tillbaka!'}else{const n=ds.find(d=>d.e.a&&!S.dev.includes(d.id)&&!Inp.twin(d,S.dev));if(n){S.dev[m]=n.id;S.lost=false;$('#pn').textContent=n.name+' tog över.';return}}}
  optNav((any('dn')||any('r')?1:0)-(any('up')||any('l')?1:0));if(any('start')||any('b'))resume();else if(any('a')){Snd.ok();O.l[O.i][1]()}return}
 if(S.state==='end'){if($('#end').classList.contains('on')&&S.et>1.1){optNav((any('r')||any('dn')?1:0)-(any('l')||any('up')?1:0));if(any('a')){Snd.ok();cars.forEach(c=>{c.joy=0;c.flat=0});O.l[O.i][1]()}}return}
 if(S.state==='intro'){if(S.it>.6&&(any('a')||S.it>9)){Snd.ok();count(true)}return}
 if(S.state==='play'||S.state==='count'){if(any('start'))return pause();const m=S.dev.find(d=>d&&!Inp.D[d]?.live);if(m)pause('En kontroll tappade kontakten. Slå på den igen, eller tryck A / ✕ på en annan.')}}
function drive(c){const I=c.inp;I.eb=I.eu=false;if(!(S.live||(S.state==='play'&&!S.live))){I.x=I.y=0;I.a=false;return}
 if(c.bot){c.bt=(c.bt||0)-1;if(c.bt<=0){c.bt=floor(rnd(3,7));const r=mode.bot(c,cars[1-c.i]),l=hypot(r.x,r.z)||1;I.x=r.x/l;I.y=r.z/l;I.a=!!r.a&&c.boost>.15;I.eu=!!c.item&&(r.i||['giant','shield','candy'].includes(c.item))&&random()<.12;const o=cars[1-c.i],d=hypot(o.x-c.x,o.z-c.z);I.eb=o.on&&d<5&&random()<.06||(c.stick>0&&random()<.05)}return}
 const d=Inp.D[S.dev[c.i]];if(!d||!d.live){I.x=I.y=0;I.a=false;return}I.x=d.x;I.y=d.y;I.a=d.s.a;I.eb=d.e.b;I.eu=d.e.u}
// ---------- KAMERA ----------
const cp=V3(0,9.5,41),ct=V3(0,7.2,-8),wp=V3(),wt=V3();
function camera(dt){let k=3.2;const s=S.state==='pause'?S.back:S.state;const asp=clamp(1.6/cam.aspect,1,1.7);
 if(s==='title'||s==='load'){const a=sin(T*.09)*.75;wp.set(sin(a)*41,9.5+sin(T*.13)*2.5,cos(a)*41);wt.set(0,7.2,-8);k=1.6}
 else if(s==='lobby'){wp.set(0,4.6,16.2*asp);wt.set(0,.9,-4)}
 else if(s==='modes'){const a=T*.06;wp.set(sin(a)*8,15,45);wt.set(0,8,-20);k=2}
 else if(s==='intro'){const u=min(1,S.it/3);wp.set(lerp(-26,-8,u),lerp(6,13,u),lerp(24,28,u)*asp);wt.set(0,1.5,-3);k=2.4}
 else if(s==='end'){const a=sin(S.et*.4)*.35;wp.set(sin(a)*13,4.6,2+cos(a)*13*asp);wt.set(0,-.4,.2);k=3}
 else{const A=cars.filter(c=>!c.out),L=A.length?A:cars;const P=mode===MD.boll?[...L,ball]:L;let x0=99,x1=-99,z0=99,z1=-99;for(const p of P){x0=min(x0,p.x);x1=max(x1,p.x);z0=min(z0,p.z);z1=max(z1,p.z)}
  let x=(x0+x1)/2,z=(z0+z1)/2,zm=max(((x1-x0)/2+5.2)/18,((z1-z0)/2+5.2)/12.5);if(S.focus){x=S.focus.x;z=S.focus.z;zm=.6;k=4}
  zm=clamp(zm,.66,1.25)*asp;wp.set(x*.82,mode.cam[0]*.82*zm,z*.75+mode.cam[1]*zm);wt.set(x*.9,.2,z*.8-.8)}
 cp.x=damp(cp.x,wp.x,k,dt);cp.y=damp(cp.y,wp.y,k,dt);cp.z=damp(cp.z,wp.z,k,dt);ct.x=damp(ct.x,wt.x,k*1.2,dt);ct.y=damp(ct.y,wt.y,k*1.2,dt);ct.z=damp(ct.z,wt.z,k*1.2,dt);
 sh=max(0,sh-dt*2.2);const j=sh*sh*1.1;cam.position.set(cp.x+rnd(-j,j),cp.y+rnd(-j,j),cp.z+rnd(-j,j));cam.lookAt(ct.x+rnd(-j,j)*.4,ct.y+rnd(-j,j)*.4,ct.z);cam.updateMatrixWorld()}
// ---------- HUVUDLOOP ----------
let acc=0,fwT=0,shownItem=[];const H=1/120;
function tick(rdt){rdt=clamp(rdt||0,0,.05);Inp.poll();Snd.vol();menuInput();const paused=S.state==='pause';let dt=paused?0:rdt;if(slowT>0&&!paused){slowT-=rdt;dt*=slowK}T+=rdt;tagT-=dt;S.it=(S.it||0)+dt;S.et=(S.et||0)+dt;
 if(!paused){for(const q of[...tq]){q[0]-=rdt;if(q[0]<=0){const i=tq.indexOf(q);if(i>=0){tq.splice(i,1);q[1]()}}}}
 const sim=mode&&!paused&&['title','play','count','intro','end'].includes(S.state);
 if(sim){cars.forEach(drive);acc=min(acc+dt,.1);while(acc>=H){acc-=H;for(const c of cars){if(S.state==='end'||S.state==='intro'||S.state==='count'){c.inp.x=c.inp.y=0;c.inp.a=c.inp.eb=c.inp.eu=false;if(S.state==='count'){c.y=0;c.vy=0;continue}}c.step(H,mode);c.inp.eb=c.inp.eu=false}if(S.state!=='count'){hitCars(cars[0],cars[1]);if(S.state!=='end'&&S.state!=='intro')mode.phys&&mode.phys(H)}}
  if(S.state!=='end'){mode.up(dt,T);things(dt,T)}else mode===MD.knuff&&mode.up(dt,T);
  if(S.live&&!demo&&mode.time){if(!S.over){S.time-=dt;const s=max(0,Math.ceil(S.time)),e=$('#time');e.textContent=floor(s/60)+':'+String(s%60).padStart(2,'0');e.classList.toggle('hot',s<=10);if(s<=10&&s!==S.ls&&s>0)Snd.cnt(false);S.ls=s;Snd.music(true,S.time<20?1.18:1);if(S.time<=0){const[a,b]=S.score;if(a===b){S.over=true;ban('OAVGJORT!','Nästa poäng avgör!',1.8);e.textContent='Guld!'}else{ban('STOPP!','',1.2);S.live=false;Snd.cnt(true);later(1.3,()=>finish(a>b?0:1))}}}}
 }else if(mode&&S.state==='modes'||S.state==='lobby'){cars.forEach(c=>{c.vx=c.vz=0;c.on=false})}
 if(S.state==='end'&&S.final){fwT-=rdt;if(fwT<=0){fwT=rnd(.35,.8);Fx.fw()}if(random()<rdt*1.5)conf.burst(rnd(-8,8),9,rnd(-4,4),25,5)}else if(S.state==='title'){fwT-=rdt;if(fwT<=0){fwT=rnd(3,6);Fx.fw()}}
 cars.forEach((c,i)=>{c.draw(dt,T);Snd.engine(i,c.sp,c.on?1:0,!paused&&!demo&&['play','count','intro'].includes(S.state)&&!c.out);
  if(S.state==='play'){const k=$('#hud .kit.'+(i?'r':'l')),f=k.querySelector('.fuel');f.firstChild.style.width=c.boost*100+'%';f.classList.toggle('low',c.boost<.15);if(shownItem[i]!==c.item){shownItem[i]=c.item;const e=k.querySelector('.item');e.classList.toggle('has',!!c.item);e.style.backgroundImage=c.item?`url(${icons[c.item]})`:'none';k.querySelector('small').textContent=c.item?ITN[c.item]:'Turbo'}}});
 animPark(T,dt||rdt*.0001);sparks.tick(dt);smoke.tick(dt);conf.tick(dt);camera(rdt);const pk=R.domElement.height/(2*Math.tan(cam.fov*PI/360));sparks.m.material.uniforms.k.value=smoke.m.material.uniforms.k.value=pk}
let last=0,fa=16,fn=0,qs=null;
function loop(n){requestAnimationFrame(loop);const ms=n-last;last=n;if(ms>400){return}tick(ms/1000);comp.render();
 // Sänk upplösningen automatiskt om datorn inte hinner med
 fa=lerp(fa,ms,.03);if(++fn>150){fn=0;if(document.hidden||qs==='klar')return;
  // hjälpte det inte att sänka (t.ex. 40 Hz-skärm) återställs full skärpa
  if(qs&&fa>qs.fa*.93&&qs.n>1){q=1;qs='klar';resize()}else if(fa>19.5&&q>.6){qs=qs||{fa,n:0};qs.n++;q=max(.6,q-.13);resize()}}}
// ---------- START ----------
function thumbs(){R.setPixelRatio(1);const c=new THREE.PerspectiveCamera(35,1,.1,400),sc=new THREE.Scene();sc.environment=scene.environment;sc.add(new THREE.HemisphereLight('#fff','#a98',1.2));const l=new THREE.DirectionalLight('#fff',2.5);l.position.set(3,6,5);sc.add(l);R.setClearColor(0,0);R.setSize(200,200,false);
 for(const k of ITEMS){let g;if(k==='shield'){g=new THREE.Mesh(new THREE.SphereGeometry(1,32,20),new THREE.MeshStandardMaterial({color:'#5fd4f0',roughness:.05,metalness:.3}))}else if(k==='giant')g=mk('car',{paint:PAINT[0]});else g=mk(k);g.rotation.y=k==='glove'?1.9:k==='giant'?.7:.4;const b=new THREE.Box3().setFromObject(g),s=b.getSize(V3()).length(),m=b.getCenter(V3());sc.add(g);if(k==='candy')c.position.set(m.x,m.y+s*.95,m.z+s*.75);else c.position.set(m.x,m.y+s*.55,m.z+s*1.45);c.lookAt(m);R.render(sc,c);icons[k]=R.domElement.toDataURL();sc.remove(g)}
 R.setSize(480,360,false);const tc=new THREE.PerspectiveCamera(40,480/360,.5,600),im=[];cars.forEach(c=>c.tag.visible=false);
 const snap=(id,p,l)=>{for(const k in stage)stage[k].visible=k===id;tc.position.set(...p);tc.lookAt(...l);tc.updateMatrixWorld();R.render(scene,tc);im.push(R.domElement.toDataURL('image/jpeg',.88))};
 animPark(3,.016);const pose=(a,b)=>{cars[0].spawn(...a);cars[1].spawn(...b);cars.forEach(c=>c.draw(.016,1))};pose([-60,-90,0],[-60,-95,0]);cars.forEach(c=>c.ring.visible=false);snap('',[-6,5,34],[2,14,-50]);
 mode=MD.knuff;tiles.forEach(t=>{t.y=0;t.s=t.k===3&&t.x>2?3:0;if(t.s)t.y=-40});MD.knuff.up(0,0);pose([1,1.5,1.3],[4.6,.2,1.9]);cars[1].b.rotation.z=-.3;snap('knuff',[5,6,12],[2,0,0]);
 mode=MD.boll;ball.o.position.set(-11,1.6,0);pose([-5,1.4,-1.7],[-10,5.5,-2.2]);snap('boll',[-1,5.5,9.5],[-11,1,-1]);
 mode=MD.jakt;const ks=[[1,2],[4,0],[-3,3],[-1,-2]].map(([x,z],i)=>{const o=mk('ticket');o.scale.setScalar(1.5);o.position.set(x,1.3,z);o.rotation.y=.3*i-.4;scene.add(o);return o});pose([3.6,3.6,-2.3],[-4,-1,1.2]);snap('jakt',[1,6,12.5],[0,.8,0]);ks.forEach(o=>scene.remove(o));
 const N=[['Stora tivolipriset','Alla tre grenarna i följd. Bäst av tre vinner hela kvällen!'],...ORDER.map(k=>[MD[k].name,MD[k].desc])];$('#cards').innerHTML=N.map((n,i)=>`<div class="card"><i style="background-image:url(${im[i]})"></i><div><div class="big">${n[0]}</div>${n[1]}</div></div>`).join('')}
const bar=p=>{$('#load .bar b').style.width=p+'%';return new Promise(r=>setTimeout(r,16))};
(async()=>{window.tivoli={S,get cars(){return cars},ball:()=>ball,tick,render:()=>comp.render(),MD,R,start:startMatch,finish,lobby,title,modes,tiles,get gifts(){return gifts},get q(){return q},set demo(v){demo=v},Inp,count,get fa(){return fa},cam,comp,bloom,water,sun,scene,resize,set q(v){q=v},view(){let m=0;for(const o of[...cars.filter(c=>!c.out),...(mode===MD.boll?[ball]:[])]){const v=V3(o.x,o.y,o.z).project(cam);m=max(m,abs(v.x),abs(v.y))}return m}};
 try{await bar(20);await loadModels();await bar(50);buildPark();await bar(65);buildStages();cars=[new Car(0),new Car(1)];await bar(80);await document.fonts?.ready;thumbs();await bar(95);resize();title();
 R.compile(scene,cam);tick(.016);comp.render();$('#load').style.opacity=0;setTimeout(()=>$('#load').remove(),700);last=performance.now();requestAnimationFrame(loop)}catch(e){console.error(e);$('#lt').textContent='Något gick fel: '+e.message}})();

// ---------- SPELHALLEN: tillbakaknapp och ljudknapp ----------
document.querySelectorAll('.top button').forEach(b=>{b.addEventListener('pointerdown',e=>e.stopPropagation());b.addEventListener('click',()=>b.blur())});
document.querySelectorAll('.hub').forEach(b=>b.addEventListener('click',hem));
Spelhallen.init('tivolikrock');
