import {validateProject} from './data-core.js';
import {downloadBlob} from './export-utils.js';

const key='sciplot.project.v1',marker='sciplot:database:current';
const schema='sciplot.local.projects.v3';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function connect(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(schema,1);
    request.onupgradeneeded=()=>{
      for(const store of ['content','archive'])if(!request.result.objectStoreNames.contains(store))request.result.createObjectStore(store);
    };
    request.onerror=request.onblocked=()=>reject(Error('无法打开本机存档，请使用「保存项目」下载文件。'));
    request.onsuccess=()=>resolve(request.result);
  });
}
async function run(stores,mode,action){
  const db=await connect();
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(stores,mode);
      const finish=action(name=>tx.objectStore(name));
      tx.oncomplete=()=>resolve(finish?.result);
      tx.onabort=tx.onerror=()=>reject(Error('本机存储操作失败，请核对可用空间或下载项目备份。'));
    });
  }finally{db.close();}
}
const getText=id=>run(['content'],'readonly',s=>s('content').get(id));
const index=()=>run(['archive'],'readonly',s=>s('archive').getAll());
async function put(id,raw,meta){
 return run(['content','archive'],'readwrite',s=>{
   if(meta)s('archive').put(meta,id);
   s('content').put(raw,id);
 });
}
const remove=id=>run(['content','archive'],'readwrite',s=>{s('archive').delete(id);s('content').delete(id);});

export function recoverProject(){
  const saved=localStorage.getItem(key);
  if(!saved)return null;
  if(saved!==marker)return validateProject(JSON.parse(saved));
  return getText('current').then(raw=>validateProject(JSON.parse(raw)));
}
export function createAutoSave(read,show){
  let version=0,timer;
  async function flush(){
    if(!timer)return;
    clearTimeout(timer);timer=null;
    const id=version;
    let text;
    try{
      text=JSON.stringify(read());
      if(text.length<=1600000){
        const previous=localStorage.getItem(key);
        localStorage.setItem(key,text);
        if(previous===marker)remove('current').catch(()=>{});
        show('已自动保存');return;
      }
    }catch{}
    try{
      if(!text)throw Error('empty');
      await put('current',text);
      if(id!==version)return;
      localStorage.setItem(key,marker);
      show('已自动保存');
    }catch{
      if(id!==version)return;
      try{
        if(!text)throw Error('empty');
        localStorage.setItem(key,text);show('已自动保存');
      }catch{show('请下载项目保存',true);}
    }
  }
  return {
    schedule(){version++;clearTimeout(timer);show('正在保存…');timer=setTimeout(flush,260);},
    flush,
    get changed(){return version>0;}
  };
}
export function openArchive(api){
  api.openModal(`<header class="modal-header"><div><h2>本机存档</h2><p>为当前单图保留一个可恢复版本，包含工作表、处理记录和排版。</p></div><button class="icon-button" data-action="close-modal" aria-label="关闭">✕</button></header>
  <div class="modal-body"><div class="archive-top"><label><span>版本名称</span><input class="form-control" maxlength="80" aria-label="版本名称" value="${esc(api.getState().projectName.slice(0,80))}"></label>
  <button class="button primary" data-archive="new">新建存档</button></div><div class="archive-list"></div></div>
  <footer class="modal-footer"><p>存档只保存在当前应用或浏览器中。清理本机数据会移除存档，重要版本请另存文件。</p><button class="button soft" data-action="close-modal">完成</button></footer>`);
  const root=document.querySelector('#modal-content'),list=root.querySelector('.archive-list'),add=root.querySelector('[data-archive=new]');
  const format=new Intl.DateTimeFormat('zh-CN',{dateStyle:'short',timeStyle:'short'});
  let records=[],busy=false;
  const loaded=()=>list.isConnected;
  const failed=e=>{
    if(!loaded())return;
    list.textContent=e.message;add.disabled=true;
  };
  async function refresh(){
    records=(await index()).sort((a,b)=>b.created-a.created);
    if(!loaded())return;
    list.innerHTML=records.map((r,i)=>`<section data-record="${i}"><div><strong>${esc(r.name)}</strong><small>${esc(format.format(r.created))}　·　${r.rows.toLocaleString()} 行　·　${r.curves} 条曲线</small></div><div>
      <button class="text-button" data-archive="open">打开</button>
      <button class="text-button" data-archive="save">另存文件</button>
      <button class="text-button" data-archive="delete">移除</button>
    </div></section>`).join('')||'<p>还没有存档。可以给当前图表命名，再点击「新建存档」。</p>';
    add.disabled=false;
  }
  root.onclick=async e=>{
    const b=e.target.closest('[data-archive]');if(!b||busy)return;
    const action=b.dataset.archive,rec=records[b.closest('[data-record]')?.dataset.record];
    busy=true;
    try{
      if(action==='new'){
        const name=root.querySelector('.archive-top input').value.trim();
        if(!name)throw Error('请填写本次存档名称。');
        const p=api.getState(),id='p-'+Date.now()+'-'+Math.random().toString(36).slice(2);
        await put(id,JSON.stringify(p),{id,name,created:Date.now(),rows:p.dataset.rows.length,curves:p.series.length});
        if(loaded()){await refresh();api.notify('已添加到本机存档');}
      }else if(action==='delete'){
        b.parentElement.innerHTML='<button class="text-button" data-archive="confirm">确认移除</button><button class="text-button" data-archive="cancel">取消</button>';
      }else if(action==='confirm'){await remove(rec.id);await refresh();}
      else if(action==='cancel')await refresh();
      else{
        const raw=await getText(rec.id);
        if(!loaded())return;
        const p=validateProject(JSON.parse(raw));
        if(action==='open'){api.apply(p);api.closeModal();api.notify('已恢复存档，可以撤销');}
        else downloadBlob(new Blob([JSON.stringify(p)],{type:'application/json'}),rec.name.replace(/[\\/:*?"<>|]/g,'_')+'.sciplot.json');
      }
    }catch(err){api.notify(err.message,true);}
    finally{busy=false;}
  };
  add.disabled=true;refresh().catch(failed);
}
