import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { isConfigured, supabase } from '../lib/supabaseClient';

interface CtaSectionProps {
  onLogin: () => void;
  onRegister: () => void;
}

export default function CtaSection({onLogin,onRegister}: CtaSectionProps) {
  const [id,setId] = useState<string|null>(null);
  const [needsDirection,setNeedsDirection] = useState(false);

  useEffect(()=>{
    if (!isConfigured) return;
    const {data} = supabase.auth.onAuthStateChange((_,session)=>setId(session?.user.id ?? null));
    return ()=>data.subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    setNeedsDirection(false);
    if (!id) return;
    const controller = new AbortController();
    supabase.from('profiles').select('direction').eq('id',id).abortSignal(controller.signal)
      .maybeSingle().then(({data,error})=>{
        if (!controller.signal.aborted && !error) setNeedsDirection(!data?.direction);
      });
    return ()=>controller.abort();
  },[id]);

  return <section id="cta" className="entry">
    <div>
      <p className="kicker">Личный кабинет</p>
      <h2>{id ? 'Продолжить обучение' : 'Начать обучение'}</h2>
      <p>В личном кабинете можно проходить уроки, отслеживать прогресс и получать сертификаты.</p>
    </div>
    <div className="field-actions">
      {id ? <>
        <Link to="/cabinet">Продолжить обучение</Link>
        {needsDirection && <Link to="/career-test">Выбрать направление</Link>}
      </> : <>
        <button onClick={onLogin}>Войти в кабинет</button>
        <button onClick={onRegister}>Регистрация</button>
      </>}
    </div>
  </section>;
}
