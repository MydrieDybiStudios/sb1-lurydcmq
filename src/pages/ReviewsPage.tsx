import SectionIntro from '../components/SectionIntro';
import { ArrowRight, Pencil } from 'lucide-react';
import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {supabase} from '../lib/supabaseClient';
import {enabled,unavailable} from '../lib/connected';
import './connected.css';
import './public-editorial.css';

type Review={id:string;body:string;created:string;mine:boolean;hidden?:boolean;reports?:number;author_handle?:string};
async function request<T>(op:string,args:Record<string,unknown>={}):Promise<T>{
  if(!enabled)throw Error(unavailable);
  const {data,error}=await supabase.rpc('edu_reviews',{op,args}).abortSignal(AbortSignal.timeout(15000));
  if(error)throw Error('Запрос не подтверждён. Повторите попытку.');
  if(data?.failure)throw Error(data.failure);
  return data as T;
}

export function ReviewList({moderating=false, all=false}:{moderating?:boolean;all?:boolean}){
  const [rows,list]=useState<Review[]>([]);
  const [id,session]=useState<string>();
  const [text,draft]=useState('');
  const [showAuthor,showName]=useState(false);
  const [page,go]=useState(0);
  const [revision,reload]=useState(0);
  const [status,notify]=useState(enabled?'Загрузка…':unavailable);
  const [busy,wait]=useState(false);
  const [target,choose]=useState<string>();
  useEffect(()=>{
    const {data}=supabase.auth.onAuthStateChange((_,s)=>session(s?.user.id));
    return ()=>data.subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    if(!enabled)return;
    let active=true;
    request<Review[]>(moderating?(all?'moderation':'queue'):'list',{offset:page*50}).then(data=>{if(active){list(data);notify('')}})
      .catch(error=>{if(active)notify(error.message)});
    return ()=>{active=false};
  },[moderating,all,page,revision,id]);
  async function action(op:string,args:Record<string,unknown>,message:string){
    wait(true);
    try{
      await request(op,args);
      if(op!=='flag'){draft('');choose(undefined);reload(n=>n+1)}
      notify(message);
    }catch(error){notify((error as Error).message)}
    finally{wait(false)}
  }
  return <section className={moderating?"sheet":"review-workspace"}><div id={moderating?undefined:"write-review"} className={moderating?undefined:"sheet review-compose"}>
    <h2>{moderating?(all?'Управление отзывами':'Жалобы на отзывы'):'Отзывы об обучении'}</h2>
    {enabled&&!moderating&&(id?<form onSubmit={e=>{e.preventDefault();void action('post',{body:text,show_author:showAuthor},'Отзыв опубликован.')}}>
      <label className="edu-field">Ваш отзыв<textarea rows={5} value={text} onChange={e=>draft(e.target.value)} minLength={12} maxLength={1200} required/></label>
      <label className="edu-field"><input type="checkbox" checked={showAuthor} onChange={e=>showName(e.target.checked)} /> Показать мой @ник и ссылку на профиль</label>
      <p className="note">Текст отзыва увидят все. Не указывайте в нём контакты и личные сведения.</p>
      <small className="note review-length">{text.length} / 1200 символов</small><button disabled={busy} className="action">Опубликовать</button>
    </form>:<Link to="/">Войдите, чтобы оставить отзыв →</Link>)}
    </div><div id={moderating?undefined:"published-reviews"} className={moderating?undefined:"sheet review-stream"}>{!moderating && <h2>Опубликованные отзывы</h2>}<p className="note" role="status">{status||(!rows.length&&(moderating?'Жалоб пока нет.':'Отзывов пока нет.'))}</p>
    {rows.map(r=><article key={r.id} className={moderating?"border-t py-4":"review-entry"}>
      <p className="note">{r.author_handle ? <Link className="underline" to={'/people/'+encodeURIComponent(r.author_handle)}>@{r.author_handle}</Link> : 'Анонимный отзыв'} · <time dateTime={r.created}>{new Date(r.created).toLocaleDateString('ru')}</time>{moderating && ' · ' + (r.hidden ? 'Скрыт' : 'Опубликован') + (r.reports ? ' · Жалоб: ' + r.reports : '')}</p>
      <p className="whitespace-pre-wrap my-3 review-body">{r.body}</p>
      {moderating?(r.id===target?<form onSubmit={e=>{e.preventDefault();const reason=new FormData(e.currentTarget).get('reason');void action(r.hidden?'restore':'hide',{id:r.id,reason},r.hidden?'Отзыв восстановлен.':'Отзыв скрыт. Причина сохранена.')}}>
        <label className="edu-field">{r.hidden ? 'Причина восстановления' : 'Причина скрытия'}<textarea name="reason" required minLength={8} maxLength={400}/></label>
        <button disabled={busy} className="action">Подтвердить</button> <button type="button" disabled={busy} onClick={()=>choose(undefined)}>Отмена</button>
      </form>:<button disabled={busy} className="subtle" onClick={()=>choose(r.id)}>{r.hidden ? 'Восстановить отзыв' : 'Скрыть отзыв'}</button>):id&&!r.mine&&
        <button disabled={busy} className="subtle" onClick={()=>action('flag',{id:r.id},'Жалоба передана модератору.')}>Пожаловаться</button>}
    </article>)}{all && <div className="actions"><button type="button" disabled={page===0||busy} onClick={()=>go(n=>n-1)}>Назад</button><button type="button" disabled={rows.length<50||busy} onClick={()=>go(n=>n+1)}>Далее</button></div>}</div>
  </section>;
}
export default function ReviewsPage(){
  return <main className="connected edu-reviews-page">
    <SectionIntro label="Обратная связь" title={<>Отзывы <span>учеников</span></>} description="Что оказалось полезным и что стоит улучшить в уроках и тренажёрах." photo="/images/section-covers/reviews.webp"><a href="#published-reviews">Читать отзывы <ArrowRight size={19}/></a><a href="#write-review">Оставить отзыв <Pencil size={18}/></a></SectionIntro>
    <div className="wrap py-6"><ReviewList/></div></main>;
}
