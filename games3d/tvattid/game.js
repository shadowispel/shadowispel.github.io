// TVÄTTID: spelet. Regler, Hon, skräckregi, kontroller.
'use strict';
{
const $=i=>document.getElementById(i),W=MODELS.meta.world,PI=Math.PI,rnd=(a=1,b=0)=>b+Math.random()*(a-b),clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),lerp=(a,b,t)=>a+(b-a)*t,dist=(a,b,c,d)=>Math.hypot(a-c,b-d);
const angd=(a,b)=>{let d=(a-b)%(2*PI);if(d>PI)d-=2*PI;if(d<-PI)d+=2*PI;return d};
const [CORR,WASH,DRY,MANG,STORE,BIKE,ELEC,BOIL,SHEL,LIFT,TUN]=[1,2,3,4,5,6,7,8,9,10,11];
// skåp som är borttagna ur källaren (motorn plockar bort modellerna när spelet laddar)
W.bort=[];for(const[x,z]of[[17.62,3.2],[31.9,13.36],[19.36,18.7]]){const i=W.hide.findIndex(h=>dist(h[0],h[1],x,z)<.05);if(i<0)continue;W.bort.push(W.hide[i]);W.hide.splice(i,1);W.col=W.col.filter(c=>dist((c[0]+c[2])/2,(c[1]+c[3])/2,x,z)>.05)}
const cell=(x,z)=>{x|=0;z|=0;return x<0||z<0||x>=W.W||z>=W.H?0:W.zone[z*W.W+x]},low=(x,z)=>W.low[(z|0)*W.W+(x|0)];
let E,A=new Sound(),S={q:1,sens:1,bri:1,flash:1};try{Object.assign(S,JSON.parse(localStorage.tvattid||'{}'))}catch(e){}
const save=()=>{try{localStorage.tvattid=JSON.stringify(S)}catch(e){}};
const NOTES=[`Tvättregler

Bokad tid är DIN tid.
Den som tar någon annans tid får betala tillbaka den.

/ E. Sandell, 4 tr`,`Till dig som lämnade ludd i filtret.

Jag vet vem du är.
Jag känner igen stegen.

/ E.`,`HISSEN
Propparna går när det regnar. Det ska sitta fyra i elcentralen. Reserver ligger i torkrummet, förrådet, skyddsrummet och pannrummet.

/ Vaktmästarn

PS. Gå inte ner ensam efter två.`,`Klädnypor är inga leksaker!

Någon har satt dem på katten.`,`Jag har eldat upp hennes saker. Rocken, papiljotterna, nyporna.

På morgonen hängde allting på linan igen.

Vått.`,`Hon ser dåligt men hon hör ALLT.
Gå på huk. Släck lampan.
Kryp in i ett plåtskåp och var tyst tills det slutar klicka.
Men inte för länge.

/ Den som hade tre-tiden före dig`,`Skyddsrumsövning, mars 1974.

31 gick in. 31 kom ut.
Ingen hade räknat Elsa i fyran.

Dörren öppnades inte igen förrän i maj.`,`Det hänger ett lakan för mycket i torkrummet.

Räkna dem inte.
Då räknar de dig.`];
const ROOMS={0:'torkrummet',1:'förrådet',2:'skyddsrummet',3:'pannrummet'};
let G;                                    // speltillstånd
const doors=W.doors.map(([x,z,o],i)=>({x:x+.5,z:z+.5,o,i,a:0,ta:0,hx:o?x+.5:x,hz:o?z:z+.5}));
const liftD={a:1,ta:1};
// ---------- kollision, sikt och väg ----------
const boxes=()=>{const b=W.col.slice();for(const d of doors)if(Math.abs(d.a)<.7)b.push(d.o?[d.x-.06,d.z-.5,d.x+.06,d.z+.5]:[d.x-.5,d.z-.06,d.x+.5,d.z+.06]);if(liftD.a<.8)b.push([3.4,15,3.6,17]);return b};
let BX=[];
const push=(p,r)=>{for(let k=0;k<3;k++){const X=p.x|0,Z=p.z|0;const f=(a,b,c,d)=>{const qx=clamp(p.x,a,c),qz=clamp(p.z,b,d),dx=p.x-qx,dz=p.z-qz,l=Math.hypot(dx,dz);if(l<r){if(l>1e-5){p.x+=dx/l*(r-l);p.z+=dz/l*(r-l)}else{const e=[p.x-a+r,c-p.x+r,p.z-b+r,d-p.z+r],m=e.indexOf(Math.min(...e));if(m==0)p.x=a-r;else if(m==1)p.x=c+r;else if(m==2)p.z=b-r;else p.z=d+r}}};for(let z=Z-1;z<=Z+1;z++)for(let x=X-1;x<=X+1;x++)if(!cell(x,z))f(x,z,x+1,z+1);for(const b of BX)if(p.x>b[0]-r&&p.x<b[2]+r&&p.z>b[1]-r&&p.z<b[3]+r)f(...b)}};
const los=(x,z,X,Z)=>{const l=dist(x,z,X,Z),n=Math.ceil(l/.12);for(let i=1;i<n;i++){const t=i/n,a=lerp(x,X,t),b=lerp(z,Z,t);if(!cell(a,b))return false;for(const d of doors)if(Math.abs(d.a)<.6&&Math.abs(a-d.x)<(d.o?.1:.5)&&Math.abs(b-d.z)<(d.o?.5:.1))return false;if(liftD.a<.5&&Math.abs(a-3.5)<.1&&b>15&&b<17)return false}return true};
const NW=W.W*2,NH=W.H*2,nav=new Uint8Array(NW*NH);for(let j=0;j<NH;j++)for(let i=0;i<NW;i++){const x=i/2+.25,z=j/2+.25;let ok=!!cell(x,z)&&cell(x,z)!==LIFT;for(const[a,b]of[[.24,0],[-.24,0],[0,.24],[0,-.24]])if(!cell(x+a,z+b))ok=false;for(const b of W.col)if(x>b[0]-.27&&x<b[2]+.27&&z>b[1]-.27&&z<b[3]+.27)ok=false;nav[j*NW+i]=ok?1:0}
const near=(x,z)=>{let b=-1,bd=9;const I=x*2|0,J=z*2|0;for(let j=J-4;j<=J+4;j++)for(let i=I-4;i<=I+4;i++)if(i>=0&&j>=0&&i<NW&&j<NH&&nav[j*NW+i]){const d=dist(x,z,i/2+.25,j/2+.25);if(d<bd){bd=d;b=j*NW+i}}return b};
const gc=new Float32Array(NW*NH),from=new Int32Array(NW*NH);
const path=(x,z,X,Z)=>{const s=near(x,z),t=near(X,Z);if(s<0||t<0)return[];gc.fill(1e9);gc[s]=0;from[s]=-1;const h=[[0,s]],tx=t%NW,tz=t/NW|0;const pu=e=>{let i=h.push(e)-1;while(i){const p=i-1>>1;if(h[p][0]<=h[i][0])break;[h[p],h[i]]=[h[i],h[p]];i=p}},po=()=>{const r=h[0],l=h.pop();if(h.length){h[0]=l;let i=0;for(;;){let c=2*i+1;if(c>=h.length)break;if(c+1<h.length&&h[c+1][0]<h[c][0])c++;if(h[i][0]<=h[c][0])break;[h[i],h[c]]=[h[c],h[i]];i=c}}return r};
 while(h.length){const[,c]=po();if(c===t)break;const i=c%NW,j=c/NW|0;for(let dj=-1;dj<2;dj++)for(let di=-1;di<2;di++){if(!di&&!dj)continue;const a=i+di,b=j+dj,n=b*NW+a;if(a<0||b<0||a>=NW||b>=NH||!nav[n])continue;if(di&&dj&&(!nav[j*NW+a]||!nav[b*NW+i]))continue;const g=gc[c]+(di&&dj?1.414:1);if(g<gc[n]-1e-4){gc[n]=g;from[n]=c;pu([g+Math.hypot(a-tx,b-tz),n])}}}
 if(gc[t]>1e8)return[];const r=[];for(let c=t;c>=0;c=from[c])r.push([(c%NW)/2+.25,(c/NW|0)/2+.25]);return r.reverse()};
