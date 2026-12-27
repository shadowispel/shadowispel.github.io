// MARAN: nätterna. Samma regler för Deck och VR. Vet inget om skärm eller kontroller.
'use strict';
const STALL={glant:[1.24,4.4,1.5],dorr:[1.44,4.3,1.7],fot:[.04,2.4,1.6],hukar:[.05,1.6,1.3],kryp:[.02,1.1,1.1],brost:[0,.8,1.2],gardin:[-1.42,1.03,1.7],vid:[-.66,.78,1.38],stol:[1.4,2.38,1.18],tak:[0,1.36,2.05]};
const VAGAR={dorr:['','glant','dorr','fot','hukar','kryp','brost'],gardin:['','gardin','gardin','vid','kryp','brost'],stol:['','stol','stol','fot','hukar','brost'],tak:['','tak','tak','hukar','brost']};
const NATT=[null,
 {tid:52,takt:6.4,vagar:['dorr'],bak:3,gata:1,torr:15},
 {tid:66,takt:4.9,vagar:['gardin','stol','dorr','tak'],bak:2,gata:1,torr:14,smyg:1},
 {tid:72,takt:4.4,vagar:['tak','gardin','dorr','stol'],bak:2,gata:.16,torr:12,smyg:1,stirr:4.6,mobil:1},
 {tid:70,takt:4.0,vagar:['stol','tak','gardin','dorr'],bak:2,gata:.55,torr:12,smyg:1,stirr:4.6,mobil:1,slut:1}];
