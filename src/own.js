/* Midas's own microphone and voices, in the desktop app. The work happens in desktop/engine.js; this is the page's side of it:
   getting the two models, recording until the person goes quiet, and speaking sentence by sentence. */
const OWN={can:false,voices:false,ears:false,size:{voices:0,ears:0},get:'',pct:0};
const ownOn=k=>!!(DK&&DK.models&&OWN.can&&OWN[k]);

/* The recognizer writes everything in small letters and numbers as words: "в восемнадцать тридцать". This makes it "В 18:30". */
const W1={'ноль':0,'один':1,'одна':1,'одну':1,'одно':1,'два':2,'две':2,'три':3,'четыре':4,'пять':5,'шесть':6,'семь':7,'восемь':8,'девять':9,'десять':10,'одиннадцать':11,'двенадцать':12,'тринадцать':13,'четырнадцать':14,'пятнадцать':15,'шестнадцать':16,'семнадцать':17,'восемнадцать':18,'девятнадцать':19,'двух':2,'трех':3,'четырех':4,'пяти':5,'шести':6,'семи':7,'восьми':8,'девяти':9,'десяти':10,'одиннадцати':11,'двенадцати':12,'тринадцати':13,'четырнадцати':14,'пятнадцати':15,'шестнадцати':16,'семнадцати':17,'восемнадцати':18,'девятнадцати':19,
 zero:0,oh:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19},
 W10={'двадцать':20,'тридцать':30,'сорок':40,'пятьдесят':50,'шестьдесят':60,'семьдесят':70,'восемьдесят':80,'девяносто':90,'двадцати':20,'тридцати':30,'пятидесяти':50,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90},
 W100={'сто':100,'двести':200,'триста':300,'четыреста':400,'пятьсот':500,'шестьсот':600,'семьсот':700,'восемьсот':800,'девятьсот':900},
 WDATE={'первого':1,'второго':2,'третьего':3,'четвертого':4,'пятого':5,'шестого':6,'седьмого':7,'восьмого':8,'девятого':9,'десятого':10,'одиннадцатого':11,'двенадцатого':12,'тринадцатого':13,'четырнадцатого':14,'пятнадцатого':15,'шестнадцатого':16,'семнадцатого':17,'восемнадцатого':18,'девятнадцатого':19,'двадцатого':20,'тридцатого':30,
 first:1,second:2,third:3,fourth:4,fifth:5,sixth:6,seventh:7,eighth:8,ninth:9,tenth:10,eleventh:11,twelfth:12,thirteenth:13,fourteenth:14,fifteenth:15,sixteenth:16,seventeenth:17,eighteenth:18,nineteenth:19,twentieth:20,thirtieth:30};
const MONTHWORD=new RegExp('^(?:of )?(?:'+MONTH.join('|')+')$','iu');
function written(s){const w=s.trim().split(/\s+/).filter(Boolean),o=[];
 for(let i=0;i<w.length;i++){let n=null,k=i;const key=j=>(w[j]||'').replace(/ё/g,'е');
  if(W100[key(k)]!=null){n=W100[key(k)];k++}
  if(W10[key(k)]!=null){n=(n||0)+W10[key(k)];k++;const one=W1[key(k)];if(one>0&&one<10){n+=one;k++}}
  else if(W1[key(k)]!=null&&(n!=null||W1[key(k)]!==1)&&key(k)!=='oh'){n=(n||0)+W1[key(k)];k++}
  const d=WDATE[key(k)];if(d&&(n==null||(n%10===0&&n<40&&d<10))&&(MONTHWORD.test(key(k+1))||(key(k+1)==='of'&&MONTHWORD.test(key(k+2)))||MONTHWORD.test(key(i-1)))){n=(n||0)+d;k++}
  if(n!=null){o.push(String(n));i=k-1}else o.push(w[i])}
 let r=o.join(' ').replace(/(?<![\p{L}\d])([ap]) m(?![\p{L}\d])/giu,'$1m');
 r=r.replace(/(?<![\p{L}\d])(в|к|до|с|на|at|by|from|to|until) (\d{1,2}) (?:(?:0|oh) (\d)|([0-5]\d))(?!\d| ?(?:мин|дн|час|раз|шт|min|day|hour|%))/giu,(m,p,h,a,b)=>+h<24?`${p} ${h}:${b||'0'+a}`:m);
 return r?r[0].toUpperCase()+r.slice(1):''}

/* ---------- getting the models ---------- */
async function ownLook(){if(!DK||!DK.models)return;DK.onModel(n=>{if(n!==OWN.pct){OWN.pct=n;ownDraw()}});try{Object.assign(OWN,await DK.models())}catch{}composers();drawSettings()}
const mb=n=>Math.round(n/1e6);
function ownDraw(){const p=$('#askP');if(p&&OWN.get)p.textContent=t('ownLoad',{n:OWN.pct});for(const b of $$('[data-own]'))if(b.dataset.own===OWN.get){b.textContent=t('ownLoad',{n:OWN.pct});b.disabled=true}}
async function ownGet(kind){if(OWN.get){toast(t('ownBusy'));return}OWN.get=kind;OWN.pct=0;ownDraw();
 try{await DK.getModel(kind);OWN[kind]=true;OWN.get='';if($('#ask').open)$('#ask').close();if(kind==='voices'){cfg.vsrc='';saveCfg();drawSettings();speak(line('voice'))}else{toast(t('earsReady'));drawSettings()}composers()}
 catch(e){OWN.get='';if($('#ask').open)$('#ask').close();toast(t('ownErr',{x:why(e)}));drawSettings()}}
