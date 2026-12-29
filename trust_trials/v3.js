/* v3 workshop client: no provider keys, defaults, or scoring in the browser. */
'use strict';
const F=TrustFeedback,$=id=>document.getElementById(id),E=F.escapeHTML;
const view=({'/host':'host','/screen':'screen','/team':'team'})[location.pathname]||'audience';
const box=new F.RatingOutbox();
let state=null,roundID=null,fetching=false,sending=false,online=false,active=false,lastGraph='',videoObject=null,chatRequest=null;
function say(text,error=false){$('notice').textContent=text;$('notice').classList.toggle('error',error);if(!$('login').hidden){$('loginStatus').textContent=text;$('loginStatus').classList.toggle('error',error);}}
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
function hidden(id,hide){$(id).hidden=hide;if(id==='login'){document.body.classList.toggle('tt-login-active',!hide);if(hide){$('password').type='password';$('tt-show-password').setAttribute('aria-pressed','false');$('tt-show-password').setAttribute('aria-label','Show password');}}}
function drawDial(){
 const v=box.value;
 // A visible midpoint handle is an invitation to interact, not a submitted rating.
 $('needle').setAttribute('transform','rotate('+((v??50)*1.8)+' 170 170)');
 $('needle').style.visibility='visible';$('dialNumber').textContent=v===null?'Not rated':v;$('dial').classList.toggle('unrated',v===null);
 if(v===null)$('dial').removeAttribute('aria-valuenow');else $('dial').setAttribute('aria-valuenow',v);
 $('dial').setAttribute('aria-valuetext',v===null?'Not rated':v+' out of 100');
 $('dial').setAttribute('aria-disabled',String(!online||!box.open));
 $('withdraw').disabled=!online||!box.open||(box.value===null&&!box.dirty);
 $('ratingStatus').textContent=!online?'Offline: ratings are not being sent. Reconnect before adjusting.':box.dirty?'Saving your latest position...':box.saved===null?(box.open?'Drag the white knob to rate. No rating submitted yet.':'Waiting for the debrief. Drag the white knob when ratings open.'):('Saved: '+box.saved+'/100. Your last value stays active.');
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
 // Transcript presentation is rendered by the experiment layout below.
 $('sendChat').disabled=!online||r.phase!=='live'||r.paused||r.busy||r.manual_pending||r.used>=r.max_prompts||!!r.lifeline;
 $('chatStatus').textContent=r.error||(r.busy?'Character response in progress...':r.manual_pending?'Faculty response pending.':'Only built-in messages are captured automatically.');
 $('commentForm').hidden=!s.suggestions_enabled||!['live','scoring','debrief'].includes(r.phase);
 $('comments').innerHTML=r.comments.map(c=>'<p>'+E(c.text)+'</p>').join('')||'<p>No observations yet.</p>';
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
  if(!document.body.classList.contains('tt-control-room')) $('queue').innerHTML=h.queue.map(c=>'<article><p>'+E(c.text)+' ['+E(c.status)+']</p><button type="button" data-moderate="'+c.id+'" data-status="approved">Approve</button> <button type="button" data-moderate="'+c.id+'" data-status="rejected">Hide</button></article>').join('');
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
 for(const [id,k] of [['rehearsal','rehearsal'],['pauseLifelines','pause_lifelines'],['reactions','reactions'],['suggestions','suggestions'],['showAverage','show_live_average'],['rubricApproved','rubric_approved'],['toolkitApproved','toolkit_approved']])$(id).checked=c[k];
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
form('loginForm',async()=>{const button=$('tt-login-submit');if(button.disabled)return;button.disabled=true;button.textContent='Signing In...';$('loginForm').setAttribute('aria-busy','true');try{await api('/api/login',{password:$('password').value});$('password').value='';await poll();}finally{button.disabled=false;button.textContent='Sign In';$('loginForm').removeAttribute('aria-busy');}});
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
form('commentForm',async()=>{await api('/api/audience',{op:'comment',round_id:state.round.id,text:$('comment').value});$('comment').value='';say('Comment posted to the Peanut Gallery.');});
form('chatForm',async()=>{
 const text=$('chatText').value;
 if(!chatRequest||chatRequest.text!==text||chatRequest.round_id!==state.round.id)chatRequest={round_id:state.round.id,text,request_id:crypto.randomUUID()};
 $('sendChat').disabled=true;
 await api(view==='host'?'/api/host/chat':'/api/chat',chatRequest);
 chatRequest=null;$('chatText').value='';await poll();
});
form('settingsForm',async()=>{
 const c={...state.host.config,duration:Number($('duration').value),max_prompts:Number($('maxPrompts').value),question_id:$('questionSelect').value,rubric:$('rubric').value,toolkit:JSON.parse($('toolkit').value)};
 for(const [id,k] of [['rehearsal','rehearsal'],['pauseLifelines','pause_lifelines'],['reactions','reactions'],['suggestions','suggestions'],['showAverage','show_live_average'],['rubricApproved','rubric_approved'],['toolkitApproved','toolkit_approved']])c[k]=$(id).checked;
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

/* Approved experiment dashboard. Layout only; original requests, auth and outbox retained. */
const TTIcons={
 flask:'<path d="M14 3h12M17 3v14L7 34q-3 6 4 6h18q7 0 4-6L23 17V3"/><path d="M12 28h16"/><circle cx="17" cy="31" r="2"/><circle cx="23" cy="35" r="2"/><circle cx="20" cy="24" r="1"/>',
 person:'<circle cx="20" cy="11" r="6"/><path d="M8 34v-5q0-10 12-10t12 10v5z"/>',
 people:'<circle cx="16" cy="11" r="6"/><path d="M5 33v-5q0-10 11-10t11 10v5zM27 6q10 0 7 10M30 21q8 2 7 12"/>',
 robot:'<rect x="5" y="12" width="30" height="23" rx="6"/><path d="M20 12V5M16 5h8M1 19v10M39 19v10M12 28h16"/><circle cx="13" cy="21" r="2"/><circle cx="27" cy="21" r="2"/>',
 chat:'<path d="M8 29 3 37l13-5q21 4 21-14Q37 4 20 4T3 18q0 7 5 11z"/><path d="M11 18h2m5 0h2m5 0h2"/>',
 graph:'<path d="M5 5v30h31M9 27l9-10 8 5L36 8M28 8h8v8"/>',
 qr:'<path d="M4 4h11v11H4zM25 4h11v11H25zM4 25h11v11H4zM24 22h6v7h6v7H24zM20 4v12M4 20h15v16M29 19h7"/>',
 cross:'<path d="M14 4h12v10h10v12H26v10H14V26H4V14h10z"/>',
 star:'<path d="m20 2 5 10 11-5-5 12 7 7-12 1-6 11-5-11-12-1 7-7L5 7l11 5z"/>',
 scope:'<path d="M5 5v12q0 14 13 14t13-10v-4M2 5h6m7 0h6M18 5v12q0 6-6 6T5 17"/><circle cx="31" cy="12" r="5"/>',
 phone:'<path d="m8 4 7 9-5 5q5 10 13 13l5-5 9 6-5 7Q10 37 2 12z"/>',
 book:'<path d="M20 8Q9 1 3 5v28q9-3 17 4 8-7 17-4V5q-6-4-17 3v29"/>',
 send:'<path d="m3 17 34-13-12 34-7-14zM18 24 37 4"/>'
};
function ttIcon(name){return '<svg class="tt-icon" viewBox="0 0 40 44" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+TTIcons[name]+'</svg>';}
function ttNode(tag,id,html=''){const n=document.createElement(tag);if(id)n.id=id;n.innerHTML=html;return n;}
let ttTab='bot',ttAudienceTab='meter',ttRound=null,ttRevealed=false,ttChatKey='';
function ttBuild(){
 document.body.dataset.view=view;
 const w=$('workshop'),hero=w.querySelector('.hero'),header=document.querySelector('header');
 header.innerHTML='<a class="tt-brand" href="/" aria-label="Trust Trials audience">'+ttIcon('flask')+'<span><b>TRUST TRIALS</b><em>THE DEBRIEFING EXPERIMENT</em></span></a>';
 hero.prepend(header);hero.classList.add('tt-top');
 const team=ttNode('div','tt-team','<small>TEAM / ROUND</small>');team.append($('group'));hero.append(team);
 const clock=ttNode('div','tt-clock');clock.append($('timer'),$('phase'));hero.append(clock);
 const prompts=ttNode('div','tt-prompts','<small>PROMPTS REMAINING</small><div id="tt-lights" aria-hidden="true"></div>');prompts.append($('prompts'));hero.append(prompts);
 hero.append(ttNode('div','tt-mayo','<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALQAAADcAQMAAADjpBlGAAAABlBMVEUAAAD///+l2Z/dAAAAAXRSTlMAQObYZgAABElJREFUeNrtmE2u3EQQx39dNhkvRopZkQVofIQsWRFzkxwhN5jmBhwhN6G5SSO9xdugOFEknMHjYtEf7p6ZB48gFITSm7H/U11VXV9dZbhczQog8MLCwbLzuwWjfG1cwAEG6EAQ5SXPIz6G//oFwFj2G/0IPauhXSVgEphYoAOgBRPxPopQbLd0gE18TKSEuadjDHiXRNixZzifov60SbpjmHivdkh82kgywDiRzhX+s+D70ePxfcBMkGACq7ACbQ9GYeos1jEl3AZGdo6PXcTHAWQFvsjWlqQ7uHERBcuc8AFoF4C1prcWYFip+ExfAh0eZSnxuVNgrrwsEHVh6rFziS8t0E8AE1i6iK+RbZetkPSZYThMGZwDrvG1BbAjfbbPlIOl5uO3ZzcwTOk52xToGTO926LC7431EfcWg5Eczy7ivwAa1ZpKuYXf5jLeILtzCefJ+BrddoZTgbdZK8t9wL2P+xnw8COvubkGPq9/sJ6q5Qgc7Xfwwh0cO7UIz3kV8mX8HmAY+JZXCC7WjS22HHvEwJOEjym8BJEYZ5unBAzSFrHZ5xCw0nEZ4x0wSq9SIdCrMMhwUjuUCQMntQjzlm1h5zDjEKYYWGTFJryX0fNmrA42et6MAryjPhi8Q4pcTgdzgNjbVi7zAt9nIRU+dQV9wWhub/Mp3ir6xdymXzeiCtfN4jV/u+lZnctlawgj++1g8XePAM1VojaIG+h9PnBk1nuhLxJ5jmEx9OL3haWXULFwk9A0eI7qc5mfmgYv01bDcyVdQObiEtoqlpOlrJG4KMTKCuda/TMoorYU4AOzE8Jr7gtPAhFp1stYMPq56nxej14vNCzYxSd/macP1Jl/CX9rjAldghpjjEl9xZRT7pSTQ3JVsFVyfEr9/yd4VZHbouIdQc/tp9Uz31g/qLG7t1/9eklvscD7x/LX/479/UfzWbZ2R267Mc13f8H/Vj+g1a0kuVOvu5Q8J5pyOvqzvuJ6jWEumLs0C+lDfEz5sluAdTcD2izkuaC4Tm3Vn8jW6+VrU7LWM+DySCNJWr81ZGvAFQsMU2q82qznGLq81FUmRY4eVnXA098XOKS50vVgcKkhG9Lwd5hBFWCnS9ge8AV0BWh0AU3z8lQNQ01uS3Zq0aCELuyyVRv1aBB2XDik7wysPGti0+GEl5s3j+tTDUwP+rPOxU3yk9oo6jfd4uOgqkmUhp0ClA1N1T2Zkn7d/K62CNBTsfWQ6HeqxazK/Tl5/EOc7kJkf7jLW7+5K+Mqp8Z8V8ebKyeDMg7Hj8r3frrA/fD3+EwxDv1j5XY5tSp8vlUkUjJdl8XYbW4dplSpKFf4+kA9CUnTrdfnHfOnqrqeD2VKbLh7du2ElByov6KfBBqu8dlY2mroShHoONxoqI1OHNcbFtfFFClRnKt5wi3cMxeldMPv4eYXiZwSF/Tnh+rtuN2CV4P5rWXWB2LpefH8B96MlQX93QCjAAAAAElFTkSuQmCC" alt="Mayo Clinic" width="60" height="73">'));
 const roles=['Nephrologist','EM Attending','EM Resident','Dialysis RN','Paramedic','RRT RN'];
 const icons=['person','scope','person','cross','star','cross'];
 const chars=ttNode('nav','tt-characters');chars.setAttribute('aria-label','Video characters');
 roles.forEach((role,i)=>{const b=ttNode('button','tt-role-'+i,ttIcon(icons[i])+'<span>'+role+'</span>');b.type='button';b.dataset.case=String(i);chars.append(b);});
 hero.after(chars);
 const tabs=ttNode('div','tt-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Presenter views');
 for(const [key,label,icon] of [['bot','Bot Window','robot'],['qr','QR Code','qr'],['graph','Trust Score Graph','graph']]){
  const b=ttNode('button','tt-tab-'+key,ttIcon(icon)+label);b.type='button';b.dataset.tab=key;b.setAttribute('role','tab');tabs.append(b);
 }
 const desk=ttNode('div','tt-desk');desk.append(tabs,$('transcriptPanel'));
 const join=ttNode('section','tt-join');join.append($('projector').querySelector('.join'));desk.append(join,$('graphPanel'));
 // Keep comments connected until the full-width workspace is attached.
 const side=ttNode('div','tt-side');side.append($('projector'));
 const workspace=ttNode('div','tt-workspace');workspace.append(desk,side,$('commentsPanel'));w.append(workspace);
 const average=$('projector'),heading=ttNode('h2',null,'TRUST PULSE');average.prepend(heading);
 const metric=ttNode('div','tt-metric'),question=ttNode('div','tt-metric-question');question.append($('projectQuestion'));
 const ring=ttNode('div','tt-ring','<svg viewBox="0 0 160 160" aria-hidden="true"><defs><linearGradient id="tt-ring-gradient"><stop stop-color="#ffed00"/><stop offset="1" stop-color="#00e742"/></linearGradient></defs><circle cx="80" cy="80" r="68" fill="none" stroke="url(#tt-ring-gradient)" stroke-width="14"/></svg>');ring.append($('average'));ring.append(ttNode('span',null,'/100'));
 const count=ttNode('div','tt-count',ttIcon('people'));count.append(ttNode('strong','tt-contributors','0'),ttNode('span',null,'responding'),$('count'));
 metric.append(question,ring,count);average.append(metric);
 $('commentsPanel').querySelector('h2').innerHTML=ttIcon('chat')+'PEANUT GALLERY <span>— LIVE AUDIENCE COMMENTS</span><small id="tt-live">LIVE</small>';
 $('transcriptPanel').querySelector('h2').id='tt-bot-heading';
 $('chatText').placeholder='Type a message to Simon…';
 $('sendChat').innerHTML=ttIcon('send');$('sendChat').setAttribute('aria-label','Send to character');$('sendChat').title='Send to character';
 const foot=ttNode('div','tt-footer');
 const life=ttNode('div','tt-lifeline-bar');
 for(const [key,label,icon] of [['audience','Audience','people'],['friend','Friend','phone'],['toolkit','Toolkit','book']]){
  const b=ttNode('button','tt-life-'+key,ttIcon(icon)+label);b.type='button';b.dataset.quickLife=key;life.append(b);
 }
 foot.append(life);
 const bottom=ttNode('div','tt-bottom');bottom.append($('notice'),$('mode'));bottom.append(ttNode('span',null,'IMSH · Fictional simulation, not an assessment of professional competence'));
 foot.append(bottom);workspace.after(foot);
 const audienceTabs=ttNode('div','tt-audience-tabs');audienceTabs.setAttribute('role','tablist');audienceTabs.setAttribute('aria-label','Audience views');
 for(const [key,label,icon] of [['meter','Trust Meter','graph'],['gallery','Peanut Gallery','chat']]){
  const b=ttNode('button','tt-audience-'+key,ttIcon(icon)+label);b.type='button';b.dataset.audienceTab=key;b.setAttribute('role','tab');audienceTabs.append(b);
 }
 $('audience').before(audienceTabs);
 const gallery=ttNode('section','tt-gallery-panel');
 const privacy=$('commentForm').nextElementSibling;gallery.append($('commentForm'));if(privacy)gallery.append(privacy);
 $('audience').after(gallery);
 if(view==='audience')gallery.prepend($('commentsPanel'));
 $('audience').prepend(ttNode('h3',null,'LIVE RATING'));
 const svg=$('dial').querySelector('svg');
 svg.insertAdjacentHTML('afterbegin','<defs><linearGradient id="tt-dial-gradient"><stop stop-color="#ff355b"/><stop offset=".5" stop-color="#ffe600"/><stop offset="1" stop-color="#00dc35"/></linearGradient></defs>');
 $('needle').innerHTML='<circle cx="30" cy="170" r="16"/>';
 $('dialNumber').setAttribute('y','147');svg.insertAdjacentHTML('beforeend','<text class="tt-out-of" x="170" y="179" text-anchor="middle">/100</text>');
 const focus=ttNode('p','tt-focus',ttIcon('people')+'Focus on what is said and done in the conversation.');$('ratingStatus').before(focus);
 const help=ttNode('details','tt-rating-help','<summary>Rating guidance & privacy</summary>');help.append($('scope'),$('dialHelp'));$('withdraw').after(help);
 // Keep private controls and setup outside the projected dashboard.
 w.append($('learning'),$('faculty'),$('videoPanel'));
 $('videoPanel').hidden=view!=='host';
}
ttBuild();
function ttSelectTabs(){
 const display=view!=='audience';
 $('tt-workspace').hidden=!display;$('tt-characters').hidden=view!=='host';$('tt-tabs').hidden=view!=='host';
 $('tt-audience-tabs').hidden=display;$('tt-gallery-panel').hidden=display||ttAudienceTab!=='gallery';
 $('audience').hidden=display||ttAudienceTab!=='meter';
 if(display){
  $('transcriptPanel').hidden=ttTab!=='bot';$('tt-join').hidden=ttTab!=='qr';
  $('graphPanel').hidden=ttTab!=='graph'||!state?.round.feedback.graph_revealed;
 }
 for(const key of ['bot','qr','graph']){$('tt-tab-'+key).setAttribute('aria-selected',String(ttTab===key));$('tt-tab-'+key).tabIndex=ttTab===key?0:-1;}
 for(const key of ['meter','gallery']){$('tt-audience-'+key).setAttribute('aria-selected',String(ttAudienceTab===key));$('tt-audience-'+key).tabIndex=ttAudienceTab===key?0:-1;}
}
const ttOriginalRender=render;
render=function(s){
 const scroll=$('transcript').scrollTop,nearBottom=scroll+$('transcript').clientHeight>=$('transcript').scrollHeight-50;
 ttOriginalRender(s);
 const r=s.round,f=r.feedback;
 if(ttRound!==r.id){ttRound=r.id;ttTab='bot';ttRevealed=false;ttChatKey='';}
 if(f.graph_revealed&&!ttRevealed){ttTab='graph';ttRevealed=true;}
 $('tt-team').querySelector('small').textContent='TEAM / SCENARIO - ROUND '+r.number;
 $('group').textContent=r.case.character+' - '+r.team;
 $('timer').textContent=F.fmt(r.remaining);
 $('phase').textContent=r.paused?'paused':r.phase==='scoring'?'Debrief ended':r.phase;
 $('prompts').textContent=(r.max_prompts-r.used)+' prompts left · '+(r.phase==='ready'?'Prepare':r.prompt_control);
 $('tt-lights').innerHTML=Array.from({length:r.max_prompts},(_,i)=>'<i class="'+(i<r.max_prompts-r.used?'on':'')+'"></i>').join('');
 $('average').textContent=f.average===null?(f.count?'Hidden':'—'):f.average.toFixed(1);
 $('tt-ring').classList.toggle('empty',f.average===null);
 $('tt-contributors').textContent=f.count;
 $('tt-live').textContent=r.rating_open?'LIVE':'PAUSED';
 for(const id of ['question','projectQuestion']){
  $(id).innerHTML=E(f.question.text).replace(/(this character will respond constructively|how confident)/g,'<mark>$1</mark>');
 }
 $('tt-bot-heading').textContent='LIVE BOT WINDOW';
 $('tt-tab-graph').disabled=!f.graph_revealed;
 $('tt-tab-graph').title=f.graph_revealed?'Review audience perception over time':'Available after faculty reveals the timeline';
 for(const b of $('tt-characters').children){
  const selected=Number(b.dataset.case)===Number(r.case_id)||b.querySelector('span').textContent===r.case.character;
  b.setAttribute('aria-pressed',String(selected));b.disabled=view!=='host'||r.phase==='live'||r.busy;
  b.title=view==='host'?'Select for the next round':'Faculty selects the character';
 }
 const key=JSON.stringify(r.chat);
 if(key!==ttChatKey){
  $('transcript').innerHTML=r.chat.map(m=>'<article class="transcriptEntry '+(m.role==='user'?'team':'bot')+'">'+ttIcon(m.role==='user'?'people':'robot')+'<div><strong>'+E(m.role==='user'?'Team':'Simon ('+r.case.character+')')+'</strong><p>'+E(m.text)+'</p></div></article>').join('');
  ttChatKey=key;
 }
 $('transcript').scrollTop=nearBottom?$('transcript').scrollHeight:scroll;
 for(const name of ['audience','friend','toolkit']){
  const b=$('tt-life-'+name);b.disabled=!['host','team'].includes(view)||r.lifelines[name]||r.phase!=='live'||r.busy||r.manual_pending||!!r.lifeline;
 }
 $('videoPanel').hidden=view!=='host';
 ttTab=r.projector_view||'bot';
 ttSelectTabs();
 if(view==='screen'){
  $('comments').innerHTML=r.comments.slice(-4).map(c=>'<p title="'+E(c.text)+'">'+E(c.text)+'</p>').join('')||'<p>No observations yet.</p>';
 }
};
document.addEventListener('click',ev=>{
 const b=ev.target.closest('button');if(!b)return;
 if(b.dataset.tab&&view==='host')action('projector_view',{display:b.dataset.tab}).catch(e=>say(e.message,true));
 if(b.dataset.audienceTab){ttAudienceTab=b.dataset.audienceTab;ttSelectTabs();}
 if(b.dataset.case&&view==='host'){$('character').value=b.dataset.case;$('character').focus();$('prepareForm').scrollIntoView({block:'center',behavior:'smooth'});}
 if(b.dataset.quickLife){
  const name=b.dataset.quickLife;
  const p=view==='team'?api('/api/lifeline',{round_id:state.round.id,name}):action('lifeline',{name});
  p.then(poll).catch(e=>say(e.message,true));
 }
});
document.addEventListener('keydown',ev=>{
 if(!['ArrowLeft','ArrowRight','Home','End'].includes(ev.key))return;
 const b=ev.target.closest('[role=tab]');if(!b)return;
 const tabs=[...b.parentElement.querySelectorAll('[role=tab]:not(:disabled)')],index=tabs.indexOf(b);
 const next=ev.key==='Home'?tabs[0]:ev.key==='End'?tabs.at(-1):tabs[(index+(ev.key==='ArrowRight'?1:tabs.length-1))%tabs.length];
 ev.preventDefault();next.click();next.focus();
});
ttSelectTabs();

poll();setInterval(poll,1500);setInterval(flush,300);


/* Local, consent-based browser-tab mirror. No upload or transcript capture. */
(function ttInstallMirror(){
 if(view==='audience')return;
 const panel=$('transcriptPanel'),desk=$('tt-desk');
 const bar=ttNode('div','tt-share-controls',
  '<button type="button" id="tt-share-start">Share a Bot Tab</button><button type="button" id="tt-share-stop" disabled>Stop Sharing</button><button type="button" id="tt-share-enlarge" aria-pressed="false">Enlarge</button>');
 const status=ttNode('p','tt-share-status','Choose the character browser tab to mirror here. Sharing stays local; external chat is not captured.');
 status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const video=ttNode('video','tt-bot-mirror');video.autoplay=true;video.muted=true;video.playsInline=true;video.hidden=true;
 video.setAttribute('aria-label','Shared character browser tab');
 $('tt-bot-heading').after(bar,status,video);
 const faculty=ttNode('a','tt-faculty-link','Faculty controls');
 faculty.href='/host';faculty.target='_blank';faculty.rel='noopener';$('tt-lifeline-bar').append(faculty);
 const style=ttNode('style');
 style.textContent='#tt-share-controls{display:flex;flex-wrap:wrap;gap:6px;flex:0 0 auto;margin:6px 0}#tt-share-controls button{font-size:14px;min-height:36px;padding:4px 10px}#tt-share-status{font-size:12px;color:#bed3df;margin:0 0 6px;flex:0 0 auto}#tt-bot-mirror{width:100%;height:0;min-height:100px;flex:1 1 0;aspect-ratio:auto;object-fit:contain;background:#000;border-radius:10px}#transcriptPanel.tt-mirroring #transcript,#transcriptPanel.tt-mirroring #chatForm,#transcriptPanel.tt-mirroring #chatStatus,#transcriptPanel.tt-mirroring #teamLifelines{display:none!important}#tt-faculty-link{margin-left:auto;align-self:center;padding:4px 8px;font-size:14px}#tt-desk.tt-expanded{position:fixed;inset:16px;z-index:1000;background:var(--panel);min-height:0;max-height:none;box-shadow:0 0 0 30px #00101fee}#tt-desk.tt-expanded #transcriptPanel{min-height:0;overflow:auto}#tt-desk.tt-expanded #transcript{flex:1;max-height:none}@media(max-width:800px){#tt-bot-mirror{height:300px;flex:0 0 auto}}';
 document.head.append(style);
 let stream=null,pending=false,generation=0;
 const start=$('tt-share-start'),stop=$('tt-share-stop'),enlarge=$('tt-share-enlarge');
 function expanded(value){desk.classList.toggle('tt-expanded',value);enlarge.setAttribute('aria-pressed',String(value));enlarge.textContent=value?'Restore':'Enlarge';}
 function cleanup(message){
  generation++;pending=false;
  const old=stream;stream=null;
  if(old)old.getTracks().forEach(t=>t.stop());
  video.srcObject=null;video.hidden=true;panel.classList.remove('tt-mirroring');
  start.disabled=false;stop.disabled=true;status.textContent=message;
 }
 start.addEventListener('click',async()=>{
  if(pending||stream)return;
  if(!navigator.mediaDevices?.getDisplayMedia){status.textContent='Tab sharing requires a supported desktop browser over HTTPS. Use Chrome or Edge.';return;}
  pending=true;const token=++generation;start.disabled=true;stop.disabled=false;
  status.textContent='Select the character tab in the browser sharing dialog. Share only content intended for the audience.';
  try{
   const selected=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false,preferCurrentTab:false,selfBrowserSurface:'exclude'});
   if(token!==generation){selected.getTracks().forEach(t=>t.stop());return;}
   const track=selected.getVideoTracks()[0];
   if(!track||track.readyState==='ended'){selected.getTracks().forEach(t=>t.stop());throw new Error('No active video track');}
   stream=selected;pending=false;video.srcObject=selected;video.hidden=false;panel.classList.add('tt-mirroring');
   if(view==='host')action('projector_view',{display:'bot'}).catch(e=>say('Tab captured, but projector view could not be selected: '+e.message,true));
    track.addEventListener('ended',()=>{if(stream===selected)cleanup('Sharing ended. The built-in conversation is visible again.');},{once:true});
   status.textContent='Mirroring the selected tab locally. External chat is not automatically recorded or transcribed.';
   try{await video.play();}catch(_){status.textContent='Tab selected, but playback could not start. Stop sharing and try again.';}
  }catch(error){
   if(token!==generation)return;
   cleanup(error.name==='NotAllowedError'||error.name==='AbortError'?'Sharing canceled or permission declined. Choose Share a Bot Tab to try again.':'Could not share the tab. Check browser and operating-system screen-recording permissions, then try again.');
  }
 });
 stop.addEventListener('click',()=>cleanup('Sharing stopped. The built-in conversation is visible again.'));
 enlarge.addEventListener('click',()=>{if(view==='host')action('projector_expand',{expanded:!state.round.projector_expanded}).catch(e=>say(e.message,true));});
 document.addEventListener('keydown',ev=>{if(ev.key==='Escape'){expanded(false);}});
 window.addEventListener('pagehide',()=>cleanup('Sharing stopped.'));
})();

/* Restore the original phone reactions without changing rating data. */
(function installAudienceReactions(){
 const kinds={applause:['👏','Applause'],heart:['💜','Heart'],idea:['💡','Idea'],tomato:['🍅','Tomato']};
 const panel=ttNode('section','tt-reactions','<h3>Send a reaction</h3><div id="tt-reaction-buttons"></div><p id="tt-reaction-status" role="status" aria-live="polite"></p>');
 for(const [kind,[symbol,label]] of Object.entries(kinds)){
  const b=ttNode('button',null,symbol);b.type='button';b.dataset.reaction=kind;b.setAttribute('aria-label',label);b.title=label;$('tt-reaction-buttons')?.append(b);
  // The panel is not attached yet.
  panel.querySelector('#tt-reaction-buttons').append(b);
 }
 $('tt-audience-tabs').after(panel);panel.hidden=view!=='audience';
 const layer=ttNode('div','tt-reaction-layer');layer.setAttribute('aria-hidden','true');document.body.append(layer);
 let seen=new Set(),rid=null,inFlight=false;
 const original=render;
 function update(s){
  if(rid!==s.round.id){rid=s.round.id;seen.clear();layer.replaceChildren();}
  const enabled=online&&s.reactions_enabled&&!['ready','complete'].includes(s.round.phase);
  for(const b of panel.querySelectorAll('button'))b.disabled=!enabled||inFlight;
  $('tt-reaction-status').textContent=!online?'Reconnect to send reactions.':!s.reactions_enabled?'Reactions disabled by faculty.':enabled?'Tap a reaction. Keep it supportive; limited to two every three seconds.':'Reactions open when the round starts.';
  if(s.host){
   $('reactionToggle').textContent=s.reactions_enabled?'Disable audience reactions':'Enable audience reactions';
   if(document.activeElement!==$('reactions'))$('reactions').checked=s.reactions_enabled;
  }
  if(!s.reactions_enabled||['ready','complete'].includes(s.round.phase)){layer.replaceChildren();return;}
  const items=s.reactions||[];
  const current=new Set(items.map(x=>x.id));
  for(const reaction of items){
   if(seen.has(reaction.id)||!kinds[reaction.kind])continue;
   const span=ttNode('span',null,kinds[reaction.kind][0]);span.className='tt-floating-reaction';
   span.style.left=(10+Math.random()*80)+'%';layer.append(span);setTimeout(()=>span.remove(),4200);
  }
  seen=current;
 }
 render=function(s){original(s);update(s);};
 panel.addEventListener('click',async ev=>{
  const b=ev.target.closest('[data-reaction]');if(!b||b.disabled||inFlight||!state)return;
  inFlight=true;update(state);
  try{await api('/api/audience',{op:'reaction',kind:b.dataset.reaction,round_id:state.round.id});await poll();}
  catch(e){$('tt-reaction-status').textContent=e.message;}
  finally{inFlight=false;for(const x of panel.querySelectorAll('button'))x.disabled=!online||!state?.reactions_enabled||['ready','complete'].includes(state?.round.phase);}
 });
 bind('reactionToggle',()=>action('switches',{reactions:!state.reactions_enabled,suggestions:state.suggestions_enabled}));
 if(state)update(state);
})();

/* Projector controls live in the private faculty panel, never over the bot. */
(function installProjectorControls(){
 if(view==='audience')return;
 const panel=ttNode('section','tt-projector-controls','<h3>Projector display & bot sharing</h3><p>Select Bot Window, QR Code, or the released Trust Score Graph. Prepare the team and scenario below. Use Open projector below to connect the display, then Share a Bot Tab. Keep this control tab open. Sharing stays local to this computer.</p>');
 panel.append($('tt-tabs'),$('tt-share-controls'),$('tt-share-status'),$('tt-characters'));
 $('faculty').querySelector('h2').after(panel);
 if(view!=='host')panel.hidden=true;
 const original=render;
 render=function(s){
  original(s);
  $('tt-desk').classList.toggle('tt-expanded',view==='screen'&&!!s.round.projector_expanded);
  $('tt-share-enlarge').textContent=s.round.projector_expanded?'Restore projector':'Enlarge projector';
  $('tt-share-enlarge').setAttribute('aria-pressed',String(!!s.round.projector_expanded));
 };
})();

/* Reuse the original local tab capture. The faculty-opened, same-origin
   projector attaches that very MediaStream directly: no WebRTC relay. */
(function installDirectProjectorMirror(){
 if(!['host','screen'].includes(view))return;
 const video=$('tt-bot-mirror'),panel=$('transcriptPanel');
 const status=$('tt-share-status');
 if(view==='host'){
  const open=ttNode('button','tt-open-projector','Open projector');
  open.type='button';$('tt-share-controls').prepend(open);
  // Only a same-origin child can read this reference. No stream is uploaded.
  window.ttGetProjectorStream=()=>video.srcObject;
  const launch=()=>{
   const child=window.open('/screen','trust-trials-projector');
   if(!child){status.textContent='Allow pop-ups for this site, then choose Open projector again.';return;}
   child.focus();
   status.textContent='Projector opened. Choose Share a Bot Tab and select the character tab. Keep this control panel open.';
  };
  open.addEventListener('click',launch);
  // The existing faculty quick link must open a connected window too.
  const link=$('facultyQuickLinks')?.querySelector('a[href="/screen"]');
  if(link)link.addEventListener('click',e=>{e.preventDefault();launch();});
  window.addEventListener('pagehide',()=>{delete window.ttGetProjectorStream;});
  return;
 }
 let attached=null;
 const hint=ttNode('p','tt-mirror-hint','To show a shared bot tab, open this projector using Open projector in the control panel.');
 $('tt-bot-heading').after(hint);
 function sync(){
  let stream=null;
  try{
   const owner=window.opener;
   if(owner&&!owner.closed&&owner.location.origin===window.location.origin&&typeof owner.ttGetProjectorStream==='function'){
    const candidate=owner.ttGetProjectorStream();
    if(candidate?.getVideoTracks().some(t=>t.readyState==='live'))stream=candidate;
    hint.textContent='Waiting for a bot tab. Choose Share a Bot Tab in the control panel.';
   }else{
    hint.textContent='To show a shared bot tab, open this projector using Open projector in the control panel.';
   }
  }catch(_){
   hint.textContent='Projector connection unavailable. Reopen using Open projector in the control panel.';
  }
  hint.hidden=!!stream;
  if(stream===attached)return;
  attached=stream;video.srcObject=stream;video.hidden=!stream;
  panel.classList.toggle('tt-mirroring',!!stream);
  if(stream)video.play().catch(()=>{
   hint.textContent='Playback was blocked. Click here to start the shared bot video.';hint.hidden=false;
  });
 }
 hint.addEventListener('click',()=>{
  if(attached)video.play().then(()=>{hint.hidden=true;}).catch(()=>{hint.textContent='Playback could not start. Stop sharing and try again from the control panel.';});
 });
 const timer=setInterval(sync,500);sync();
 window.addEventListener('pagehide',()=>{clearInterval(timer);attached=null;video.srcObject=null;});
})();


/* White control room. Host-only presentation; existing capture/auth APIs retained. */
(function installControlRoom(){
 if(view!=='host')return;
 document.body.classList.add('tt-control-room');
 const w=$('workshop'),faculty=$('faculty');
 const card=(id,title)=>ttNode('section',id,'<h2>'+title.replace(/^([1-5])  /,'<span class="cr-step">$1</span> ')+'</h2>');
 const room=ttNode('div','cr-room'),sidebar=ttNode('aside','cr-sidebar');
 const heading=ttNode('div','cr-heading','<div class="cr-wordmark">'+ttIcon('flask')+'<div><b>TRUST TRIALS</b><small>THE DEBRIEFING EXPERIMENT</small></div></div><div><h1>Control Room</h1><p>Facilitator Controls for Projector & Debrief</p></div>');
 const logo=$('tt-mayo').cloneNode(true);logo.id='cr-mayo';heading.append(logo);
 w.prepend(heading,room);room.append(sidebar,faculty);
 const preview=card('cr-preview',ttIcon('graph')+' Projector Preview <span class="cr-live-label">(Live)</span>');
 const viewport=ttNode('div','cr-preview-viewport'),stage=ttNode('div','cr-preview-stage');
 stage.setAttribute('aria-label','Live local projector preview');
 stage.append(w.querySelector('.tt-top'),$('tt-workspace'),$('tt-footer'));
 viewport.append(stage);preview.append(viewport,ttNode('p','cr-preview-note','Local preview of the selected projector content. Open Projector for the audience display.'));
 sidebar.append(preview);
 const links=card('cr-links',ttIcon('send')+' System Links');
 links.append($('facultyQuickLinks'));
 links.querySelector('strong').remove();
 links.querySelector('a[href="/host"]').textContent='Control panel (this page)';
 links.querySelector('a[href="/"]').textContent='Phone (Audience Response)';
 const copyRow=ttNode('p','cr-links-help','Use Projector to open the connected audience display.');
 links.append(copyRow);
 sidebar.append(links);
 const system=card('cr-system','System Status');
 system.append($('notice'),$('storage'),$('storageWarning'));sidebar.append(system);
 system.append($('logout'));
 const legacy=ttNode('details','cr-advanced','<summary>Settings, media, notes & exports</summary>');
 // Preserve every existing form and event listener by moving nodes, not cloning.
 for(const child of [...faculty.children])legacy.append(child);
 faculty.append(legacy);
 const moderation=ttNode('details','cr-moderation','<summary>'+ttIcon('chat')+' Peanut Gallery Comments <span id="cr-pending" class="cr-badge">0 comments</span></summary>');
 moderation.append(ttNode('p','cr-review-help','Comments appear automatically. Delete any comment below to remove it from the live display.'));
 const filter=ttNode('label',null,'Show comments<select id="cr-review-filter"><option value="approved">Live comments</option><option value="rejected">Previously hidden</option><option value="all">All comments</option></select>');
 moderation.append(filter,ttNode('p','cr-review-status'));
 $('cr-review-status')?.setAttribute('role','status'); // attached below
 moderation.append($('queue'));faculty.prepend(moderation);
 $('cr-review-status').setAttribute('role','status');
 $('cr-pending').setAttribute('aria-live','polite');
 const setup=card('cr-setup','1  Set Up Round');
 // Attach the card BEFORE moving the form: document lookups require connected nodes.
 faculty.append(setup);setup.append($('prepareForm'));
 $('character').parentElement.firstChild.textContent='Scenario / Character';
 $('teamName').parentElement.firstChild.textContent='Team / Debriefing group';
 $('teamName').setAttribute('placeholder','Enter a team name');
 $('prepareForm').prepend($('teamName').parentElement);
 const suggestions=ttNode('datalist','cr-team-options','<option value="Team A"></option><option value="Team B"></option><option value="Team C"></option><option value="Team D"></option>');
 $('teamName').setAttribute('list','cr-team-options');setup.append(suggestions);
 const debrief=card('cr-debrief','2  Control the Debrief');
 debrief.append(ttNode('div','cr-round-status'),$('controls'));
 const timing=ttNode('label',null,'Round duration<select id="cr-duration"><option value="180">3:00</option><option value="300">5:00</option><option value="420">7:00</option><option value="600">10:00</option></select>');
 debrief.append(timing,ttNode('p',null,'Change duration between rounds. Start, pause, resume and end using the controls above.'));
 const duo=ttNode('div','cr-duo');faculty.append(duo);
 const display=card('cr-display','3  Control the Projector Display');duo.append(display);
 display.append(ttNode('label',null,'Audience sees<select id="cr-display-select"><option value="bot">Live Bot Window</option><option value="qr">QR Code</option><option value="graph">Trust Score Graph</option></select>'),$('tt-open-projector'),$('tt-share-enlarge'));
 const sharing=card('cr-sharing','4  Share the Bot <small>(for live debrief)</small>');duo.append(sharing);
 sharing.append($('tt-share-start'),$('tt-share-stop'),$('tt-share-status'));
 sharing.append(ttNode('p',null,'Select the bot browser tab. Keep this control room open in the same browser.'));
 duo.append(display,sharing);
 display.querySelector('h2').after(ttNode('p',null,'Choose what the audience sees on the main screen.'));
 display.append($('tt-tabs'));
 // Reuse the working tab handlers; the select remains hidden for compatibility.
 display.querySelector('label').hidden=true;
 display.querySelector('h2').nextElementSibling.after($('tt-tabs'));
 const shareRow=ttNode('div','cr-share-row','<span>'+ttIcon('robot')+' Share a Bot Tab to the Projector</span><label class="cr-share-switch"><input id="cr-sharing-enabled" type="checkbox" role="switch" aria-label="Share a bot tab"><span id="cr-share-label">Off</span></label>');
 sharing.querySelector('h2').after(shareRow);
 shareRow.append($('tt-share-stop'));
 // This click still invokes the browser permission dialog; consent is never bypassed.
 $('tt-share-start').classList.add('cr-share-start');
 const sharingInput=shareRow.querySelector('input');
 sharingInput.addEventListener('change',()=>{if(sharingInput.checked)$('tt-share-start').click();else $('tt-share-stop').click();syncSharing();});
 function syncSharing(){
  sharingInput.checked=!!$('tt-bot-mirror').srcObject;
  sharingInput.disabled=$('tt-share-start').disabled&&!sharingInput.checked;
  $('cr-share-label').textContent=sharingInput.checked?'On':'Off';
 }
 new MutationObserver(syncSharing).observe($('tt-share-start'),{attributes:true,attributeFilter:['disabled']});
 new MutationObserver(syncSharing).observe($('tt-share-stop'),{attributes:true,attributeFilter:['disabled']});
 const audience=card('cr-audience','5  Audience & Inputs');
 const toggles=ttNode('div','cr-switches');
 function toggle(id,label,handler){
  const row=ttNode('label',null,'<span>'+label+'</span><input id="'+id+'" type="checkbox" role="switch">');
  toggles.append(row);
  row.querySelector('input').addEventListener('change',async ev=>{
   const input=ev.target;input.disabled=true;
   try{await handler(input.checked);}
   catch(e){say(e.message,true);}
   finally{input.disabled=false;if(state?.host)update(state);}
  });
 }
 toggle('cr-comments-enabled','Accept audience comments',checked=>action('switches',{reactions:state.reactions_enabled,suggestions:checked}));
 toggle('cr-average-enabled','Show live trust score',checked=>action('show_average',{show:checked}));
 toggle('cr-reactions-enabled','Audience emoji reactions',checked=>action('switches',{reactions:checked,suggestions:state.suggestions_enabled}));
 toggle('cr-manual-enabled','Manual character responses',checked=>action('manual',{enabled:checked}));
 audience.append(toggles);
 const tools=ttNode('details','cr-tools','<summary>Round Tools - prompts, lifelines & exchange markers</summary>');
 const counter=ttNode('label',null,'Prompt counting<select id="cr-counter-mode"><option value="manual">Manual</option><option value="automatic">Automatic</option></select>');
 tools.append($('chatForm'),$('chatStatus'),counter,$('minusPrompt'),$('plusPrompt'),$('resetPrompts'),$('lifelines'),$('markerForm'),$('manualPanel'));
 const simulation=ttNode('details','cr-media','<summary>Media & Files - simulation video</summary>');
 simulation.append($('videoPanel'));
 faculty.append(setup,debrief,duo,audience,moderation,tools,simulation,legacy);
 moderation.open=true;
 legacy.open=false;
 const sidebarNav=ttNode('nav','cr-sidebar-nav','<a href="#cr-setup">'+ttIcon('graph')+' Debriefing Control</a><a href="#cr-advanced">'+ttIcon('scope')+' Settings</a><a href="#cr-media">'+ttIcon('book')+' Media & Files</a><a href="#cr-system">'+ttIcon('people')+' System Status</a>');
 sidebar.insertBefore(sidebarNav,system);
 sidebarNav.addEventListener('click',ev=>{const a=ev.target.closest('a');if(!a)return;const target=document.querySelector(a.getAttribute('href'));if(target?.tagName==='DETAILS')target.open=true;});
 const refresh=ttNode('button','cr-refresh-preview','Refresh preview');refresh.type='button';
 refresh.addEventListener('click',()=>{sizePreview();poll();});
 preview.append(refresh);
 legacy.querySelector(':scope > h2').textContent='Advanced workshop settings';
 const oldNotes=$('notesForm').closest('details');
 oldNotes.querySelector('summary').textContent='Faculty notes and history';
 // The legacy buttons remain for compatibility but the new UI supersedes them.
 for(const id of ['tt-projector-controls','counterMode','manual','reactionToggle','averageToggle'])$(id).classList.add('cr-legacy-control');

 // Gallery sizing is private browser UI state, never workshop/server state.
 const galleryQueue=$('queue'),galleryKey='trust-trials-gallery-height-v1';
 let galleryHeight=null,galleryDrag=null,galleryFrame=0;
 try{const n=Number(localStorage.getItem(galleryKey));if(Number.isFinite(n)&&n>=60)galleryHeight=n;}catch(_){}
 const sizing=ttNode('div','cr-gallery-sizing');
 const autoSize=ttNode('button',null,'Auto size');autoSize.type='button';
 const sizingHelp=ttNode('span');sizingHelp.textContent='Grows with comments. Drag the bottom edge for more room.';
 sizing.append(autoSize,sizingHelp);moderation.insertBefore(sizing,galleryQueue);
 const resizeHandle=ttNode('div','cr-gallery-resize');
 resizeHandle.tabIndex=0;resizeHandle.setAttribute('role','separator');
 resizeHandle.setAttribute('aria-orientation','horizontal');resizeHandle.setAttribute('aria-controls','queue');
 resizeHandle.setAttribute('aria-label','Resize Peanut Gallery. Use up and down arrows, or drag.');
 resizeHandle.title='Drag up or down to resize the Peanut Gallery';
 moderation.append(resizeHandle);
 function galleryLimit(){return Math.max(120,Math.min(720,Math.floor(window.innerHeight*.7)));}
 function saveGallery(){try{if(galleryHeight===null)localStorage.removeItem(galleryKey);else localStorage.setItem(galleryKey,String(galleryHeight));}catch(_){}}
 function sizeGallery(){
  const limit=galleryLimit();
  if(galleryHeight===null){
   galleryQueue.style.height='auto';
   galleryQueue.style.maxHeight=Math.min(360,limit)+'px';
  }else{
   galleryHeight=Math.max(60,Math.min(limit,galleryHeight));
   galleryQueue.style.maxHeight=limit+'px';galleryQueue.style.height=galleryHeight+'px';
  }
  autoSize.setAttribute('aria-pressed',String(galleryHeight===null));
  sizingHelp.textContent=galleryHeight===null?'Grows with comments. Drag the bottom edge for more room.':'Custom height. Drag to resize, or choose Auto size.';
  resizeHandle.setAttribute('aria-valuemin','60');resizeHandle.setAttribute('aria-valuemax',String(limit));
  resizeHandle.setAttribute('aria-valuenow',String(Math.round(galleryQueue.getBoundingClientRect().height)));
 }
 autoSize.addEventListener('click',()=>{galleryHeight=null;saveGallery();sizeGallery();});
 resizeHandle.addEventListener('pointerdown',ev=>{
  if(ev.button!==0)return;ev.preventDefault();
  galleryDrag={id:ev.pointerId,y:ev.clientY,height:galleryQueue.getBoundingClientRect().height};
  resizeHandle.setPointerCapture(ev.pointerId);document.body.classList.add('cr-resizing');
 });
 resizeHandle.addEventListener('pointermove',ev=>{
  if(!galleryDrag||ev.pointerId!==galleryDrag.id)return;
  galleryHeight=galleryDrag.height+ev.clientY-galleryDrag.y;sizeGallery();
 });
 function stopGalleryResize(ev){
  if(!galleryDrag||ev.pointerId!==galleryDrag.id)return;
  galleryDrag=null;document.body.classList.remove('cr-resizing');saveGallery();
 }
 for(const event of ['pointerup','pointercancel','lostpointercapture'])resizeHandle.addEventListener(event,stopGalleryResize);
 resizeHandle.addEventListener('keydown',ev=>{
  if(!['ArrowUp','ArrowDown','Home','End'].includes(ev.key))return;
  ev.preventDefault();
  galleryHeight=ev.key==='Home'?60:ev.key==='End'?galleryLimit():galleryQueue.getBoundingClientRect().height+(ev.key==='ArrowDown'?1:-1)*(ev.shiftKey?60:20);
  sizeGallery();saveGallery();
 });
 function scheduleGallerySize(){if(galleryFrame)return;galleryFrame=requestAnimationFrame(()=>{galleryFrame=0;sizeGallery();});}
 new MutationObserver(scheduleGallerySize).observe(galleryQueue,{childList:true,subtree:true,characterData:true});
 moderation.addEventListener('toggle',scheduleGallerySize);
 window.addEventListener('resize',scheduleGallerySize);sizeGallery();
 let queueKey='',currentRound=null,reviewBusy=false;
 function reviewQueue(s,force=false){
  const all=s.host.queue||[],pending=all.filter(c=>c.status==='pending');
  $('cr-pending').textContent=all.filter(c=>c.status==='approved').length+' live';
  const selected=$('cr-review-filter').value;
  const rows=all.filter(c=>selected==='all'||c.status===selected).slice().reverse();
  const key=JSON.stringify([s.round.id,selected,rows]);
  if(!force&&key===queueKey)return;queueKey=key;
  const scroll=$('queue').scrollTop;
  $('queue').replaceChildren();
  if(!rows.length){$('queue').append(ttNode('p',null,selected==='approved'?'No comments yet. New comments appear automatically.':'No comments in this category.'));return;}
  for(const c of rows){
   const item=ttNode('article'),text=ttNode('p');text.textContent=c.text;
   const status=ttNode('small');status.textContent=c.status;
   item.append(text,status);
   for(const [value,label] of [['deleted','Delete']]){
    const b=ttNode('button',null,label);b.type='button';b.dataset.reviewId=c.id;b.dataset.reviewStatus=value;b.dataset.reviewRound=s.round.id;
    b.disabled=c.status===value||reviewBusy;item.append(b);
   }
   $('queue').append(item);
  }
  $('queue').scrollTop=scroll;
 }
 $('cr-review-filter').addEventListener('change',()=>{if(state?.host)reviewQueue(state,true);});
 $('queue').addEventListener('click',async ev=>{
  const b=ev.target.closest('[data-review-id]');if(!b||b.disabled||reviewBusy)return;
  if(b.dataset.reviewRound!==state?.round.id){$('cr-review-status').textContent='Round changed. Review the current queue.';return;}
  reviewBusy=true;
  for(const button of $('queue').querySelectorAll('button'))button.disabled=true;
  try{
   await action('delete_comment',{id:b.dataset.reviewId});
   $('cr-review-status').textContent='Comment deleted from the live Peanut Gallery.';
  }catch(e){$('cr-review-status').textContent=e.message;}
  finally{reviewBusy=false;if(state?.host)reviewQueue(state,true);}
 });
 function selectAction(id,handler){
  $(id).addEventListener('change',async ev=>{
   const input=ev.target;input.disabled=true;
   try{await handler(input.value);}
   catch(e){say(e.message,true);}
   finally{input.disabled=false;if(state?.host)update(state);}
  });
 }
 selectAction('cr-display-select',value=>action('projector_view',{display:value}));
 selectAction('cr-counter-mode',value=>action('prompt_mode',{mode:value}));
 selectAction('cr-duration',async value=>{
  if(state.round.phase==='live')throw new Error('Change duration between rounds.');
  await action('config',{...state.host.config,duration:Number(value)});
  $('duration').value=state.host.config.duration;
 });
 function sizePreview(){
  const width=viewport.clientWidth;if(!width)return;
  stage.style.transform='scale('+(width/1280)+')';
  viewport.style.height=(width*800/1280)+'px';
 }
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(sizePreview).observe(viewport);
 window.addEventListener('resize',sizePreview);
 function update(s){
  const r=s.round;
  if(currentRound!==r.id){currentRound=r.id;$('teamName').value=r.team;$('character').value=String(r.case_id);$('cr-review-status').textContent='';}
  $('cr-round-status').textContent='Round Status: '+(r.paused?'Paused':r.phase.charAt(0).toUpperCase()+r.phase.slice(1))+' · Round '+r.number;
  for(const button of $('controls').querySelectorAll('button'))button.hidden=button.disabled;
  syncSharing();
  for(const [id,value] of [['cr-display-select',r.projector_view||'bot'],['cr-counter-mode',r.prompt_control],['cr-duration',String(s.host.config.duration)]]){
   if(![...$(id).options].some(o=>o.value===value)){const opt=document.createElement('option');opt.value=value;opt.textContent=id==='cr-duration'?F.fmt(Number(value)):value;$(id).append(opt);}
   if(document.activeElement!==$(id))$(id).value=value;
  }
  $('cr-display-select').querySelector('option[value="graph"]').disabled=!r.feedback.graph_revealed;
  $('cr-duration').disabled=r.phase==='live';
  for(const id of ['character','teamName'])$(id).disabled=r.phase==='live'||r.busy;
  $('prepareForm').querySelector('button').disabled=r.phase==='live'||r.busy;
  for(const [id,checked] of [['cr-comments-enabled',s.suggestions_enabled],['cr-average-enabled',r.show_average],['cr-reactions-enabled',s.reactions_enabled],['cr-manual-enabled',s.host.manual]])$(id).checked=!!checked;
  // A switch is only used for persistent state, never to bypass capture consent.
  for(const input of document.querySelectorAll('#settingsForm input[type="checkbox"]'))input.setAttribute('role','switch');
  if(r.manual_pending)tools.open=true;
  if(!r.show_average&&!r.feedback.graph_revealed)$('average').textContent='Hidden';
  reviewQueue(s);sizePreview();
 }
 const original=render;
 render=function(s){original(s);if(s.host)update(s);};
 if(state?.host)update(state);
 sizePreview();
})();

/* Password visibility changes presentation only, never authentication. */
(function installPeanutLogin(){
 const toggle=$('tt-show-password'),password=$('password');
 toggle.addEventListener('click',()=>{
  const reveal=password.type==='password';password.type=reveal?'text':'password';
  toggle.setAttribute('aria-pressed',String(reveal));
  toggle.setAttribute('aria-label',reveal?'Hide password':'Show password');
 });
})();

/* Local shared-tab framing. Fit preserves every edge; Fill crops, never stretches. */
(function installMirrorFraming(){
 if(!['host','screen'].includes(view))return;
 const video=$('tt-bot-mirror');
 if(!video)return;
 const apply=value=>{video.style.objectFit=value==='fill'?'cover':'contain';};
 if(view==='host'){
  const label=ttNode('label',null,'Shared tab framing');
  const select=ttNode('select','cr-bot-framing','<option value="fit">Fit - show entire tab</option><option value="fill">Fill - crop edges to remove bars</option>');
  select.setAttribute('aria-describedby','cr-bot-framing-help');
  label.append(select);
  const help=ttNode('p','cr-bot-framing-help','Fit keeps all text visible. Fill removes unused black bars by cropping the edges; it does not stretch the tab.');
  $('cr-sharing').append(label,help);
  window.ttGetProjectorFraming=()=>select.value==='fill'?'fill':'fit';
  select.addEventListener('change',()=>apply(select.value));
  apply('fit');
  window.addEventListener('pagehide',()=>{delete window.ttGetProjectorFraming;});
  return;
 }
 function syncFraming(){
  let framing='fit';
  try{
   const owner=window.opener;
   if(owner&&!owner.closed&&owner.location.origin===location.origin&&typeof owner.ttGetProjectorFraming==='function')framing=owner.ttGetProjectorFraming();
  }catch(_){/* Disconnected or cross-origin opener: retain safe full-tab framing. */}
  apply(framing);
 }
 const timer=setInterval(syncFraming,500);syncFraming();
 window.addEventListener('pagehide',()=>clearInterval(timer));
})();

/* Local simulation video in the bot pane. No uploads or remote URL execution. */
(function installBotPaneVideo(){
 if(!['host','screen'].includes(view))return;
 const panel=$('transcriptPanel');
 const player=ttNode('video','tt-pane-video');player.playsInline=true;player.preload='metadata';player.hidden=true;player.muted=view==='host';
 player.setAttribute('aria-label','Simulation video in the bot window');
 const resume=ttNode('button','tt-pane-video-resume','Enable video playback and sound');resume.type='button';resume.hidden=true;
 $('tt-bot-heading').after(player,resume);
 const css=ttNode('style');css.textContent=
 '#tt-pane-video{width:100%;height:0;min-height:0;flex:1 1 0;object-fit:contain;background:#000;border-radius:10px;aspect-ratio:auto}'+
 '#transcriptPanel.tt-file-video #tt-bot-mirror,#transcriptPanel.tt-file-video #transcript,#transcriptPanel.tt-file-video #tt-mirror-hint,#transcriptPanel.tt-file-video #chatForm,#transcriptPanel.tt-file-video #chatStatus,#transcriptPanel.tt-file-video #teamLifelines{display:none!important}'+
 '#tt-pane-video-resume{flex:0 0 auto}#cr-video-source{display:block;width:100%;max-height:130px;aspect-ratio:16/9;background:#000;margin:6px 0}'+
 '#cr-video-loader{border-top:1px solid #cbd6e1;margin-top:8px;padding-top:8px}#cr-video-loader input{max-width:100%}'+
 '@media(max-width:800px){#tt-pane-video{height:280px;flex:0 0 auto}}';
 document.head.append(css);
 let source=null,url='',enabled=false;
 if(view==='host'){
  const loader=ttNode('div','cr-video-loader','<h3>Video in the Bot Window</h3><label>Load a local video (not uploaded)<input id="cr-video-file" type="file" accept="video/*"></label>');
  source=ttNode('video','cr-video-source');source.controls=true;source.playsInline=true;source.muted=true;source.hidden=true;
  const show=ttNode('button',null,'Show loaded video');show.type='button';show.disabled=true;
  const back=ttNode('button',null,'Return to bot');back.type='button';back.disabled=true;
  const note=ttNode('p',null,'Open Projector from this Control Room. Load a video, then use its play, pause and seek controls here. Sound plays from the projector tab only. MP4 is recommended.');
  note.setAttribute('role','status');loader.append(source,show,back,note);$('cr-sharing').append(loader);
  function unload(){enabled=false;source.pause();source.removeAttribute('src');source.load();if(url)URL.revokeObjectURL(url);url='';}
  async function showVideo(){
   if(!url)return;
   try{await action('projector_view',{display:'bot'});enabled=true;back.disabled=false;note.textContent='Video selected for the bot window. Press Play here. If sound is blocked, click Enable video playback and sound on the projector once.';}
   catch(e){enabled=false;note.textContent=e.message;}
  }
  $('cr-video-file').addEventListener('change',()=>{
   const file=$('cr-video-file').files[0];if(!file)return;
   if(file.type&&!file.type.startsWith('video/')){note.textContent='Choose a supported video file, such as MP4.';return;}
   unload();url=URL.createObjectURL(file);source.src=url;source.hidden=false;show.disabled=false;showVideo();
  });
  show.addEventListener('click',showVideo);
  back.addEventListener('click',()=>{enabled=false;source.pause();back.disabled=true;note.textContent='Bot restored. Any existing tab share remains connected.';});
  source.addEventListener('error',()=>{enabled=false;note.textContent='This video cannot be played. Try a browser-compatible MP4 file.';});
  window.ttGetBotPaneVideo=()=>({url:enabled?url:'',time:source.currentTime||0,paused:source.paused,rate:source.playbackRate});
  const original=render;render=function(s){original(s);if((s.round.projector_view||'bot')!=='bot')source.pause();};
  window.addEventListener('pagehide',()=>{delete window.ttGetBotPaneVideo;unload();});
 }
 let current='',pending=false,blocked=false;
 function read(){
  try{
   if(view==='host')return window.ttGetBotPaneVideo();
   const owner=window.opener;
   if(owner&&!owner.closed&&owner.location.origin===location.origin&&typeof owner.ttGetBotPaneVideo==='function')return owner.ttGetBotPaneVideo();
  }catch(_){}
  return null;
 }
 function clear(){
  player.pause();player.removeAttribute('src');player.load();player.hidden=true;resume.hidden=true;
  panel.classList.remove('tt-file-video');current='';blocked=false;
 }
 function play(){
  if(pending||blocked)return;pending=true;
  player.play().then(()=>{resume.hidden=true;}).catch(()=>{blocked=true;resume.hidden=view!=='screen';}).finally(()=>{pending=false;});
 }
 function sync(){
  const data=read();
  if(!data?.url){if(current)clear();return;}
  if(current!==data.url){
   player.pause();current=data.url;player.src=current;player.load();blocked=false;
   player.hidden=false;panel.classList.add('tt-file-video');
  }
  const visible=(state?.round.projector_view||'bot')==='bot';
  if(player.readyState>=1&&Number.isFinite(data.time)&&Math.abs(player.currentTime-data.time)>.8){
   try{player.currentTime=data.time;}catch(_){}
  }
  player.playbackRate=data.rate||1;
  if(data.paused||!visible){player.pause();return;}
  if(player.paused)play();
 }
 resume.addEventListener('click',()=>{blocked=false;play();});
 player.addEventListener('error',()=>{resume.textContent='Video unavailable. Reload the file from the Control Room.';resume.disabled=true;resume.hidden=view!=='screen';blocked=true;});
 const interval=setInterval(sync,250);sync();
 window.addEventListener('pagehide',()=>{clearInterval(interval);clear();});
})();
