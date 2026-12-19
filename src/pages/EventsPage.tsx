import { eventRegistrationMessage } from '../lib/eventRegistration';
import './events-editorial.css';
import {Link} from 'react-router-dom';
import { useEffect, useState } from 'react';
import { isConfigured, supabase } from '../lib/supabaseClient';
import { EventCard } from '../components/EventCard';
import { ArrowDown, ArrowUpRight, Search } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';

const eventGroups = [
  ['lecture', 'Лекции'], ['webinar', 'Вебинары'], ['meeting', 'Встречи'],
  ['excursion', 'Экскурсии'], ['masterclass', 'Мастер-классы'], ['other', 'Другие события'],
] as const;

export const EventsPage = ({onLogin}:{onLogin:()=>void}) => {
  const [events, setEvents] = useState<import('../types/event').Event[]>([]);
  const [params,setParams] = useSearchParams();
  const period = params.get('period');
  const filter = period==='all' || period==='past' ? period : 'upcoming';
  const search = params.get('q') ?? '';
  const change = (key:string,value:string) => {
    const next = new URLSearchParams(params);
    if(value) next.set(key,value);
    else next.delete(key);
    setParams(next,{replace:true});
  };
  const [failure,setFailure] = useState('');
  const [authDenied,setAuthDenied] = useState(false);
  const [revision,setRevision] = useState(0);
  const refresh = ()=>setRevision(n=>n+1);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<import('@supabase/supabase-js').User|null>(null);
  const [registeredEvents, setRegisteredEvents] = useState<string[]>([]);
  useEffect(()=>{
    if(!isConfigured) return;
    const {data}=supabase.auth.onAuthStateChange((_,session)=>setUser(session?.user ?? null));
    return ()=>data.subscription.unsubscribe();
  },[]);

  useEffect(()=>{
    if(user) void fetchUserRegistrations(user.id);
    else setRegisteredEvents([]);
  },[user]);

  useEffect(()=>{
    const controller = new AbortController();
    const {signal} = controller;
    setLoading(true);
    setFailure('');
    setAuthDenied(false);
    let deadline: number | undefined;
    async function load() {
      if(!isConfigured) {
        setFailure('Сервис мероприятий не подключён.');
        setLoading(false);
        return;
      }
      deadline = window.setTimeout(()=>{
        controller.abort();
        setFailure('Афиша долго не отвечает. Попробуйте ещё раз.');
        setLoading(false);
      },10000);
      let query=supabase.from('events').select('*');
      const now=new Date().toISOString();
      if(filter==='upcoming') query=query.gt('start_time',now);
      if(filter==='past') query=query.lt('end_time',now);
      if(search.trim()) query=query.ilike('title','%'+search.trim()+'%');
      const {data,error,status}=await query.order('start_time',{ascending:filter==='upcoming'}).abortSignal(signal);
      clearTimeout(deadline);
      if(signal.aborted) return;
      setAuthDenied(Boolean(error) && (status===401 || status===403));
      if(error) setFailure(status===401 || status===403 ? 'Нет доступа к афише.' :
        status===0 ? 'Нет связи с афишей. Проверьте подключение.' : 'Не удалось загрузить мероприятия.');
      setEvents(data ?? []);
      setLoading(false);
    }
    const timer=setTimeout(load,search?250:0);
    return ()=>{clearTimeout(timer);clearTimeout(deadline);controller.abort()};
  },[filter,search,revision,user?.id]);
  const fetchUserRegistrations = async (userId: string) => {
    const { data } = await supabase
      .from('event_registrations')
      .select('event_id')
      .eq('user_id', userId);
    setRegisteredEvents(data?.map(r => r.event_id) || []);
  };



  const [pendingEvent, setPendingEvent] = useState<string | null>(null);
  const [registrationNotice, setRegistrationNotice] = useState('');
  const changeRegistration = async (eventId: string, register: boolean) => {
    if (!user) { onLogin(); return; }
    if (pendingEvent !== null) return;
    setPendingEvent(eventId);
    setRegistrationNotice('');
    try {
      const { error } = await supabase.rpc(register ? 'register_for_event' : 'cancel_registration', {
        p_event_id: eventId,
        p_user_id: user.id
      });
      if (error) throw error;
      setRegisteredEvents(prev => register ? [...new Set([...prev, eventId])] : prev.filter(id => id !== eventId));
      setRegistrationNotice(register ? 'Вы записаны на мероприятие.' : 'Запись отменена.');
      refresh();
      void fetchUserRegistrations(user.id);
    } catch (error) {
      setRegistrationNotice(eventRegistrationMessage(error, register));
      refresh();
    } finally {
      setPendingEvent(null);
    }
  };

  const guestDenied=authDenied && !user;
  const nearest = !loading && !failure && filter!=='past'
    ? events.filter(event=>new Date(event.start_time).getTime()>Date.now())
        .sort((a,b)=>new Date(a.start_time).getTime()-new Date(b.start_time).getTime())[0] : undefined;
  return (
    <main className="edu-afisha">
      <div className="edu-afisha-frame">
        <header className="edu-afisha-hero">
          <div className="edu-afisha-hero-copy">
            <p className="edu-afisha-kicker">Афиша · Югра.Нефть</p>
            <h1>Мероприятия<br/>и встречи</h1>
            <p>Лекции, экскурсии и встречи с отраслевыми специалистами.</p>
            <div className="edu-afisha-actions">
              {guestDenied ? <button type="button" className="edu-afisha-cta" onClick={onLogin}>Войти в аккаунт</button>
                : <><a className="edu-afisha-cta" href="#event-filters">К списку событий <ArrowDown size={17} aria-hidden="true"/></a><Link className="edu-afisha-secondary" to="/cabinet#my-events">Мои мероприятия</Link></>}
            </div>
          </div>
        </header>
        {guestDenied ? <section className="edu-afisha-panel edu-afisha-state">
          <p className="edu-afisha-overline">Участие</p>
          <h2>Войдите, чтобы открыть афишу</h2>
          <p>В аккаунте можно посмотреть расписание, записаться на событие и отменить запись, если планы изменятся.</p>
        </section> : <>
          {nearest && <section className="edu-afisha-panel edu-afisha-lead" aria-label="Ближайшее событие">
            <div><p>Ближайшее событие · <time dateTime={nearest.start_time}>{new Date(nearest.start_time).toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}</time></p><h2>{nearest.title}</h2></div>
            <Link className="edu-afisha-link" to={'/events/'+nearest.id}>Открыть событие <ArrowUpRight aria-hidden="true"/></Link>
          </section>}
          <div id="event-filters" className="edu-afisha-tools">
            <div className="edu-afisha-period" role="group" aria-label="Период мероприятий">
              {(['upcoming','past','all'] as const).map(f=><button key={f} type="button" aria-pressed={filter===f} onClick={()=>change('period',f)}>{f==='all'?'Все':f==='upcoming'?'Предстоящие':'Прошедшие'}</button>)}
            </div>
            <label className="edu-afisha-search"><Search aria-hidden="true"/><input type="search" aria-label="Поиск мероприятий" placeholder="Найти мероприятие" value={search} onChange={e=>change('q',e.target.value)}/></label>
          </div>
          {!loading && !failure && <p className="edu-afisha-count" role="status">Событий в подборке: {events.length}</p>}
          {registrationNotice && <p role="status" className="edu-afisha-notice">{registrationNotice}</p>}
          {loading ? <div className="edu-afisha-panel edu-afisha-state" role="status">Загрузка афиши…</div>
            : failure ? <div className="edu-afisha-panel edu-afisha-state" role="alert"><h2>Афиша временно недоступна</h2><p>{failure}</p><button className="edu-afisha-secondary" type="button" onClick={refresh}>Повторить</button></div>
            : events.length===0 ? <div className="edu-afisha-panel edu-afisha-state"><h2>Мероприятий не найдено</h2><p>Попробуйте другой запрос или посмотрите события за все даты.</p><button className="edu-afisha-secondary" type="button" onClick={()=>setParams({period:'all'},{replace:true})}>Показать все</button></div>
            : <div className="edu-afisha-list">
              {eventGroups.map(([key,title])=>{
                const group=events.filter(event=>key==='other'?!eventGroups.some(([known])=>known===event.event_type):event.event_type===key);
                return group.length>0 && <section key={key} className="edu-afisha-group" aria-labelledby={'event-'+key}>
                  <h2 id={'event-'+key}>{title}<span>{group.length}</span></h2>
                  <div className="edu-afisha-grid">{group.map(event=><EventCard key={event.id} event={event} onRegister={id=>void changeRegistration(id,true)} onCancel={id=>void changeRegistration(id,false)} registrationPending={pendingEvent===event.id} isRegistered={registeredEvents.includes(event.id)}/>)}</div>
                </section>;
              })}
            </div>}
        </>}
      </div>
    </main>
  );
};
