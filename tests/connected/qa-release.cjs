const {spawnSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path');
const depDir=path.resolve('.cache/qa/node_modules');
const env={...process.env,NODE_PATH:[depDir,process.env.NODE_PATH].filter(Boolean).join(path.delimiter)};
for(const dep of ['@electric-sql/pglite','playwright-core']){
 try{require.resolve(dep,{paths:[process.cwd(),depDir]});}catch{
  throw new Error('QA dependency missing: '+dep+'. See supabase/release/RUNBOOK.md. No installation was attempted.');
 }
}
// Explicit order avoids accidentally running future or destructive scripts by glob.
const tests=['release-manifest','release','release-package','readiness','policies','handles','reviews','project-lifecycle','moderate','mentor-admin-dashboard','defense-queue','project-cover','assessment','admin-role-delegation','event-registration','xp-levels','project-consents','competitions','project-team-contributions','competitions-integration','competition-jury','contest-office','catalog-20-courses','jury-applications','mentor-affiliation'];
if(process.argv.includes('--browser'))tests.push('browser','mentor-browser','defense-browser','project-cover-browser','notice-navigation','contest-browser','project-team-browser','course-covers-browser');
for(const test of tests){
 const entry=path.join('tests','connected',test+'.cjs');
 if(!fs.existsSync(entry))throw new Error('Missing QA entry '+entry);
 const result=spawnSync(process.execPath,[entry],{stdio:'inherit',env});
 if(result.error)throw result.error;
 if(result.status!==0)process.exit(result.status||1);
}
