import '../../src/index.css';
import React from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Route,Routes} from 'react-router-dom';
import Competitions, {CompetitionPreview} from '../../src/pages/Competitions';
import Administration from '../../src/pages/Administration';
createRoot(document.getElementById('root')).render(<BrowserRouter><Routes>
  <Route path="/competitions" element={<Competitions key="learner"/>}/>
  <Route path="/competition-jury" element={<Competitions key="jury" mode="jury"/>}/>
  <Route path="/admin" element={<Administration/>}><Route path="competitions" element={<Competitions key="admin" mode="admin"/>}/></Route>
  <Route path="/competitions-preview" element={<CompetitionPreview/>}/>
</Routes></BrowserRouter>);

