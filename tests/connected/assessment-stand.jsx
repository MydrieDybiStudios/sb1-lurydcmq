import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Outlet,Routes,Route} from 'react-router-dom';
import CourseModal from '../../src/components/CourseModal';
import Profile from '../../src/pages/Profile';

const course={id:202,assessed:true,title:'Как читать геологический разрез',description:'Учебная геология',directions:['geology'],
 lessons:[{title:'Сначала масштаб и легенда',content:'Практика чтения шкал.'}],test:{title:'Итоговый тест',questions:[]}};
function Learn(){
  const [open,set]=useState(false);
  return <><button onClick={()=>set(true)}>Открыть курс</button>
   <CourseModal key={String(open)} isOpen={open} onClose={()=>set(false)} course={course}/>
  </>;
}
createRoot(document.getElementById('root')).render(<BrowserRouter><Routes>
  <Route path="/" element={<Learn/>}/>
  <Route element={<Outlet context={window.testUid}/>}>
    <Route path="/profile" element={<Profile/>}/>
  </Route>
</Routes></BrowserRouter>);

