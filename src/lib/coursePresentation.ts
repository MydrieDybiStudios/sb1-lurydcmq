import {directions} from '../data/directionsData';
import type {Course} from '../types/course';

const artwork:Record<string,string>={
  'reading-geological-section':'Как читать геологический разрез',
  'geological-sketch':'Полевой геологический блокнот',
  'oil-field-metrics':'Как читать показатели добычи',
  'water-monitoring-basics':'Как читать данные о воде',
  'reclamation-monitoring':'Как наблюдать за восстановлением участка',
  'industrial-data-dashboard':'Данные и дашборды в нефтегазе',
};
const temporaryCovers:Readonly<Record<string,string>>={
  'pore-space-basics':'/images/simulators/geology.webp',
  'terrain-map-reading':'/images/rig-1751.webp',
  'soil-sample-record':'/images/dawn.webp',
  'density-in-practice':'/images/courses/water.jpg',
  'electric-energy-reading':'/images/simulators/management.webp',
};
const directionTiles:Record<string,readonly number[]>={
  geology:[0,1],
  'oil-gas':[2],
  chemistry:[3],
  energy:[2,5],
  it:[5],
  ecology:[3,4],
};
const photoFallback:Record<string,string>={
  geology:'/images/rig-960.webp',
  'oil-gas':'/images/pump.webp',
  chemistry:'/images/dawn.webp',
  energy:'/images/pump.webp',
  it:'/images/rig-960.webp',
  ecology:'/images/dawn.webp',
};
export const courseDirections=directions;
export const courseDirectionName=(direction:string)=>directions.find(d=>d.id===direction)?.name??'Общие программы';
export const coursePrimaryDirection=(course:Course)=>course.directions.find(d=>Object.prototype.hasOwnProperty.call(directionTiles,d))??'general';
export function courseCoverAsset(course:Course){
  const key=(course.key&&Object.prototype.hasOwnProperty.call(artwork,course.key)?course.key:
    Object.entries(artwork).find(([,title])=>title===course.title.trim())?.[0]);
  const direction=coursePrimaryDirection(course);
  const defaultCover=photoFallback[direction]??'/images/dawn.webp';
  const related=directionTiles[direction]??[2];
  const tile=key?Object.keys(artwork).indexOf(key):related[Math.abs(course.id)%related.length];
  const photos=['/images/courses/section.jpg','/images/courses/sketch.jpg','/images/pump.webp','/images/courses/water.jpg','/images/courses/forest.jpg','/images/courses/dashboard.jpg'];
  const temporary=course.key&&Object.prototype.hasOwnProperty.call(temporaryCovers,course.key)?temporaryCovers[course.key]:undefined;
  const source=temporary??(!key&&course.id>=1&&course.id<=14?('/images/courses/course-'+course.id+'.jpg'):photos[tile]);
  return {direction,defaultCover,tile,source,placeholder:Boolean(temporary)};
}
export function lessonCount(n:number){
  const tail=n%100;
  return `${n} ${tail>=11&&tail<=14?'уроков':n%10===1?'урок':n%10>=2&&n%10<=4?'урока':'уроков'}`;
}




