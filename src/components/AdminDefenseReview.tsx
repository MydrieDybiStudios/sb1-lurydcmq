import {useCallback,useEffect,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {ClipboardCheck,Download,ArrowLeft,Inbox} from 'lucide-react';
import {supabase} from '../lib/supabaseClient';
import {fetchMedia} from '../lib/media';
import DefenseSchedule from './DefenseSchedule';
import './defense-review.css';

type State='submitted'|'approved'|'revision';
type Submission={id:string;title:string;state:State;changed:string;author:string;own:boolean};
type Material={id:string;file_name:string;file_url:string|null;file_size:number|null};
type Detail=Submission&{description:string;note:string;materials:Material[]};
type Queue={pending:number;rows:Submission[];detail:Detail|null};
const labels={submitted:'На рассмотрении',approved:'Допущен к защите',revision:'На доработке'};
const signal='edu-defense-changed';
function date(value:string){return new Date(value).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'})}
async function queue(project?:string,offset=0){
  const {data,error}=await supabase.rpc('edu_defense_admin_queue',{selected_project:project??null,page_offset:offset})
    .abortSignal(AbortSignal.timeout(15000));
  if(error)throw error;
  return data as Queue;
}
function useDefenseInvalidation(listener:()=>void,enabled:boolean){
  useEffect(()=>{
    if(!enabled)return;
    let alive=true;
    let stop=()=>{};
    let timer:ReturnType<typeof setTimeout>;
    const schedule=()=>{clearTimeout(timer);timer=setTimeout(listener,180);};
    void supabase.auth.getSession().then(({data})=>{
      if(!alive||!data.session)return;
      const uid=data.session.user.id;
      const channel=supabase.channel('edu-defense:'+uid+':'+crypto.randomUUID())
        .on('postgres_changes',{event:'*',schema:'public',table:'edu_updates',filter:'uid=eq.'+uid},schedule)
        .subscribe();
      stop=()=>{void supabase.removeChannel(channel)};
    });
    window.addEventListener('focus',schedule);window.addEventListener(signal,schedule);
    const poll=window.setInterval(()=>{if(!document.hidden)schedule()},25000);
    return ()=>{alive=false;clearTimeout(timer);clearInterval(poll);stop();window.removeEventListener('focus',schedule);window.removeEventListener(signal,schedule)};
  },[enabled,listener]);
}
// eslint-disable-next-line react-refresh/only-export-components -- Admin sidebar shares this route-bound queue hook.
export function usePendingDefenseCount(enabled:boolean){
  const [count,setCount]=useState<number|null>(null);
  const refresh=useCallback(()=>{void queue().then(x=>setCount(x.pending),()=>setCount(null))},[]);
  useEffect(()=>{if(enabled)refresh()},[enabled,refresh]);
  useDefenseInvalidation(refresh,enabled);
  return enabled?count:null;
}
export default function AdminDefenseReview(){
  const [params,setParams]=useSearchParams();
  const project=params.get('project')??undefined;
  const [offset,setOffset]=useState(0),[data,setData]=useState<Queue>(),[busy,wait]=useState(false);
  const [error,fail]=useState(''),[ok,setOk]=useState('');
  const refresh=useCallback(()=>{
    let active=true;
    void queue(project,offset).then(value=>{if(active){setData(value);fail('')}},()=>{if(active)fail('Не удалось загрузить заявки. Проверьте права и подключение.')});
    return ()=>{active=false};
  },[project,offset]);
  useEffect(refresh,[refresh]);
  useDefenseInvalidation(refresh,true);
  async function decide(event:React.FormEvent<HTMLFormElement>,entry:Detail){
    event.preventDefault();
    const which=(event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;
    if(!which||busy)return;
    const reason=String(new FormData(event.currentTarget).get('reason')??'').trim();
    if(reason.length<8){fail('Напишите заключение от восьми символов.');return}
    wait(true);fail('');setOk('');
    try{
      const {error}=await supabase.rpc('edu_defense_admin_decide',{project_id:entry.id,decision:which.value,reason});
      if(error)throw error;
      setOk('Решение сохранено. Автору отправлено уведомление.');
      refresh();window.dispatchEvent(new Event(signal));
    }catch{fail('Решение не подтверждено. Обновите заявку: её мог уже рассмотреть другой администратор.')}
    finally{wait(false)}
  }
  async function download(entry:Detail,file:Material){
    if(!file.file_url?.startsWith('project/'+entry.id+'/'))return;
    try{
      const url=await fetchMedia(file.file_url);
      const a=document.createElement('a');a.href=url;a.download=file.file_name;a.click();
      setTimeout(()=>URL.revokeObjectURL(url),3000);
    }catch{fail('Материал недоступен. Проверьте, что заявка ещё на рассмотрении.')}
  }
  const detail=data?.detail && data.detail.id===project ? data.detail : undefined;
  return <section className="defense-review">
    <header className="defense-review__heading"><ClipboardCheck aria-hidden="true"/><div>
      <p>Управление проектами</p><h2>Защиты проектов</h2>
      <p>Рассмотрите работу и материалы команды. Решение увидит автор проекта.</p>
    </div>{data!==undefined&&<span className="defense-badge">На рассмотрении: {data.pending}</span>}</header>
    {error&&<p role="alert">{error} <button type="button" onClick={refresh}>Обновить</button></p>}
    {ok&&<p role="status">{ok}</p>}
    {project&&<Link className="defense-link" to="/admin/defenses"><ArrowLeft size={16}/> Все заявки</Link>}
    {project&&detail&&<article className="defense-sheet">
      <div className="defense-sheet__labels"><span className="defense-badge">{labels[detail.state]}</span><time>{date(detail.changed)}</time></div>
      <h3>{detail.title}</h3><p className="defense-muted">Автор: {detail.author}</p>
      <p className="defense-description">{detail.description||'Без описания.'}</p>
      <h4>Материалы защиты</h4>
      {!detail.materials.length&&<p className="defense-muted">Автор не прикрепил файлы.</p>}
      <ul className="defense-materials">{detail.materials.map(f=><li key={f.id}>
        <span>{f.file_name}</span>{f.file_url&&<button type="button" className="defense-link" onClick={()=>download(detail,f)}><Download size={16}/> Скачать</button>}
      </li>)}</ul>
      {detail.note&&<blockquote>{detail.note}</blockquote>}
      {detail.own&&detail.state==='submitted'&&<p role="status">Свой проект рассматривает другой администратор.</p>}
      {!detail.own&&detail.state==='submitted'&&<form onSubmit={e=>decide(e,detail)}>
        <label>Заключение<textarea name="reason" required minLength={8} maxLength={500} rows={3} placeholder="Что удалось или что нужно доработать"/></label>
        <div className="defense-actions"><button className="defense-primary" disabled={busy} value="approved">Допустить к защите</button>
          <button className="defense-secondary" disabled={busy} value="revision">Вернуть на доработку</button></div>
      </form>}
      <DefenseSchedule id={detail.id} key={detail.id} state={detail.state} admin owner={detail.own}/>
    </article>}
    {project&&data&&!detail&&!error&&data.rows.length===0&&<p>Заявка не найдена или недоступна.</p>}
    {!project&&data&&<>{data.rows.length===0?<p className="defense-empty"><Inbox aria-hidden="true"/> Заявок пока нет.</p>:
      <ul className="defense-queue">{data.rows.map(r=><li key={r.id}><Link to={'/admin/defenses?project='+encodeURIComponent(r.id)} onClick={()=>setOk('')}>
        <span><strong>{r.title}</strong><small>{r.author} · {date(r.changed)}</small></span><span className="defense-badge">{labels[r.state]}</span>
      </Link></li>)}</ul>}
      {(offset>0||data.rows.length===25)&&<div className="defense-actions">
        <button type="button" disabled={!offset} className="defense-secondary" onClick={()=>setOffset(Math.max(0,offset-25))}>Назад</button>
        <button type="button" disabled={data.rows.length<25} className="defense-secondary" onClick={()=>{setParams({});setOffset(offset+25)}}>Дальше</button>
      </div>}
    </>}
    {!data&&!error&&<p role="status">Загружаем заявки…</p>}
  </section>
}