// Materialen, ritade i shadern. Numren är samma som i blender/bygg.py.
window.MATERIAL={foto:`
 #define RUTA(S) {vec2 tq=q*S;vec2 f=abs(fract(tq)-.5);tg=smoothstep(.465,.492,max(f.x,f.y));tid=floor(tq);tr=fract(sin(dot(tid,vec2(12.9,78.2)))*43758.);}
 vec2 tid;float tr=0.,tg=0.;float rinn=an.y>.6?.42:mix(N(vec2(q.x*1.1,q.y*.09)).a,med,.35);
 if(mat==0){bool gym=P.x>17.5&&P.z>21.5,aula=P.x<16.&&P.z>21.5,kor=(P.z>6.9&&P.z<10.1)||(P.z>17.9&&P.z<21.1)||P.x<6.1&&P.z>6.9&&P.z<21.1||P.x>31.9&&P.z>6.9&&P.z<21.1||P.x>17.9&&P.x<21.1&&P.z>6.&&P.z<21.;
  vec3 ned=kor?vec3(.105,.20,.155):gym?vec3(.34,.20,.075):aula?vec3(.27,.095,.06):vec3(.42,.30,.09),upp=vec3(.60,.56,.44);float lin_=1.32;if(gym)lin_=2.2;
  float av=smoothstep(.605,.622,big*.6+med*.44+smoothstep(2.1,2.6,q.y)*.05);vec3 u2=mix(upp*(.80+.28*med),vec3(.33,.31,.27),av);float lo=step(q.y,lin_);float sk=smoothstep(.635,.645,n2.r*.62+n1.g*.42);vec3 d2=mix(ned*(.82+.3*med),vec3(.38,.35,.30),sk);
  c=mix(u2,d2,lo);c=mix(c,vec3(.05,.05,.045),smoothstep(.012,.007,abs(q.y-lin_)));c*=1.-.42*smoothstep(.48,.70,rinn);if(q.y<.11){c=vec3(.10,.065,.04)*(.7+.5*med);h=.004;}ro=mix(.88,.34,lo*(1.-sk));sp=.045;h+=(1.-lo)*(fine*.0009-av*.0010)-lo*sk*.0009+fine*.0003;}
 else if(mat==1){vec2 pl=abs(fract(q/vec2(2.,30.))-.5);float s1=N(q*5.1).b,s2=N(q*9.7+.2).a;c=vec3(.20,.165,.105);c=mix(c,vec3(.10,.085,.06),smoothstep(.55,.60,s1));c=mix(c,vec3(.36,.31,.21),smoothstep(.61,.65,s2));c*=.68+.55*med;c*=1.-.55*smoothstep(.4965,.4985,pl.x);float slit=smoothstep(.42,.62,n1.a);ro=mix(.20,.55,slit);c*=1.-.25*slit;sp=.05;h=fine*.0002;}
 else if(mat==2){RUTA(vec2(1.6666));vec2 hl=fract(q*26.)-.5;float ha=smoothstep(.19,.12,length(hl))*(1.-tg);c=mix(vec3(.56,.54,.46)*(.82+.2*tr),vec3(.12,.11,.10),max(tg,ha*.8));float fl=smoothstep(.56,.70,n1.a);c=mix(c,vec3(.27,.18,.085),fl*.75);ro=.95;h=-tg*.003-ha*.001;}
 else if(mat==3){RUTA(vec2(6.6));c=mix(vec3(.60,.62,.58)*(.86+.18*tr),vec3(.14,.135,.12),tg);if(tr>.982)c=vec3(.17,.16,.14);if(an.y>.6)c=mix(vec3(.24,.22,.18)*(.75+.4*tr),vec3(.09),tg);c*=1.-.55*smoothstep(.48,.72,rinn);ro=mix(.10,.8,tg);sp=.05;h=-tg*.0024+tr*.0003;}
 else if(mat==4){float r_=floor(q.x*14.);vec2 pq=vec2(q.x*14.,q.y*.9+fract(sin(r_*7.7)*91.)*3.);tr=fract(sin(dot(vec2(r_,floor(pq.y)),vec2(12.9,78.2)))*43758.);vec2 f=abs(fract(pq)-.5);tg=max(smoothstep(.45,.49,f.x),smoothstep(.492,.498,f.y));float g=N(vec2(q.x*5.,q.y*.5)+tr).r;c=mix(vec3(.42,.245,.10),vec3(.27,.145,.055),g)*(.75+.45*tr);c*=1.-.7*tg;
  vec2 k=q-vec2(26.,27.);float li=smoothstep(.028,.020,abs(length(k)-1.8));li=max(li,smoothstep(.028,.02,abs(abs(k.x)-7.2))*step(abs(k.y),4.5));li=max(li,smoothstep(.028,.02,abs(abs(k.y)-4.4))*step(abs(k.x),7.2));li=max(li,smoothstep(.028,.02,abs(k.x))*step(abs(k.y),4.4));if(P.x>17.5&&P.z>21.5)c=mix(c,vec3(.55,.52,.42),li*(.6+.4*med));ro=.17+.2*smoothstep(.4,.6,med);sp=.05;h=-tg*.0008;}
 else if(mat==5){float g=N(vec2(q.x*.7,q.y*8.)+var*3.).r,g2=N(vec2(q.y*.7,q.x*8.)+var*5.).g;g=mix(g,g2,step(.5,fract(var*7.)));c=mix(vec3(.40,.25,.115),vec3(.20,.11,.05),g)*(.65+.55*var);float kl=smoothstep(.64,.67,N(q*2.3+var).b);c=mix(c,vec3(.09,.06,.04),kl*.5);ro=.42+.2*g;h=g*.0006;}
 else if(mat==6){c=vec3(.24,.245,.25)*(.7+.5*med);sp=.30;ro=.30+.3*fine;float ru=smoothstep(.60,.72,n2.r*.6+n1.g*.45);c=mix(c,vec3(.17,.075,.035),ru);sp=mix(sp,.04,ru);}
 else if(mat==7){float hu=var;c=hu<.2?vec3(.33,.05,.04):hu<.4?vec3(.07,.12,.23):hu<.6?vec3(.30,.20,.07):hu<.8?vec3(.10,.17,.09):vec3(.36,.33,.26);c*=.75+.4*med;float v=sin(q.x*900.)*sin(q.y*900.);c*=1.+.12*v*clamp(1.5-dist,0.,1.);ro=.96;h=fine*.0015;sss=.25;}
 else if(mat==8){c=mix(vec3(.62,.58,.47),vec3(.50,.43,.29),smoothstep(.4,.65,med))*(.8+.25*var);float rd=step(.62,fract(q.y*70.))*step(.4,N(q*vec2(9.,2.)).r)*step(.35,var);c*=1.-.45*rd;ro=.95;sss=.3;}
 else if(mat==9){c=vec3(.022,.052,.040)*(.7+.6*med);float kr=smoothstep(.45,.75,N(q*vec2(.7,1.6)).r);c=mix(c,vec3(.17,.19,.17),kr*.30);ro=.75;}
 else if(mat==10){c=vec3(.025);ro=.45;}
 else if(mat==11){float hu=var;c=hu<.33?vec3(.46,.16,.03):hu<.66?vec3(.44,.40,.30):vec3(.06,.17,.24);c*=.75+.35*med;ro=.32;sp=.05;}
 else if(mat==12){c=vec3(.02,.025,.03);ro=.04;sp=.10;}
 else if(mat==13){c=vec3(.64,.63,.58)*(.85+.2*med);c=mix(c,vec3(.32,.22,.11),smoothstep(.58,.74,rinn)*.7);ro=.10;sp=.05;}
 else if(mat==14){c=vec3(.03);ro=.03;sp=.9;}
 else if(mat==15){float ad=abs(n2.r-.5)+abs(N(q*3.1).g-.5);c=mix(vec3(.50,.42,.35),vec3(.38,.33,.30),smoothstep(.35,.68,med));if(uTon.w>.5){c*=vec3(.66,.69,.70);c=mix(c,c*vec3(.50,.42,.46),smoothstep(.95,.45,ao)*.85);}c=mix(c,vec3(.23,.23,.27),smoothstep(.11,.02,ad)*.55*uTon.w);h=(fine*.5+med*.4)*.00030;ro=.40;sp=.045;sss=.45;c*=mix(vec3(1),uTon.rgb,.25);}
 else if(mat==16){float g=N(vec2(q.x*9.,q.y*.8)).r;c=mix(vec3(.030,.020,.013),vec3(.085,.058,.035),g);if(uTon.w<.5)c*=vec3(1.+4.*var,1.+3.2*var,1.+2.*var);else{c*=vec3(.30,.27,.28);}ro=.42;sp=.035;}
 else if(mat==17){vec2 r_=abs(fract(q*vec2(9.,9.))-.5);float ru=smoothstep(.40,.43,r_.x)+smoothstep(.40,.43,r_.y);vec3 b_=uTon.rgb;c=mix(b_,mix(b_*.35,vec3(.5,.45,.35),.25),clamp(ru,0.,1.)*.6)*(.7+.45*med);if(uTon.w>.5)c=mix(c,vec3(.10,.085,.05),smoothstep(.50,.68,n1.g*.6+fine*.35+.12*(1.2-P.y)));h=fine*.0012;ro=.96;sss=.25;}
 else if(mat==18){c=vec3(.62,.56,.40)*(.65+.5*var);ro=.14;sp=.06;}
 else if(mat==19){c=vec3(.40,.37,.32);float vn=abs(N(q*6.).g-.5)+abs(N(q*3.3).a-.5);c=mix(c,vec3(.30,.05,.04),smoothstep(.10,.02,vn)*.6);ro=.05;sp=.06;}
 else if(mat==26){c=vec3(.006);ro=.04;sp=.08;float r_=pow(max(dot(n,vd),0.),6.);em=vec3(2.6,.16,.04)*r_*uOga;}
 else if(mat==20){c=vec3(.035,.006,.008);ro=.14;}
 else if(mat==21){c=texture(uAtlas,uv).rgb;c*=c;ro=.8;}
 else if(mat==22){c=mix(vec3(.60,.54,.40),vec3(.33,.26,.15),smoothstep(.4,.7,med));ro=.55;}
 else if(mat==23){c=vec3(.75,.46,.02);ro=.35;em=vec3(.10,.055,0.);}
 else if(mat==24){c=vec3(.45,.29,.09)*(.7+.5*med);sp=.5;ro=.28;}
 else if(mat==25){c=vec3(.56,.55,.50)*(.7+.35*med);if(uTon.w>.5)c*=mix(vec3(1),vec3(.45,.36,.24),smoothstep(.45,.65,med));ro=.95;h=fine*.001;sss=.2;}
 if(dyn&&uSudd>0.){c*=1.;}
`,glim:`
 if(mat==12){vec2 q=abs(nn.x)>.5?wp.zy:wp.xy;float w=texture(uNoise,q*.22).r,tr=smoothstep(.52,.60,texture(uNoise,q*vec2(.11,.05)+.3).g+.10*(1.9-q.y));c+=mix(vec3(.012,.019,.036),vec3(.0016,.002,.003),tr)*(.5+w);}
`};
