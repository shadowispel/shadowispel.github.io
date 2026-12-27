// VÄCK INTE JÄTTEN 2: DEJTEN. Reglerna som är annorlunda: hon är vaken och kittlig, och håret ska klippas, färgas och lockas.
// Bygger vidare på regler.js (gå, åka på väggar) och rep.js (sugproppen). Ritar ingenting.
'use strict';
const VERS=38.4,REFR=19.2,BIT=[1,2,4]; // låten: vers och refräng i sekunder (16 och 8 takter)
{const VP=Varld.prototype,SP=Spel.prototype,B=R2.BEHOV,F=R2.FAR,noll0=VP.nollst,ga0=SP.ga,grav0=SP.grav;
// ---------- stråna: vad som är gjort, färg och lockighet ----------
VP.nollst=function(){if(!this.gjort){this.gjort=new Uint8Array(this.N);this.farg=new Uint8Array(this.N);this.lock=new Float32Array(this.N);this.nyb=ZON.map(()=>[0,0,0])}this.gjort.fill(0);this.farg.fill(0);this.lock.fill(0);for(const q of this.nyb)q.fill(0);this.lockar=[];this.darrar=new Map();this.andr=0;noll0.call(this);for(let i=0;i<this.N;i++)this.kod(i)};
VP.kod=function(i,d=0){this.dyn[i*2+1]=this.farg[i]+10*Math.round(this.lock[i]*9)+100*(B[this.zon[i]]&~this.gjort[i])+Math.min(.95,d)};
// gör ett steg på ett strå. Svarar 2 om det var nytt och önskat, 1 om det bara blev annorlunda, 0 om inget hände
VP.gor=function(i,bit,farg,direkt){const z=this.zon[i];if(!(F[z]&bit))return 0;const hade=this.gjort[i]&bit;if(bit===2){if(this.farg[i]===farg&&hade)return 0;this.farg[i]=farg}else if(hade)return 0;
 if(bit===1)this.dyn[i*2]=this.full[i]*(R2.KORT[z]+.08*(this.st[i*8+7]-.5));if(bit===4){if(direkt)this.lock[i]=1;else this.lockar.push(i)}
 this.rort(i);if(hade){this.kod(i);return 1}this.gjort[i]|=bit;this.andr++;const vill=B[z]&bit;if(vill){this.nyb[z][bit>>1]++;if((this.gjort[i]&B[z])===B[z])this.rakat(i)}if(direkt)this.kod(i);else this.darrar.set(i,.9);return vill?2:1};
VP.liv=function(dt){if(this.lockar.length){const L=[];for(const i of this.lockar){this.lock[i]=Math.min(1,this.lock[i]+dt*(1.6+this.st[i*8+7]));if(this.lock[i]<1)L.push(i);this.kod(i,this.darrar.get(i)||0);this.rort(i)}this.lockar=L}for(const[i,d]of this.darrar){const n=d-dt*2.6;if(n<=0){this.darrar.delete(i);this.kod(i)}else{this.darrar.set(i,n);this.kod(i,n)}this.rort(i)}};
// ---------- spelet ----------
SP.start2=function(){if(this.ar2)return;this.ar2=1;const S=this.S;S.agda=S.agda||[0];S.farg=S.farg||0;S.sms=S.sms||0;S.fast=S.fast||0;this.vax=[];this.kittel=0;this.skratt=0;this.kombo=1;this.kombT=0;this.sang=0;this.refr=0;this.bransle=1;this.luft=0;this.proj=[];this.moln=null;this.klia=null;this.nastaKlia=38;this.larl=[];this.nytt={};this.sokT=0;this.tiara=null;this.zonGjord=ZON.map((_,z)=>this.klart(z)>=1)};
Object.defineProperties(SP,{mult:{get(){return Math.pow(1.2,this.lvl('dricks'))*(1+.06*this.S.saker.length)*Math.pow(4,this.S.rykte)*(this.refr?2:1)*this.kombo},configurable:true},tyst:{get(){return false},configurable:true},cap:{get(){return 1},configurable:true}});
SP.stationer=function(){return[]};SP.kvarnInk=()=>0;
SP.tankS=function(){return 1.25*(1+.28*this.lvl('tank'))};
SP.verk=function(){const v=VERK[this.S.verk];return this.rep&&v.aker?VERK[0]:v};
// verktygslådan
SP.byt=function(d){const L=this.S.agda;if(L.length<2)return;const i=L.indexOf(this.S.verk);this.valj(L[(i+d+L.length)%L.length])};
SP.valj=function(v){if(!this.S.agda.includes(v)||v===this.S.verk)return;const p=this.p,a=VERK[this.S.verk].typ;this.S.verk=v;this.cd=.15;if(a==='kopter'||a==='aker'){p.vx*=.4;p.vz*=.4;p.G=0}if(VERK[v].typ==='kopter'){p.G=0;p.vy=Math.max(p.vy,4)}this.e('byt',v)};
// X / C: nästa färg (samma knapp som katapulten i del 1)
SP.farger=function(){return this.lvl('regn')?10:9};
SP.skjut=function(){this.S.farg=(this.S.farg+1)%this.farger();this.e('farg',this.S.farg);return true};
SP.fargFor=function(z){return this.S.farg||R2.ONSKA[z]};
SP.kop=function(k){const S=this.S;if(k[0]==='v'&&k[1]==='_'){const i=+k.slice(2),v=VERK[i];if(!v||S.agda.includes(i)||S.mynt<v.pris)return false;S.mynt-=v.pris;S.agda.push(i);S.agda.sort((a,b)=>a-b);this.e('kop',v.n);this.e('nyttverk',i);this.valj(i);return true}const p=this.pris(k);if(this.lvl(k)>=UPP[k].max||S.mynt<p)return false;S.mynt-=p;S.upp[k]=this.lvl(k)+1;if(k==='regn')S.farg=9;this.e('kop',UPP[k].n);return true};
// områden: andel av allt hon vill ha gjort
SP.klart=function(z){const w=this.w;let a=0,b=0;for(let q=0;q<3;q++)if(B[z]>>q&1){a+=w.nyb[z][q];b+=w.antal[z]}return b?a/b:1};
SP.steg=function(z,q){return this.w.nyb[z][q]/Math.max(1,this.w.antal[z])};
Object.defineProperty(SP,'allt',{get(){let a=0,b=0;for(let z=0;z<7;z++)for(let q=0;q<3;q++)if(B[z]>>q&1){a+=this.w.nyb[z][q];b+=this.w.antal[z]}return a/b},configurable:true});
// de sista stråna i ett steg fixar sig själva
SP.koll2=function(z){const w=this.w;for(let q=0;q<3;q++){const n=w.nyb[z][q],N=w.antal[z];if(!(B[z]>>q&1)||n>=N||n<N*.93)continue;for(let i=0;i<w.N;i++)if(w.zon[i]===z&&!(w.gjort[i]&BIT[q]))w.gor(i,BIT[q],this.fargFor(z));this.e('stegklar',{z,q})}if(!this.zonGjord[z]&&this.klart(z)>=1){this.zonGjord[z]=true;const m=Math.round(120*ZON[z].v*Math.pow(1.2,this.lvl('dricks')));this.tjana(m);this.e('zon',z);this.e('zonm',m)}};
// allt inom r från c. bitar: vilka steg. Svarar hur många strån som blev nya
SP.styla=function(c,r,bitar,k,vem,o={}){const w=this.w,s=w.st,L=[];w.nara(c,r+1.2,i=>{const z=w.zon[i],g=bitar&F[z]&~w.gjort[i],om=bitar&2&&F[z]&2&&w.farg[i]!==this.fargFor(z);if(!g&&!om)return;if(vem==='larl'&&!(g&B[z]))return;const j=i*8,ln=w.dyn[i*2],q=Math.min(ln*.45,1.6);let d=Math.hypot(s[j]+s[j+3]*q-c[0],(s[j+1]+s[j+4]*q-c[1])*(o.platt||.85),s[j+2]+s[j+5]*q-c[2]);if(d<r)L.push([d+(g&B[z]?0:r*.8),i])});
 if(L.length>k){L.sort((a,b)=>a[0]-b[0]);L.length=k}let n=0,m=0,om=0,z0=-1,kl=0;const zs=new Set();for(const[,i]of L){const z=w.zon[i];for(const b of BIT){if(!(bitar&b))continue;const ln=w.dyn[i*2],a=w.gor(i,b,this.fargFor(z));if(a===2){n++;m+=ZON[z].v;zs.add(z);z0=z}else if(a===1){om++;m+=ZON[z].v*.04;if(z0<0)z0=z}if(a&&b===1&&kl++<(o.max||9))this.e('klippt',{i,L:ln-w.dyn[i*2],z,vem:o.fly?'jatte':vem})}}
 if(n||om){if(vem==='du')this.S.klippt+=n;m*=this.mult*(vem==='larl'?.45:1);this.tjana(m);this.e('stil',{c:[...c],n,om,m,z:z0,bitar,vem,r});for(const z of zs)this.koll2(z)}return n+om};
SP.kittla=function(v){if(this.skratt>0)return;const z=this.zonNu??0;this.kittel+=v*(R2.KIT[z]||1)*Math.pow(.86,this.lvl('te'));if(this.kittel>=100){this.kittel=0;this.skratt=2.7;this.kombo=1;this.e('skratt');const p=this.p,a=rnd(6.28);if(this.rep){this.rep.v=V.add(this.rep.v,V.add(V.mul(this.rep.n,9),[0,5,0]));this.rep.luft=.01}else if(!p.G||VERK[this.S.verk].typ!=='kopter'){this.spring([Math.sin(a)*7,15,Math.cos(a)*7]);this.flygT=.5}}};
// dit verktyget når
SP.mal=function(){const p=this.p,v=this.verk(),f=this.blick();if(v.typ==='aker'){const c=V.add(this.hojd(.6),V.mul(p.F,v.fram)),s=this.w.s(...c);return Math.abs(s)<3?V.sub(c,V.mul(this.w.grad(...c),cl(s-.6,-2.5,2.5))):c}if(v.typ==='kopter')return V.add(this.hojd(.3),V.mul([Math.sin(p.yaw),0,Math.cos(p.yaw)],v.fram));return V.add(this.hojd(1.35),[f[0]*v.fram,f[1]*(v.fram+.6),f[2]*v.fram])};
SP.straleTraff=function(L){const o=this.hojd(1.5),d=this.blick(),q=[...o];let l=0;for(let i=0;i<60;i++){const s=this.w.s(...q);if(s<.35)return{p:q,l,d,tr:1};const k=Math.max(.12,s*.75);l+=k;for(let j=0;j<3;j++)q[j]+=d[j]*k;if(l>L)break}return{p:q,l,d}};
SP.anvand=function(){if(this.cd>0||this.skratt>0)return;const T=this.verk(),fa=Math.pow(1.08,this.lvl('snabb')),st=Math.pow(1.05,this.lvl('stor')),k=Math.round(T.k*Math.pow(1.11,this.lvl('stor')));this.cd=T.t/fa;const c=this.mal(),f=this.blick(),r=T.r*st,o=this.hojd(1.45);let n=0;
 switch(T.typ){case'sax':case'nara':case'aker':case'kopter':n=this.styla(c,r,T.s,k,'du',{platt:T.typ==='kopter'?.6:.85,fly:T.aker});this.e(n?'hugg':'miss',{z:this.zonNu||0,k:n});break;
  case'spruta':{const h=this.straleTraff(T.fram*st);this.spr={p:h.p,l:h.l};if(h.tr)n=this.styla(h.p,(T.r+h.l*.13)*st,2,k,'du');this.e('sprut',{o:V.add(o,V.mul(f,.6)),d:f,l:h.l,n});break}
  case'kast':this.proj.push({t:0,typ:T.m,s:T.s,r,p:V.add(o,V.mul(f,.7)),v:V.add(V.add(V.mul(f,19),[0,3.2,0]),[this.p.vx*.5,0,this.p.vz*.5]),kit:T.kit,f:this.S.farg||R2.ONSKA[this.zonNu||0]||1});this.e('kast',T.m);break;
  case'bumerang':if(this.proj.filter(q=>q.typ==='bumsax').length>=1+(this.lvl('snabb')>>2)){this.cd=.1;break}this.proj.push({t:0,typ:'bumsax',s:1,r,k,p:V.add(o,V.mul(f,.8)),v:V.mul(f,24),kit:T.kit,tr:new Set()});this.e('kast',T.m);break;
  case'tornado':{const d=V.norm([Math.sin(this.p.yaw),0,Math.cos(this.p.yaw)]),q=V.add(o,V.mul(d,2.4));this.proj.push({t:0,typ:'tornado',s:4,r,k,p:[q[0],this.w.topp(q[0],q[2]),q[2]],v:V.mul(d,8.5),fas:rnd(6),kit:T.kit});this.e('kast',T.m);break}
  case'moln':{const d=[Math.sin(this.p.yaw),0,Math.cos(this.p.yaw)],q=V.add(o,V.mul(d,3));this.moln={p:[q[0],q[1]+2,q[2]],v:V.mul(d,3),t:0,T:10+this.lvl('snabb'),r,k,acc:0};this.e('kast',T.m);break}}
 if(n&&T.kit)this.kittla(T.kit);if(n){this.kombo=Math.min(2,this.kombo+.012);this.kombT=2.5}};
SP.projTick=function(dt){const w=this.w,p=this.p;for(const q of this.proj){q.t+=dt;
  if(q.typ==='ballong'||q.typ==='papiljott'){if(!q.fast){q.v[1]-=17*dt;const st=Math.max(1,Math.ceil(V.len(q.v)*dt/.4));for(let i=0;i<st;i++){q.p=V.add(q.p,V.mul(q.v,dt/st));if(w.s(...q.p)<.35){if(q.typ==='ballong')q.slut=1;else{const g=w.grad(...q.p),f=V.dot(q.v,g);if(f<0)q.v=V.mul(V.sub(q.v,V.mul(g,1.55*f)),.6);q.p=V.add(q.p,V.mul(g,.2));if(!q.n)q.n=0;q.n++;this.e('studsa',q.p);if(q.n>2||V.len(q.v)<4)q.fast=q.t}break}}}
   if(q.t>4||q.fast&&q.t-q.fast>.3||q.typ==='papiljott'&&q.t>1.5)q.slut=1;if(q.slut){const n=this.styla(q.p,q.r,q.s,999,'du',{platt:.6});this.e('smack',{p:q.p,typ:q.typ,r:q.r,n,f:q.f});if(n&&V.len(V.sub(q.p,[p.x,p.y,p.z]))<30)this.kittla(q.kit)}}
  else if(q.typ==='bumsax'){const h=V.add(this.hojd(1.2),[0,0,0]);if(q.t<.85){q.v=V.mul(q.v,1-dt*.5)}else{const d=V.sub(h,q.p),l=V.len(d);q.v=V.add(q.v,V.mul(V.sub(V.mul(d,30/Math.max(.1,l)),q.v),Math.min(1,dt*(3+q.t*2))));if(l<1.5||q.t>5){q.slut=1;this.cd=Math.min(this.cd,.05);this.e('fangad')}}q.p=V.add(q.p,V.mul(q.v,dt));const s=w.s(...q.p);if(s<1){const g=w.grad(...q.p),f=V.dot(q.v,g);q.p=V.add(q.p,V.mul(g,Math.min(1.2,1-s)));if(f<0)q.v=V.sub(q.v,V.mul(g,f))}else if(q.t<.85&&s<7){q.v=V.sub(q.v,V.mul(w.grad(...q.p),dt*16))}q.acc=(q.acc||0)+dt;if(q.acc>.045){q.acc=0;const n=this.styla(q.p,q.r,1,q.k,'du',{fly:1,max:7,platt:.6});if(n)this.kittla(q.kit*.22)}}
  else if(q.typ==='tornado'){const a=q.t*2.2+q.fas;q.p[0]+=(q.v[0]+Math.sin(a)*4)*dt;q.p[2]+=(q.v[2]+Math.cos(a*1.3)*4)*dt;const r=Math.hypot(q.p[0]/64,q.p[2]/71);if(r>1){q.p[0]/=r;q.p[2]/=r;q.v=V.mul(q.v,-1)}q.p[1]=lp(q.p[1],w.topp(q.p[0],q.p[2]),Math.min(1,dt*9));q.acc=(q.acc||0)+dt;if(q.acc>.06){q.acc=0;const n=this.styla(V.add(q.p,[0,.6,0]),q.r,4,q.k,'du',{platt:.4});if(n)this.kittla(q.kit*.16)}if(!q.tog&&q.t>.35&&!this.rep&&!p.G&&Math.hypot(p.x-q.p[0],p.z-q.p[2])<1.5&&p.y-q.p[1]<4){q.tog=1;p.vy=19;p.mark=0;this.bransle=1;this.e('virvel')}if(q.t>5.5)q.slut=1}}
 this.proj=this.proj.filter(q=>!q.slut);
 const m=this.moln;if(m){m.t+=dt;const d=[Math.sin(p.yaw),0,Math.cos(p.yaw)],mx=p.x+d[0]*10,mz=p.z+d[2]*10;m.v[0]+=(cl((mx-m.p[0])*.9,-9,9)-m.v[0])*Math.min(1,dt*1.6);m.v[2]+=(cl((mz-m.p[2])*.9,-9,9)-m.v[2])*Math.min(1,dt*1.6);m.p[0]+=m.v[0]*dt;m.p[2]+=m.v[2]*dt;m.p[1]=lp(m.p[1],w.topp(m.p[0],m.p[2])+6.5,Math.min(1,dt*2));m.acc+=dt;if(m.acc>.09&&m.t>.5){m.acc=0;const a=rnd(6.28),r=Math.sqrt(rnd())*m.r*.7,x=m.p[0]+Math.sin(a)*r,z=m.p[2]+Math.cos(a)*r;const n=this.styla([x,w.topp(x,z)+.4,z],m.r*.55,2,m.k,'du',{platt:.35});if(n)this.kittla(.5)}if(m.t>m.T){this.moln=null;this.e('molnslut',m.p)}}};
// ---------- helikoptern ----------
SP.flygKopter=function(dt,inp){const p=this.p,w=this.w;p.U=[0,1,0];p.F=[Math.sin(p.yaw),0,Math.cos(p.yaw)];p.G=1;p.ys=p.yaw;p.mark=0;p.n=[0,1,0];const d=this.blick(),h=V.cross(p.F,p.U),far=this.fart*VERK[this.S.verk].aker*(inp.sp?1.4:1);let on=V.add(V.mul(d,inp.my),V.mul(h,inp.mx));const l=V.len(on);if(l>1)on=V.mul(on,1/l);on[1]+=(inp.hh?.85:0);inp.hopp=false;let v=[p.vx,p.vy,p.vz];v=V.add(v,V.mul(V.sub(V.mul(on,far),v),1-Math.exp(-3.2*dt)));let q=[p.x,p.y,p.z];const st=Math.max(1,Math.ceil(V.len(v)*dt/.3));for(let i=0;i<st;i++){q=V.add(q,V.mul(v,dt/st));const c=V.add(q,[0,1.1,0]),s=w.s(...c);if(s<1.75){const g=w.grad(...c);q=V.add(q,V.mul(g,Math.min(.6,1.75-s)));const f=V.dot(v,g);if(f<0)v=V.sub(v,V.mul(g,f))}}
 const r=Math.hypot(q[0]/66,q[2]/73);if(r>1){q[0]/=r;q[2]/=r}if(q[1]>66){q[1]=66;v[1]=Math.min(0,v[1])}[p.x,p.y,p.z]=q;[p.vx,p.vy,p.vz]=v;this.lut=[lp(this.lut?.[0]||0,V.dot(v,p.F)*.028,Math.min(1,dt*5)),lp(this.lut?.[1]||0,V.dot(v,h)*.035,Math.min(1,dt*5))]};
SP.grav=function(dt,inp){return VERK[this.S.verk].typ==='kopter'?this.flygKopter(dt,inp):grav0.call(this,dt,inp)};
// fönen på ryggen: håll in hopp i luften
SP.ga=function(dt,inp){const p=this.p,ak=VERK[this.S.verk].aker&&!this.rep;this.jet=0;if(!this.rep&&!ak){if(p.mark){this.luft=0;this.bransle=Math.min(1,this.bransle+dt*1.5)}else{this.luft+=dt;if(inp.hh&&this.luft>.16&&this.bransle>0&&this.skratt<=1.6){this.jet=1;this.bransle=Math.max(0,this.bransle-dt/this.tankS());p.vy=Math.min(p.vy+46*dt,Math.max(p.vy,9.5))}}}else this.bransle=Math.min(1,this.bransle+dt);ga0.call(this,dt,inp);if(this.jet){const f=this.blick();p.vx+=(Math.sin(p.yaw)*inp.my-Math.cos(p.yaw)*inp.mx)*9*dt;p.vz+=(Math.cos(p.yaw)*inp.my+Math.sin(p.yaw)*inp.mx)*9*dt}};
SP.nys=function(){};SP.poppa=function(){};
// ---------- allt som händer ----------
SP.tick=function(dt,inp){this.start2();const S=this.S,p=this.p,w=this.w;this.t+=dt;S.tid+=dt;this.cd-=dt;this.repTick(dt,inp);
 // musiken bestämmer refrängen
 this.sang+=dt;const x=this.sang%(VERS+REFR),R=x>=VERS?1:0;if(R!==this.refr){this.refr=R;this.e(R?'refrang':'refrang0')}this.refrT=R?VERS+REFR-x:VERS-x;
 if(this.skratt>0){this.skratt-=dt;this.and=.62+.38*Math.sin(this.t*26);if(this.skratt<=0)this.e('skratt0')}else this.and=.24+.24*Math.sin(this.t*1.1)+(R?.10+.10*Math.sin(this.t*10.47):0);this.andT=.5;
 if(this.kombT>0)this.kombT-=dt;else this.kombo=Math.max(1,this.kombo-dt*.25);this.kittel=Math.max(0,this.kittel-dt*(inp.kl&&this.kombT>2?2.2:15));
 this.ga(dt,inp);if(inp.kl)this.anvand();this.projTick(dt);w.liv(dt);
 for(const o of w.saker)if(!o.tagen&&Math.hypot(o.p[0]-p.x,o.p[1]-p.y,o.p[2]-p.z)<2.5){o.tagen=1;S.saker.push(o.id);const m=Math.max(50,ZON[o.z].v*40*this.mult);this.tjana(m);this.e('sak',{o,m})}
 // det kliar!
 const k=this.klia;if(k){k.t+=dt;const d=Math.hypot(k.p[0]-p.x,k.p[1]-p.y-.5,k.p[2]-p.z);k.nara=d<4.2;if(k.nara){k.f+=dt;if(k.f>.9){this.klia=null;const m=Math.max(45,this.takti()*28)*(1+.5*S.rykte);this.tjana(m);this.kittel=0;this.kombo=Math.min(2,this.kombo+.5);this.e('skont',{p:k.p,m})}}else if(k.t>45){this.klia=null;this.e('klia0')}}
 else if((this.nastaKlia-=dt)<=0&&this.allt<1){for(let i=0;i<40;i++){const a=rnd(6.28),r=rnd(12,30),X=p.x+Math.sin(a)*r,Z=p.z+Math.cos(a)*r;if(Math.hypot(X/58,Z/62)>1)continue;const y=w.topp(X,Z);if(y-kudde(X,Z)<3)continue;this.klia={p:[X,y,Z],n:w.grad(X,y+.1,Z),t:0,f:0};this.e('klia',this.klia);break}this.nastaKlia=rnd(50,80)}
 while(this.larl.length<this.lvl('larling')){const a=rnd(6.28);this.larl.push({x:cl(p.x+Math.sin(a)*3,-60,60),z:cl(p.z+Math.cos(a)*3,-64,64),y:0,yaw:0,st:'sok',t:rnd(1),fas:rnd(6),h:rnd()})}for(const t of this.larl)this.larling(t,dt);
 if(S.sms<R2.SMS.length&&this.allt>=R2.SMS[S.sms][0]){this.e('sms',R2.SMS[S.sms][1]);S.sms++}
 if(this.allt>=1&&!this.tiara&&!S.klart){const y=w.topp(0,-49.5);this.tiara={p:[0,y+.1,-49.5]};this.e('tiara')}
 if(this.tiara&&!S.klart&&Math.hypot(this.tiara.p[0]-p.x,this.tiara.p[1]-p.y,this.tiara.p[2]-p.z)<4){S.klart=1;this.e('slut')}
 // närmaste strå att fixa med verktyget i handen: dit pekar pilen
 if((this.sokT-=dt)<=0){this.sokT=.4;const s=this.verk().s;let b=null,bd=1e9;const f=i=>{const v=B[w.zon[i]]&~w.gjort[i];if(!v)return;const d=Math.hypot(w.st[i*8]-p.x,w.st[i*8+1]-p.y,w.st[i*8+2]-p.z)+(v&s?0:400);if(d<bd){bd=d;b=i}};w.nara([p.x,p.y,p.z],6,f);if(!b||bd>12)for(let i=0;i<4000;i++)f((Math.random()*w.N)|0);const kvar=this.malI;if(b!==null){const byt=kvar===undefined||!(B[w.zon[kvar]]&~w.gjort[kvar]&s)||bd<Math.hypot(w.st[kvar*8]-p.x,w.st[kvar*8+1]-p.y,w.st[kvar*8+2]-p.z)*.7;if(byt)this.malI=b;const j=this.malI;this.malD=Math.hypot(w.st[j*8]-p.x,w.st[j*8+1]-p.y,w.st[j*8+2]-p.z);this.malOk=!!(B[w.zon[j]]&~w.gjort[j]&s)}else this.malI=undefined}
 this.inkTid=(this.inkTid||0)+dt;if(this.inkTid>=1){this.inkSnitt=lp(this.inkSnitt||0,this.ink/this.inkTid,.05);this.ink=0;this.inkTid=0}};
SP.larling=function(t,dt){const w=this.w;t.fas+=dt;t.st2='';t.gar=0;if(this.skratt>0){t.st2='stel';t.y=w.topp(t.x,t.z)+Math.abs(Math.sin(t.fas*14))*.5;return}const sk=Math.pow(1.22,this.lvl('skola'));t.y=w.topp(t.x,t.z);
 if(t.st==='sok'){if((t.t-=dt)>0)return;let b=-1,bd=1e9;for(let k=0;k<160;k++){const i=(Math.random()*w.N)|0;if(!(B[w.zon[i]]&~w.gjort[i]))continue;const d=Math.hypot(w.st[i*8]-t.x,w.st[i*8+2]-t.z);if(d<bd){bd=d;b=i}}if(b<0){t.t=2;return}t.mal=b;t.st='ga'}
 else if(t.st==='ga'){const j=t.mal*8,dx=w.st[j]-t.x,dz=w.st[j+2]-t.z,d=Math.hypot(dx,dz);if(d<1){t.st='klipp';t.t=.5;return}t.yaw=Math.atan2(dx,dz);const k=Math.min(d,4.2*Math.pow(sk,.4)*dt);t.x+=dx/d*k;t.z+=dz/d*k;t.gar=1}
 else if((t.t-=dt)<=0){t.t=.8/Math.pow(sk,.5);const i=t.mal,z=w.zon[i],v=B[z]&~w.gjort[i];if(!v){t.st='sok';t.t=0;return}const bit=v&1?1:v&2?2:4;t.bit=bit;const j=i*8,n=this.styla([w.st[j],w.st[j+1]+.4,w.st[j+2]],1.7,bit,Math.round(2.4*Math.pow(sk,.6)),'larl');if(!n||w.gjort[i]&bit&&!(B[z]&~w.gjort[i])){t.st='sok';t.t=0}}};
// ---------- spara ----------
SP.spara=function(){const w=this.w,b=new Uint8Array(w.N);for(let i=0;i<w.N;i++)b[i]=w.gjort[i]|w.farg[i]<<3;let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return{v:1,S:this.S,har:btoa(s),n:w.N,nar:Date.now(),kop:(this.koppar||[]).filter(k=>!k.bort).map(k=>[...k.p,...k.n,k.L].map(v=>+v.toFixed(3)))}};
const ladda0=SP.ladda;
SP.ladda=function(d){const w=this.w;ladda0.call(this,{...d,n:-1,ink:0,nar:Date.now()});if(d.n===w.N&&d.har){const s=atob(d.har);for(let i=0;i<w.N;i++){const v=s.charCodeAt(i),f=v>>3;for(const b of BIT)if(v&b)w.gor(i,b,f||1,1);w.kod(i)}w.a=0;w.b_=w.N}this.ar2=0;this.start2();return null};
SP.igen=function(){const S=this.S;Object.assign(S,{rykte:S.rykte+1,klart:0,mynt:0,upp:{},verk:0,agda:[0],farg:0,sms:0});this.w.nollst();this.ar2=0;this.start2()};
// allt klart på en gång: till menyns bakgrund och till prov
VP.fixa=function(f){for(let i=0;i<this.N;i++)if(!f||f(i)){const z=this.zon[i];for(const b of BIT)if(B[z]&b)this.gor(i,b,R2.ONSKA[z],1)}this.lockar=[];this.darrar.clear();this.a=0;this.b_=this.N};
}
