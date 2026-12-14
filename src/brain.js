/* The built-in chat. No AI and no internet: it reads plain English and Russian about plans and acts on it.
   read(text) works out what was meant and touches nothing; think(text) does it and answers. */
const WB='(?<![\\p{L}\\d])',WE='(?![\\p{L}\\d])';
const rx=s=>new RegExp(WB+'(?:'+s+')'+WE,'iu');
const NUMS={one:1,a:1,an:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,fifteen:15,twenty:20,thirty:30,forty:40,fifty:50,
 'один':1,'одну':1,'час':1,'два':2,'две':2,'три':3,'четыре':4,'пять':5,'шесть':6,'семь':7,'восемь':8,'девять':9,'десять':10,'одиннадцать':11,'двенадцать':12,'пятнадцать':15,'двадцать':20,'тридцать':30,'сорок':40,'пятьдесят':50};
const N='\\d{1,3}|'+Object.keys(NUMS).sort((a,b)=>b.length-a.length).join('|');
const num=s=>/^\d+$/.test(s)?+s:NUMS[String(s).toLowerCase()];
const WDAY=[['sunday','sun','воскресень[ея]','вс'],['monday','mon','понедельника?','пн'],['tuesday','tue','вторника?','вт'],['wednesday','wed','сред[ауы]','ср'],['thursday','thu','четверга?','чт'],['friday','fri','пятниц[ауы]','пт'],['saturday','sat','суббот[ауы]','сб']];
const MONTH=['jan(?:uary)?|январ[ья]','feb(?:ruary)?|феврал[ья]','mar(?:ch)?|марта?','apr(?:il)?|апрел[ья]','may|ма[яй]','june?|июн[ья]','july?|июл[ья]','aug(?:ust)?|августа?','sept?(?:ember)?|сентябр[ья]','oct(?:ober)?|октябр[ья]','nov(?:ember)?|ноябр[ья]','dec(?:ember)?|декабр[ья]'];
const HALF=['первого','второго','третьего','четв[её]ртого','пятого','шестого','седьмого','восьмого','девятого','десятого','одиннадцатого','двенадцатого'];
const CLOCK='\\d{1,2}(?:[:.]\\d\\d)?(?:\\s*(?:am|pm|a\\.m\\.|p\\.m\\.))?|'+N;

