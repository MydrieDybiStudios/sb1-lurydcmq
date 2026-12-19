import Signals from './Signals';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { isConfigured, supabase } from '../lib/supabaseClient';
import logo from '../logos/logo.png';
import { fetchPersonalMedia, media } from '../lib/media';

const links = [
  ['Курсы','/courses'], ['Симуляторы','/simulators'], ['Проекты','/projects'],
  ['Библиотека','/books'], ['Афиша','/events'], ['О платформе','#about'],
  ['Как работает','#how-it-works'], ['Партнёры','#partners'], ['Отзывы','/reviews'],
  ['Вузы и ЕГЭ','/universities'], ['Тест профессии','/career-test'], ['Контакты','#contacts'],['Чаты','/chats'],['Наставничество','/mentors'],['Конкурсы','/competitions'],['Витрина проектов','/competitions?view=gallery'],['Итоги конкурсов','/competitions?view=outcomes'],
];

export default function Header({onLogin,onRegister,interior=false}:{onLogin:()=>void;onRegister:()=>void;interior?:boolean}) {
  const {pathname}=useLocation();
  const practiceActive=['/ar-module','/vr-module','/map'].includes(pathname);
  const [user,setUser] = useState<User|null>(null);
  const [failed,setFailed] = useState(false);
  const [avatarVersion,refreshAvatar] = useState(0);
  useEffect(() => {
    const handler=()=>refreshAvatar(n=>n+1);
    window.addEventListener('edu-avatar-changed',handler);
    return ()=>window.removeEventListener('edu-avatar-changed',handler);
  },[]);
  const [avatar,setAvatar] = useState({id:'',url:'',initials:''});
  const id=user?.id;
  const menu = useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    if (!isConfigured) return;
    const {data} = supabase.auth.onAuthStateChange((_,session)=>setUser(session?.user ?? null));
    return ()=>data.subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    if(!id)return;
    let active=true;
    let objectUrl='';
    const timeout=AbortSignal.timeout(10000);
    async function load(){
      const {data}=await supabase.from('profiles').select('first_name,last_name,avatar_url')
        .eq('id',id).abortSignal(timeout).maybeSingle();
      if(!active)return;
      const initials=[data?.first_name,data?.last_name].map(name=>name?.trim()[0]).join('').toUpperCase();
      setAvatar({id:id!,url:data?.avatar_url?.startsWith('https://')?data.avatar_url:'',initials});
      if(media){
        objectUrl=await fetchPersonalMedia(id!, 'avatar').catch(()=>'');
        if(active&&objectUrl)setAvatar({id:id!,url:objectUrl,initials});
        else if(objectUrl)URL.revokeObjectURL(objectUrl);
      }
    }
    void load();
    return ()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)};
  },[id,avatarVersion]);
  const close = ()=>menu.current?.close();
  const renderLink = ([title,to]:string[]) => to.startsWith('#')
    ? <a key={to} href={interior ? '/'+to : to} onClick={close}>{title}</a>
    : <NavLink state={{fromHome:true}} key={to} to={to} onClick={close}>{title}</NavLink>;
  return <header className="mast">
    <a className="wordmark" href={interior ? '/' : '#top'}><img src={logo} alt=""/>Югра.нефть<small>Цифровая<br/>образовательная среда</small></a>
    <nav aria-label="Основные разделы">{links.slice(0,5).map(renderLink)}</nav>
    <div className="mast-actions">
      {user ? <><Signals id={user.id}/><NavLink to="/cabinet">Кабинет</NavLink><NavLink className="mast-avatar" aria-label="Мой профиль" to="/profile">{avatar.id===user.id&&avatar.url?<img src={avatar.url} alt="" referrerPolicy="no-referrer" onError={()=>setAvatar(prev=>prev.url===avatar.url?{...prev,url:""}:prev)}/>:avatar.id===user.id&&avatar.initials||'●'}</NavLink></> : <>
        <button onClick={onLogin}>Войти</button>
        <button className="signup" onClick={onRegister}>Регистрация</button>
      </>}
      <button type="button" className="mast-menu-button" aria-label="Все разделы" aria-haspopup="dialog" data-section-active={practiceActive||undefined} onClick={()=>menu.current?.showModal()}><Menu size={21}/><span>Разделы</span></button>
    </div>
    <dialog ref={menu} aria-label="Все разделы" className="sections interior-sections" onClick={e=>{if(e.target===menu.current)close()}}>
      <div>
        <button onClick={close} aria-label="Закрыть меню"><X/></button>
        <p className="sections-label">Учиться и пробовать</p>
        {links.slice(0,5).map(renderLink)}
        {renderLink(["Карта месторождений","/map"])}
        {renderLink(["AR-модуль","/ar-module"])}
        {renderLink(["VR-модуль","/vr-module"])}
        <p className="sections-label">Проект, профориентация и общение</p>
        {links.slice(5).map(renderLink)}
        {user ? <>
          <Link to="/cabinet" onClick={close}>Личный кабинет</Link>
          <Link to="/profile" onClick={close}>Мой профиль</Link>
          <button onClick={async()=>{
            const {error} = await supabase.auth.signOut({scope:'local'});
            setFailed(Boolean(error));
            if (!error) close();
          }}>Выйти</button>
          {failed && <p role="alert">Не удалось выйти. Попробуйте ещё раз.</p>}
        </> : <button onClick={()=>{close();onRegister()}}>Регистрация</button>}
      </div>
    </dialog>
  </header>;
}



