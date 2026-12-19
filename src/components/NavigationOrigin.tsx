import { useLayoutEffect, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';
import { supabase, isConfigured } from '../lib/supabaseClient';
import Header from './Header';
import CabinetHeader, { type CabinetHeaderProfile } from './CabinetHeader';
import { useNavigationOrigin, saveNavigationOrigin } from '../lib/navigationOrigin';
export function NavigationOriginTracker() {
  const {key}=useLocation();
  const origin=useNavigationOrigin();
  useLayoutEffect(()=>{ saveNavigationOrigin(key,origin); },[key,origin]);
  return null;
}
function CabinetInteriorHeader({fallback}:{fallback:ReactNode}) {
  const [user,setUser]=useState<User|null>(null);
  const [details,setDetails]=useState<{id:string;profile:CabinetHeaderProfile|null;admin:boolean}>();
  const id=user?.id;
  useEffect(()=>{
    if(!isConfigured)return;
    const {data}=supabase.auth.onAuthStateChange((_,session)=>setUser(session?.user ?? null));
    return ()=>data.subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    if(!id)return;
    let live=true;
    Promise.all([
      supabase.from('profiles').select('first_name,last_name,class_num,avatar_url').eq('id',id).maybeSingle(),
      supabase.rpc('is_admin'),
    ]).then(([profile,role])=>{
      if(live)setDetails({id,profile:profile.data,admin:role.data===true});
    },()=>{});
    return ()=>{live=false;};
  },[id]);
  if (!user) return fallback;
  return <div className="desk interior-mast-frame" data-header-origin="cabinet">
    <CabinetHeader user={user} profile={details?.id===id ? details?.profile ?? null : null}
      isAdmin={details?.id===id && details?.admin===true}/>
  </div>;
}
export function SectionLayout({onLogin,onRegister}:{onLogin:()=>void;onRegister:()=>void}) {
  const origin=useNavigationOrigin();
  const fallback=<div className="academy interior-mast-frame" data-header-origin="home"><Header interior onLogin={onLogin} onRegister={onRegister}/></div>;
  return <>{origin==='cabinet' ? <CabinetInteriorHeader fallback={fallback}/> : fallback}<Outlet/></>;
}
