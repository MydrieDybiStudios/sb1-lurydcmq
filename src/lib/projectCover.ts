import {useEffect,useState} from 'react';
import {media,upload,fetchMedia} from './media';
import {supabase} from './supabaseClient';
export const coverAccept = 'image/jpeg,image/png,image/webp';
export const defaultProjectCover = '/images/pump.webp';
export function validateCover(file:File){
 if(!coverAccept.split(',').includes(file.type)) return 'Выберите JPEG, PNG или WebP.';
 if(!file.size||file.size>8*1024*1024) return 'Размер изображения должен быть не больше 8 МБ.';
 return '';
}
export async function saveCover(id:string,file:File){
 const validation=validateCover(file); if(validation) throw new Error(validation);
 const {data:{user}}=await supabase.auth.getUser(); if(!user) throw new Error('Подтвердите вход.');
 const path=await upload(file,user.id,'project',id);
 const {error}=await supabase.rpc('edu_project_cover_set',{p_project_id:id,p_path:path});
 if(error) throw new Error('Не удалось сохранить выбранную обложку. Повторите попытку.');
}
export function useProjectCover(id:string,revision=0){
 const [cover,setCover]=useState<{id:string;revision:number;url:string}>();
 useEffect(()=>{
  if(!media)return;
  let active=true, localUrl='';
  async function load(){
   const {data,error}=await supabase.rpc('edu_project_cover_get',{p_project_id:id});
   if(!active||error||typeof data!=='string'||!data) return;
   const url=await fetchMedia(data);
   if(!active){URL.revokeObjectURL(url);return;}
   localUrl=url;setCover({id,revision,url});
  }
  void load().catch(()=>{});
  return()=>{active=false;if(localUrl)URL.revokeObjectURL(localUrl);};
 },[id,revision]);
 return cover?.id===id&&cover.revision===revision?cover.url:'';
}
