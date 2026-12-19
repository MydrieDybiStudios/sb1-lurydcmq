const fs=require('node:fs'),assert=require('node:assert/strict'),esbuild=require('esbuild');
const {chromium}=require('playwright-core');
(async()=>{
 await esbuild.build({entryPoints:['tests/connected/stand.jsx'],bundle:true,jsx:'automatic',external:['/images/*'],outfile:'.cache/qa/defense-bundle.js',
   define:{'import.meta.env.VITE_CONNECTED':'"true"','import.meta.env.VITE_EDU_MEDIA':'"false"','import.meta.env.VITE_SUPABASE_URL':'"http://127.0.0.1:9191"','import.meta.env.VITE_SUPABASE_ANON_KEY':'"isolated"','import.meta.env.VITE_YANDEX_MAPS_API_KEY':'""','process.env.NODE_ENV':'"production"','process.env.QA_HEADER_ONLY':'"0"'},
   loader:{'.woff2':'dataurl','.png':'dataurl','.webp':'dataurl','.jpg':'dataurl'},logLevel:'silent'});
 const js=fs.readFileSync('.cache/qa/defense-bundle.js');
 const built=fs.readdirSync('dist/assets').filter(f=>f.startsWith('index-')&&f.endsWith('.css')).map(f=>fs.readFileSync('dist/assets/'+f,'utf8')).join('\n');
 const css=built+'\n'+fs.readFileSync('.cache/qa/defense-bundle.css','utf8');
 const id='23333333-a004-4001-a004-111111111111';
 const browser=await chromium.launch({channel:process.env.QA_BROWSER||'chrome',args:['--host-resolver-rules=MAP * ~NOTFOUND']});
 try{
   const p=await browser.newPage({viewport:{width:390,height:850}});
   p.setDefaultTimeout(10000);
   let allowed=false,decision,submitted,plan,scheduled,assessed;
   const origin='http://127.0.0.1:9191';
   await p.route('**/*',async r=>{
     const url=new URL(r.request().url());
     if(url.origin!==origin)return r.abort();
     if(url.pathname==='/code.js')return r.fulfill({body:js,contentType:'application/javascript'});
     if(url.pathname==='/style.css')return r.fulfill({body:css,contentType:'text/css'});
     if(url.pathname.startsWith('/admin/')||url.pathname.startsWith('/projects/'))return r.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script>window.subject="'+id+'"</script><script src="/code.js"></script></body></html>'});
     if(url.pathname==='/rest/v1/projects')return r.fulfill({json:{id,title:'Демо — проект',description:'Описание для проверки',owner_id:id,created_at:'2026-12-17T10:00:00Z'}});
     if(url.pathname==='/rest/v1/project_files')return r.fulfill({json:[{id,file_name:'Чертёж.pdf',file_url:'project/'+id+'/fixture.pdf'}]});
     if(url.pathname.endsWith('/edu_defense_materials'))return r.fulfill({json:submitted?[id]:[]});
     if(url.pathname.endsWith('/edu_project_journal'))return r.fulfill({json:{entries:[],defense:null,reviewer:false}});
     if(url.pathname.endsWith('/edu_submit_defense')){
       submitted=r.request().postDataJSON();
       return r.fulfill({json:{entries:[],defense:{state:'submitted',note:''},reviewer:false}});
     }
     if(url.pathname.endsWith('/edu_defense_progress'))return r.fulfill({json:{plan:plan??null,recommendations:[]}});
     if(url.pathname.endsWith('/edu_defense_schedule')){
       scheduled=r.request().postDataJSON();
       plan={version:1,starts:'2020-12-17T05:00:00Z',zone:scheduled.timezone_name,format:scheduled.meeting_format,place:scheduled.meeting_place,
         local_start:scheduled.local_start,rubric:scheduled.criteria,maximum:100,score:null};
       return r.fulfill({json:1});
     }
     if(url.pathname.endsWith('/edu_defense_assess')){
       assessed=r.request().postDataJSON();
       plan={...plan,score:assessed.points,earned:assessed.points.reduce((a,b)=>a+b),comment:assessed.final_comment,graded:'2020-12-17T05:01:00Z'};
       return r.fulfill({json:plan.earned});
     }
     if(url.pathname.endsWith('/is_admin'))return r.fulfill({json:allowed});
     if(url.pathname.endsWith('/edu_admin_mentor_pending'))return r.fulfill({json:0});
     if(url.pathname.endsWith('/edu_defense_admin_queue')){
       assert.equal(allowed,true);
       const full={id,title:'Демо — проект',description:'Описание для проверки',author:'Ученик QA',changed:'2026-12-17T10:00:00Z',state:decision?.decision||'submitted',note:decision?.reason||'',own:false,materials:[{id,file_name:'Чертёж.pdf'}]};
       return r.fulfill({json:{rows:[full],detail:r.request().postDataJSON().selected_project===id?full:null,pending:decision?0:1}});
     }
     if(url.pathname.endsWith('/edu_defense_admin_decide')){
       assert.equal(allowed,true);decision=r.request().postDataJSON();return r.fulfill({json:{state:decision.decision}});
     }
     return r.fulfill({json:[]});
   });
   await p.goto(origin+'/projects/'+id+'?tab=defense');
   await p.getByRole('checkbox',{name:'Чертёж.pdf'}).check();
   await p.getByRole('button',{name:'Передать на рассмотрение'}).click();
   await p.getByText('Заявка в очереди.',{exact:false}).waitFor();
   assert.deepEqual(submitted,{project_id:id,material_ids:[id]});
   for(const width of [390,1440]){
     await p.setViewportSize({width,height:900});
     const colors=await p.locator('.defense-sheet').evaluate(el=>({
       heading:getComputedStyle(el.querySelector('h2')).color,status:getComputedStyle(el.querySelector('[role=status]')).color,
       width:document.documentElement.scrollWidth,viewport:window.innerWidth,overflow:[...document.querySelectorAll('*')].map(x=>[x.tagName+':'+(x.className?.baseVal||x.className)+' / '+(x.parentNode?.className||''),x.getBoundingClientRect().right]).filter(([,r])=>r>window.innerWidth).slice(0,16)
     }));
     assert.equal(colors.heading,'rgb(255, 250, 241)');assert.equal(colors.status,'rgb(255, 250, 241)');assert.equal(colors.width,colors.viewport,JSON.stringify(colors.overflow));
     await p.screenshot({path:'.cache/qa/edu-defense-project-'+width+'.png',fullPage:true});
   }
   await p.setViewportSize({width:390,height:850});
   await p.goto(origin+'/admin/defenses?project='+id);
   await p.getByText('Доступ администратора не подтверждён').waitFor();
   allowed=true;await p.goto(origin+'/admin/defenses');
   await p.getByLabel('Защит к рассмотрению: 1').waitFor();
   await p.getByRole('link',{name:/Демо — проект/}).click();
   await p.getByText('Чертёж.pdf').waitFor();
   const reason='Проекту требуется уточнение расчётов.';
   await p.getByLabel('Заключение').fill(reason);
   await p.getByRole('button',{name:'Вернуть на доработку'}).click();
   await p.getByText('Решение сохранено.',{exact:false}).waitFor();
   await p.getByLabel('Защит к рассмотрению: 1').waitFor({state:'hidden'});
   assert.deepEqual(decision,{project_id:id,decision:'revision',reason});
   await p.screenshot({path:'.cache/qa/edu-defense-admin-390.png',fullPage:true});
   decision={...decision,decision:'approved'};
   await p.goto(origin+'/admin/defenses?project='+id);
   await p.getByLabel('Местная дата и время').fill('2027-01-08T18:30');
   await p.getByLabel('Формат').selectOption('hybrid');
   await p.getByLabel('Место или готовая ссылка').fill('Кабинет 30');
   await p.getByRole('button',{name:'Сохранить расписание'}).click();
   await p.getByText('Кабинет 30',{exact:true}).waitFor();
   assert.equal(scheduled.timezone_name,'Asia/Yekaterinburg');
   assert.equal(scheduled.local_start,'2027-01-08T18:30');
   assert.equal(scheduled.criteria.length,3);
   for(const [i,value] of [36,32,17].entries())await p.locator('input[name=score-'+i+']').fill(String(value));
   await p.getByLabel('Итоговый комментарий').fill('Работа аргументирована и защищена.');
   await p.getByRole('button',{name:'Опубликовать оценку'}).click();
   await p.getByText('Итоговая оценка: 85 из 100',{exact:true}).waitFor();
   assert.deepEqual(assessed.points,[36,32,17]);
   await p.screenshot({path:'.cache/qa/edu-defense-result-admin-390.png',fullPage:true});
   console.log('Chrome 390px: owner selects material and submits, non-admin route gate, pending badge, linked project/materials, decision and badge refresh passed');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
