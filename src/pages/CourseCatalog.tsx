import './course-catalog.css';
import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {isConfigured,supabase} from '../lib/supabaseClient';
import {ArrowRight} from 'lucide-react';
import LearningDirections from '../components/LearningDirections';

export default function CourseCatalog({onLogin}:{onLogin:()=>void}){
  const [signedIn,setSignedIn]=useState(false);
  useEffect(()=>{
    if(!isConfigured)return;
    const {data}=supabase.auth.onAuthStateChange((_,session)=>setSignedIn(Boolean(session)));
    return ()=>data.subscription.unsubscribe();
  },[]);
  return <main className="courses-catalog">
    <header className="courses-catalog__hero">
      <p className="courses-catalog__eyebrow">ЮГРА.НЕФТЬ · ОБУЧЕНИЕ</p>
      <h1>Курсы</h1>
      <p>Шесть направлений, от геологии до промышленных данных. Здесь можно познакомиться с темами, а уроки и тесты открываются в личном кабинете.</p>
      {signedIn?<Link to="/cabinet#courses">К моим курсам <ArrowRight size={19} aria-hidden="true"/></Link>:
        <button type="button" onClick={onLogin}>Войти в личный кабинет <ArrowRight size={19} aria-hidden="true"/></button>}
    </header>
    <section className="courses-catalog__directions" aria-labelledby="courses-directions">
      <h2 id="courses-directions">Чему мы обучаем</h2>
      <LearningDirections/>
    </section>
  </main>;
}