const clear=(x,z,X,Z)=>{const n=Math.ceil(dist(x,z,X,Z)/.2);for(let i=1;i<=n;i++){const a=lerp(x,X,i/n),b=lerp(z,Z,i/n);if(!nav[(b*2|0)*NW+(a*2|0)])return false}return true};
const plen=p=>{let l=0;for(let i=1;i<p.length;i++)l+=dist(...p[i-1],...p[i]);return p.length?l:1e9};
const POI=[[13,8],[10,4.8],[16.6,6.6],[22.5,4],[24.5,7.8],[27.4,7],[31.5,7],[35,7.6],[8,16],[13,16],[17,16],[24,16.5],[30,17],[9.5,27],[14,24.2],[17,26.8],[25,25.8],[31,27],[6,11],[20,11],[34,11],[5,20],[13,21],[20,20.5],[34.6,21],[20,15],[35,15]];
// ---------- manusmotor ----------
let seqs=[];const run=g=>{const s={g:g(),w:0};seqs.push(s);return s},stepSeq=dt=>{for(const s of[...seqs]){if(typeof s.w==='function'){if(!s.w())continue}else if((s.w-=dt)>0)continue;const r=s.g.next();if(r.done)seqs=seqs.filter(q=>q!==s);else s.w=r.value}};
let subT;const say=(t,s=4.5)=>{const e=$('sub');clearTimeout(subT);e.textContent=t;e.style.opacity=t?1:0;subT=setTimeout(()=>e.style.opacity=0,s*1000)};
let goalT;const goal=(t,s=9)=>{G.goal=t;const e=$('goal');clearTimeout(goalT);e.textContent=t;e.style.opacity=1;goalT=setTimeout(()=>e.style.opacity=0,s*1000)};
const fuseHud=()=>{[...$('fuses').children].forEach((e,i)=>e.className=i<G.got?'on':'');$('fuses').style.opacity=G.stage>=2?1:0};
const goalLeft=()=>{const l=G.fuse.map((f,i)=>f.got?0:ROOMS[i]).filter(Boolean);goal(l.length?`Hitta propparna. Kvar: ${l.join(', ')}.`:'Du har alla fyra. Sätt dem i elcentralen.')};
// ---------- nytt spel ----------
const HON=()=>({x:0,z:0,yaw:0,on:false,st:'off',t:0,path:[],pt:0,pose:new Float32Array(60),ph:0,sp:0,add:0,seen:0,lost:0,jit:0,yo:0,clickT:2,jaw:0});
function reset(){seqs=[];G={stage:0,t:0,time:0,got:0,mode:'title',p:{x:2,z:16,yaw:PI/2,pitch:0,vx:0,vz:0,h:1.64,cr:false,st:1,ph:0,lock:null,noise:0,run:false},fl:{on:false,i:0,want:1,kill:0,yaw:PI/2,pitch:0},hon:HON(),lamp:.9,lampT:.9,em:.5,emT:.5,darkR:999,fear:0,fearT:0,fade:0,fadeT:1,red:0,shake:0,fov:1.12,tens:0,items:[],manne:[[7.8,18.5,.4],[13.6,18.3,2.6],[8.4,13.5,1.2],[16.2,14.2,3.6]].map(a=>({x:a[0],z:a[1],yaw:a[2]})),sheet:null,pram:{x:W.spot.pram[0],z:W.spot.pram[1],yaw:.4,v:0},evT:30,lastEv:'',active:false,actT:0,deaths:0,hb:0,dripT:1,ckpt:null,
  fuse:W.fuse.map(f=>({p:f[Math.random()*f.length|0],got:false}))};for(const d of doors){d.a=d.ta=0}for(const s of SKAP)s.a=s.ta=0;doors[1].a=doors[1].ta=1.5;liftD.a=liftD.ta=1;BX=boxes();fuseHud()}
// ---------- hjälp ----------
const eye=()=>{const p=G.p;return[p.x+(p.ox||0),p.h+(p.bob||0),p.z+(p.oz||0)]},fwd=(y,p=0)=>[Math.sin(y)*Math.cos(p),Math.sin(p),Math.cos(y)*Math.cos(p)];
const inView=(x,z,c=.66)=>{const p=G.p,d=dist(p.x,p.z,x,z)||.01;return((x-p.x)*Math.sin(p.yaw)+(z-p.z)*Math.cos(p.yaw))/d>c&&los(p.x,p.z,x,z)};
const behind=(d=3)=>{const p=G.p;return[p.x-Math.sin(p.yaw)*d,1.5,p.z-Math.cos(p.yaw)*d]};
const rumble=(s,w,ms)=>{for(const g of navigator.getGamepads?.()||[])try{g&&g.vibrationActuator&&g.vibrationActuator.playEffect('dual-rumble',{duration:ms,strongMagnitude:s,weakMagnitude:w})}catch(e){}};
const flick=(n=5,base=null)=>run(function*(){for(let i=0;i<n;i++){G.fl.kill=S.flash?1:.6;yield rnd(.09,.03);G.fl.kill=0;yield rnd(.13,.04)}});
const lampFlick=(n=6)=>run(function*(){const b=G.lampT;for(let i=0;i<n;i++){G.lamp=G.lampT=b*(S.flash?rnd(.25):rnd(.75,.5));yield rnd(.09,.03);G.lamp=G.lampT=b;yield rnd(.22,.04)}});
const honAt=(x,z,st='stand',face=true)=>{const h=G.hon;h.x=x;h.z=z;h.on=true;h.st=st;h.t=0;h.path=[];h.yo=0;h.seen=0;h.lost=0;if(face)h.yaw=Math.atan2(G.p.x-x,G.p.z-z);h.pose.fill(0)};
const honOff=()=>{const h=G.hon;h.on=false;h.st='off';A.set('breath',0,.1);A.set('chase',0,.3)};
const farPoi=(mn=11,mx=99,hidden=true)=>{const p=G.p,l=POI.filter(q=>{const d=dist(p.x,p.z,...q);return d>mn&&d<mx&&(!hidden||!inView(q[0],q[1],.4))});return l[Math.random()*l.length|0]||POI[25]};
// ---------- berättelsen ----------
function begin(){reset();G.mode='play';document.body.classList.add('play');show(null);A.start();A.set('drone',.5,3);A.set('hum',.02,1);A.machine([W.spot.washer[0],.7,W.spot.washer[1]],.55);G.fade=0;
 run(function*(){A.lift(.5);yield 1.2;A.ding([3,2,16]);A.lift(0);say('Källaren. Klockan är tre på natten.');yield 4.5;goal('Hämta tvätten i tvättstugan.');yield()=>G.p.x>4.2;lampFlick(3);yield()=>G.p.z<11.9||G.p.x>8;A.knock([20,2,11],.7);yield 5;lampFlick(6);yield()=>dist(G.p.x,G.p.z,12.5,9.5)<2.6;say('Maskinen går fortfarande.',3)})}
function washer(){G.stage=1;const[wx,wz]=W.spot.washer;run(function*(){G.lockIn=true;A.machine(null,0);A.click();yield .9;A.creak([wx,.7,wz],.8);yield .7;G.items.push({k:'bundle',x:wx,y:.42,z:wz+.62,yaw:0});say('Det här är inte dina kläder.',3.4);yield 2.6;A.pinclick([wx,.7,wz+.4],1.2);yield 1.1;say('En städrock. Klädnypor. Och hår.',2.6);yield 2.4;A.pinclick([12.5,1.6,8.6],1.4);yield .8;lampFlick(7);yield .9;
  A.powerDown();A.set('hum',0,.05);G.lamp=G.lampT=0;G.emT=0;G.em=0;yield .4;A.bang([20,2,11],1);liftD.ta=0;rumble(1,.6,400);yield 2.6;A.pinclick(behind(2.2),1.5);yield 1.5;A.whisper(behind(.5),1);yield 1.6;
  G.lockIn=false;G.fl.on=true;A.click();G.emT=.55;G.stage=2;say(prompts.light,4);const px=G.p;yield 1.2;honAt(12.5,8.9,'stand');G.hon.add=.4;let t0=G.time;yield()=>inView(12.5,8.9,.86)||G.time-t0>14;if(inView(12.5,8.9,.7)){A.sting(.9);G.shake=.5;rumble(1,1,350);yield .75;flick(5);yield .3;honOff();yield .3;A.pinclick([12.5,1.6,11],1)}else honOff();
  yield 2.5;say('Hissen är strömlös. Propparna har gått.',4);yield 3;fuseHud();goalLeft();save0()})}
const save0=()=>{G.ckpt={x:4.7,z:16,yaw:PI/2}};
function takeFuse(i){const f=G.fuse[i];f.got=true;G.got++;A.pick();fuseHud();save0();goalLeft();[torkEv,forradEv,skyddEv,pannEv][i]();if(G.got===4)say('Fyra proppar. Elcentralen ligger i östra korridoren.',5)}
const wake=(d=0)=>{G.active=true;G.actT=rnd(75,50)+G.got*12;const q=farPoi(12);honAt(q[0],q[1],'patrol',false)};
function torkEv(){run(function*(){yield 1.1;const p=G.p;let b=null;for(const q of[[23.9,7.4],[22.4,5],[24.4,5.2],[26.2,6.2]])if(!inView(...q,.5)&&dist(p.x,p.z,...q)>2.3){b=q;break}b=b||[24.2,8.2];G.sheet={x:b[0],z:b[1],yaw:0,mv:0};A.pinclick([b[0],1.6,b[1]],.8);G.tens=.5;const t0=G.time;
  yield()=>{const s=G.sheet,d=dist(p.x,p.z,s.x,s.z);if(d<1.05||G.time-t0>40||cell(p.x,p.z)!==DRY)return true;const v=inView(s.x,s.z,.6);if(!v){const k=.016*2.5;const o={x:s.x+(p.x-s.x)/d*k,z:s.z+(p.z-s.z)/d*k};s.x=o.x;s.z=o.z;s.yaw=Math.atan2(p.x-s.x,p.z-s.z);if((s.mv+=k)>.7){s.mv=0;A.honStep([s.x,0,s.z],.35)}}return false};
  const s=G.sheet;if(dist(p.x,p.z,s.x,s.z)<1.6){p.yawT=Math.atan2(s.x-p.x,s.z-p.z);yield .25;A.sting(.75);G.shake=.6;rumble(.9,.9,250);yield .12}G.sheet={...s,fallen:true};A.hit(A.on?A.dst([s.x,.2,s.z],1):null,{f:500,len:.35,a:.05});yield 1.9;p.yawT=null;A.whisper(behind(.4),1.3);yield .8;flick(4);A.pinclick(behind(2.5),1.3);yield 6;if(!G.hon.on)wake()})}
function forradEv(){for(const m of G.manne)m.yaw=Math.atan2(G.p.x-m.x,G.p.z-m.z),m.track=true;run(function*(){A.pinclick([8,1.6,14],.7);yield 3.2;const p=G.p;const c=p.x<11?[11,14.2]:[8,14.2];honAt(c[0],c[1],'stand');G.hon.hold=true;A.pinclick([c[0],1.8,c[1]],1.2);let t=G.time;yield()=>inView(c[0],c[1],.85)||G.time-t>9;if(cell(p.x,p.z)===STORE){yield .5;A.rattle([c[0],1.3,15],1.3);A.scream([c[0],1.8,c[1]],.9,.8);G.hon.z=14.62;G.hon.lunge=1;G.shake=.9;rumble(1,1,500);yield .8;flick(6);yield .35}honOff();G.hon.hold=false;G.hon.lunge=0;yield 7;if(!G.hon.on)wake()})}
function skyddEv(){run(function*(){yield 1.6;A.bang([28.5,1.2,22.6],1.3);G.shake=.7;rumble(1,.4,300);yield 1.6;const p=G.p;honOff();G.active=false;flick(6);yield .7;G.fl.dead=true;A.click();say(prompts.dark,2.5);yield 2.2;for(let i=0;i<6;i++){const r=6.2-i*.95,a=p.yaw+PI*.8*(1-i/6);A.honStep([p.x+Math.sin(a)*r,0,p.z+Math.cos(a)*r],1.1);if(i%2)A.pinclick([p.x+Math.sin(a)*r,1.7,p.z+Math.cos(a)*r],1.2);yield .82-i*.05}yield 1.5;A.whisper([p.x+Math.sin(p.yaw)*.5,1.6,p.z+Math.cos(p.yaw)*.5],1.5);yield 2.1;
  G.hon.face=.62;honAt(p.x,p.z,'face');G.fl.dead=false;G.fl.kill=0;A.sting(1.2);A.scream(null,.62,.9);G.shake=1.4;rumble(1,1,600);yield .62;G.fl.dead=true;honOff();yield 1.3;G.fl.dead=false;A.gasp();yield 5;wake()})}
