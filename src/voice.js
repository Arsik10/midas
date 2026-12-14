/* The four voices. They are characters of our own, made from the voices a device has (or Gemini's, or the person's own choice from ElevenLabs) plus sound effects:
   nobody's real voice is copied. Shared by the app and the website.
   dev: pitch and speed for a browser's or phone's voice. pc: the same for Windows, Mac and Linux voices, which go through fx.
   gem: a Gemini voice and how it should act. neu: one of the app's own ten voices and its speed. cl: a voice on claude.ai and its speed.
   act: how an ElevenLabs voice should play the part. like: which of the account's voices suits it, if the person doesn't choose. */
const VOICES={
 butler:{male:true,dev:[.88,.96],pc:[.9,.98],fx:'room',gem:['Charon','calm, dry, quietly amused and impeccably polite, like an old family butler'],neu:['M2',1],cl:['rounded',.95],act:'calm, dry, impeccably polite, faintly amused',like:[/british|english accent/,/calm|formal|classy|wise|mature|narrat|storytell|warm|sophisticated/,/old|middle/]},
 overlord:{male:true,dev:[.4,.84],pc:[.72,1.16],fx:'metal',shift:.86,gem:['Algenib','slow, low and quietly menacing, with amused contempt, like an all-powerful machine'],gshift:.92,neu:['M5',.96],cl:['glassy',.8],act:'low, slow, quietly menacing, amused contempt',like:[/deep|low|gravel|villain|menac|dark|sinister/,/intense|husky|robot|character|serious|commanding|powerful/,/old|middle/]},
 buddy:{male:true,dev:[1,1.12],pc:[1.04,1.12],gem:['Zubenelgenubi','casual and quick, joking around with a close friend'],neu:['M3',1.1],cl:['buttery',1.1],act:'casual, quick, joking with a close friend',like:[/casual|conversational|chill|relaxed/,/young/,/friendly|energetic|social/]},
 bestie:{male:false,dev:[1.06,1.06],pc:[1.04,1.06],gem:['Aoede','playful and a little sarcastic, talking to a close friend'],neu:['F4',1.04],cl:['airy',1.05],act:'playful, a little sarcastic, talking to a close friend',like:[/casual|conversational|playful|sassy/,/young/,/confident|expressive|social/]}};
