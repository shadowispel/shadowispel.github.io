// VÄCK INTE JÄTTEN: reglerna. Inget här ritar något, så robotspelaren kan köra samma kod.
'use strict';
const cl=(v,a=0,b=1)=>v<a?a:v>b?b:v,lp=(a,b,t)=>a+(b-a)*t,rnd=(a=1,b)=>b===undefined?Math.random()*a:a+Math.random()*(b-a);
// del 2 (dejten) har egna områden, verktyg och uppgraderingar i data2.js
const R2=window.R2;
const ZON=R2?.ZON||[
 {n:'Kinden',v:1,hp:1,l:[.75,1.25]},{n:'Skägget',v:3,hp:5,l:[2.5,3.8]},{n:'Mustaschen',v:12,hp:26,l:[2.3,3.2]},{n:'Näsborrarna',v:45,hp:95,l:[1.6,2.5]},
 {n:'Ögonbrynen',v:70,hp:420,l:[1.8,2.7]},{n:'Öronen',v:150,hp:1500,l:[1.6,2.6]},{n:'Kalufsen',v:260,hp:3400,l:[3.6,5.4]}];
const VERK=R2?.VERK||[
 {n:'Nagelsax',m:'sax0',typ:'sax',d:1,r:1.7,k:1,t:.27,ljud:1.6,fram:1.6,txt:'Ett strå i taget. Någonstans måste man börja.'},
 {n:'Frisörsax',m:'sax1',typ:'sax',d:1.7,r:1.9,k:3,t:.30,ljud:2.2,fram:1.7,txt:'Tar tre strån i ett klipp.',pris:70},
 {n:'Häcksax',m:'sax2',typ:'sax',d:3.4,r:2.3,k:7,t:.42,ljud:4,fram:1.9,txt:'Kapar en hel tuva per klipp.',pris:1200},
 {n:'Lie',m:'lie',typ:'lie',d:6,r:2.9,k:15,t:.58,ljud:4.5,fram:2.0,txt:'Sveper ner allt framför dig.',pris:15000},
 {n:'Trimmer',m:'trim',typ:'trim',d:7,r:2.6,k:5,t:.13,ljud:1.9,fram:2.1,txt:'Surrar på så länge du håller in.',pris:80000},
 {n:'Åkgräsklippare',m:'klippare',typ:'aker',d:20,r:3.4,k:9,t:.12,ljud:2.4,fram:2.6,aker:1.7,txt:'Suger sig fast i jätten: kör på väggar och under näsan. Bullrar.',pris:450000},
 {n:'Skördetröska',m:'troska',typ:'aker',d:65,r:4.6,k:18,t:.12,ljud:3,fram:3.6,aker:1.75,txt:'Fem meter bred, helt orimlig och sitter fast på väggar.',pris:1.2e6},
 {n:'Guldhyveln',m:'hyvel',typ:'aker',d:220,r:5.2,k:30,t:.11,ljud:1.4,fram:3.2,aker:2.3,txt:'En rakhyvel att surfa på, även längs väggar. Tyst och livsfarlig för hår.',pris:7e6}];
const UPP=R2?.UPP||{
 skarpa:{n:'Vässa',txt:'Skär 35 % bättre.',p:35,x:1.9,max:40},
 sack:{n:'Större säck',txt:'Rymmer 45 % mer hår.',p:25,x:1.8,max:30},
 skor:{n:'Snabbare skor',txt:'Spring fortare och hoppa högre.',p:90,x:2.7,max:8},
 toffel:{n:'Filttofflor',txt:'Du låter 14 % mindre.',p:160,x:2.6,max:10},
 spinn:{n:'Spinneri',txt:'Allt hår blir värt 25 % mer.',p:200,x:2.45,max:30},
 tomte:{n:'Anställ en tomte',txt:'Klipper och bär själv, även när du är borta.',p:260,x:2.3,max:14},
 skola:{n:'Tomteskolan',txt:'Tomtarna blir snabbare och klarar segare hår.',p:900,x:2.5,max:20},
 kvarn:{n:'Snarkkvarn',txt:'Snurrar på snarkningarna och ger mynt.',p:150,x:2.7,max:10},
 blad:{n:'Längre kvarnblad',txt:'Alla kvarnar ger 70 % mer.',p:700,x:2.7,max:20}};
const STN=R2?.STN||[{n:'Kinden',x:21.3,z:-.3},{n:'Hakan',x:0,z:50.4,pris:600},{n:'Pannan',x:0,z:-29.3,pris:60000},{n:'Höger öra',x:55.8,z:4.5,pris:300000},{n:'Vänster öra',x:-55.8,z:4.5,med:3}];
const SAKER=R2?.SAKER||[['skepp',1,'Ett vikingaskepp','De seglade vilse i skägget år 893.'],['cykel',1,'En cykel','Punktering på bakhjulet. Så klart.'],['piano',1,'Ett piano','Så det var därifrån ljudet kom.'],['fisk',1,'Ett fiskben','Från middagen. Eller från 1700-talet.'],['ko',1,'En ko','Hon heter Majros och hon vill stanna.'],['gaffel',2,'En gaffel','Den har letats efter. Länge.'],['ankare',2,'Ett ankare','Det förklarar att mustaschen hänger.'],['lampa',3,'En ficklampa','Den lyser fortfarande. Var är ägaren?'],['bo',4,'Ett fågelbo','Tre ägg. Ett av dem blinkade.'],['lurar',5,'Ett par hörlurar','Spelar samma visa om och om igen.'],['krona',6,'En krona','Kungen har sagt att han aldrig tappat den.'],['talt',6,'Ett tält','Lappen säger: Tillbaka strax. Förra frisören.']];
const FINN=(R2?.FINN||[[-9.5,-20],[12,-23.5],[-17,3],[19,6],[-6,31],[1.5,11.5],[-21,-12],[7.5,-16]]).map(q=>q.map(v=>v*SK));
const DROM=[{id:'far',n:'Han drömmer om får',txt:'Allt hår är värt tre gånger mer!',t:22},{id:'mane',n:'Han drömmer om månen',txt:'Du väger nästan ingenting!',t:22},{id:'blixt',n:'Han drömmer om racerbilar',txt:'Dina verktyg går dubbelt så fort!',t:18},{id:'regn',n:'Han drömmer om pannkakor',txt:'Det regnar mynt!',t:6}];
const SNARK=6.6,TYST=.75; // andetagets längd och när det blir tyst