function pannEv(){run(function*(){yield 1.2;A.rattle([19,1,26.5],1);yield 1.3;if(!G.hon.on||G.hon.st!=='chase'){honAt(19.6,26.6,'chase');G.active=true;G.actT=60}G.hon.omni=5;A.scream([19.6,1.8,26.6],1.3,1);G.shake=.6;say('SPRING!',1.6)})}
function insert(){G.stage=3;honOff();G.active=false;run(function*(){G.lockIn=true;for(let i=0;i<4;i++){G.items.push({k:'fuse',x:W.spot.panel[0]+.36-i*.24,y:.86,z:18.57,rx:-PI/2});A.pick();A.click(1.2);[...$('fuses').children][i].className='';yield .55}yield .5;A.powerUp();G.lampT=1;A.set('hum',.025,.4);G.emT=.55;G.lockIn=false;yield 1.6;$('fuses').style.opacity=0;say('Ljuset. Äntligen.',2.6);yield 2.4;goal('Ta dig till hissen.');A.lift(.16);yield 6;lampFlick(4);A.pinclick([34.5,1.8,11],1.2);yield 3;A.whisper(behind(.5),1.2);yield 2;for(let i=0;i<70&&plen(path(G.p.x,G.p.z,4.7,16))>27;i++)yield .5;
  const p=G.p,mine=plen(path(p.x,p.z,4.7,16)),L=POI.map(o=>({o,me:plen(path(...o,p.x,p.z)),li:plen(path(...o,4.7,16))})).filter(o=>o.me>10&&o.me<900),fair=L.filter(o=>o.li>mine+8.5&&!inView(...o.o,.3)).sort((a,b)=>a.me-b.me);const q=(fair[Math.random()*Math.min(3,fair.length)|0]||L.sort((a,b)=>b.li-a.li)[0]).o;honAt(q[0],q[1],'chase');G.hon.omni=1e9;A.scream([q[0],1.8,q[1]],1.7,1.1);say('HON HAR SLUTAT VÄNTA. SPRING TILL HISSEN!',3);G.finale=true;G.darkR=26;liftD.ta=1;A.ding([3,2,16]);yield()=>{G.darkR=Math.max(3.4,G.darkR-.016*2.1);return p.x<3.05&&cell(p.x,p.z)===LIFT};ending()})}
function ending(){G.stage=4;const p=G.p,h=G.hon;run(function*(){liftD.ta=0;A.click();G.darkR=5;h.st='stare';h.omni=0;const far=dist(h.x,h.z,4.6,16);if(far>4){h.x=7.6>5.7?5.6:h.x;h.z=16;h.x=5.6}p.yawT=PI/2;p.pitchT=.05;yield()=>liftD.a<.32;A.scream([4.5,1.8,16],.9,1);A.bang([3.5,1.2,16],1);h.x=4.15;h.z=16;G.shake=.8;rumble(1,1,400);yield()=>liftD.a<.02;honOff();p.yawT=null;p.pitchT=null;A.set('tens',0,1);A.lift(.5);G.lampT=1;G.darkR=999;yield 2.4;say('Våning 1',2);yield 3;say('Våning 2',2);yield 3;say('Våning 3',2);yield 2.6;say('Du bor på tvåan.',3.5);yield 3.4;A.lift(0);lampFlick(5);yield 1.2;say('Våning 4',2.6);yield 2.6;A.pinclick(behind(.5),1.5);yield 1.4;G.lamp=G.lampT=0;G.fl.on=true;yield 1.1;A.pinclick(behind(.4),1.6);G.stage=5;
  let t=G.time;yield()=>G.time-t>2.2;kill(true)})}
function kill(fin){if(G.mode!=='play')return;G.mode='kill';const h=G.hon,p=G.p;G.lockIn=true;p.lock=p.cin=null;G.vrid=0;h.nara=false;SKAP.forEach((s,i)=>skD(i,0,3));seqs=[];if(fin)p.yaw+=PI;else p.yaw=Math.atan2(h.x-p.x,h.z-p.z)||p.yaw;G.fl.dead=false;G.fl.kill=0;G.fl.on=true;h.face=.50;honAt(p.x,p.z,'face');h.big=true;A.set('chase',0,.1);A.sting(1.4);A.scream(null,1.9,1.15);G.shake=2;G.red=0;rumble(1,1,1500);
 run(function*(){yield .9;G.red=.75;yield .85;G.fade=0;G.fadeT=0;honOff();h.big=false;A.set('tens',0,.1);A.set('drone',.0,.2);yield .5;if(fin){finish();return}A.bang(null,.5);show('dead');G.deaths++;yield 2.8;show(null);const c=G.ckpt||{x:4.7,z:16,yaw:PI/2};Object.assign(p,{x:c.x,z:c.z,yaw:c.yaw,pitch:0,st:1,cr:false,yawT:null});G.red=0;G.fadeT=1;G.mode='play';G.lockIn=false;A.set('drone',.5,2);G.active=false;G.evT=25;G.sheet=G.sheet&&G.sheet.fallen?G.sheet:null;
  if(G.finale){G.finale=false;G.darkR=999;G.lampT=G.lamp=0;G.emT=.55;p.x=30.5;p.z=16.8;p.yaw=0;G.items=G.items.filter(i=>i.k!=='fuse');G.got=4;G.stage=2;fuseHud();liftD.ta=0;goalLeft()}else{G.stage=2;fuseHud();goalLeft();run(function*(){yield 22;if(!G.hon.on&&G.stage===2)wake()})}})}
