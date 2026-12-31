'use strict';
// Random team tournaments played through the forms of the page, against a model of who should be in every match.
const {test,after,afterEach}=require('node:test');const assert=require('node:assert/strict');const H=require('./helpers');const {boot,mulberry32}=H;after(H.closeAll);afterEach(()=>H.closeOld(2));
const fire=(c,id,e)=>c.$(id).dispatchEvent(new c.window.Event(e,{bubbles:true,cancelable:true})),ch=(c,id,v)=>{c.$(id).value=v;assert.equal(c.$(id).value,v,`${id}=${v}`);fire(c,id,'input');fire(c,id,'change');},S=c=>c.window.eval('playState()');
const res=(w,m={})=>({win:w,go:null,a:w?0:2,b:w?2:0,t:0,how:'',at:0,note:'',...m});
const wd=(c,out,how,name='')=>{c.$('wd-open').click();ch(c,'wd-out',out);ch(c,'wd-in',how);c.$('wd-name').value=name;fire(c,'wd-form','submit');return c.$('wd-problem').textContent;};
const outs=c=>{c.$('wd-open').click();const o=[...c.$('wd-out').options].map(x=>x.value);c.$('wd-cancel').click();return o;};
const rnd=mulberry32(77),R=n=>Math.floor(rnd()*n),pick=a=>a[R(a.length)];
test('who is in every match, after any mix of results, line-ups, substitutes and teams that are replaced or put back',async()=>{const count={};const did=k=>count[k]=(count[k]||0)+1;let checked=0;
 for(let game=0;game<96;game++){const c=await boot();H.closeOld(2);const k=2+R(3),n=3+R(3),format=['teams','teamrr','teamdouble','teamrr','teambo3','teamrr'][game%6],bracket=format!=='teamrr',lines=Array.from({length:n},(_,t)=>`T${t}: ${Array.from({length:k},(_,j)=>`t${t}${'abcd'[j]}`).join(', ')}`);
  if(format==='teams'){c.$('opt-kind').value='bracket';fire(c,'opt-kind','change');ch(c,'opt-team-size',String(k));if(n===5&&R(2)){c.$('opt-three').checked=true;fire(c,'opt-three','change');}else if(R(2))ch(c,'opt-left','2');}
  if(format==='teambo3'){c.$('opt-kind').value='bo3';fire(c,'opt-kind','change');ch(c,'opt-team-size',String(k));if(R(2)){c.$('opt-three').checked=true;fire(c,'opt-three','change');}}
  await H.hostDraw(c,{format,groups:1,players:lines.join('\n')});c.$('tab-play').click();ch(c,'play-swaps','subs');const extra=game%12<6?(format==='teamdouble'?'':bracket?'play-third':'play-playoff'):'';if(extra){c.$(extra).checked=true;fire(c,extra,'change');}
  // the model: who holds every place, what line-ups were set and for which holder of the team, and who was in a match when its result went in
  const T=Object.fromEntries(lines.map(l=>[l,{name:l.split(': ')[0],era:0,now:l.split(': ')[1].split(', '),gone:Array(k).fill(false)}])),ids=l=>l.split(': ')[1].split(', '),lu={},froze={};let fresh=0;
  const duels=()=>[...c.window.eval('teamDuels')(S(c))],should=(d,side,p)=>{const line=d.duel.teams[side],t=T[line],key=d.boards[p].key;if(froze[key]&&froze[key].ids===[...d.duel.teams].join())return froze[key].who[side];const l=lu[d.key+side+line];const w=l&&l.era===t.era?l.who[p]:p;return typeof w==='string'?w:t.now[w];};
  const verify=what=>{for(const d of duels())[0,1].forEach(s=>[...d.boards].forEach((b,p)=>{if(b.skip&&!b.result)return;/* not needed any more, so nobody plays it */checked++;assert.equal(b.sides[s],should(d,s,p),`${what}: game ${game} ${b.key} side ${s}`);}));
   // Winners' matches: only between players who won for their team, and results only where they are played
   const st=S(c);if(st.groups)for(const m of st.groups[0].matches){const won=s=>[...m.boards,...m.ties].filter(b=>b.side===s).map(b=>b.ids[s]);for(const t of m.ties){did('winners');assert.ok([0,1].every(s=>won(s).includes(t.ids[s])));}}
   const keys=new Set([...(st.all||st.matches)].map(m=>m.key));for(const k of Object.keys(JSON.parse(c.window.localStorage.getItem('pp-history'))[0].results))if(+k.split('.').at(-1)>1000)assert.ok(keys.has(k),what+' '+k);};verify('start');
  for(let step=0;step<22;step++){const st=S(c);if(bracket&&st.winner)break;const x=rnd();
   if(x<0.45){const m=pick([...st.matches].filter(m=>m.known&&!m.result&&!m.off));if(!m)continue;did('result');const w=R(2);const d=duels().find(d=>[...d.boards].some(b=>b.key===m.key));c.window.eval('setResult')(m.key,res(w));if(d){froze[m.key]={who:[...m.sides],ids:[...d.duel.teams].join()};}}
   else if(x<0.75){const d=pick(duels());if(!d||[...d.boards].some(b=>b.result))continue;const side=R(2),line=d.duel.teams[side],t=T[line];c.document.querySelector(`[data-lineup="${d.key}"]`).click();const sel=()=>[...c.document.querySelectorAll(`#lineup-sides select[data-side="${side}"]`)];if(t.gone.some(Boolean)){c.$('lineup-cancel').click();continue;}
     // start from the usual order, then swap two, and perhaps somebody from outside
     [...c.document.querySelectorAll('#lineup-sides button')].filter(b=>b.textContent==='Usual order')[side].click();const who=Array.from({length:k},(_,p)=>p);const [a,b]=[R(k),R(k)];sel()[a].value=ids(line)[who[b]];sel()[a].dispatchEvent(new c.window.Event('change',{bubbles:true}));[who[a],who[b]]=[who[b],who[a]];
     if(!R(3)){const p=R(k),nm=`out${game}_${fresh++}`;sel()[p].value='other';sel()[p].dispatchEvent(new c.window.Event('change',{bubbles:true}));sel()[p].parentElement.querySelector('input').value=nm;who[p]=nm;}
     fire(c,'lineup-form','submit');assert.equal(c.$('lineup-problem').textContent,'');did('line-up');if(who.every((w,i)=>w===i))delete lu[d.key+side+line];else lu[d.key+side+line]={era:t.era,who};}
   else if(x<0.88){const line=pick(lines),p=R(k),t=T[line];if(t.gone[p]||!outs(c).includes(t.now[p]))continue;const nm=`in${game}_${fresh++}`;assert.equal(wd(c,t.now[p],'other',nm),'');t.now[p]=nm;did('player replaced');}
   else {const line=pick(lines),t=T[line];if(!outs(c).includes('team '+line))continue;const nm=`N${game}_${fresh++}`,mem=Array.from({length:k},(_,j)=>`${nm.toLowerCase()}${'abcd'[j]}`);
     if(R(2)){assert.equal(wd(c,'team '+line,'other',`${nm}: ${mem.join(', ')}`),'');did('replaced, undone');c.$('wd-undo').click();c.$('wd-undo').click();verify('undo');continue;}
     assert.equal(wd(c,'team '+line,'other',`${nm}: ${mem.join(', ')}`),'');T[line]={name:nm,era:t.era+1,now:mem,gone:Array(k).fill(false)};did('team replaced');}
   verify('step '+step);
  }}
 assert.ok(checked>10000&&['line-up','result','player replaced','team replaced','replaced, undone','winners'].every(k=>count[k]>20),JSON.stringify([count,checked]));});

// What a reviewer asked about: a team that came in and lost is out with its own players, and nobody of it can drop out any more
test('a team that replaced another and lost cannot drop out',async()=>{const c=await boot();await H.hostDraw(c,{format:'teams',players:'Rocket: Jessie, James\nAqua: Archie, Shelly\nMagma: Maxie, Tabitha\nPlasma: N, Ghetsis'});c.$('tab-play').click();
 assert.equal(wd(c,'team Rocket: Jessie, James','other','Skull: Guzma, Plumeria'),'');const ms=[...S(c).matches].filter(m=>m.duel.names.includes('Skull')),s=[...ms[0].duel.names].indexOf('Skull');assert.ok(outs(c).includes('Guzma'));for(const m of ms)c.window.eval('setResult')(m.key,res(1-s));assert.ok(!outs(c).some(o=>/Guzma|Plumeria|Jessie|Rocket/.test(o)));assert.equal(outs(c).filter(o=>!o.startsWith('team ')).length,6);});
