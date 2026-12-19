const assert=require('node:assert/strict')
const fs=require('node:fs')
const {transformSync}=require('esbuild')
const actor=crypto.randomUUID(),target=crypto.randomUUID(),other=crypto.randomUUID()
const origin='http://127.0.0.1:3011'
const env={EDU_ORIGIN:origin,EDU_ADMIN_IDS:actor+','+other}
let handler,admin=true
const events=[]
const fixture={
 auth:{getUser:async()=>({data:{user:{id:actor}}}),admin:{updateUserById:async(id,args)=>{
 assert.equal(id,target);events.push(args.ban_duration);return {error:null}
 }}},
 rpc:async(name,args)=>{
 if(name==='is_admin')return {data:admin}
 assert.equal(name,'edu_moderation_log')
 assert.equal(args.actor_id,actor)
 events.push(args.event_name)
 return {data:true}
 }
}
const source=fs.readFileSync('supabase/functions/moderate/index.ts','utf8').replace(/^import .*$/m,'')
new Function('Deno','createClient',transformSync(source,{loader:'ts'}).code)(
 {env:{get:key=>env[key]},serve:fn=>{handler=fn}},()=>fixture)
const request=async(method,body,authorization='Bearer test')=>(await handler(new Request(origin+'/functions/v1/moderate',{
 method,headers:{origin,authorization},body:JSON.stringify(body)
}))).status
;(async()=>{
 const body={target,ban:true,reason:'Тестовый сценарий'}
 assert.equal(await request('OPTIONS'),200)
 assert.equal(await request('GET'),405)
 assert.equal(await request('POST',body,''),401)
 admin=false
 assert.equal(await request('POST',body),403)
 admin=true
 assert.equal(await request('POST',{...body,target:other}),400)
 assert.equal(await request('POST',{...body,target:actor}),400)
 assert.equal(await request('POST',{...body,reason:''}),400)
 assert.deepEqual(events,[])
 assert.equal(await request('POST',body),200)
 assert.equal(await request('POST',{...body,ban:false}),200)
 assert.deepEqual(events,['ban_requested','24h','banned','unban_requested','none','unbanned'])
 console.log('Local handler: preflight, authentication, role, protected accounts, audit order OK')
})()
