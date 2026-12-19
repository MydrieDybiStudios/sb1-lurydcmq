const assert = require('node:assert/strict'),
  fs = require('fs');
(async () => {
  const { a, b, c, g, db, set, rpc, save } = await require('./setup.cjs')('release');
  await db.exec('reset role');
  await db.exec(fs.readFileSync('supabase/release/qa_admin_username_moderation.sql', 'utf8'));
  await db.exec(fs.readFileSync('supabase/release/qa_accepted_chat_request_link.sql', 'utf8'));
  await db.exec(fs.readFileSync('supabase/release/qa_learning_profile_compatibility.sql', 'utf8'));
  await db.exec(fs.readFileSync('supabase/release/qa_notification_sources_reactions_admin_audit.sql', 'utf8'));
  await db.exec(fs.readFileSync('supabase/release/qa_consent_based_participant_profile.sql', 'utf8'));
  await db.exec('alter table public.courses add column if not exists title text');
  await db.exec(fs.readFileSync('supabase/release/qa_review_author_moderation_and_achievements.sql', 'utf8'));
  await db.exec(fs.readFileSync('supabase/release/qa_chat_private_avatar_visibility.sql', 'utf8'));

  const { chromium } = require('playwright-core'),
    sharp = require('sharp'),
    esbuild = require('esbuild');
  await esbuild.build({
    entryPoints: ['tests/connected/stand.jsx'],
    external: ['/images/*'],
    bundle: true,
    jsx: 'automatic',
    outfile: '.cache/qa/bundle.js',
    define: {
      'import.meta.env.VITE_CONNECTED': '"true"',
      'import.meta.env.VITE_EDU_MEDIA': '"false"',
      'import.meta.env.VITE_SUPABASE_URL': '"http://127.0.0.1:9191"',
      'import.meta.env.VITE_SUPABASE_ANON_KEY': '"isolated"',
      'import.meta.env.VITE_YANDEX_MAPS_API_KEY': JSON.stringify(process.env.QA_YANDEX === '1' ? 'fixture-only' : ''),
      'process.env.NODE_ENV': '"production"',
      'process.env.QA_HEADER_ONLY': JSON.stringify(process.env.QA_HEADER_ONLY || '0'),
    },
    loader: { '.woff2':'dataurl', '.png': 'dataurl', '.webp': 'dataurl', '.jpg': 'dataurl' },
    logLevel: 'silent',
  });
  const browser = await chromium.launch({
    channel: process.env.QA_BROWSER || 'msedge',
    args: ['--host-resolver-rules=MAP * ~NOTFOUND'],
  });
  try {
    const p = await browser.newPage({ viewport: { width: 375, height: 850 } });
    p.setDefaultTimeout(10000);
    let user = a;

    const css = fs
      .readdirSync('dist/assets')
      .filter((x) => x.startsWith('index-') && x.endsWith('.css'))
      .map((x) => fs.readFileSync('dist/assets/' + x, 'utf8'))
      .join('');
    const tables={
      courses:{id:1,title:'Проверка таблицы курсов',directions:['Геология'],lessons:[],test:null},
      events:{id:1,title:'Проверка таблицы мероприятий',start_time:'2026-12-13T07:00:35Z',end_time:'2026-12-13T08:00:00Z',status:'completed',recording_url:'https://example.org/video',event_type:'lecture',format:'online',current_participants:3,max_participants:10}
    };
    let lostProject=false;
    let yandexBlocked=false;
    let lostSendResponse = false;
    let cabinetEmpty = false, cabinetInboxError = false;
    await p.route('**/*', async (r) => {
      const url = new URL(r.request().url()),
        path = url.pathname;
      if (process.env.QA_YANDEX === '1' && url.origin==='https://api-maps.yandex.ru') {
        assert.equal(url.searchParams.get('apikey'),'fixture-only');
        assert.equal(url.searchParams.get('lang'),'ru_RU');
        if (yandexBlocked) return r.abort();
        return r.fulfill({contentType:'application/javascript',body:`
          class Layer {}
          class Listener { constructor(props){this.props=props} }
          class Scheme extends Layer {}
          Scheme.defaultProps={source:'scheme'};
          class Marker { constructor(props,el){this.props=props;this.el=el} }
          class FakeYandexMap {
            constructor(host,options){this.host=host;this.zoom=7;this.center=[70,61];window.qaYandex={options,markers:[],updates:[]}}
            addChild(entity){
              if(entity instanceof Listener)this.listener=entity;
              if(entity instanceof Scheme) queueMicrotask(()=>this.listener.props.onStateChanged({getLayerState:(id,type)=>id==='scheme:ground'&&type==='tile'?{tilesLoaded:3}:undefined}));
              if(entity instanceof Marker){
                const i=window.qaYandex.markers.push(entity.props)-1;
                entity.el.style.cssText='position:absolute;top:40%;left:'+ (12+i*8)+'%';
                this.host.appendChild(entity.el);
              }
              return this;
            }
            setLocation(update){this.zoom=update.zoom;window.qaYandex.updates.push(update)}
            destroy(){this.host.replaceChildren();window.qaYandex.destroyed=true}
          }
          window.ymaps3={ready:Promise.resolve(),YMap:FakeYandexMap,YMapListener:Listener,YMapDefaultSchemeLayer:Scheme,YMapDefaultFeaturesLayer:Layer,YMapMarker:Marker}
        `});
      }
      if (process.env.QA_ATLAS_CABINET === '1' && url.href==='https://yandex.com/map-widget/v1/?ll=70.400000%2C61.500000&z=7') {
        return r.fulfill({contentType:'text/html; charset=utf-8',body:'<main>Локальная заглушка виджета</main>'});
      }
      if (url.origin !== 'http://127.0.0.1:9191') return r.abort();
      if (path === '/bundle.js' || path === '/bundle.css') return r.fulfill({ path: '.cache/qa' + path });
      if (path.startsWith('/images/')) return r.fulfill({ path: 'public' + path });
      if (path==='/rest/v1/rpc/edu_reviews'){
        const {op,args}=r.request().postDataJSON();
        const {rows}=await db.query('select edu_reviews($1,$2) as result',[op,JSON.stringify(args)]);
        return r.fulfill({json:rows[0].result});
      }
      if (path === '/rest/v1/rpc/edu_admin_accounts') return r.fulfill({status:404,json:{code:'PGRST202',message:'Offline legacy fixture'}});
      if (path === '/rest/v1/rpc/edu_api') {
        const { op, args } = r.request().postDataJSON();
        if (process.env.QA_ATLAS_CABINET === '1') {
          if (op==='rooms') return r.fulfill({json:cabinetEmpty?[]:Array.from({length:4},(_,i)=>({id:'teaching-'+i, kind:'direct',title:'Учебный диалог '+i, preview:'Сообщение для демонстрации',unread:i===0?2:0,sent:'2026-12-17T12:0'+(4-i)+':00Z'}))});
          if (op==='inbox' && cabinetInboxError) return r.fulfill({status:503,json:{message:'test unavailable'}});
          if (op==='inbox') return r.fulfill({json:{notes:cabinetEmpty?[]:[{id:7,title:'Учебное уведомление',link:'/courses',seen:false,created:'2026-12-17T12:00:00Z'}],requests:[]}});
        }
        try {
          const result = await rpc(op, args);
          if (op === 'send' && !lostSendResponse) {
            lostSendResponse = true;
            return r.abort('failed');
          }
          return await r.fulfill({ json: result });
        } catch (e) {
          console.log(op, e.message);
          return r.fulfill({ status: 403, json: { message: 'denied' } });
        }
      }
      if (path === '/rest/v1/rpc/edu_admin_set_handle') {
        const payload = r.request().postDataJSON();
        const { rows } = await db.query('select edu_admin_set_handle($1,$2,$3) as result', [payload.subject_id,payload.new_handle,payload.reason_text]);
        return r.fulfill({ json: rows[0].result });
      }
      if (path === '/rest/v1/rpc/edu_dismiss_notification') {
        const {note_id} = r.request().postDataJSON();
        const {rows} = await db.query('select edu_dismiss_notification($1) as result', [note_id]);
        return r.fulfill({json:rows[0].result});
      }
      if (path === '/rest/v1/rpc/edu_person_card') {
        const {person_handle} = r.request().postDataJSON();
        const {rows} = await db.query('select edu_person_card($1) as result', [person_handle]);
        return r.fulfill({json:rows[0].result});
      }
      if (path === '/rest/v1/rpc/edu_admin_audit') {
        const {page_offset} = r.request().postDataJSON();
        const {rows} = await db.query('select edu_admin_audit($1) as result', [page_offset]);
        return r.fulfill({json:rows[0].result});
      }
      if (path === '/rest/v1/rpc/is_admin') return r.fulfill({ json: user === a });
      if (path === '/rest/v1/profiles')
        return r.fulfill({
          json: (
            await db.query('select first_name,last_name,class_num,class_range from profiles where id=$1', [
              user,
            ])
          ).rows,
        });
      if(path==='/rest/v1/rpc/edu_project_journal') return r.fulfill({json:{entries:[],defense:null,reviewer:false}});
      if(path==='/rest/v1/projects'){
        if(process.env.QA_ATLAS_CABINET === '1') return r.fulfill({json:[]});
        const rows=(await db.query('select * from projects where id=$1',[g])).rows;
        return r.fulfill({json:rows});
      }
      if(path==='/rest/v1/project_comments'){
        if(r.request().method()==='POST'){
          const {id,user_id,project_id,content}=r.request().postDataJSON();
          try {
            const result=await db.query('insert into project_comments(id,user_id,project_id,content) values($1,$2,$3,$4) returning *',[id,user_id,project_id,content]);
            if(!lostProject){lostProject=true;return r.abort('failed')}
            return r.fulfill({json:result.rows[0]});
          } catch(err){return r.fulfill({status:409,json:{code:err.code,message:'write failed'}})}
        }
        return r.fulfill({json:(await db.query('select * from project_comments where project_id=$1',[g])).rows});
      }
      if(path==='/rest/v1/project_members') return r.fulfill({json:(await db.query('select * from project_members where project_id=$1',[g])).rows});
      if(path==='/rest/v1/rpc/edu_roster') return r.fulfill({json:(await db.query('select * from edu_roster($1)',[g])).rows});
      if(path==='/rest/v1/rpc/edu_team_directory') return r.fulfill({json:(await db.query('select * from edu_team_directory($1)',[g])).rows});
      if (['/rest/v1/courses','/rest/v1/events'].includes(path)){
        const row=tables[path.split('/').pop()];
        if(r.request().method()==='PATCH'){
          assert.equal(url.searchParams.get('id'),'eq.1');
          assert.equal(url.searchParams.get('select'),'id');
          Object.assign(row,r.request().postDataJSON());
          return r.fulfill({json:{id:1}});
        }
        return r.fulfill({json:[row]});
      }
      if (path.startsWith('/rest/')) return r.fulfill({ json: [] });
      if (r.request().resourceType() !== 'document') return r.abort();
      return r.fulfill({
        contentType: 'text/html',
        body:
          '<meta charset="utf-8"><style>' +
          css +
          '</style><link rel="stylesheet" href="/bundle.css"><div id="root"></div><script>window.subject="' +
          user +
          '";window.project="' +
          g +
          '";if(location.pathname==="/reviews"||location.pathname==="/cabinet"||' + (process.env.QA_HEADER_ONLY === '1') + ')localStorage.setItem("sb-127-auth-token",JSON.stringify({access_token:"test",refresh_token:"test",expires_at:Math.floor(Date.now()/1000)+3600,user:{id:window.subject}}))</script><script src="/bundle.js"></script>',
      });
    });
    p.on('pageerror', (err) => console.log('Page error', err.stack));
    const go = async (uid, page) => {
      await p.goto('about:blank');
      user = uid;
      await set(uid);
      await p.goto('http://127.0.0.1:9191/' + page);
    };
    const click = async (t) => p.getByText(t, { exact: true }).filter({visible:true}).first().click();
    const shot = async (tag) => {
      await p.waitForTimeout(350);
      const w = p.viewportSize().width;
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), w);
      await p.screenshot({path:'.cache/qa/edu-'+tag+w+'.png'}); await sharp(await p.screenshot())
        .resize({ width: Math.min(w, 750) })
        .png()
        .toFile('.cache/db' + tag + w + '.png');
    };
    if (process.env.QA_HEADER_ONLY === '1') {
      await p.setViewportSize({width:1440,height:900});
      await go(a,'cabinet');
      await p.getByRole('button',{name:'Афиша',exact:true}).click();
      await p.locator('[data-header-origin="cabinet"]').waitFor();
      await p.reload();
      await p.locator('[data-header-origin="cabinet"]').waitFor();
      await p.getByRole('button',{name:'Карта',exact:true}).click();
      await p.locator('[data-header-origin="cabinet"]').waitFor();
      await p.getByRole('button',{name:'Югра.нефть',exact:false}).first().click();
      await p.waitForURL('http://127.0.0.1:9191/');
      await p.getByRole('navigation',{name:'Основные разделы'}).getByRole('link',{name:'Афиша',exact:true}).click();
      await p.locator('[data-header-origin="home"]').waitFor();
      await p.goBack();
      await p.goBack();
      await p.locator('[data-header-origin="cabinet"]').waitFor();
      await p.setViewportSize({width:390,height:844});
      await p.getByRole('button',{name:'Меню кабинета'}).click();
      await p.getByRole('button',{name:'Афиша',exact:true}).filter({visible:true}).click();
      await p.locator('[data-header-origin="cabinet"]').waitFor();
      console.log('Cabinet header kept after navigation, refresh and back; home header kept from home; mobile menu passed');
      return;
    }
    if (process.env.QA_YANDEX === '1') {
      for (const width of [1440,390]) {
        await p.setViewportSize({width,height:900});
        await go(a,'map');
        await p.locator('[data-map-provider=yandex] .atlas-yandex[data-ready=true]').waitFor();
        const markers=await p.evaluate(()=>window.qaYandex.markers);
        assert.equal(markers.length,9,JSON.stringify(markers));
        const coordinates=markers.find(marker=>marker.id==='samotlor')?.coordinates;
        assert.deepEqual(coordinates,[73.4167,61.1167]);
        assert.equal(await p.locator('.atlas-yandex-marker').count(),9);
        const bounds=await p.evaluate(()=>window.qaYandex.options.location.bounds);
        assert(bounds[0][0]<bounds[1][0]&&bounds[0][1]>bounds[1][1]);
        await p.getByRole('button',{name:'Приблизить',exact:true}).click();
        await p.getByRole('button',{name:'Отдалить',exact:true}).click();
        assert.deepEqual(await p.evaluate(()=>window.qaYandex.updates.map(entry=>entry.zoom)),[8,7]);
        const marker=p.getByRole('button',{name:'Самотлорское',exact:true});
        await marker.click();
        const details=p.getByRole('dialog',{name:'Самотлорское'});
        await details.waitFor();
        await p.keyboard.press('Escape');
        await details.waitFor({state:'hidden'});
        await p.waitForFunction(()=>document.activeElement?.classList.contains('atlas-yandex-marker'));
        await p.getByRole('complementary',{name:'Объекты атласа'}).getByRole('button',{name:/Самотлорское/}).click();
        await details.waitFor();
        await p.keyboard.press('Escape');
        assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
        await p.getByRole('link',{name:'На главную',exact:true}).click();
        await p.waitForFunction(()=>window.qaYandex?.destroyed === true);
      }
      yandexBlocked=true;
      await go(a,'map');
      await p.locator('[data-map-provider=osm]').waitFor();
      await p.getByRole('status').filter({hasText:'Подложка не загрузилась'}).waitFor();
      await p.getByRole('complementary',{name:'Объекты атласа'}).getByRole('button',{name:/Самотлорское/}).click();
      await p.getByRole('dialog',{name:'Самотлорское'}).waitFor();
      console.log('Mock Yandex Maps JS 3: ready state, coordinate order, zoom, marker and catalogue, responsive layout, teardown and OSM fallback passed');
      return;
    }
    if (process.env.QA_ATLAS_CABINET === '1') {
      for (const width of [1440,390]) {
        await p.setViewportSize({width,height:900});
        await go(a,'map');
        await p.getByRole('heading',{name:'Месторождения Югры'}).waitFor();
        const iframe = p.locator('[data-map-provider=yandex-widget] iframe');
        await iframe.scrollIntoViewIfNeeded();
        await p.frameLocator('.atlas-map iframe').getByText('Локальная заглушка виджета').waitFor();
        await p.getByRole('button',{name:'Метки атласа',exact:true}).click();
        const provider = p.locator('[data-map-provider=osm]');
        await provider.waitFor();
        const directLink = await p.getByRole('link',{name:'Открыть Югру в Яндекс Картах'}).getAttribute('href');
        assert.equal(new URL(directLink).searchParams.get('ll'),'70.4,61.5');
        const band=await p.locator('.atlas-mast').boundingBox();
        assert(band && Math.abs(band.width-width)<2);
        await shot('atlas');
        await p.locator('.atlas-caption').evaluate(el=>el.scrollIntoView());
        await shot('atlas-explore');
        await p.getByRole('link',{name:'Открыть карту'}).click();
        await p.getByRole('status').filter({hasText:'Подложка не загрузилась'}).waitFor();
        const object=p.getByRole('complementary',{name:'Объекты атласа'}).getByRole('button',{name:/Самотлорское/});
        await object.click();
        const details=p.getByRole('dialog',{name:'Самотлорское'});
        await details.waitFor();
        const locationLink = await details.getByRole('link',{name:'Открыть объект в Яндекс Картах'}).getAttribute('href');
        assert.equal(new URL(locationLink).searchParams.get('ll'),'73.4167,61.1167');
        assert.equal(new URL(locationLink).searchParams.get('text'),'61.1167,73.4167');
        await p.keyboard.press('Escape');
        await details.waitFor({state:'hidden'});
        await p.waitForFunction(()=>document.activeElement?.classList.contains("atlas-location"));
        await p.getByRole('button',{name:'Самотлорское',exact:true}).click();
        await p.getByRole('button',{name:'Подробнее',exact:true}).click();
        await details.waitFor();
        await details.getByRole('button',{name:'Закрыть'}).click();
        await details.waitFor({state:'hidden'});
        await go(a,'cabinet');
        const chats=p.getByRole('region',{name:'Чаты',exact:true});
        const notices=p.getByRole('region',{name:'Уведомления',exact:true});
        await chats.getByText('Учебный диалог 0').waitFor();
        await notices.getByText('Учебное уведомление').waitFor();
        assert.equal(await chats.locator('li').count(),3);
        assert.equal(await chats.getByText('Учебный диалог 0').locator('..').locator('..').getAttribute('href'),'/chats?room=teaching-0');
        await p.locator('.study-inbox-card').first().scrollIntoViewIfNeeded();
        await shot('cabinet-inbox');
        await notices.getByText('Учебное уведомление').click();
        await p.waitForURL('**/courses');
        await p.goBack();
        await chats.getByText('Учебный диалог 0').click();
        await p.waitForURL('**/chats?room=teaching-0');
      }
      await go(a,'map');
      await p.locator('[data-map-provider=yandex-widget] iframe').waitFor();
      await p.locator('.atlas-map iframe').scrollIntoViewIfNeeded();
      await p.frameLocator('.atlas-map iframe').getByText('Локальная заглушка виджета').waitFor();
      await p.getByRole('button',{name:'Метки атласа',exact:true}).click();
      await p.locator('[data-map-provider=osm]').waitFor();
      await p.getByRole('button',{name:'Яндекс Карты',exact:true}).click();
      await p.locator('[data-map-provider=yandex-widget] iframe').waitFor();
      for (const width of [1440,390]) {
        await p.setViewportSize({width,height:900});
        for (const path of ['events','books','courses']) {
          await go(a,path);
          await p.getByRole('heading',{level:1}).waitFor();
          assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
          const scrollbar=await p.evaluate(()=>getComputedStyle(document.documentElement,'::-webkit-scrollbar-thumb').backgroundColor);
          assert.doesNotMatch(scrollbar,/255,\s*(?:215|192),\s*0/);
        }
      }
      cabinetEmpty=true;
      cabinetInboxError=true;
      await go(a,'cabinet');
      await p.getByText(/Переписок пока нет/).waitFor();
      const notices=p.getByRole('region',{name:'Уведомления',exact:true});
      await notices.getByText(/Не удалось загрузить/).waitFor();
      cabinetInboxError=false;
      await notices.getByRole('button',{name:'Повторить'}).click();
      await notices.getByText(/Уведомлений пока нет/).waitFor();
      console.log('Atlas and cabinet inbox browser checks passed at 1440 and 390 (synthetic data and unavailable tiles)');
      return;
    }
    if (process.env.QA_EDITORIAL_ONLY === '1') {
      for (const width of [1920,1366,390]) {
        await p.setViewportSize({width,height:900});
        for (const page of ['courses','books','events','map','glossary','articles']) {
          await go(a,page);
          const hero=p.locator('.edu-full-band').first();
          await hero.waitFor();
          const bounds=await hero.boundingBox();
          assert(bounds && Math.abs(bounds.width - width)<2 && Math.abs(bounds.x)<2, page+' hero at '+width+': '+JSON.stringify(bounds));
          const extent=await p.evaluate(()=>document.documentElement.scrollWidth);
          assert(extent <= width+1, page+' scroll width '+extent+' > '+width);
          if(page==='courses') {
            assert(/flex/.test(await hero.getByRole('link',{name:'Начать обучение'}).evaluate(el=>getComputedStyle(el).display)));
            await shot('course-wide');
          }
        }
      }
      await go(a,'courses');
      await p.goto('http://127.0.0.1:9191/career-test');
      await p.evaluate(()=>history.replaceState({...history.state,idx:1},''));
      await p.getByRole('button',{name:'Выйти из теста',exact:true}).click();
      await p.waitForURL('**/courses');
      console.log('Six full-width page headers at 1920, 1366 and 390; career exit returns to previous page');
      return;
    }
    for (let [uid, name] of [
      [a, 'qa_1'],
      [b, 'qa_2'],
    ]) {
      await p.setViewportSize(uid === a ? { width: 1440, height: 900 } : { width: 375, height: 850 });
      await go(uid, 'profile');
      await p.getByRole('button', {name:'Редактировать профиль', exact:true}).click();
      const inputs = p.locator('dialog input');
      await inputs.first().fill(name);
      const username = p.getByRole('textbox', {name:'Юзернейм', exact:true});
      const prefix = p.locator('.edu-handle-input > span').first();
      assert.equal(await prefix.textContent(), '@');
      const [prefixBox, fieldBox] = await Promise.all([prefix.boundingBox(), username.boundingBox()]);
      const fieldPadding = await username.evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
      assert(prefixBox && fieldBox && prefixBox.x >= fieldBox.x && prefixBox.x + prefixBox.width < fieldBox.x + fieldPadding);
      assert(Math.abs(prefixBox.y + prefixBox.height/2 - fieldBox.y - fieldBox.height/2) < 3);
      if (uid === b) {
        await username.fill('qa_1');
        await p.getByText('Занят', {exact:true}).waitFor();
        assert(await p.getByRole('button',{name:'Сохранить',exact:true}).isDisabled());
      }
      await username.fill('@' + name.toUpperCase());
      await p.getByText('Проверяем…', {exact:true}).waitFor();
      await p.getByText('Свободен', {exact:true}).waitFor();
      assert.equal(await username.inputValue(), name);
      await click('Сохранить');
      await p.locator('dialog').waitFor({ state: 'hidden' });
      await p.reload();
      await p.getByText('@' + name, { exact: true }).waitFor();
      await p.getByLabel('Настройки аккаунта').click();
      await p.getByLabel('Принимать запросы на общение', {exact:true}).check();
      await p.getByLabel('Принимать приглашения и запросы наставничества', {exact:true}).check();
      await click('Сохранить');
      await p.locator('dialog').waitFor({ state: 'hidden' });
    }
    console.log('profile persisted');
    await go(a,'people/qa_2');
    await p.getByText('Участник не открыл подробности профиля.').waitFor();
    const checkAdminUsername = async () => {
      await go(a, 'admin/users');
      const targetRow = p.locator('.admin-account__row').filter({hasText:'@qa_2'});
      await targetRow.getByRole('button', {name:'Изменить ник',exact:true}).click();
      const rename = p.getByRole('dialog', {name:'Изменение ника'});
      await rename.getByRole('textbox',{name:'Новый ник',exact:true}).fill('@qa_renamed');
      await rename.getByLabel('Причина').fill('Проверка смены ника');
      await rename.getByRole('button',{name:'Сохранить ник'}).click();
      await rename.waitFor({state:'hidden'});
      await p.locator('.admin-account__row').getByText(/^@qa_renamed(?:\s|$)/).waitFor();
      const {rows} = await db.query('select edu_admin_set_handle($1,$2,$3) as result', [b,'qa_renamed','Проверка актуального ника']);
      assert.equal(rows[0].result.handle,'qa_renamed');
      console.log('admin username dialog and rename OK');
    };
    if (process.env.QA_USERNAME_ONLY === '1') { await checkAdminUsername(); return; }
    const request = async () => {
      await p.getByPlaceholder('@username').filter({visible:true}).fill('@qa_2');
      await click('Найти');
      await p.getByText('Выбрать', { exact: false }).first().click();
      await click('Отправить запрос');
      await p.getByText(/Запрос отправлен/).waitFor();
    };
    await go(a, 'team');
    await click('Пригласить участника');
    await request();
    await go(b, 'notifications');
    await p.getByText(/Приглашение в проект Проверка команды/).waitFor();
    await shot('notes');
    await p.setViewportSize({width:1440,height:900});
    await shot('notes');
    await click('Прочитать всё');
    await p.getByText('Прочитать всё').waitFor({state:'hidden'});
    await p.reload();
    await p.getByText(/Приглашение в проект Проверка команды/).waitFor();
    assert.equal(await p.getByText('Прочитать всё').count(),0);
    await p.locator('a.notice').first().click();
    await p.waitForURL(/request=/);
    await p.setViewportSize({width:375,height:850});
    await click('Принять');
    await p.getByText(/Принято/).waitFor();
    console.log('project consent OK');
    await go(a, 'people');
    await p.getByLabel('Имя или @username').fill('@QA_2');
    await click('Найти');
    await p.getByRole('list', {name:'Результаты поиска'}).getByRole('button', {name:/@qa_2/i}).click();
    await click('Написать');
    await p.getByText('Отправить запрос').waitFor();
    await shot('people');
    assert(!(await p.locator('body').innerText()).includes(b));
    await go(a, 'chats');
    await click('Новый чат');
    await request();
    await p.getByRole('link', {name:'Посмотреть запросы'}).click();
    await p.waitForURL('**/notifications');
    const outgoing = p.locator('.comms-request').filter({hasText:'Запрос на переписку'});
    await outgoing.getByText(/Кому @qa_2 · Ожидает ответа/).waitFor();
    assert.equal(await outgoing.getByRole('link',{name:'Открыть чат'}).count(), 0);
    await go(b, 'notifications');
    const incoming = p.locator('.comms-request').filter({hasText:'Запрос на переписку'});
    await incoming.getByText(/От @qa_1 · Ожидает ответа/).waitFor();
    assert.equal(await incoming.getByRole('link',{name:'Открыть чат'}).count(), 0);
    await incoming.getByRole('button',{name:'Принять',exact:true}).click();
    await incoming.getByRole('link',{name:'Открыть чат',exact:true}).waitFor();
    await p.reload();
    await incoming.getByRole('link',{name:'Открыть чат',exact:true}).click();
    await p.waitForURL(/\/chats\?room=/);
    await p.getByPlaceholder('Напишите сообщение…').waitFor();
    const acceptedChat = new URL(p.url()).searchParams.get('room');
    assert(acceptedChat);
    await go(a, 'notifications');
    await p.getByRole('link',{name:/Запрос на переписку принят/}).click();
    await p.waitForURL(/\/chats\?room=/);
    assert.equal(new URL(p.url()).searchParams.get('room'), acceptedChat);
    await p.getByPlaceholder('Напишите сообщение…').fill('QA 01');
    await p.getByLabel('Отправить').click();
    await p.getByText(/Сервер не ответил|Сервер не выполнил запрос/).waitFor();
    assert.equal(await p.getByPlaceholder('Напишите сообщение…').inputValue(), 'QA 01');
    await p.getByLabel('Отправить').click();
    await p.waitForTimeout(400);
    await p.locator('article').getByText('QA 01').waitFor();
    assert.equal(await p.locator('article').getByText('QA 01', { exact: true }).count(), 1);
    await p.reload();
    await p.locator('article').getByText('QA 01').waitFor();
    await shot('chat');
    await p.setViewportSize({ width: 1440, height: 860 });
    await shot('chat');
    await p.locator('.conversation h2 a').click();
    await p.getByText('@qa_2',{exact:true}).first().waitFor();
    await go(b, 'chats');
    await p.locator('button.room').first().click();
    await p.locator('article').getByText('QA 01').waitFor();
    await click('Ответить');
    await p.getByPlaceholder('Напишите сообщение…').fill('QA 02');
    await p.getByLabel('Отправить').click();
    await p.locator('article').getByText('QA 02').waitFor();
    await p.getByRole('button',{name:'Поиск в переписке'}).click();
    await p.getByRole('searchbox',{name:'Поиск по загруженным сообщениям'}).fill('QA 02');
    assert.equal(await p.locator('.posts article').count(),1);
    await p.getByRole('button',{name:'Поиск в переписке'}).click();
    await p.getByRole('button',{name:'Нравится: 0'}).first().click();
    await p.getByRole('button',{name:'Нравится: 1',pressed:true}).first().waitFor();
    await p.locator('article.mine').getByRole('button',{name:'Изменить',exact:true}).click();
    await p.getByPlaceholder('Напишите сообщение…').fill('QA 03');
    await p.getByLabel('Отправить',{exact:true}).click();
    await p.locator('article.mine').getByText('QA 03',{exact:true}).waitFor();
    await shot('reply');
    await p.setViewportSize({width:360,height:800}); await shot('reply');
    p.once('dialog',dialog=>dialog.accept());
    await p.locator('article.mine').getByRole('button',{name:'Удалить',exact:true}).click();
    await p.locator('article.mine').getByText('QA 03',{exact:true}).waitFor({state:'hidden'});
    console.log('DM history, reply, search, reaction, edit, remove OK');
    await p.setViewportSize({ width: 375, height: 850 });
    await go(a, 'chats');
    await click('Группа');
    await p.locator('textarea[name=title]').fill('QA');
    await click('Создать');
    await p.getByRole('button',{name:'О диалоге'}).click();
    await request();
    await go(b, 'notifications');
    await click('Принять');
    await p.getByText(/Ожидает ответа/).waitFor({ state: 'hidden' });
    await go(a, 'chats');
    await p.locator('button.room').filter({ hasText: 'Группа' }).click();
    await p.getByRole('button',{name:'О диалоге'}).click(); await p.locator('dialog[open]').getByText('Участники · 2').click();
    await p.locator('dialog[open]').getByText('Сделать модератором').click();
    await p.locator('dialog[open]').getByText('Снять права').waitFor();
    await shot('team');
    await db.exec("reset role;update edu.people set verified='Наставник' where uid='" + b + "'");
    await go(a, 'mentors');
    await request();
    await go(b, 'notifications');
    await click('Принять');
    await p.getByText(/Ожидает ответа/).waitFor({ state: 'hidden' });
    await go(a, 'mentors');
    await p.locator('a.line').first().click();
    await p.getByPlaceholder('Напишите сообщение…').fill('QA 03');
    await p.getByLabel('Отправить').click();
    await p.locator('article').getByText('QA 03').waitFor();
    await go(b, 'mentors');
    await p.locator('a.line').first().click();
    await click('Запросить доработку');
    await p.getByText('Нужна доработка').waitFor();
    console.log('group, moderator, mentor review OK');
    await p.setViewportSize({ width: 1440, height: 860 });
    await go(a, 'admin/users');
    await p.getByRole('button',{name:'Заблокировать',exact:true}).first().waitFor();
    await shot('admin');
    await click('Заблокировать');
    await click('Отмена');
    await p.setViewportSize({ width: 375, height: 850 });
    await shot('admin');
    for (const path of ['events', 'courses']) {
      await p.locator('a[href="/admin/' + path + '"]').click();
      await p.locator('tbody').waitFor();
      await shot(path);
      await p.setViewportSize({width:1440,height:900});
      await shot(path);
      await p.setViewportSize({width:375,height:850});
      await p.getByTitle('Редактировать').first().click();
      await p.locator('.admin-panel input').first().fill('Изменено '+path);
      await click('Сохранить');
      await p.getByText('Изменено '+path,{exact:true}).waitFor();
      await p.reload();
      await p.getByText('Изменено '+path,{exact:true}).waitFor();
      assert.equal(tables.events.status,'completed');
      assert.equal(tables.events.recording_url,'https://example.org/video');
      assert.equal(tables.events.start_time,'2026-12-13T07:00:35Z');
    }
    for(const page of ['courses','events']){
      await go(c,page);
      await p.getByText('Изменено '+page,{exact:true}).first().waitFor();
      await p.reload();
      await p.getByText('Изменено '+page,{exact:true}).first().waitFor();
    }
    console.log('Catalog and events visible after reload on non-admin route OK');
    await go(a,'projects/'+g);
    await p.getByText('Проверка команды',{exact:true}).first().waitFor();
    for(const width of [375,1440]){
      await p.setViewportSize({width,height:900});
      assert.equal(await p.getByText(/Invalid Date/).count(),0);
      await shot('project');
    }
    await p.locator('.open-chat').click();
    const discussion=p.url();
    const message=p.getByPlaceholder('Напишите сообщение…');
    await message.fill('Проверка обсуждения');
    await p.getByLabel('Отправить',{exact:true}).click();
    await p.getByText(/Отправка не подтверждена/).waitFor();
    assert.equal(await message.inputValue(),'Проверка обсуждения');
    await p.getByLabel('Отправить',{exact:true}).click();
    await p.getByText('Проверка обсуждения',{exact:true}).waitFor();
    await go(b,'chats');
    await p.locator('a.room').filter({hasText:'Проверка команды'}).click();
    assert.equal(p.url(),discussion);
    await p.reload();
    await p.getByText('Проверка обсуждения',{exact:true}).waitFor();
    assert.equal((await db.query('select count(*)::int as n from project_comments')).rows[0].n,1);
    console.log('Project chat retry and shared history OK');
    await go(b,'reviews');
    await p.getByLabel('Ваш отзыв').fill('Проверочный отзыв об уроке');
    await p.getByLabel('Показать мой @ник и ссылку на профиль').check();
    await click('Опубликовать');
    await p.locator('article').getByText('Проверочный отзыв об уроке').waitFor();
    await go(c,'reviews');
    await p.locator('article').getByRole('link',{name:'@qa_2',exact:true}).click();
    await p.waitForURL('**/people/qa_2');
    await p.getByText('Участник не открыл подробности профиля.').waitFor();
    await go(a,'admin/reviews');
    await click('Скрыть отзыв');
    await p.getByLabel('Причина скрытия').fill('Проверка журнала');
    await click('Подтвердить');
    await p.getByText('Проверочный отзыв об уроке').waitFor();
    await p.locator('article').filter({hasText:'Проверочный отзыв об уроке'}).getByRole('button',{name:'Восстановить отзыв'}).waitFor();
    await go(c,'reviews');
    await p.getByText('Отзывов пока нет.').waitFor();
    console.log('Review report, hide and reload OK');
    await go(c, 'admin/users');
    await p.getByText('Доступ администратора не подтверждён').waitFor();
    console.log('admin gate and cancel OK');
    await checkAdminUsername();
    await go(a,'admin/audit');
    await p.getByText('Смена юзернейма',{exact:true}).first().waitFor();
    await go(a,'notifications');
    const dismiss = p.getByRole('button',{name:'Убрать уведомление',exact:true}).first();
    await dismiss.waitFor();
    const beforeDismiss = await p.getByRole('button',{name:'Убрать уведомление',exact:true}).count();
    await dismiss.click();
    await p.waitForFunction(n => document.querySelectorAll('.comms-notice-dismiss').length === n, beforeDismiss-1);
    console.log('audit UI and notification dismissal OK');
  } finally {
    await browser.close();
    await db.close();
  }
})().catch((e) => {
  console.log(process.env.QA_YANDEX === "1" ? e.stack : e.message.slice(0, 400));
  process.exit(1);
});


