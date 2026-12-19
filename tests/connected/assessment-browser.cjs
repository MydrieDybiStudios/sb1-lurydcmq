const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),esbuild=require('esbuild');
const {chromium}=require('playwright-core');
(async ()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'edu-assessment-'));
 await esbuild.build({entryPoints:['tests/connected/assessment-stand.jsx'],bundle:true,jsx:'automatic',external:['/images/*'],outfile:path.join(temp,'bundle.js'),
  define:{'import.meta.env.VITE_CONNECTED':'"false"','import.meta.env.VITE_EDU_MEDIA':'"false"','import.meta.env.VITE_SUPABASE_URL':'"http://127.0.0.1:9195"','import.meta.env.VITE_SUPABASE_ANON_KEY':'"isolated"','import.meta.env.BASE_URL':'"/"','process.env.NODE_ENV':'"production"'},
  loader:{'.woff2':'dataurl','.png':'dataurl','.webp':'dataurl','.jpg':'dataurl'},logLevel:'silent'});
 const js=fs.readFileSync(path.join(temp,'bundle.js'));
 const browser=await chromium.launch({channel:process.env.QA_BROWSER||'chrome',args:['--host-resolver-rules=MAP * ~NOTFOUND']});
 try {
  const p=await browser.newPage({viewport:{width:390,height:850},acceptDownloads:true});p.setDefaultTimeout(12000);
  const uid='00000000-0000-4000-8000-000000000011',certId='00000000-0000-4000-8000-000000000052';
  const user={id:uid,aud:'authenticated',role:'authenticated',email:'fixture@example.invalid',app_metadata:{},user_metadata:{}};
  const token={access_token:'fixture',refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,user};
  const app='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><div id="root"></div><script>window.testUid='+JSON.stringify(uid)+';localStorage.setItem("sb-127-auth-token",'+JSON.stringify(JSON.stringify(token))+')</script><script src="/app.js"></script>';
  const quiz={revision:1,title:'Итоговый тест',questions:[0,1,2].map(i=>({question:'Проверка '+(i+1),options:['вариант А','вариант Б']}))};
  const old={course_id:1,course_name:'Исторический курс',holder_name:null,score:3,total:3,percentage:100,completed_at:'2026-12-17T12:00:00Z',certificate_id:null};
  const record={course_id:202,course_name:'Как читать геологический разрез',holder_name:'Тестовый участник',score:3,total:3,percentage:100,completed_at:'2026-12-17T12:00:00Z',certificate_id:certId};
  let issued=false, requests=0;
  await p.route('**/*',async route=>{
   const url=new URL(route.request().url());const k=url.pathname;
   if(url.origin!=='http://127.0.0.1:9195')return route.abort();
   if(k==='/'||k==='/profile')return route.fulfill({body:app,contentType:'text/html'});
   if(k==='/app.js')return route.fulfill({body:js,contentType:'application/javascript'});
   if(k==='/images/rig-1751.webp')return route.fulfill({path:'public/images/rig-1751.webp',contentType:'image/webp'});
   if(k==='/auth/v1/user')return route.fulfill({json:user});
   if(k.endsWith('/edu_assessment_questions'))return route.fulfill({json:quiz});
   if(k.endsWith('/edu_assessment_submit')){
    const args=route.request().postDataJSON();assert.deepEqual(Object.keys(args).sort(),['p_answers','p_course_id','p_nonce','p_revision']);
    assert.equal(args.p_course_id,202);assert.equal(args.p_answers.length,3);requests+=1;
    issued=args.p_answers.every(x=>x===1);
    return route.fulfill({json:issued?{score:3,total:3,percentage:100,passed:true,certificate_id:certId}:{score:0,total:3,percentage:0,passed:false,certificate_id:null}});
   }
   if(k.endsWith('/edu_certificates')){
    const args=route.request().postDataJSON();
    return route.fulfill({json:args.p_course_id?(issued?[record]:[]):(issued?[record,old]:[old])});
   }
   if(k.endsWith('/profiles'))return route.fulfill({json:{first_name:'Тестовый',last_name:'участник'}});
   if(k.endsWith('/is_admin'))return route.fulfill({json:false});
   if(k.includes('/rest/v1/'))return route.fulfill({json:[]});
   return route.fulfill({status:404});
  });
  await p.goto('http://127.0.0.1:9195');
  const start=async()=>p.getByRole('button',{name:'Начать тест'}).click();
  const fill=async(option)=>{for(let i=0;i<3;i++){await p.getByRole('radio',{name:option}).check();await p.getByRole('button',{name:i===2?'Завершить тест':'Следующий вопрос'}).click();}};
  await p.getByRole('button',{name:'Открыть курс'}).click();await start();await fill('вариант А');
  await p.getByRole('heading',{name:'Тест не пройден'}).waitFor();
  assert.equal(await p.getByRole('button',{name:'Получить сертификат'}).count(),0);
  await p.getByRole('button',{name:'Пройти снова'}).click();await start();await fill('вариант Б');
  await p.getByRole('heading',{name:'Курс завершён'}).waitFor();
  const event=p.waitForEvent('download');
  await p.getByRole('button',{name:'Получить сертификат'}).click();
  const pdf=await event;const bytes=fs.readFileSync(await pdf.path());assert.equal(bytes.subarray(0,4).toString(),'%PDF');assert.ok(bytes.length>1000);
  await p.goto('http://127.0.0.1:9195/profile');await p.reload();
  await p.getByRole('button',{name:'Сертификаты',exact:true}).click();
  await p.getByText('Историческая запись, не подтверждена сервером',{exact:true}).waitFor();
  assert.equal(await p.getByRole('button',{name:'Скачать PDF',exact:true}).count(),1);
  assert.equal(requests,2);
  console.log('Chrome: server answer payload, fail without PDF, pass/download, own certificate and historical provenance survive reload.');
 }finally{await browser.close(); for(const item of ['bundle.js','bundle.css']){const file=path.join(temp,item);if(fs.existsSync(file))fs.unlinkSync(file);} fs.rmdirSync(temp);}
})().catch(e=>{console.error(e);process.exitCode=1;});