class Varld{
 constructor(W){const b=unB(W.bin);W.bin=null;this.b=b;this.W=W;const g=W.g;this.g=new Int8Array(b,W.off.g[0],W.off.g[1]);[this.nx,this.ny,this.nz]=g.n;this.h=g.h;this.lo=g.lo;
  this.tw=this.nx;this.tb=new Float32Array(this.nx*this.nz);for(let i=0;i<this.nx;i++)for(let k=0;k<this.nz;k++){let y=-3;for(let j=this.ny-2;j>0;j--){const a=this.g[(i*this.ny+j)*this.nz+k],c=this.g[(i*this.ny+j+1)*this.nz+k];if(a<=0&&c>0){y=this.lo[1]+(j+a/(a-c))*this.h;break}}this.tb[i*this.nz+k]=y}
  const H=new Int16Array(b,W.off.h[0],W.off.h[1]),N=H.length/8;let s=9301;const r=()=>(s=(s*16807)%2147483647)/2147483647;let L=[];for(let i=0;i<N;i++){const p=[H[i*8]*W.s,H[i*8+1]*W.s,H[i*8+2]*W.s],z=H[i*8+6];if(STN.some(q=>Math.hypot(q.x-p[0],q.z-p[2])<2.6&&p[1]>this.topp(q.x,q.z)-3&&z!==3)||FINN.some(q=>Math.hypot(q[0]-p[0],q[1]-p[2])<1.3&&z!==3&&p[1]>15))continue;L.push([...p,H[i*8+3]/32000,H[i*8+4]/32000,H[i*8+5]/32000,z,r()])}
  // föremålens platser: ett strå per sak, röj runt omkring
  let q=77;const r2=()=>(q=(q*48271)%2147483647)/2147483647;this.saker=SAKER.map(([id,z,n,txt],i)=>{const k=L.filter(h=>h[6]===z&&(R2||(z!==1||h[4]>.75)&&(z!==5||h[4]>.6)&&(z!==6||h[4]>.6)&&(z!==3||h[4]>.6)));let b=k[0],bd=-1;for(let j=0;j<60;j++){const c=k[(r2()*k.length)|0],d=Math.min(30,...(this._sk||[]).map(o=>Math.hypot(o[0]-c[0],o[2]-c[2])));if(d>bd){bd=d;b=c}}(this._sk=this._sk||[]).push(b);return{id,z,n,txt,i,p:[b[0],b[1],b[2]],nn:[b[3],b[4],b[5]],yaw:r2()*6.28,tagen:0}});L=L.filter(h=>!this.saker.some(o=>o.z===h[6]&&Math.hypot(o.p[0]-h[0],o.p[1]-h[1],o.p[2]-h[2])<(o.z===1?1.25:.8)));
  const C=9;L.sort((a,b)=>Math.floor((a[0]+90)/C)*99+Math.floor((a[2]+90)/C)-Math.floor((b[0]+90)/C)*99-Math.floor((b[2]+90)/C)||a[1]-b[1]);const M=this.N=L.length;this.st=new Float32Array(M*8);this.dyn=new Float32Array(M*2);this.full=new Float32Array(M);this.hp=new Float32Array(M);this.ren=new Uint8Array(M);this.zon=new Uint8Array(M);this.tagen=new Float32Array(M);this.cell=new Map();this.antal=ZON.map(()=>0);this.rensat=ZON.map(()=>0);this.rutor=[];let nu=-1;
  L.forEach((h,i)=>{this.st.set(h,i*8);const z=h[6]|0,Z=ZON[z];this.zon[i]=z;this.antal[z]++;this.full[i]=lp(Z.l[0],Z.l[1],r());const c=Math.floor(h[0]/2)*512+Math.floor(h[2]/2);(this.cell.get(c)||this.cell.set(c,[]).get(c)).push(i);const k=Math.floor((h[0]+90)/C)*99+Math.floor((h[2]+90)/C);if(k!==nu){nu=k;this.rutor.push({a:i,n:0,lo:[99,99,99],hi:[-99,-99,-99]})}const R=this.rutor[this.rutor.length-1];R.n++;for(let a=0;a<3;a++){R.lo[a]=Math.min(R.lo[a],h[a]);R.hi[a]=Math.max(R.hi[a],h[a])}});
  for(const R of this.rutor){R.c=R.lo.map((v,a)=>(v+R.hi[a])/2);R.r=Math.hypot(...R.lo.map((v,a)=>R.hi[a]-v))/2+3.5}this.nollst();this.vaxt=0}
 nollst(){for(let i=0;i<this.N;i++){this.dyn[i*2]=this.full[i];this.dyn[i*2+1]=0;this.hp[i]=ZON[this.zon[i]].hp;this.ren[i]=0}this.rensat.fill(0);this.a=0;this.b_=this.N}
 rakat(i){if(!this.ren[i]){this.ren[i]=1;this.rensat[this.zon[i]]++}}
 rort(i){this.a=Math.min(this.a,i);this.b_=Math.max(this.b_,i+1)}
 s(x,y,z){const h=this.h,n=this.ny,m=this.nz;let a=(x-this.lo[0])/h,b=(y-this.lo[1])/h,c=(z-this.lo[2])/h;a=cl(a,0,this.nx-1.01);b=cl(b,0,n-1.01);c=cl(c,0,m-1.01);const i=a|0,j=b|0,k=c|0;a-=i;b-=j;c-=k;const g=this.g,o=(i*n+j)*m+k,p=n*m;const e=(q)=>{const u=g[q]*(1-c)+g[q+1]*c,v=g[q+m]*(1-c)+g[q+m+1]*c;return u*(1-b)+v*b};return(e(o)*(1-a)+e(o+p)*a)/40}
 grad(x,y,z){const e=.35;return V.norm([this.s(x+e,y,z)-this.s(x-e,y,z),this.s(x,y+e,z)-this.s(x,y-e,z),this.s(x,y,z+e)-this.s(x,y,z-e)])}
 topp(x,z){let a=cl((x-this.lo[0])/this.h,0,this.nx-1.01),c=cl((z-this.lo[2])/this.h,0,this.nz-1.01);const i=a|0,k=c|0,t=this.tb,m=this.nz;a-=i;c-=k;return(t[i*m+k]*(1-c)+t[i*m+k+1]*c)*(1-a)+(t[(i+1)*m+k]*(1-c)+t[(i+1)*m+k+1]*c)*a}
 nara(p,R,f){const a=Math.floor((p[0]-R)/2),b=Math.floor((p[0]+R)/2),c=Math.floor((p[2]-R)/2),d=Math.floor((p[2]+R)/2);for(let i=a;i<=b;i++)for(let j=c;j<=d;j++){const l=this.cell.get(i*512+j);if(l)for(const k of l)f(k)}}
}

