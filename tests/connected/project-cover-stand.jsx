import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route,Outlet} from 'react-router-dom';
import ProjectCreate from '../../src/pages/ProjectCreate';
import ProjectDetail from '../../src/pages/ProjectDetail';
import ProjectsPage from '../../src/pages/ProjectsPage';
createRoot(document.getElementById('root')).render(<BrowserRouter><Routes>
  <Route element={<Outlet context={window.subject}/>}>
   <Route path="/projects" element={<ProjectsPage/>}/>
   <Route path="/projects/create" element={<ProjectCreate/>}/>
   <Route path="/projects/:id" element={<ProjectDetail/>}/>
  </Route>
 </Routes></BrowserRouter>);
