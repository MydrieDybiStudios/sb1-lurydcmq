import { eventRegistrationMessage, eventRegistrationState } from '../lib/eventRegistration';
import './events-editorial.css';
import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { Event } from '../types/event';
import { Calendar, Clock, Users, MapPin, ExternalLink, ArrowLeft, ArrowDown, Check } from 'lucide-react';

export const EventDetailPage = ({onLogin}:{onLogin:()=>void}) => {
  const { id } = useParams<{ id: string }>();
  const [failed,setFailed] = useState(false);
  const [authDenied,setAuthDenied]=useState(false);
  const [event, setEvent] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<import('@supabase/supabase-js').User|null>(null);
  const [isRegistered, setIsRegistered] = useState(false);

  const fetchEvent = React.useCallback(async () => {
    if (!id) return;
    setLoading(true);
    const { data,error,status } = await supabase.from('events').select('*').eq('id', id).maybeSingle();
    setFailed(Boolean(error));
    setAuthDenied(Boolean(error) && (status===401 || status===403));
    setEvent(data);
    setLoading(false);
  }, [id]);

  const fetchUser = React.useCallback(async () => {
    const { data } = await supabase.auth.getUser();
    setUser(data.user);
    if (data.user && id) {
      const { data: reg } = await supabase
        .from('event_registrations')
        .select('id')
        .eq('event_id', id)
        .eq('user_id', data.user.id)
        .maybeSingle();
      setIsRegistered(!!reg);
    }
  }, [id]);

  useEffect(()=>{void fetchEvent()},[fetchEvent,user?.id]);
  useEffect(()=>{
    const {data}=supabase.auth.onAuthStateChange((_,session)=>{
      setUser(session?.user ?? null);
      if (!session) setIsRegistered(false);
    });
    return ()=>data.subscription.unsubscribe();
  },[]);
  useEffect(()=>{if(user?.id)void fetchUser()},[user?.id,fetchUser]);

  const [registrationPending, setRegistrationPending] = useState(false);
  const [registrationNotice, setRegistrationNotice] = useState('');
  const changeRegistration = async (register: boolean) => {
    if (!user) { onLogin(); return; }
    if (!id || registrationPending) return;
    setRegistrationPending(true);
    setRegistrationNotice('');
    try {
      const { error } = await supabase.rpc(register ? 'register_for_event' : 'cancel_registration', {
        p_event_id: id,
        p_user_id: user.id
      });
      if (error) throw error;
      setIsRegistered(register);
      setRegistrationNotice(register ? 'Вы записаны на мероприятие.' : 'Запись отменена.');
    } catch (error) {
      setRegistrationNotice(eventRegistrationMessage(error, register));
    } finally {
      setRegistrationPending(false);
      void fetchEvent();
    }
  };

  const guestDenied=authDenied && !user;
  if (loading) return <main className="edu-afisha"><div className="edu-afisha-frame"><div className="edu-afisha-panel edu-afisha-state" role="status">Загрузка события…</div></div></main>;
  if (!event) return <main className="edu-afisha"><div className="edu-afisha-frame">
    <Link to="/events" className="edu-afisha-link"><ArrowLeft aria-hidden="true"/> К афише</Link>
    <section className="edu-afisha-panel edu-afisha-state">
      <p className="edu-afisha-overline">Афиша</p>
      <h1 className="edu-afisha-section-title">{guestDenied ? 'Войдите, чтобы открыть событие' : failed ? 'Не удалось загрузить мероприятие' : 'Мероприятие не найдено'}</h1>
      {guestDenied ? <button type="button" className="edu-afisha-cta" onClick={onLogin}>Войти в аккаунт</button> : failed && <button type="button" className="edu-afisha-secondary" onClick={()=>void fetchEvent()}>Повторить</button>}
    </section>
  </div></main>;

  const { full,closed } = eventRegistrationState(event);
  const start=new Date(event.start_time),end=new Date(event.end_time);
  const isUpcoming=start>new Date(),isPast=end<new Date();
  const date=start.toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const format={online:'Онлайн',offline:'Очно',hybrid:'Онлайн и очно'}[event.format];
  return <main className="edu-afisha">
    <div className="edu-afisha-frame">
      <Link to="/events" className="edu-afisha-link"><ArrowLeft aria-hidden="true"/> К афише</Link>
      <header className="edu-afisha-hero">
        <div className="edu-afisha-hero-copy">
          <p className="edu-afisha-kicker">Афиша · {event.status==='cancelled'?'Отменено':isPast?'Прошедшее событие':isUpcoming?'Предстоящее событие':'Сейчас проходит'}</p>
          <h1>{event.title}</h1><p><time dateTime={event.start_time}>{date}</time>{format && ' · '+format}</p>
          <div className="edu-afisha-actions"><a className="edu-afisha-cta" href="#event-participation">{isUpcoming?'Участие и детали':'Детали события'} <ArrowDown size={17} aria-hidden="true"/></a></div>
        </div>
      </header>
      <div className="edu-afisha-detail">
        <div className="edu-afisha-panel">
          <section><h2>О мероприятии</h2><p>{event.description || 'Описание пока не добавлено.'}</p></section>
          {event.speaker_name && <section><h3>Спикер</h3><p><strong>{event.speaker_name}</strong></p><p>{[event.speaker_position,event.speaker_company].filter(Boolean).join(', ')}</p></section>}
          {!!event.tags?.length && <section><h3>Темы</h3><div className="edu-afisha-row">{event.tags.map(tag=><span key={tag} className="edu-afisha-pill">{tag}</span>)}</div></section>}
        </div>
        <aside id="event-participation" className="edu-afisha-panel"><h2>Участие</h2>
          <ul className="edu-afisha-meta">
            <li><Calendar aria-hidden="true"/>{date}</li>
            <li><Clock aria-hidden="true"/>{start.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})} – {end.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}</li>
            <li><MapPin aria-hidden="true"/>{format}{event.platform && ' · '+event.platform}</li>
            <li><Users aria-hidden="true"/>Участников: {event.current_participants ?? 0}{event.max_participants == null ? '' : ' / '+event.max_participants}</li>
          </ul>
          {registrationNotice && <p role="status" className="edu-afisha-notice">{registrationNotice}</p>}
          {isUpcoming && !isPast && event.status!=='cancelled' && <div className="edu-afisha-participation edu-afisha-row">
            {isRegistered ? <><span className="edu-afisha-booked"><Check aria-hidden="true"/> Вы зарегистрированы</span><button className="edu-afisha-secondary" type="button" disabled={registrationPending} onClick={()=>void changeRegistration(false)}>Отменить запись</button></>
              : <button className="edu-afisha-cta" type="button" disabled={registrationPending||full||closed} onClick={()=>void changeRegistration(true)}>{registrationPending?'Подождите…':closed?'Запись закрыта':full?'Мест нет':'Записаться'}</button>}
          </div>}
          {isPast && event.recording_url && <a className="edu-afisha-link" href={event.recording_url} target="_blank" rel="noopener noreferrer">Смотреть запись <ExternalLink aria-hidden="true"/></a>}
        </aside>
      </div>
    </div>
  </main>;
};
