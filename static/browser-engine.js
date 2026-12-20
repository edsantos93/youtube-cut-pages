/* Pages adapter: local files and real browser recording. No simulated AI requests. */
'use strict';
window.BrowserEngine = (() => {
  const jobs = new Map();
  const fail = text => { throw new Error(text); };
  function event(target, name, timeout=15000) {
    return new Promise((resolve, reject) => {
      const clean = () => { clearTimeout(timer); target.removeEventListener(name, done); target.removeEventListener('error', error); };
      const done = () => { clean(); resolve(); };
      const error = () => { clean(); reject(new Error('O navegador não conseguiu ler este vídeo. Tente um MP4 com H.264.')); };
      const timer = setTimeout(() => { clean(); reject(new Error('O vídeo demorou para responder. Tente um arquivo menor em MP4.')); }, timeout);
      target.addEventListener(name, done, {once:true}); target.addEventListener('error', error, {once:true});
    });
  }
  async function seek(video, time) {
    if (Math.abs(video.currentTime - time) < .015 && video.readyState >= 2) return;
    const waiting = event(video, 'seeked'); video.currentTime = time; await waiting;
  }
  async function metadata(url) {
    const video = document.createElement('video'); video.preload = 'metadata'; video.src = url;
    try { await event(video, 'loadedmetadata');
      if (!Number.isFinite(video.duration) || video.duration <= 0) fail('A duração deste arquivo não pôde ser lida. Use um MP4.');
      return {duration:video.duration, width:video.videoWidth, height:video.videoHeight};
    } finally { video.removeAttribute('src'); video.load(); }
  }
  async function create(form) {
    if (form.get('url')) fail('A importação YouTube precisa do servidor Python. No teste online, escolha Enviar vídeo e use um arquivo do computador.');
    const file = form.get('video');
    if (!(file instanceof File) || !file.size) fail('Escolha um arquivo de vídeo.');
    const minimum=Number(form.get('minimum')), maximum=Number(form.get('maximum')), count=Number(form.get('count'));
    if (!Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum<5 || maximum>180 || minimum>maximum) fail('Revise a duração mínima e máxima: use de 5 a 180 segundos.');
    const source=URL.createObjectURL(file);
    let meta; try { meta = await metadata(source); } catch(e) { URL.revokeObjectURL(source); throw e; }
    const length=Math.min((minimum+maximum)/2,meta.duration);
    const n=Math.min(Math.max(1,count),Math.max(1,Math.floor(meta.duration/Math.max(minimum,length))));
    const clips=Array.from({length:n},(_,i) => {
      const start=n===1?0:(meta.duration-length)*i/(n-1);
      return {id:i+1,start:Math.round(start*100)/100,end:Math.round(Math.min(start+length,meta.duration)*100)/100,
        title:`Meu corte ${String(i+1).padStart(2,'0')}`,score:null,text:'',caption:'',selection:'interval',
        reason:'Trecho distribuído por intervalo. Assista e ajuste os tempos para escolher um bom momento.'};
    });
    const job={id:crypto.randomUUID(),created:Date.now()/1000,name:file.name,status:'ready',progress:100,
      message:'Vídeo carregado',metadata:meta,source,clips,exports:{},language:'',
      warning:'Prévia online: os trechos foram distribuídos por intervalo, sem análise por IA. Você pode ajustar, adicionar texto e exportar. O vídeo fica neste navegador, durante esta sessão.'};
    jobs.set(job.id,job); return job;
  }
  function get(id) { return jobs.get(id) || fail('Projeto indisponível. Escolha o arquivo novamente.'); }
  function manual(id, clip) {
    const job=get(id); validate(clip,job.metadata.duration);
    const item={...clip,id:Math.max(0,...job.clips.map(c=>c.id))+1,score:null,selection:'manual',text:'',caption:'',reason:'Trecho escolhido por você'};
    job.clips.push(item); return item;
  }
  function validate(c,duration) {
    if (![c.start,c.end].every(Number.isFinite) || c.start<0 || c.end>duration+.02 || c.end-c.start<.5 || c.end-c.start>180) fail('Cada corte precisa ter entre 0,5 e 180 segundos, dentro do vídeo.');
  }
  function wrap(ctx,text,width) {
    const lines=[]; let line='';
    for(const word of text.split(/\s+/).filter(Boolean)) { if(ctx.measureText((line+' '+word).trim()).width>width && line) {lines.push(line); line=word;} else line=(line+' '+word).trim(); }
    if(line)lines.push(line); return lines;
  }
  function paint(ctx,video,clip,options) {
    const W=720,H=1280,sw=video.videoWidth,sh=video.videoHeight;
    const fit=(boxW,boxH)=>{const r=Math.min(boxW/sw,boxH/sh);return [sw*r,sh*r];};
    ctx.filter='none';ctx.fillStyle='#08090b';ctx.fillRect(0,0,W,H);
    if(options.layout==='crop') {
      const scale=Math.max(W/sw,H/sh),vw=sw*scale,vh=sh*scale;
      ctx.drawImage(video,-(vw-W)*options.crop_x,(H-vh)/2,vw,vh);
    } else {
      if(options.layout==='blur') {const scale=Math.max(W/sw,H/sh);ctx.filter='blur(24px) brightness(.68)';ctx.drawImage(video,(W-sw*scale)/2-25,(H-sh*scale)/2-25,sw*scale+50,sh*scale+50);ctx.filter='none';}
      const [vw,vh]=fit(W,options.layout==='blur'?940:H);ctx.drawImage(video,(W-vw)/2,(H-vh)/2,vw,vh);
    }
    if(clip.title.trim()) {
      ctx.font='600 35px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
      wrap(ctx,clip.title.slice(0,100),610).slice(0,3).forEach((line,i)=>{ctx.fillStyle='#101412dd';const w=ctx.measureText(line).width;ctx.fillRect((W-w)/2-16,94+i*46,w+32,44);ctx.fillStyle='#fff';ctx.fillText(line,W/2,116+i*46);});
    }
    if(clip.caption?.trim() && options.style!=='none') {
      const words=clip.caption.trim().split(/\s+/), ratio=Math.max(0,Math.min(.999,(video.currentTime-clip.start)/(clip.end-clip.start)));
      const index=Math.floor(ratio*words.length), group=words.slice(Math.floor(index/5)*5,Math.floor(index/5)*5+5);
      ctx.font='bold 43px Arial';ctx.textAlign='center';ctx.lineJoin='round';
      const text=group.join(' ').toUpperCase();ctx.lineWidth=7;ctx.strokeStyle='#101113';ctx.strokeText(text,360,1030,640);
      ctx.fillStyle=options.style==='highlight'?'#eee36b':'#fff';ctx.fillText(text,360,1030,640);
    }
  }
  async function record(source,clip,options,onProgress) {
    if(!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) fail('Este navegador não suporta a exportação. Use uma versão recente do Chrome ou Edge.');
    if(document.hidden)fail('Mantenha esta aba visível durante a exportação.');
    const video=document.createElement('video');video.src=source;video.playsInline=true;video.preload='auto';
    const canvas=document.createElement('canvas');canvas.width=720;canvas.height=1280;
    const ctx=canvas.getContext('2d',{alpha:false});
    const audioContext=new (window.AudioContext||window.webkitAudioContext)();
    await audioContext.resume();
    let stream,recorder,raf,watchdog,hiddenHandler;
    try {
      await event(video,'loadeddata',30000);await seek(video,clip.start);
      const destination=audioContext.createMediaStreamDestination();
      const input=audioContext.createMediaElementSource(video);input.connect(destination);
      stream=canvas.captureStream(30);destination.stream.getAudioTracks().forEach(t=>stream.addTrack(t));
      const mime=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
      if(!mime)fail('Formato de gravação indisponível neste navegador.');
      recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:3500000,audioBitsPerSecond:128000});
      const chunks=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      const stopped=new Promise((resolve,reject)=>{recorder.onstop=()=>resolve();recorder.onerror=()=>reject(new Error('A gravação falhou. Tente um trecho menor.'));});
      paint(ctx,video,clip,options);recorder.start(250);await video.play();
      let cancelled=false;
      await new Promise((resolve,reject)=>{
        const tick=()=>{paint(ctx,video,clip,options);onProgress(Math.min(1,(video.currentTime-clip.start)/(clip.end-clip.start)));
          if(video.currentTime>=clip.end-.025 || video.ended){resolve();return;}raf=requestAnimationFrame(tick);};
        hiddenHandler=()=>{if(document.hidden){cancelled=true;reject(new Error('Exportação interrompida: mantenha a aba visível e tente novamente.'));}};
        document.addEventListener('visibilitychange',hiddenHandler);
        watchdog=setTimeout(()=>reject(new Error('A exportação demorou além do esperado. Tente um trecho menor.')),(clip.end-clip.start)*1000+20000);
        tick();
      });
      video.pause();recorder.stop();await stopped;
      if(cancelled)fail('Exportação interrompida.');
      const blob=new Blob(chunks,{type:mime.split(';')[0]});if(blob.size<1000)fail('O vídeo gravado ficou vazio.');
      return {url:URL.createObjectURL(blob),extension:mime.startsWith('video/mp4')?'mp4':'webm'};
    } finally {
      clearTimeout(watchdog);cancelAnimationFrame(raf);if(hiddenHandler)document.removeEventListener('visibilitychange',hiddenHandler);
      video.pause();if(recorder && recorder.state!=='inactive')recorder.stop();stream?.getTracks().forEach(t=>t.stop());
      video.removeAttribute('src');video.load();await audioContext.close();
    }
  }
  async function exportClips(id,options,onUpdate) {
    const job=get(id);options.clips.forEach(c=>validate(c,job.metadata.duration));
    if(!options.clips.length || options.clips.length>20)fail('Selecione de 1 a 20 cortes.');
    job.status='exporting';job.progress=0;job.error='';onUpdate(job);
    const outputs=[];
    try {
      for(let i=0;i<options.clips.length;i++) {
        const clip=options.clips[i];job.message=`Exportando corte ${i+1} de ${options.clips.length}`;
        const output=await record(job.source,clip,options,ratio=>{job.progress=Math.round((i+ratio)/options.clips.length*100);onUpdate(job);});
        outputs.push({clip_id:clip.id,title:clip.title,video:output.url,extension:output.extension});
      }
      job.exports[crypto.randomUUID()]={created:Date.now()/1000,outputs};job.message='Exportação concluída';
    } catch(e) { job.error=e.message; throw e; }
    finally {job.status='ready';job.progress=100;onUpdate(job);}
    return job;
  }
  return {create,get,manual,list:()=>[...jobs.values()].sort((a,b)=>b.created-a.created),exportClips};
})();
