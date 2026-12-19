import React from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter} from 'react-router-dom';
import CourseCatalog from '../../src/pages/CourseCatalog';
import CoursesSection from '../../src/components/CoursesSection';
import {usePrograms} from '../../src/lib/programs';
import '../../src/index.css';

function CabinetPreview(){
  const {courses}=usePrograms();
  const [started,setStarted]=React.useState(0);
  return <main className="desk" style={{padding:20}}>
    <h1>Мои курсы</h1>
    <p role="status">{started?('Открыт курс '+started):'Выберите курс'}</p>
    <CoursesSection coursesData={courses} selectedDirection="ecology" onStartCourse={setStarted}/>
  </main>;
}
createRoot(document.getElementById('root')).render(
  <BrowserRouter>{location.pathname==='/cabinet'?<CabinetPreview/>:<CourseCatalog onLogin={()=>{document.body.dataset.loginRequested="yes"}}/>}</BrowserRouter>
);


