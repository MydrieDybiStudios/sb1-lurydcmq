const fs=require('node:fs'),assert=require('node:assert/strict'),esbuild=require('esbuild');
const {chromium}=require('playwright-core');
(async()=>{
 await esbuild.build({entryPoints:['tests/connected/project-cover-stand.jsx'],bundle:true,jsx:'automatic',external:['/images/*'],outfile:'.cache/qa/project-cover-bundle.js',
  define:{'import.meta.env.VITE_CONNECTED':'"true"','import.meta.env.VITE_EDU_MEDIA':'"true"','import.meta.env.VITE_SUPABASE_URL':'"http://127.0.0.1:9189"','import.meta.env.VITE_SUPABASE_ANON_KEY':'"fixture"','process.env.NODE_ENV':'"production"'},
  loader:{'.woff2':'dataurl','.png':'dataurl','.webp':'dataurl','.jpg':'dataurl'},logLevel:'silent'});
 const js=fs.readFileSync('.cache/qa/project-cover-bundle.js');
 const css=fs.readFileSync('.cache/qa/project-cover-bundle.css');
 const id='23333333-a004-4001-a004-111111111111',uid='23333333-a004-4001-a004-222222222222';
 const origin='http://127.0.0.1:9189', img=fs.readFileSync('public/images/pump.webp');
 const input={name:'demo-cover.webp',mimeType:'image/webp',buffer:fs.readFileSync('public/images/dawn.webp')};
 const replacement={...input,name:'replacement.webp',buffer:fs.readFileSync('public/images/rig-960.webp')};
 const project={id,title:'Synthetic',description:'cover exercise',owner_id:uid,created_at:'2026-12-17T10:00:00Z',members:[]};
 const app='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/style.css"><div id="root"></div><script>window.subject='+JSON.stringify(uid)+';localStorage.setItem("sb-127-auth-token",JSON.stringify({access_token:"fixture",refresh_token:"fixture",expires_at:Math.floor(Date.now()/1000)+3600,user:{id:window.subject}}))</script><script src="/app.js"></script>';
 const browser=await chromium.launch({channel:process.env.QA_BROWSER||'chrome',args:['--host-resolver-rules=MAP * ~NOTFOUND']});
 try{
  const p=await browser.newPage({viewport:{width:390,height:850}});p.setDefaultTimeout(10000);
  const files=new Map();let cover=null,created=0,failFirst=true;
  const storage='/storage/v1/object/';
  await p.route('**/*',async r=>{
   const req=r.request(),u=new URL(req.url()),path=u.pathname;
   if(u.origin!==origin)return r.abort();
   if(path==='/app.js')return r.fulfill({body:js,contentType:'application/javascript'});
   if(path==='/style.css')return r.fulfill({body:css,contentType:'text/css'});
   if(path.startsWith('/images/'))return r.fulfill({body:img,contentType:'image/webp'});
   if(path.startsWith('/projects'))return r.fulfill({body:app,contentType:'text/html'});
   if(path==='/auth/v1/user')return r.fulfill({json:{id:uid}});
   if(path==='/rest/v1/projects')return r.fulfill({json:u.searchParams.has('id')?project:[project]});
   if(path.endsWith('/edu_create_project')){created++;return r.fulfill({json:id});}
   if(path.endsWith('/edu_project_cover_get'))return r.fulfill({json:cover});
   if(path.endsWith('/edu_project_cover_set')){
    const candidate=req.postDataJSON().p_path;if(failFirst){failFirst=false;return r.fulfill({status:400,json:{message:'fixture reject'}});}
    assert(files.has(candidate));cover=candidate;return r.fulfill({status:204});
   }
   if(path.startsWith(storage)){
    const object=path.slice(storage.length);
    if(req.method()==='POST'){
     const raw=req.postDataBuffer(), begin=raw.indexOf(Buffer.from('RIFF'));assert(begin>=0);
     const size=raw.readUInt32LE(begin+4)+8;
     files.set(object.replace(/^edu-private\//,''),raw.subarray(begin,begin+size));
     return r.fulfill({json:{Key:object}});
    }
    const data=files.get(object.replace(/^(authenticated\/)?edu-private\//,''));
    return data ? r.fulfill({body:data,contentType:'image/webp'}) : r.fulfill({status:404,json:{message:'not found'}});
   }
   if(path.endsWith('/edu_team_directory'))return r.fulfill({json:[{user_id:uid,role:'owner'}]});
   if(path.endsWith('/edu_project_journal'))return r.fulfill({json:{entries:[],defense:null}});
   return r.fulfill({json:[]});
  });
  const expectCover=async selector=>{
   const el=p.locator(selector);
   await p.waitForFunction(s=>{const i=document.querySelector(s);return i&&i.currentSrc.startsWith('blob:')&&i.naturalWidth>0;},selector);
   return el.evaluate(async img=>Array.from(new Uint8Array(await (await fetch(img.currentSrc)).arrayBuffer()).slice(0,250)));
  };
  await p.goto(origin+'/projects/create');
  await p.getByLabel('Название проекта').fill('Synthetic');
  await p.locator('.project-cover-picker input[type=file]').setInputFiles(input);
  await p.getByAltText('Предпросмотр обложки').waitFor();
  await p.getByRole('button',{name:'Создать',exact:true}).click();
  await p.getByRole('alert').getByText(/Проект уже создан/).waitFor();
  assert.equal(created,1);assert.equal(cover,null);
  await p.getByRole('button',{name:'Продолжить'}).click();
  await p.waitForURL(origin+'/projects/'+id);
  const original=await expectCover('.project-cover-image');assert.equal(created,1);
  await p.reload();assert.deepEqual(await expectCover('.project-cover-image'),original);
  await p.goto(origin+'/projects');assert.deepEqual(await expectCover('.project-card-cover'),original);
  await p.goto(origin+'/projects/'+id);
  await p.getByRole('button',{name:'Изменить обложку'}).click();
  await p.locator('.project-cover-picker input[type=file]').setInputFiles(replacement);
  const next=p.waitForResponse(r=>r.url().endsWith('/edu_project_cover_set')&&r.ok());
  await p.getByRole('button',{name:'Сохранить обложку'}).click();await next;
  await p.getByText('Обложка сохранена.').waitFor();
  await p.reload();assert.notDeepEqual(await expectCover('.project-cover-image'),original);
  console.log('Chrome synthetic: local preview, byte upload, retry without duplicate, persisted detail and listing after reload, owner replacement');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
