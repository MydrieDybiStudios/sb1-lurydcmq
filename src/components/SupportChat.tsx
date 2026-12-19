import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {ArrowLeft,Check,Headset,Send} from 'lucide-react';
import {supabase} from '../lib/supabaseClient';
import './edu-support.css';

type Ticket={owner:string;assignee:string|null;handle:string; status:'open'|'resolved';unread:number;preview?:string};
type Message={id:number;body:string;staff:boolean;handle:string;created_at:string};
type Inbox={staff:boolean;threads:Ticket[]};

export default function SupportChat({userId,onBack}:{userId:string;onBack:()=>void}){
  const [box,setBox]=useState<Inbox>();
  const [selected,pick]=useState(userId);
  const [messages,setMessages]=useState<Message[]>([]);
  const [busy,wait]=useState(false);
  const [notice,setNotice]=useState('');
  const [draft,write]=useState('');
  const token=useRef(0);
  const history=useRef<HTMLOListElement>(null);
  const last=messages[messages.length-1]?.id;
  useEffect(()=>{if(history.current)history.current.scrollTop=history.current.scrollHeight;},[last]);
  const read=useCallback(async(signal?:AbortSignal)=>{
    const generation=++token.current;
    const rpc=(p_op:string,p_owner?:string)=>{const req=supabase.rpc('edu_support',{p_op,p_owner});return signal?req.abortSignal(signal):req;};
    const result=await rpc('inbox');
    if(signal?.aborted||generation!==token.current)return;
    if(result.error){setNotice('Чат поддержки пока недоступен.');return;}
    const current=result.data as Inbox;
    const response=await rpc('read',selected);
    if(signal?.aborted||generation!==token.current)return;
    if(response.error){setNotice('Не удалось открыть обращение.');return;}
    setBox(current);setMessages(response.data as Message[]);
  },[selected]);
  useEffect(()=>{
    const ctl=new AbortController();
    void read(ctl.signal);
    const timer=window.setInterval(()=>{if(!document.hidden&&!busy)void read(ctl.signal)},15000);
    return ()=>{ctl.abort();clearInterval(timer);};
  },[read,busy]);
  const ticket=box?.threads.find(t=>t.owner===selected);
  const own=selected===userId;
  const writable=own||(ticket?.assignee===userId&&ticket.status==='open');
  async function run(op:string,event?:FormEvent){
    event?.preventDefault();
    if(busy||(!draft.trim()&&op==='send'))return;
    wait(true);setNotice('');
    try{
      const {data,error}=await supabase.rpc('edu_support',{p_op:op,p_owner:selected,p_text:op==='send'?draft.trim():null});
      if(error||data?.failure){setNotice(data?.failure??'Не удалось выполнить действие. Обновляю обращение.');return;}
      if(op==='send')write('');
    }finally{
      wait(false);void read();
    }
  }
  return <div className="edu-support">
    <button className="back-list" type="button" onClick={onBack}><ArrowLeft size={16}/> К диалогам</button>
    <header><Headset size={24} aria-hidden="true"/><div><h2>Администратор</h2><p>{box?.staff?'Очередь обращений':'Поддержка платформы'}</p></div></header>
    {box?.staff&&<div className="edu-support-queue" aria-label="Обращения пользователей">
      <button type="button" aria-pressed={own} onClick={()=>{setMessages([]);write('');pick(userId)}}>Моё обращение</button>
      {box.threads.filter(t=>t.owner!==userId).map(t=><button key={t.owner} type="button" aria-pressed={selected===t.owner} onClick={()=>{setMessages([]);write('');pick(t.owner)}}><b>@{t.handle}</b><span>{t.status==='resolved'?'Закрыто':t.assignee?'В работе':'Новое'}</span><small>{t.preview}</small></button>)}
    </div>}
    {!own&&ticket?.status==='open'&&<div className="edu-support-actions"><strong>@{ticket.handle}</strong>{ticket.assignee===userId?<button type="button" className="subtle" disabled={busy} onClick={()=>void run('resolve')}><Check size={16}/> Закрыть обращение</button>:<button type="button" className="action" disabled={busy} onClick={()=>void run('claim')}>Взять в работу</button>}</div>}
    <div className="edu-support-thread">{!!messages.length&&<ol ref={history} className="edu-support-messages" aria-label="Сообщения в обращении">{messages.map(m=><li key={m.id} data-staff={m.staff||undefined} data-own={(own?!m.staff:m.staff)||undefined}><b>{m.staff?'Администратор · ':''}@{m.handle}</b><p>{m.body}</p><time dateTime={m.created_at}>{new Date(m.created_at).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}</time></li>)}</ol>}
    {box&&!messages.length&&<p className="note">{own?'Пока нет сообщений. Напишите, чем можем помочь.':'В обращении пока нет сообщений.'}</p>}</div>
    {box&&writable&&<form className="edu-support-compose" onSubmit={e=>void run('send',e)}><label className="edu-field">Сообщение<textarea required value={draft} onChange={e=>write(e.target.value)} rows={3} maxLength={4000}/></label><button className="action" disabled={busy||!draft.trim()}><Send size={16}/> Отправить</button></form>}
    <p role="status">{notice||(!box?'Загрузка…':'')}</p>
  </div>;
}
