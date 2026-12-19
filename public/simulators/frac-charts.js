// Each series uses its own labelled scale. Keep every measured point across the 30 minute run.
function plot(id, title, x, xMax, unit, series) {
  const container = document.getElementById(id);
  const sx = value => 46+value/xMax*328;
  const curves = series.map(s=>{
    const max=Math.max(1,Math.ceil(Math.max(...s.values)*1.08));
    const sy=value=>164-140*value/max;
    const d=s.values.map((value,i)=>(i?'L':'M')+sx(x[i]).toFixed(2)+' '+sy(value).toFixed(2)).join(' ');
    return {...s,max,sy,d};
  });
  let grid='';
  for(let i=0;i<=4;i++){
    const n=i/4, y=164-n*140, pos=sx(n*xMax);
    grid+='<path stroke="#44505a" stroke-width=".7" d="M46 '+y+'H374 M'+pos+' 24V164"/>';
    grid+='<text x="'+pos+'" y="183" text-anchor="middle">'+Number((n*xMax).toFixed(1))+'</text>';
    curves.forEach((s,j)=>{
      grid+='<text x="'+(j?381:39)+'" y="'+(y+4)+'" fill="'+s.color+'" text-anchor="'+(j?'start':'end')+'">'+Number((n*s.max).toFixed(1))+'</text>';
    });
  }
  container.innerHTML='<b>'+title+'</b><p>'+series.map(s=>'<span style="color:'+s.color+'">'+s.label+'</span>').join(' · ')+'</p>'+
    '<svg viewBox="0 0 430 205" fill="#c9d2dc" font-size="13" role="img" aria-label="'+title+'">'+grid+
    curves.map(s=>s.d?'<path d="'+s.d+'" stroke="'+s.color+'" stroke-width="2.4" fill="none"/>':'').join('')+
    '<text x="210" y="202" text-anchor="middle">'+unit+'</text><path stroke="#ffca65" stroke-dasharray="3 3" class="cursor"/></svg><output></output>';
  const svg=container.querySelector('svg');
  function show(fraction){
    if(!x.length) return;
    const i=x.reduce((best,value,index)=>Math.abs(value-fraction*xMax)<Math.abs(x[best]-fraction*xMax)?index:best,0);
    svg.querySelector('.cursor').setAttribute('d','M'+sx(x[i])+' 24V164');
    container.querySelector('output').textContent=[x[i].toFixed(1)+' '+unit.split(', ')[1],...series.map(s=>s.values[i].toFixed(2)+' '+s.label.split(', ')[1])].join(' · ');
  }
  const defaultPoint=id==="profilePlot"?0:1;
  container.onpointermove=e=>{
    const rect=svg.getBoundingClientRect();
    container.fraction=((e.clientX-rect.left)*430/rect.width-46)/328;
    show(container.fraction);
  };
  container.onpointerleave=()=>{container.fraction=undefined;show(defaultPoint)};
  container.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();
    container.fraction=Math.min(1,Math.max(0,(container.fraction??defaultPoint)+(e.key==='ArrowRight'?1:-1)/Math.max(1,x.length-1)));
    show(container.fraction);
  };
  show(container.fraction??defaultPoint);
}

