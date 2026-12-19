import { useId, useRef, useState } from 'react';
import PeopleDirectory from '../lib/PeopleDirectory';
import { NavLink } from 'react-router-dom';
import { Bell, GraduationCap, MessageCircle, UserRoundSearch, X } from 'lucide-react';
const items = [
  ['/chats', 'Чаты', MessageCircle],
  ['/mentors', 'Наставничество', GraduationCap], ['/notifications', 'Уведомления', Bell],
] as const;
export default function CommunicationNav({unread=0}:{unread?:number}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId(); const [open,setOpen]=useState(false);
  return <nav className="edu-comms-nav" aria-label="Разделы общения">
    {items.map(([to, label, Icon]) => <NavLink key={to} to={to}><Icon size={19} aria-hidden="true" /><span>{label}</span>{to==='/chats'&&unread>0&&<b className="study-inbox-badge" aria-label={'Непрочитанных сообщений: '+unread}>{unread>99?'99+':unread}</b>}</NavLink>)}
    <button className="edu-find-person" type="button" aria-haspopup="dialog" onClick={()=>{setOpen(true);dialog.current?.showModal()}}><UserRoundSearch size={18} aria-hidden="true"/>Найти участника</button>
    <dialog onClose={()=>setOpen(false)} ref={dialog} className="edu-directory-dialog" aria-labelledby={title} onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close()}}>
      <div><header><h2 id={title}>Найти участника</h2><button type="button" autoFocus aria-label="Закрыть поиск" onClick={()=>dialog.current?.close()}><X size={21} aria-hidden="true"/></button></header>
      {open && <PeopleDirectory embedded/>}</div>
    </dialog>
  </nav>;
}
