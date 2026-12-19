import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabaseClient';

export const mentorReviewChanged = 'edu:mentor-review-changed';

// Per-user invalidation from the existing private Realtime stream; focus/poll covers reconnects.
export function useMentorReviewChanges(active: boolean, onChange: () => void) {
  useEffect(() => {
    if (!active) return;
    let running = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(onChange,200); };
    void supabase.auth.getUser().then(({ data }) => {
      if (!running || !data.user) return;
      channel = supabase.channel('edu-mentor-admin-'+crypto.randomUUID())
        .on('postgres_changes',{event:'*',schema:'public',table:'edu_updates',filter:'uid=eq.'+data.user.id},refresh)
        .subscribe(status=>{if (status==='SUBSCRIBED') refresh();});
    });
    window.addEventListener(mentorReviewChanged,refresh);
    window.addEventListener('focus',refresh);
    const interval=setInterval(()=>{if(document.visibilityState==='visible') refresh();},30000);
    return () => {
      running=false;clearTimeout(timer);clearInterval(interval);
      window.removeEventListener(mentorReviewChanged,refresh);window.removeEventListener('focus',refresh);
      if(channel) void supabase.removeChannel(channel);
    };
  },[active,onChange]);
}

export function usePendingMentorCount(active:boolean) {
  const [count,setCount]=useState<number>();
  const [revision,setRevision]=useState(0);
  const tick=useCallback(()=>setRevision(value=>value+1),[]);
  useMentorReviewChanges(active,tick);
  useEffect(()=>{
    if(!active)return;
    let live=true;
    void supabase.rpc('edu_admin_mentor_pending').then(({data,error})=>{
      if(live&&!error&&typeof data==='number') setCount(data);
    });
    return ()=>{live=false;};
  },[active,revision]);
  return count;
}

