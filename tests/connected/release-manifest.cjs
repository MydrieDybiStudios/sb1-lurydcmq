const fs=require('node:fs'), crypto=require('node:crypto'), assert=require('node:assert/strict');
const manifest=JSON.parse(fs.readFileSync('supabase/release/manifest.json','utf8'));
const source = entry=>fs.readFileSync(entry.file);
const hash = data=>crypto.createHash('sha256').update(data).digest('hex');
function check(){
 const listed = new Set();
 for(const e of [...manifest.order,...manifest.artifacts]){
  assert(!listed.has(e.file),'duplicate artifact: '+e.file);
  listed.add(e.file);
  assert.equal(hash(source(e)), e.sha256, 'file changed; review and regenerate manifest: '+e.file);
 }
 const unexpected=fs.readdirSync('supabase/release').filter(name=>name.endsWith('.sql')&&!listed.has('supabase/release/'+name));
 assert.deepEqual(unexpected,[],'new/unclassified SQL files: update manifest deliberately');
 assert(!manifest.order.some(x=>/rollback|fixture|seed/.test(x.file)));
}
module.exports={manifest,source,check};
if(require.main===module){check();console.log('Release manifest SHA-256 and classification verified');}
