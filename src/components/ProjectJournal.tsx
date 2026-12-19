import { ClipboardCheck, RefreshCw, Upload } from 'lucide-react';
import {useCallback,useEffect,useState} from 'react';
import {supabase} from '../lib/supabaseClient';
import {media,upload} from '../lib/media';
import DefenseSchedule from './DefenseSchedule';
import './defense-review.css';

const labels:Record<string,string>={task:'Обновлены задачи',file:'Добавлен материал',member:'Добавлен участник',submitted:'Передан на рассмотрение',revision:'Требуется доработка',approved:'Допущен к защите',defense_scheduled:'Обновлено расписание защиты',defense_assessed:'Опубликована итоговая оценка',defense_mentor_recommendation:'Добавлена рекомендация наставника'};
type Journal={entries:{id:number;kind:string;created:string}[];defense:{state:string;note:string;changed:string}|null;reviewer:boolean};
type Attachment={id:string;file_name:string;file_url:string};
type Pick={rows:Attachment[];chosen:string[]};
export default function ProjectJournal({id,owner,defense}:{id:string;owner:boolean;defense:boolean}){
  const [journal,set]=useState<Journal>();
  const [error,fail]=useState('');
  const [busy,wait]=useState(false);
  const [confirmClear,setConfirmClear]=useState(false);
  const [clearing,setClearing]=useState(false);
  const [notice,setNotice]=useState('');
  const [attach,setAttach]=useState<Pick>();
  const [fileBusy,fileWait]=useState(false);
  const [materialsError,setMaterialsError]=useState(false);
  const load=useCallback(async(next?:string,reason?:string,files:string[]=[]):Promise<boolean>=>{
    fail('');
    wait(true);
    try{
      const result=(next==='submitted'
        ? supabase.rpc('edu_submit_defense',{project_id:id,material_ids:files})
        : supabase.rpc('edu_project_journal',{project_id:id,next_state:next,reason}))
        .abortSignal(AbortSignal.timeout(15000));
      const {error,data}=await result;
      if(error)throw error;
      set(data);return true;
    }catch{fail('Запрос не подтверждён. Обновите журнал.');return false}
    finally{wait(false)}
  },[id]);
  const resources=useCallback(async()=>{
    setMaterialsError(false);
    const [files,picked]=await Promise.all([
      supabase.from('project_files').select('id,file_name,file_url').eq('project_id',id).order('uploaded_at',{ascending:false}).limit(100)
        .abortSignal(AbortSignal.timeout(15000)),
      supabase.rpc('edu_defense_materials',{project_id:id}).abortSignal(AbortSignal.timeout(15000))
    ]);
    if(files.error||picked.error){setMaterialsError(true);return null}
    const chosen=(picked.data??[]) as string[];
    const rows=((files.data??[]) as Attachment[]).filter(f=>f.file_url.startsWith('project/'+id+'/'));
    const missing=chosen.filter(x=>!rows.some(f=>f.id===x));
    if(missing.length){
      const older=await supabase.from('project_files').select('id,file_name,file_url').eq('project_id',id).in('id',missing)
        .abortSignal(AbortSignal.timeout(15000));
      if(older.error){setMaterialsError(true);return null}
      rows.push(...((older.data??[]) as Attachment[]).filter(f=>f.file_url.startsWith('project/'+id+'/')));
    }
    return {rows,chosen};
  },[id]);
  useEffect(()=>{void load()},[load]);
  useEffect(()=>{
    let live=true;
    if(defense)void resources().then(x=>{if(live&&x)setAttach(x)},()=>{if(live)setMaterialsError(true)});
    return ()=>{live=false};
  },[defense,resources]);
  async function add(event:React.ChangeEvent<HTMLInputElement>){
    const file=event.target.files?.[0];event.target.value='';
    if(!file||fileBusy||!media)return;
    fileWait(true);fail('');
    try {
      const {data}=await supabase.auth.getUser();
      if(!data.user)throw Error('Сначала войдите в аккаунт.');
      const path=await upload(file,data.user.id,'project',id);
      const saved=await supabase.from('project_files').insert({project_id:id,user_id:data.user.id,file_name:file.name,
        file_url:path,file_size:file.size,file_type:path.endsWith('.pdf')?'application/pdf':'image/webp'}).select('id').single();
      if(saved.error)throw Error('Не удалось добавить материал. Проверьте раздел «Материалы».');
      const next=await resources();
      if(next)setAttach(prev=>{const chosen=prev?.chosen??next.chosen;return {...next,chosen:chosen.length<20?[...chosen,saved.data.id]:chosen}});
    }catch(e){fail((e as Error).message)}finally{fileWait(false)}
  }
  async function clearHistory(){
    if(!owner||busy||clearing)return;
    setClearing(true);fail('');setNotice('');
    try {
      const {data,error}=await supabase.rpc('edu_clear_project_activity',{pid:id}).abortSignal(AbortSignal.timeout(10000));
      if(error?.code==='42501'){fail('Очищать историю может только руководитель проекта.');return;}
      if(error?.code==='PGRST202'){fail('Очистка пока не подключена к этой базе. Обновите тестовую версию.');return;}
      if(error||data!==true)throw Error('clear failed');
      set(old=>old?{...old,entries:[]}:old);
      setConfirmClear(false);setNotice('Старые события скрыты.');
      await load();
    }catch{fail('Не удалось очистить историю. Попробуйте ещё раз.');}
    finally{setClearing(false);}
  }
  const state=journal?.defense?.state;
  const canSubmit=owner&&(!state||state==='revision');
  const copied=attach?.chosen.filter(id=>attach.rows.some(f=>f.id===id))??[];
  if(!defense)return <section><h2>История активности</h2>
    {error&&<p role="alert">{error}</p>}
    <div className="flex flex-wrap items-center gap-2"><button type="button" className="more" disabled={busy||clearing} onClick={()=>void load()}><RefreshCw size={15}/>Обновить</button>
    {owner&&!!journal?.entries.length&&!confirmClear&&<button type="button" className="more" disabled={busy||clearing} onClick={()=>setConfirmClear(true)}>Очистить историю</button>}</div>
    {confirmClear&&<div aria-label="Подтверждение очистки">
      <p>Скрыть старые события для команды? Задачи, файлы и служебные записи останутся.</p>
      <button type="button" className="more" disabled={busy||clearing} onClick={()=>void clearHistory()}>Очистить</button>
      <button type="button" className="more" disabled={clearing} onClick={()=>setConfirmClear(false)}>Отмена</button>
    </div>}
    {notice&&<p role="status">{notice}</p>}
    {journal?.entries.length===0&&!notice&&<p>В истории пока нет новых событий.</p>}
    {journal&&<ol className="defense-timeline space-y-3 mt-3">{journal.entries.map(entry=><li key={entry.id}>
      {labels[entry.kind]||entry.kind} · <time dateTime={entry.created}>{new Date(entry.created).toLocaleString('ru')}</time>
    </li>)}</ol>}
  </section>;
  return <section className="defense-review defense-sheet">
    <header className="defense-review__heading"><ClipboardCheck aria-hidden="true"/><div>
      <p>Проекты · защита</p><h2>Защита проекта</h2><p>Передайте работу и материалы на рассмотрение.</p></div>
      {journal&&<span className="defense-badge">{state?labels[state]:'Черновик'}</span>}
    </header>
    {error&&<p role="alert">{error}</p>}
    {busy&&!journal&&<p role="status">Загружаем статус…</p>}
    {journal?.defense?.note&&<blockquote>{journal.defense.note}</blockquote>}
    {state==='submitted'&&<p role="status">Заявка в очереди. После решения автор проекта получит уведомление.</p>}
    {state==='approved'&&<p role="status">Работа допущена администратором или ранее подтверждена. Итоговая оценка появится отдельно.</p>}
    {canSubmit&&journal&&<>
      <h3>Материалы защиты</h3>
      <p className="defense-muted">Можно выбрать до 20 файлов проекта или загрузить PDF либо изображение до 8 МБ.</p>
      {media&&<label className="defense-upload"><Upload size={16}/>{fileBusy?'Загрузка…':'Загрузить материал'}
        <input type="file" className="sr-only" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={fileBusy||busy} onChange={add}/>
      </label>}
      {materialsError&&<p role="alert">Не удалось загрузить материалы. <button className="defense-link" onClick={()=>void resources().then(x=>{if(x)setAttach(x)})}>Повторить</button></p>}
      {attach&&<ul className="defense-picks">{attach.rows.map(f=><li key={f.id}><label><input type="checkbox" checked={copied.includes(f.id)}
        disabled={busy||fileBusy||(!copied.includes(f.id)&&copied.length>=20)} onChange={e=>{
          const checked=e.currentTarget.checked;
          setAttach(old=>old&&({...old,chosen:checked?[...old.chosen,f.id]:old.chosen.filter(x=>x!==f.id)}));
        }}/>{f.file_name}</label></li>)}</ul>}
      {attach?.rows.length===0&&<p className="defense-muted">В проекте пока нет доступных файлов.</p>}
      <div className="defense-actions"><button className="defense-primary" disabled={busy||fileBusy||!attach||materialsError}
        onClick={()=>void load('submitted','',copied)}>{state==='revision'?'Отправить повторно':'Передать на рассмотрение'}</button>
        <span className="defense-muted">Выбрано: {copied.length}</span></div>
    </>}
    {!canSubmit&&attach&&copied.length>0&&<><h4>Прикреплённые материалы</h4>
      <ul className="defense-materials">{attach.rows.filter(f=>copied.includes(f.id)).map(f=><li key={f.id}>{f.file_name}</li>)}</ul></>}
    <DefenseSchedule id={id} state={state} owner={owner} mentor={journal?.reviewer===true}/>
    <button className="defense-link" disabled={busy} onClick={()=>{void load();void resources().then(x=>{if(x)setAttach(x)})}}><RefreshCw size={15}/>Обновить статус</button>
  </section>;
}