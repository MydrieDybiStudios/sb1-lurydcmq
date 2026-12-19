import {supabase} from './supabaseClient';

export interface Project {
  id:string;
  owner_id:string;
  title:string;
  description:string;
  created_at:string;
  members:{user_id:string}[];
  mine?:{role:string}[];
}

// Filter via a separate relation so the team's roster stays intact.
export function myProjects(userId:string) {
  return supabase.from('projects')
    .select('id,title,description,owner_id,created_at,members:project_members(user_id),mine:project_members(role)')
    .eq('mine.user_id',userId)
    .or('owner_id.eq.'+userId+',mine.not.is.null')
    .order('created_at',{ascending:false});
}

export function teamIds(project:Pick<Project,'members'|'owner_id'>) {
  return [...new Set([project.owner_id,...project.members.map(m=>m.user_id)].filter(Boolean))];
}