// A small window that asks before a big download.
function ownAsk(kind){const d=$('#ask');if(d.open)return;d.innerHTML=head('akT',t(kind==='ears'?'earsH':'voicesH'))+`<div class="db"><p>${esc(t(kind==='ears'?'earsT':'voicesT',{n:mb(OWN.size[kind])}))}</p><p class="mute" id="askP"></p></div><div class="df"><span class="sp"></span><button class="btn" data-close>${esc(t('later'))}</button><button class="btn pri" data-own="${kind}">${esc(t('ownGet'))}</button></div>`;d.showModal();ownDraw()}

/* ---------- listening ---------- */
async function listenOwn(){if(!OWN.ears){ownAsk('ears');return}const b=box();let tracks,ctx;
 try{if(DK.allowMic&&!(await DK.allowMic()))throw 0;tracks=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}})}catch{toast(t('micDenied'));return}
 const bits=[];let total=0,part=[],had=0,loud=0,floor=.004,from=-1,last=0,done=false,asking=false;const began=Date.now();
 const sofar=()=>{const a=Math.max(0,from<0?0:from-6400),x=new Float32Array(total-a);let at=0;for(const c of bits){if(at+c.length>a)x.set(at<a?c.subarray(a-at):c,Math.max(0,at-a));at+=c.length}return x};
 const end=async()=>{if(done)return;done=true;clearInterval(tick);tracks.getTracks().forEach(x=>x.stop());ctx.close().catch(()=>{});Orb.level=0;if(from<0){setLive(null);toast(t('micNothing'));return}
  orb('think');try{const r=await DK.engine({job:'hear',sound:sofar()});const s=written(r.text);setLive(null);if(s)heard(s);else toast(t('micErr'))}catch(e){setLive(null);toast(t('err',{x:why(e)}))}};
 ctx=new AudioContext({sampleRate:16000});await ctx.audioWorklet.addModule('mic.js');const node=new AudioWorkletNode(ctx,'mic',{numberOfOutputs:0});ctx.createMediaStreamSource(tracks).connect(node);
 DK.engine({job:'warm-ears'}).catch(()=>{});setLive({stop(){end()}});chime();
 // Loud enough for a moment means the person has started; quiet for a second after that means they're done.
 node.port.onmessage=({data:c})=>{if(done)return;bits.push(c);total+=c.length;part.push(c);had+=c.length;if(had<512)return;let s=0;for(const p of part)for(const x of p)s+=x*x;const level=Math.sqrt(s/had);part=[];had=0;
  Orb.level=Math.min(.16,level*1.6);if(Date.now()-began<350)return;const voice=level>Math.max(.006,floor*2.8);if(!voice)floor=floor*.95+level*.05;
  if(voice){last=Date.now();if(++loud===4&&from<0)from=Math.max(0,total-4*512)}else if(from<0)loud=0;
  if(from>=0?Date.now()-last>1100:Date.now()-began>8000)end();else if(Date.now()-began>45000)end()};
 const tick=setInterval(async()=>{if(done||asking||from<0)return;asking=true;try{const r=await DK.engine({job:'hear',sound:sofar()});if(!done&&b&&r.text)b.value=written(r.text)}catch{}asking=false},700)}

/* ---------- speaking ---------- */
// Cuts a text into pieces of a comfortable length. The first is short, so the voice starts sooner.
function pieces(s){const out=[];for(const p of s.match(/[^.!?…]+[.!?…]*\s*/g)||[s]){const max=out.length>1?170:70;if(out.length&&(out[out.length-1]+p).length<=max)out[out.length-1]+=p;else out.push(p)}return out.map(x=>x.trim()).filter(Boolean)}
async function ownSay(s,lang,name,me){const ctx=await soundOn(),v=VOICES[name],voice=cfg.neu[name]||v.neu[0],shift=v.fx==='metal'?.95:1;let at=0,end=0;playing=[];
 for(const p of pieces(s)){const r=await DK.engine({job:'say',text:p,lang,voice,speed:v.neu[1]});if(me!==talk)return;
  const b=ctx.createBuffer(1,r.sound.length,r.rate);b.copyToChannel(r.sound,0);const x=voiceSound(ctx,b,name,shift,.5),when=Math.max(ctx.currentTime+.04,at);x.src.start(when);playing.push(x.src);at=when+b.duration/shift+.12;end=when+x.length;if(playing.length===1)spoke(true)}
 await nap(Math.max(0,end-ctx.currentTime)*1000);if(me===talk){playing=null;spoke(false)}}
