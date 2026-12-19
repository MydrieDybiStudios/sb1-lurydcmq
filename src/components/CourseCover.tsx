import {useState} from 'react';
import type {Course} from '../types/course';
import {courseCoverAsset,courseDirectionName,lessonCount} from '../lib/coursePresentation';
import './course-presentation.css';

function CoverImage({source,fallback,tile}:{source:string;fallback:string;tile:number}){
  const [attempt,setAttempt]=useState(0);
  if(attempt===2 || (attempt===1&&source===fallback))return null;
  return <img data-photo-index={attempt===0&&tile>=0?tile:undefined} src={attempt===0?source:fallback} alt="" loading="lazy" decoding="async"
    width={800} height={450} onError={()=>setAttempt(n=>Math.min(2,n+1))}/>;
}

export default function CourseCover({course}:{course:Course}){
  const {direction,defaultCover,source,tile,placeholder}=courseCoverAsset(course);
  return <div className="edu-course-cover" data-direction={direction}>
    <CoverImage key={source+tile} source={source} fallback={defaultCover} tile={tile}/>
    {placeholder&&<span className="edu-course-cover__placeholder">Временное фото</span>}
    <div className="edu-course-cover__labels">
      <span>{courseDirectionName(direction)}</span>
      <span>{lessonCount(course.lessons.length)}</span>
    </div>
  </div>;
}



