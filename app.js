'use strict';
const $=id=>document.getElementById(id);
const {eventKey,normalizeCode,classify,eventStats}=ScannerCore;
const db=supabase.createClient('https://sbynugleytamqybvmqlf.supabase.co','sb_publishable_zRa_82YICyIcipfaLjUfng_iS3ZDqNZ',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'ticket-studio-supabase-v2'}});
let user=null,epoch=0,batches=[],events=new Map(),view='scan',busy=false,paused=false,stream=null,cameraToken=0,frame=0,lastFrame=0,starting=false,refreshTask=null,installPrompt=null,soundContext=null,soundBuffers={},soundLoading=null,torchOn=false;
const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
const getPref=(key,fallback)=>{try{return localStorage.getItem('ts-gate-'+key)??fallback}catch{return fallback}};
const savePref=(key,value)=>{try{localStorage.setItem('ts-gate-'+key,value)}catch{}};
$('soundEnabled').checked=getPref('sound','true')==='true';
$('vibrateEnabled').checked=getPref('vibrate','true')==='true';
$('soundEnabled').onchange=()=>{savePref('sound',String($('soundEnabled').checked));if($('soundEnabled').checked)unlockSound()};
$('vibrateEnabled').onchange=()=>savePref('vibrate',String($('vibrateEnabled').checked));
function connection(state){$('connection').className='online '+(state==='live'?'live':state==='offline'?'offline':'');$('connectionText').textContent=state==='live'?'Online':state==='offline'?'Offline':'Connecting'}
function notice(message=''){$('scanNotice').textContent=message}
function unlockSound(){
 if(!$('soundEnabled').checked)return;
 try{
 const AudioCtx=window.AudioContext||window.webkitAudioContext;if(!AudioCtx)return;
 if(!soundContext)soundContext=new AudioCtx();
 if(soundContext.state!=='running')soundContext.resume().catch(()=>{});
 if(!soundLoading){soundLoading=Promise.all(['approve','decline'].map(async key=>{try{const response=await fetch('assets/'+key+'.wav');if(!response.ok)throw Error('Audio asset unavailable');soundBuffers[key]=await soundContext.decodeAudioData(await response.arrayBuffer())}catch{}}))}
 }catch{}
}
function toneFallback(kind){if(!soundContext||soundContext.state!=='running')return false;const notes=kind==='approve'?[[740,0,.105],[1050,.125,.21]]:[[210,0,.17],[158,.20,.26]];for(const [hz,offset,dur] of notes){const now=soundContext.currentTime+offset,osc=soundContext.createOscillator(),gain=soundContext.createGain();osc.type=kind==='approve'?'sine':'triangle';osc.frequency.value=hz;gain.gain.setValueAtTime(.001,now);gain.gain.exponentialRampToValueAtTime(.21,now+.02);gain.gain.exponentialRampToValueAtTime(.001,now+dur);osc.connect(gain).connect(soundContext.destination);osc.start(now);osc.stop(now+dur+.01)}return true}
async function feedbackSound(kind,test=false){
 if($('vibrateEnabled').checked&&!test)try{navigator.vibrate?.(kind==='approve'?[70,40,90]:[180,65,180])}catch{}
 if(!$('soundEnabled').checked&&!test)return;
 try{
 if(test&&!$('soundEnabled').checked){$('soundNotice').textContent='Enable scan sounds to hear the test.';return}
 if(soundContext?.state==='running'&&soundBuffers[kind]){const source=soundContext.createBufferSource();source.buffer=soundBuffers[kind];source.connect(soundContext.destination);source.start();if(test)$('soundNotice').textContent='Playing '+kind+' sound.';return}
 if(toneFallback(kind)){if(test)$('soundNotice').textContent='Playing '+kind+' sound.';return}
 const audio=new Audio('assets/'+kind+'.wav');await audio.play();if(test)$('soundNotice').textContent='Playing '+kind+' sound.';
 }catch{if(test)$('soundNotice').textContent='Sound could not play. Check your browser audio settings and volume.';else notice('Sound unavailable. Follow the on-screen result.')}
}
$('testApprove').onclick=()=>{unlockSound();feedbackSound('approve',true)};
$('testDecline').onclick=()=>{unlockSound();feedbackSound('decline',true)};
function selected(){return events.get($('eventSelect').value)||null}
function controls(){
 const ready=!!user&&!!selected()&&navigator.onLine&&!busy&&!paused&&!starting;
 $('cameraToggle').disabled=starting||busy||(!stream&&!ready);
 $('photoBtn').disabled=!ready;$('manualBtn').disabled=!ready;$('manualSubmit').disabled=!ready;
 $('eventSelect').disabled=busy||starting;$('refresh').disabled=busy||!!refreshTask;
 $('activityRefresh').disabled=busy||!!refreshTask;
 $('next').disabled=busy;$('signOut').disabled=busy;
}
function setCameraStatus(text,kind=''){$('cameraStatus').className='camera-status '+kind;$('cameraStatus').innerHTML='<span></span> '+text}
function refreshCameraButton(){
 $('cameraToggle').classList.toggle('running',!!stream);
 $('cameraToggle').querySelector('use').setAttribute('href',stream?'#i-stop':'#i-camera');
 $('cameraToggle').querySelector('span').textContent=starting?'Opening camera…':stream?'Stop camera':'Start camera';controls()
}
function stopCamera(){++cameraToken;cancelAnimationFrame(frame);if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;starting=false;torchOn=false;$('video').pause();$('video').srcObject=null;$('video').hidden=true;$('cameraPlaceholder').hidden=false;$('viewfinder').hidden=true;$('torch').hidden=true;$('torch').setAttribute('aria-pressed','false');setCameraStatus('STANDBY');$('cameraHint').textContent='Position the QR code clearly in view.';refreshCameraButton()}
function resultState(status,data={}){
 const r=status==='ready'?{tone:'ready',icon:'scan',kicker:'READY',title:'Waiting for a ticket',message:'Results appear here after scanning.'}:status==='pending'?{tone:'ready',icon:'clock',kicker:'VERIFYING',title:'Checking ticket…',message:'Waiting for secure server confirmation.'}:classify(data);
 $('result').className='result '+r.tone;$('resultIcon').setAttribute('href','#i-'+r.icon);$('resultKicker').textContent=r.kicker;$('resultTitle').textContent=r.title;$('resultMessage').textContent=r.message;
 const parts=[];if(data.serial)parts.push(data.serial);if(data.checked_at)parts.push(new Date(data.checked_at).toLocaleString('en-ZA'));$('resultMeta').textContent=parts.join(' · ');$('resultMeta').hidden=!parts.length;
}
function resetResult(){paused=false;$('next').hidden=true;resultState('ready');controls()}
function updateStats(){const key=$('eventSelect').value;const stats=eventStats(batches,key);$('issued').textContent=key?stats.issued:'—';$('admitted').textContent=key?stats.admitted:'—';$('remaining').textContent=key?stats.remaining:'—';$('activityEvent').textContent=selected()?.event||'No event selected';$('activityTotal').textContent=key?stats.admitted:'—';
 const list=$('activityList');list.replaceChildren();const rows=stats.checked.sort((a,b)=>String(b.checked_at).localeCompare(String(a.checked_at))).slice(0,100);
 if(!rows.length){const p=document.createElement('p');p.className='empty';p.textContent=key?'No confirmed admissions yet.':'Choose an event on the Scan tab.';list.append(p)}
 for(const t of rows){const row=document.createElement('div');row.className='activity-row';const icon=document.createElement('div');icon.className='mini-ok';icon.innerHTML='<svg><use href="#i-check"/></svg>';const info=document.createElement('div'),strong=document.createElement('strong'),small=document.createElement('small'),time=document.createElement('time');strong.textContent=t.serial;small.textContent='Admitted';info.append(strong,small);time.dateTime=t.checked_at;time.textContent=new Date(t.checked_at).toLocaleString('en-ZA',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});row.append(icon,info,time);list.append(row)}
}
function populateEvents(){
 const old=$('eventSelect').value,desired=old||getPref('event:'+user.id,'');events=new Map();for(const b of batches){if(!b.event)continue;const e={event:b.event,date:b.date,venue:b.venue};events.set(eventKey(e),e)}
 const select=$('eventSelect');select.replaceChildren(new Option(events.size?'Select an event':'No issued events available',''));
 for(const [key,e] of events){select.append(new Option([e.event,e.date,e.venue].filter(Boolean).join(' · '),key))}
 if(events.has(desired))select.value=desired;else if(events.size===1)select.value=events.keys().next().value;
 if(old&&select.value!==old){stopCamera();resetResult()}
 eventDetails();updateStats();controls()
}
function eventDetails(){const e=selected();$('eventDetails').textContent=e?[e.date,e.venue].filter(Boolean).join(' · ')||'Event selected.':'Choose the event before scanning.'}
async function refresh(){
 if(!user)return;if(refreshTask)return refreshTask;const captured=epoch;
 const task=(async()=>{try{
 const rows=[];let start=0;while(true){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 let result;try{result=await db.from('ticket_studio_batches').select('id, event:data->>event, date:data->>date, venue:data->>venue, ticket_studio_tickets(serial,checked_at)').order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+24).abortSignal(controller.signal)}finally{clearTimeout(timer)}
 if(result.error)throw result.error;rows.push(...(result.data||[]));if(!result.data||result.data.length<25)break;start+=25;if(captured!==epoch)return;
 }
 if(captured!==epoch)return;batches=rows;populateEvents();connection('live');notice('');
 }catch(e){if(captured===epoch){connection('offline');notice('Could not refresh event data. Check your connection and retry.')}}finally{if(captured===epoch){refreshTask=null;controls()}}})();
 refreshTask=task;controls();return task
}
$('eventSelect').onchange=()=>{stopCamera();resetResult();if(user)savePref('event:'+user.id,$('eventSelect').value);eventDetails();updateStats();notice();controls()};
$('refresh').onclick=$('activityRefresh').onclick=()=>refresh();
function setView(next){if(busy&&next!=='scan'){notice('Wait for the current ticket check to finish.');return}view=next;if(next!=='scan')stopCamera();for(const n of ['scan','activity','settings']){$(n+'View').hidden=n!==next;const button=document.querySelector('[data-view="'+n+'"]');if(n===next)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current')}if(next==='activity'){updateStats();refresh()}window.scrollTo(0,0)}
document.querySelectorAll('[data-view]').forEach(btn=>btn.onclick=()=>setView(btn.dataset.view));
function decodeImage(source,w,h,max=1280){if(!w||!h)return null;const scale=Math.min(1,max/Math.max(w,h));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));ctx.drawImage(source,0,0,canvas.width,canvas.height);const rgba=ctx.getImageData(0,0,canvas.width,canvas.height);return jsQR(rgba.data,rgba.width,rgba.height,{inversionAttempts:'attemptBoth'})?.data||null}
function loop(time){if(!stream||paused||busy||view!=='scan')return;frame=requestAnimationFrame(loop);if(time-lastFrame<180)return;lastFrame=time;const v=$('video');if(v.readyState<2)return;try{const code=decodeImage(v,v.videoWidth,v.videoHeight);if(code)processCode(code)}catch{stopCamera();notice('Camera decoding failed. Try a photo or enter the code manually.')}}
async function startCamera(){
 if(!selected()||busy||paused||starting||!navigator.onLine)return;unlockSound();notice();
 if(!navigator.mediaDevices?.getUserMedia){notice('Camera access requires HTTPS and a supported browser. Use Scan photo or Enter code.');return}
 const token=++cameraToken,captured=epoch;starting=true;refreshCameraButton();setCameraStatus('OPENING','busy');
 try{const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}}});
 if(token!==cameraToken||captured!==epoch||view!=='scan'||document.hidden){s.getTracks().forEach(t=>t.stop());return}
 stream=s;starting=false;const v=$('video');v.srcObject=s;v.hidden=false;$('cameraPlaceholder').hidden=true;$('viewfinder').hidden=false;await v.play();if(token!==cameraToken)return;
 const track=s.getVideoTracks()[0];$('torch').hidden=!track?.getCapabilities?.()?.torch;track?.addEventListener('ended',()=>{if(token===cameraToken){stopCamera();notice('Camera disconnected. Start it again.')}});
 setCameraStatus('SCANNING','active');$('cameraHint').textContent='Hold the QR code steady in the frame.';refreshCameraButton();lastFrame=0;frame=requestAnimationFrame(loop);
 }catch(e){if(token!==cameraToken)return;stopCamera();notice(e.name==='NotAllowedError'?'Camera permission denied. Allow camera access in browser settings, or scan a photo.':'Could not open camera. Try again or scan a photo.')}
}
$('cameraToggle').onclick=()=>stream?stopCamera():startCamera();
$('torch').onclick=async()=>{if(!stream)return;try{await stream.getVideoTracks()[0].applyConstraints({advanced:[{torch:!torchOn}]});torchOn=!torchOn;$('torch').setAttribute('aria-pressed',String(torchOn))}catch{notice('Flashlight is not available on this camera.')}};
async function processCode(raw){
 if(busy||paused||!selected()||!user)return;
 const code=normalizeCode(raw);if(!code||code.length>512){notice('Invalid ticket code. Try again.');return}
 busy=true;paused=true;cancelAnimationFrame(frame);const gate=selected(),captured=epoch;
 resultState('pending');$('next').hidden=true;setCameraStatus('VERIFYING','busy');controls();
 let result;
 try{if(!navigator.onLine)throw Error('Offline');const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),14000);try{const {data,error}=await db.rpc('ticket_studio_gate_scan',{p_code:code,p_event:gate}).abortSignal(controller.signal);if(error||!data)throw error||Error('No result');result=data;}finally{clearTimeout(timer)}
 if(captured!==epoch)return;connection('live');
 }catch{if(captured!==epoch)return;result={status:'error'};connection('offline')}
 if(captured!==epoch)return;
 resultState('complete',result);const state=classify(result);setCameraStatus(state.tone==='good'?'APPROVED':state.tone==='bad'?'DECLINED':'NOT VERIFIED',state.tone==='good'?'active':'busy');
 feedbackSound(state.tone==='good'?'approve':'decline');
 if(result.status==='accepted'){const batch=batches.find(b=>b.id===result.batch_id),ticket=batch?.ticket_studio_tickets?.find(t=>t.serial===result.serial);if(ticket)ticket.checked_at=result.checked_at||new Date().toISOString();updateStats()}
 busy=false;$('next').hidden=false;controls();$('result').scrollIntoView({block:'nearest',behavior:'instant'});if(result.status!=='error')refresh();else notice('No admission confirmation. A timed-out request may have reached the server; confirm the current ticket status before admitting anyone.');
}
$('next').onclick=()=>{if(busy)return;unlockSound();resetResult();notice();$('code').value='';if(stream){setCameraStatus('SCANNING','active');lastFrame=0;frame=requestAnimationFrame(loop)}else{setCameraStatus('STANDBY');} };
$('manualBtn').onclick=()=>{unlockSound();stopCamera();$('manualForm').hidden=!$('manualForm').hidden;if(!$('manualForm').hidden)$('code').focus()};
$('manualForm').onsubmit=e=>{e.preventDefault();unlockSound();stopCamera();processCode($('code').value)};
$('photoBtn').onclick=()=>{unlockSound();stopCamera();$('photo').click()};
$('photo').onchange=async()=>{const file=$('photo').files[0];if(!file)return;const captured=epoch,gate=$('eventSelect').value;let url;try{if(file.size>20e6)throw Error('Choose a photo smaller than 20 MB.');url=URL.createObjectURL(file);const image=new Image();image.src=url;await image.decode();if(captured!==epoch||gate!==$('eventSelect').value||view!=='scan')return;const code=decodeImage(image,image.naturalWidth,image.naturalHeight,1800);if(!code)throw Error('No QR code found. Choose a clear, well-lit photo.');await processCode(code)}catch(e){notice(e.message||'Could not read photo.')}finally{if(url)URL.revokeObjectURL(url);$('photo').value=''}};
function applySession(session){
 const next=session?.user||null;if(next&&user?.id===next.id)return;
 ++epoch;user=next;refreshTask=null;busy=false;paused=false;batches=[];events=new Map();stopCamera();resetResult();$('loading').hidden=true;$('login').hidden=!!user;$('workspace').hidden=!user;$('tabs').hidden=!user;$('eventSelect').replaceChildren(new Option('Select an event',''));$('manualForm').hidden=true;$('code').value='';notice();
 if(user){$('account').textContent=user.email||'Ticket Studio account';setView('scan');refresh()}else{connection(navigator.onLine?'connecting':'offline');$('password').value='';$('loginBtn').disabled=false}
}
$('loginForm').onsubmit=async e=>{e.preventDefault();$('loginBtn').disabled=true;$('loginError').textContent='';try{const {data,error}=await db.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;applySession(data.session)}catch(err){$('loginError').textContent=err.message||'Sign in failed.'}finally{$('loginBtn').disabled=false}};
$('signOut').onclick=async()=>{if(busy)return;stopCamera();try{const {error}=await db.auth.signOut({scope:'local'});if(error)throw error;applySession(null)}catch{$('soundNotice').textContent='Sign out failed. Please retry.'}};
db.auth.onAuthStateChange((_event,session)=>{setTimeout(()=>applySession(session),0)});
db.auth.getSession().then(({data})=>{applySession(data?.session)}).catch(()=>applySession(null));
window.addEventListener('offline',()=>{connection('offline');stopCamera();controls();notice('Internet disconnected. Admissions are disabled until you reconnect.')});
window.addEventListener('online',()=>{connection('connecting');controls();refresh()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopCamera();else if(user)refresh()});
window.addEventListener('pagehide',stopCamera);
setInterval(()=>{if(user&&!document.hidden&&!busy&&navigator.onLine)refresh()},25000);
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').hidden=false;$('installHelp').textContent='Install the scanner as a home-screen app.'});
$('install').onclick=async()=>{if(!installPrompt)return;await installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$('install').hidden=true};
if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)$('installHelp').textContent='Scanner is installed on this device.';
if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js').catch(()=>{});
