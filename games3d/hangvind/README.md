# Hängvind

Ett VR-klätterspel för webbläsaren (WebXR + three.js, ingen byggprocess). Du slår och drar dig uppåt med armarna genom sju zoner, från Skrotgården upp till Omloppsskrot på 1600 m.

## Köra på skrivbordet
```
python3 -m http.server 8080
```
Öppna http://localhost:8080 och välj **Skrivbordsläge**.

Kontroller:
- **Håll vänster/höger musknapp**: sträck ut handen och greppa.
- **Dra musen** medan du håller: dra dig själv.
- **Släpp i farten**: kasta dig iväg.
- **WASD**: gå. **Mellanslag**: hoppa.
- **R**: tillbaka till senaste checkpoint.
- **Esc**: meny.
- Debug: **F** slår på flygläge (ger inga rekord), **1–7** hoppar till en zon.

## Köra på Meta Quest (USB, utan certifikat)
1. Slå på utvecklarläge på Questen och anslut den med USB. Godkänn USB-felsökning i headsetet.
2. Starta servern i den här mappen: `python3 -m http.server 8080`
3. Koppla porten (kräver `adb`, till exempel från Android Platform Tools):
   ```
   adb reverse tcp:8080 tcp:8080
   ```
4. Öppna **http://localhost:8080** i Quest-webbläsaren och tryck **Starta i VR**. localhost räknas som säker kontext, så WebXR fungerar utan HTTPS.

Questen behöver internet för three.js (CDN).

## Spelet
- **Rörelse**: rör ytor med händerna och dra för att förflytta dig. Hastigheten från handen följer med när du släpper.
- **Grepp**: grip eller trigger nära en kant, ett rör, en planka eller en reling gör att du hänger kvar.
- **Väggar** utan grepp: man glider sakta ner.
- **Snap-turn**: 30° med höger joystick.
- **B/Y** (håll in): respawn.
- **Vinjett** vid hög fart kan stängas av i menyn.
- **Checkpoints**: en lysande markör per zon, sparas i localStorage. Faller du mer än 15 m under den kommer du tillbaka dit.
- **Hardcore** (menyn): inga checkpoints. Faller du landar du på marken och tiden nollställs.

## Filer
- `index.html`: meny och importmap.
- `main.js`: loop, input, HUD (vänster handled), checkpoints/hardcore, ljud.
- `locomotion.js`: arm-locomotion, sfär-mot-OBB-kollision.
- `level.js`: seedad bana, zoner, instancing.
- `assets.js`: manifest, laddare, procedurella reserver.