function finish(){G.mode='end';try{Spelhallen.submit('tvattid',Spelhallen.best('tvattid')+1)}catch(e){}document.body.classList.remove('play');document.exitPointerLock?.();$('end').querySelector('table').innerHTML=[['01:00','Lindqvist, 1 tr',0],['02:00','Haddad, 3 tr',0],['03:00','<s>E. Sandell, 4 tr</s>',0],['03:00','Du',1],['04:00','&nbsp;',0]].map(r=>`<tr class="${r[2]?'you':''}"><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('');const m=G.time/60|0,s=G.time%60|0;$('etext').textContent=`Din tid: ${m} min ${s} s. Hon fick tag i dig ${G.deaths} ${G.deaths===1?'gång':'gånger'} på vägen.`;show('end');A.whisper(null,.8)}
// ---------- skrämselregi mellan händelserna ----------
const EV={
 knock(){const b=behind(rnd(8,5));A.knock([b[0],2.2,b[2]],.8,2+rnd(3)|0)},
 steps(){run(function*(){const n=5+rnd(4)|0;for(let i=0;i<n;i++){const b=behind(3.4-i*.32);A.honStep([b[0],0,b[2]],.8);yield .52}yield .5;A.pinclick(behind(1),.9)})},
 whisper(){A.whisper(behind(.45),1.1);G.fearT=.5},
 bang(){const q=farPoi(6,14,false);A.bang([q[0],1.2,q[1]],.9);G.shake=.15},
 door(){const d=doors.filter(d=>dist(d.x,d.z,G.p.x,G.p.z)<12&&dist(d.x,d.z,G.p.x,G.p.z)>2.5)[0];if(!d)return EV.knock();if(d.ta){d.ta=0;d.v=9;run(function*(){yield .16;A.bang([d.x,1.2,d.z],1.1)})}else{d.ta=1.5;d.v=.7;A.creak([d.x,1.2,d.z],1.8,1.3)}},
 ghost(){const p=G.p;let b=null,bd=0;for(let a=-.5;a<=.5;a+=.1)for(let r=6;r<15;r+=.5){const x=p.x+Math.sin(p.yaw+a)*r,z=p.z+Math.cos(p.yaw+a)*r;if(!cell(x,z)||!nav[(z*2|0)*NW+(x*2|0)]||!los(p.x,p.z,x,z))break;if(r>bd){bd=r;b=[x,z]}}if(!b||bd<7||G.hon.on)return EV.steps();run(function*(){flick(3);yield .28;honAt(b[0],b[1],'stand');G.hon.add=.25;A.pinclick([b[0],1.8,b[1]],1.4);G.fearT=.7;yield rnd(1.7,1);flick(5);yield .3;honOff();yield 1.2;if(Math.random()<.4)A.honStep(behind(1.6),1)})},
 pram(){const q=G.pram;if(q.done||G.p.z<9)return EV.steps();q.done=true;const p=G.p;let ok=null;for(let r=9;r>5;r-=.5){const x=p.x+Math.sin(p.yaw)*r,z=p.z+Math.cos(p.yaw)*r;if(nav[(z*2|0)*NW+(x*2|0)]&&los(p.x,p.z,x,z)){ok=[x,z];break}}if(!ok){q.done=false;return EV.knock()}q.x=ok[0];q.z=ok[1];q.yaw=Math.atan2(p.x-q.x,p.z-q.z);q.v=1.5;q.sq=0},
 wash(){A.machine(null,.9);run(function*(){yield 9;A.machine(null,0);A.bang([W.spot.washer[0],.6,2.5],.6)})},
 manne(){const f=G.manne.find(m=>!m.moved);if(!f)return EV.steps();const b=behind(3.6);if(!cell(b[0],b[2])||!nav[(b[2]*2|0)*NW+(b[0]*2|0)])return EV.whisper();f.moved=f.track=true;f.x=b[0];f.z=b[2];f.yaw=G.p.yaw;A.click(.7);A.creak([b[0],.4,b[2]],.3,.8)}
};
function director(dt){const h=G.hon,p=G.p;if(G.stage!==2||G.lockIn)return;if((G.evT-=dt)<0&&seqs.length<2&&!(h.on&&(h.st==='chase'||h.st==='stand'))){let k;do{k=Object.keys(EV)[Math.random()*9|0]}while(k===G.lastEv);G.lastEv=k;EV[k]();G.evT=rnd(34,17)-G.got*2.5}
 if(G.active&&h.on&&h.st==='patrol'&&(G.actT-=dt)<0&&!inView(h.x,h.z,.3)&&dist(h.x,h.z,p.x,p.z)>7){honOff();G.active=false;G.rest=rnd(38,22)-G.got*4}if(!G.active&&!h.on&&G.got>0&&seqs.length===0){G.rest=(G.rest??12)-dt;if(G.rest<0){G.rest=null;wake()}}}
// ---------- in i och ut ur skåpet ----------
const SKAP=W.hide.map(()=>({a:0,ta:0,v:4,n:0})),skD=(i,ta,v)=>{const s=SKAP[i];s.ta=ta;s.v=v;return++s.n};
const glid=function*(T,f){const t0=G.t;for(;;){const k=clamp((G.t-t0)/T,0,1);f(k*k*(3-2*k));if(k>=1)return;yield 0}};
function*skapIn(h,i){const p=G.p,H=G.hon,a=h[2]*PI/180,ut=d=>[h[0]+Math.sin(a)*d,h[1]+Math.cos(a)*d],inn=a+PI,see=()=>H.on&&H.st==='chase'&&dist(H.x,H.z,p.x,p.z)<7&&los(H.x,H.z,p.x,p.z),sett=see(),m=H.on&&H.st==='chase'?.55:1;
 G.lockIn=true;p.cin=[h[3],h[4]];p.cr=false;H.caught=false;const x0=p.x,z0=p.z,y0=p.yaw,p0=p.pitch,[fx,fz]=ut([1.3,1.15,1].find(d=>{const[x,z]=ut(d);return nav[(z*2|0)*NW+(x*2|0)]&&los(p.x,p.z,x,z)})||.86);
 A.step(.25);yield*glid(Math.max(.3,dist(x0,z0,fx,fz)/2.3)*m,k=>{p.x=lerp(x0,fx,k);p.z=lerp(z0,fz,k);p.yaw=y0+angd(inn,y0)*Math.min(1,k*1.3);p.pitch=lerp(p0,-.08,k)});
 skD(i,1.85,4.4/m);A.creak([h[0],1.2,h[1]],.5*m,.6);A.click(.6);yield .36*m;
 const y1=p.yaw,[ix,iz]=ut(.06);A.step(.3);p.noise=Math.max(p.noise,1.5);yield*glid(.55*m,k=>{p.x=lerp(fx,ix,k);p.z=lerp(fz,iz,k);p.yaw=y1+angd(inn,y1)*k;p.pitch=lerp(-.08,0,k)});
 const y2=p.yaw,[sx,sz]=ut(.13);A.step(.2);yield*glid(.5*m,k=>{p.x=lerp(ix,sx,k);p.z=lerp(iz,sz,k);p.yaw=y2+PI*k});
 skD(i,0,4.2/m);A.creak(null,.35*m,.5);yield .42*m;A.hit(A.dst(null,.6),{f:700,len:.12,t:0});A.click(.5);G.fl.on=false;
 p.x=h[0];p.z=h[1];p.lock={h,i,yaw:a};p.yaw=a;p.pitch=0;p.cin=null;G.lockIn=false;H.caught=sett;if(sett){H.tx=h[3];H.tz=h[4];H.lost=0}}
function*skapUt(){const p=G.p,{h,i,yaw:a}=p.lock,y0=p.yaw,sx=h[0]+Math.sin(a)*.13,sz=h[1]+Math.cos(a)*.13;G.lockIn=true;p.cin=[h[3],h[4]];p.lock=null;p.x=sx;p.z=sz;G.hon.caught=false;const n=skD(i,1.85,5);A.creak(null,.45,.6);A.click(.5);yield .32;
 A.step(.3);yield*glid(.5,k=>{p.x=lerp(sx,h[3]+Math.sin(a)*.05,k);p.z=lerp(sz,h[4]+Math.cos(a)*.05,k);p.yaw=y0+angd(a,y0)*k*.5});p.cin=null;G.lockIn=false;p.noise=Math.max(p.noise,3);yield .45;yield*skapIgen(i,n,3)}
function*skapIgen(i,n,v){if(SKAP[i].n!==n)return;skD(i,0,v);const h=W.hide[i];A.creak([h[0],1.2,h[1]],1.4/v,.45);yield 1.85/v;if(SKAP[i].n===n+1)A.hit(A.dst([h[0],1,h[1]],.6),{f:600,len:.12})}
// ---------- för länge i skåpet ----------
// Tiden räknas medan man gömmer sig, långsammare när hon är nära, och sjunker sakta när man är ute. Två varningar, sedan sitter hon där inne.
function skap(dt){const p=G.p,h=G.hon;if(!p.lock){G.hid=Math.max(0,(G.hid||0)-dt*.7);if(G.hid<8)G.hidV=0;return}
 if(G.lockIn||h.caught||!(G.stage===2||G.finale))return;const near=h.on&&dist(h.x,h.z,p.x,p.z)<7;G.hid=(G.hid||0)+dt*(near?.55:1);G.hidM=G.hidM||rnd(27,21);
 if(!G.hidV&&G.hid>10){G.hidV=1;A.pinclick(behind(.35),1.5);A.creak(behind(.3),.5,.5);G.fearT=.4}
 if(G.hidV===1&&G.hid>16){G.hidV=2;A.whisper(behind(.3),1.5);G.fearT=.8;rumble(.3,.5,300);say('Det andas någon mer här inne.',3.5)}
 if(G.hid>G.hidM&&(G.finale||seqs.length===0&&h.st!=='stand'))skapScare()}
function skapScare(){const p=G.p,h=G.hon,L=p.lock.h,nr=p.lock.i,old=G.finale?{...h,pose:h.pose.slice()}:null;G.lockIn=true;G.hid=0;G.hidV=0;G.hidM=0;honOff();say('',0);
 run(function*(){A.set('tens',0,.05);G.fearT=0;yield .9;A.pinclick(behind(.2),1.6);yield .55;G.vrid=.01;A.creak(null,.2,.6);yield .17;
  p.pitch=0;G.fl.dead=false;G.fl.kill=0;G.fl.on=true;h.big=true;h.nara=true;honAt(p.x,p.z,'face');A.sting(1.4);A.scream(null,1.3,1.1);A.bang(null,1.2);G.shake=2;rumble(1,1,1000);yield .95;G.red=.6;yield .25;
  G.fade=0;G.fadeT=0;G.fl.on=false;h.big=h.nara=false;G.vrid=0;honOff();A.bang([L[0],1.2,L[1]],1.3);yield .5;const n=skD(nr,1.95,14);p.lock=null;p.x=L[3];p.z=L[4];p.yaw=Math.atan2(L[0]-L[3],L[1]-L[4]);p.pitch=-.1;p.st=.6;G.red=0;G.shake=.5;G.fadeT=1;G.fl.on=true;A.gasp(1);G.lockIn=false;
  if(old){Object.assign(h,old);h.pt=0}yield 1.4;yield*skapIgen(nr,n,1.6);if(!old&&G.got>0){yield 1;if(!h.on&&G.stage===2){wake();h.st='hunt';h.tx=p.x;h.tz=p.z;h.t=0;h.pt=0}}})}
// ---------- Hon ----------
function honMove(h,tx,tz,sp,dt){if((h.pt-=dt)<0||!h.path.length){h.pt=.35;h.path=path(h.x,h.z,tx,tz);h.path.shift()}while(h.path.length>1&&clear(h.x,h.z,...h.path[1]))h.path.shift();let q=h.path[0];if(!q)return true;let d=dist(h.x,h.z,...q);if(d<.2){h.path.shift();q=h.path[0];if(!q)return true;d=dist(h.x,h.z,...q)}for(const o of doors)if(Math.abs(o.ta)<.5&&dist(h.x,h.z,o.x,o.z)<1.15){o.ta=1.5;if(h.st==='chase'){o.v=11;A.bang([o.x,1.2,o.z],1.2);G.shake=Math.max(G.shake,.25)}else{o.v=1;A.creak([o.x,1.2,o.z],1.4,1.4)}h.stall=h.st==='chase'?.35:1.1}
 if((h.stall=(h.stall||0)-dt)>0){h.sp=lerp(h.sp,0,dt*12);return false}h.sp=lerp(h.sp,sp,dt*5);const k=Math.min(d,h.sp*dt);h.x+=(q[0]-h.x)/d*k;h.z+=(q[1]-h.z)/d*k;h.yaw+=clamp(angd(Math.atan2(q[0]-h.x,q[1]-h.z),h.yaw),-dt*7,dt*7);const o=h.ph;h.ph+=h.sp*dt*(h.st==='chase'?2.5:3.1);if(Math.floor(o/PI)!==Math.floor(h.ph/PI))A.honStep([h.x,0,h.z],h.st==='chase'?1.3:.75);return dist(h.x,h.z,tx,tz)<.5}
const sees=h=>{const p=G.p;if(p.lock)return false;const d=dist(h.x,h.z,p.x,p.z);if(d<1.2)return los(h.x,h.z,p.x,p.z);const R=G.fl.on&&!G.fl.dead?12:(p.cr?2.8:5.5);if(d>R)return false;const f=((p.x-h.x)*Math.sin(h.yaw)+(p.z-h.z)*Math.cos(h.yaw))/d;return f>.25&&los(h.x,h.z,p.x,p.z)};
function honAI(dt){const h=G.hon,p=G.p;if(!h.on)return;h.t+=dt;const d=dist(h.x,h.z,p.x,p.z);h.omni=Math.max(0,(h.omni||0)-dt);
 if(h.st==='patrol'||h.st==='hunt'||h.st==='search'){const v=sees(h);h.seen=clamp(h.seen+(v?dt*(d<4?4:1.7):-dt*.7),0,1);if(h.seen>=1){h.st='chase';h.t=0;h.lost=0;A.scream([h.x,1.8,h.z],1.1,1);A.sting(.6);G.shake=.5;rumble(1,1,400);say('',0)}else if(p.noise>d&&!(p.lock)&&h.st!=='search'||p.noise>d*1.3){if(h.st!=='hunt'||h.t>1.2){h.st='hunt';h.tx=p.x+rnd(1,-1);h.tz=p.z+rnd(1,-1);h.t=0;h.pt=0;A.pinclick([h.x,1.8,h.z],1.4)}}}
 if(h.st==='patrol'){if(!h.tg||honMove(h,h.tg[0],h.tg[1],1.15+G.got*.08,dt)){if((h.wait=(h.wait??1.5)-dt)<0){h.wait=rnd(3,.8);const l=POI.slice().sort((a,b)=>dist(p.x,p.z,...a)-dist(p.x,p.z,...b));h.tg=l[(Math.random()<.55?rnd(6):rnd(l.length))|0];h.pt=0}else h.sp=lerp(h.sp,0,dt*5)}}
 else if(h.st==='hunt'){if(honMove(h,h.tx,h.tz,2.0+G.got*.08,dt)||h.t>12){h.st='search';h.t=0;h.n=0;h.tg=null}}
 else if(h.st==='search'){if(!h.tg){const L=W.hide.map(q=>[q[3],q[4]]).filter(q=>dist(h.x,h.z,...q)<8);h.tg=h.n===0&&L.length?L[Math.random()*L.length|0]:[clamp(h.x+rnd(4,-4),4.5,35),clamp(h.z+rnd(4,-4),3,28)];h.pt=0;h.wait=2.2;h.n++}if(honMove(h,h.tg[0],h.tg[1],1.3,dt)||h.t>9){h.sp=lerp(h.sp,0,dt*6);if((h.wait-=dt)<0){h.tg=null;h.t=0;if(h.n>3){h.st='patrol';h.wait=0}}}}
 else if(h.st==='chase'){const v=!p.lock&&(h.omni>0||los(h.x,h.z,p.x,p.z)&&d<15);const[mx,mz]=p.cin||[p.x,p.z];if(v){h.lost=0;h.tx=mx;h.tz=mz}else h.lost+=dt;if(!p.lock&&h.lost<1.4){h.tx=mx;h.tz=mz}const sp=G.finale?3.75:3.35+G.got*.09;honMove(h,h.tx,h.tz,Math.min(sp,1+h.t*3),dt);if(d<1.05&&!p.lock&&Math.abs(d)<1.05&&los(h.x,h.z,p.x,p.z)&&!(G.stage>=4))return kill();if(h.lost>4.2&&!h.omni){h.st='search';h.t=0;h.n=0;h.tg=null;A.set('chase',0,1.5)}
  if(p.lock&&h.caught&&d<1.5)return kill()}
 else if(h.st==='stand'||h.st==='stare'){h.sp=0;h.yaw+=clamp(angd(Math.atan2(p.x-h.x,p.z-h.z),h.yaw),-dt*2,dt*2);if(h.st==='stand'&&!h.hold&&d<2.2&&seqs.length===0){h.st='chase';h.t=0}}
 if((h.clickT-=dt)<0&&h.st!=='face'){h.clickT=h.st==='chase'?rnd(.6,.2):rnd(3.6,1.1);A.pinclick([h.x,1.85,h.z],h.st==='chase'?1:.85)}}
const HUVUD=1.65,HS=new Float32Array([HUVUD,0,0,0,0,HUVUD,0,0,0,0,HUVUD,0,0,0,0,1]); // hur stort hennes huvud är
const SK=MODELS.meta.world.bones,BM=new Float32Array(320);
function honPose(dt){const h=G.hon;if(!h.on)return null;const t=G.t,o=new Float32Array(60),s=(b,x=0,y=0,z=0)=>{o[b*3]+=x;o[b*3+1]+=y;o[b*3+2]+=z},w=Math.sin(h.ph),w2=Math.cos(h.ph),st=h.st,face=st==='face',ch=st==='chase'||h.lunge,m=clamp(h.sp/1.3,0,1);const br=Math.sin(t*1.7)*.02;
 s(1,.10+br);s(2,.12+br);s(3,-.10);for(const[a,q]of[[6,1],[10,-1]]){s(a,-.12,0,.05*q);s(a+1,-.22);s(a+3,-.3)}
 if(face){s(1,.12);s(3,-.1);const k=clamp(h.t*5,0,1);for(const[a,q]of[[6,1],[10,-1]]){s(a,-1.5*k,0,.42*q);s(a+1,-.5*k,0,-.35*q);s(a+2,.7);s(a+3,.5)}s(4,.02,0,Math.sin(t*37)*.10*S.flash+.12);s(5,.15+.85*clamp((h.t-.08)*4,0,1)+Math.sin(t*51)*.05)}
 else if(ch){const a=.85;s(0,.10);s(1,.26);s(2,.24,w*.12);s(3,-.32);s(4,-.18+Math.sin(t*23)*.05,Math.sin(t*17)*.09,.25*Math.sin(t*5.1));s(5,.62+.14*Math.sin(t*13));s(14,-w*a-.15);s(17,w*a-.15);s(15,.25+Math.max(0,w2)*1.0);s(18,.25+Math.max(0,-w2)*1.0);for(const[b,q]of[[6,1],[10,-1]]){s(b,-1.25+q*w*.22,0,.16*q);s(b+1,-.28);s(b+2,.5);s(b+3,.35)}}
 else{const tw=Math.sin(t*.63)>.93?Math.sin(t*41)*.18:0;s(4,.12,tw,.42*Math.sin(t*.41+1)+tw);s(3,0,0,.18*Math.sin(t*.41+1));s(5,.04+.05*Math.sin(t*2.2));s(14,-w*.42*m);s(17,w*.42*m);s(15,Math.max(0,w2)*.62*m);s(18,Math.max(0,-w2)*.62*m);s(0,0,w*.08*m,w2*.05*m);s(6,w*.10*m);s(10,-w*.10*m);if(st==='search'||st==='hunt'){s(1,.18);s(4,0,Math.sin(t*2.3)*.6);s(6,-.55);s(10,-.55)}if(st==='stare'){s(5,.7);s(6,-1.2);s(10,-1.2)}}
 if(low(h.x,h.z)||low(h.x+Math.sin(h.yaw)*.5,h.z+Math.cos(h.yaw)*.5)){s(1,.28);s(2,.18);s(3,-.36)}
 const k=face?1:1-Math.exp(-dt*(ch?16:9)),P=h.pose;for(let i=0;i<60;i++)P[i]=lerp(P[i],o[i],k);const g=[];for(let i=0;i<20;i++){const[pa,x,y,z]=SK[i],R=M4.euler(P[i*3],P[i*3+1],P[i*3+2]);let L;if(pa<0)L=M4.mul(M4.T([x,y,z]),R);else{const q=SK[pa];L=M4.mul(g[pa],M4.mul(M4.T([x-q[1],y-q[2],z-q[3]]),R))}if(i===4){HS[10]=h.nara?.7:HUVUD;L=M4.mul(L,HS)}g.push(L);BM.set(M4.mul(L,M4.T([-x,-y,-z])),i*16)}
 let X=h.x,Y=-.012*m*Math.abs(w)-(ch?.09:0),Z=h.z;if(face){const e=eye(),f=fwd(G.p.yaw,G.p.pitch);h.yaw=G.p.yaw+PI;const b=BM.subarray(64,80),q=[0,2.0,.14],v=[0,1,2].map(i=>b[i]*q[0]+b[4+i]*q[1]+b[8+i]*q[2]+b[12+i]),c=Math.cos(h.yaw),n=Math.sin(h.yaw),D=(h.nara?lerp(.36,.25,clamp(h.t*2.5,0,1)):h.big?lerp(.80,.33,clamp(h.t*1.4,0,1)):.52);X=e[0]+f[0]*D-(c*v[0]+n*v[2]);Y=e[1]+f[1]*D-v[1]-.01;Z=e[2]+f[2]*D-(-n*v[0]+c*v[2]);h.x=X;h.z=Z}
 return{m:'hon',mat:M4.trs([X,Y,Z],h.yaw),bones:BM.slice(),probe:probe(h.x,h.z),add:[0,0,face?.25:0,h.add+(st==='chase'?.5:.25)]}}
const probe=(x,z)=>{const i=((z|0)*W.W+(x|0))*2;return[(W.probe[i]||0)/255,(W.probe[i+1]||0)/255]};
// ---------- kontroller ----------
const K={},inp={mx:0,my:0,lx:0,ly:0,use:false,crouch:false,light:false,run:false,pause:false};let dev='kb',mdx=0,mdy=0,locked=false,drag=null,padPrev=[],touch={};
const prompts={get light(){return dev==='pad'?'X tänder och släcker lampan.':dev==='touch'?'Lampa tänder och släcker ljuset.':'F tänder och släcker lampan.'},dark:'Lampan …'};
const keyName=()=>dev==='pad'?'A':dev==='touch'?'Ta':'E';
addEventListener('keydown',e=>{if(['Tab','Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();if(e.repeat)return;K[e.code]=1;setDev('kb');if(menuKey(e.code))return;if(e.code==='KeyE'||e.code==='Enter'||e.code==='Space')inp.use=true;if(e.code==='KeyC')inp.crouch=true;if(e.code==='KeyF')inp.light=true;if(e.code==='Escape'||e.code==='KeyP')inp.pause=true});
addEventListener('keyup',e=>K[e.code]=0);addEventListener('blur',()=>{for(const k in K)K[k]=0;if(G&&G.mode==='play')pause()});
const cv=$('c');const lock=()=>{if(dev!=='kb')return;try{const r=cv.requestPointerLock?.();r&&r.catch&&r.catch(()=>{})}catch(e){}};
document.addEventListener('pointerlockchange',()=>{const l=document.pointerLockElement===cv;if(locked&&!l&&G.mode==='play')pause();locked=l});
addEventListener('mousemove',e=>{if(locked||drag){mdx+=e.movementX;mdy+=e.movementY}});cv.addEventListener('mousedown',e=>{if(e.sourceCapabilities?.firesTouchEvents)return;setDev('kb');if(G.mode==='play'){if(!locked)lock();else if(e.button===0)inp.use=true;else if(e.button===2)inp.light=true;drag=1}});addEventListener('mouseup',()=>drag=null);addEventListener('contextmenu',e=>e.preventDefault());
function setDev(d){if(dev===d)return;dev=d;document.body.classList.toggle('touch',d==='touch');keysUI()}
const TB={tE:'use',tC:'crouch',tF:'light',tP:'pause',tR:'run'};
$('touch').addEventListener('touchstart',tdown,{passive:false});cv.addEventListener('touchstart',tdown,{passive:false});
function tdown(e){setDev('touch');e.preventDefault();for(const t of e.changedTouches){const b=TB[t.target.id];if(b){t.target.classList.add('dn');if(b==='run')inp.tr=!inp.tr;else inp[b]=true;touch[t.identifier]={b:t.target};continue}touch[t.identifier]={x:t.clientX,y:t.clientY,X:t.clientX,Y:t.clientY,mv:t.clientX<innerWidth*.42}}}
addEventListener('touchmove',e=>{for(const t of e.changedTouches){const q=touch[t.identifier];if(!q||q.b)continue;if(!q.mv){mdx+=(t.clientX-q.X)*2.4;mdy+=(t.clientY-q.Y)*2.4}q.X=t.clientX;q.Y=t.clientY}},{passive:false});
for(const n of['touchend','touchcancel'])addEventListener(n,e=>{for(const t of e.changedTouches){const q=touch[t.identifier];q&&q.b&&q.b.classList.remove('dn');delete touch[t.identifier]}});
function readInput(dt){let mx=(K.KeyD||K.ArrowRight?1:0)-(K.KeyA||K.ArrowLeft?1:0),my=(K.KeyW||K.ArrowUp?1:0)-(K.KeyS||K.ArrowDown?1:0),rn=!!(K.ShiftLeft||K.ShiftRight);let lx=mdx*.0021*S.sens,ly=mdy*.0021*S.sens;mdx=mdy=0;for(const k in touch){const q=touch[k];if(q.mv){mx+=clamp((q.X-q.x)/55,-1,1);my-=clamp((q.Y-q.y)/55,-1,1)}}if(dev==='touch'&&inp.tr)rn=true;
 const gp=[...(navigator.getGamepads?.()||[])].find(g=>g&&g.connected&&g.axes.length>=2);if(gp){const dz=v=>Math.abs(v)<.16?0:(v-Math.sign(v)*.16)/.84,a=gp.axes,b=gp.buttons.map(q=>q.pressed||q.value>.5),hit=i=>b[i]&&!padPrev[i];if(b.some(Boolean)||a.some(v=>Math.abs(v)>.4))setDev('pad');mx+=dz(a[0]);my-=dz(a[1]);const X=dz(a[2]||0),Y=dz(a[3]||0);lx+=X*Math.abs(X)*dt*3.3*S.sens;ly+=Y*Math.abs(Y)*dt*2.4*S.sens;if(b[10]||b[7]||b[5])rn=true;
  if(G.mode!=='play'||paused||noteOpen){if(hit(12)||(dz(a[1])<-.5&&!padPrev.u))nav_(-1);if(hit(13)||(dz(a[1])>.5&&!padPrev.d))nav_(1);if(hit(0))press();if((hit(1)||hit(9))&&(paused||noteOpen)){noteOpen?closeNote():resume()}}else{if(hit(0))inp.use=true;if(hit(1)||hit(11))inp.crouch=true;if(hit(2)||hit(3))inp.light=true;if(hit(9))inp.pause=true}padPrev=b;padPrev.u=dz(a[1])<-.5;padPrev.d=dz(a[1])>.5}
 const l=Math.hypot(mx,my);if(l>1){mx/=l;my/=l}inp.mx=mx;inp.my=my;inp.lx=lx;inp.ly=ly;inp.run=rn}
// ---------- menyer ----------
let paused=false,noteOpen=false,sel=0;const cur=()=>[...document.querySelectorAll('.screen.on button')];
const show=id=>{for(const s of document.querySelectorAll('.screen'))s.classList.toggle('on',s.id===id);sel=0;mark()};const mark=()=>cur().forEach((b,i)=>b.classList.toggle('sel',i===sel));const nav_=d=>{const n=cur().length;if(n){sel=(sel+d+n)%n;mark();A.click(.4)}};const press=()=>{if(noteOpen)return closeNote();cur()[sel]?.click()};
const menuKey=c=>{if(noteOpen){if(['KeyE','Enter','Space','Escape'].includes(c))closeNote();return true}if(G&&G.mode==='play'&&!paused)return false;if(c==='ArrowUp'||c==='KeyW')nav_(-1);else if(c==='ArrowDown'||c==='KeyS')nav_(1);else if(c==='Enter'||c==='KeyE'||c==='Space')press();else if((c==='Escape'||c==='KeyP')&&paused)resume();return true};
function pause(){if(paused||G.mode!=='play'||noteOpen)return;paused=true;$('pgoal').textContent=G.goal||'';show('pause');document.exitPointerLock?.();A.c?.suspend()}function resume(){paused=false;show(null);A.c?.resume();lock()}
function openNote(i){noteOpen=true;A.paper();$('note').firstElementChild.textContent=NOTES[i];$('note').lastElementChild.textContent=`${keyName()} lägger tillbaka lappen`;show('note')}function closeNote(){noteOpen=false;A.paper();show(null);if(G.noteCb){G.noteCb();G.noteCb=null}}
$('note').addEventListener('click',closeNote);
const opt=()=>{const q='Grafik: '+['låg','hög','ultra'][S.q],s='Känslighet: '+['låg','normal','hög'][[.6,1,1.6].indexOf(S.sens)],b='Ljusstyrka: '+['mörk','normal','ljus'][[.7,1,1.6].indexOf(S.bri)];$('bQ').textContent=$('bQ2').textContent=q;$('bS').textContent=$('bS2').textContent=s;$('bB').textContent=$('bB2').textContent=b;$('bF').textContent='Blinkningar: '+(S.flash?'alla':'få');if(E){E.scale=[.7,1,1.25][S.q];E.msaa=[1,4,4][S.q];E.vol=S.q?1:0}save()};
const cyc=(k,l)=>()=>{S[k]=l[(l.indexOf(S[k])+1)%l.length];opt()};for(const x of['','2']){$('bQ'+x).onclick=cyc('q',[0,1,2]);$('bS'+x).onclick=cyc('sens',[.6,1,1.6]);$('bB'+x).onclick=cyc('bri',[.7,1,1.6])}$('bF').onclick=cyc('flash',[1,0]);
$('bFull').onclick=()=>{try{(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen())?.catch(()=>{})}catch(e){}};$('bStart').onclick=()=>{begin();lock()};$('bRes').onclick=resume;$('bRest').onclick=()=>{paused=false;A.c?.resume();begin();lock()};$('bAgain').onclick=()=>{begin();lock()};
for(const b of document.querySelectorAll('.hub'))b.onclick=()=>{location.href='../../index.html'};window.Spelhallen&&Spelhallen.init('tvattid');
function keysUI(){const r=dev==='pad'?[['Vänster spak','gå'],['R2','spring'],['B','huka'],['A','använd'],['X','lampa'],['Meny','paus']]:dev==='touch'?[['Vänster tumme','gå'],['Höger tumme','titta'],['Knapparna','allt annat']]:[['WASD','gå'],['Mus','titta'],['Skift','spring'],['C','huka'],['E','använd'],['F','lampa'],['P','paus']];$('keys').innerHTML=r.map(([a,b])=>`<span><span class="key">${a}</span>${b}</span>`).join('')}
// ---------- saker att använda ----------
function targets(){const p=G.p,l=[];const add=(x,y,z,t,f,r=1.75)=>l.push({x,y,z,t,f,r});if(p.lock)return l;
 if(G.stage===0)add(W.spot.washer[0],.8,W.spot.washer[1]+.4,'Öppna maskinen',washer,1.6);
 for(const d of doors){const k=Math.abs(d.a)<.4;add(d.x,1.15,d.z,k?'Öppna dörren':'Stäng dörren',()=>{d.ta=k?1.5:0;d.v=p.cr?1.3:3;A.creak([d.x,1.1,d.z],p.cr?.5:.8,p.cr?.4:.9);if(!k)A.hit(A.dst([d.x,1,d.z],1),{f:400,len:.15,t:.45});p.noise=Math.max(p.noise,p.cr?2:6)},1.7)}
 W.hide.forEach((h,i)=>add(h[0]+Math.sin(h[2]*PI/180)*.3,1.2,h[1]+Math.cos(h[2]*PI/180)*.3,'Göm dig i skåpet',()=>run(function*(){yield*skapIn(h,i)}),1.6));
 W.notes.forEach(n=>add(n[0],n[1],n[2],'Läs lappen',()=>openNote(n[3]),1.7));
 if(G.stage===2){G.fuse.forEach((f,i)=>{if(!f.got)add(f.p[0],f.p[1],f.p[2],'Ta proppen',()=>takeFuse(i),1.9)});add(W.spot.panel[0],1.1,W.spot.panel[1],G.got===4?'Sätt i propparna':`Det saknas ${4-G.got} proppar`,G.got===4?insert:()=>{A.click();goalLeft()},1.8)}return l}
let tgt=null;function pickT(){const e=eye(),f=fwd(G.p.yaw,G.p.pitch);tgt=null;if(G.p.lock){tgt={t:'Kliv ut',f:()=>run(skapUt)};return}let b=.80;for(const t of targets()){const v=[t.x-e[0],t.y-e[1],t.z-e[2]],l=V.len(v);if(l>t.r+.35)continue;const c=V.dot(v,f)/l+(t.t==='Ta proppen'?.06:0);if(c>b&&los(e[0],e[2],lerp(e[0],t.x,.85),lerp(e[2],t.z,.85))){b=c;tgt=t}}}
// ---------- spelare ----------
function player(dt){const p=G.p;p.noise=Math.max(0,p.noise-dt*14);if(p.cin){p.vx=p.vz=p.ox=p.oz=p.bob=p.roll=0;p.run=false;p.h=lerp(p.h,1.62,dt*8);return}if(p.yawT!=null){p.yaw+=clamp(angd(p.yawT,p.yaw),-dt*9,dt*9)}else p.yaw-=inp.lx;p.pitch=clamp(p.pitch-inp.ly,-1.35,1.35);if(p.pitchT!=null)p.pitch=lerp(p.pitch,p.pitchT,dt*4);
 if(p.lock){p.yaw=p.lock.yaw+clamp(angd(p.yaw,p.lock.yaw),-.55,.55);p.pitch=clamp(p.pitch,-.35,.3);if(G.vrid)p.yaw=p.lock.yaw+PI*(G.vrid=Math.min(1,G.vrid+dt*6));p.h=lerp(p.h,1.62,dt*8);p.bob=Math.sin(G.t*1.6)*.006;p.st=Math.min(1,p.st+dt*.14);const fr=.13+.07*(G.vrid||0);p.ox=Math.sin(p.lock.yaw)*fr;p.oz=Math.cos(p.lock.yaw)*fr;return}p.ox=p.oz=0;
 if(inp.crouch&&!G.lockIn){p.cr=!p.cr}const mv=Math.hypot(inp.mx,inp.my);p.run=inp.run&&mv>.3&&p.st>0&&!p.ex&&inp.my>-.3;if(p.run)p.cr=false;p.st=clamp(p.st+(p.run?-dt/(G.finale?16:7.5):dt*.17),0,1);if(p.st<=0){p.ex=true;A.gasp(1)}if(p.st>.3)p.ex=false;
 const sp=G.lockIn?0:p.run?3.95:p.cr?1.05:p.ex?1.7:2.15,s=Math.sin(p.yaw),c=Math.cos(p.yaw),ax=(s*inp.my-c*inp.mx)*sp,az=(c*inp.my+s*inp.mx)*sp,k=1-Math.exp(-dt*11);p.vx=lerp(p.vx,ax,k);p.vz=lerp(p.vz,az,k);const ox=p.x,oz=p.z;p.x+=p.vx*dt;p.z+=p.vz*dt;push(p,.27);const v=dist(ox,oz,p.x,p.z)/Math.max(dt,1e-4);p.h=lerp(p.h,p.cr?.98:1.64,1-Math.exp(-dt*9));
 const o=p.ph;p.ph+=v*dt*(p.run?1.95:p.cr?3.0:2.35);const a=clamp(v/3,0,1);p.bob=Math.abs(Math.sin(p.ph))*(-.045)*a+Math.sin(G.t*1.5)*.004;p.roll=Math.sin(p.ph)*.007*a;if(Math.floor(o/PI)!==Math.floor(p.ph/PI)&&v>.3){A.step(p.run?.62:p.cr?.10:.30,Math.random()<.35);p.noise=Math.max(p.noise,p.run?10:p.cr?1.1:4.6)}
 if(p.st<.45&&G.t-(G.br||0)>1.1){G.br=G.t;A.gasp(.5*(1-p.st))}}
function doorsUp(dt){for(const s of SKAP)s.a+=clamp(s.ta-s.a,-s.v*dt,s.v*dt);let ch=false;for(const d of[...doors,liftD]){const v=(d===liftD?.62:d.v||3)*dt;if(Math.abs(d.ta-d.a)>1e-4){d.a+=clamp(d.ta-d.a,-v,v);ch=true}}if(ch)BX=boxes()}
// ---------- bild ----------
function items(dt){const l=[];W.hide.forEach((h,i)=>{if(dist(h[0],h[1],G.p.x,G.p.z)>28)return;const r=h[2]*PI/180,c=Math.cos(r),n=Math.sin(r),s=SKAP[i].a;for(const k of[0,1]){if(!E.mesh['skap'+i+k])continue;const x=k?.4125:-.4125,X=h[0]+c*x+n*.29,Z=h[1]-n*x+c*.29;l.push({m:'skap'+i+k,kind:6,mat:s?M4.mul(M4.trs([X,0,Z],k?s:-s),M4.T([-X,0,-Z])):null})}});for(const d of doors)l.push({m:'door',mat:M4.trs([d.hx,0,d.hz],(d.o?-PI/2:0)+d.a),probe:probe(d.x,d.z)});
 for(const[s,z]of[[-1,15.5],[1,16.5]])l.push({m:'liftdoor',mat:M4.trs([3.5,0,z+s*liftD.a*.98]),probe:[.3,.2]});
 if(G.stage>=1&&G.stage<3)G.fuse.forEach(f=>{if(!f.got&&dist(f.p[0],f.p[2],G.p.x,G.p.z)<14)l.push({m:'fuse',mat:M4.trs([f.p[0],f.p[1]+.016,f.p[2]],.5,1.5),probe:[.2,.3],add:[0,0,.8+.6*Math.sin(G.t*2.4),0]})});
 for(const i of G.items)l.push({m:i.k,mat:M4.trs([i.x,i.y,i.z],i.yaw||0,1,i.rx||0),probe:probe(i.x,i.z)});
 for(const m of G.manne){if(dist(m.x,m.z,G.p.x,G.p.z)>16)continue;if(m.track&&!inView(m.x,m.z,.45))m.yaw=Math.atan2(G.p.x-m.x,G.p.z-m.z);l.push({m:'manne',mat:M4.trs([m.x,0,m.z],m.yaw),probe:probe(m.x,m.z)})}
 if(G.sheet)l.push({m:G.sheet.fallen?'sheetfloor':'sheetman',mat:M4.trs([G.sheet.x,0,G.sheet.z],G.sheet.yaw),probe:probe(G.sheet.x,G.sheet.z)});
 const q=G.pram;if(q.v>.02){const o={x:q.x+Math.sin(q.yaw)*q.v*dt,z:q.z+Math.cos(q.yaw)*q.v*dt};if(nav[(o.z*2|0)*NW+(o.x*2|0)]&&dist(o.x,o.z,G.p.x,G.p.z)>.9)Object.assign(q,o);else q.v=0;q.v*=1-dt*.28;if((q.sq-=dt)<0){q.sq=.55;A.creak([q.x,.3,q.z],.32,1.1)}}l.push({m:'pram',mat:M4.trs([q.x,0,q.z],q.yaw),probe:probe(q.x,q.z)});return l}
function frame(dt){const p=G.p,h=G.hon;let e=eye(),dir=fwd(p.yaw,p.pitch);if(G.mode==='title'){const a=Math.sin(G.t*.13)*.05;e=[6.6+Math.sin(G.t*.2)*.1,1.5,10.95];dir=fwd(PI/2+a,-.02)}
 const it=items(dt),hi=honPose(dt);if(hi)it.push(hi);if(G.shake>0){const k=G.shake*.022;e=V.add(e,[rnd(k,-k),rnd(k,-k),rnd(k,-k)]);dir=V.norm(V.add(dir,[rnd(k,-k),rnd(k,-k),rnd(k,-k)]));G.shake=Math.max(0,G.shake-dt*1.6)}
 const fc=h.on&&h.st==='face',f=G.fl;f.yaw+=angd(p.yaw,f.yaw)*(1-Math.exp(-dt*13));f.pitch=lerp(f.pitch,p.pitch,1-Math.exp(-dt*13));const hd=h.on?dist(h.x,h.z,p.x,p.z):99;let tI=f.on&&!f.dead?1-f.kill:0;if(tI&&hd<7&&h.st!=='face'&&Math.random()<(7-hd)*.022*(S.flash?1:.25))tI*=rnd(.7,.15);f.i=lerp(f.i,tI,1-Math.exp(-dt*45));const r=[-Math.cos(p.yaw),0,Math.sin(p.yaw)],cr=fc?.13:.17,fd=fc?V.norm(V.add(V.mul(fwd(p.yaw,p.pitch),.4),[-r[0]*.13,.13,-r[2]*.13])):fwd(f.yaw+Math.sin(p.ph)*.012,f.pitch-.02+Math.sin(p.ph*2)*.008),fp=V.add(V.add(e,V.mul(r,cr)),[0,fc?-.15:-.17,0]);
 if(f.on&&!p.lock&&h.st!=='face'&&G.mode==='play')it.push({m:'torch',mat:M4.trs(V.add(fp,V.add(V.add(V.mul(r,.07),[0,-.075,0]),V.mul(fd,.20))),f.yaw,.85,-f.pitch-.06),probe:[.45,.4],ns:1});
 E.draw({eye:e,dir,up:V.norm([r[0]*(p.roll||0),1,r[2]*(p.roll||0)]),fov:G.fov+(p.run?.05:0),items:it,fp:V.add(fp,V.mul(fd,.0)),fd,wide:fc,fi:f.i*(fc?.42:1),t:G.t,hon:h.on?[h.x,0,h.z]:[0,-9,0],lamp:G.lamp,em:G.em,darkR:G.darkR,darkC:[p.x,p.z],base:(G.mode==='title'?.006:.011)*S.bri,fear:G.fear,fade:G.fade,red:G.red,gain:S.bri*1.05,slit:0})}
function update(dt){if(A.out)A.out.gain.value=window.Spelhallen&&Spelhallen.isMuted()?0:.9;G.t+=dt;readInput(dt);const play=G.mode==='play';if(paused||noteOpen){inp.use=inp.pause=inp.light=inp.crouch=false;return}
 if(play){G.time+=dt;if(inp.pause){inp.pause=false;pause();return}player(dt);skap(dt);pickT();if(inp.use&&tgt&&!G.lockIn){const t=tgt;t.f()}if(inp.light&&G.stage>=2&&!G.p.lock&&!G.fl.dead){G.fl.on=!G.fl.on;A.click()}director(dt)}inp.use=inp.light=inp.crouch=inp.pause=false;
 stepSeq(dt);doorsUp(dt);if(G.mode==='play')honAI(dt);else if(G.hon.on)G.hon.t+=dt;if(G.mode==='title')title(dt);
 const h=G.hon,p=G.p,d=h.on?dist(h.x,h.z,p.x,p.z):99;const ch=h.on&&h.st==='chase';G.lamp=lerp(G.lamp,G.lampT*(1-(Math.random()<.02?.16*S.flash:0)),1-Math.exp(-dt*14));G.em=lerp(G.em,G.emT,dt*2);G.fade=lerp(G.fade,G.fadeT,1-Math.exp(-dt*2.2));G.fearT=Math.max(0,(G.fearT||0)-dt*.25);const ft=Math.max(G.fearT,h.on&&h.st!=='face'?clamp(1-d/8,0,1)*.85:0,h.st==='face'&&h.on?.6:0);G.fear=lerp(G.fear,ft,dt*2.5);
 if(A.on&&G.mode!=='end'){const e=eye();A.listen(e,fwd(p.yaw,p.pitch));A.place(A.hp,[h.x,1.8,h.z]);A.set('breath',h.on&&h.st!=='face'?1.5:0,.15);A.set('chase',ch?clamp(1.15-d/16,.25,1)*.42:0,.25);A.set('tens',G.mode==='play'?clamp((G.stage>=2?.05+G.got*.018:0)+(h.on?clamp(1-d/11,0,1)*.36:0)+G.fearT*.15,0,.5):0,.8);
  if((G.hb-=dt)<0){const k=clamp(1-d/12,0,1);if(k>.05||p.lock){G.hb=lerp(1.05,.42,k);A.heart(.35+.75*k);rumble(.12+.35*k,0,90)}else G.hb=.3}if((G.dripT-=dt)<0){G.dripT=rnd(6,1.4);A.drip([p.x+rnd(9,-9),1,p.z+rnd(9,-9)])}}
 $('dot').className=tgt&&play?'on':'';const pt=play&&tgt&&!G.lockIn?`<b>${keyName()}</b>${tgt.t}`:'';if(pt!==G.pt){G.pt=pt;$('prompt').innerHTML=pt}$('stam').style.opacity=p.st<.98&&play?1:0;$('stam').firstElementChild.style.width=p.st*100+'%'}
function title(dt){const h=G.hon;G.lampT=.62;G.emT=.5;G.tt=(G.tt||0)+dt;const c=G.tt%17;if(c>7&&!h.on){G.lamp=0;h.x=21.5;h.z=11;h.yaw=-PI/2;h.on=true;h.st='menu';h.add=.3}if(h.on){h.sp=0;if(c>12.2||c<7){G.lamp=0;h.on=false}else if(c>10.4&&h.x>19)(G.lamp=0,h.x=14.2)}if(Math.random()<.012)G.lamp*=S.flash?.1:.7}
// ---------- skyltar och lappar ----------
async function labels(){const f=(p,t)=>Promise.race([p,new Promise(r=>setTimeout(r,t))]);try{await f(Promise.all([document.fonts.load('40px "Reenie Beanie"'),document.fonts.load('40px "Special Elite"'),document.fonts.load('600 40px "Saira Condensed"')]),2500)}catch(e){}
 const c=document.createElement('canvas');c.width=c.height=2048;const g=c.getContext('2d'),Q=[];const L=(x,y,z,rot,w,h,a,b,A,B)=>{const r=rot*PI/180,u=[Math.cos(r)*w,0,-Math.sin(r)*w],v=[0,h,0];Q.push({p:[x-u[0]/2+Math.sin(r)*.012,y-h/2,z-u[2]/2+Math.cos(r)*.012],u,v,uv:[a/2048,b/2048,(a+A)/2048,(b+B)/2048]})};
 const stain=(x,y,w,h,n)=>{g.save();g.beginPath();g.rect(x,y,w,h);g.clip();for(let i=0;i<n;i++){const X=x+rnd(w),Y=y+rnd(h),R=rnd(w*.35,8),q=g.createRadialGradient(X,Y,0,X,Y,R);q.addColorStop(0,`rgba(60,38,14,${rnd(.28,.05)})`);q.addColorStop(1,'rgba(60,38,14,0)');g.fillStyle=q;g.fillRect(x,y,w,h)}g.restore()};
 const plate=(t,i,bg='#c9c3ae',fg='#1b1a17')=>{const x=(i%3)*520,y=(i/3|0)*120;g.fillStyle=bg;g.fillRect(x,y,512,112);g.strokeStyle=fg;g.lineWidth=4;g.strokeRect(x+8,y+8,496,96);g.fillStyle=fg;g.font='600 70px "Saira Condensed","Arial Narrow",sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(t,x+256,y+60,470);stain(x,y,512,112,9);return[x,y,512,112]};
 [['TVÄTTSTUGA',12.5,10,0],['TORKRUM',24.5,10,0],['MANGELRUM',34.5,10,0],['FÖRRÅD',9.5,12,180],['FÖRRÅD',15.5,20,0],['CYKLAR',21,15.5,-90],['ELCENTRAL',34,16.5,90],['PANNRUM',10.5,22,180],['SKYDDSRUM',28.5,22,180],['TORKRUM',18,5.5,-90],['HISS',4,16,90]].forEach(([t,x,z,r],i)=>L(x,2.265,z,r,.95,.208,...plate(t,i,t==='SKYDDSRUM'?'#b8641c':t==='ELCENTRAL'?'#b99a2b':undefined)));
 g.fillStyle='#c9c3ae';g.fillRect(0,500,760,420);g.fillStyle='#1b1a17';g.font='600 58px "Saira Condensed","Arial Narrow",sans-serif';g.textAlign='left';['← TVÄTT  TORK  MANGEL','← FÖRRÅD  CYKLAR','↑ ELCENTRAL','PANNRUM  SKYDDSRUM →'].forEach((t,i)=>{g.textAlign=t.endsWith('→')?'right':'left';g.fillText(t,t.endsWith('→')?730:30,560+i*98,700)});stain(0,500,760,420,20);L(6,1.62,16,-90,1.25,.69,0,500,760,420);
 g.fillStyle='#cfc8b0';g.fillRect(800,500,900,700);g.fillStyle='#1b1a17';g.textAlign='left';g.font='44px "Special Elite","Courier New",monospace';g.fillText('BOKNINGSLISTA',830,550);const nm=['Lindqvist','Haddad','E. Sandell','Berg','Ylvasdotter'];for(let r=0;r<9;r++){g.fillStyle='#1b1a17';g.font='34px "Special Elite","Courier New",monospace';g.fillRect(820,590+r*64,860,2);g.fillText(['19:00','20:00','21:00','22:00','23:00','01:00','02:00','03:00','04:00'][r],835,625+r*64);g.font='46px "Reenie Beanie","Bradley Hand",cursive';for(let k=0;k<4;k++){const n=r===7?'E. Sandell':Math.random()<.5?nm[(r*3+k*2)%5===2?0:(r*3+k*2)%5]:'';g.fillStyle=r===7?'#7a1509':'#26324f';if(n)g.fillText(n,970+k*182,625+r*64,170)}}stain(800,500,900,700,24);L(14.4,1.5,10.05,0,.87,.66,800,500,900,700);
 W.notes.forEach(([x,y,z,i],k)=>{const X=(k%7)*290,Y=1220+(k/7|0)*410;g.fillStyle=['#cfc5a6','#c9c6b4','#d2c79b'][k%3];g.fillRect(X,Y,280,396);g.fillStyle='#1d1a22';g.font='27px "Reenie Beanie","Bradley Hand",cursive';g.textAlign='left';let ty=Y+52;for(const ln of NOTES[i].split('\n')){let cur='';for(const w of ln.split(' ')){if(g.measureText(cur+w).width>236){g.fillText(cur,X+22,ty);ty+=25;cur=''}cur+=w+' '}g.fillText(cur,X+22,ty);ty+=25}stain(X,Y,280,396,8);const N={0:0,1:-90,2:-90,3:90,4:90,5:90,6:0,7:90},rot={0:0,1:-90,2:-90,4:90,3:90,5:90,6:0,7:90}[i];L(x-Math.sin(rot*PI/180)*.026,y,z-Math.cos(rot*PI/180)*.026,rot,.215,.302,X,Y,280,396)});E.labels(c,Q)}
// ---------- start ----------
let last=0,slow=0;function tick(n){requestAnimationFrame(tick);const dt=clamp((n-last)/1000,.001,.05);if(n-last<7)return;const raw=n-last;last=n;update(dt);if(!paused)frame(dt);if(document.visibilityState==='visible'&&G.mode==='play'){slow=lerp(slow,raw,.02);if(slow>27&&raw<200&&E.scale>.55){E.scale*=.85;slow=17;if(E.scale<.75)E.msaa=2}}}
(async()=>{try{E=new Engine(cv);opt();keysUI();await E.load();await labels();reset();G.fadeT=1;show('title');requestAnimationFrame(tick);window.TV={get G(){return G},E,A,S,doors,liftD,update,frame,begin,wake,honAt,honOff,takeFuse,insert,EV,kill,path,plen,nav,inp,K,W,step(s,dt=1/60,r=0){for(let i=0;i<s/dt;i++)update(dt);frame(dt)}}}catch(e){$('load').textContent='Spelet kunde inte starta: '+e.message+'. Prova Chrome eller Firefox.';show('load');console.error(e)}})();
}
