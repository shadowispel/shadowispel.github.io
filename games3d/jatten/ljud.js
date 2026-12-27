// Allt ljud görs här, utan ljudfiler. Musiken går i samma takt som snarkningarna: när han tystnar gör den det också.
'use strict';
class Ljud{constructor(){this.v=1;this.p=[0,0,0];this.d=[0,0,1];this.tk=0;this.nr=0;this.sist={}}
 start(){if(this.c){this.c.resume();this.vila(0);return}const C=window.AudioContext||window.webkitAudioContext;if(!C)return;const c=this.c=new C();c.resume();const k=c.createDynamicsCompressor();k.threshold.value=-16;k.ratio.value=5;k.connect(c.destination);this.ut=c.createGain();this.avNu=this.av();this.ut.gain.value=this.avNu?0:this.v;this.ut.connect(k);
  const n=c.sampleRate*2,b=this.b=c.createBuffer(1,n,c.sampleRate),q=b.getChannelData(0);for(let i=0;i<n;i++)q[i]=Math.random()*2-1;
  const r=c.createBuffer(2,c.sampleRate*1.3,c.sampleRate);for(let h=0;h<2;h++){const a=r.getChannelData(h);for(let i=0;i<a.length;i++)a[i]=(Math.random()*2-1)*Math.pow(1-i/a.length,3.2)}const V=c.createConvolver();V.buffer=r;this.eko=c.createGain();this.eko.gain.value=.22;this.eko.connect(V);V.connect(this.ut);this.mus=c.createGain();this.mus.gain.value=.55;this.mus.connect(this.ut);this.mus.connect(this.eko);
  // ljud som pågår: motor, fart, snöre
  this.mo=this.loop('sawtooth',90,700,2);this.mo2=this.loop('square',45,300,1);this.vi=this.loop(null,0,500,.8);this.re=this.loop(null,0,900,6)}
 loop(typ,f,ff,Q){const c=this.c,o=typ?c.createOscillator():c.createBufferSource();if(typ){o.type=typ;o.frequency.value=f}else{o.buffer=this.b;o.loop=true}const l=c.createBiquadFilter();l.type=typ?'lowpass':'bandpass';l.frequency.value=ff;l.Q.value=Q;const g=c.createGain();g.gain.value=0;o.connect(l).connect(g).connect(this.ut);o.start();return{o,l,g}}
 vol(v){this.v=v;this.niva(1)}
 // ljudet följer Spelhallens av/på-knapp
 av(){return !!(window.Spelhallen&&Spelhallen.isMuted())}
 niva(nu){const a=this.av();if(this.c&&(nu||a!==this.avNu)){this.avNu=a;this.ut.gain.setTargetAtTime(a?0:this.v,this.c.currentTime,.05)}}
 vila(p){if(this.c)p?this.c.suspend():this.c.resume()}
 lyssna(p,d){this.p=p;this.d=d}
 pan(p){const c=this.c,g=c.createGain(),s=c.createStereoPanner?c.createStereoPanner():c.createGain(),v=[p[0]-this.p[0],p[1]-this.p[1],p[2]-this.p[2]],l=Math.hypot(...v)||1;g.gain.value=1/(1+l*l*.012);if(s.pan)s.pan.value=Math.max(-.8,Math.min(.8,(-v[0]*this.d[2]+v[2]*this.d[0])/l));g.connect(s).connect(this.ut);g.connect(this.eko);return g}
 // en ton: f från, g till
 ton(f,g,t,L,v,typ='sine',ut,a=.004){if(!this.c)return;const c=this.c,o=c.createOscillator(),k=c.createGain();o.type=typ;o.frequency.setValueAtTime(f,t);if(g!==f)o.frequency.exponentialRampToValueAtTime(g,t+L);k.gain.setValueAtTime(0,t);k.gain.linearRampToValueAtTime(v,t+a);k.gain.exponentialRampToValueAtTime(.0004,t+L);o.connect(k).connect(ut||this.ut);if(!ut)k.connect(this.eko);o.start(t);o.stop(t+L+.02)}
 sus(t,L,f,g,Q,v,ut,typ='bandpass',a=.003){if(!this.c)return;const c=this.c,o=c.createBufferSource(),l=c.createBiquadFilter(),k=c.createGain();o.buffer=this.b;o.loop=true;l.type=typ;l.Q.value=Q;l.frequency.setValueAtTime(f,t);l.frequency.exponentialRampToValueAtTime(g,t+L);k.gain.setValueAtTime(0,t);k.gain.linearRampToValueAtTime(v,t+a);k.gain.exponentialRampToValueAtTime(.0004,t+L);o.connect(l).connect(k).connect(ut||this.ut);if(!ut)k.connect(this.eko);o.start(t,Math.random()*1.5);o.stop(t+L+.02)}
 get n(){return this.c?this.c.currentTime:0}
 glest(k,s){const n=this.n;if(!this.c||n-(this.sist[k]||-9)<s)return false;this.sist[k]=n;return true}
 miljo(G,inp){if(!this.c)return;const t=this.n,V_=VERK[G.S.verk],T=G.rep&&V_.aker?VERK[4]:V_,p=G.p,ak=V_.aker&&!G.rep,kl=inp.kl&&G.oga<=0,fart=Math.hypot(p.vx,p.G?p.vy:0,p.vz),s=(x,v,k=.06)=>x.setTargetAtTime(v,t,k),guld=V_.m==='hyvel';
  const m=T.typ==='trim'?(kl?1:.0):ak&&!guld?1:0;s(this.mo.g.gain,m*(ak?.035+.03*(kl?1:0):.07));s(this.mo.o.frequency,ak?52+fart*3.2+(kl?16:0):118+(kl?6*Math.sin(t*31):0));s(this.mo.l.frequency,ak?420+fart*40:1500);s(this.mo2.g.gain,ak&&!guld?.05:0);s(this.mo2.o.frequency,26+fart*1.6);
  const v=Math.hypot(p.vx,p.vy,p.vz);s(this.vi.g.gain,Math.min(.22,Math.max(0,v-9)*.014)+(G.flyg?.2:0)+(guld?fart*.006:0));s(this.vi.l.frequency,350+v*45);const r=G.rep;s(this.re.g.gain,r?Math.min(.09,Math.abs(r.fart)*.018):0,.03);s(this.re.l.frequency,r?700+Math.abs(r.fart)*130:700)}
 // musiken: ett andetag är sexton slag
 musik(nu){const t0=nu+.04,b=6.6/16,h=(n)=>220*Math.pow(2,n/12),A=[[0,4,7,10],[5,9,12,15],[0,4,7,10],[7,11,14,17]],i=this.nr++%4,ack=A[i],L=Math.min(4,1+(this.tk>>1)),m=this.mus;for(let q=0;q<16;q++){const t=t0+q*b,tyst=q>=12;if(!tyst){this.ton(h(ack[[0,2,1,2][q%4]]-24),h(ack[[0,2,1,2][q%4]]-24),t,.34,.16,'triangle',m);if(q%2)for(const n of ack.slice(1))this.ton(h(n),h(n),t,.13,.028,'sawtooth',m,.012);if(L>1)this.sus(t+b*.5,.05,7000,6000,1,.035,m);if(L>2&&q%4===2)this.sus(t,.11,1900,1200,.8,.07,m)}
   const mel=[[4,7,9,12,9,7],[9,12,14,17,14,12],[12,10,9,7,4,7],[11,14,17,19,17,14]][i];if(!tyst&&[0,1.5,3,4,5.5,7][q%8]!==undefined&&q<8&&q<6){const u=t0+[0,1.5,3,4,5.5,7][q]*b,f=h(mel[q]+12);this.ton(f,f,u,.42,.055,'triangle',m);this.ton(f*2,f*2,u,.2,.018,'sine',m);if(L>3)this.ton(f*1.26,f*1.26,u,.35,.028,'triangle',m)}if(q===10)this.ton(h(ack[0]),h(ack[0]),t,1.4,.05,'sine',m,.05)}}
 snark(vak){if(!this.c)return;const c=this.c,t=this.n;this.musik(t);const g=this.pan([0,33,22]),L=2.2,o=c.createOscillator(),o2=c.createOscillator(),f1=c.createBiquadFilter(),f2=c.createBiquadFilter(),k=c.createGain(),am=c.createGain(),l=c.createOscillator(),lg=c.createGain(),nz=c.createBufferSource(),ng=c.createGain(),st=.85+.4*Math.min(1,vak/100);o.type='sawtooth';o2.type='square';o.frequency.setValueAtTime(46,t);o.frequency.linearRampToValueAtTime(64,t+L*.7);o.frequency.linearRampToValueAtTime(50,t+L);o2.frequency.setValueAtTime(69,t);o2.frequency.linearRampToValueAtTime(93,t+L);f1.type=f2.type='bandpass';f1.frequency.setValueAtTime(260,t);f1.frequency.linearRampToValueAtTime(520,t+L);f1.Q.value=2.2;f2.frequency.value=1150;f2.Q.value=4;l.frequency.setValueAtTime(19,t);l.frequency.linearRampToValueAtTime(30,t+L);lg.gain.value=.5;am.gain.value=.5;l.connect(lg).connect(am.gain);nz.buffer=this.b;nz.loop=true;ng.gain.value=.5;for(const x of[o,o2])x.connect(am);nz.connect(ng).connect(am);am.connect(f1).connect(k);am.connect(f2).connect(k);k.gain.setValueAtTime(0,t);k.gain.linearRampToValueAtTime(1.5*st,t+.5);k.gain.linearRampToValueAtTime(1.9*st,t+L*.85);k.gain.linearRampToValueAtTime(0,t+L);k.connect(g);for(const x of[o,o2,l,nz]){x.start(t);x.stop(t+L+.05)}}
 puh(){if(!this.c)return;const t=this.n,g=this.pan([0,33,26]);this.sus(t,1.8,700,260,.9,1.1,g,'bandpass',.25);this.ton(980,620,t+.2,1.2,.05,'sine',g,.2);for(let i=0;i<7;i++)this.sus(t+.9+i*.055,.05,300,220,2,.5,g)}
 hugg(z){if(!this.glest('h',.07))return;const t=this.n;this.sus(t,.045,5200,3600,2,.16);this.ton(2900,2500,t,.07,.03,'square');this.sus(t+.07,.05,6800,4200,2,.13)}
 miss(){if(this.glest('m',.09)){const t=this.n;this.sus(t,.09,2400,1300,1,.05)}}
 kap(z,tk){if(!this.glest('k',.028))return;const t=this.n,s=[0,2,4,7,9,12,14,16][Math.random()*8|0],f=[520,390,330,440,350,300,250][z]*Math.pow(2,(s+Math.min(12,tk))/24);this.ton(f,f*.62,t,.09,.12,'triangle');this.sus(t,.05,f*5,f*3,1.4,.16)}
 nej(){if(this.glest('n',.3)){const t=this.n;this.ton(210,190,t,.12,.10,'square');this.ton(160,140,t+.12,.18,.10,'square')}}
 salj(k){if(this.glest('s',.045)){const f=520*Math.pow(2,Math.floor(k*14)/12);this.ton(f,f,this.n,.10,.08,'triangle')}}
 mynt(t,ut,v=1){this.ton(1568,1568,t,.09,.09*v,'square',ut);this.ton(2093,2093,t+.075,.38,.09*v,'square',ut)}
 kassa(){const t=this.n;this.sus(t,.07,3500,2500,1,.2);this.mynt(t+.05)}tomtekassa(p){if(this.glest('t',.12))this.mynt(this.n,this.pan(p),.7)}
 kop(){const t=this.n;[0,4,7,12].forEach((n,i)=>this.ton(523*2**(n/12),523*2**(n/12),t+i*.06,.22,.10,'triangle'));this.sus(t,.08,2600,1800,1,.16)}
 klick(){this.ton(900,700,this.n,.05,.08,'triangle')}
 fanfar(){const t=this.n;[[0,0],[0,.13],[0,.26],[5,.39],[9,.62],[12,.85]].forEach(([n,d])=>{for(const q of[0,-5,4]){const f=392*2**((n+q)/12);this.ton(f,f,t+d,n>8?.7:.2,.05,'sawtooth',null,.012)}})}
 takt(n){const t=this.n;this.tk=n;for(let i=0;i<3;i++){const f=660*2**((Math.min(n,10)+[0,4,7][i])/12);this.ton(f,f,t+i*.07,.25,.06,'sine')}}
 oga(){const t=this.n;this.tk=0;this.mus.gain.setTargetAtTime(0,t,.05);this.mus.gain.setTargetAtTime(.55,t+4.6,.4);this.ton(90,42,t,1.3,.5,'sawtooth');this.ton(1300,640,t,.35,.10,'square');for(let i=0;i<8;i++)this.ton(62,44,t+1+i*.45,.16,.4,'sine')}
 nys(){const t=this.n;this.mus.gain.setTargetAtTime(.55,t+1.4,.3);this.sus(t,.35,500,2600,1.2,.5);this.sus(t+.38,.9,2800,260,.6,1.6,null,'lowpass');this.ton(240,60,t+.38,.6,.6,'sawtooth')}
 snark2(){}fynd(){const t=this.n;[0,4,7,11,14,19].forEach((n,i)=>{const f=523*2**(n/12);this.ton(f,f,t+i*.09,.7,.08,'triangle')})}guld(){const t=this.n;for(let i=0;i<6;i++)this.ton(1400+i*260,1400+i*260,t+i*.045,.5,.045,'sine')}
 studs(){this.ton(120,420,this.n,.32,.4,'sine');this.ton(240,820,this.n,.28,.08,'triangle')}plopp(){const t=this.n;this.ton(190,900,t,.09,.5,'sine');this.sus(t+.07,.22,1300,500,1,.3)}
 bubbla(){const t=this.n;for(let i=0;i<5;i++)this.ton(500+i*90,900+i*130,t+i*.09,.12,.06)}drom(){const t=this.n;for(let i=0;i<10;i++){const f=440*2**([0,2,4,7,9][i%5]/12+(i/5|0));this.ton(f,f*1.01,t+i*.05,.9,.05)}}
 katapult(){const t=this.n;this.ton(80,30,t,.25,.6,'triangle');this.sus(t,.2,900,300,1,.5);this.ton(260,980,t+.05,1.4,.07,'sine')}
 duns(k=.7){const t=this.n;this.ton(110,42,t,.2,.25+.4*k);this.sus(t,.10,500,180,.8,.15+.25*k)}hopp(){this.ton(190,330,this.n,.12,.09);this.sus(this.n,.07,600,400,1,.08)}
 steg(h){if(!this.glest('g',.07))return;const t=this.n;this.sus(t,.055,h?1700:420+Math.random()*120,h?1100:240,1,h?.09:.14)}
 ring(){const t=this.n;for(let i=0;i<44;i++){const f=i%2?2350:1980;this.ton(f,f,t+i*.062,.10,.13,'square')}}gasp(){const t=this.n;this.sus(t,.7,500,1900,1.4,.9,null,'bandpass',.3);this.ton(120,190,t,.6,.2,'sawtooth',null,.2)}
 propp(){const t=this.n-.14;this.sus(t+.14,.14,700,1500,1,.12,null,'bandpass',.1);this.ton(150,62,t+.30,.16,.6);this.sus(t+.30,.05,1500,500,.8,.6);for(let i=0;i<5;i++)this.ton(330-i*18,250-i*14,t+.42+i*.065,.06,.11/(1+i*.5),'triangle')}
 grepp(){this.sus(this.n,.08,1100,700,1.5,.2)}hand(){if(this.glest('hd',.06))this.sus(this.n,.05,900+Math.random()*300,600,1.6,.09)}spark(){const t=this.n;this.ton(130,60,t,.14,.4);this.sus(t,.3,500,1100,.9,.2)}
}
window.Ljud=Ljud;