/* Takes the date and time out of a sentence and returns what is left. */
function pullWhen(src){let s=' '+src+' ',date='',time='',end='',part='',exact=false;const now=new Date(),td=ymd(now);
 const cut=(re,f)=>{const m=re.exec(s);if(!m||f(m)===false)return false;s=s.slice(0,m.index)+' '+s.slice(m.index+m[0].length);return true};
 const clock=(h,mi,half,p)=>{h=+h;mi=+mi||0;if(!(h<=24&&mi<60))return null;if(h===24)h=0;
  if(/p|веч|дня/i.test(half||'')&&h<12)h+=12;else if(/a|утр|ноч/i.test(half||'')){if(h===12)h=0}
  else if(h>0&&h<12){if(p==='pm'||(p!=='am'&&h<8))h+=12}
  return pad(h)+':'+pad(mi)};
 const word=w=>{const m=/^(\d{1,2})(?:[:.](\d\d))?\s*([ap])?/i.exec(w);return m?clock(m[1],m[2],m[3],part):num(w)<=24?clock(num(w),0,'',part):null};
 // Relative: "in 20 minutes", "через полчаса"
 const after=(n,u)=>{if(!n)return false;if(/^(min|мин)/i.test(u)||/^(h|час)/i.test(u)){const d=new Date(+now+n*(/^(min|мин)/i.test(u)?MIN:HOUR));date=ymd(d);time=hm(d);exact=true}else if(/^(w|нед)/i.test(u))date=addDays(td,7*n);else if(/^(mon|мес)/i.test(u)){const d=pD(td);d.setMonth(d.getMonth()+n);date=ymd(d)}else date=addDays(td,n)};
 cut(rx('in half an hour|через полчаса|через пол часа'),()=>after(30,'min'))||cut(rx('in an hour and a half|через полтора часа'),()=>after(90,'min'))
 ||cut(rx(`in (?:about )?(?:(a couple of|a few)|(${N})) ?(minutes?|mins?|hours?|hrs?|days?|weeks?|months?)`),m=>after(m[1]?(/few/i.test(m[1])?3:2):num(m[2]),m[3]))
 ||cut(rx(`через (?:(${N}|пару) )?(минут[уы]?|мин|часа|часов|час|дня|дней|день|недел[юиь]|недель|месяца|месяцев|месяц)`),m=>after(m[1]?(m[1].toLowerCase()==='пару'?2:num(m[1])):1,m[2]));
 // Part of the day. It also settles whether "at 8" is morning or evening.
 let soft='';
 if(cut(rx('tonight'),()=>{date=date||td;part='pm';soft='20:00'})){}
 else if(cut(rx('(?:in the |this )?(?:evening|afternoon)|вечером|дн[её]м|после обеда'),m=>{part='pm';soft=/even|веч/i.test(m[0])?'19:00':'14:00'})){}
 else if(cut(rx('(?:in the |this )?morning|утром|с утра'),()=>{part='am';soft='09:00'})){}
 // Day
 if(!date){cut(rx('(?:on )?(?:the )?day after tomorrow|(?:на )?послезавтра'),()=>{date=addDays(td,2)})||cut(rx('tomorrow|tmrw|tmr|(?:на )?завтра'),()=>{date=addDays(td,1)})||cut(rx('today|(?:на )?сегодня'),()=>{date=td})
  ||cut(rx('(?:on |for |by |до |на |к )?(\\d{4})-(\\d\\d)-(\\d\\d)'),m=>{date=`${m[1]}-${m[2]}-${m[3]}`})
  ||MONTH.some((mo,i)=>cut(rx(`(?:on |by |for |на |к |до )?(?:the )?(\\d{1,2})(?:st|nd|rd|th|-?го|-?е)? (?:of )?(?:${mo})`),m=>setDM(+m[1],i+1))||cut(rx(`(?:on |by |for )?(?:${mo}) (?:the )?(\\d{1,2})(?:st|nd|rd|th)?`),m=>setDM(+m[1],i+1)))
  ||cut(new RegExp('(?<![\\d:.])(?:(?:on|by|for|на|к|до|в) )?(\\d{1,2})[./](\\d{1,2})(?:[./]\\d{2,4})?(?![\\d:.])','iu'),m=>+m[2]>=1&&+m[2]<=12&&+m[1]>=1&&+m[1]<=31?setDM(+m[1],+m[2]):false)
  ||WDAY.some((w,i)=>cut(rx(`(?:(?:on |by |for )?(?:next |this |coming )?(?:${w[0]}|${w[1]}))|(?:(?:во?|на|к|до) )?(?:следующ\\p{L}+ |эт\\p{L}+ )?${w[2]}|(?:в|на) ${w[3]}`),()=>{date=addDays(td,((i-now.getDay()+7)%7)||7)}))}
 function setDM(d,m){let y=now.getFullYear();if(new Date(y,m-1,d).getDate()!==d)return false;const r=`${y}-${pad(m)}-${pad(d)}`;date=r<td?`${y+1}-${pad(m)}-${pad(d)}`:r}
 // Time
 if(!time){
  cut(new RegExp(WB+`(?:(?:from|со?) )?(\\d{1,2}[:.]\\d\\d)\\s*[-–—]\\s*(\\d{1,2}[:.]\\d\\d)`+WE,'iu'),m=>{time=word(m[1]);end=word(m[2])})
  ||cut(rx(`(?:from|со?) (${CLOCK}) (?:to|till|until|до) (${CLOCK})`),m=>{time=word(m[1]);end=word(m[2]);return!!(time&&end)})
  ||cut(rx('(?:at )?(?:noon|midday)|в полдень'),()=>{time='12:00'})||cut(rx('at midnight|в полночь'),()=>{time='00:00'})
  ||HALF.some((h,i)=>cut(rx(`(?:в |к )?пол ?${h}`),()=>{time=clock(i||12,30,'',part)})||cut(rx(`в половине ${h}`),()=>{time=clock(i||12,30,'',part)}))
  ||cut(rx(`(?:at |by )?half past (${N})`),m=>{time=clock(num(m[1]),30,'',part)})
  ||cut(new RegExp(WB+'(?:(?:at|by|в|к|до|на) )?(\\d{1,2}):(\\d\\d)\\s*(am|pm|утра|дня|вечера|ночи)?'+WE,'iu'),m=>{time=clock(m[1],m[2],m[3],m[3]?'':part==='pm'?'pm':'am');return!!time})
  ||cut(rx(`(?:at |by )?(${N}) ?(am|pm|a\\.m\\.|p\\.m\\.)`),m=>{time=clock(num(m[1]),0,m[2]);return!!time})
  ||cut(new RegExp(WB+`(?:at|by) (${N})(?: o.?clock)?`+WE+'(?!\\s*(?:minutes?|%|percent))','iu'),m=>{time=clock(num(m[1]),0,'',part);return!!time})
  ||cut(new RegExp(WB+`(?:в|к|на) (${N})(?: час(?:ов|а)?)?(?: (утра|дня|вечера|ночи))?`+WE+'(?!\\s*(?:раза?|штук|человек\\p{L}*|дн\\p{L}+|минут\\p{L}*|процент\\p{L}*|%))','iu'),m=>{time=clock(num(m[1]),0,m[2],part);return!!time})}
 if(!time&&soft)time=soft;
 if(time&&!exact&&(!date||date===td)&&at(td,time)<=+now){const[h,m]=time.split(':');if(+h<12&&!part&&at(td,pad(+h+12)+':'+m)>+now)time=pad(+h+12)+':'+m;else if(!date)date=addDays(td,1)}
 if(time&&!date)date=td;if(end&&time&&end<=time)end='';
 return{date,time,end,rest:tidy(s)}}
