// VÄCK INTE JÄTTEN 2: DEJTEN. Allt som går att ändra: områden, verktyg, uppgraderingar, gömda saker och sms.
'use strict';
window.DEL=2;
// steg: 1 klippa, 2 färga, 4 locka
window.R2={
 BEHOV:[3,1,4,3,7,7,6], // vad hon vill ha gjort
 FAR:[7,3,6,7,7,7,6],   // vad som går att göra (fransar och knut får man inte klippa)
 ONSKA:[1,0,0,4,2,1,3], // hennes önskefärg
 KIT:[.8,1.5,1.8,.8,.9,.9,.7], // hur kittligt det är
 KORT:[.42,.40,1,.50,.55,.55,1],
 ZON:[{n:'Luggen',v:1,hp:1,l:[5.2,7.0],o:'Klipp luggen och färga den rosa. Jag ser ingenting!'},{n:'Ögonbrynen',v:1.6,hp:1,l:[1.7,2.4],o:'Trimma brynen. De har börjat vinka åt folk.'},{n:'Ögonfransarna',v:4,hp:1,l:[2.8,3.9],o:'Locka fransarna så att de pekar uppåt.'},{n:'Hjässan',v:1.6,hp:1,l:[2.6,3.7],o:'Klipp hjässan och gör den guldig.'},{n:'Högra slingorna',v:2.2,hp:1,l:[3.0,4.3],o:'Klipp, färga turkost och locka. Allt på en gång!'},{n:'Vänstra slingorna',v:2.2,hp:1,l:[3.0,4.3],o:'Klipp, färga rosa och locka den här sidan.'},{n:'Hårknuten',v:3,hp:1,l:[1.7,2.5],o:'Knuten ska bli lila och lockig. Klipp den INTE.'}],
 FARGER:[{n:'Önskefärgen',c:'#fff'},{n:'Rosa',c:'#ff4f97'},{n:'Turkos',c:'#22c4c8'},{n:'Lila',c:'#9a56ee'},{n:'Guld',c:'#ffb52e'},{n:'Röd',c:'#e8242c'},{n:'Mint',c:'#6fefb0'},{n:'Blå',c:'#3f86ff'},{n:'Silver',c:'#d9dce8'},{n:'Regnbåge',c:'linear-gradient(90deg,#ff4d4d,#ffd23f,#4dde7a,#3fa9ff,#b35cff)'}],
 // d: egen fördröjning, r: räckvidd, k: strån per tag, kit: hur mycket det kittlar
 VERK:[
  {n:'Guldsaxen',m:'gsax',typ:'sax',s:1,r:1.9,k:4,t:.27,fram:1.7,kit:2.0,txt:'Klipper en liten tuva i taget.'},
  {n:'Färgpenseln',m:'pensel',typ:'nara',s:2,r:2.0,k:3,t:.13,fram:1.8,kit:1.15,pris:190,txt:'Måla håret! Byt färg hur du vill.'},
  {n:'Locktången',m:'tang',typ:'nara',s:4,r:1.9,k:3,t:.13,fram:1.7,kit:1.0,pris:650,txt:'Varm och snäll. Stråna snurrar sig själva.'},
  {n:'Hårsågen',m:'sag',typ:'nara',s:1,r:2.3,k:4,t:.10,fram:2.0,kit:1.1,pris:1700,txt:'En motorsåg. Fast för frisyrer.'},
  {n:'Färgsprutan',m:'spruta',typ:'spruta',s:2,r:1.2,k:5,t:.08,fram:12,kit:.45,pris:3600,txt:'Sprejar färg på långt håll.'},
  {n:'Virvelfönen',m:'fon',typ:'tornado',s:4,r:2.1,k:3,t:2.4,fram:2.4,kit:3,pris:7000,txt:'Skjuter en virvelvind som lockar allt. Hoppa i den så flyger du!'},
  {n:'Saxbumerangen',m:'bumsax',typ:'bumerang',s:1,r:2.0,k:4,t:.5,fram:2,kit:2.6,pris:12000,txt:'Fyra saxar som flyger iväg, klipper och kommer tillbaka.'},
  {n:'Färgballongerna',m:'ballong',typ:'kast',s:2,r:2.8,k:999,t:.9,fram:2,kit:3,pris:21000,txt:'Kasta. Splash!'},
  {n:'Papiljottbomben',m:'papiljott',typ:'kast',s:4,r:3.1,k:999,t:1.1,fram:2,kit:4,pris:34000,txt:'Studsar, tickar och poff: lockar överallt.'},
  {n:'Färgmolnet',m:'moln',typ:'moln',s:2,r:4.0,k:12,t:2.2,fram:2,kit:1,pris:52000,txt:'Ett litet moln som regnar färg. Det flyger dit du tittar.'},
  {n:'Klippkoptern',m:'kopter',typ:'kopter',s:1,r:4.2,k:20,t:.10,fram:1.6,aker:2.2,kit:.35,pris:80000,txt:'En helikopter med saxar som rotor. Flyg vart du vill!'},
  {n:'Stylingmaskinen',m:'maskin',typ:'aker',s:7,r:4.6,k:30,t:.10,fram:2.8,aker:2.0,kit:.3,pris:130000,txt:'Klipper, färgar och lockar samtidigt. Suger sig fast överallt.'}],
 UPP:{
  dricks:{n:'Mer dricks',txt:'Allt du gör ger 20 % mer.',p:140,x:1.95,max:12},
  stor:{n:'Större verktyg',txt:'Alla verktyg når 5 % längre och tar mer hår.',p:240,x:2.1,max:8},
  snabb:{n:'Snabba fingrar',txt:'Verktygen går 8 % fortare.',p:380,x:2.2,max:8},
  tank:{n:'Större fön på ryggen',txt:'Flyg längre på varje hopp.',p:200,x:2.2,max:6},
  skor:{n:'Snabbare skor',txt:'Spring fortare och hoppa högre.',p:180,x:2.3,max:6},
  te:{n:'Kamomillte',txt:'Hon blir 14 % mindre kittlig.',p:260,x:2.2,max:8},
  larling:{n:'Anställ en lärling',txt:'En tomte som klipper, färgar och lockar själv.',p:800,x:2.0,max:8},
  skola:{n:'Frisörskolan',txt:'Lärlingarna jobbar 22 % snabbare.',p:1500,x:2.0,max:8},
  regn:{n:'Regnbågsfärg',txt:'En ny färg: alla på en gång!',p:6000,x:1,max:1}},
 STN:[{n:'Kinden',x:20,z:14}],
 SAKER:[['spanne',0,'Ett hårspänne','Det satt där sedan skolfotot år 1204.'],['lappstift',3,'Ett läppstift','Färgen heter Vulkan nummer 5.'],['mobil',3,'En mobil','37 missade samtal från mamma.'],['parfym',4,'En parfymflaska','Doftar skog, hav och lite bensin.'],['nalle',4,'En nalle','Han heter Nisse och är 900 år.'],['flygplan',4,'Ett flygplan','Piloten sa att han svängde vänster vid örat.'],['ring',5,'En ring','Inte till henne. Inte än.'],['groda',5,'En groda med krona','Hon har redan pussat den. Det hände inget.'],['ros',5,'En ros','Det sitter en lapp: Förlåt, jag åt upp den förra.'],['brev',6,'Ett kärleksbrev','Från jätten. Han har stavat fel på hej.'],['tekopp',6,'En kopp te','Fortfarande varm. Hur?'],['badanka',3,'En badanka','Den har sett saker.']],
 FINN:[],
 SMS:[[.03,'Hej! Jag har klippt mig. Du kommer inte känna igen mig.'],[.14,'Får man ha mössa på dejt? Det drar lite.'],[.27,'Jag köpte en ros. Sen blev jag hungrig. Köper en ny.'],[.40,'Vad har man på sig när man är 40 meter lång?'],[.53,'Är framme nu. Jag är tre timmar tidig.'],[.66,'Kyparen frågar om jag får plats. Det får jag inte.'],[.79,'Jag har övat på att säga hej. Hje. Nej. Hej.'],[.92,'Jag ser dörren! Jag menar, jag HAR dörren. Den lossnade.']],
 KF:[[1,.31,.59],[.55,.30,.16],[.35,.28,.42],[1,.71,.18],[.13,.77,.78],[1,.31,.59],[.60,.34,.93]]};
