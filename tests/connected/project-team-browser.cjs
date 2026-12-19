const esbuild=require('esbuild'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
(async()=>{
 const res=await esbuild.build({entryPoints:['tests/connected/project-team-stand.jsx'],write:false,bundle:true,jsx:'automatic',external:['/images/*'],outdir:'dist',define:{
  'import.meta.env.VITE_EDU_MEDIA':'"true"','import.meta.env.VITE_CONNECTED':'"true"','import.meta.env.VITE_SUPABASE_URL':'"http://127.0.0.1:9192"','import.meta.env.VITE_SUPABASE_ANON_KEY':'"fixture"','process.env.NODE_ENV':'"production"'
 },loader:{'.woff2':'dataurl','.png':'dataurl','.jpg':'dataurl','.webp':'dataurl'},logLevel:'silent'});
 const origin='http://127.0.0.1:9192',pid='23333333-a004-4001-a004-111111111111';
 const owner='23333333-a004-4001-a004-222222222222',member='23333333-a004-4001-a004-333333333333',blocked='23333333-a004-4001-a004-444444444444';
 const people=[{user_id:owner,role:'owner'},{user_id:member,role:'member',first_name:'Саша'},{user_id:blocked,role:'member',first_name:'Неактивный участник'}];
 const app=(uid)=>'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/style.css"><div id="root"></div><script>window.subject='+JSON.stringify(uid)+';localStorage.setItem("sb-127-auth-token",JSON.stringify({access_token:"fixture",refresh_token:"fixture",expires_at:Math.floor(Date.now()/1000)+3600,user:{id:window.subject}}))</script><script src="/app.js"></script>';
 const asset=(name)=>res.outputFiles.find(f=>f.path.endsWith(name)).contents;
 const browser=await chromium.launch({channel:process.env.QA_BROWSER||'chrome',args:['--host-resolver-rules=MAP * ~NOTFOUND']});
 try {
  let label='Геолог',task=null;
  const open=async uid=>{
   const p=await browser.newPage({viewport:{width:390,height:850}}); p.on("pageerror",e=>console.error("FIXTURE PAGE",e.message));
   await p.route('**/*',async r=>{
    const request=r.request(),u=new URL(request.url()),path=u.pathname;
    if(u.origin!==origin)return r.abort();
    if(path==='/app.js')return r.fulfill({body:Buffer.from(asset('.js')),contentType:'application/javascript'});
    if(path==='/style.css')return r.fulfill({body:Buffer.from(asset('.css')),contentType:'text/css'});
    if(path.startsWith('/projects/'))return r.fulfill({body:app(uid),contentType:'text/html'});
    if(path==='/rest/v1/projects')return r.fulfill({json:{id:pid,title:'Учебный проект',description:'Проверка',owner_id:owner}});
    if(path.endsWith('/edu_team_directory'))return r.fulfill({json:people});
    if(path.endsWith('/edu_team_contributions'))return r.fulfill({json:people.map(p=>({user_id:p.user_id,assignable:p.user_id!==blocked,label:p.user_id===member?label:null}))});
    if(path.endsWith('/edu_set_team_contribution')){assert.equal(uid,member);label=request.postDataJSON().contribution;return r.fulfill({json:label});}
    if(path.endsWith('/edu_project_journal')) return r.fulfill({json:{entries:[],defense:null}});
    if(path.endsWith('/project_tasks')){
      if(request.method()==='POST'){
       assert.equal(uid,owner);
       const posted=request.postDataJSON();
       assert.equal(posted.project_id,pid);assert.equal(posted.assigned_to,member);
       task={...posted,id:'task1',edu_assigned_by:owner};return r.fulfill({json:{id:task.id}});
      }
      return r.fulfill({json:task?[task]:[]});
    }
    return r.fulfill({json:[]});
   });
   await p.goto(origin+'/projects/'+pid);
   return p;
  };
  const p=await open(owner); p.setDefaultTimeout(8000);
  await p.getByRole('button',{name:'Задачи',exact:true}).click();
  await p.getByRole('button',{name:'Добавить',exact:true}).click();
  await p.getByPlaceholder('Название *').fill('Подготовить разрез');
  const select=p.getByLabel('Исполнитель');
  await select.waitFor();
  assert.equal(await select.locator('option', {hasText:'Неактивный участник'}).count(),0);
  await select.selectOption(member);
  await p.getByRole('button',{name:'Сохранить',exact:true}).click();
  await p.getByText('Исполнитель: Саша').waitFor();
  await p.getByText('Назначил: Вы').waitFor();
  await p.close();
  const q=await open(member);q.setDefaultTimeout(8000);
  await q.getByRole('button',{name:'Команда',exact:true}).click();
  await q.getByRole('button',{name:'Изменить свою подпись'}).click();
  await q.getByLabel('Моя роль в работе').fill('Инженер');
  await q.getByRole('button',{name:'Сохранить подпись'}).click();
  await q.locator('.project-team').getByText('Инженер',{exact:true}).waitFor();
  await q.getByRole('button',{name:'Задачи',exact:true}).click();
  assert.equal(await q.getByRole('button',{name:'Изменить задачу'}).count(),0);
  assert.equal(await q.getByRole('button',{name:'Добавить',exact:true}).count(),0);
  await q.getByText('Исполнитель: Вы').waitFor();
  console.log('Chrome 390: owner assigns active teammate; contributor edits and sees own title; member sees task without assignment controls.');
 } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});

