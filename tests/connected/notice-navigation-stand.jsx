import { BrowserRouter, Outlet, Route, Routes } from 'react-router-dom';
import { createRoot } from 'react-dom/client';
import Signals from '../../src/components/Signals';
import Hub from '../../src/pages/Hub';
import Profile from '../../src/pages/Profile';
import {supabase} from '../../src/lib/supabaseClient';

const listeners=new Map();
supabase.channel=name=>{
 const actions=new Map();
 listeners.set(name,actions);
 return {name,on(type,_options,callback){actions.set(type,callback);return this;},subscribe(){return this;}};
};
supabase.removeChannel=async channel=>{ listeners.delete(channel.name);return 'ok'; };
window.qaRealtime=()=>{for(const [name,actions] of listeners){if(name.startsWith('signals:'))actions.get('postgres_changes')?.({});}};
const Frame=()=> <><Signals id={window.subject}/><Outlet context={window.subject}/></>;
createRoot(document.getElementById('root')).render(<BrowserRouter><Routes>
 <Route element={<Frame/>}><Route path="/profile" element={<Profile/>}/>
 <Route path="/notifications" element={<Hub/>}/><Route path="/mentors" element={<Hub/>}/></Route>
 </Routes></BrowserRouter>);
