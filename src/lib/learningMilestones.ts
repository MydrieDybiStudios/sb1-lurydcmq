export const xpThresholds=[100,500,1000] as const;
export const courseBlocks=[
  {key:'start',title:'Первые пять',from:1,to:5},
  {key:'foundation',title:'Углубление',from:6,to:14},
  {key:'practice',title:'Практическая серия',from:15,to:25},
] as const;

export function achievementCourseId(key:string|null) {
  const match=key?.match(/^course_([1-9][0-9]*)$/);
  if(!match)return null;
  const id=Number(match[1]);
  return Number.isSafeInteger(id)?id:null;
}

export function learningMilestones(ids:readonly number[], earnedIds:ReadonlySet<number>, xp:number|null) {
  const ordered=[...new Set(ids)].filter(id=>Number.isSafeInteger(id)&&id>0).sort((a,b)=>a-b);
  return {
    xp:xpThresholds.map(goal=>({goal, earned:xp===null?null:xp>=goal})),
    blocks:courseBlocks.map(block=>{
      const courses=ordered.slice(block.from-1,block.to);
      const total=block.to-block.from+1;
      return {...block,total,done:courses.filter(id=>earnedIds.has(id)).length,available:courses.length===total};
    }),
  };
}
