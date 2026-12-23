/* v3 workshop client: no provider keys, defaults, or scoring in the browser. */
'use strict';
const F=TrustFeedback,$=id=>document.getElementById(id),E=F.escapeHTML;
const view=({'/host':'host','/screen':'screen','/team':'team'})[location.pathname]||'audience';
const box=new F.RatingOutbox();
let state=null,roundID=null,fetching=false,sending=false,online=false,active=false,lastGraph='',videoObject=null,chatRequest=null;
function say(text,error=false){$('notice').textContent=text;$('notice').classList.toggle('error',error);}
async function api(path,data){
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),95000);
 try{
  const res=await fetch(path,{method:data?'POST':'GET',credentials:'same-origin',cache:'no-store',signal:ctrl.signal,
   headers:data?{'Content-Type':'application/json','X-CSRF-Token':state?.csrf||''}:{},body:data?JSON.stringify(data):undefined});
  const obj=await res.json();if(!res.ok){const err=new Error(obj.error||'Request failed');err.status=res.status;throw err;}return obj;
 }finally{clearTimeout(timer);}
}
async function action(op,data={}){await api('/api/host',{op,round_id:state.round.id,...data});await poll();}
function bind(id,fn){$(id).addEventListener('click',()=>Promise.resolve().then(fn).catch(e=>say(e.message,true)));}
function form(id,fn){$(id).addEventListener('submit',ev=>{ev.preventDefault();Promise.resolve().then(fn).catch(e=>say(e.message,true));});}
function fill(id,value){if(document.activeElement!==$(id))$(id).value=value??'';}
function hidden(id,hide){$(id).hidden=hide;}
function drawDial(){
 const v=box.value;$('needle').setAttribute('transform','rotate('+(v===null?0:v*1.8)+' 170 170)');
 $('needle').style.visibility=v===null?'hidden':'visible';$('dialNumber').textContent=v===null?'Not rated':v;
 if(v===null)$('dial').removeAttribute('aria-valuenow');else $('dial').setAttribute('aria-valuenow',v);
 $('dial').setAttribute('aria-valuetext',v===null?'Not rated':v+' out of 100');
 $('dial').setAttribute('aria-disabled',String(!online||!box.open));
 $('withdraw').disabled=!online||!box.open||(box.value===null&&!box.dirty);
 $('ratingStatus').textContent=!online?'Offline: ratings are not being sent. Reconnect before adjusting.':box.dirty?'Saving your latest position...':box.saved===null?'No active rating.':('Saved: '+box.saved+'/100. Your last value stays active.');
}
function changeDial(v){if(online&&box.update(v)){drawDial();}}
$('dial').addEventListener('pointerdown',ev=>{if(!online||!box.open)return;active=true;$('dial').setPointerCapture(ev.pointerId);changeDial(F.dialValue(ev.clientX,ev.clientY,$('dial').getBoundingClientRect()));});
$('dial').addEventListener('pointermove',ev=>{if(active)changeDial(F.dialValue(ev.clientX,ev.clientY,$('dial').getBoundingClientRect()));});
for(const name of ['pointerup','pointercancel','lostpointercapture'])$('dial').addEventListener(name,()=>{active=false;});
$('dial').addEventListener('keydown',ev=>{
 let v=box.value??50;
 if(['ArrowUp','ArrowRight'].includes(ev.key))v=Math.min(100,v+(ev.shiftKey?10:1));
 else if(['ArrowDown','ArrowLeft'].includes(ev.key))v=Math.max(0,v-(ev.shiftKey?10:1));
 else if(ev.key==='Home')v=0;else if(ev.key==='End')v=100;else return;
 ev.preventDefault();changeDial(v);
});
bind('withdraw',()=>changeDial(null));
async function flush(){
 if(sending||!online||!state||view!=='audience')return;
 const item=box.next(Date.now());if(!item)return;sending=true;
 try{await api('/api/audience',item);box.acknowledge(item);}
 catch(e){
  if(e.status&&e.status!==429){box.reject(item);say(e.message,true);await poll();}
  else{online=false;say('Connection interrupted. Reconnecting; no new dial movements accepted.',true);}
 }finally{sending=false;drawDial();}
}
function graph(f){
 const key=JSON.stringify(f);if(key===lastGraph)return;lastGraph=key;
 const end=Math.max(1,f.elapsed),x=v=>55+v/end*800,y=v=>230-v*2;
 let svg='<svg viewBox="0 0 900 290" role="img" aria-label="Step graph of audience perception, zero to one hundred, against elapsed conversation seconds">';
 for(const n of [0,25,50,75,100])svg+='<path d="M55 '+y(n)+'H855" stroke="#33445f"/><text x="12" y="'+(y(n)+5)+'" fill="#e6ecfa">'+n+'</text>';
 svg+='<path d="'+E(F.stepPath(f.timeline,f.elapsed,x,y))+'" fill="none" stroke="#8ed9cd" stroke-width="3"/>';
 for(const p of f.timeline)if(p.average!==null)svg+='<circle cx="'+x(p.t)+'" cy="'+y(p.average)+'" r="3" fill="#fff"><title>'+E(F.fmt(p.t)+': '+p.average+', n='+p.count)+'</title></circle>';
 for(const [i,m] of f.markers.entries())svg+='<path d="M'+x(m.t)+' 20V235" stroke="#f5d892" stroke-dasharray="4 4"/><text x="'+x(m.t)+'" y="15" fill="#f5d892">'+(i+1)+'</text>';
 svg+='<text x="55" y="260" fill="#e6ecfa">0:00</text><text x="790" y="260" fill="#e6ecfa">'+F.fmt(f.elapsed)+'</text><text x="350" y="283" fill="#e6ecfa">Elapsed conversation time</text></svg>';
 $('graph').innerHTML=svg;
 $('markers').innerHTML=f.markers.map((m,i)=>'<p>'+E((i+1)+'. '+F.fmt(m.t)+' - '+m.text+' (faculty annotation)')+'</p>').join('');
 $('graphTable').innerHTML='<table><thead><tr><th>Elapsed</th><th>Average</th><th>Contributors</th><th>Min</th><th>Max</th></tr></thead><tbody>'+f.timeline.map(p=>'<tr>'+[F.fmt(p.t),p.average??'No ratings',p.count,p.minimum??'',p.maximum??''].map(v=>'<td>'+E(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
function render(s){
 const r=s.round,f=r.feedback;
 hidden('login',true);hidden('workshop',false);
 if(roundID!==r.id){
  roundID=r.id;chatRequest=null;lastGraph='';
  $('chatText').value='';$('comment').value='';
  if(s.host)loadSettings(s);
 }
 $('mode').textContent=(s.rehearsal?'REHEARSAL / ':'')+s.mode;
 $('title').textContent=r.case.character;$('group').textContent=r.team+' | Round '+r.number;
 $('scenario').textContent=r.case.prompt;$('phase').textContent=r.phase==='scoring'?'Debrief ended':r.phase;
 $('timer').textContent=F.fmt(r.remaining)+(r.paused?' paused':' remaining');
 $('prompts').textContent=(r.max_prompts-r.used)+' prompts remaining | '+r.prompt_control+' counting';
 hidden('audience',view!=='audience');hidden('projector',!['host','screen','team'].includes(view));
 hidden('faculty',view!=='host');hidden('videoPanel',!['host','screen'].includes(view));
 hidden('transcriptPanel',!['host','screen','team'].includes(view));hidden('chatForm',view==='screen');
 $('question').textContent=f.question.text;$('projectQuestion').textContent=f.question.text;
 $('scope').textContent=f.question.scope;$('low').textContent='0 - '+f.question.low;$('high').textContent='100 - '+f.question.high;
 box.adopt(r);drawDial();
 $('average').textContent=f.average===null?(f.count?'Live average hidden':'No active ratings'):f.average.toFixed(1)+' / 100';
 $('count').textContent=f.count+' contributing browser session'+(f.count===1?'':'s')+' | '+F.fmt(f.elapsed)+' elapsed';
 $('joinLink').textContent=s.url+'/';$('joinLink').href=s.url+'/';
 hidden('graphPanel',!f.graph_revealed);if(f.graph_revealed)graph(f);
 $('transcript').innerHTML=r.chat.map(m=>'<article class="transcriptEntry"><strong>'+E((m.role==='user'?'Group':r.case.character)+' | Turn '+m.turn+(m.elapsed_seconds!=null?' | '+F.fmt(m.elapsed_seconds):' | time unknown'))+'</strong>'+E(m.text)+'</article>').join('');
 $('sendChat').disabled=!online||r.phase!=='live'||r.paused||r.busy||r.manual_pending||r.used>=r.max_prompts||!!r.lifeline;
 $('chatStatus').textContent=r.error||(r.busy?'Character response in progress...':r.manual_pending?'Faculty response pending.':'Only built-in messages are captured automatically.');
 $('commentForm').hidden=!s.suggestions_enabled||!['live','scoring','debrief'].includes(r.phase);
 $('comments').innerHTML=r.comments.map(c=>'<p>'+E(c.text)+'</p>').join('')||'<p>No approved observations yet.</p>';
 hidden('learning',!r.boss_visible);if(r.boss_visible){$('takeaway').textContent=s.boss.takeaway;$('concern').textContent=s.boss.concern;}
 const life=['audience','friend','toolkit'].map(name=>'<button type="button" data-life="'+name+'" '+(r.lifelines[name]||r.phase!=='live'||r.busy||r.manual_pending||r.lifeline?'disabled':'')+'>'+E(({audience:'Ask the audience',friend:'Phone a friend',toolkit:'Debriefing toolkit'})[name])+(r.lifelines[name]?' - used':'')+'</button>').join('');
 $('teamLifelines').innerHTML=view==='team'?life:'';
 if(r.lifeline){
  $('chatStatus').textContent='Active lifeline: '+r.lifeline.name+'. Faculty closes the lifeline before continuing.';
  if(r.lifeline.name==='toolkit')$('chatStatus').textContent+=' '+s.toolkit.map(t=>t.title+': '+t.text+' '+t.example).join(' | ')+(s.toolkit_approved?'':' (Draft toolkit)');
 }
 if(s.host){
  const h=s.host;
  $('storage').textContent=h.storage+' | AI '+(h.api_configured?'configured':'not configured')+' | '+h.model;
  $('storageWarning').textContent=h.persistence_error||(h.storage==='memory-only'?'No persistent disk: restart will lose this event. Export a backup.':'Dial changes are flushed at most every five seconds; a crash may lose the latest unflushed changes.');
  const options=s.cases.map(c=>'<option value="'+c.id+'">'+E(c.title+(c.approved?'':' (draft)'))+'</option>').join('');
  if($('character').innerHTML!==options){$('character').innerHTML=options;$('editCharacter').innerHTML=options;loadCase();}
  const ops=[['start','Start debrief',r.phase!=='ready'],['pause','Pause',r.phase!=='live'||r.paused],['resume','Resume',r.phase!=='live'||!r.paused],['end','End debrief',r.phase!=='live'],['reveal_graph','Reveal timeline',!['scoring','debrief'].includes(r.phase)],['boss','Show learning notes',!f.graph_revealed],['complete','Complete round',r.phase!=='debrief']];
  $('controls').innerHTML=ops.map(([op,label,disabled])=>'<button type="button" data-op="'+op+'" '+(disabled?'disabled':'')+'>'+label+'</button>').join('');
  $('lifelines').innerHTML=life+(r.lifeline?'<button type="button" data-op="finish_lifeline">Finish lifeline</button>':'');
  $('teamLink').href=h.links.team;
  $('counterMode').textContent='Counter: '+r.prompt_control+' (switch)';
  $('averageToggle').textContent=r.show_average?'Hide live projector average':'Show live projector average';
  $('manual').textContent=h.manual?'Manual responses (switch)':'AI / rehearsal responses (switch)';
  hidden('manualPanel',!r.manual_pending);$('pendingText').textContent=r.pending_text;
  $('analysis').textContent=h.analysis?JSON.stringify(h.analysis,null,2)+(h.analysis_reviewed?'\nFaculty reviewed.':'\nDraft: review required.'):'No AI behavior review. This is optional; no score is generated.';
  $('evaluate').disabled=h.analysis_busy||!['scoring','debrief'].includes(r.phase);
  $('approveAI').disabled=!h.analysis||h.analysis_reviewed;
  $('queue').innerHTML=h.queue.map(c=>'<article><p>'+E(c.text)+' ['+E(c.status)+']</p><button type="button" data-moderate="'+c.id+'" data-status="approved">Approve</button> <button type="button" data-moderate="'+c.id+'" data-status="rejected">Hide</button></article>').join('');
  $('history').textContent=JSON.stringify(h.history,null,2);
 }
}
async function poll(){
 if(fetching)return;fetching=true;
 try{
  // An audience bootstrap supplies CSRF even when the private view is not yet authenticated.
  const s=await api('/api/state?view='+view);state=s;online=true;
  render(s);say('Connected | '+s.version+' | '+(s.round.rating_open?'Live feedback open':'Feedback paused or closed'));
 }catch(e){
  online=false;drawDial();
  if(e.status===403&&view==='host'){
   try{state=await api('/api/state?view=audience');}catch(_){}
   hidden('login',false);hidden('workshop',true);say('Sign in to open private faculty controls.');
  }else{say(e.message+(view==='team'?' Open the private link provided by faculty.':' Reconnecting...'),true);}
 }finally{fetching=false;}
}
function loadSettings(s){
 if(!s.host)return;const c=s.host.config;
 for(const [id,k] of [['duration','duration'],['maxPrompts','max_prompts'],['rubric','rubric'],['questionSelect','question_id']])$(id).value=c[k];
 for(const [id,k] of [['rehearsal','rehearsal'],['pauseLifelines','pause_lifelines'],['suggestions','suggestions'],['showAverage','show_live_average'],['rubricApproved','rubric_approved'],['toolkitApproved','toolkit_approved']])$(id).checked=c[k];
 $('toolkit').value=JSON.stringify(c.toolkit,null,2);$('notes').value=s.host.notes||'';
}
function loadCase(){if(state?.host){$('caseJSON').value=JSON.stringify(state.host.config.cases[Number($('editCharacter').value)||0],null,2);}}
$('editCharacter').addEventListener('change',loadCase);
document.addEventListener('click',ev=>{
 const b=ev.target.closest('button');if(!b)return;
 if(b.dataset.op)action(b.dataset.op).catch(e=>say(e.message,true));
 if(b.dataset.life){
  const p=view==='team'?api('/api/lifeline',{round_id:state.round.id,name:b.dataset.life}):action('lifeline',{name:b.dataset.life});
  p.then(poll).catch(e=>say(e.message,true));
 }
 if(b.dataset.moderate)action('moderate',{id:b.dataset.moderate,status:b.dataset.status}).catch(e=>say(e.message,true));
});
form('loginForm',async()=>{await api('/api/login',{password:$('password').value});$('password').value='';await poll();});
bind('logout',async()=>{await api('/api/logout',{});await poll();});
form('prepareForm',()=>action('prepare',{case_id:Number($('character').value),team:$('teamName').value}));
bind('counterMode',()=>action('prompt_mode',{mode:state.round.prompt_control==='manual'?'automatic':'manual'}));
bind('minusPrompt',()=>action('prompt_adjust',{delta:-1,expected_used:state.round.used}));
bind('plusPrompt',()=>action('prompt_adjust',{delta:1,expected_used:state.round.used}));
bind('resetPrompts',()=>action('prompt_reset',{expected_used:state.round.used}));
bind('manual',()=>action('manual',{enabled:!state.host.manual}));
bind('averageToggle',()=>action('show_average',{show:!state.round.show_average}));
bind('rotate',()=>{if(confirm('Replace group link and invalidate current group access?'))return action('rotate_links',{role:'team'});});
form('manualForm',async()=>{await action('manual_reply',{text:$('manualText').value,techniques:[]});$('manualText').value='';});
bind('cancelPending',()=>action('cancel_pending'));
form('markerForm',async()=>{await action('marker',{text:$('markerText').value});$('markerText').value='';});
form('commentForm',async()=>{await api('/api/audience',{op:'comment',round_id:state.round.id,text:$('comment').value});$('comment').value='';say('Observation sent for faculty review.');});
form('chatForm',async()=>{
 const text=$('chatText').value;
 if(!chatRequest||chatRequest.text!==text||chatRequest.round_id!==state.round.id)chatRequest={round_id:state.round.id,text,request_id:crypto.randomUUID()};
 $('sendChat').disabled=true;
 await api(view==='host'?'/api/host/chat':'/api/chat',chatRequest);
 chatRequest=null;$('chatText').value='';await poll();
});
form('settingsForm',async()=>{
 const c={...state.host.config,duration:Number($('duration').value),max_prompts:Number($('maxPrompts').value),question_id:$('questionSelect').value,rubric:$('rubric').value,toolkit:JSON.parse($('toolkit').value)};
 for(const [id,k] of [['rehearsal','rehearsal'],['pauseLifelines','pause_lifelines'],['suggestions','suggestions'],['showAverage','show_live_average'],['rubricApproved','rubric_approved'],['toolkitApproved','toolkit_approved']])c[k]=$(id).checked;
 await action('config',c);say('Workshop settings saved.');
});
form('caseForm',async()=>{const c=JSON.parse($('caseJSON').value);await action('case_save',{...c,case_id:Number($('editCharacter').value)});loadCase();say('Character saved. Approval reflects faculty review, not automatic video verification.');});
$('importFile').addEventListener('change',async()=>{
 try{const file=$('importFile').files[0];if(!file)return;if(file.size>350000)throw new Error('Setup file too large');const obj=JSON.parse(await file.text());await action('import_config',{config:obj.config||obj});loadSettings(state);say('v3 setup imported.');}catch(e){say(e.message,true);}
});
form('importTranscriptForm',()=>action('import_transcript',{entries:JSON.parse($('transcriptJSON').value)}));
bind('evaluate',async()=>{await api('/api/evaluate',{round_id:state.round.id});await poll();});
bind('approveAI',()=>action('approve_ai'));
form('notesForm',()=>action('notes',{notes:$('notes').value}));
bind('csv',()=>{
 const blob=new Blob([F.csv(state.round.feedback.timeline)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='audience-timeline-'+state.round.id+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
});
$('videoFile').addEventListener('change',()=>{
 const file=$('videoFile').files[0];if(!file)return;
 if(videoObject)URL.revokeObjectURL(videoObject);videoObject=URL.createObjectURL(file);$('video').src=videoObject;$('video').hidden=false;$('videoFrame').hidden=true;$('videoFrame').removeAttribute('src');$('videoStatus').textContent='Local playback only. This file is not uploaded.';
});
$('video').addEventListener('error',()=>{$('videoStatus').textContent='This browser cannot play that file. Use an approved compatible MP4 or open the source video separately.';});
bind('loadVideo',()=>{
 const url=new URL($('videoURL').value);
 if(url.protocol!=='https:'||url.hostname!=='mctools-my.sharepoint.com'||url.username||url.password)throw new Error('Use the approved mctools-my.sharepoint.com HTTPS embed address.');
 $('video').pause();$('video').hidden=true;$('videoFrame').src=url.href;$('videoFrame').hidden=false;$('videoStatus').textContent='SharePoint sign-in and source embedding permissions may be required. Playback cannot be verified automatically.';
});
window.addEventListener('offline',()=>{online=false;say('Offline: dial submission disabled until reconnect.',true);drawDial();});
window.addEventListener('online',poll);document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll();});
poll();setInterval(poll,1500);setInterval(flush,300);
