import React from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Outlet,Route,Routes} from 'react-router-dom';
import ProjectDetail from '../../src/pages/ProjectDetail';
import '../../src/index.css';

createRoot(document.getElementById('root')).render(<BrowserRouter><Routes>
  <Route path="/projects" element={<Outlet context={window.subject}/>}>
    <Route path=":id" element={<ProjectDetail/>}/>
  </Route>
</Routes></BrowserRouter>);