const DEL=['tårna','fingrarna','handen','armen'];
class Natt{
 constructor(ljud,ut){this.A=ljud;this.ut=ut;this.s={gata:1,hall:1,lampa:0,mobil:0,exp:1,lock:1,lunga:.3,puls:78,t:0,hon:'',rum:'stangd',tunnel:.3,vagg:1,suddig:0};this.liv='av';this.dod=0;this.auto=false;this.rnd=Math.random}
 start(n,fri=0){const N=this.N=NATT[n];this.n=n;this.fri=fri;this.i=0;this.vag=N.vagar[0];this.tid=0;this.takt=N.takt*1.5;this.blick=0;this.torr=0;this.blink=0;this.stangd=0;this.osedd=0;this.liv='spel';this.fas='in';this.and={h:0,sen:0,f:0};this.lar=n===1&&!fri?0:99;this.nm=8;this.nl=5;this.q=null;this.nara=0;this.sett=false;this.hj=0;Object.assign(this.s,{lock:1,puls:n===1?92:86,hon:'',rum:n===1?'stangd':'',lampa:0,mobil:0,lunga:.3,tunnel:.3,vagg:1,suddig:0});this.ut.kort?.(`Natt ${n}`,'03:07');this.A.set('hum',.012,1);this.A.set('drone',.10,3);this.A.set('tens',0,.5);this.A.set('breath',0,.3);this.seq(this.intro(n))}
 seq(g){this.q=g;this.vt=0}
 kor(dt){if(!this.q)return;if(typeof this.vt==='function'){if(!this.vt())return;this.vt=0}else if((this.vt-=dt)>0)return;const r=this.q.next();if(r.done){this.q=null;return}this.vt=r.value||0}
 *intro(n){const s=this.s,S=(a,b)=>this.ut.sub?.(a,b);yield 3.4;this.fas='spel';
  if(this.lar>50){if(n===2)S('Hon kommer inte alltid genom dörren.',5);if(n===3){yield 1.5;this.A.powerDown();this.slack=1;S('Gatljuset dog. Titta inte för länge på henne nu.',6)}if(n===4)S('Lampan. Du måste nå lampan.',5);return}
  S('Du är vaken. Du kan inte röra dig.',4.5);yield 5;S(this.ut.tips?.('se')||'Titta dig omkring.',5);yield 5.5;S(this.ut.tips?.('andas')||'Andas in, håll, släpp ut. Långsamt.',7);const p0=this.lugn||0;yield()=>(this.lugn||0)>=p0+2||this.auto;
  S('Bra. Pulsen sjunker.',3);yield 3.5;S(this.ut.tips?.('blunda')||'Blunda. Kroppen släpper bara när du blundar.',7);yield()=>this.fri>.06;this.lar=1;this.s.rum='';this.A.creak([1.5,4.3,1.1],1.7,1.6);yield()=>this.s.lock<.3;S('Dörren var stängd nyss.',4.5);this.takt=5;this.lar=2;yield 5;if(!s.hon)S('Blunda igen. Lyssna.',6);yield()=>this.s.hon&&this.s.lock<.3&&this.syn;yield .8;this.A.sting(.4);S('Håll kvar blicken. Hon står still så länge du ser henne.',5);yield()=>this.blick>2.2;S('Blinka nu.',3);yield()=>s.lock>.94;yield 1;S('Hon backar. Men bara lite.',4);this.lar=99}
 pos(k){const h=VAGAR[this.vag][k??this.i];return h?STALL[h]:this.vag==='dorr'?[1.5,4.6,1.4]:this.vag==='tak'?[0,3.6,2.3]:STALL[this.vag]}
 rikt(p){const v=[p[0],p[1]-.42,p[2]-.95],l=Math.hypot(...v)||1;return v.map(a=>a/l)}
 vink(d,p){const r=this.rikt(p);return Math.acos(Math.max(-1,Math.min(1,d[0]*r[0]+d[1]*r[1]+d[2]*r[2])))*57.3}
 flytta(k){const v=VAGAR[this.vag],gam=this.i,A=this.A;this.i=Math.max(0,Math.min(v.length-1,k));if(this.i===gam)return;const N=this.N;if(this.i===0){A.tyg(this.pos(),.8);this.vag=N.vagar[this.rnd()*N.vagar.length|0];this.takt=N.takt*(1.1+this.rnd()*.7)}
  else{const p=this.pos(),h=v[this.i];if(h==='glant')A.creak(p,1.3,1.4);else if(h==='tak'){A.led(p,1.3);A.tyg(p,.7)}else if(h==='hukar'||h==='kryp'){A.tyg(p,1.6);A.creak([0,1.4,.4],.8,.9)}else if(h==='brost'){A.tyg(p,2);A.led(p,1.2);this.nara=1}else{A.golv(p,1);if(this.rnd()<.5)A.led(p,.7)}}
  this.s.hon=v[this.i];this.blick=0;this.osedd=0;if(this.s.hon)A.place?.(A.hp,this.pos());}
 tick(dt,I){const s=this.s,A=this.A,N=this.N;s.t+=dt;if(this.liv==='av')return;this.tid+=dt;this.kor(dt);
  // andning
  const a=this.and;let h=this.auto?(s.t%6)<2.6:I.andas;if(this.liv!=='spel')h=false;
  if(h&&!a.h){const ut=a.f,inn=a.inn||0;if(inn){const ok=inn>1.2&&inn<4.8&&ut>1.2&&ut<5.6;if(ok){this.lugn=(this.lugn||0)+1;s.puls-=this.auto?6:10;a.bra=1}else{s.puls+=4;a.bra=-1}}a.f=0;A.egen(1,1.7)}
  if(!h&&a.h){a.inn=a.f;a.f=0;A.egen(0,2)}a.h=h;a.f+=dt;s.lunga+=((h?1:0)-s.lunga)*(1-Math.exp(-dt*(h?1.05:.85)));if(a.f>6.5)s.puls+=dt*2.6;
  if(this.liv==='dor'||this.liv==='slut'){this.hjart(dt);return}
  // ögon
  const d=I.dir,vill=this.fas==='in'?this.tid<2.2:!!I.blunda;this.torr+=s.lock<.4?dt/N.torr:-dt*1.6;this.torr=Math.max(0,this.torr);if(this.torr>1){this.blink=.30;this.torr=0}this.blink=Math.max(0,this.blink-dt);
  const mal=vill||this.blink>0?1:.10*Math.min(1,this.torr*1.1),fart=mal>s.lock?11:(this.tid<5?1.4:6);s.lock+=(mal-s.lock)*(1-Math.exp(-dt*fart));const kl=s.lock>.94,op=s.lock<.35;
  this.stangd=kl?this.stangd+dt:0;s.exp+=((kl?1.55:1)-s.exp)*(1-Math.exp(-dt*(kl?.5:.22)));s.suddig=Math.max(0,1.2-(op?(this.op=(this.op||0)+dt)*1.6:(this.op=0)))*1.3;
  // henne
  const p=this.pos(),v=this.vink(d,p),h1=s.hon;this.syn=op&&!!h1&&v<(h1==='brost'||h1==='kryp'?52:30);const svar=Math.max(.6,1-.10*this.dod);
  if(this.syn){this.blick+=dt;this.osedd=0;s.puls+=dt*(1.6+this.i*.45);if(!this.sett){this.sett=true;if(this.n>1||this.i>2)A.sting(.22+.1*this.i)}if(N.stirr&&this.blick>N.stirr/svar)return this.do_('blick')}else{if(kl)this.sett=false;if(op)this.osedd+=dt}
  if(kl&&!this.varkl){if(this.blick>(N.stirr?1.7:2.0)&&this.i>0){this.flytta(this.i-(this.i>=VAGAR[this.vag].length-1?N.bak+1:N.bak));this.takt=N.takt*(1.1+this.rnd()*.4)/svar}this.blick=0}this.varkl=kl;
  if(this.fas==='spel'&&this.lar!==0){const far=kl?1:N.smyg&&this.osedd>4&&op?.45:0;this.takt-=dt*far*(s.puls>104?1.3:1)*svar;
   if(this.takt<=0){const sist=this.i>=VAGAR[this.vag].length-1;if(sist){if(kl)return this.do_('brost')}else if(kl||(v>66&&this.vink(d,this.pos(this.i+1))>66)){this.flytta(this.i+1);this.takt=N.takt*(.75+this.rnd()*.5)}}}
  // kroppen släpper
  if(kl&&this.fas==='spel'){const k=Math.max(0,Math.min(1.1,(112-s.puls)/42)),f0=this.fri;this.fri=Math.min(this.fri+dt*k/N.tid,this.lar>50?1:Math.max(this.fri,.7));for(let i=1;i<=4;i++)if(f0<i/4&&this.fri>=i/4){A.led([.3,.9,.6],.8);this.ut.del?.(i);if(i<4)this.ut.sub?.(`Du känner ${DEL[i-1]}.`,2.6)}if(this.fri>=1)return this.klar()}
  // rummets eget liv
  const nar=this.i/(VAGAR[this.vag].length-1);s.puls+=(kl?-.3:.25)*dt+nar*dt*.9;s.puls+=((72-s.puls)*.012)*dt;s.puls=Math.max(54,Math.min(168,s.puls));s.tunnel+=((.12+nar*.35+Math.max(0,s.puls-95)/110)-s.tunnel)*dt*1.5;
  const g=this.slack||this.n!==3?N.gata:1;s.gata+=(g-s.gata)*Math.min(1,dt*(this.slack?9:2));s.hall=s.rum==='stangd'?0:(N.gata<.5?.55:1)*(1-.12*(Math.sin(s.t*31)>.97));
  if(N.mobil){this.nm-=dt;if(this.nm<0){this.nm=17+this.rnd()*10;this.ml=5.5;A.surr([.95,.45,.56]);this.ut.sms?.(['Är du vaken?','Titta inte upp','Jag hör dig andas','Vem ligger bredvid dig?','Blunda'][this.hj++%5])}this.ml=Math.max(0,(this.ml||0)-dt)}s.mobil+=((this.ml>0?1:0)-s.mobil)*Math.min(1,dt*7);
  this.nl-=dt;if(this.nl<0){this.nl=9+this.rnd()*12;const r=this.rnd();if(r<.3)A.bil();else if(r<.55)A.creak([(this.rnd()-.5)*4,2+this.rnd()*3,2.4],.7,.35);else if(this.n>=3&&r<.85)A.whisper([(this.rnd()<.5?-1:1)*.5,.35,.95],.55);else if(this.i>0)A.mummel(this.pos(),.9)}
  A.set('breath',this.i?.10+.55*nar*nar+(this.i&&kl?.12:0):0,.5);A.set('tens',nar>.4?.05*nar+(this.syn?.05:0):0,.8);A.set('drone',.10+.12*nar,1);A.listen([0,.42,.95],d);this.hjart(dt)}
 hjart(dt){this.hs=(this.hs||0)-dt;if(this.hs<0){this.hs=60/this.s.puls;this.A.heart(.10+Math.max(0,this.s.puls-70)/170);this.ut.slag?.(this.s.puls)}}
 do_(hur){if(this.liv!=='spel')return;this.liv='dor';this.dod++;const s=this.s,A=this.A;this.fri=Math.floor(this.fri*4+.001)/4;this.seq(function*(){s.hon='brost';s.rum='';s.lock=1;A.set('breath',0,.05);A.set('tens',0,.05);A.set('drone',0,.1);yield hur==='brost'?1.3:.25;s.hon='oppen';s.exp=1.5;s.suddig=0;s.mobil=.9;s.vagg=1;for(let i=0;i<8;i++){s.lock=1-(i+1)/8;yield .016}s.lock=0;yield .75;A.scream([0,.75,1.1],1.5,1);A.sting(1);this.ut.skak?.(1);s.vagg=9;s.puls=165;yield 1.35;s.lock=1;s.mobil=0;yield 2.2;this.liv='av';this.ut.dod?.(hur)}.call(this))}
 klar(){const s=this.s,A=this.A;this.liv='slut';A.set('breath',0,.1);A.set('tens',0,.2);const n=this.n;this.seq(function*(){
  if(!this.N.slut){A.gasp(1.5);s.hon='';for(let i=0;i<14;i++){s.lock=1-(i+1)/14;yield .016}s.puls=112;s.gata=1;yield .6;this.ut.sub?.('Du rör armen. Du är vaken.',3);yield 3.4;s.lock=1;yield 1.4;this.liv='av';this.ut.klar?.(n);return}
  s.hon='';A.gasp(1.5);yield .5;A.click(1.4);s.lampa=7;s.exp=.8;for(let i=0;i<20;i++){s.lock=1-(i+1)/20;yield .016}s.puls=96;A.set('drone',0,1);this.ut.sub?.('Lampan. Du nådde lampan.',4);yield 5;this.ut.sub?.('Rummet är tomt.',4);yield 5.5;this.ut.sub?.('Klockan är 03:07.',4);yield 4.5;s.lock=1;yield .2;s.hon='ligger';A.place?.(A.hp,[-.43,.575,.75]);A.set('breath',.5,1.5);s.lock=0;yield 2;this.ut.sub?.('Någon andas till vänster om dig.',5);const t0=s.t;yield()=>this.bort||s.t-t0>22;A.sting(.6);yield 2.6;A.click(1.2);s.lampa=0;s.gata=.5;s.mobil=.35;yield 1.4;A.whisper([-.3,.4,.8],1.4);yield 2.4;s.hon='oppen';s.mobil=.9;s.exp=1.5;s.vagg=9;A.scream([0,.75,1.1],1.6,1);A.sting(1);this.ut.skak?.(1);yield 1.4;s.lock=1;s.mobil=0;A.set('breath',0,.05);yield 2.5;this.liv='av';this.ut.slut?.()}.call(this))}
 se(d){this.bort=d[0]<-.62}   // slutscenen: har du vänt dig mot kudden?
}
