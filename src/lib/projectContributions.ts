import { useEffect, useState } from 'react';
import { enabled } from './connected';
import { supabase } from './supabaseClient';

type Contribution = { user_id: string; label: string | null; assignable: boolean };
type Directory = { ready: boolean; rows: Contribution[] };

export function useTeamContributions(projectId: string) {
  const [directory,setDirectory] = useState<Directory>({ready:false,rows:[]});
  useEffect(() => {
    if (!enabled) return;
    const request = new AbortController();
    void supabase.rpc('edu_team_contributions',{pid:projectId})
      .abortSignal(request.signal).then(({data,error}) => {
        if (request.signal.aborted) return;
        if (!error && Array.isArray(data)) setDirectory({ready:true,rows:data as Contribution[]});
      });
    return () => request.abort();
  },[projectId]);
  return { ...directory, updateLabel(userId:string,label:string|null) {
    setDirectory(current=>({...current, rows:current.rows.map(row=>row.user_id===userId?{...row,label}:row)}));
  } };
}


