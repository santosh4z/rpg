const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
ctx.imageSmoothingEnabled = false;
const VW = 1200, VH = 900;
const world = { w: WorldGen.WORLD_TILES * TILE, h: WorldGen.WORLD_TILES * TILE };
const RUN_MULT = 1.4;
const player = { x: 0, y: 0, r: 30, speed: 7, dir: 'down', dist: 0, moving: false, health: 100, inventory: {} };
const camera = { x: 0, y: 0 };
const keys = { up:false,down:false,left:false,right:false,run:false };
const SPRITE_H = 120, STEP_DIST = 36, WALK = [0,1,2,1], DIR_ROW = {down:0,left:1,right:2,up:3}, IDLE_FRAME = 1;
const sprite = new Image(); let spriteReady = false;
sprite.onload = () => spriteReady = true; sprite.src = 'player.png';
let currentWorldId = null, paused = true, gameStarted = false, toast = {text:'',until:0};
const $ = id => document.getElementById(id);
const STORAGE_KEY = 'wideland_worlds_v1';

function getWorlds(){ try { const v=JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]'); return Array.isArray(v)?v:[]; } catch(e){ return []; } }
function putWorlds(list){ try { localStorage.setItem(STORAGE_KEY,JSON.stringify(list)); return true; } catch(e){ showToast('Storage full — could not save'); return false; } }
function snapshot(){ return {id:currentWorldId, name:WorldGen.activeWorld.name, seed:WorldGen.activeWorld.seed, createdAt:WorldGen.activeWorld.createdAt, lastPlayed:Date.now(), player:{x:player.x,y:player.y,health:player.health,inventory:player.inventory}, edits:WorldGen.exportEdits()}; }
function saveCurrent(){ if(!gameStarted||!WorldGen.activeWorld)return false; const list=getWorlds(), data=snapshot(); const i=list.findIndex(w=>w.id===currentWorldId); if(i>=0)list[i]=data;else list.push(data); return putWorlds(list); }
function enterWorld(data,isNew){
  currentWorldId=data.id; WorldGen.startWorld({name:data.name,seed:data.seed,createdAt:data.createdAt});
  if(isNew){ const spawn=WorldGen.findSpawn(); player.x=spawn.x;player.y=spawn.y;player.health=100;player.inventory={}; }
  else { player.x=data.player?.x??50050;player.y=data.player?.y??50050;player.health=data.player?.health??100;player.inventory=data.player?.inventory||{};WorldGen.importEdits(data.edits||[]); }
  camera.x=Math.max(0,Math.min(world.w-VW,player.x-VW/2));camera.y=Math.max(0,Math.min(world.h-VH,player.y-VH/2));
  WorldGen.preloadAround(player.x,player.y); gameStarted=true;paused=false;showGame();$('worldLabel').textContent=data.name+' · Seed '+data.seed; saveCurrent();
}
function randomSeed(){ if(window.crypto&&crypto.getRandomValues){const a=new Uint32Array(1);crypto.getRandomValues(a);return String(a[0]);}return String(Math.floor(Math.random()*4294967295)); }
function showScreen(id){ document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active')); if(id)$(id).classList.add('active'); }
function showGame(){showScreen(null);canvas.style.display='block';$('gameHud').style.display='flex';$('controls').style.display='flex';$('buttons').style.display='flex';}
function showMenu(){saveCurrent();paused=true;gameStarted=false;canvas.style.display='none';$('gameHud').style.display='none';$('controls').style.display='none';$('buttons').style.display='none';showScreen('mainMenu');refreshMenu();}
function refreshMenu(){ $('continueBtn').disabled=getWorlds().length===0; $('continueBtn').style.opacity=$('continueBtn').disabled?'.45':'1'; }
function openWorldList(){const list=getWorlds().sort((a,b)=>(b.lastPlayed||0)-(a.lastPlayed||0));const root=$('worldList');root.innerHTML='';if(!list.length){root.innerHTML='<div class="empty">No worlds yet. Create your first world!</div>';return;}list.forEach(w=>{const card=document.createElement('div');card.className='world-card';const meta=document.createElement('div');meta.className='world-meta';const title=document.createElement('strong');title.textContent=w.name;const small=document.createElement('small');small.textContent='Seed: '+w.seed+' · '+new Date(w.lastPlayed||w.createdAt||Date.now()).toLocaleDateString();meta.append(title,small);const play=document.createElement('button');play.textContent='PLAY';play.addEventListener('click',()=>enterWorld(w,false));const del=document.createElement('button');del.className='delete';del.textContent='×';del.setAttribute('aria-label','Delete '+w.name);del.addEventListener('click',()=>{if(confirm('Delete world “'+w.name+'”? This cannot be undone.')){putWorlds(getWorlds().filter(x=>x.id!==w.id));openWorldList();refreshMenu();}});card.append(meta,play,del);root.append(card);});}
$('newGameBtn').addEventListener('click',()=>{ $('worldName').value='';$('worldSeed').value=randomSeed();showScreen('createScreen');});
$('randomSeedBtn').addEventListener('click',()=>{$('worldSeed').value=randomSeed();});
$('createWorldBtn').addEventListener('click',()=>{const name=$('worldName').value.trim()||'Wilderness '+(getWorlds().length+1);const seed=$('worldSeed').value.trim()||randomSeed();const data={id:'world_'+Date.now()+'_'+Math.floor(Math.random()*1e6),name,seed,createdAt:Date.now(),lastPlayed:Date.now(),player:null,edits:[]};enterWorld(data,true);});
$('continueBtn').addEventListener('click',()=>{const list=getWorlds().sort((a,b)=>(b.lastPlayed||0)-(a.lastPlayed||0));if(list[0])enterWorld(list[0],false);});
$('worldsBtn').addEventListener('click',()=>{openWorldList();showScreen('worldsScreen');});
document.querySelectorAll('[data-back]').forEach(b=>b.addEventListener('click',()=>showScreen('mainMenu')));
$('pauseBtn').addEventListener('click',pauseGame);$('resumeBtn').addEventListener('click',()=>{paused=false;showScreen(null);});$('saveMenuBtn').addEventListener('click',showMenu);
function pauseGame(){if(!gameStarted)return;paused=true;saveCurrent();showScreen('pauseScreen');}
window.addEventListener('keydown',e=>{if(e.key==='Escape'){if(gameStarted){if(paused){paused=false;showScreen(null);}else pauseGame();}return;}if(keyMap[e.key]){keys[keyMap[e.key]]=true;e.preventDefault();}if(e.key==='x'||e.key==='Shift')keys.run=true;if((e.key==='z'||e.key==='Enter'||e.key===' ')&&!e.repeat){interact();e.preventDefault();}});
window.addEventListener('keyup',e=>{if(keyMap[e.key])keys[keyMap[e.key]]=false;if(e.key==='x'||e.key==='Shift')keys.run=false;});
const keyMap={ArrowUp:'up',w:'up',ArrowDown:'down',s:'down',ArrowLeft:'left',a:'left',ArrowRight:'right',d:'right'};
function bindButton(id,onDown,onUp){const b=$(id);if(!b)return;const down=e=>{e.preventDefault();onDown();};const up=e=>{e.preventDefault();if(onUp)onUp();};b.addEventListener('pointerdown',down);b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up);b.addEventListener('pointerleave',up);}
['up','down','left','right'].forEach(d=>bindButton(d,()=>keys[d]=true,()=>keys[d]=false));bindButton('btnB',()=>keys.run=true,()=>keys.run=false);bindButton('btnA',interact);
function tileChar(c,r){return WorldGen.getTileChar(c,r);}
function tileAt(c,r){return TILES[tileChar(c,r)]||TILES['X'];}
function blocked(x,y){const r=player.r,pts=[[x-r,y-r],[x+r,y-r],[x-r,y+r],[x+r,y+r]];return pts.some(([px,py])=>tileAt(Math.floor(px/TILE),Math.floor(py/TILE)).solid);}
function showToast(text){toast={text,until:performance.now()+1500};}
function interact(){if(!gameStarted||paused)return;const v={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]}[player.dir];const c=Math.floor((player.x+v[0]*(player.r+30))/TILE),r=Math.floor((player.y+v[1]*(player.r+30))/TILE);const tile=tileAt(c,r);showToast(tile.name||'');}
function drawToast(){if(performance.now()>toast.until||!toast.text)return;ctx.font='bold 30px sans-serif';const w=ctx.measureText(toast.text).width+42,x=(VW-w)/2,y=VH-110;ctx.fillStyle='#000b';ctx.beginPath();ctx.roundRect?ctx.roundRect(x,y,w,56,12):ctx.rect(x,y,w,56);ctx.fill();ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(toast.text,VW/2,y+28);ctx.textAlign='left';ctx.textBaseline='alphabetic';}
function drawPlayer(){const px=player.x-camera.x,py=player.y-camera.y;if(!spriteReady){ctx.fillStyle='#d94b40';ctx.beginPath();ctx.arc(px,py,player.r,0,Math.PI*2);ctx.fill();return;}const fw=sprite.width/3,fh=sprite.height/4,scale=SPRITE_H/fh,dw=fw*scale;const col=player.moving?WALK[Math.floor(player.dist/STEP_DIST)%WALK.length]:IDLE_FRAME,row=DIR_ROW[player.dir];ctx.imageSmoothingEnabled=true;ctx.drawImage(sprite,col*fw,row*fh,fw,fh,Math.round(px-dw/2),Math.round(py+player.r-SPRITE_H),Math.round(dw),SPRITE_H);ctx.imageSmoothingEnabled=false;}
function update(){if(!gameStarted||paused)return;const sp=player.speed*(keys.run?RUN_MULT:1);let dx=(keys.right?sp:0)-(keys.left?sp:0),dy=(keys.down?sp:0)-(keys.up?sp:0);if(dx&&dy){dx*=.7071;dy*=.7071;}const ox=player.x,oy=player.y;if(!blocked(player.x+dx,player.y))player.x+=dx;if(!blocked(player.x,player.y+dy))player.y+=dy;if(dx)player.dir=dx<0?'left':'right';else if(dy)player.dir=dy<0?'up':'down';const moved=Math.hypot(player.x-ox,player.y-oy);player.moving=moved>0;if(moved)player.dist+=moved;else player.dist=0;player.x=Math.max(player.r,Math.min(world.w-player.r,player.x));player.y=Math.max(player.r,Math.min(world.h-player.r,player.y));camera.x=Math.max(0,Math.min(world.w-VW,player.x-VW/2));camera.y=Math.max(0,Math.min(world.h-VH,player.y-VH/2));WorldGen.preloadAround(player.x,player.y);}
function draw(t){if(!gameStarted)return;ctx.fillStyle='#172b20';ctx.fillRect(0,0,VW,VH);const c0=Math.floor(camera.x/TILE)-1,c1=Math.ceil((camera.x+VW)/TILE)+1,r0=Math.floor(camera.y/TILE)-1,r1=Math.ceil((camera.y+VH)/TILE)+1;const objects=[];for(let r=r0;r<r1;r++){for(let c=c0;c<c1;c++){const tile=tileAt(c,r),x=Math.round(c*TILE-camera.x),y=Math.round(r*TILE-camera.y);drawGround(ctx,tile,x,y,TILE,c,r);if(tile.sprite)objects.push({y:objectBaseY(r),x:c,tile,c,r});}}
objects.push({y:player.y+player.r,x:player.x/TILE,player:true});objects.sort((a,b)=>(a.y-b.y)||(a.x-b.x));for(const o of objects){if(o.player)drawPlayer();else drawObject(ctx,o.tile,o.c,o.r,camera.x,camera.y);}drawToast();}
let lastAutosave=0;function loop(t){if(gameStarted&&!paused){update();draw(t||0);if(t-lastAutosave>15000){saveCurrent();lastAutosave=t;}}requestAnimationFrame(loop);}requestAnimationFrame(loop);
window.addEventListener('pagehide',saveCurrent);document.addEventListener('visibilitychange',()=>{if(document.hidden)saveCurrent();});
refreshMenu();showScreen('mainMenu');
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
