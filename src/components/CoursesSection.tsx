import {useState} from 'react';
import {Search} from 'lucide-react';
import type {Course} from '../types/course';
import {courseDirectionName,courseDirections,coursePrimaryDirection} from '../lib/coursePresentation';
import CourseCover from './CourseCover';
import './learning-hub.css';

interface CoursesSectionProps {
  coursesData:Course[];
  onStartCourse:(courseId:number)=>void;
  selectedDirection?:string|null;
  mentor?:boolean;
}

export default function CoursesSection({coursesData,onStartCourse,selectedDirection,mentor=false}:CoursesSectionProps){
  const [mentorDirection,setMentorDirection]=useState('');
  const direction=mentor?mentorDirection:selectedDirection??'';
  const [query,setQuery]=useState('');
  const term=query.trim().toLocaleLowerCase('ru-RU');
  const matches=coursesData.filter(course=>[course.title,...course.lessons.map(lesson=>lesson.title)]
    .some(title=>title.toLocaleLowerCase('ru-RU').includes(term)));
  const filtered=direction?matches.filter(course=>course.directions.includes(direction)):mentor?matches:[];
  const keys=direction?[direction]:[...courseDirections.map(d=>d.id),'general'];
  if(!mentor&&!direction)return <p role="status">Выберите направление, чтобы увидеть свои курсы.</p>;
  return <div className="course-library edu-private-courses">
    <div className="edu-private-courses__tools">
      <label><Search size={18} aria-hidden="true"/><input type="search" aria-label="Поиск по курсам и урокам" placeholder="Найти курс или урок" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      {mentor&&<select aria-label="Направление курсов" className="edu-course-scope" value={mentorDirection} onChange={event=>setMentorDirection(event.target.value)}>
        <option value="">Все курсы</option>
        {courseDirections.map(d=><option key={d.id} value={d.id}>{courseDirectionName(d.id)}</option>)}
      </select>}
    </div>
    {!filtered.length&&<p role="status">По этим условиям ничего не найдено. <button className="underline" type="button" onClick={()=>setQuery('')}>Очистить поиск</button></p>}
    {keys.map(key=>{
      const courses=direction?filtered:filtered.filter(course=>coursePrimaryDirection(course)===key);
      if(!courses.length)return null;
      return <section className="course-library__group" key={key} aria-label={courseDirectionName(key)}>
        <h3 className="course-library__group-title">{courseDirectionName(key)}</h3>
        <div className="course-library__grid">
          {courses.map(course=><article className="edu-course-card" key={course.id}>
            <CourseCover course={course}/>
            <div className="edu-course-card__body">
              <h4>{course.title}</h4>
              {course.description&&<p>{course.description}</p>}
              <details><summary>Темы уроков</summary><ol>{course.lessons.map((lesson,i)=><li key={i}>{lesson.title}</li>)}</ol></details>
              <button type="button" onClick={()=>onStartCourse(course.id)} aria-label={'Начать: '+course.title}>Открыть курс</button>
            </div>
          </article>)}
        </div>
      </section>;
    })}
  </div>;
}
