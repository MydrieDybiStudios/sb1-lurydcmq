const fs=require('node:fs'), assert=require('node:assert/strict'), esbuild=require('esbuild');
const {chromium}=require('playwright-core');
(async()=>{
  await esbuild.build({entryPoints:['tests/connected/stand.jsx'],bundle:true,jsx:'automatic',
    external:['/images/*'],outfile:'.cache/qa/mentor-bundle.js',
    define:{'import.meta.env.VITE_CONNECTED':'"true"','import.meta.env.VITE_EDU_MEDIA':'"false"',
      'import.meta.env.VITE_SUPABASE_URL':'"http://127.0.0.1:9191"','import.meta.env.VITE_SUPABASE_ANON_KEY':'"isolated"',
      'import.meta.env.VITE_YANDEX_MAPS_API_KEY':'""','process.env.NODE_ENV':'"production"','process.env.QA_HEADER_ONLY':'"0"'},
    loader:{'.woff2':'dataurl','.png':'dataurl','.webp':'dataurl','.jpg':'dataurl'},logLevel:'silent'});
  const js=fs.readFileSync('.cache/qa/mentor-bundle.js');
  const css=fs.readFileSync('.cache/qa/mentor-bundle.css');
  const id='23333333-a004-4001-a004-111111111111';
  const browser=await chromium.launch({channel:process.env.QA_BROWSER||'chrome',args:['--host-resolver-rules=MAP * ~NOTFOUND']});
  try {
    const p=await browser.newPage({viewport:{width:390,height:850}});
    p.setDefaultTimeout(10000);
    let isAdmin=false, legacyMode=false, approvedMentor=false, payload, answer, seen, grant;
    await p.route('**/*',async r=>{
      const url=new URL(r.request().url()); const path=url.pathname;
      if(url.origin!=='http://127.0.0.1:9191')return r.abort();
      if(path==='/code.js')return r.fulfill({body:js,contentType:'application/javascript'});
      if(path==='/style.css')return r.fulfill({body:css,contentType:'text/css'});
      if(path==='/mentors'||path.startsWith('/admin/'))return r.fulfill({contentType:'text/html',body:
        '<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script>window.subject="'+id+'"</script><script src="/code.js"></script></body></html>'});
      if(path==='/rest/v1/rpc/is_admin')return r.fulfill({json:isAdmin});
      if(path==='/rest/v1/rpc/edu_mentor_affiliation_status')return r.fulfill({json:{active:approvedMentor,school_student:false,ready:approvedMentor,application:null}});
      if(path==='/rest/v1/rpc/edu_submit_mentor_affiliation'){
        payload=r.request().postDataJSON();
        return r.fulfill({json:{active:false,school_student:false,ready:false,application:{organization:payload.organization_name,category:payload.applicant_category,status:'pending'},affiliation:{position_title:payload.position_title,work_email:payload.work_email}}});
      }
      if(path==='/rest/v1/rpc/edu_admin_mentor_pending')return r.fulfill({json:answer?0:1});
      if(path==='/rest/v1/rpc/edu_admin_mentor_requests')return r.fulfill({json:answer?[]:[{id,display:'Участник QA',handle:'qa_learner',organization:'Учебный центр QA',category:'teacher',active_account:true,status:'pending'}]});
      if(path==='/rest/v1/rpc/edu_mentor_affiliation_review_details')return r.fulfill({json:{position_title:'Преподаватель QA',work_email:'qa@example.org',revision:id}});
      if(path==='/rest/v1/project_members')return r.fulfill({json:[{project_id:id,projects:{id,title:'Проект наставника QA'}}]});
      if(path==='/rest/v1/rpc/edu_review_mentor_affiliation'){
        answer=r.request().postDataJSON();
        return r.fulfill({json:true});
      }
      if(path==='/rest/v1/rpc/edu_admin_accounts'){
        if(legacyMode)return r.fulfill({status:404,json:{code:'PGRST202',message:'Function missing'}});
        return r.fulfill({json:[{id,display:'Участник QA',handle:'qa_learner',banned:false,self:false,admin:Boolean(grant)}]});
      }
      if(path==='/rest/v1/rpc/edu_admin_grant'){
        grant=r.request().postDataJSON();
        return r.fulfill({json:{status:'granted'}});
      }
      if(path==='/rest/v1/rpc/edu_admin_moderation_profile'){
        seen=r.request().postDataJSON();
        return r.fulfill({json:{id,name:'Участник QA',handle:'qa_learner',bio:'Проверяемое описание QA',interests:'Геология',achievements:[{id:1,title:'Геолог QA'}],certificates:[{course_id:1,course_name:'Сертификат QA',percentage:90}],projects:[{id,title:'Проект QA',role:'member'}],progress:[{course_id:1,title:'Учебный курс QA',percentage:43}]}});
      }
      if(path==='/rest/v1/rpc/edu_api'){
        const {op}=r.request().postDataJSON();
        const data=op==='inbox'?{notes:[],requests:[],unread:0}:op==='admin'?[{id,display:'Участник QA',handle:'qa_learner',banned:false,self:false}]:[];
        return r.fulfill({json:data});
      }
      return r.fulfill({json:[]});
    });
    await p.goto('http://127.0.0.1:9191/mentors');
    const form=p.locator('#mentor-application');
    await form.getByLabel('Ваш статус').selectOption('teacher');
    await form.getByLabel('Организация').fill('Учебный центр QA');
    await form.getByLabel('Должность или роль в организации').fill('Преподаватель QA');
    await form.getByLabel('Рабочая или учебная почта').fill('qa@example.org');
    await form.getByRole('checkbox').check();
    await form.getByRole('button',{name:'Подать заявку'}).click();
    await form.getByText('Заявка на рассмотрении').waitFor();
    assert.deepEqual(payload,{organization_name:'Учебный центр QA',applicant_category:'teacher',eligibility_confirmed:true,position_title:'Преподаватель QA',work_email:'qa@example.org',confirm_url:''});
    await p.goto('http://127.0.0.1:9191/admin/users');
    await p.getByText('Доступ администратора не подтверждён').waitFor();
    assert.equal(await p.getByRole('link',{name:'Открыть профиль'}).count(),0);
    await p.goto('http://127.0.0.1:9191/admin/users/'+id);
    await p.getByText('Доступ администратора не подтверждён').waitFor();assert.equal(seen,undefined);
    isAdmin=true;
    legacyMode=true;
    await p.goto('http://127.0.0.1:9191/admin/users');
    await p.getByText(/Список доступен/).waitFor();
    await p.getByRole('link',{name:'Открыть профиль'}).waitFor();
    assert.equal(await p.getByRole('button',{name:'Назначить администратором',exact:true}).count(),0);
    legacyMode=false;
    await p.goto('http://127.0.0.1:9191/admin/users');
    await p.getByLabel('Заявок к рассмотрению: 1').waitFor();
    const grantButton=p.getByRole('button',{name:'Назначить администратором',exact:true});
    await grantButton.click();
    const confirmation=p.getByRole('dialog',{name:'Назначить администратором?'});
    await confirmation.getByRole('button',{name:'Отмена'}).click();
    assert.equal(grant,undefined);
    await grantButton.click();
    await confirmation.getByLabel('Причина').fill('Назначение для проверки QA');
    await confirmation.getByRole('button',{name:'Подтвердить назначение'}).click();
    await p.getByText('Права администратора выданы.').waitFor();
    await p.getByText('@qa_learner · Администратор',{exact:true}).waitFor();
    assert.deepEqual(grant,{subject_id:id,reason_text:'Назначение для проверки QA'});
    assert.equal(await grantButton.count(),0);
    await p.getByRole('link',{name:'Открыть профиль'}).click();
    await p.getByText('Проверяемое описание QA').waitFor();
    for(const title of ['Геолог QA','Сертификат QA','Проект QA','Учебный курс QA'])await p.getByText(title,{exact:true}).waitFor();
    assert.deepEqual(seen,{subject:id});
    await p.getByRole('link',{name:/Заявки наставников/}).click();
    await p.getByRole('button',{name:'Одобрить',exact:true}).click();
    await p.getByText('qa@example.org',{exact:true}).waitFor();
    await p.getByLabel('Как проверили организацию').selectOption('official_directory');
    await p.getByLabel('Краткая служебная запись проверки').fill('Проверили официальный справочник QA');
    await p.getByLabel('Причина решения').fill('Проверка независимым администратором');
    await p.getByRole('button',{name:'Сохранить решение'}).click();
    await p.getByText('Решение сохранено. Заявитель получит уведомление.').waitFor();
    assert.deepEqual(answer,{subject:id,approved:true,reason_text:'Проверка независимым администратором',verification_method:'official_directory',verification_note:'Проверили официальный справочник QA',expected_revision:id});
    await p.getByLabel('Заявок к рассмотрению: 1').waitFor({state:'hidden'});
    approvedMentor=true;
    await p.goto('http://127.0.0.1:9191/mentors');
    await p.getByRole('heading',{name:'Кабинет наставника'}).waitFor();
    await p.getByRole('link',{name:/Проект наставника QA/}).waitFor();
    await p.getByText('Новых запросов нет.').waitFor();
    console.log('Chrome mentor form, deep-linked admission gate, complete profile, review and notice counter passed at 390 px');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
