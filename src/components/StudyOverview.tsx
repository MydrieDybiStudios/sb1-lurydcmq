import CabinetInbox from './CabinetInbox';
import {ProjectCoverImage} from './ProjectCoverMedia';
import {teamIds, type Project} from '../lib/projects';
import { useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, FolderKanban, Play, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import type {Course} from '../types/course';
import { supabase } from '../lib/supabaseClient';
import CabinetCardHeading from './CabinetCardHeading';

interface Props {
  courses:Course[];
  userId: string;
  direction?: string | null;
  projects: Project[];
  events: {id:string;title:string;start_time:string}[];
  projectError: boolean;
  eventError: boolean;
  bookmark: {courseId:number;index:number} | null;
  start: (id:number,index:number)=>void;
  modalOpen: boolean;
}

interface Task { id:string; title:string; project_id:string; due_date:string|null }

export default function StudyOverview({courses,userId,direction,projects,events,projectError,eventError,bookmark,start,modalOpen}:Props) {
  const [passed,setPassed] = useState<number[]|null>(null);
  const [tasks,setTasks] = useState<Task[]|null>(null);
  const [failure,setFailure] = useState({progress:false,tasks:false});
  useEffect(()=>{
    if (modalOpen) return;
    const controller = new AbortController();
    const {signal} = controller;
    supabase.from('progress').select('course_id,percentage').eq('user_id',userId)
      .abortSignal(signal).then(({data,error})=>{
        if (signal.aborted) return;
        setFailure(prev=>({...prev,progress:!!error}));
        setPassed(data?.filter(row=>Number(row.percentage)>=70).map(row=>Number(row.course_id)) ?? null);
      });
    supabase.from('project_tasks').select('id,title,project_id,due_date').eq('assigned_to',userId)
      .neq('status','done').order('due_date',{nullsFirst:false}).limit(3).abortSignal(signal)
      .then(({data,error})=>{
        if (signal.aborted) return;
        setFailure(prev=>({...prev,tasks:!!error}));
        setTasks(data);
      });
    return ()=>controller.abort();
  },[userId,modalOpen]);

  const available = courses.filter(course=>!direction || course.directions.includes(direction));
  const completed = available.filter(course=>passed?.includes(course.id)).length;
  const percent = available.length ? Math.round(100*completed/available.length) : 0;
  const current = available.find(course=>course.id===bookmark?.courseId);
  const course = current ?? available.find(item=>!passed?.includes(item.id)) ?? available[0];
  const index = current && bookmark ? Math.max(0,Math.min(bookmark.index,current.lessons.length-1)) : 0;
  const project = projects[0];
  const date = (value:string)=>new Date(value).toLocaleDateString('ru-RU',{day:'numeric',month:'short'});
  return <>
    <div className="winter">
      <p className="kicker">Цифровая образовательная среда</p>
      <h1>Югра.нефть</h1>
      <p>Обучение. Проекты. Практика. Наставничество.</p>
    </div>
    <div className="overview">
      <section className="next-study">
        <p className="kicker">{current?'Последний открытый урок':'Урок из каталога'}</p>
        {course ? <>
          <h2>{course.lessons[index].title}</h2>
          <p>{course.title} · Урок {index+1} из {course.lessons.length}</p>
          <button onClick={()=>start(course.id,index)}><Play size={17} fill="currentColor"/>{current?'Продолжить обучение':'Открыть урок'}</button>
        </> : <a href="#courses">Выбрать курс</a>}
      </section>
      <section className="study-progress">
        <div><h2>Моё обучение</h2><a href="#courses">Все курсы</a></div>
        {failure.progress ? <p>Не удалось загрузить результаты тестов.</p> : passed===null ? <p>Загрузка результатов…</p> :
          <div className="study-results">
            <strong style={{background:'conic-gradient(#efab32 '+percent+'%, #dedbd8 0)'}}><span>{percent}%</span></strong>
            <div>
              <b>Пройдено курсов по направлению</b>
              <p>{completed} из {available.length} · по итоговым тестам</p>
              <progress max="100" value={percent} aria-label="Доля пройденных курсов"/>
              <a href="#courses">Выбрать курс <ArrowRight size={18}/></a>
            </div>
          </div>}
      </section>
      <section className="study-project study-showcase">
        <CabinetCardHeading icon={<FolderKanban size={21}/>}>Мои проекты</CabinetCardHeading>
        {projectError ? <p>Не удалось загрузить проекты.</p> : project ?
          <Link to={'/projects/'+project.id} className="featured-project">
            <ProjectCoverImage id={project.id}/>
            <div><b>{project.title}</b><p>Участники · {teamIds(project).length}</p></div>
          </Link> : <p>Здесь появятся проекты вашей команды.</p>}
        <footer><Link to="/projects/create"><Plus size={17} aria-hidden="true"/> Новый проект</Link></footer>
      </section>
      <section className="study-events study-showcase">
        <CabinetCardHeading icon={<CalendarDays size={21}/>}>Мои мероприятия</CabinetCardHeading>
        {eventError ? <p>Не удалось загрузить встречи.</p> : events.length ? events.map(event=>
          <Link key={event.id} to={'/events/'+event.id}><b>{date(event.start_time)}</b>{event.title}</Link>
        ) : <p>Ближайших встреч нет. Выберите мероприятие в афише.</p>}
        <footer><a href="#my-events">Мой список <ArrowRight size={17}/></a></footer>
      </section>
      <section className="study-tasks">
        <h2>Ближайшие задачи</h2>
        {failure.tasks ? <p>Не удалось загрузить задачи.</p> : !tasks ? <p>Загрузка задач…</p> : tasks.length ? tasks.map(task=>
          <Link to={'/projects/'+task.project_id} key={task.id}>{task.title} <small>{task.due_date && date(task.due_date)}</small></Link>
        ) : <p>Нет назначенных вам незавершённых задач.</p>}
      </section>
      <CabinetInbox userId={userId} key={userId}/>
      <Link className="practice" to="/simulators">
        <span><span className="kicker">Практика в отрасли</span><strong>Инженерные симуляторы</strong></span>
        <span>К тренажёрам <ArrowRight size={19}/></span>
      </Link>
    </div>
  </>;
}

