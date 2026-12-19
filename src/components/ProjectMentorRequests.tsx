import {useEffect,useState,type FormEvent} from 'react';
import {supabase,isConfigured} from '../lib/supabaseClient';
import './project-mentor-requests.css';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Item={id:string;name:string;created:string};

export function useProjectSupervisor(accountId?:string){
 const [state,set]=useState<{account?:string;valid:boolean}>();
 useEffect(()=>{
  if(!accountId||!isConfigured)return;
  const abort=new AbortController();
  supabase.rpc('edu_project_supervisor').abortSignal(AbortSignal.any([abort.signal,AbortSignal.timeout(7000)])).then(({data,error})=>{
   if(!abort.signal.aborted)set({account:accountId,valid:!error&&data===true});
  },()=>{if(!abort.signal.aborted)set({account:accountId,valid:false});});
  return()=>abort.abort();
 },[accountId]);
 return state&&state.account===accountId?state.valid:undefined;
}

export function MentorJoinForm(){
 const [pid,set]=useState(''),[status,tell]=useState(''),[busy,wait]=useState(false);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();const project=pid.trim();
  if(!uuid.test(project)){tell('Проверьте ID: его можно скопировать у руководителя на вкладке «Команда».');return;}
  wait(true);tell('');
  try{
   const {data,error}=await supabase.rpc('edu_project_mentor_request',{operation:'request',pid:project}).abortSignal(AbortSignal.timeout(10000));
   if(error||data?.received!==true)throw Error('request failed');
   set('');tell('Запрос обработан. Если проект доступен, руководитель получит запрос. После одобрения проект появится в «Я педагог».');
  }catch{tell('Не удалось отправить запрос. Попробуйте позже.');}finally{wait(false);}
 }
 return <form className="project-mentor-requests" onSubmit={event=>void submit(event)}>
   <h3>Присоединиться к проекту</h3><p>Введите ID проекта. Доступ откроется только после согласия руководителя.</p>
   <div><label>ID проекта<input value={pid} required onChange={event=>set(event.target.value)} maxLength={36} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" spellCheck={false}/></label>
   <button type="submit" disabled={busy}>{busy?'Отправляем…':'Отправить запрос'}</button></div>
   {status&&<p role="status">{status}</p>}
 </form>;
}

export function ProjectMentorQueue({project}:{project:string}){
 const [items,set]=useState<Item[]>([]),[status,tell]=useState(''),[busy,wait]=useState(''),[revision,refresh]=useState(0);
 useEffect(()=>{
  const ctl=new AbortController();
  supabase.rpc('edu_project_mentor_request',{operation:'list',pid:project}).abortSignal(AbortSignal.any([ctl.signal,AbortSignal.timeout(10000)])).then(({data,error})=>{
   if(ctl.signal.aborted)return;
   if(error)tell('Запросы педагогов пока недоступны.');else set(Array.isArray(data)?data:[]);
  },()=>{if(!ctl.signal.aborted)tell('Не удалось загрузить запросы.');});
  return()=>ctl.abort();
 },[project,revision]);
 async function decide(id:string,approve:boolean){
  if(busy)return;wait(id);tell('');
  try{
   const {data,error}=await supabase.rpc('edu_project_mentor_request',{operation:approve?'approve':'decline',pid:project,request_id:id}).abortSignal(AbortSignal.timeout(10000));
   if(error||data?.saved!==true)throw Error('decision failed');
   set(items=>items.filter(item=>item.id!==id));tell(approve?'Педагог добавлен. Обновите команду, чтобы увидеть его в списке.':'Запрос отклонён.');
  }catch{tell('Не удалось сохранить решение. Обновите список и попробуйте снова.');}finally{wait('');}
 }
 return <section className="project-mentor-requests"><h3>Запросы педагогов</h3>
 <div><label>ID проекта<input value={project} readOnly aria-label="ID проекта"/></label><button type="button" onClick={()=>void navigator.clipboard.writeText(project).then(()=>tell('ID скопирован.'),()=>tell('Выделите и скопируйте ID из поля.'))}>Скопировать ID</button></div>
 {!items.length?<p>Нет запросов на подключение.</p>:<ul>{items.map(item=><li key={item.id}><strong>{item.name}</strong><button type="button" disabled={Boolean(busy)} onClick={()=>void decide(item.id,true)}>Принять</button><button type="button" disabled={Boolean(busy)} onClick={()=>void decide(item.id,false)}>Отклонить</button></li>)}</ul>}
 <button type="button" onClick={()=>refresh(n=>n+1)}>Обновить</button>{status&&<p role="status">{status}</p>}</section>;
}
