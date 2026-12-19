import { useId, useState, type FormEvent } from 'react';
import { Briefcase, Pencil, X } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import './project-contributions.css';

export function TeamContributionBadge({ label }: { label: string }) {
  return <span className="team-contribution-pill"><Briefcase size={14} aria-hidden="true"/>{label}</span>;
}

export function TeamContributionEditor({projectId,label,onSave}:{projectId:string;label:string|null;onSave:(label:string|null)=>void}) {
  const field = useId();
  const [open,setOpen]=useState(false);
  const [value,setValue]=useState('');
  const [pending,setPending]=useState(false);
  const [error,setError]=useState('');
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(pending) return;
    setPending(true);setError('');
    try {
      const {data,error:failure}=await supabase.rpc('edu_set_team_contribution',{pid:projectId,contribution:value});
      if(failure) throw failure;
      onSave(typeof data==='string'?data:null);
      setOpen(false);
    } catch {
      setError('Не удалось сохранить подпись. Проверьте доступ к проекту и повторите.');
    } finally { setPending(false); }
  }
  if(!open) return <button type="button" className="more team-contribution-edit" onClick={()=>{setValue(label||'');setError('');setOpen(true)}}>
    <Pencil size={15} aria-hidden="true"/>{label?'Изменить свою подпись':'Добавить свою подпись'}
  </button>;
  return <form className="team-contribution-form" onSubmit={save}>
    <label htmlFor={field}>Моя роль в работе</label>
    <input id={field} maxLength={60} value={value} disabled={pending} onChange={e=>setValue(e.target.value)}
      placeholder="Например, геолог" aria-describedby={field+'-help'}/>
    <p id={field+'-help'}>Видна команде и не меняет права. Пустое поле удаляет подпись.</p>
    <div className="team-contribution-actions">
      <button className="more" type="submit" disabled={pending}>{pending?'Сохраняем…':'Сохранить подпись'}</button>
      <button className="more" type="button" disabled={pending} onClick={()=>setOpen(false)}><X size={15} aria-hidden="true"/>Отмена</button>
    </div>
    {error&&<p role="alert">{error}</p>}
  </form>;
}

