import {useEffect,useState} from 'react';

import type {Course,Lesson,Test} from '../types/course';
import {isConfigured,supabase} from './supabaseClient';

type Row = Pick<Course,'id'|'title'> & {
  key?:string|null; description?:string|null; directions?:unknown; lessons?:unknown;
  test?:unknown; video_url?:string|null;
};
const text=(value:unknown):value is string=>typeof value==='string' && !!value.trim();
export function completeLessons(value:unknown):value is Lesson[]{
  return Array.isArray(value) && value.length>0 && value.every(l=>text(l?.title)&&text(l?.content));
}
export function completeTest(value:unknown):value is Test{
  if(!value || typeof value!=='object' || !('questions' in value))return false;
  const qs=value.questions;
  return Array.isArray(qs) && qs.length>0 && qs.every(q=>text(q?.question) &&
    Array.isArray(q.options)&&q.options.length>=2&&q.options.every(text)&&
    Number.isInteger(q.correct)&&q.correct>=0&&q.correct<q.options.length);
}
export function assessedTest(value:unknown):boolean{
  return !!value && typeof value==='object' && 'mode' in value && value.mode==='assessed';
}
export function approvedVideo(value:unknown):value is string{
  if(!text(value))return false;
  try{
    const url=new URL(value);
    return url.protocol==='https:' && ['rutube.ru','www.youtube.com','www.youtube-nocookie.com','vk.com','vkvideo.ru'].includes(url.hostname);
  }catch{return false}
}
const editorialHeaders=new Set(['Цель урока','Разбор темы','Основные понятия','Сравнение','Пример','Пример с разбором','Проверьте себя','Что запомнить','Задача','Разбор','Вывод','Ограничение','Вывод','Что записать','Практика','Два разных свойства']);
const escapeLesson=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
export function safeLessonMarkup(content:string):string{
  const blocks=content.replace(/\r\n/g,'\n').split(/\n{2,}/);
  if(!blocks.some(block=>editorialHeaders.has(block.split('\n')[0])))return escapeLesson(content).replace(/\r?\n/g,'<br>');
  return blocks.map(block=>{
    const [label,...body]=block.split('\n');
    if(body.length&&editorialHeaders.has(label)){
      return '<h5>'+escapeLesson(label)+'</h5><p>'+body.map(escapeLesson).join('<br>')+'</p>';
    }
    return '<p>'+escapeLesson(block).replace(/\n/g,'<br>')+'</p>';
  }).join('');
}
const archivedTestCourses=new Set(['Как читать геологический разрез','Как читать показатели добычи']);
function published(row:Row,bundled:Course[]):Course[]{
  if(!Number.isSafeInteger(row.id)||!text(row.title)||archivedTestCourses.has(row.title.trim()))return [];
  const local=bundled.find(c=>c.id===row.id);
  // Only the packaged lessons contain trusted markup. Remote lessons are text.
  const remote=completeLessons(row.lessons)?row.lessons.map(({title,content})=>({
    title,content:safeLessonMarkup(content)
  })):undefined;
  const historical=row.id>=1&&row.id<=14&&local?.lessons.length;
  const lessons=historical&&local
    ? row.id===11?local.lessons:[...local.lessons,...(remote??[]).filter(lesson=>!local.lessons.some(origin=>origin.title===lesson.title))]
    : remote??local?.lessons;
  const assessed=assessedTest(row.test);
  const test=assessed?{title:'Итоговый тест',questions:[]}:completeTest(row.test)?row.test:local?.test;
  if(!lessons?.length || !test)return [];
  const directions=Array.isArray(row.directions)&&row.directions.length&&row.directions.every(text)
    ?row.directions:local?.directions??[];
  return [{id:row.id,key:text(row.key)?row.key:local?.key,title:row.title,description:row.description??local?.description??'',
    lessons,test,assessed,directions,videoUrl:approvedVideo(row.video_url)?row.video_url:local?.videoUrl}];
}

export function usePrograms(active=true){
  const [courses,set]=useState<Course[]>([]);
  const [state,status]=useState<'loading'|'remote'|'offline'>('loading');
  const [version,bump]=useState(0);
  useEffect(()=>{
    if(!active)return;
    const controller=new AbortController();
    async function read(){
      status('loading');
      const result=isConfigured?await supabase.from('courses')
        .select('id,key,title,description,lessons,directions,test,video_url').order('id')
        .abortSignal(AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])):null;
      const {default:bundled}=await import('../data/coursesData');
      if(controller.signal.aborted)return;
      if(!result?.data){set(bundled.filter(row=>!archivedTestCourses.has(row.title.trim())));status('offline');return}
      set(result.data.flatMap(row=>published(row,bundled)));
      status('remote');
    }
    void read();
    return ()=>controller.abort();
  },[version,active]);
  return {courses:active?courses:[],state,retry:()=>bump(n=>n+1)};
}

