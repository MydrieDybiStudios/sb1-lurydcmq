const fs=require('node:fs'),assert=require('node:assert/strict'),esbuild=require('esbuild'),{chromium}=require('playwright-core');
const sid='aca50079-9874-4b51-ae69-7b49796c4001',pid='aca50079-9874-4b51-ae69-7b49796c4002',id='aca50079-9874-4b51-ae69-7b49796c4003';
const base='http://127.0.0.1:9191';
const date=ms=>new Date(Date.now()+ms).toISOString();
const title='Учебное моделирование данных';
const privateGoal='Проверить корректность исходных данных';
const privateContact='https://t.me/qa_contest_applicant';
(async()=>{
 await esbuild.build({entryPoints:['tests/connected/contest-stand.jsx'],bundle:true,jsx:'automatic',outfile:'.cache/qa/contest-bundle.js',
   define:{'import.meta.env.VITE_CONNECTED':'"true"','import.meta.env.VITE_EDU_MEDIA':'"false"','import.meta.env.VITE_SUPABASE_URL':JSON.stringify(base),'import.meta.env.VITE_SUPABASE_ANON_KEY':'"isolated"'},loader:{'.woff2':'dataurl','.woff':'dataurl','.ttf':'dataurl'},external:['/images/*'],logLevel:'silent'});
 const js=fs.readFileSync('.cache/qa/contest-bundle.js'),css=fs.readFileSync('.cache/qa/contest-bundle.css');
 const browser=await chromium.launch({channel:process.env.QA_BROWSER||'chrome',args:['--host-resolver-rules=MAP * ~NOTFOUND']});
 try{
  const p=await browser.newPage({viewport:{width:390,height:850}});
  async function screenshots(name){
    if(process.env.QA_CONTEST_SHOTS!=='1')return;
    await p.evaluate(()=>document.fonts.ready);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'no horizontal overflow at '+name);
    await p.screenshot({path:'.cache/qa/'+name+'-390.png',fullPage:true,animations:'disabled'});
    await p.setViewportSize({width:1320,height:1000});
    await p.evaluate(()=>document.fonts.ready);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'no horizontal overflow at '+name);
    await p.screenshot({path:'.cache/qa/'+name+'-1320.png',fullPage:true,animations:'disabled'});
    await p.setViewportSize({width:390,height:850});
  }
  let admin=false,judge=false,published=false,closed=false,privateSubmission=null,review=null,publishPayload=null,galleryPayload=null,allowed=false,assignPayload=null,application=null,juryDecision=null,xpCalled=false;
  await p.route('**/*',r=>{
   const url=new URL(r.request().url()),path=url.pathname;
   if(url.origin!==base)return r.abort();
   const json=value=>r.fulfill({json:value});
   if(['/images/rig-960.webp','/images/rig-1751.webp'].includes(path))return r.fulfill({body:fs.readFileSync('public'+path),contentType:'image/webp'});
   if(path==='/code.js')return r.fulfill({body:js,contentType:'application/javascript'});
   if(path==='/style.css')return r.fulfill({body:css,contentType:'text/css'});
   if(['/competitions','/admin/competitions','/competition-jury','/competitions-preview'].includes(path))return r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body style="margin:0"><div id="root"></div><script src="/code.js"></script></body></html>'});
   if(path==='/rest/v1/rpc/is_admin')return json(admin);
   if(path==='/rest/v1/rpc/edu_my_xp'){xpCalled=true;return json({});}
   if(path==='/rest/v1/rpc/edu_project_consent')return json({enabled:true,eligible:true,ready:allowed,accepted:allowed,can_prepare:false,summary:'Согласованное описание',project_title:title});
   if(path!=='/rest/v1/rpc/edu_competition')return json([]);
   const {operation,payload}=r.request().postDataJSON();
   const season={id:sid,title:'Весна QA',description:'Технические и исследовательские проекты',opens_at:date(-3600000),closes_at:date(closed?-1800000:3600000),state:published?'published':'open',rubric:[{title:'Методика',max:30}]};
   const submitted={id,season_id:sid,project_id:pid,title,goal:privateGoal,summary:privateGoal,contact_url:privateContact,state:review?'scored':'submitted',revision:1,earned:review?24:null,publication_consent:false,materials:[{id,name:'Отчёт'}]};
   if(operation==='list')return json([season]);
   if(operation==='jury_application')return json(application);
   if(operation==='jury_apply'){assert.equal(payload.acknowledges_conflicts,true);assert.equal(payload.work_email,'judge@organization.example');application={id,handle:'qa_candidate',state:'pending',reason:payload.reason,organization:payload.organization,role_title:payload.role_title,work_email:payload.work_email,created_at:date(0),comment:null,decided_at:null};return json(application);}
   if(operation==='jury_withdraw'){application={...application,state:'cancelled',created_at:date(-360000)};return json(application);}
   if(operation==='jury_application_queue')return admin?json(application?[application]:[]):r.fulfill({status:403,json:{code:'42501'}});
   if(operation==='jury_application_review'){assert.equal(admin,true);juryDecision=payload;application={...application,state:payload.decision,comment:payload.comment,decided_at:date(0)};return json(application);}
   if(operation==='jury_list')return json(judge?[season]:[]);
   if(operation==='assign_pending'){assignPayload=payload;return json({assigned:1,waiting:0});}
   if(operation==='detail')return json({season,can_manage:admin,can_judge:judge,jury:admin?[{handle:'qa_judge',active:true,assigned_count:1}]:[],projects:admin||judge?[]:[{project_id:pid,title,materials:[{id,name:'Отчёт'}]}],my_submissions:!admin&&!judge&&privateSubmission?[submitted]:[],review_queue:judge?[{...submitted,assigned_to_me:true,can_review:!review},{...submitted,id:pid,title:'ЧУЖАЯ ЗАЯВКА',assigned_to_me:false,can_review:false}]:admin?[{id,title,state:submitted.state,assignment_state:'assigned',publication_consent:false}]:[],results:published?[{place:1,hidden:true,title:'НЕ ПОКАЗЫВАТЬ',earned:987,maximum:999}]:[]});
   if(operation==='submit'){privateSubmission=payload;return json(submitted);}
   if(operation==='review'){review=payload;return json(true);}
   if(operation==='publish'){publishPayload=payload;published=true;return json(true);}
   if(operation==='gallery_list')return json(galleryPayload?[{project_id:pid,title,summary:'Согласованное описание',earned:29,maximum:30}]:[]);
   if(operation==='gallery_mine')return json([{project_id:pid,title,summary:galleryPayload?'Согласованное описание':'',earned:29,maximum:30,published:!!galleryPayload}]);
   if(operation==='gallery_publish'){galleryPayload=payload;return json(true);}
   return json([]);
  });
  await p.goto(base+'/competitions');
  await p.getByRole('heading',{name:'Конкурсы и проекты'}).waitFor();
  assert.equal(await p.getByText('Личный прогресс',{exact:true}).count(),0);
  await p.getByRole('button',{name:'Открыть сезон'}).click();
  await p.getByLabel('Мой проект').selectOption(pid);
  await p.getByLabel('Цель проекта').fill(privateGoal);
  await p.getByLabel('Ссылка для связи (необязательно)').fill(privateContact);
  await p.getByRole('checkbox',{name:'Отчёт'}).check();
  assert.equal(await p.getByRole('button',{name:'Отправить заявку'}).isEnabled(),true);
  await screenshots('edu-contest-application');
  await p.getByRole('button',{name:'Отправить заявку'}).click();
  await p.getByText('Заявка передана на рассмотрение.').waitFor();
  assert.deepEqual(privateSubmission,{season_id:sid,project_id:pid,goal:privateGoal,contact_url:privateContact,material_ids:[id]});
  await p.getByText('На рассмотрении',{exact:true}).waitFor();
  await p.goto(base+'/competition-jury');
  await p.getByRole('heading',{name:'Назначенных сезонов пока нет'}).waitFor();
  const motivation='Участвовал в оценке технических школьных проектов.';
  await p.getByLabel('Организация',{exact:true}).fill('Учебная организация QA');
  await p.getByLabel('Должность или профессиональная роль').fill('Преподаватель разработки');
  await p.getByLabel('Рабочий email').fill('judge@organization.example');
  await p.getByLabel('Опыт и мотивация').fill(motivation);
  assert.equal(await p.getByRole('button',{name:'Подать заявку в жюри'}).isEnabled(),false);
  await p.getByRole('checkbox',{name:/Не буду оценивать/}).check();
  await screenshots('edu-contest-apply-jury');
  await p.getByRole('button',{name:'Подать заявку в жюри'}).click();
  await p.getByText('Заявка отправлена.',{exact:true}).waitFor();
  await p.getByRole('button',{name:'Отозвать заявку'}).click();
  await p.getByText('Заявка отозвана.',{exact:true}).waitFor();
  await p.getByLabel('Организация',{exact:true}).fill('Учебная организация QA');
  await p.getByLabel('Должность или профессиональная роль').fill('Преподаватель разработки');
  await p.getByLabel('Рабочий email').fill('judge@organization.example');
  await p.getByLabel('Опыт и мотивация').fill(motivation);
  await p.getByRole('checkbox',{name:/Не буду оценивать/}).check();
  await screenshots('edu-contest-apply-jury');
  await p.getByRole('button',{name:'Подать заявку в жюри'}).click();
  await p.getByText('Заявка отправлена.',{exact:true}).waitFor();
  admin=true;closed=true;
  await p.goto(base+'/admin/competitions?view=jury-applications');
  await p.getByText('@qa_candidate',{exact:true}).waitFor();
  await p.locator('select[name=decision]').selectOption('approved');
  await p.getByLabel(/Пояснение/).fill('Подтверждён опыт оценки проектов.');
  await p.getByRole('button',{name:'Сохранить решение'}).click();
  await p.getByText(/способ ручной проверки/).waitFor();
  assert.equal(juryDecision,null);
  await p.locator('select[name=verification_method]').selectOption('work_email_confirmed');
  await p.getByLabel('Закрытая запись о проверке').fill('Связь с учебной организацией проверена вручную.');
  await p.getByRole('button',{name:'Сохранить решение'}).click();
  await p.getByText(/Заявка одобрена/).waitFor();
  assert.deepEqual(juryDecision,{application_id:id,decision:'approved',comment:'Подтверждён опыт оценки проектов.',verification_method:'work_email_confirmed',verification_note:'Связь с учебной организацией проверена вручную.'});
  admin=false;
  await p.goto(base+'/competition-jury');
  await p.getByText('Одобрена',{exact:false}).waitFor();
  await p.getByRole('heading',{name:'Назначенных сезонов пока нет'}).waitFor();
  admin=true;
  await p.goto(base+'/admin/competitions?season='+sid);
  await p.getByRole('link',{name:/Конкурсы и заявки/}).waitFor();
  await p.getByText('Нет согласия',{exact:true}).waitFor();
  assert.equal(await p.getByText(privateGoal,{exact:false}).count(),0);
  assert.equal(await p.getByRole('link',{name:'Открыть профиль для связи'}).count(),0);
  await p.getByRole('checkbox',{name:/Распределить ещё не назначенные/}).check();
  await screenshots('edu-contest-admin-v2');
  await p.getByRole('button',{name:'Запустить распределение'}).click();
  await p.getByText(/Попытка распределения выполнена/).waitFor();
  assert.deepEqual(assignPayload,{season_id:sid});
  admin=false;judge=true;
  await p.goto(base+'/competition-jury');
  await p.getByRole('heading',{name:'Назначенные сезоны'}).waitFor();
  await p.getByRole('button',{name:'Открыть сезон'}).click();
  await p.getByRole('heading',{name:'Мои назначенные заявки'}).waitFor();
  assert.equal(await p.getByText('ЧУЖАЯ ЗАЯВКА',{exact:true}).count(),0);
  const contact=p.getByRole('link',{name:'Открыть профиль для связи'});
  assert.equal(await contact.getAttribute('href'),privateContact);
  assert.equal(await contact.getAttribute('rel'),'noopener noreferrer');
  await p.getByLabel('Методика · максимум 30').fill('24');
  await p.getByLabel('Комментарий рецензента').fill('Чёткие результаты по критерию.');
  await screenshots('edu-contest-jury-v2');
  await p.getByRole('button',{name:'Сохранить решение'}).click();
  await p.getByText('Баллы сохранены.').waitFor();
  assert.deepEqual(review,{submission_id:id,decision:'score',comment:'Чёткие результаты по критерию.',expected_revision:1,scores:[24]});
  admin=true;judge=false;
  await p.goto(base+'/admin/competitions?season='+sid);
  await p.getByRole('checkbox',{name:/проверил заявки/}).check();
  await p.getByRole('button',{name:'Опубликовать итоги'}).click();
  await p.getByText('Проект не опубликован',{exact:true}).waitFor();
  assert.deepEqual(publishPayload,{season_id:sid});
  assert.equal(await p.getByText('НЕ ПОКАЗЫВАТЬ',{exact:true}).count(),0);
  assert.equal(await p.getByText('987 / 999',{exact:true}).count(),0);
  assert.equal(await contact.count(),0);
  admin=false;
  await p.goto(base+'/competitions?view=outcomes');
  await p.getByRole('button',{name:'Посмотреть итоги'}).click();
  await p.getByText('Проект не опубликован',{exact:true}).waitFor();
  await screenshots('edu-contest-outcomes-v2');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await p.getByRole('button',{name:'Мои публикации'}).click();
  const publishButton=p.getByRole('button',{name:'Опубликовать на витрине'});
  await publishButton.waitFor();
  assert.equal(await publishButton.isEnabled(),false);
  allowed=true;await p.reload();
  await publishButton.click();
  await p.getByText('Проект появился на витрине.').waitFor();
  assert.deepEqual(galleryPayload,{project_id:pid,summary:'Согласованное описание'});
  await p.getByRole('button',{name:'Витрина проектов',exact:true}).click();
  await p.getByRole('heading',{name:title}).waitFor();
  await screenshots('edu-contest-gallery-v2');
  await p.getByLabel('Поиск по витрине').fill('не-находится');
  await p.getByText('Ничего не найдено').waitFor();
  await p.goto(base+'/competitions-preview');
  await p.getByText('Учебное демо · вымышленные данные',{exact:true}).waitFor();
  await p.getByRole('button',{name:'Итоги',exact:true}).click();
  await p.getByRole('heading',{name:'Опубликованные итоги (пример)'}).waitFor();
  assert.equal(xpCalled,false);
  console.log('Chrome contests: roles, assignment, private vote, separate gallery and outcomes, private jury application/approval without access, marked demo, no XP request, masking and consent');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

