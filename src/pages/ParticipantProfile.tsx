import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Award, GraduationCap, MessageCircle, UserRound } from 'lucide-react';
import { enabled, normalize, valid } from '../lib/connected';
import { fetchMedia, media } from '../lib/media';
import { supabase } from '../lib/supabaseClient';
import './connected.css';

type Participant = {
  handle: string; display: string; verified?: string; messages: boolean; details: boolean;
  bio?: string; interests?: string; completed?: number; awards?: number;
  avatar?: string; cover?: string;
};

export default function ParticipantProfile() {
  const { handle: param } = useParams();
  const navigate = useNavigate();
  function goBack() {
    if (typeof window.history.state?.idx === 'number' && window.history.state.idx > 0) navigate(-1);
    else navigate('/profile');
  }
  const handle = normalize(param ?? '');
  const [person, show] = useState<Participant | null>();
  const [photos, setPhotos] = useState<Record<string,string>>({});
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    const images: string[] = [];
    show(undefined);
    setPhotos({});
    setError('');
    async function load() {
      if (!enabled || !valid(handle)) { show(null); return; }
      const { data, error } = await supabase.rpc('edu_person_card', { person_handle: handle });
      if (!live) return;
      if (error) { setError('Не удалось загрузить профиль.'); show(null); return; }
      const card: Participant | null = data;
      show(card);
      if (!media || !card?.details) return;
      await Promise.all((['avatar','cover'] as const).map(async key => {
        if (!card[key]) return;
        const url = await fetchMedia(card[key]).catch(() => '');
        if (!url) return;
        if (!live) { URL.revokeObjectURL(url); return; }
        images.push(url);
        setPhotos(prev=>({...prev,[key]:url}));
      }));
    }
    void load().catch(() => { if (live) { setError('Не удалось загрузить профиль.'); show(null); } });
    return () => { live=false; images.forEach(url=>URL.revokeObjectURL(url)); };
  },[handle]);
  return <main className="connected edu-participant-page">
    <div className="wrap">
      <button type="button" onClick={goBack} className="edu-participant-back"><ArrowLeft size={17} aria-hidden="true"/> Назад</button>
      {person === undefined ? <p role="status">Загружаем профиль…</p> : !person ? <p role="status">{error || 'Профиль недоступен.'}</p> :
        <section className="sheet edu-participant-card">
          <div className="edu-participant-cover">{photos.cover && <img src={photos.cover} alt=""/>}</div>
          <header>
            <div className="edu-participant-avatar">{photos.avatar ? <img src={photos.avatar} alt=""/> : <UserRound size={30} aria-hidden="true"/>}</div>
            <div><h1>{person.display}</h1><p>@{person.handle}{person.verified ? ' · ' + person.verified : ''}</p></div>
            {person.messages && <Link to={'/people?contact='+encodeURIComponent(person.handle)} className="edu-participant-message"><MessageCircle size={17} aria-hidden="true"/> Написать</Link>}
          </header>
          <div className="edu-participant-details">
            <h2>Сводка профиля</h2>
            <p className="edu-participant-contact">{person.messages ? 'Переписка доступна по запросу' : 'Запросы на переписку отключены'}</p>
            {person.details ? <><div className="edu-participant-metrics">
              <div><GraduationCap size={20} aria-hidden="true"/><strong>{person.completed ?? 0}</strong><span>Курсов завершено</span></div>
              <div><Award size={20} aria-hidden="true"/><strong>{person.awards ?? 0}</strong><span>Достижений</span></div>
            </div>
            {person.bio && <section><h2>О себе</h2><p>{person.bio}</p></section>}
            {person.interests && <section><h2>Интересы</h2><p>{person.interests}</p></section>}
            </> : <p className="note">Участник не открыл подробности профиля.</p>}
          </div>
        </section>}
    </div>
  </main>;
}
