import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {FilePenLine,Check,X} from 'lucide-react';
import {supabase} from '../lib/supabaseClient';
import './edu-support.css';

type Article={id:number;title:string;body:string;handle:string;can_review?:boolean};
export default function ArticleDesk({moderation=false}:{moderation?:boolean}){
 const [signed,session]=useState(false),[admin,role]=useState(false);
 const [compose,show]=useState(false),[pending,queue]=useState<Article[]>([]),[published,list]=useState<Article[]>([]);
 const [notice,notify]=useState(''),[busy,wait]=useState(false),[state,setState]=useState<'loading'|'ready'|'error'>('loading');
 const load=useCallback(async()=>{
  const {data,error}=await supabase.rpc('edu_articles',{p_op:'published'});
  setState(error?'error':'ready');
  if(!error&&Array.isArray(data))list(data);
  if(admin&&moderation){const {data:items,error:queueError}=await supabase.rpc('edu_articles',{p_op:'pending'});setState(queueError?'error':'ready');queue(Array.isArray(items)?items:[]);}
 },[admin,moderation]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  const {data}=supabase.auth.onAuthStateChange((_,s)=>session(Boolean(s)));
  return ()=>data.subscription.unsubscribe();
 },[]);
 useEffect(()=>{
  let active=true;
  if(signed)void supabase.rpc('is_admin').then(({data})=>{if(active)role(data===true);});
  else role(false);
  return ()=>{active=false;};
 },[signed]);
 async function act(op:string,id?:number,fields?:FormData){
  if(busy)return;
  wait(true);notify('');
  try{
    const {data,error}=await supabase.rpc('edu_articles',{p_op:op,p_id:id,p_title:fields?.get('title'),p_body:fields?.get('body')});
    if(error||data?.failure||data?.ok===false){notify(data?.failure??(data?.ok===false?'Материал уже обработан или вы его автор.':'Не удалось сохранить. Обновите страницу и повторите.'));return;}
    if(fields)show(false);
    notify(op==='submit'?'Материал отправлен на проверку.':op==='reject'?'Предложение отклонено.':'Статья опубликована.');
    await load();
  }finally{wait(false);}
 }
 function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();void act('submit',undefined,new FormData(e.currentTarget));}
 return <div className="edu-article-desk">
   {!moderation&&published.length>0&&<section aria-label="Публикации участников"><h2>Новые публикации</h2>{published.map(article=><details className="edu-article-card" key={article.id}><summary>{article.title} · @{article.handle}</summary><p className="edu-article-desk-copy">{article.body}</p></details>)}</section>}
   <section aria-label={moderation?'Модерация статей':'Редакция библиотеки'}><h2><FilePenLine size={21} aria-hidden="true"/> {moderation?'Модерация статей':'Редакция библиотеки'}</h2>
   <p>{moderation?'Новые статьи появляются в библиотеке только после проверки другим администратором.':signed?'Материал появится в библиотеке после проверки администратором.':'Войдите в аккаунт, чтобы предложить свою статью.'}</p>
   {!moderation&&signed&&state==='ready'&&<button type="button" className="action" aria-expanded={compose} onClick={()=>show(v=>!v)}>Написать статью</button>}
   {signed&&state==='loading'&&<p role="status">Загружаем редакцию…</p>}
   {signed&&state==='error'&&<p role="status">Не удалось загрузить редакцию. <button className="subtle" type="button" onClick={()=>void load()}>Повторить</button></p>}
   {!moderation&&compose&&signed&&state==='ready'&&<form onSubmit={submit}><label className="edu-field">Заголовок<input name="title" required minLength={5} maxLength={120}/></label><label className="edu-field">Текст статьи<textarea name="body" required minLength={50} maxLength={16000} rows={8}/></label><button className="action" disabled={busy}>Отправить на проверку</button></form>}
   {moderation&&state==='ready'&&admin&&pending.length===0&&<p>На проверке пока ничего нет.</p>}
   {moderation&&signed&&admin&&pending.length>0&&<section aria-label="Материалы на проверке"><h3>На проверке</h3>{pending.map(article=><details key={article.id} className="edu-article-card"><summary>{article.title} · @{article.handle}</summary><p className="edu-article-desk-copy">{article.body}</p>{article.can_review===false?<p className="note">Ваш материал проверит другой администратор.</p>:<div className="edu-article-actions"><button type="button" className="action" disabled={busy} onClick={()=>void act('approve',article.id)}><Check size={16}/> Одобрить и опубликовать</button><button type="button" className="subtle" disabled={busy} onClick={()=>void act('reject',article.id)}><X size={16}/> Отклонить</button></div>}</details>)}</section>}
   <p role="status">{notice}</p></section>
 </div>;
}