const speechLang=s=>/[а-яё]/i.test(s)?'ru':'en';
// Takes out what only makes sense on screen.
const forSpeech=s=>{const r=speechLang(s)==='ru';return String(s).replace(/[*_#`>«»“”"]/g,'').replace(/(\d\d:\d\d)\s*[–-]\s*(\d\d:\d\d)/g,r?'с $1 до $2,':'$1 to $2,').replace(/^\s*-\s+/gm,'').replace(/([^.!?:,\s])\s*\n+/g,'$1.\n').replace(/\s+/g,' ').trim().slice(0,1900)};
const MAN=/\b(david|mark|george|ryan|guy|brian|andrew|christopher|eric|roger|steffan|thomas|daniel|alex|fred|oliver|arthur|james|tom|aaron|evan|nathan|pavel|dmitry|yuri|maxim)\b|павел|дмитрий|юрий|максим|\bmale\b|-x-(rud|ruf|gbb|gbd|rjs|iol|iom|tpd)\b/i,
 WOMAN=/\b(zira|jenny|aria|michelle|ana|emma|ava|hazel|susan|libby|sonia|maisie|samantha|karen|moira|tessa|serena|kate|victoria|irina|svetlana|dariya|milena|katya)\b|ирина|светлана|милена|\bfemale\b|google (us english|русский)/i;
/* The best of a browser's voices: right language, then man or woman, then a natural-sounding one. With local, only voices that work
   on the device itself, because the others send the text to their maker. */
function pickVoice(list,lang,name,local){const v=VOICES[name]||VOICES.butler,want=lang==='ru'?'ru-RU':name==='butler'?'en-GB':'en-US';
 const score=x=>{const m=MAN.test(x.name),w=WOMAN.test(x.name);return((v.male?m&&!w:w)?8:m||w?0:3)+(x.lang.replace('_','-')===want?3:0)+(/natural|neural|premium|enhanced|siri/i.test(x.name)?4:0)+(/google/i.test(x.name)?1:0)};
 return list.filter(x=>x.lang.slice(0,2).toLowerCase()===lang&&(!local||x.localService)).sort((a,b)=>score(b)-score(a))[0]||null}

// The same for an ElevenLabs account. A cloned voice is only ever used when the person picks it.
function pickXi(list,name){const v=VOICES[name]||VOICES.butler,score=x=>{const s=(x.about+' '+x.name).toLowerCase(),w=/\bfemale|\bwoman/.test(s),m=!w&&/\bmale|\bman\b/.test(s);return((v.male?m:w)?20:m||w?0:6)+v.like.reduce((n,r,i)=>n+(r.test(s)?6-2*i:0),0)-(x.cloned?50:0)};
 return list.slice().sort((a,b)=>score(b)-score(a))[0]||null}

/* ---------- sound effects ---------- */
function echo(ctx,sec,dark){const n=Math.ceil(ctx.sampleRate*sec),b=ctx.createBuffer(2,n,ctx.sampleRate);for(let c=0;c<2;c++){const d=b.getChannelData(c);let y=0;for(let i=0;i<n;i++){y+=((Math.random()*2-1)-y)*dark;d[i]=y*Math.pow(1-i/n,3)}}const k=ctx.createConvolver();k.buffer=b;return k}
/* Wires a voice through its effects and returns what to start: {src, length in seconds}. Works on a live or an offline context.
   wet: how strong the effects are, from 0 to 1. A voice that is already good needs less. */
function voiceSound(ctx,buf,name,shift=1,wet=1){const v=VOICES[name]||VOICES.butler,src=ctx.createBufferSource();src.buffer=buf;src.playbackRate.value=shift;
 const G=g=>{const n=ctx.createGain();n.gain.value=g;return n},F=(type,f,gain=0,q=.8)=>{const n=ctx.createBiquadFilter();n.type=type;n.frequency.value=f;n.gain.value=gain;n.Q.value=q;return n};
 let sum=0,top=1e-4;const d=buf.getChannelData(0);for(let i=0;i<d.length;i+=4){sum+=d[i]*d[i];top=Math.max(top,Math.abs(d[i]))}const level=G(Math.min(.12/Math.max(1e-4,Math.sqrt(sum/(d.length/4))),.9/top,6));
 const end=ctx.createDynamicsCompressor();end.threshold.value=-14;end.ratio.value=5;end.attack.value=.004;end.release.value=.16;end.connect(ctx.destination);src.connect(level);let tail=.05;
 if(v.fx==='metal'){tail=1.2;const mix=G(1),hp=F('highpass',40);level.connect(hp);hp.connect(G(.75)).connect(mix);
  const ring=G(0),osc=ctx.createOscillator();osc.frequency.value=47;osc.connect(G(.2*wet)).connect(ring.gain);osc.start();hp.connect(ring).connect(mix); // a low buzz, the machine in the voice
  const pipe=ctx.createDelay(.1),back=G(.35);pipe.delayTime.value=.0087;hp.connect(pipe);pipe.connect(back).connect(pipe);pipe.connect(G(.14*wet)).connect(mix); // a metal tube
  const twin=ctx.createDelay(.1),lfo=ctx.createOscillator();twin.delayTime.value=.021;lfo.frequency.value=.35;lfo.connect(G(.0028)).connect(twin.delayTime);lfo.start();hp.connect(twin).connect(G(.18*wet)).connect(mix); // a second voice close behind
  const grit=ctx.createWaveShaper(),c=new Float32Array(1025);for(let i=0;i<1025;i++){const x=i/512-1;const k=.4+1.1*wet;c[i]=Math.tanh(k*x)/Math.tanh(k)}grit.curve=c;
  const body=F('lowshelf',170,6*wet),bite=F('peaking',2500,3.5*wet);mix.connect(body).connect(bite).connect(grit);const down=G(.62);down.connect(end);grit.connect(down);grit.connect(echo(ctx,1.6,.22)).connect(G(.2*wet)).connect(down)}
 else if(v.fx==='room'){tail=.4;const hp=F('highpass',75),air=F('peaking',3400,3*wet);level.connect(hp).connect(air);air.connect(G(.95)).connect(end);air.connect(echo(ctx,.45,.5)).connect(G(.22*wet)).connect(end)}
 else level.connect(end);
 return{src,length:buf.duration/shift+tail}}
