import { useEffect, useId, useState, type ReactNode } from 'react';
import { ArrowRight, Bell, MessageCircle, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { call, enabled } from '../lib/connected';
import { supabase } from '../lib/supabaseClient';
import './cabinet-inbox.css';

type Room = { id:string; title:string; kind:string; preview?:string; sent?:string; unread:number };
type Note = { id:number; title:string; link:string; seen:boolean; created?:string };
type Peek<T> = { rows:readonly T[]; state:'pending'|'ready'|'error' };
const initial = {rows:[], state:'pending'} as const;
const newest = (value?:string) => Date.parse(value ?? '') || 0;
const origin = {headerOrigin:'cabinet'} as const;
function displayDate(value?:string) {
  if (!value || !newest(value)) return null;
  const date = new Date(value);
  return <time dateTime={date.toISOString()}>{date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})
    : date.toLocaleDateString('ru-RU',{day:'numeric',month:'short'})}</time>;
}
function Card({title,icon,href,action,peek,empty,retry,children}:{
  title:string; icon:ReactNode; href:string; action:string; peek:Peek<unknown>; empty:string;
  retry:()=>void; children:ReactNode;
}) {
  const heading = useId();
  return <section className="study-inbox-card" aria-labelledby={heading}>
    <div className="study-inbox-head">
      <div><span aria-hidden="true">{icon}</span><h2 id={heading}>{title}</h2></div>
      <Link to={href} state={origin} aria-label={action}><span className="study-inbox-action-full">{action}</span><span className="study-inbox-action-short" aria-hidden="true">Все</span><ArrowRight size={16} aria-hidden="true"/></Link>
    </div>
    {!enabled ? <p className="study-inbox-state">Сервис пока не подключён.</p>
      : peek.state === 'error' ? <p className="study-inbox-state" role="status">Не удалось загрузить. <button type="button" onClick={retry}>Повторить</button></p>
      : peek.state === 'pending' ? <p className="study-inbox-state" role="status">Загружаем…</p>
      : !peek.rows.length ? <p className="study-inbox-state">{empty}</p>
      : <ul className="study-inbox-list">{children}</ul>}
  </section>;
}
export default function CabinetInbox({userId}:{userId:string}) {
  const [rooms,setRooms] = useState<Peek<Room>>(initial);
  const [notes,setNotes] = useState<Peek<Note>>(initial);
  const [retry,setRetry] = useState(0);
  const reactId = useId();
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let generation = 0;
    let timer:ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      const seq = ++generation;
      const current = () => active && seq === generation;
      void call<Room[]>('rooms').then(rows => {
        if (current()) setRooms({state:'ready',rows:[...rows].sort((a,b)=>newest(b.sent)-newest(a.sent)).slice(0,3)});
      }).catch(() => {if (current()) setRooms({state:'error',rows:[]});});
      void call<{notes:Note[]}>('inbox').then(({notes}) => {
        if (current()) setNotes({state:'ready',rows:[...notes].sort((a,b)=>Number(a.seen)-Number(b.seen)||newest(b.created)-newest(a.created)||b.id-a.id).slice(0,3)});
      }).catch(() => {if (current()) setNotes({state:'error',rows:[]});});
    };
    const queue = () => {clearTimeout(timer);timer=setTimeout(update,150);};
    const channel = supabase.channel('cabinet-preview:'+userId+':'+reactId)
      .on('postgres_changes',{event:'*',schema:'public',table:'edu_updates',filter:'uid=eq.'+userId},queue)
      .on('system',{},({extension,status})=>{if(extension==='postgres_changes'&&status==='ok')queue();})
      .subscribe();
    update();
    window.addEventListener('focus',queue);
    return () => {active=false;clearTimeout(timer);window.removeEventListener('focus',queue);void supabase.removeChannel(channel);};
  },[userId,reactId,retry]);
  const refresh = () => {setRooms(initial);setNotes(initial);setRetry(value=>value+1);};
  return <>
    <Card title="Чаты" icon={<MessageCircle size={20}/>} href="/chats" action="Все чаты" peek={rooms}
      empty="Переписок пока нет. Новые диалоги появятся здесь." retry={refresh}>
      {rooms.rows.map(room=><li key={room.id}><Link state={origin} to={'/chats?room='+encodeURIComponent(room.id)}>
        <span className="study-inbox-row-icon" aria-hidden="true">{room.kind==='direct'?<MessageCircle size={17}/>:<Users size={17}/>}</span>
        <span className="study-inbox-text"><strong>{room.title}</strong><small>{room.preview||'Открыть переписку'}</small></span>
        <span className="study-inbox-meta">{displayDate(room.sent)}{room.unread>0&&<span aria-label={'Непрочитанных сообщений: '+room.unread} className="study-inbox-badge">{room.unread>99?'99+':room.unread}</span>}</span>
      </Link></li>)}
    </Card>
    <Card title="Уведомления" icon={<Bell size={20}/>} href="/notifications" action="Все уведомления" peek={notes}
      empty="Уведомлений пока нет. Здесь появятся приглашения и обновления." retry={refresh}>
      {notes.rows.map(note=><li key={note.id}><Link state={origin} to={/^\/(?![/\\])/.test(note.link)?note.link:'/notifications'} onClick={()=>{
        if(!note.seen)void call('seen',{id:note.id}).catch(()=>{});
      }}>
        <span className={'study-inbox-row-icon'+(note.seen?'':' study-inbox-new')} aria-hidden="true"><Bell size={17}/></span>
        <span className="study-inbox-text"><strong>{note.title}</strong><small>{note.seen?'Прочитано':'Новое'}</small></span>
        <span className="study-inbox-meta">{displayDate(note.created)}</span>
      </Link></li>)}
    </Card>
  </>;
}
