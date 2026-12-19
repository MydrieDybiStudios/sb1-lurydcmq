import { useEffect, useState } from 'react';
import { useOutletContext, Link } from 'react-router-dom';
import { ArrowRight, FolderKanban, MessageSquare } from 'lucide-react';
import { call } from '../lib/connected';
import {MentorJoinForm} from './ProjectMentorRequests';
import { supabase } from '../lib/supabaseClient';

type Membership={project_id:string;projects:{id:string;title:string}|null};
type MentorRequest={id:string;kind:string;status:string;outgoing:boolean};

export default function MentorWorkspace({accountId,embedded=false}:{accountId?:string;embedded?:boolean}){
  const outletId=useOutletContext<string>();
  const userId=accountId??outletId;
  const [items,setItems]=useState<Membership[]>([]);
  const [pending,setPending]=useState<MentorRequest[]>([]);
  const [status,setStatus]=useState<'loading'|'ready'|'failed'>('loading');
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    if(!userId){return;}
    const controller=new AbortController();
    Promise.all([
      supabase.from('project_members').select('project_id,projects(id,title)').eq('user_id',userId).eq('role','mentor').abortSignal(controller.signal),
      call<{requests:MentorRequest[]}>('inbox'),
    ]).then(([result,inbox])=>{
      if(controller.signal.aborted) return;
      if(result.error) throw result.error;
      setItems((result.data??[]) as unknown as Membership[]);
      setPending(inbox.requests.filter(r=>r.kind==='mentor'&&r.status==='pending'&&!r.outgoing));
      setStatus('ready');
    }).catch(()=>{if(!controller.signal.aborted)setStatus('failed');});
    return ()=>controller.abort();
  },[userId,revision]);
  return <section className="mentor-workspace" aria-label="Рабочая область наставника">
    {!embedded&&<h3>Кабинет педагога</h3>}
    <MentorJoinForm/>
    {status==='loading'&&<p role="status">Загружаем проекты и запросы…</p>}
    {status==='failed'&&<p role="alert">Не удалось загрузить рабочую область. <button className="subtle" onClick={()=>{setStatus('loading');setRevision(n=>n+1);}}>Повторить</button></p>}
    {status==='ready'&&<div className="mentor-workspace-grid">
      <div><h4><FolderKanban size={19} aria-hidden="true"/> Мои проекты <span>{items.length}</span></h4>
        <p><Link to="/projects?role=mentor">Я педагог · курируемые проекты <ArrowRight size={16} aria-hidden="true"/></Link></p>
        {items.length?<ul>{items.map(p=><li key={p.project_id}><Link className="mentor-project-link" to={'/projects/'+p.project_id+''}><span><strong>{p.projects?.title||'Проект'}</strong><small>Открыть проект</small></span><ArrowRight size={18} aria-hidden="true"/></Link></li>)}</ul>:<p>Здесь появятся проекты, в которых вас назначат наставником.</p>}</div>
      <div><h4><MessageSquare size={19} aria-hidden="true"/> Входящие запросы <span>{pending.length}</span></h4>
        {pending.length?<p><Link to={'/mentors?request='+encodeURIComponent(pending[0].id)}>Открыть первый запрос <ArrowRight size={16} aria-hidden="true"/></Link></p>:<p>Новых запросов нет.</p>}
        <p><Link to="/cabinet#courses">Открыть все курсы <ArrowRight size={16} aria-hidden="true"/></Link></p>
        <p><Link to="/chats">Перейти в переписку <ArrowRight size={16} aria-hidden="true"/></Link></p></div>
    </div>}
  </section>;
}
