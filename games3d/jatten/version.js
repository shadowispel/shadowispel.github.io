// Vilken version man har, och en avisering när en nyare ligger ute på Spelhallen.
// Numret står på två ställen som ska vara lika: ?v= i index.html och nr i version.json. Höj båda vid varje publicering.
'use strict';
{const VER=+new URL(document.currentScript.src).searchParams.get('v')||0,SS='jatten:laddatOmFor',rutor=[...document.querySelectorAll('.ver')];let ny=0,vag=false,nytt='',senast=-1e9,sagt=0,vill=0;
try{vill=+sessionStorage.getItem(SS)||0;if(vill&&VER>=vill)sessionStorage.removeItem(SS)}catch(e){}
for(const r of rutor){r.innerHTML='<b></b><span></span><button class="uppd" hidden></button>';r.lastChild.onclick=laddaOm}
function visaVer(kollad){for(const r of rutor){r.children[0].textContent='Version '+VER+(kollad&&!ny?' ✓ Du har den senaste':'');r.children[1].textContent=ny?(vag?`Version ${ny} är på väg. Prova igen om en minut.`:`Version ${ny} finns nu!`):nytt?'Nytt: '+nytt:'';const b=r.children[2];b.hidden=!ny;if(!b.disabled)b.textContent=vag?'Prova igen':'Uppdatera nu'}
 if(ny&&!vag&&lage==='spel'&&sagt!==ny){sagt=ny;stort('Ny version finns!','Pausa spelet för att uppdatera.',7)}}
async function kolla(){senast=performance.now();try{const r=await fetch('version.json?t='+Date.now(),{cache:'no-store'});if(!r.ok)return;const j=await r.json();if(j.nr>VER){ny=j.nr;vag=vill>=ny}else{ny=0;if(j.nr===VER)nytt=j.nytt||''}visaVer(true)}catch(e){/* utan nät: säg inget */}}
// hämtar sidan på nytt förbi webbläsarens minne och laddar sedan om
async function laddaOm(e){const b=e.currentTarget;b.disabled=true;b.textContent='Uppdaterar …';spara();try{sessionStorage.setItem(SS,ny)}catch(e){}try{await Promise.race([fetch(location.href.split('#')[0],{cache:'reload'}).then(r=>r.text()),new Promise(r=>setTimeout(r,5000))])}catch(e){}location.reload()}
visaVer(false);if(location.protocol.startsWith('http')){kolla();setInterval(kolla,60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden&&performance.now()-senast>10000)kolla()})}}
