'use strict';
const $=id=>document.getElementById(id);
const token=document.querySelector('meta[name="local-token"]').content;
const online=!token || token.includes('{{');
const busyStates=['queued','working','exporting'];
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={cut:'<circle cx="5" cy="6" r="3"/><circle cx="5" cy="18" r="3"/><path d="m8 8 12 12M8 16 20 4"/>',home:'<path d="m3 10 9-7 9 7v10H15v-7H9v7H3z"/>',folder:'<path d="M3 7V5h7l2 3h9v12H3z"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',plus:'<path d="M12 5v14M5 12h14"/>',arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5"/>',link:'<path d="m9 15 6-6m-6 8-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 0 2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0"/>',spark:'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5zM21 2v4m-2-2h4"/>',settings:'<path d="M4 7h16M4 17h16M8 4v6m8 4v6"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 5m0 3v.1"/>',moon:'<path d="M20 14A9 9 0 0 1 10 4a9 9 0 1 0 10 10z"/>',play:'<path d="m8 4 12 8-12 8z"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>'};
const icon=name=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name]||icons.cut}</svg>`;
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const clock=value=>{const v=Math.floor(value);return `${Math.floor(v/60)}:${String(v%60).padStart(2,'0')}`;};
let current=null,jobs=[],timer=null,mode='file',lastRender='',chosenFile=null,view='create',toastTimer;
function notice(text){$('notice').textContent=text;$('notice').hidden=!text;}
function toast(text){clearTimeout(toastTimer);$('toast').textContent=text;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,4500);}
$('notice').onclick=()=>notice('');
async function api(path,options={}){
  options.headers={...options.headers,'X-Local-Token':token};
  const response=await fetch(path,options);let body;
  try{body=await response.json();}catch{throw new Error('O servidor não respondeu. Abra a versão local pelo iniciar.cmd.');}
  if(!response.ok)throw new Error(body.error||'Não foi possível concluir.');return body;
}
function showView(next){
  if(online && current?.status==='exporting' && next!=='results'){toast('Aguarde a exportação para sair da sala de edição.');return;}
  view=next;document.querySelectorAll('.page-view').forEach(el=>el.hidden=el.id!==`${next}-view`);
  document.querySelectorAll('[data-view]').forEach(el=>el.classList.toggle('active',el.dataset.view===(next==='results'?'projects':next)));
  $('page-name').textContent={create:'Criar cortes',projects:'Meus projetos',exports:'Exportações',results:'Sala de edição'}[next];
  window.scrollTo({top:0,behavior:'instant'});notice('');
}
function newProject(){if(online && current?.status==='exporting')return toast('Aguarde a exportação atual.');showView('create');}
document.querySelectorAll('[data-view]').forEach(el=>el.onclick=()=>{showView(el.dataset.view);refresh().catch(e=>notice(e.message));});
document.querySelector('.brand').onclick=e=>{e.preventDefault();newProject();};
['top-new','projects-new'].forEach(id=>$(id).onclick=newProject);
$('back-projects').onclick=()=>{showView('projects');refresh().catch(e=>notice(e.message));};
function selectMode(next){mode=next;$('upload-zone').hidden=next!=='file';$('file-selected').hidden=next!=='file'||!chosenFile;$('url-zone').hidden=next!=='url';$('url-tab').classList.toggle('active',next==='url');$('file-tab').classList.toggle('active',next==='file');$('url').disabled=next!=='url';$('video').disabled=next!=='file';updateModeNote();}
function updateModeNote(){
  $('mode-note').textContent=online?(mode==='url'?'Importar links requer o servidor Python. Neste teste online, envie um arquivo local.':'Teste online: trechos por intervalo, sem IA. Seu arquivo fica no navegador durante esta sessão.'):'Transcrição e processamento no seu computador. Sem mensalidade.';
}
$('file-tab').onclick=()=>selectMode('file');$('url-tab').onclick=()=>selectMode('url');
function chooseFile(file){chosenFile=file||null;$('file-selected').hidden=!chosenFile;$('file-selected-name').textContent=chosenFile?`${chosenFile.name} · ${(chosenFile.size/1024**2).toFixed(1)} MB`:'';$('file-name').textContent=chosenFile?'Vídeo selecionado. Vamos criar?':'Arraste seu vídeo até aqui';}
$('video').onchange=()=>chooseFile($('video').files[0]);$('clear-file').onclick=()=>{$('video').value='';chooseFile(null);};
$('try-sample').onclick=async()=>{try{$('try-sample').disabled=true;const response=await fetch('./static/sample.mp4');if(!response.ok)throw new Error('O exemplo não está disponível. Escolha um arquivo local.');chooseFile(new File([await response.blob()],'Exemplo YouTube Cut.mp4',{type:'video/mp4'}));selectMode('file');$('duration-preset').value='custom';$('minimum').value=5;$('maximum').value=8;toast('Exemplo sintético carregado. Confirme o uso e prepare seus cortes.');}catch(e){notice(e.message);}finally{$('try-sample').disabled=false;}};
['dragenter','dragover'].forEach(name=>$('upload-zone').addEventListener(name,e=>{e.preventDefault();$('upload-zone').classList.add('dragover');}));
['dragleave','drop'].forEach(name=>$('upload-zone').addEventListener(name,e=>{e.preventDefault();$('upload-zone').classList.remove('dragover');if(name==='drop' && e.dataTransfer.files[0])chooseFile(e.dataTransfer.files[0]);}));
$('count').oninput=()=>$('count-value').textContent=`${$('count').value} cortes`;
function advanced(open){$('advanced-options').hidden=!open;$('advanced-toggle').setAttribute('aria-expanded',String(open));}
$('advanced-toggle').onclick=()=>advanced($('advanced-options').hidden);
$('duration-preset').onchange=()=>{if($('duration-preset').value==='custom')advanced(true);else{const [a,b]=$('duration-preset').value.split(',');$('minimum').value=a;$('maximum').value=b;}};
['minimum','maximum'].forEach(id=>$(id).oninput=()=>$('duration-preset').value='custom');
function selectStyle(style){$('style').value=style;document.querySelectorAll('[data-style]').forEach(el=>{el.classList.toggle('selected',el.dataset.style===style);el.setAttribute('aria-pressed',String(el.dataset.style===style));});}
document.querySelectorAll('[data-style]').forEach(el=>el.onclick=()=>{selectStyle(el.dataset.style);toast(`Estilo ${el.querySelector('strong').textContent} selecionado`);});
$('style').onchange=()=>selectStyle($('style').value);$('layout').onchange=()=>$('crop-control').hidden=$('layout').value!=='crop';
function help(){$('help-dialog').showModal();}
$('help').onclick=help;$('workspace-info').onclick=help;$('close-help').onclick=()=>$('help-dialog').close();$('help-done').onclick=()=>{$('help-dialog').close();newProject();};
try{document.documentElement.dataset.theme=localStorage.getItem('youtube-cut-theme')||'dark';}catch{}
$('theme-toggle').onclick=()=>{const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=theme;try{localStorage.setItem('youtube-cut-theme',theme);}catch{}};
if(online){$('environment').textContent='Prévia online';$('analyze-label').textContent='Preparar meus cortes';$('ollama-option').hidden=true;['model','language','keywords'].forEach(id=>$(id).disabled=true);$('help-mode').textContent='Nesta prévia, tudo fica nesta aba. Os projetos e downloads permanecem disponíveis enquanto ela estiver aberta. Exporte com a aba visível; a gravação leva aproximadamente a duração do corte.';$('export-note').textContent='No teste online, a exportação é gravada em tempo real pelo navegador. Mantenha a aba visível. O formato será MP4 ou WebM, conforme o navegador. O texto opcional é manual, sem transcrição automática.';}
else{$('help-mode').textContent='Na versão local, a transcrição é feita por IA. A seleção usa fala e áudio; revise os cortes e as palavras antes de publicar. Os projetos ficam salvos no seu computador.';}
$('form').onsubmit=async e=>{
  e.preventDefault();notice('');
  if(mode==='file'&&!chosenFile)return notice('Escolha um arquivo de vídeo.');
  if(mode==='url'&&!$('url').value.trim())return notice('Informe o link do vídeo.');
  if(online&&mode==='url')return notice('A importação YouTube precisa do servidor Python. Escolha Enviar vídeo para testar com um arquivo local.');
  $('analyze').disabled=true;$('analyze-label').textContent=online?'Lendo seu vídeo…':'Enviando vídeo…';
  try{
    const form=new FormData($('form'));form.delete(mode==='file'?'url':'video');if(mode==='file')form.set('video',chosenFile);
    const job=online?await BrowserEngine.create(form):await api('/api/jobs',{method:'POST',body:form});
    lastRender='';await openJob(job.id);await refresh();
  }catch(error){notice(error.message);}
  finally{$('analyze-label').textContent=online?'Preparar meus cortes':'Encontrar meus cortes';$('analyze').disabled=busyStates.includes(current?.status);}
};
function empty(title,text){return `<div class="empty-state">${icon('folder')}<h3>${esc(title)}</h3><p>${esc(text)}</p><button class="button button-quiet empty-create">${icon('plus')}Criar meu primeiro projeto</button></div>`;}
async function refresh(){jobs=online?BrowserEngine.list():await api('/api/jobs');$('project-count').textContent=jobs.length;renderProjects();renderAllExports();}
function renderProjects(){
  const query=$('project-search').value.toLocaleLowerCase('pt-BR');const filtered=jobs.filter(j=>j.name.toLocaleLowerCase('pt-BR').includes(query));
  $('projects-total').textContent=`${filtered.length} ${filtered.length===1?'projeto':'projetos'}${online?' nesta sessão':''}`;
  $('history').innerHTML=filtered.length?filtered.map(j=>{const poster=!online&&j.clips.find(c=>c.poster);return `<button class="project-card" data-id="${esc(j.id)}"><span class="project-thumb">${poster?`<img src="/api/jobs/${j.id}/poster/${poster.id}" alt="Miniatura do projeto" loading="lazy">`:icon('play')}<span class="status-pill">${busyStates.includes(j.status)?'Processando':j.status==='error'?'Revisar':'Pronto para editar'}</span></span><span class="project-details"><strong>${esc(j.name)}</strong><small>${new Date(j.created*1000).toLocaleDateString('pt-BR')} · ${j.clips.length} cortes</small></span></button>`;}).join(''):empty(query?'Nenhum projeto encontrado':'Sua próxima história está por vir.',query?'Tente buscar por outro nome.':'Envie um vídeo e comece a criar.');
  $('history').querySelectorAll('[data-id]').forEach(el=>el.onclick=()=>openJob(el.dataset.id).catch(e=>notice(e.message)));bindEmpty();
}
$('project-search').oninput=renderProjects;
function bindEmpty(){document.querySelectorAll('.empty-create').forEach(el=>el.onclick=newProject);}
async function openJob(id){clearTimeout(timer);current=online?BrowserEngine.get(id):await api(`/api/jobs/${id}`);showView('results');display();if(!online&&busyStates.includes(current.status))timer=setTimeout(()=>poll(id),1500);}
async function poll(id){try{current=await api(`/api/jobs/${id}`);display();if(busyStates.includes(current.status))timer=setTimeout(()=>poll(id),1500);else await refresh();}catch(e){notice(e.message);}}
function display(){
  const j=current,busy=busyStates.includes(j.status);$('result-title').textContent=j.name;
  $('summary').textContent=j.metadata?`${j.clips.length} ${j.clips.length===1?"corte":"cortes"} · ${clock(j.metadata.duration)} de vídeo${j.language?' · '+j.language:''}`:'Seu vídeo está sendo preparado.';
  $('status').textContent=busy?'Processando':j.status==='error'?'Precisa de atenção':'Pronto para editar';
  $('progress-panel').hidden=!busy;$('progress-message').textContent=j.message;$('progress').value=j.progress;$('percent').textContent=`${j.progress}%`;
  $('analyze').disabled=busy;$('export').disabled=busy;$('manual-add').disabled=busy;$('review').hidden=!j.metadata||['queued','working','error'].includes(j.status);
  if(j.error)notice(j.error);else if(j.warning && j.id!==display.warned){notice(j.warning);display.warned=j.id;}
  $('selection-note').textContent=online?'Trechos por intervalo. Ajuste para encontrar seu momento.':'Nota editorial: critérios de fala e áudio, sem previsão de alcance.';
  const fingerprint=JSON.stringify([j.id,j.clips]);
  if(j.metadata&&fingerprint!==lastRender){lastRender=fingerprint;$('manual-end').value=Math.min(30,j.metadata.duration);renderClips();}
  const batches=Object.values(j.exports||{}).sort((a,b)=>b.created-a.created);const signature=JSON.stringify([j.id,batches]);
  if($('downloads').dataset.signature!==signature){$('downloads').dataset.signature=signature;$('downloads').innerHTML=batches.length?downloads(batches[0]):'';}
}
function renderClips(){
  const j=current;
  $('clips').innerHTML=j.clips.map(c=>`<article class="clip" data-id="${c.id}"><div class="clip-preview"><video controls playsinline preload="metadata" ${c.poster?`poster="/api/jobs/${j.id}/poster/${c.id}"`:''} aria-label="Prévia original do corte ${c.id}" src="${esc(online?j.source:`/api/jobs/${j.id}/source`)}#t=${c.start},${c.end}"></video><div class="clip-top"><label class="clip-select"><input type="checkbox" class="selected" checked> Corte ${String(c.id).padStart(2,'0')}</label>${c.score==null?'':`<span class="score" title="Nota editorial, não previsão de viralização">${c.score.toFixed(1)}/10</span>`}</div></div><div class="clip-body"><label for="title-${c.id}">Título sobre o vídeo</label><input class="title" id="title-${c.id}" maxlength="100" value="${esc(c.title)}"><div class="clip-times"><div><label for="start-${c.id}">Início (s)</label><input class="start" id="start-${c.id}" type="number" step="0.01" min="0" max="${j.metadata.duration}" value="${c.start}"></div><div><label for="end-${c.id}">Fim (s)</label><input class="end" id="end-${c.id}" type="number" step="0.01" min="0" max="${j.metadata.duration}" value="${c.end}"></div></div><p class="reason">${esc(c.reason)}</p><span class="selection-method">${c.selection==='ollama'?'Revisão semântica local':c.selection==='manual'?'Escolhido por você':online?'Intervalo para revisão':'Critérios de fala e áudio'}</span>${online?`<label for="caption-${c.id}" style="margin-top:12px">Texto opcional · distribuição aproximada</label><textarea class="caption-edit" id="caption-${c.id}" maxlength="1500" placeholder="Escreva um texto para aparecer no corte">${esc(c.caption||'')}</textarea>`:`<details><summary>Ver transcrição</summary><p>${esc(c.text||'Trecho manual: usa a transcrição disponível no intervalo.')}</p></details>`}<button class="button button-small button-quiet preview">${icon('play')}Reproduzir trecho</button></div></article>`).join('');
  $('clips').querySelectorAll('.clip').forEach(card=>{const video=card.querySelector('video');video.ontimeupdate=()=>{if(video.currentTime>=Number(card.querySelector('.end').value))video.pause();};
    card.querySelector('.preview').onclick=async()=>{try{document.querySelectorAll('video').forEach(v=>v.pause());video.currentTime=Number(card.querySelector('.start').value);await video.play();}catch{notice('O navegador não reproduziu este formato. Tente um MP4 com vídeo H.264.');}};
    card.querySelector('.selected').onchange=()=>{$('select-all').checked=[...$('clips').querySelectorAll('.selected')].every(c=>c.checked);};});
}
$('select-all').onchange=()=>$('clips').querySelectorAll('.selected').forEach(el=>el.checked=$('select-all').checked);
function downloads(batch){return `<div class="download-list">${batch.zip?`<a class="zip" href="${esc(batch.zip)}">↓ Baixar lote completo (.zip)</a>`:''}${batch.outputs.map(o=>`<div class="download-row"><span>${esc(o.title||'Meu corte')}</span><div><a href="${esc(o.video)}${online?'':'?download=1'}" download="youtube-cut-${o.clip_id}.${o.extension||'mp4'}">${(o.extension||'MP4').toUpperCase()} ↓</a>${o.srt?`<a href="${esc(o.srt)}?download=1">Legenda ↓</a>`:''}</div></div><video class="output-video" controls playsinline preload="metadata" src="${esc(o.video)}" aria-label="Resultado exportado: ${esc(o.title)}"></video>`).join('')}</div>`;}
function renderAllExports(){const groups=jobs.flatMap(j=>Object.values(j.exports||{}).map(batch=>({j,batch}))).sort((a,b)=>b.batch.created-a.batch.created);$('all-downloads').innerHTML=groups.length?groups.map(({j,batch})=>`<article class="export-group"><h3>${esc(j.name)}</h3><p>${new Date(batch.created*1000).toLocaleString('pt-BR')}</p>${downloads(batch)}</article>`).join(''):empty('Uma boa história merece sair daqui.','Seus arquivos vão aparecer aqui depois da primeira exportação.');bindEmpty();}
$('export').onclick=async()=>{
  const clips=[...$('clips').querySelectorAll('.clip')].filter(c=>c.querySelector('.selected').checked).map(c=>({id:Number(c.dataset.id),start:Number(c.querySelector('.start').value),end:Number(c.querySelector('.end').value),title:c.querySelector('.title').value,caption:c.querySelector('.caption-edit')?.value||''}));
  if(!clips.length)return notice('Selecione pelo menos um corte.');
  notice('');$('export').disabled=true;document.querySelectorAll('video').forEach(v=>v.pause());
  const options={clips,layout:$('layout').value,style:$('style').value,crop_x:Number($('crop-x').value)/100};
  try{if(online){await BrowserEngine.exportClips(current.id,options,j=>{current=j;display();});await refresh();toast('Seu corte está pronto para baixar.');}
    else{await api(`/api/jobs/${current.id}/export`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(options)});await openJob(current.id);}}
  catch(e){notice(e.message);$('export').disabled=false;}
};
$('show-manual').onclick=()=>{$('manual').open=true;$('manual').scrollIntoView({behavior:'smooth',block:'center'});$('manual-start').focus({preventScroll:true});};
$('manual-add').onclick=async()=>{try{const clip={start:Number($('manual-start').value),end:Number($('manual-end').value),title:$('manual-title').value};if(online)BrowserEngine.manual(current.id,clip);else await api(`/api/jobs/${current.id}/clips`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(clip)});await openJob(current.id);await refresh();toast('Trecho adicionado.');}catch(e){notice(e.message);}};
selectMode('file');refresh().catch(e=>notice(e.message));
