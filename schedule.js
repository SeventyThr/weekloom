/* 时间以“从周一 00:00 起经过的半小时格数”存储。 */
(function(root){
"use strict";
const DAY=48, WEEK=7*DAY, REST_SLOTS=14, VISUAL_DAY=DAY-REST_SLOTS+1, DAYS=["周一","周二","周三","周四","周五","周六","周日"];
const COLORS=["blue","green","orange","purple","pink","teal"];
const mod=(n,m)=>((n%m)+m)%m;
const pad=n=>String(n).padStart(2,"0");
const time=s=>pad(Math.floor(s/2))+":"+(s%2?"30":"00");
const label=s=>DAYS[Math.floor(mod(s,WEEK)/DAY)]+" "+time(mod(s,DAY));
function beijingDate(date=new Date()){
  const d=new Date(+date+8*60*60000);
  return {year:d.getUTCFullYear(),month:d.getUTCMonth()+1,dayOfMonth:d.getUTCDate(),weekday:(d.getUTCDay()+6)%7,
    hour:d.getUTCHours(),minute:d.getUTCMinutes(),second:d.getUTCSeconds()};
}
function dateKey(date){const d=beijingDate(date);return d.year+"-"+pad(d.month)+"-"+pad(d.dayOfMonth);}
function dateFromKey(key){const [year,month,day]=key.split("-").map(Number);return new Date(Date.UTC(year,month-1,day,4));}
function addDays(key,count){const d=dateFromKey(key);d.setUTCDate(d.getUTCDate()+count);return d.getUTCFullYear()+"-"+pad(d.getUTCMonth()+1)+"-"+pad(d.getUTCDate());}
function weekStartKey(key){const d=dateFromKey(key);d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.getUTCFullYear()+"-"+pad(d.getUTCMonth()+1)+"-"+pad(d.getUTCDate());}
function live(date=new Date()){
  const d=beijingDate(date),minute=d.hour*60+d.minute;
  return {day:d.weekday,minute,slot:d.weekday*DAY+minute/30,clock:pad(d.hour)+":"+pad(d.minute),dateKey:dateKey(date),weekday:d.weekday};
}
function visualPosition(slot){return slot<=REST_SLOTS?slot/REST_SLOTS:1+slot-REST_SLOTS;}
function slotAtVisual(position){return position<=1?position*REST_SLOTS:REST_SLOTS+position-1;}
function visualRange(start,end){
  if(start<REST_SLOTS&&end<=REST_SLOTS)return {start:0,end:1,compressed:true};
  return {start:visualPosition(start),end:visualPosition(end),compressed:false};
}
function fromForm(day,start,end,overnight){
  const dayOffset=Number.isInteger(overnight)?overnight:(overnight?1:0);
  const length=end-start+dayOffset*DAY;
    if(!Number.isInteger(day)||day<0||day>6||!Number.isInteger(start)||start<0||start>=DAY||
        !Number.isInteger(end)||end<0||end>=DAY||!Number.isInteger(dayOffset)||dayOffset<0||dayOffset>7||length<1||length>=WEEK)
    throw new Error("事项须至少 30 分钟且少于一周；结束日最多为开始日之后 6 天。");
  return {start:day*DAY+start,length,days:[day]};
}
function split(s){
  if(Array.isArray(s.days)){
    const pieces=[];
    for(const occurrenceDay of s.days){
      let cursor=occurrenceDay*DAY+s.start%DAY,remaining=s.length,first=true;
      while(remaining>0){
        const day=Math.floor(mod(cursor,WEEK)/DAY),a=mod(cursor,DAY),length=Math.min(remaining,DAY-a);
        pieces.push({day,a,b:a+length,first,last:length===remaining,occurrenceDay});
        cursor=mod(cursor+length,WEEK);remaining-=length;first=false;
      }
    }
    return pieces;
  }
  let cursor=mod(s.start,WEEK), remaining=s.length;
  const pieces=[];
  while(remaining>0){
    const day=Math.floor(cursor/DAY),a=cursor%DAY,length=Math.min(remaining,DAY-a);
    pieces.push({day,a,b:a+length,first:pieces.length===0,last:length===remaining});
    cursor=mod(cursor+length,WEEK);remaining-=length;
  }
  return pieces;
}
// 在具体日期让出临时事项占用的区间；只生成视图片段，不修改每周模板。
function subtractPieces(piece,blocked){
  let ranges=[[piece.a,piece.b]];
  for(const item of blocked){
    const end=item.start+item.length;
    ranges=ranges.flatMap(([a,b])=>{
      if(end<=a||item.start>=b)return [[a,b]];
      return [...(a<item.start?[[a,item.start]]:[]),...(end<b?[[end,b]]:[])];
    });
  }
  const overridden=ranges.length!==1||ranges[0][0]!==piece.a||ranges[0][1]!==piece.b;
  return ranges.map(([a,b])=>({...piece,a,b,first:piece.first&&a===piece.a,last:piece.last&&b===piece.b,
    overridden,cutStart:a>piece.a,cutEnd:b<piece.b}));
}
function agendaForDate(tasks,oneOffs,key){
  const day=(dateFromKey(key).getUTCDay()+6)%7,events=oneOffs.filter(item=>item.dateKey===key),result=[];
  const previous=addDays(key,-1),resumesAtMidnight=oneOffs.some(item=>item.dateKey===previous&&item.start+item.length===DAY);
  forEachSegment(tasks,(task,segment)=>{
    for(const piece of split(segment)){
      if(piece.day!==day)continue;
      for(const visible of subtractPieces(piece,events)){
        if(resumesAtMidnight&&!piece.first&&visible.a===0)visible.cutStart=true;
        result.push({task,segment,piece:visible});
      }
    }
  });
  for(const event of events){
    const segment={id:event.id,start:day*DAY+event.start,length:event.length,days:[day],remind:event.remind};
    result.push({task:event,segment,piece:{day,a:event.start,b:event.start+event.length,first:true,last:true,occurrenceDay:day},oneOff:event});
  }
  return result.sort((a,b)=>a.piece.a-b.piece.a||a.piece.b-b.piece.b);
}
function forEachSegment(tasks, fn){for(const task of tasks)for(const seg of task.segments)fn(task,seg);}
function current(tasks,slot){
  const active=[],next=[];
  let soon=Infinity;
  forEachSegment(tasks,(task,s)=>{
    const starts=Array.isArray(s.days)?s.days.map(day=>day*DAY+s.start%DAY):[s.start];
    for(const start of starts){
      const elapsed=mod(slot-start,WEEK);
      if(elapsed<s.length){active.push({task,seg:s,occurrenceStart:start});continue;}
      const wait=mod(start-slot,WEEK);
      if(wait<soon){soon=wait;next.length=0;}
      if(wait===soon)next.push({task,seg:s,occurrenceStart:start});
    }
  });
  return {active,next};
}
function layout(list){
  list.sort((a,b)=>a.a-b.a||b.b-a.b);
  let ends=[], group=[],end=-1;
  const finish=()=>{group.forEach(p=>p.lanes=ends.length);group=[];ends=[];end=-1;};
  for(const p of list){
    if(p.a>=end)finish();
    let lane=ends.findIndex(e=>e<=p.a);
    if(lane<0)lane=ends.length;
    ends[lane]=p.b; p.lane=lane; group.push(p);end=Math.max(end,p.b);
  }
  finish();
  return list;
}
function shifted(s,edge,delta,weekdayDelta=undefined){
  if(Array.isArray(s.days)){
    const days=[...s.days].sort((a,b)=>a-b), local=s.start%DAY;
    if(edge==="dayStart"||edge==="dayEnd"){
      const first=days[0],last=days[days.length-1];
      const target=clampDay((edge==="dayStart"?first:last)+delta);
      const nextDays=Array.from({length:Math.max(1,(edge==="dayStart"?last-target:target-first)+1)},(_,i)=>(edge==="dayStart"?target:first)+i);
      return {...s,start:nextDays[0]*DAY+local,days:nextDays};
    }
    if(edge==="start"){
      const visibleLength=Math.min(s.length,DAY-local),change=Math.max(-local,Math.min(visibleLength-1,delta));
      return {...s,start:days[0]*DAY+local+change,length:visibleLength-change};
    }
    if(edge==="end")return {...s,length:Math.max(1,Math.min(DAY-local,s.length+delta))};
    const dayDelta=weekdayDelta??Math.trunc(delta/DAY), timeDelta=weekdayDelta===undefined?delta-dayDelta*DAY:delta;
    const nextDays=days.map(day=>clampDay(day+dayDelta));
    const unique=[...new Set(nextDays)].sort((a,b)=>a-b);
    const timeChange=Math.max(-local,Math.min(DAY-local-1,timeDelta)),newLocal=local+timeChange;
    return {...s,start:unique[0]*DAY+newLocal,length:Math.min(s.length,DAY-newLocal),days:unique};
  }
  if(edge==="start"){const d=Math.min(s.length-1,Math.max(s.length-(WEEK-1),delta));return{start:mod(s.start+d,WEEK),length:s.length-d};}
  if(edge==="end")return {start:s.start,length:Math.max(1,Math.min(WEEK-1,s.length+delta))};
  if(edge==="dayStart"){
    const change=delta*DAY, bounded=Math.min(s.length-1,Math.max(s.length-(WEEK-1),change));
    return {start:mod(s.start+bounded,WEEK),length:s.length-bounded};
  }
  if(edge==="dayEnd")return {start:s.start,length:Math.max(1,Math.min(WEEK-1,s.length+delta*DAY))};
  return {start:mod(s.start+delta,WEEK),length:s.length};
}
// 快捷按钮只移动一个端点，保留已有的跨午夜时长。
function adjustBoundary(s,edge,delta){
  const local=mod(s.start,DAY),end=local+s.length;
  if(!["start","end"].includes(edge)||![-1,1].includes(delta))return null;
  const nextStart=edge==="start"?local+delta:local;
  const nextEnd=edge==="end"?end+delta:end;
  if(nextStart<0||nextStart>=DAY||nextEnd-nextStart<1||nextEnd-nextStart>=WEEK||nextEnd>Math.ceil(end/DAY)*DAY)return null;
  return {...s,start:s.start+nextStart-local,length:nextEnd-nextStart};
}
function ranges(s){
  if(Array.isArray(s.days)){
    const result=[];
    for(const day of s.days){
      const start=day*DAY+s.start%DAY,end=start+s.length;
      if(end<=WEEK)result.push([start,end]);else result.push([start,WEEK],[0,end-WEEK]);
    }
    return result;
  }
  const start=mod(s.start,WEEK),end=start+s.length;
  return end<=WEEK?[[start,end]]:[[start,WEEK],[0,end-WEEK]];
}
function overlaps(tasks,candidate,ignoreId=null){
  const target=ranges(candidate);
  if(target.some(([a,b],i)=>target.slice(i+1).some(([c,d])=>a<d&&c<b)))return true;
  let found=false;
  forEachSegment(tasks,(_task,segment)=>{
    if(segment.id===ignoreId)return;
    const other=ranges(segment);
    if(target.some(([a,b])=>other.some(([c,d])=>a<d&&c<b)))found=true;
  });
  return found;
}
function hasOverlaps(tasks){
  const all=[];
  forEachSegment(tasks,(_task,segment)=>{
    const segmentRanges=ranges(segment);
    if(segmentRanges.some(([a,b],i)=>segmentRanges.slice(i+1).some(([c,d])=>a<d&&c<b)))return all.push({id:segment.id,ranges:[[0,WEEK]],internal:true});
    all.push({id:segment.id,ranges:segmentRanges});
  });
  if(all.some(item=>item.internal))return true;
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++)
    if(all[i].ranges.some(([a,b])=>all[j].ranges.some(([c,d])=>a<d&&c<b)))return true;
  return false;
}
function validate(data){
  const fail=()=>{throw new Error("该文件不是有效的周计划 JSON，现有计划未修改。");};
  if(!data||![1,2].includes(data.version)||data.timezone!=="Asia/Shanghai"||!Array.isArray(data.tasks)||data.tasks.length>500)fail();
  const ids=new Set();
  const id=x=>{if(typeof x!=="string"||!x||x.length>100||ids.has(x))fail(); ids.add(x); return x;};
  let total=0;
  return data.tasks.map(t=>{
    if(!t||typeof t.title!=="string"||!t.title.trim()||t.title.length>100||!COLORS.includes(t.color)||!Array.isArray(t.segments)||!t.segments.length)fail();
    total+=t.segments.length;if(total>1500)fail();
    const title=t.title.trim();
    return {id:id(t.id),title,color:t.color,remind:t.remind===true,...(typeof t.category==="string"?{category:t.category}:{}),...(typeof t.groupId==="string"?{groupId:t.groupId}:{}),segments:t.segments.map(s=>{
      if(!s||!Number.isInteger(s.start)||s.start<0||s.start>=WEEK||!Number.isInteger(s.length)||s.length<1||s.length>=WEEK)fail();
      if(s.days!==undefined&&(!Array.isArray(s.days)||!s.days.length||s.days.some(day=>!Number.isInteger(day)||day<0||day>6)||new Set(s.days).size!==s.days.length))fail();
      if(s.days!==undefined&&Math.floor(s.start/DAY)!==Math.min(...s.days))fail();
      return {id:id(s.id),start:s.start,length:s.length,...(s.days===undefined?{}:{days:[...s.days].sort((a,b)=>a-b)}),...(typeof s.remind==="boolean"?{remind:s.remind}:{})};
    })};
  });
}
function clampDay(day){return Math.max(0,Math.min(6,day));}
const api={DAY,WEEK,REST_SLOTS,VISUAL_DAY,DAYS,COLORS,mod,time,label,live,visualPosition,slotAtVisual,visualRange,beijingDate,dateKey,addDays,weekStartKey,fromForm,split,subtractPieces,agendaForDate,forEachSegment,current,layout,shifted,adjustBoundary,ranges,overlaps,hasOverlaps,validate};
if(typeof module==="object"&&module.exports)module.exports=api;else root.Schedule=api;
})(globalThis);
