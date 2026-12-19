const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),esbuild=require('esbuild'),{chromium}=require('playwright-core');
const base='http://127.0.0.1:9197';
const payload=[
 ['reading-geological-section','Как читать геологический разрез',['geology','oil-gas']],
 ['geological-sketch','Полевой геологический блокнот',['geology']],
 ['oil-field-metrics','Как читать показатели добычи',['oil-gas']],
 ['water-monitoring-basics','Как читать данные о воде',['ecology','chemistry']],
 ['reclamation-monitoring','Как наблюдать за восстановлением участка',['ecology']],
 ['industrial-data-dashboard','Данные и дашборды в нефтегазе',['it','energy']],
].map(([key,title,directions],i)=>({id:15+i,key,title,directions,description:'Учебная программа: понятная теория, проверяемые примеры и практическая задача.',test:{mode:'assessed'},lessons:[{title:'Учебный пример '+(i+1),content:'Материал для пробного просмотра.'}]}));

(async()=>{
 await esbuild.build({bundle:true,jsx:'automatic',entryPoints:['tests/connected/course-covers-stand.jsx'],outfile:'.cache/qa/course-covers-bundle.js',
  define:{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify(base),'import.meta.env.VITE_SUPABASE_ANON_KEY':'"isolated"'},loader:{'.woff2':'dataurl','.woff':'dataurl','.ttf':'dataurl'},external:['/images/*'],logLevel:'silent'});
 const code=fs.readFileSync('.cache/qa/course-covers-bundle.js'),style=fs.readFileSync('.cache/qa/course-covers-bundle.css');
 const b=await chromium.launch({channel:process.env.QA_BROWSER||'chrome',args:['--host-resolver-rules=MAP * ~NOTFOUND']});
 try{
  const p=await b.newPage({viewport:{width:1320,height:1000}});
  let courseRequests=0;
  await p.route('**/*',r=>{
   const u=new URL(r.request().url());if(u.origin!==base)return r.abort();
   if(u.pathname==='/code.js')return r.fulfill({body:code,contentType:'application/javascript'});
   if(u.pathname==='/style.css')return r.fulfill({body:style,contentType:'text/css'});
   if(u.pathname==='/rest/v1/courses'){courseRequests++;return r.fulfill({json:payload})}
   if(/^\/images\/[\w/-]+\.(webp|jpg|png)$/.test(u.pathname)&&fs.existsSync(path.join('public',u.pathname)))
    return r.fulfill({path:path.join('public',u.pathname),contentType:u.pathname.endsWith('.webp')?'image/webp':u.pathname.endsWith('.png')?'image/png':'image/jpeg'});
   if(['/courses','/cabinet'].includes(u.pathname))return r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script src="/code.js"></script></html>'});
   return r.fulfill({status:404});
  });
  async function shot(name){
   await p.locator('.edu-course-cover img').evaluateAll(images=>images.forEach(i=>{i.loading='eager'}));
   await p.waitForFunction(()=>Array.from(document.querySelectorAll('.edu-course-cover img')).every(i=>i.complete&&i.naturalWidth>0));
   await p.screenshot({path:'.cache/qa/'+name+'.png',fullPage:true,animations:'disabled'});
  }
  await p.goto(base+'/courses');
  await p.getByRole('heading',{name:'Что можно изучить'}).waitFor();
  assert.equal(await p.locator('.courses-catalog__directions li').count(),6);
  assert.equal(await p.locator('.edu-course-card').count(),0);
  assert.equal(await p.getByRole('searchbox').count(),0);
  assert.equal(courseRequests,0);
  await p.getByRole('button',{name:'Войти и открыть курсы'}).click();
  assert.equal(await p.locator('body').getAttribute('data-login-requested'),'yes');
  await shot('edu-course-guest-1320');
  await p.setViewportSize({width:390,height:850});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await shot('edu-course-guest-390');
  if(process.env.QA_COURSES_GUEST_ONLY==='1'){console.log('Guest preview and no course fetch passed at desktop and mobile widths.');return;}
  await p.setViewportSize({width:1320,height:1000});
  await p.evaluate(()=>localStorage.setItem('sb-127-auth-token',JSON.stringify({access_token:'fixture',refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'test-learner'}})));
  await p.reload();
  await p.getByText('Программ в подборке: 6').waitFor();
  assert.equal(await p.locator('.edu-course-card').count(),6);
  assert.equal(new Set(await p.locator('.edu-course-cover img').evaluateAll(nodes=>nodes.map(n=>n.currentSrc))).size,6);
  assert.equal(await p.getByRole('heading',{name:'Как читать геологический разрез'}).count(),1);
  assert.equal(await p.locator('.edu-course-card__open').first().getAttribute('href'),'/cabinet?course=17#courses');
  await shot('edu-course-catalog-1320');
  await p.getByRole('button',{name:/Нефтегазовое дело/}).click();
  await p.getByText('Программ в подборке: 2').waitFor();
  await p.getByRole('searchbox').fill('Учебный пример 1');
  await p.getByText('Программ в подборке: 1').waitFor();
  await p.getByText('Темы уроков').click();
  await p.getByText('Учебный пример 1',{exact:true}).waitFor();
  await p.getByRole('searchbox').fill('');
  await p.getByRole('button',{name:/Экология и безопасность/}).click();
  await p.setViewportSize({width:390,height:850});
  assert.equal(await p.locator('.edu-course-card').count(),2);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await shot('edu-course-catalog-390');
  await p.goto(base+'/cabinet');
  await p.getByRole('button',{name:'Начать: Как читать данные о воде'}).click();
  await p.getByText('Открыт курс 18').waitFor();
  assert.equal(await p.locator('.edu-course-card').count(),2);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await shot('edu-course-cabinet-390');
  console.log('Course catalogue and cabinet: six distinct images, direction membership, unique totals, search, mobile sizing and start action passed.');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});





