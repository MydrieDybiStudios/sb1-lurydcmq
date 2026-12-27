import {ProjectCoverImage} from './ProjectCoverMedia';
import {enabled} from '../lib/connected';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Search, Send, MessageSquare } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { myProjects, type Project } from '../lib/projects';

interface Comment {
  id:string;
  user_id:string;
  content:string;
  created_at:string;
}

interface Props {
  projectId:string;
  userId:string;
  title:string;
  names:Record<string,string>;
  team:ReactNode;
  select:(tab:string)=>void;
  conversationOnly?:boolean;
  leaveAction?:ReactNode;
}

function merge(previous:Comment[],incoming:Comment[]) {
  return [...new Map([...previous,...incoming].map(item=>[item.id,item])).values()]
    .sort((a,b)=>a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}

const size = 40;
export default function Discussion({projectId,userId,title,names,team,select,conversationOnly=false,leaveAction}:Props) {
  const [projects,setProjects] = useState<Project[]>([]);
  const [comments,setComments] = useState<Comment[]>([]);
  const [draft,setDraft] = useState('');
  const [sending,setSending] = useState(false);
  const [search,setSearch] = useState('');
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [more,setMore] = useState(false);
  const [reload,setReload] = useState(0);
  const pending = useRef<{content:string;id:string}>();
  const feed = useRef<HTMLDivElement>(null);

  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    setLoading(true);
    setError('');
    if(!conversationOnly)myProjects(userId).abortSignal(signal).then(({data})=>{
      if(!signal.aborted && data) setProjects(data);
    });
    async function load(){
      const {data,error}=await supabase.from('project_comments')
        .select('id,content,user_id,created_at').eq('project_id',projectId)
        .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(size+1).abortSignal(signal);
      if(signal.aborted) return;
      if(error) setError('Не удалось загрузить переписку.');
      if(data) {
        setMore(data.length>size);
        setComments(prev=>merge(prev,data.slice(0,size)));
        requestAnimationFrame(()=>{if(feed.current) feed.current.scrollTop=feed.current.scrollHeight});
      }
      setLoading(false);
    }
    void load();
    const channel=supabase.channel('project-'+projectId+'-comments')
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'project_comments',filter:'project_id=eq.'+projectId},payload=>{
        if(signal.aborted) return;
        const box=feed.current;
        const nearBottom=box && box.scrollHeight-box.scrollTop-box.clientHeight<80;
        setComments(prev=>merge(prev,[payload.new as Comment]));
        if(nearBottom) requestAnimationFrame(()=>{if(box)box.scrollTop=box.scrollHeight});
      })
      // Channel join can precede Postgres replication. Catch up after each actual subscription.
      .on('system',{},({extension,status})=>{
        if(extension==='postgres_changes' && status==='ok' && !signal.aborted) void load();
      }).subscribe();
    return ()=>{controller.abort();void supabase.removeChannel(channel)};
  },[projectId,userId,reload,conversationOnly]);

  async function older(){
    const first=comments[0];
    if(!first || loading) return;
    setLoading(true);
    const {data,error}=await supabase.from('project_comments').select('id,content,user_id,created_at')
      .eq('project_id',projectId)
      .or('created_at.lt.'+first.created_at+',and(created_at.eq.'+first.created_at+',id.lt.'+first.id+')')
      .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(size+1);
    setLoading(false);
    if(error) return setError('Не удалось загрузить историю.');
    const box=feed.current;
    const height=box?.scrollHeight ?? 0;
    setMore(data.length>size);
    setComments(prev=>merge(prev,data.slice(0,size)));
    requestAnimationFrame(()=>{if(box) box.scrollTop+=box.scrollHeight-height});
  }

  async function send(e:FormEvent){
    e.preventDefault();
    if(!draft.trim() || sending) return;
    setSending(true);
    const content=draft.trim();
    if(enabled && pending.current?.content!==content) pending.current={content,id:crypto.randomUUID()};
    const id=pending.current?.id;
    const columns='id,content,user_id,created_at';
    const result=await supabase.from('project_comments')
      .insert({...(id?{id}:{}),project_id:projectId,user_id:userId,content})
      .select(columns).abortSignal(AbortSignal.timeout(15000)).single();
    let saved=result.data;
    if(id && result.error?.code==='23505'){
      const existing=await supabase.from('project_comments').select(columns)
        .eq('project_id',projectId).eq('id',id).eq('user_id',userId)
        .abortSignal(AbortSignal.timeout(15000)).maybeSingle();
      if(existing.data?.content===content) saved=existing.data;
    }
    setSending(false);
    if(!saved) return setError(enabled?'Отправка не подтверждена. Повторите отправку.':'Отправка не подтверждена. Обновите историю перед повторной отправкой.');
    pending.current=undefined;
    const confirmed=saved;
    setComments(prev=>merge(prev,[confirmed]));
    setDraft('');
    setError('');
    requestAnimationFrame(()=>{if(feed.current)feed.current.scrollTop=feed.current.scrollHeight});
  }

  const visible=projects.filter(p=>p.title.toLowerCase().includes(search.trim().toLowerCase()));
  return <div className={'thread'+(conversationOnly?' teacher-chat-thread':'')}>
    {!conversationOnly&&<aside>
      <h2><MessageSquare/> Чаты проектов</h2>
      <label><Search size={18}/><input type="search" aria-label="Поиск по проектам" placeholder="Найти проект" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      {visible.map(p=><Link key={p.id} to={'/projects/'+p.id+'?tab=discussion'} aria-current={p.id===projectId?'page':undefined}>
        <ProjectCoverImage id={p.id}/>{p.title}</Link>)}
      {!visible.length && search && <p>Проектов не найдено</p>}
    </aside>}
    <div className="correspondence">
      <div><h2>{title}</h2>{!conversationOnly&&<><button onClick={()=>select('files')}>Файлы</button><button onClick={()=>select('tasks')}>Задачи</button><button onClick={()=>select('members')}>Команда</button>{leaveAction}</>}</div>
      <div className="messages" ref={feed} role="log" aria-label="Сообщения">
        {error && <p role="alert">{error} <button onClick={()=>setReload(n=>n+1)}>Обновить</button></p>}
        {loading ? <p>Загрузка переписки…</p> : more && <button onClick={older}>Предыдущие сообщения</button>}
        {!loading && !comments.length && !error && <p>В проекте пока нет сообщений.</p>}
        {comments.map(c=><article key={c.id}>
          <b>{names[c.user_id] || 'Участник'}</b>
          <time>{new Date(c.created_at).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})}</time>
          <p>{c.content}</p>
        </article>)}
      </div>
      <form onSubmit={send}>
        <input aria-label="Сообщение" disabled={sending} placeholder="Напишите сообщение…" value={draft} onChange={e=>setDraft(e.target.value)}/>
        <button aria-label="Отправить" disabled={!draft.trim()||sending}><Send size={20}/></button>
      </form>
    </div>
    {!conversationOnly&&<aside>
      <h2>О проекте</h2>
      <button onClick={()=>select('overview')}>{title}</button>
      <h3>Участники</h3>{team}
    </aside>}
  </div>;
}
