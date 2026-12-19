import { useEffect, useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { isConfigured, supabase } from '../lib/supabaseClient';

export default function ProjectAccess({onLogin}:{onLogin:()=>void}) {
  const [userId,setUserId] = useState("");
  const [state,setState] = useState<'checking'|'guest'|'signedIn'|'error'>('checking');
  useEffect(()=>{
    if (!isConfigured) {
      setState('guest');
      return;
    }
    const {data} = supabase.auth.onAuthStateChange((_,session)=>{
      setUserId(session?.user.id ?? '');
      setState(session ? 'signedIn' : 'guest');
    });
    const timeout = setTimeout(()=>setState(current=>current==='checking'?'error':current),8000);
    return ()=>{
      clearTimeout(timeout);
      data.subscription.unsubscribe();
    };
  },[]);
  if (state==='signedIn') return <Outlet key={userId} context={userId}/>;
  return <main className="academy min-h-screen grid place-items-center text-white p-6">
    <div className="max-w-lg">
      <p className="kicker text-amber-400">Югра.нефть</p>
      <h1 className="text-4xl font-bold mt-4 mb-6">Югра.нефть</h1>
      <p role="status">{state==='checking'?'Проверяем вход…':state==='error'?'Не удалось проверить сессию. Обновите страницу.':'Войдите в аккаунт, чтобы открыть этот раздел.'}</p>
      <div className="field-actions">
        {state==='guest' && <button onClick={onLogin}>Войти</button>}
        <Link to="/">На главную</Link>
      </div>
    </div>
  </main>;
}

