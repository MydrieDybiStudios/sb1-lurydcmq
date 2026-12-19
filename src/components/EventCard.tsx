import { ArrowUpRight, Calendar, Check, Clock, ExternalLink, MapPin, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { eventRegistrationState } from '../lib/eventRegistration';
import type { Event } from '../types/event';

interface EventCardProps {
  event: Event;
  onRegister?: (eventId: string) => void;
  onCancel?: (eventId: string) => void;
  isRegistered?: boolean;
  registrationPending?: boolean;
}
const eventLabels: Record<string, string> = {lecture:'Лекция', webinar:'Вебинар', meeting:'Встреча', excursion:'Экскурсия', masterclass:'Мастер-класс'};

export function EventCard({event,onRegister,onCancel,isRegistered,registrationPending}: EventCardProps) {
  const now=new Date(),start=new Date(event.start_time),end=new Date(event.end_time);
  const isUpcoming=start>now, isPast=end<now, isOngoing=start<=now&&end>=now;
  const {full,closed}=eventRegistrationState(event,now.getTime());
  const tone=event.status==='cancelled'?'cancelled':isPast?'past':isOngoing?'active':'upcoming';
  const status={cancelled:'Отменено',past:'Завершено',active:'Идёт сейчас',upcoming:'Предстоит'}[tone];
  const day=start.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
  const format={online:'Онлайн',offline:'Очно',hybrid:'Онлайн и очно'}[event.format];
  return <article className="edu-afisha-card">
    <div className="edu-afisha-card-top"><span>{eventLabels[event.event_type] ?? 'Событие'}</span><span className="edu-afisha-pill" data-tone={tone}>{status}</span></div>
    <h3><Link to={'/events/'+event.id}>{event.title}</Link></h3>
    <ul className="edu-afisha-meta">
      <li><Calendar aria-hidden="true"/><time dateTime={event.start_time}>{day}</time></li>
      <li><Clock aria-hidden="true"/>{start.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})} – {end.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}</li>
      <li><MapPin aria-hidden="true"/>{format}{event.platform && ' · '+event.platform}</li>
      {event.speaker_name && <li><Users aria-hidden="true"/>{event.speaker_name}{event.speaker_position && ', '+event.speaker_position}</li>}
    </ul>
    {!!event.description && <p>{event.description}</p>}
    <div className="edu-afisha-card-bottom">
      <div className="edu-afisha-row">
        <span className="edu-afisha-count">{event.current_participants ?? 0}{event.max_participants == null ? '' : ' / '+event.max_participants} участников</span>
        <Link className="edu-afisha-link" to={'/events/'+event.id} aria-label={'Подробнее: '+event.title}>Подробнее <ArrowUpRight aria-hidden="true"/></Link>
      </div>
      {isUpcoming && tone!=='cancelled' && (isRegistered
        ? <div className="edu-afisha-row"><span className="edu-afisha-booked"><Check aria-hidden="true"/> Вы записаны</span>{onCancel && <button className="edu-afisha-secondary" type="button" disabled={registrationPending} onClick={()=>onCancel(event.id)}>Отменить</button>}</div>
        : onRegister && <button className="edu-afisha-cta" type="button" disabled={registrationPending||full||closed} onClick={()=>onRegister(event.id)}>{registrationPending?'Подождите…':closed?'Запись закрыта':full?'Мест нет':'Записаться'}</button>)}
      {isPast && event.recording_url && <a className="edu-afisha-link" href={event.recording_url} target="_blank" rel="noopener noreferrer">Смотреть запись <ExternalLink aria-hidden="true"/></a>}
    </div>
  </article>;
}