class Spel{
 constructor(W){this.w=W;this.S={mynt:0,tot:0,verk:0,upp:{},stn:1,saker:[],rykte:0,klart:0,tid:0,klippt:0,guld:0,drom:0};this.p={x:14,y:0,z:7,vx:0,vy:0,vz:0,yaw:.6,pitch:-.12,mark:0,steg:0};this.p.y=W.topp(14,7)+.1;this.sack=0;this.sackv=0;this.vak=0;this.oga=0;this.ogaT=0;this.andT=0;this.and=0;this.takt=0;this.taktK=0;this.tomtar=[];this.drommen=null;this.bubbla=null;this.nastaDrom=50;this.pip=[];this.cd=0;this.t=0;this.flyg=null;this.stil=0;this.h=[];this.ink=0;this.inkT=[];this.guldstra=null;this.fulltT=0;this.finn=FINN.map(([x,z],i)=>({x,z,y:W.topp(x,z),s:0,kvar:5,vila:0,i}));this.kvarnpos=[[9.2,17.5],[-9.2,17.5],[10.8,14],[-10.8,14],[0,3],[8.2,4.5],[-8.2,4.5],[12,17],[-12,17],[0,-4]].map(([a,b])=>[a*SK,W.topp(a*SK,b*SK),b*SK]);this.vax=[];for(let k=0;k<10;k++){const sx=k%2?-1:1,q=k/2|0,x=SK*sx*[31.5,28.5,25.5,22.5,18.5][q],z=SK*(-3+[1.2,-1.3,.9,-1,.3][q]);let y=9;for(let i=0;i<90&&W.s(x,y,z)>.02;i++)y-=.12;this.vax.push({p:[x,y,z],hp:1800,s:lp(.7,1.1,((k*37)%10)/10)})}}
 e(n,o){this.h.push([n,o])}
 lvl(k){return this.S.upp[k]||0}
 pris(k){const u=UPP[k];return Math.ceil(u.p*Math.pow(u.x,this.lvl(k)))}
 get cap(){return Math.round(24*Math.pow(1.45,this.lvl('sack')))}
 get kraft(){return Math.pow(1.35,this.lvl('skarpa'))}
 get mult(){return Math.pow(1.25,this.lvl('spinn'))*(1+.06*this.S.saker.length)*Math.pow(4,this.S.rykte)*(this.drommen?.id==='far'?3:1)}
 get fart(){return 6.2*(1+.09*this.lvl('skor'))}
 get tyst(){return this.andT>TYST}
 kvarnInk(){return this.lvl('kvarn')*1.1*Math.pow(1.7,this.lvl('blad'))*Math.pow(4,this.S.rykte)*(1+.06*this.S.saker.length)}
 tjana(m){this.S.mynt+=m;this.S.tot+=m;this.ink+=m}
 kop(k){const S=this.S;if(k==='verk'){const v=VERK[S.verk+1];if(!v||S.mynt<v.pris)return false;S.mynt-=v.pris;S.verk++;this.e('kop',v.n);return true}if(k==='stn'){const n=STN[S.stn];if(!n||S.mynt<n.pris)return false;S.mynt-=n.pris;S.stn+=S.stn===3?2:1;this.e('kop',n.n);this.e('stn');return true}const p=this.pris(k);if(this.lvl(k)>=UPP[k].max||S.mynt<p)return false;S.mynt-=p;S.upp[k]=this.lvl(k)+1;this.e('kop',UPP[k].n);return true}
 stationer(){return STN.slice(0,this.S.stn)}
 klart(z){return this.w.rensat[z]/Math.max(1,this.w.antal[z])}
 get allt(){let a=0,b=0;for(let z=0;z<7;z++){a+=this.w.rensat[z];b+=this.w.antal[z]}return a/b}
 klipp(i,dmg,vem){const w=this.w,z=w.zon[i],Z=ZON[z],L=w.dyn[i*2],full=w.full[i];w.hp[i]-=dmg;w.dyn[i*2+1]=1;w.rort(i);if(w.hp[i]>0)return 0;const ny=!w.ren[i],fr=w.st[i*8+7],guld=fr>.985;const v=Z.v*(ny?1:.28)*(guld&&ny?15:1);w.rakat(i);w.dyn[i*2]=.06+.05*fr;w.dyn[i*2+1]=0;w.hp[i]=Z.hp*.4;w.tagen[i]=this.t;this.S.klippt++;if(vem==='du'||ny&&guld)this.e('klippt',{i,L:L-.08,z,guld:guld&&ny,vem});if(guld&&ny)this.S.guld++;this.koll(z);return v}
 // de sista stråna i en zon ramlar av själva
 koll(z){const w=this.w;if(w.rensat[z]<w.antal[z]&&w.rensat[z]>=w.antal[z]*.965){let k=0;for(let i=0;i<w.N;i++)if(w.zon[i]===z&&!w.ren[i]){w.rakat(i);const L=w.dyn[i*2];w.dyn[i*2]=.08;w.hp[i]=ZON[z].hp*.4;w.tagen[i]=this.t;w.rort(i);if(k++<60)this.e('klippt',{i,L,z,vem:'jatte'});this.tjana(ZON[z].v*this.mult)}w.rensat[z]=w.antal[z];this.e('zon',z)}}
 mal(){const p=this.p,V_=VERK[this.S.verk],cp=Math.cos(p.pitch),f=[Math.sin(p.yaw)*cp,Math.sin(p.pitch),Math.cos(p.yaw)*cp];if(V_.aker&&!this.rep){const F=p.G?p.F:[Math.sin(p.yaw),0,Math.cos(p.yaw)],c=V.add(this.hojd(.6),V.mul(F,V_.fram));if(p.G){const s=this.w.s(...c);if(Math.abs(s)<3)return V.sub(c,V.mul(this.w.grad(...c),cl(s-.6,-2.5,2.5)))}return c}return[p.x+f[0]*V_.fram,p.y+1.35+f[1]*(V_.fram+.6),p.z+f[2]*V_.fram]}
 anvand(){const S=this.S,T=this.rep&&VERK[S.verk].aker?{...VERK[4],d:VERK[S.verk].d,k:8}:VERK[S.verk],w=this.w;if(this.cd>0)return;this.cd=T.t/(this.drommen?.id==='blixt'?2:1);const c=this.mal();let bra=0;
  if(this.bubbla&&Math.hypot(this.bubbla.x-c[0],this.bubbla.y-c[1],this.bubbla.z-c[2])<T.r+1.6)this.poppa();
  if(this.guldstra&&Math.hypot(this.guldstra.x-c[0],this.guldstra.y+1-c[1],this.guldstra.z-c[2])<T.r+1.2){this.guldstra.hp-=T.d*this.kraft;this.guldstra.darr=1;this.e('hugg',{z:6,k:1});if(this.guldstra.hp<=0){this.guldstra=null;this.S.klart=1;this.e('slut')}return}
  for(const v of this.vax)if(v.hp>0&&Math.hypot(v.p[0]-c[0],v.p[1]+.4-c[1],v.p[2]-c[2])<T.r+.7){v.hp-=T.d*this.kraft;v.sk=1;bra=1;if(v.hp<=0){const m=9000*v.s*this.mult;this.tjana(m);this.e('vax',{p:v.p,m})}}
  if(this.sack>=this.cap){if(this.t-this.fulltT>1.6){this.fulltT=this.t;this.e('full')}return}
  const L=[];w.nara(c,T.r+1,i=>{const ln=w.dyn[i*2];if(ln<w.full[i]*.24)return;const o=i*8,s=w.st,q=Math.min(ln*.5,.9),d=Math.hypot(s[o]+s[o+3]*q-c[0],(s[o+1]+s[o+4]*q-c[1])*.8,s[o+2]+s[o+5]*q-c[2]);if(d<T.r)L.push([d-(w.ren[i]?0:.6),i])});if(!L.length){this.e('miss');if(!bra)return}L.sort((a,b)=>a[0]-b[0]);let n=0,seg=0,z=0;for(const[,i]of L.slice(0,T.k)){z=w.zon[i];if(this.sack>=this.cap)break;const v=this.klipp(i,T.d*this.kraft,'du');if(v){n++;this.sack++;this.sackv+=v*this.mult*(1+this.takt*.1)}else seg=Math.max(seg,w.hp[i]/(T.d*this.kraft))}
  this.e('hugg',{z,k:n,seg});if(seg>9&&this.t-(this.segT||-99)>9){this.segT=this.t;this.e('seg',z)}
  if(!this.tyst)this.taktK=1;else{if(this.takt>0&&this.andT>TYST+.05){this.takt=0;this.e('takt',0)}const kans=[1,1,1.15,1.4,1.5,1.3,1][z];this.vak+=T.ljud*Math.pow(.86,this.lvl('toffel'))*kans*(1+.0*n)}}
 poppa(){const b=this.bubbla;this.bubbla=null;const D=DROM[(rnd()*DROM.length)|0];this.S.drom++;this.drommen={...D,kvar:D.t};this.e('drom',{D,p:[b.x,b.y,b.z]});if(D.id==='regn'){const m=Math.max(40*Math.pow(4,this.S.rykte),this.takti()*45+this.kvarnInk()*30);this.regn=m/D.t}}
 takti(){return this.inkSnitt||0}
 spring(o){Object.assign(this.p,{vx:o[0],vy:o[1],vz:o[2],mark:0})}
 nys(){const p=this.p;const d=V.norm([p.x*.5+rnd(-3,3),0,p.z+8]);this.e('nys');this.spring([d[0]*16,22,d[2]*12+5]);this.flygT=1.2;const f=Math.round(this.sack*.4);if(f){this.sackv*=1-f/this.sack;this.sack-=f;this.e('tapp',f)}this.vak=0;this.oga=0}
 skjut(){const p=this.p,s=this.stationer();if(s.length<2||this.flyg)return false;let b=-1;s.forEach((q,i)=>{if(Math.hypot(q.x-p.x,q.z-p.z)<4)b=i});if(b<0)return false;const m=s[(b+1)%s.length],y=this.w.topp(m.x+1.6,m.z+1.6);this.flyg={a:[p.x,p.y,p.z],b:[m.x+1.6,y+.3,m.z+1.6],t:0,T:2.1};this.e('katapult',m.n);return true}
 tick(dt,inp){const S=this.S,p=this.p,w=this.w;this.t+=dt;S.tid+=dt;this.cd-=dt;const fas=this.andT;this.andT=(this.andT+dt/SNARK)%1;this.and=this.andT<.36?Math.sin(this.andT/.36*Math.PI*.5):this.andT<TYST?Math.cos((this.andT-.36)/(TYST-.36)*Math.PI*.5):0;
  if(fas<.02&&this.andT>=.02)this.e('snark');if(fas<.36&&this.andT>=.36)this.e('utandning');if(fas<TYST&&this.andT>=TYST){this.e('tyst');if(this.taktK){this.takt=Math.min(10,this.takt+1);this.e('takt',this.takt)}else if(this.takt){this.takt--;}this.taktK=0}
  // sömnen
  if(this.oga>0){this.ogaT+=dt;this.oga=Math.min(1,this.ogaT*2.2);const ror=Math.hypot(inp.mx,inp.my)>.15&&!this.flyg||inp.kl;if(this.ogaT>1.15&&ror){this.nys()}else if(this.ogaT>4.6){this.oga=0;this.vak=25;const m=Math.max(15,this.takti()*20);this.tjana(m);this.e('somna',m)}}else{this.vak=Math.max(0,this.vak-dt*(this.tyst?3.2:6.5));if(this.vak>=100){this.oga=.01;this.ogaT=0;this.takt=0;this.e('oga')}}
  // rörelse
  if(this.flyg){p.G=0;const f=this.flyg;f.t+=dt/f.T;const k=cl(f.t);p.x=lp(f.a[0],f.b[0],k);p.z=lp(f.a[2],f.b[2],k);p.y=lp(f.a[1],f.b[1],k)+Math.sin(k*Math.PI)*22;p.vx=p.vy=p.vz=0;if(k>=1){this.flyg=null;this.e('land',9)}}else this.ga(dt,inp);
  if(inp.kl&&this.oga<=0)this.anvand();
  // sälj vid vågen
  const st=this.stationer().find(q=>Math.hypot(q.x-p.x,q.z-p.z)<4&&Math.abs(w.topp(q.x,q.z)-p.y)<4);this.vidStn=st||null;if(st&&this.sack>0){const n=Math.min(this.sack,Math.max(1,Math.ceil(this.cap*dt/.9))),v=this.sackv*n/this.sack;this.sack-=n;this.sackv-=v;if(!this.sack)this.sackv=0;this.tjana(v);this.salt=(this.salt||0)+v;this.e('salj',{n,v,st});if(!this.sack){this.e('salt',this.salt);this.salt=0}}
  // saker och finnar
  for(const o of w.saker)if(!o.tagen&&Math.hypot(o.p[0]-p.x,o.p[1]-p.y,o.p[2]-p.z)<2.3){o.tagen=1;S.saker.push(o.id);const m=Math.max(60,ZON[o.z].v*45*this.mult);this.tjana(m);this.e('sak',{o,m})}
  for(const f of this.finn){f.s*=Math.exp(-dt*5);if(f.vila>0){f.vila-=dt;if(f.vila<=0)f.kvar=5;continue}if(Math.hypot(f.x-p.x,f.z-p.z)<1.5&&p.y<f.y+1.15&&p.y>f.y-.6&&p.vy<=.5){p.vy=15+this.lvl('skor')*.7;p.mark=0;f.s=1;f.kvar--;this.e('studs',f);if(f.kvar<=0){f.vila=150;const m=Math.max(25,this.takti()*25);this.tjana(m);this.e('finne',{f,m});p.vy*=1.35}}}
  // drömmar
  if(this.drommen){this.drommen.kvar-=dt;if(this.drommen.id==='regn')this.tjana(this.regn*dt);if(this.drommen.kvar<=0){this.drommen=null;this.e('drom0')}}else if(!this.bubbla){this.nastaDrom-=dt;if(this.nastaDrom<=0){this.nastaDrom=rnd(55,95);const a=rnd(6.28);this.bubbla={x:cl(p.x+Math.sin(a)*13,-36,36),z:cl(p.z+Math.cos(a)*13,-50,50),y:0,t:0,a:rnd(6.28)};this.bubbla.y=w.topp(this.bubbla.x,this.bubbla.z)+5;this.e('bubbla')}}
  if(this.bubbla){const b=this.bubbla;b.t+=dt;b.x=cl(b.x+Math.sin(b.a+b.t*.2)*dt*.8,-38,38);b.z=cl(b.z+Math.cos(b.a+b.t*.2)*dt*.8,-54,54);b.y=lp(b.y,w.topp(b.x,b.z)+2.6+.5*Math.sin(b.t*1.3),dt*.8);if(Math.hypot(b.x-p.x,b.y-p.y-1,b.z-p.z)<2)this.poppa();else if(b.t>38)this.bubbla=null}
  // kvarnar och tomtar
  const kv=this.lvl('kvarn');if(kv){this.tjana(this.kvarnInk()*dt*(this.tyst?.35:1.45))}
  while(this.tomtar.length<this.lvl('tomte')){const q=STN[0];this.tomtar.push({x:q.x+rnd(-2,2),z:q.z+rnd(-2,2),y:0,yaw:0,st:'sok',b:0,v:0,mal:null,t:rnd(1),fas:rnd(6),h:rnd()})}for(const t of this.tomtar)this.tomte(t,dt);
  if(this.allt>=1&&!this.guldstra&&!S.klart){const x=0,z=12;this.guldstra={x,z,y:w.topp(x,z),hp:30000,darr:0};this.e('sista')}
  this.inkTid=(this.inkTid||0)+dt;if(this.inkTid>=1){this.inkSnitt=lp(this.inkSnitt||0,this.ink/this.inkTid,.05);this.ink=0;this.inkTid=0}}
 tomte(t,dt){const w=this.w;t.fas+=dt;if(this.oga>0){t.st2='stel';return}t.st2='';const sk=this.lvl('skola'),far=3.6*(1+.10*sk),dm=.9*Math.pow(1.42,sk),kap=5+2*sk;
  const mot=(x,z,r)=>{const dx=x-t.x,dz=z-t.z,d=Math.hypot(dx,dz);if(d<r)return true;t.yaw=Math.atan2(dx,dz);const k=Math.min(d,far*dt);t.x+=dx/d*k;t.z+=dz/d*k;t.y=w.topp(t.x,t.z);t.gar=1;return false};t.gar=0;t.y=w.topp(t.x,t.z);
  if(t.st==='sok'){t.t-=dt;if(t.t>0)return;let b=-1,bd=1e9;for(let k=0;k<140;k++){const i=(Math.random()*w.N)|0,z=w.zon[i];if(z===3||z===5||ZON[z].hp/dm>16)continue;if(w.dyn[i*2]<w.full[i]*.3)continue;const d=Math.hypot(w.st[i*8]-t.x,w.st[i*8+2]-t.z)-(Math.log(ZON[z].v)*9)*(w.ren[i]?.3:1);if(d<bd){bd=d;b=i}}if(b<0){t.t=1;return}t.mal=b;t.st='ga'}
  else if(t.st==='ga'){if(mot(w.st[t.mal*8],w.st[t.mal*8+2],1.1)){t.st='klipp';t.t=.55}}
  else if(t.st==='klipp'){t.t-=dt;if(t.t<=0){t.t=.55/(1+.04*sk);const i=t.mal;if(w.dyn[i*2]<w.full[i]*.24){t.st='sok';t.t=0;return}const v=this.klipp(i,dm,'tomte');if(v){t.b++;t.v+=v;if(t.b>=kap){t.st='hem'}else{let b=-1,bd=5;w.nara([t.x,t.y,t.z],3.5,j=>{if(w.dyn[j*2]<w.full[j]*.3||w.zon[j]===3||w.zon[j]===5||ZON[w.zon[j]].hp/dm>16)return;const d=Math.hypot(w.st[j*8]-t.x,w.st[j*8+2]-t.z);if(d<bd){bd=d;b=j}});if(b>=0){t.mal=b;t.st='ga'}else{t.st='sok';t.t=0}}}}}
  else{let b=null,bd=1e9;for(const q of this.stationer()){const d=Math.hypot(q.x-t.x,q.z-t.z);if(d<bd){bd=d;b=q}}if(mot(b.x,b.z,1.9)){const m=t.v*this.mult*.7;this.tjana(m);this.e('tomtesalj',{t,m});t.b=0;t.v=0;t.st='sok';t.t=.3}}}
 // dit man tittar, och en punkt h ovanför marken. p.G=1: man åker och har botten mot jätten, p.U är upp och p.F är framåt
 blick(){const p=this.p,c=Math.cos(p.pitch),s=Math.sin(p.pitch);return p.G?V.add(V.mul(p.F,c),V.mul(p.U,s)):[Math.sin(p.yaw)*c,s,Math.cos(p.yaw)*c]}
 hojd(h){const p=this.p;return p.G?V.add([p.x,p.y,p.z],V.mul(p.U,h)):[p.x,p.y+h,p.z]}
 // åkverktygen: gravitationen drar alltid in mot huden, så man kan köra runt hela jätten
 grav(dt,inp){const p=this.p,w=this.w,T=VERK[this.S.verk],mane=this.drommen?.id==='mane';
  if(!p.G){p.G=1;p.U=[0,1,0];p.F=[Math.sin(p.yaw),0,Math.cos(p.yaw)];p.ys=p.yaw;p.luftT=0}
  const vr=p.yaw-p.ys;if(vr)p.F=V.norm(V.add(V.mul(p.F,Math.cos(vr)),V.mul(V.cross(p.U,p.F),Math.sin(vr))));
  let tat=0;if(p.mark)w.nara([p.x,p.y,p.z],1,i=>{if(w.dyn[i*2]>1.2&&!w.ren[i]&&Math.hypot(w.st[i*8]-p.x,w.st[i*8+1]-p.y,w.st[i*8+2]-p.z)<1)tat++});this.tat=lp(this.tat||0,tat,.2);
  const far=this.fart*T.aker*Math.max(.34,1/(1+.05*this.tat)),hg=V.cross(p.F,p.U);let on=V.add(V.mul(p.F,inp.my),V.mul(hg,inp.mx));const l=V.len(on);if(l>1)on=V.mul(on,1/l);
  let v=[p.vx,p.vy,p.vz],vn=V.dot(v,p.U),vt=V.sub(v,V.mul(p.U,vn));if(this.flygT>0)this.flygT-=dt;else vt=V.add(vt,V.mul(V.sub(V.mul(on,far),vt),1-Math.exp(-(p.mark?14:3.2)*dt)));
  let hopp=0;if(inp.hopp&&p.mark){vn=7.4+this.lvl('skor')*.45;p.mark=0;hopp=1;this.e('hopp')}inp.hopp=false;vn-=(mane?6:19)*dt;if(mane&&vn<-5)vn=-5;
  const lm=p.mark&&!hopp;p.mark=0;const vn0=vn;v=V.add(vt,V.mul(p.U,vn));const st=Math.max(1,Math.ceil(V.len(v)*dt/.22)),h=dt/st;let q=[p.x,p.y,p.z];
  for(let k=0;k<st;k++){q=V.add(q,V.mul(v,h));
   // upp vrids mjukt mot hudens riktning. Långt ute i luften behålls den en stund, sedan gäller vanligt ner
   const c=V.add(q,V.mul(p.U,.45)),d0=w.s(...c);let N=null;if(d0<2.6){const e=1.3,f=(x,y,z)=>w.s(c[0]+x,c[1]+y,c[2]+z);N=[f(e,0,0)-f(-e,0,0),f(0,e,0)-f(0,-e,0),f(0,0,e)-f(0,0,-e)];N=V.len(N)>.2?V.norm(N):null;p.luftT=0}else if((p.luftT+=h)>1.1)N=[0,1,0];
   if(N){const vk=Math.acos(cl(V.dot(p.U,N),-1,1)),v1=Math.min(vk*Math.min(1,h*(8+V.len(v)*.7)),h*6.5);let ax=V.cross(p.U,N);ax=V.len(ax)>.02?V.norm(ax):V.cross(p.U,p.F);const U=V.add(V.mul(p.U,Math.cos(v1)),V.mul(V.cross(ax,p.U),Math.sin(v1)));p.U=V.norm(U);p.F=V.norm(V.sub(p.F,V.mul(p.U,V.dot(p.F,p.U))))}
   for(const[hy,r]of[[.45,.45],[1.35,.36]]){const b=V.add(q,V.mul(p.U,hy)),d=w.s(...b);if(d<r){const g=w.grad(...b);q=V.add(q,V.mul(g,Math.min(.5,r-d)));const f=V.dot(v,g);if(f<0)v=V.sub(v,V.mul(g,f));if(hy<1&&V.dot(g,p.U)>.3)p.mark=1}}
   if(lm&&!p.mark){const b=V.add(q,V.mul(p.U,.45)),d=w.s(...b)-.45;if(d<1.4){const g=w.grad(...b);q=V.sub(q,V.mul(g,Math.min(d,.35)));v=V.sub(v,V.mul(g,V.dot(v,g)));p.mark=1}}}
  if(p.mark&&!lm&&!hopp&&vn0<-8)this.e('land',-vn0);const r=Math.hypot(q[0]/66,q[2]/73);if(r>1){q[0]/=r;q[2]/=r}if(q[1]<-6){q[1]=w.topp(q[0],q[2])+1;v=[0,0,0];p.mark=0}
  p.x=q[0];p.y=q[1];p.z=q[2];p.vx=v[0];p.vy=v[1];p.vz=v[2];p.n=p.U;if(Math.hypot(p.F[0],p.F[2])>.25)p.yaw=Math.atan2(p.F[0],p.F[2]);p.ys=p.yaw}
 ga(dt,inp){if(VERK[this.S.verk].aker)return this.grav(dt,inp);this.p.G=0;const p=this.p,w=this.w,T=VERK[this.S.verk],mane=this.drommen?.id==='mane';let tat=0;if(!T.aker||p.mark)w.nara([p.x,p.y,p.z],1,i=>{if(w.dyn[i*2]>1.2&&!w.ren[i]&&Math.hypot(w.st[i*8]-p.x,w.st[i*8+1]-p.y,w.st[i*8+2]-p.z)<1)tat++});this.tat=lp(this.tat||0,tat,.2);
  const br=T.aker?1/(1+.05*this.tat):1/(1+.13*this.tat),far=this.fart*(T.aker||1)*(inp.sp&&!T.aker?1.45:1)*Math.max(.34,br),sy=Math.sin(p.yaw),cy=Math.cos(p.yaw);let ox=sy*inp.my-cy*inp.mx,oz=cy*inp.my+sy*inp.mx;const l=Math.hypot(ox,oz);if(l>1){ox/=l;oz/=l}
  const ack=p.mark?14:3.2,kv=1-Math.exp(-ack*dt);if(this.flygT>0)this.flygT-=dt;else{p.vx+=(ox*far-p.vx)*kv;p.vz+=(oz*far-p.vz)*kv}
  if(inp.hopp&&p.mark){p.vy=7.4+this.lvl('skor')*.45;p.mark=0;this.e('hopp')}inp.hopp=false;p.vy-=(mane?6:19)*dt;if(mane&&p.vy<-5)p.vy=-5;const nara=w.s(p.x,p.y+.45,p.z);const st=Math.max(1,Math.ceil(Math.hypot(p.vx,p.vy,p.vz)*dt/.22)),h=dt/st;const lm=p.mark;p.mark=0;const vy0=p.vy;
  for(let q=0;q<st;q++){p.x+=p.vx*h;p.y+=p.vy*h;p.z+=p.vz*h;for(const[hy,r]of[[.45,.45],[1.35,.36]]){const d=w.s(p.x,p.y+hy,p.z);if(d<r){const g=w.grad(p.x,p.y+hy,p.z),k=Math.min(.5,r-d);if(hy<1&&g[1]>.62&&p.vy<=.1){p.y+=k/Math.max(.62,g[1])}else{p.x+=g[0]*k;p.y+=g[1]*k;p.z+=g[2]*k}const vn=p.vx*g[0]+p.vy*g[1]+p.vz*g[2];if(hy<1&&g[1]>.5&&p.vy<=.6){p.mark=1;p.vy=Math.min(p.vy,0)*.0;p.n=g}else if(vn<0){p.vx-=g[0]*vn;p.vy-=g[1]*vn;p.vz-=g[2]*vn;if(hy<1&&g[1]>-.35&&ox*g[0]+oz*g[2]<-.2){p.vy=Math.max(p.vy,3.6);p.kl=.15}}}}}
  if(!p.mark&&lm&&p.vy<=0&&p.vy>-3){const d=w.s(p.x,p.y+.1,p.z);if(d<.5&&d>0){p.y-=Math.min(d-.02,.25);p.mark=1;p.vy=-1}}
  if(p.mark&&!lm&&vy0<-8)this.e('land',-vy0);const r=Math.hypot(p.x/66,p.z/73);if(r>1){p.x/=r;p.z/=r}if(p.y<-6){p.y=w.topp(p.x,p.z)+1;p.vy=0}
  const v=Math.hypot(p.vx,p.vz);if(p.mark&&v>1){p.steg+=v*dt;if(p.steg>2.1&&!T.aker){p.steg=0;this.e('steg')}}}
 spara(){const w=this.w,b=new Uint8Array(Math.ceil(w.N/8));for(let i=0;i<w.N;i++)if(w.ren[i])b[i>>3]|=1<<(i&7);let s='';for(const q of b)s+=String.fromCharCode(q);return{v:1,S:this.S,ren:btoa(s),n:w.N,nar:Date.now(),ink:this.lvl('tomte')||this.lvl('kvarn')?this.tyst_ink():0}}
 // vad tomtar och kvarnar drar in per sekund, räknat försiktigt
 tyst_ink(){const sk=this.lvl('skola'),dm=.9*Math.pow(1.42,sk);let v=0;for(const z of[0,1,2,4,6])if(ZON[z].hp/dm<=16)v=Math.max(v,ZON[z].v/(1+ZON[z].hp*.4/dm*.5));return this.kvarnInk()+this.lvl('tomte')*v*.12*Math.pow(1.25,this.lvl('spinn'))*Math.pow(4,this.S.rykte)}
 ladda(d){const w=this.w;Object.assign(this.S,d.S);w.nollst();if(d.n===w.N){const s=atob(d.ren);for(let i=0;i<w.N;i++)if(s.charCodeAt(i>>3)>>(i&7)&1){w.rakat(i);w.dyn[i*2]=.06+.05*w.st[i*8+7];w.hp[i]=ZON[w.zon[i]].hp*.4}}for(const o of w.saker)o.tagen=this.S.saker.includes(o.id)?1:0;const h=cl((Date.now()-d.nar)/1000,0,8*3600);if(h>60&&d.ink>0){const m=d.ink*h*.5;this.tjana(m);this.ink=0;return{h,m}}return null}
 // jätten somnar om, håret växer ut och ryktet sprider sig
 igen(){const S=this.S;S.rykte++;S.klart=0;S.mynt=0;S.upp={};S.verk=0;S.stn=1;this.tomtar=[];this.w.nollst();this.sack=this.sackv=0;for(const v of this.vax)v.hp=1800;this.guldstra=null;Object.assign(this.p,{x:14,z:7,y:this.w.topp(14,7)+.2,vx:0,vy:0,vz:0})}
}