function tidy(s){s=s.replace(/\s+/g,' ').replace(/\s+([,.!?:;])/g,'$1').trim();let p;do{p=s;s=s.replace(/^[\s,.:;!?–—-]+|[\s,.:;!–—-]+$/g,'').replace(/(?:^|\s)(?:at|on|by|in|for|from|and|the|в|во|на|к|до|с|и)$/iu,'').replace(/^(?:to|that|about|and|for|о|об|про|что|чтобы|чтоб|и|мне|а)\s+(?=\S)/iu,'')}while(p!==s);return s?s[0].toUpperCase()+s.slice(1):''}

const EVENTISH=rx('meeting|appointment|dentist|doctor|lesson|lecture|exam|interview|flight|party|concert|dinner|lunch|call with|date with|встреч\\p{L}*|созвон\\p{L}*|при[её]м\\p{L}*|врач\\p{L}*|стоматолог\\p{L}*|урок\\p{L}*|пара|лекци\\p{L}*|экзамен\\p{L}*|собес\\p{L}*|тренировк\\p{L}*|вечеринк\\p{L}*|рейс\\p{L}*|ужин|обед|свидани\\p{L}*|концерт\\p{L}*|совещани\\p{L}*');
const VOICE_WORDS=[['butler','butler|jarvis|дворецк\\p{L}*|джарвис\\p{L}*'],['overlord','overlord|ultron|robot\\p{L}*|machine|evil|повелител\\p{L}*|[уа]льтрон\\p{L}*|робот\\p{L}*|машин\\p{L}*|зло\\p{L}*'],['buddy','buddy|bro|guy|normal|кореш\\p{L}*|пацан\\p{L}*|обычн\\p{L}*|мужск\\p{L}*'],['bestie','bestie|woman\\p{L}*|female|girl\\p{L}*|подруг\\p{L}*|женск\\p{L}*|девушк\\p{L}*']];
const THEMES=[['day','day|light|white|светл\\p{L}*|дн[её]в\\p{L}*|бел\\p{L}*'],['night','night|dark|black|т[её]мн\\p{L}*|ночн\\p{L}*|ч[её]рн\\p{L}*'],['iron','iron|red|gold|красн\\p{L}*|золот\\p{L}*'],['tron','neon|blue|неон\\p{L}*|син\\p{L}*'],['soft','green|soft|зел[её]н\\p{L}*'],['auto','auto\\p{L}*|system|clock|час\\p{L}*|врем\\p{L}*|авто\\p{L}*|системн\\p{L}*']];
function read(raw){let s=String(raw).replace(/\s+/g,' ').trim().replace(/^(?:(?:hey|ok|okay|эй|слушай|так|ну|а)[, ]+)?(?:midas|мидас)(?![\p{L}])[,!.: ]*/iu,'').replace(rx('please|pls|пожалуйста|плиз|плз'),' ').replace(/^\s*(?:can|could|will|would) you |^\s*(?:можешь|сможешь|ты можешь) /iu,'').replace(/\s+/g,' ').replace(/^[\s,]+|[\s,]+$/g,'');
 const q=/\?\s*$/.test(s),is=r=>new RegExp('^(?:'+r+')'+WE,'iu').test(s),has=r=>rx(r).test(s),after=r=>{const m=new RegExp('^(?:'+r+')'+WE,'iu').exec(s);return m?s.slice(m[0].length).trim():null};let x;
 if(!s)return{do:'hello'};
 if(is('help|what can you do|what do you do|помощь|помоги|что (?:ты )?(?:можешь|умеешь)|команды'))return{do:'help'};
 if(/^(?:hi+|hello|hey+|yo|sup|howdy|good (?:morning|afternoon|evening|night)|привет\p{L}*|здаров\p{L}*|здорово|здравствуй\p{L}*|хай|ку|салам|доброе утро|добрый (?:день|вечер)|доброй ночи)[\s!.)]*$/iu.test(s))return{do:'hello'};
 if(is('thanks|thank you|thx|ty|спасибо|спс|пасиб\\p{L}*|благодарю'))return{do:'thanks'};
 if(has('who are you|what are you|are you (?:an? )?(?:ai|bot|human|real)|кто ты|ты кто|ты (?:нейросеть|ии|бот|робот|человек|живой)'))return{do:'who'};
 if(has('how are you|how.s it going|how you doing|как (?:ты|дела|жизнь|сам|поживаешь)|ч[её] как'))return{do:'how'};
 {const who=VOICE_WORDS.find(w=>has(w[1])),about=has('voices?|aloud|out loud|голос\\p{L}*|вслух|озвучк\\p{L}*');
  if((about||who)&&!pullWhen(s).date&&is('voices?|change|switch|set|use|turn|enable|disable|speak|talk|say|read|give|mute|unmute|голос|смени|поменяй|включи|выключи|отключи|сделай|говори|отвечай|читай|разговаривай|давай|поставь|озвучивай|убери|не говори|хочу')&&(about||is('speak|talk|switch|use|говори|отвечай|разговаривай')))return{do:'voice',x:who?who[0]:'',on:!has('off|mute|disable|stop|don.t|выключи|отключи|убери|не говори|не отвечай|не читай')}}
 if(is('mute|stop talking|be quiet|говори молча|помолчи|молчи|не говори'))return{do:'voice',x:'',on:false};if(is('speak|talk|say something|поговори|говори|скажи что-нибудь|разговаривай')&&s.split(' ').length<4)return{do:'voice',x:'',on:true};
 if(is('(?:go )?fuck (?:you|off)|you suck|you.re (?:stupid|useless|an idiot)|idiot|stupid|shut up|иди (?:ты )?(?:на|в|к)|пош[её]л (?:ты )?(?:на|в|к)|отстань|отвали|дурак|туп(?:ой|ая|ица)|заткнись|сука|бесишь|достал[аи]?|заебал[аи]?|долбо[её]б|долба[её]б|мудак|козёл|козел|пид\\p{L}+|хуй|нахуй|ебать|ты (?:долб\\p{L}+|туп\\p{L}+|дурак|мудак|лох)'))return{do:'insult'};
 if(has('roast me|scold me|yell at me|insult me|отругай|поругай|наругай|наори|обругай|пропесочь|отчитай'))return{do:'roast'};
 if(has('what time is it|what.s the time|what.s the date|what day is it|what is the (?:time|date)|который час|сколько времени|какое (?:сегодня )?число|какой (?:сегодня )?день'))return{do:'now'};
 if(is('plan (?:out )?(?:my |the )?(?:day|today|tomorrow|evening|morning)|organi[sz]e my|(?:с|рас)планируй|раскидай|распредели|расставь|составь (?:мне )?план'))return{do:'plan',date:pullWhen(s).date||today()};
 if(has('what.s overdue|what is overdue|what am i late|overdue tasks|что (?:у меня )?просрочен\\p{L}*|что (?:я )?просрочил\\p{L}*|просрочк\\p{L}*|мои долги'))return{do:'late'};
 if(has('what (?:should|do|can) i do|what now|what.s next|what next|where do i start|что (?:мне )?(?:делать|дальше)|с чего (?:мне )?начать|за что (?:мне )?(?:браться|взяться)|чем (?:мне )?заняться'))return{do:'next'};
 if(has('what do you (?:know|remember)|what you remember|что ты (?:обо мне |про меня )?(?:помнишь|знаешь)'))return{do:'mem'};
 if(has('brief(?:ing)?|agenda|summary|сводк\\p{L}*')||is('(?:what(?:.s)?|which|when|show|list|do i have|am i|anything)')&&(has('my|i|me|today|week|schedule|tasks?|to-?dos?|plans?|planned')||pullWhen(s).date)||is('что|ч[её]|какие|какой|покажи|есть|(?:мо[ий] |моё )?(?:планы|дела|задачи|расписание|список)')&&(has('(?:у )?меня|по плану|запланировано|план\\p{L}*|дел|дела|делам|задач\\p{L}*|расписани\\p{L}*|список|недел\\p{L}*')||pullWhen(s).date))
  return has('week|недел\\p{L}*')?{do:'week'}:has('tasks|to-?do|list|задач\\p{L}*|дела|делам|список')&&!pullWhen(s).date?{do:'all'}:{do:'brief',date:pullWhen(s).date||today()};
 if((x=after('(?:start |set |запусти |включи |поставь )?(?:an? )?(?:focus|pomodoro|timer|фокус|помодоро|таймер)|засеки|сфокусируй\\p{L}*'))!==null){let n=25;const u=rx(`(?:for |на )?(${N})(?: ?(minutes?|mins?|hours?|минут\\p{L}*|мин|часа?|часов))?`),m=u.exec(x);if(m){n=num(m[1])*(/^(h|час)/i.test(m[2]||'')?60:1);x=x.replace(m[0],' ')}else if(rx('час|an hour').test(x)){n=60;x=x.replace(rx('(?:на )?час|(?:for )?an hour'),' ')}return{do:'focus',n:Math.min(240,Math.max(1,n)),x:tidy(x.replace(/^\s*(?:on|for|над|на)\s/iu,' '))}}
 if(has('theme|mode|look|тем[ауы]|режим|оформлени\\p{L}*')||is('(?:go|make it|сделай) ')){const th=THEMES.find(h=>has(h[1]));if(th)return{do:'theme',x:th[0]}}
 if((x=after('remember to|don.t let me forget to|не забыть|не дай (?:мне )?забыть'))!==null&&x)return add(x,'task');
 if((x=after('remember(?: that)?|note(?: that)?|запомни|заметка|учти|имей в виду'))!==null)return x.replace(/^[,:\s]+/,'')?{do:'note',x:tidy(x)}:{do:'what'};
 if(has('every ?day|daily|each day|habit|кажд\\p{L}+ день|ежедневно|привычк\\p{L}*')){const w=pullWhen(s.replace(rx('every ?day|daily|each day|кажд\\p{L}+ день|ежедневно'),' ').replace(/^\s*(?:(?:add|new|create|start|track|добавь|новая|создай|заведи)\s+)?(?:a\s+)?(?:new\s+|новую\s+)?(?:habit|привычк\p{L}*)?[:\s]*/iu,' ').replace(rx('remind me(?: to)?|напоминай(?: мне)?|напомни(?: мне)?|i want to|я хочу|хочу'),' '));return w.rest?{do:'habit',x:w.rest,timed:!!w.time}:{do:'what'}}
 if((x=after('(?:add |new |create |start )(?:a )?(?:new )?project|(?:добавь |новый |создай |заведи )(?:новый )?проект'))!==null){const w=pullWhen(x.replace(/^[:\s]+/,''));return w.rest?{do:'project',x:w.rest,date:w.date}:{do:'what'}}
 if(has('remind me|set a reminder|reminder|напомни\\p{L}*|напоминани\\p{L}*')){const w=pullWhen(s.replace(rx('(?:set |add |create )?(?:a )?(?:reminder|remind me)(?: to| that| about| for)?|(?:поставь |добавь |создай )?(?:напомни(?:те)?|напоминани\\p{L}*)(?: мне)?(?: о том| про то)?'),' '));return w.rest?{do:'reminder',x:w.rest,...w}:{do:'what'}}
 const doneR='(?:i )?(?:already )?(?:(?:have |.ve )?(?:done|did|finished|completed))(?: with)?|mark(?: off)?|check off|(?:я )?(?:уже )?(?:готов[оа]?|сделан[оа]?|сделал[аи]?|выполнил[аи]?|выполнено|закончил[аи]?|закрыл[аи]?|доделал[аи]?)|отметь|вычеркни';
 if((x=after(doneR))!==null)return{do:'done',x:tidy(x.replace(rx('(?:as )?(?:done|complete|finished)|(?:как )?(?:готов\\p{L}*|сделан\\p{L}*|выполнен\\p{L}*)'),' ').replace(/^\s*(?:with\s+)?(?:the|my|with)\s+/iu,''))};
 {const m=/^(.+?)[\s,:-]+(?:is |are )?(?:done|finished|complete|completed|готов[оаы]?|сделан[оаы]?|сделал[аи]?|выполнен[оаы]?|закончил[аи]?)[.!\s]*$/iu.exec(s);if(m&&!q)return{do:'done',x:tidy(m[1].replace(/^(?:i|я)\s+/iu,''))}}
 if((x=after('delete|remove|cancel|drop|forget(?: about)?|scratch|удали\\p{L}*|убери|отмени|сотри|забудь(?: про| о)?|выкинь'))!==null){x=tidy(x.replace(/^(?:the|my|task|event|reminder|задачу|дело|событие|напоминание)\s+/iu,''));return x?{do:'delete',x}:{do:'what'}}
 if((x=after('move|reschedule|postpone|push(?: back)?|shift|delay|перенеси|передвинь|сдвинь|отложи|перекинь|перенести|отложить'))!==null){const w=pullWhen(x);return{do:'move',x:tidy(w.rest.replace(/\s(?:to|till|until|на|до)$/iu,'').replace(/^(?:the|my)\s+/iu,'')),...w}}
 if((x=after('schedule|(?:add |new |create )?(?:an? )?event|(?:добавь |создай |новое )?событие|запланируй|поставь в календарь|внеси в (?:календарь|расписание)'))!==null){const w=pullWhen(x);return w.rest?{do:w.time?'event':'task',x:w.rest,...w}:{do:'what'}}
 if((x=after('(?:add|create|new|put(?: down)?|write down)(?: an?)?(?: new)?(?: tasks?)?(?: to)?|todo|to do|(?:добавь|запиши|создай|внеси|новое|новая|закинь|поставь)(?: мне)?(?: в (?:дела|список|задачи))?(?: новую| новое)?(?: задач[уа]| дело)?|(?:i )?(?:need|have|got|want) to|i.ve got to|i gotta|gotta|i must|i should|(?:мне )?(?:надо|нужно|необходимо|следует)(?: бы)?|не забыть'))!==null){x=x.replace(/^[:\s]+/,'');return x?add(x,'task'):{do:'what'}}
 const w=pullWhen(s);if(w.date&&w.rest&&!q)return add(s,'task');
 return{do:'lost',x:tidy(s.replace(/\?+$/,''))};
 function add(x,kind){let prio=2,project='';x=x.replace(rx('urgent(?:ly)?|important|asap|high priority|срочно|важно|очень важно'),()=>{prio=1;return' '}).replace(/#([\p{L}\d_-]+)/u,(_,p)=>{project=p;return' '});const w=pullWhen(x);if(!w.rest)return{do:'what'};return{do:w.time&&(w.end||EVENTISH.test(w.rest))?'event':kind,x:w.rest,prio,project,...w}}}

/* ---------- doing it ---------- */
const ru=()=>cfg.lang==='ru'?1:0;
const said=(k,v)=>fill(sexed(SAID[k][ru()]),v&&{...v,y:low(v.x||'')});
const recent={};
function line(k,v={}){const a=(SAY[cfg.att]||SAY.savage)[k][ru()];let i=Math.floor(Math.random()*a.length);if(a.length>1&&recent[k]===i)i=(i+1)%a.length;recent[k]=i;return fill(sexed(a[i]),{...v,y:low(v.x||'')})}
const WACC=['в воскресенье','в понедельник','во вторник','в среду','в четверг','в пятницу','в субботу'];
function sayDay(d){const td=today();if(d===td)return ru()?'сегодня':'today';if(d===addDays(td,1))return ru()?'завтра':'tomorrow';const n=Math.round((pD(d)-pD(td))/864e5),full=fmt(d,{day:'numeric',month:'long'}),wd=pD(d).getDay();return ru()?`${WACC[wd]}${n>6||n<0?', '+full:''}`:`${fmt(d,{weekday:'long'})}${n>6||n<0?', '+full:''}`}
const sayWhen=w=>!w.date?'':', '+sayDay(w.date)+(w.end?', '+w.time+'–'+w.end:w.time?(ru()?' в ':' at ')+w.time:'');
const head1=s=>s[0].toUpperCase()+s.slice(1);
const STOP=new Set('the a an my to with at on in for of task event reminder и в во на с со по к у о об про мне мой мою моё задачу дело'.split(' '));
const stems=s=>s.toLowerCase().replace(/ё/g,'е').split(/[^\p{L}\d]+/u).filter(w=>w&&!STOP.has(w)).map(w=>w.length>5?w.slice(0,Math.max(4,w.length-2)):w.length>3?w.slice(0,w.length-1):w);
function find(q,kinds){const a=stems(q);if(!a.length)return[];const hits=[];
 for(const x of S.items.values()){if(!kinds.includes(x.kind)||x.done)continue;if(x.kind==='event'&&x.date<today())continue;const b=stems(label(x));if(!b.length)continue;const same=(p,r)=>p.startsWith(r)||r.startsWith(p);const c=a.filter(p=>b.some(r=>same(p,r))).length/a.length,d=b.filter(p=>a.some(r=>same(p,r))).length/b.length;if(c>=.5)hits.push({x,v:c+d/2})}
 hits.sort((p,r)=>r.v-p.v||(whenOf(p.x)||9e15)-(whenOf(r.x)||9e15));return hits.length?hits.filter(h=>h.v>=hits[0].v-.01).map(h=>h.x):[]}
const whenOf=x=>x.kind==='event'?at(x.date,x.start):dueAt(x);
let lastId=null;
const rowText=r=>`- ${r.tm?r.tm+(r.end?'–'+r.end:'')+'  ':''}${label(r.x)}`;
const listDay=d=>rows(d).filter(r=>!r.x.done&&!(r.x.kind==='event'&&d===today()&&at(d,r.x.end||r.tm)<Date.now()));
const lateList=()=>overdue().slice(0,8).map(x=>`- ${label(x)}, ${lateStr(Date.now()-dueAt(x))}`).join('\n');
const run1=(n,i)=>TOOLS.find(x=>x.name===n).execute(i);
function think(text){const i=typeof text==='string'?read(text):text,now=Date.now(),td=today(),out=(t,chips)=>({text:t,chips});
 const hit=(kinds,verb)=>{let a=i.x?find(i.x,kinds):lastId&&S.items.get(lastId)&&kinds.includes(S.items.get(lastId).kind)?[S.items.get(lastId)]:[];if(a.length===1)return a[0];if(!a.length)return out(i.x?said('nofind',{x:i.x}):said('which'),i.x?undefined:open().concat(all('event').filter(e=>e.date>=td&&kinds.includes('event'))).slice(0,5).map(x=>[label(x),verb+label(x)]));const names=[...new Set(a.map(label))];return names.length===1?a[0]:out(said('which'),names.slice(0,6).map(n=>[n,verb+n]))};
 switch(i.do){
 case'hello':case'thanks':case'insult':case'how':return out(line(i.do));
 case'who':return out(said('who'),[[said('helpB'),said('helpB')]]);case'help':return out(said('help'));case'what':return out(said('whatx'));
 case'now':return out(said('now',{t:hm(new Date()),d:fmt(td,{weekday:'long',day:'numeric',month:'long'})}));
 case'task':{const r=run1('add_task',{title:i.x,due:i.date,time:i.time,project:i.project||'',priority:i.prio||2});lastId=r.id;return out(line('added',{x:i.x,w:sayWhen(i)}))}
 case'event':{const r=run1('add_event',{title:i.x,date:i.date,start:i.time,end:i.end||''});lastId=r.id;return out(line('event',{x:i.x,w:sayWhen(i)}))}
 case'reminder':{if(!i.time){if(!i.date)return out(said('whenx',{x:i.x}));i.time='09:00';if(at(i.date,i.time)<now)i.time=hm(new Date(now+HOUR))}const r=run1('add_reminder',{text:i.x,date:i.date,time:i.time});lastId=r.id;return out(line('reminder',{x:i.x,w:sayWhen(i)}))}
 case'habit':run1('add_habit',{name:i.x});return out(line('habit',{x:i.x})+(i.timed?' '+said('habitTime'):''));
 case'project':run1('add_project',{name:i.x,deadline:i.date||''});return out(said('project',{x:i.x}));
 case'note':run1('remember',{text:i.x});return out(line('noted'));
 case'mem':{const a=all('note');return out(a.length?said('mem')+'\n'+a.map(x=>'- '+x.text).join('\n'):said('memNo'))}
 case'focus':startFocus(i.n,i.x||'');return out(line('focus',{n:cnt(i.n,'min')}));
 case'voice':if(i.x)cfg.voice=i.x;cfg.speak=i.on?'always':'never';saveCfg();drawVoice();planNative();return out(line(i.on?'voice':'quiet'));
 case'theme':run1('set_theme',{theme:i.x});return out(said('theme'));
 case'done':{const h=hit(['task','reminder','habit'],SAID.sayDone[ru()]);if(h.text&&!h.kind)return h;if(h.kind==='habit'){const r=run1('log_habit',{id:h.id,done:true});return out(line('logged',{x:h.name,n:streakStr(r.streak)}))}setDone(h.id,true);return out(line('done',{x:label(h)}))}
 case'delete':{const h=hit(['task','reminder','event','habit','project','note'],SAID.sayDel[ru()]);if(h.text&&!h.kind)return h;del(h.id,true);return out(line('deleted',{x:label(h)}))}
 case'move':{const h=hit(['task','reminder','event'],ru()?'перенеси ':'move ');if(h.text&&!h.kind)return h;if(!i.date)return out(said('whenx',{x:(ru()?'перенеси ':'move ')+label(h)}));const time=i.time||(h.kind==='event'?h.start:h.kind==='reminder'?h.at.slice(11,16):h.time)||'';lastId=h.id;
  if(h.kind==='event'){let end=i.end||'';if(!end&&h.end&&time){const e=at(i.date,time)+at(h.date,h.end)-at(h.date,h.start);if(ymd(new Date(e))===i.date)end=hm(new Date(e))}put({...h,date:i.date,start:time,end})}else if(h.kind==='reminder')put({...h,at:i.date+'T'+(time||'09:00'),snooze:null});else put({...h,due:i.date,time,snooze:null});return out(line('moved',{x:label(h),w:sayWhen({date:i.date,time})}))}
 case'late':{const l=lateList();return out(l?said('lateH')+'\n'+l:line('clear'))}
 case'all':{const a=all('task').filter(x=>!x.done).sort((p,q)=>(p.due||'9').localeCompare(q.due||'9')).slice(0,15);return out(a.length?a.map(x=>`- ${x.title}${sayWhen({date:x.due,time:x.time})}`).join('\n'):line('clear'))}
 case'brief':{const d=i.date,l=d===td?lateList():'',ids=new Set(overdue().map(x=>x.id)),a=listDay(d).filter(r=>!(d===td&&ids.has(r.x.id)));if(!a.length&&!l)return out(line('clear'));return out([l?said('lateH')+'\n'+l:'',a.length?said('on',{d:head1(sayDay(d))})+'\n'+a.map(rowText).join('\n'):''].filter(Boolean).join('\n\n'))}
 case'week':{const o=[];for(let k=0;k<7;k++){const d=addDays(td,k),a=listDay(d);if(a.length)o.push(head1(sayDay(d))+':\n'+a.map(rowText).join('\n'))}return out(o.join('\n\n')||line('clear'))}
 case'next':{const od=overdue().sort((a,b)=>(a.prio||2)-(b.prio||2)||dueAt(a)-dueAt(b))[0],ev=listDay(td).find(r=>r.x.kind==='event'&&at(td,r.tm)>now),pick1=od||all('task').filter(x=>!x.done).sort((a,b)=>(a.due||'9').localeCompare(b.due||'9')||(a.prio||2)-(b.prio||2))[0],e=ev?' '+said('nextEv',{x:label(ev.x),t:ev.tm}):'';if(!pick1)return out(e.trim()||line('clear'));lastId=pick1.id;return out((od?said('startLate',{x:label(od),late:lateWords(now-dueAt(od))}):said('start',{x:label(pick1)}))+e)}
 case'roast':{const a=overdue();if(!a.length)return out(line('noroast'));const used=new Set();return out(a.slice(0,3).map((x,k)=>{let s,n=0;do{s=roastLine(x,now,k+n)}while(used.has(s.tpl)&&n++<9);used.add(s.tpl);return s.text}).join('\n\n')+'\n\n'+said('start',{x:label(a[0])}))}
 case'plan':return out(planDay(i.date));
 default:{const f=find(i.x,['task','reminder']),n=f.length===1?label(f[0]):'';return out(line('lost'),[...(n?[[t('doneB')+': '+n,SAID.sayDone[ru()]+n]]:[]),[said('addIt'),SAID.say[ru()]+i.x],[said('helpB'),said('helpB')]])}}}

/* Gives the day's open tasks a time in the free gaps until 21:00, with a breather after each. */
function planDay(d){const td=today(),now=new Date();if(d===td&&now.getHours()>=20)d=addDays(td,1);const STEP=15*MIN;let cur=Math.max(at(d,'09:00'),d===td?Math.ceil((+now+5*MIN)/STEP)*STEP:0);const stop=at(d,'21:00'),evs=all('event').filter(e=>e.date===d&&e.start);
 const busy=evs.map(e=>[at(d,e.start),e.end?at(d,e.end):at(d,e.start)+HOUR]).concat(all('task').filter(x=>!x.done&&x.due===d&&x.time&&at(d,x.time)>+now).map(x=>[at(d,x.time),at(d,x.time)+45*MIN])).sort((a,b)=>a[0]-b[0]);
 const todo=all('task').filter(x=>!x.done&&x.due&&x.due<=d&&!(x.due===d&&x.time&&at(d,x.time)>+now)).sort((a,b)=>(a.prio||2)-(b.prio||2)||dueAt(a)-dueAt(b));
 if(!todo.length)return said('planNo',{d:sayDay(d).replace(/^во? /,'')});const made=[],left=[];
 for(const x of todo){const len=(x.prio===1?60:45)*MIN;let a=cur;for(const[b,e]of busy)if(a<e&&a+len>b)a=Math.ceil(e/STEP)*STEP;if(a+len>stop){left.push(x.title);continue}const st=hm(new Date(a)),en=hm(new Date(a+len));put({...x,due:d,time:st,snooze:null});made.push([a,`- ${st}–${en}  ${x.title}`]);busy.push([a,a+len+STEP]);busy.sort((p,q)=>p[0]-q[0])}
 return[made.length?said('planned',{d:sayDay(d).replace(/^во? /,'')})+'\n'+made.sort((p,q)=>p[0]-q[0]).map(m=>m[1]).join('\n'):'',left.length?said('planFull',{x:left.join(', ')}):'',made.length?said('planMore'):''].filter(Boolean).join('\n\n')}
