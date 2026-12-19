const fs=require('node:fs'),assert=require('node:assert/strict'),esbuild=require('esbuild');
const {chromium}=require('playwright-core');
(async()=>{
  await esbuild.build({entryPoints:['tests/connected/notice-navigation-stand.jsx'],bundle:true,jsx:'automatic',external:['/images/*'],outfile:'.cache/qa/notice-navigation.js',
    define:{'import.meta.env.VITE_CONNECTED':'"true"','import.meta.env.VITE_EDU_MEDIA':'"false"','import.meta.env.VITE_SUPABASE_URL':'"http://127.0.0.1:9191"','import.meta.env.VITE_SUPABASE_ANON_KEY':'"isolated"','process.env.NODE_ENV':'"production"'},
    loader:{'.woff2':'dataurl','.png':'dataurl','.webp':'dataurl','.jpg':'dataurl'},logLevel:'silent'});
  const id='23333333-a004-4001-a004-111111111111';
  const request='23333333-a004-4001-a004-111111111113';
  const browser=await chromium.launch({channel:process.env.QA_BROWSER||'chrome',args:['--host-resolver-rules=MAP * ~NOTFOUND']});
  try {
    const p=await browser.newPage({viewport:{width:390,height:850}}), first={id:1,title:'Первое достижение',seen:false,link:'/profile?tab=achievements&achievement=11'};
    let notes=[first], application={active:true,ready:false,school_student:false,application:null};
    p.setDefaultTimeout(10000);
    await p.route('**/*',async r=>{
      const url=new URL(r.request().url()), path=url.pathname;
      if(url.origin!=='http://127.0.0.1:9191')return r.abort();
      if(path==='/script.js')return r.fulfill({contentType:'application/javascript',body:fs.readFileSync('.cache/qa/notice-navigation.js')});
      if(path==='/style.css')return r.fulfill({contentType:'text/css',body:fs.readFileSync('.cache/qa/notice-navigation.css')});
      if(['/profile','/notifications','/mentors'].includes(path))return r.fulfill({contentType:'text/html',body:
        '<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script>window.subject="'+id+'"</script><script src="/script.js"></script></body></html>'});
      if(path==='/rest/v1/profiles')return r.fulfill({json:{first_name:'Проверка',last_name:'Профиль',class_num:10,class_range:'8-11'}});
      if(path==='/rest/v1/user_achievements')return r.fulfill({json:[11,12].map(n=>({achievement_id:n,earned_at:'2026-12-01',achievements:{title:'Знак '+n,description:'QA'}}))});
      if(path==='/rest/v1/rpc/is_admin')return r.fulfill({json:true});
      if(path==='/rest/v1/rpc/edu_mentor_application')return r.fulfill({json:application});
      if(path==='/rest/v1/rpc/edu_api'){
        const {op,args}=r.request().postDataJSON();
        if(op==='counts')return r.fulfill({json:{notes:notes.filter(x=>!x.seen).length,messages:0}});
        if(op==='self')return r.fulfill({json:{handle:'qa-user',invites:false}});
        if(op==='seen'){notes=notes.map(x=>x.id===args.id?{...x,seen:true}:x);return r.fulfill({json:true});}
        if(op==='inbox')return r.fulfill({json:{notes,requests:[{id:request,kind:'direct',member_role:'member',handle:'qa-friend',title:'Разговор',status:'pending',outgoing:false}]}});
      }
      return r.fulfill({json:[]});
    });
    await p.goto('http://127.0.0.1:9191/profile');
    const bell=p.getByRole('button',{name:/Уведомления, непрочитанных/});
    await bell.focus();await p.keyboard.press('Enter');
    const popup=p.getByRole('dialog',{name:'Уведомления',exact:true});
    await popup.getByRole('link',{name:first.title,exact:true}).waitFor();
    notes=[{id:2,title:'Новое достижение',seen:false,link:'/profile?tab=achievements&achievement=12'},...notes];
    await p.evaluate(()=>window.qaRealtime());
    const second=popup.getByRole('link',{name:'Новое достижение'});
    await second.waitFor();
    assert.match(await popup.innerText(),/Непрочитанных: 2/);
    await second.focus(); await p.keyboard.press('Enter');
    await p.waitForFunction(()=>document.activeElement?.id==='achievement-12');
    assert.equal(await p.getByRole('button',{name:'Достижения',exact:true}).getAttribute('aria-current'),'true');
    assert.equal(await p.locator('#achievement-12.edu-linked-award').count(),1);
    await bell.click();await popup.getByRole('link',{name:first.title,exact:true}).click();
    await p.waitForFunction(()=>document.activeElement?.id==='achievement-11');
    await p.goto('http://127.0.0.1:9191/notifications');
    notes=[{id:3,title:'Открыть ожидающий запрос',seen:false,link:'/notifications?request='+request}];
    await bell.click();await popup.getByRole('link',{name:notes[0].title}).click();
    await p.waitForFunction(id=>document.activeElement?.id==='request-'+id,request);
    assert.equal(await p.locator('#request-'+request+'.comms-request--linked').count(),1);
    await p.goto('http://127.0.0.1:9191/mentors');
    await p.getByRole('link',{name:'включите приглашения'}).click();
    const settings=p.getByRole('dialog',{name:'Настройки аккаунта'});
    await settings.waitFor();
    await p.waitForFunction(()=>document.activeElement?.tagName==='INPUT'&&document.activeElement?.parentElement?.textContent?.includes('Принимать приглашения и запросы наставничества'));
    await p.keyboard.press('Escape');
    await settings.waitFor({state:'hidden'});
    await p.waitForFunction(()=>!location.search.includes('settings='));
    application={active:false,ready:false,school_student:false,application:{status:'pending',category:'teacher',organization:'QA'}};
    await p.goto('http://127.0.0.1:9191/mentors');
    await p.getByText('Её должен рассмотреть другой администратор.',{exact:false}).waitFor();
    console.log('Chrome 390: opened bell refreshes from Realtime callback; keyboard same-page awards, request focus and invitation settings passed');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

