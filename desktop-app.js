"use strict";
const S = Schedule;
const $ = id => document.getElementById(id);
const storeKey = "half-hour-week-planner:v1";
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const make = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text !== undefined) node.textContent = text; return node; };
let noticeTimer=null;
let lastPlannerSize=null;
function dismissNotice(){
  clearTimeout(noticeTimer);noticeTimer=null;
  $("notice").hidden=true;$("noticeText").textContent="";
}
function notifyStatus(message,{duration=10000,tone="info"}={}){
  clearTimeout(noticeTimer);noticeTimer=null;
  $("noticeText").textContent=message;$("notice").dataset.tone=tone;$("notice").hidden=!message;
  if(message&&duration>0)noticeTimer=setTimeout(dismissNotice,duration);
}
$("dismissNotice").onclick=dismissNotice;
window.addEventListener("error", event => {
  const message = event.error?.message || event.message || "未知脚本错误";
  notifyStatus(`界面脚本错误：${message}`,{duration:0,tone:"error"});
  $("status").textContent = "时间读取失败，请把上方错误信息发给我。";
});
window.addEventListener("unhandledrejection", event => {
  notifyStatus(`应用操作失败：${event.reason?.message || event.reason || "未知错误"}`,{duration:0,tone:"error"});
});
const COMPONENTS=[
  {id:"sleep",category:"休息",title:"睡觉",color:"purple",duration:16,preferred:44},
  {id:"rest",category:"休息",title:"休息",color:"purple",duration:2,preferred:30},
  {id:"work",category:"工作学习",title:"工作",color:"blue",duration:2,preferred:18},
  {id:"study",category:"工作学习",title:"学习",color:"blue",duration:2,preferred:18},
  {id:"meeting",category:"工作学习",title:"会议",color:"blue",duration:2,preferred:20},
  {id:"meal",category:"餐饮生活",title:"用餐",color:"orange",duration:2,preferred:24},
  {id:"chores",category:"餐饮生活",title:"家务",color:"orange",duration:2,preferred:30},
  {id:"exercise",category:"运动健康",title:"运动",color:"green",duration:2,preferred:34},
  {id:"walk",category:"运动健康",title:"散步",color:"green",duration:2,preferred:34},
  {id:"fun",category:"娱乐社交",title:"娱乐",color:"pink",duration:2,preferred:38},
  {id:"social",category:"娱乐社交",title:"社交",color:"pink",duration:2,preferred:38},
  {id:"commute",category:"通勤外出",title:"通勤",color:"teal",duration:2,preferred:16},
  {id:"other",category:"其他",title:"其他事项",color:"blue",duration:1,preferred:18}
];
const CATEGORY_COLORS=new Map(COMPONENTS.map(item=>[item.category,item.color]));
let tasks = [], oneOffs = [], history = {}, fired = {}, completed = {}, selectedDate = S.dateKey(), drag = null, skipClick = false;

function cleanHistory(raw) {
  const result = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result;
  for (const [week, record] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || !record || !Array.isArray(record.tasks)) continue;
    try {
      const checked = migrateSchedules(S.validate({ version: 1, timezone: "Asia/Shanghai", tasks: record.tasks }));
      result[week] = { updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : "", tasks: checked };
    } catch { /* 忽略损坏的单条历史，不影响当前计划。 */ }
  }
  return result;
}
function migrateSchedules(list) {
  for (const task of list) {
    if(CATEGORY_COLORS.get(task.category))task.color=CATEGORY_COLORS.get(task.category);
    for (const segment of task.segments) {
      if (!Array.isArray(segment.days)) segment.days = [Math.floor(segment.start / S.DAY)];
      if (typeof segment.remind !== "boolean") segment.remind = task.remind !== false;
    }
  }
  return list;
}
function readStore() {
  try {
    const raw = localStorage.getItem(storeKey);
    if (!raw) return;
    const data = JSON.parse(raw);
    tasks = migrateSchedules(S.validate(data));
    oneOffs=validateOneOffs(data.oneOffs);
    if (S.hasOverlaps(tasks)) notifyStatus("现有计划中发现重叠事项；新移动和新增操作会阻止产生更多重叠，请逐项调整。");
    history = cleanHistory(data.history);
    fired = data.fired && typeof data.fired === "object" && !Array.isArray(data.fired) ? data.fired : {};
    completed = data.completed && typeof data.completed === "object" && !Array.isArray(data.completed) ? data.completed : {};
  } catch {
    notifyStatus("无法载入本地计划；可以尝试导入 JSON 备份。",{duration:0,tone:"error"});
  }
}
function snapshotCurrentWeek() {
  const monday = S.weekStartKey(S.dateKey());
  history[monday] = { updatedAt: new Date().toISOString(), tasks: JSON.parse(JSON.stringify(tasks)) };
}
function documentData() {
  return { version: 2, timezone: "Asia/Shanghai", repeat: "weekly", slotMinutes: 30, weekStartsOn: "Monday", tasks, oneOffs, history, fired, completed };
}
function validateOneOffs(raw){
  if(!Array.isArray(raw))return [];
  return raw.filter(item=>{
    if(!item||typeof item.id!=="string"||typeof item.title!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(item.dateKey))return false;
    const [year,month,day]=item.dateKey.split("-").map(Number),date=new Date(Date.UTC(year,month-1,day));
    return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day&&Number.isInteger(item.start)&&item.start>=0&&item.start<S.DAY&&Number.isInteger(item.length)&&item.length>0&&item.start+item.length<=S.DAY&&S.COLORS.includes(item.color);
  })
    .map(item=>({...item,color:CATEGORY_COLORS.get(item.category)??item.color,remind:item.remind!==false,groupId:typeof item.groupId==="string"?item.groupId:null}));
}
function persist() {
  try {
    snapshotCurrentWeek();
    const keys = Object.keys(fired).sort();
    for (const key of keys.slice(0, Math.max(0, keys.length - 500))) delete fired[key];
    localStorage.setItem(storeKey, JSON.stringify(documentData()));
    return true;
  } catch {
    notifyStatus("自动保存失败。请导出计划备份，避免关闭后丢失。",{duration:0,tone:"error"});
    return false;
  }
}
readStore();
snapshotCurrentWeek();
persist();
let lastSnapshotWeek = S.weekStartKey(S.dateKey());

const headers = [make("div", "axis-head", "时间")];
const axis = make("div", "axis");
const cols = S.DAYS.map((day, i) => {
  const column = make("div", "day"); column.dataset.day = i;
  const heading = make("button", "dayHeader"); heading.type = "button"; heading.dataset.day = i;
  heading.append(make("span","weekdayName",day),make("small","headerDate"));
  heading.addEventListener("click", () => selectWeekday(i));
  headers.push(heading); return column;
});
$("headers").append(...headers);
for (let hour = 0; hour <= 24; hour++) {
  if (hour > 0 && hour < 7) continue;
  const mark = make("span", "", S.time(hour * 2));
  mark.style.top = `${S.visualPosition(hour * 2) / S.VISUAL_DAY * 100}%`;
  mark.classList.add(hour === 0 ? "hourStart" : hour === 24 ? "hourEnd" : "hourMark");
  axis.append(mark);
}
$("grid").append(axis, ...cols);
const times = p => `${S.time(p.a)}–${S.time(p.b)}`;
const position = (el, p, a = 0, b = 1) => {
  const range = S.visualRange(p.a, p.b), top = range.start, bottom = range.end;
  if (range.compressed) el.classList.add("compressedTime");
  el.style.top = `${top / S.VISUAL_DAY * 100}%`;
  el.style.height = `calc(${(bottom - top) / S.VISUAL_DAY * 100}% - 2px)`;
  el.style.left = `calc(${a * 100}% + 2px)`;
  el.style.width = `calc(${b * 100}% - 4px)`;
};
function weekdayOf(key) {
  const [year, month, day] = key.split("-").map(Number);
  return (new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay() + 6) % 7;
}
function formatDate(key, withWeekday = true) {
  const [year, month, day] = key.split("-").map(Number);
  return `${month}月${day}日${withWeekday ? ` ${S.DAYS[weekdayOf(key)]}` : ""}`;
}
function dateAtSelectedWeekday(day) {
  return S.addDays(S.weekStartKey(selectedDate), day);
}
function selectWeekday(day) {
  selectedDate = dateAtSelectedWeekday(day);
  renderAgenda();
  headers.slice(1).forEach((el, i) => el.classList.toggle("selectedDay", i === day));
}
function showNow() {
  try {
    const live = S.live();
    headers.slice(1).forEach((el, i) => {
      const key=dateAtSelectedWeekday(i);
      el.querySelector(".headerDate").textContent=formatDate(key,false);el.setAttribute("aria-label",formatDate(key));
      el.classList.toggle("today", i === live.day && S.weekStartKey(selectedDate)===S.weekStartKey(live.dateKey));
      el.classList.toggle("selectedDay", S.addDays(S.weekStartKey(selectedDate), i) === selectedDate);
    });
    $("clock").textContent=live.clock;$("clock").title=`${formatDate(live.dateKey)}（北京时间）`;
    $("status").classList.remove("timeUnavailable");
    const slot=live.minute/30,today=dailyPieces(live.dateKey);
    const active=today.filter(item=>item.piece.a<=slot&&slot<item.piece.b);
    const show=(item,key,end)=>`${item.task.title}（${S.DAYS[weekdayOf(key)]} ${S.time(end?item.piece.b:item.piece.a)}${end?"结束":"开始"}）`;
    if(active.length)$("status").textContent=`现在：${active.map(item=>show(item,live.dateKey,true)).join("、")}`;
    else{
      const dates=[...new Set([...Array.from({length:8},(_,i)=>S.addDays(live.dateKey,i)),...oneOffs.filter(item=>item.dateKey>live.dateKey).map(item=>item.dateKey)])].sort();
      let upcoming="";
      for(const key of dates){
        const items=dailyPieces(key).filter(item=>key!==live.dateKey||item.piece.a>slot);
        if(items.length){const first=items[0].piece.a;upcoming=items.filter(item=>item.piece.a===first).map(item=>show(item,key,false)).join("、");break;}
      }
      $("status").textContent=upcoming?`现在没有安排。下一项：${upcoming}`:"现在没有安排。添加第一个事项吧。";
    }
  } catch (error) {
    $("status").classList.add("timeUnavailable");
    $("status").textContent = `当前时间读取失败：${error.message || error}`;
    throw error;
  }
}
function renderBlocks() {
  let segmentCount=0;for(const task of tasks)segmentCount+=task.segments.length;
  $("count").textContent=`${tasks.length} 个模板事项 · ${segmentCount} 段 · ${oneOffs.length} 个临时待办`;
  const monday=S.weekStartKey(selectedDate);
  $("weekLabel").textContent=`${formatDate(monday,false)}—${formatDate(S.addDays(monday,6),false)}`;
  if($("plannerPanel").hidden){showNow();return;}
  $("grid").querySelector(".inlineNameInput")?.blur();
  $("grid").querySelectorAll(".block,.ghost,.groupLinks").forEach(node => node.remove());
  cols.forEach(column => column.replaceChildren());
  const buckets = cols.map(() => []);
  for(let day=0;day<7;day++)for(const {task,segment,piece,oneOff} of dailyPieces(S.addDays(monday,day)))buckets[day].push({...piece,task,segment,oneOff});
  const visuals=[], mergeable=new Map();
  buckets.forEach((bucket,day)=>S.layout(bucket).forEach(piece=>{
    piece.day=day;
    const simple=piece.occurrenceDay===day&&piece.first&&piece.last;
    const previous=mergeable.get(piece.segment.id);
    if(simple&&previous&&previous.lastDay===day-1&&previous.a===piece.a&&previous.b===piece.b&&previous.lane===piece.lane&&previous.lanes===piece.lanes){
      previous.lastDay=day;previous.days.push(day);previous.pieces.push(piece);
    }else{
      const visual={...piece,firstDay:day,lastDay:day,days:[day],pieces:[piece]};
      visuals.push(visual);
      if(simple)mergeable.set(piece.segment.id,visual);else mergeable.delete(piece.segment.id);
    }
  }));
  const gridRect=$("grid").getBoundingClientRect();
  lastPlannerSize={width:gridRect.width,height:gridRect.height};
  // 先统一测量，再离线构建事项。逐块插入后读取列尺寸会反复强制布局，
  // 日程较多时会阻塞展开动效和下一帧。
  const columnRects=cols.map(column=>column.getBoundingClientRect());
  const blockFragment=document.createDocumentFragment();
  const groupedBlocks=new Map();
  visuals.forEach(piece=>{
    const day=piece.firstDay, firstRect=columnRects[day],lastRect=columnRects[piece.lastDay];
    const button = make("div", "block");
    button.dataset.task = piece.task.id; button.dataset.segment = piece.segment.id;
    button.dataset.visualDay=piece.firstDay;button.dataset.lastDay=piece.lastDay;
    button.dataset.start=piece.a;button.dataset.end=piece.b;
    button.dataset.color = piece.task.color;
    if(piece.oneOff){button.dataset.oneoff="true";button.classList.add("oneOffBlock");}
    if(piece.task.groupId)button.dataset.group=piece.task.groupId;
    button.dataset.scheduleLabel=`${S.DAYS[day]}${piece.lastDay!==day?`–${S.DAYS[piece.lastDay]}`:""} ${times(piece)}`;
    button.title = `${piece.task.title} · ${button.dataset.scheduleLabel}，双击修改名称`;
    button.setAttribute("role", "button");button.tabIndex=0;
    button.setAttribute("aria-label", `${button.title}，双击或按回车修改名称`);
    if (!piece.first) button.classList.add("continuesBefore");
    if (!piece.last) button.classList.add("continuesAfter");
    const range=S.visualRange(piece.a,piece.b);
    if(range.compressed)button.classList.add("compressedTime");
    if(range.start===0)button.classList.add("atDayStart");
    if((range.end-range.start)/S.VISUAL_DAY*firstRect.height<32)button.classList.add("shortBlock");
    if(piece.b-piece.a===1)button.classList.add("halfHourBlock");
    else if(piece.b-piece.a===2)button.classList.add("hourBlock");
    button.style.top=`${range.start/S.VISUAL_DAY*100}%`;
    button.style.height=`calc(${(range.end-range.start)/S.VISUAL_DAY*100}% - 2px)`;
    button.style.left=`${firstRect.left-gridRect.left+firstRect.width*piece.lane/piece.lanes}px`;
    button.style.width=`${(lastRect.right-firstRect.left)/piece.lanes-4}px`;
    button.append(make("strong", "blockName", piece.task.title));
    const toolbar=make("div","blockToolbar"),timeControls=make("div","timeControls");
    const source=piece.oneOff??piece.segment,local=source.start%S.DAY,end=local+source.length;
    const endLabel=end%S.DAY===0?"24:00":S.time(end%S.DAY);
    for(const delta of [-1,1])timeControls.append(boundaryButton(piece,"start",delta));
    const timeLabel=make("span","blockTime",piece.overridden?times(piece):`${S.time(local)}–${endLabel}`);
    timeLabel.title=!piece.overridden&&end>S.DAY?`结束于 ${Math.ceil(end/S.DAY)-1} 天后 ${endLabel}`:timeLabel.textContent;
    const readTime=make("span","blockReadTime",timeLabel.textContent);readTime.title=timeLabel.title;button.append(readTime);
    timeControls.append(timeLabel);
    for(const delta of [-1,1])timeControls.append(boundaryButton(piece,"end",delta));
    toolbar.append(timeControls);
    const reminder=make("button",`reminderToggle${piece.segment.remind===false?" muted":""}`);
    reminder.type="button";reminder.dataset.reminder="true";
    reminder.title=piece.segment.remind===false?"开启此时间块的系统提醒":"关闭此时间块的系统提醒";
    reminder.setAttribute("aria-label",reminder.title);reminder.setAttribute("aria-pressed",String(piece.segment.remind!==false));
    reminder.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>';
    const actions=make("div","blockActions"),remove=make("button","deleteBlock");
    remove.type="button";remove.title="删除此时间块";remove.setAttribute("aria-label",remove.title);
    remove.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>';
    remove.addEventListener("click",event=>{event.stopPropagation();requestBlockDeletion(piece);});
    actions.append(reminder,remove);toolbar.append(actions);button.append(toolbar);
    toolbar.addEventListener("pointerdown",event=>event.stopPropagation());
    toolbar.addEventListener("click",event=>event.stopPropagation());
    if(piece.oneOff)button.classList.add("temporary");
    const days=piece.segment.days??[Math.floor(piece.segment.start/S.DAY)];
    const occurrenceDay=piece.occurrenceDay??Math.floor(piece.segment.start/S.DAY);
    const startsOccurrence=piece.a===piece.segment.start%S.DAY;
    for (const [edge, enabled] of (piece.oneOff?[["start",true],["end",true]]:[["start",piece.first],["end",piece.last],["dayStart",piece.first&&piece.firstDay===days[0]],["dayEnd",startsOccurrence&&piece.lastDay===days.at(-1)]])) {
      if (!enabled) continue;
      const grip = make("span", `grip ${edge.startsWith("day") ? "horizontalGrip" : "verticalGrip"}`);
      grip.dataset.edge = edge; grip.setAttribute("aria-hidden", "true"); button.append(grip);
    }
    blockFragment.append(button);
    if(piece.task.groupId){if(!groupedBlocks.has(piece.task.groupId))groupedBlocks.set(piece.task.groupId,[]);groupedBlocks.get(piece.task.groupId).push(button);}
    reminder.addEventListener("pointerdown",event=>event.stopPropagation());
    reminder.addEventListener("click",event=>{
      event.stopPropagation();
      if(piece.oneOff)piece.oneOff.remind=piece.oneOff.remind===false;
      else piece.segment.remind=piece.segment.remind===false;
      persist();renderBlocks();renderAgenda();
    });
  });
  $("grid").append(blockFragment);
  if(groupedBlocks.size){
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.classList.add("groupLinks");svg.setAttribute("aria-hidden","true");
    svg.setAttribute("width","100%");svg.setAttribute("height","100%");
    for(const blocks of groupedBlocks.values())if(blocks.length>1){
      const points=blocks.map(block=>{const r=block.getBoundingClientRect();return `${r.left-gridRect.left+r.width/2},${r.top-gridRect.top+r.height/2}`;});
      const line=document.createElementNS("http://www.w3.org/2000/svg","polyline");line.setAttribute("points",points.join(" "));
      line.setAttribute("stroke",getComputedStyle(blocks[0]).getPropertyValue("--edge").trim());line.setAttribute("class","groupLink");svg.append(line);
    }
    $("grid").prepend(svg);
  }
  showNow();
}
function dailyPieces(key) { return S.agendaForDate(tasks,oneOffs,key); }
function completionIdFor({segment,piece}){return piece.overridden?`${segment.id}:${piece.a}:${piece.b}`:segment.id;}
function updateAgendaOverview(items=dailyPieces(selectedDate)){
  const done=items.filter(item=>completed[selectedDate]?.includes(completionIdFor(item))).length;
  $("agendaSummary").textContent=items.length?`共 ${items.length} 项 · 已完成 ${done} 项`:"暂无事项";
  $("agendaSummary").title=$("agendaSummary").textContent;
}
function renderAgenda() {
  $("agenda").querySelector(".inlineNameInput")?.blur();
  $("agendaDate").textContent=formatDate(selectedDate,false);
  $("agendaWeekday").textContent=S.DAYS[weekdayOf(selectedDate)];
  $("agenda").replaceChildren();
  const items = dailyPieces(selectedDate);
  updateAgendaOverview(items);
  if (!items.length) {
    const empty = make("div", "agendaEmpty"); empty.append(make("strong", "", "这一天还没有安排"), make("span", "small", "添加临时待办，或展开周计划安排每周日程。"));
    $("agenda").append(empty);
  }
  for (const { task, segment, piece, oneOff } of items) {
    const row = make("div", "agendaItem"); row.dataset.color = task.color;row.dataset.task=task.id;row.dataset.oneoff=String(Boolean(oneOff));
    const completionId=completionIdFor({segment,piece});
    const checkbox=make("input","agendaCheck"); checkbox.type="checkbox"; checkbox.checked=completed[selectedDate]?.includes(completionId)??false;
    checkbox.setAttribute("aria-label",`完成：${task.title}`);
    checkbox.addEventListener("change",()=>{
      const current=new Set(completed[selectedDate]??[]);
      if(checkbox.checked)current.add(completionId);else current.delete(completionId);
      completed[selectedDate]=[...current];persist();updateAgendaOverview();
    });
    const title=make("strong","agendaTitle",task.title); title.tabIndex=0; title.setAttribute("role","button");
    title.title="双击修改名称；回车或 F2 也可修改";
    title.addEventListener("dblclick",()=>beginRename(title,oneOff??task,Boolean(oneOff)));
    title.addEventListener("keydown",event=>{if(["Enter","F2"].includes(event.key)){event.preventDefault();beginRename(title,oneOff??task,Boolean(oneOff));}});
    row.append(checkbox,make("span", "agendaTime", times(piece)),title);
    if(!piece.overridden&&(!piece.first||!piece.last))row.append(make("small","small","跨日事项"));
    $("agenda").append(row);
  }
  headers.slice(1).forEach((el, i) => el.classList.toggle("selectedDay", dateAtSelectedWeekday(i) === selectedDate));
  updateHistorySummary();
}
function render() { renderBlocks(); renderAgenda(); }
function beginRename(label,item,isOneOff=false){
  if(!label||!item)return;
  const host=label.parentElement,input=make("input","inlineNameInput");
  input.type="text";input.maxLength=100;input.value=item.title;
  input.setAttribute("aria-label","事项名称");input.title="回车保存，Esc 取消；点击其它位置自动保存";
  host.classList.add("renaming");label.replaceWith(input);
  let finished=false;
  function finish(cancel=false,fromBlur=false){
    if(finished)return;
    const title=input.value.trim();
    if(!cancel&&(!title||title.length>100)){
      if(!fromBlur){input.setCustomValidity("名称须为 1 至 100 个字符。");input.reportValidity();return;}
      notifyStatus("名称须为 1 至 100 个字符，已保留原名称。");cancel=true;
    }
    finished=true;
    const changed=!cancel&&title!==item.title;
    if(changed)item.title=title;
    label.textContent=item.title;input.replaceWith(label);host.classList.remove("renaming");
    if(changed){
      for(const block of $("grid").querySelectorAll(".block")){
        const resolved=resolve(block);if((isOneOff?resolved.oneOff:resolved.task)!==item)continue;
        const name=block.querySelector(".blockName");if(name)name.textContent=item.title;
        block.title=`${item.title} · ${block.dataset.scheduleLabel}，双击修改名称`;
        block.setAttribute("aria-label",`${block.title}，双击或按回车修改名称`);
      }
      for(const row of $("agenda").querySelectorAll(".agendaItem")){
        if(row.dataset.task!==item.id||row.dataset.oneoff!==String(isOneOff))continue;
        const name=row.querySelector(".agendaTitle");if(name)name.textContent=item.title;
        row.querySelector(".agendaCheck").setAttribute("aria-label",`完成：${item.title}`);
      }
      if(persist())notifyStatus("名称已保存。");showNow();
    }
    if(!fromBlur){if(host.classList.contains("block"))host.focus({preventScroll:true});else label.focus({preventScroll:true});}
  }
  for(const type of ["pointerdown","click","dblclick"])input.addEventListener(type,event=>event.stopPropagation());
  input.addEventListener("input",()=>input.setCustomValidity(""));
  input.addEventListener("keydown",event=>{
    event.stopPropagation();if(event.isComposing||event.keyCode===229)return;
    if(event.key==="Enter"){event.preventDefault();finish();}
    else if(event.key==="Escape"){event.preventDefault();finish(true);}
  });
  input.addEventListener("blur",()=>finish(false,true));
  input.focus();input.select();
}
function boundaryButton(piece,edge,delta){
  const control=make("button","timeAdjust",delta<0?"‹":"›");control.type="button";
  control.dataset.edge=edge;control.dataset.delta=delta;
  control.title=`${edge==="start"?"开始":"结束"}时间${delta<0?"提前":"推迟"} 30 分钟`;
  control.setAttribute("aria-label",control.title);
  const coveredEndpoint=piece.overridden&&!(edge==="start"?piece.first:piece.last);
  control.disabled=coveredEndpoint||!S.adjustBoundary(piece.oneOff??piece.segment,edge,delta);
  control.addEventListener("click",event=>{
    event.stopPropagation();if(coveredEndpoint)return;
    const candidate=S.adjustBoundary(piece.oneOff??piece.segment,edge,delta);if(!candidate)return;
    const schedule=piece.oneOff?{...candidate,start:weekdayOf(candidate.dateKey)*S.DAY+candidate.start,days:[weekdayOf(candidate.dateKey)]}:candidate;
    const conflict=piece.oneOff?oneOffConflicts(candidate,piece.oneOff):S.overlaps(tasks,schedule,piece.segment.id);
    if(conflict){notifyStatus("这个时间与已有事项重叠，未调整时间。");return;}
    Object.assign(piece.oneOff??piece.segment,candidate);
    if(persist())notifyStatus("已调整时间并保存。");render();
    const block=Array.from($("grid").querySelectorAll(".block")).find(node=>node.dataset.segment===piece.segment.id&&node.dataset.task===piece.task.id&&Number(node.dataset.visualDay)===piece.firstDay&&(!piece.overridden||Number(node.dataset.start)===piece.a||Number(node.dataset.end)===piece.b));
    block?.querySelector(`.timeAdjust[data-edge="${edge}"][data-delta="${delta}"]`)?.focus({preventScroll:true});
  });
  return control;
}
let pendingDeletion=null;
function requestBlockDeletion(piece){
  pendingDeletion=piece;
  $("deleteDescription").textContent=piece.oneOff?`确定删除「${piece.task.title}」这条临时待办吗？`:`确定删除「${piece.task.title}」的这个时间段吗？此时间段的所有重复星期都会删除，其它时间段会保留。`;
  $("deleteDialog").showModal();$("cancelDelete").focus();
}
$("cancelDelete").onclick=()=>$("deleteDialog").close();
$("deleteDialog").addEventListener("close",()=>{pendingDeletion=null;});
$("confirmDelete").onclick=()=>{
  if(!pendingDeletion)return;
  const {task,segment,oneOff}=pendingDeletion;
  if(oneOff)oneOffs=oneOffs.filter(item=>item!==oneOff);
  else {task.segments=task.segments.filter(item=>item!==segment);if(!task.segments.length)tasks=tasks.filter(item=>item!==task);}
  persist();render();$("deleteDialog").close();
};
function jump(smooth) {
  selectedDate = S.dateKey();
  render();
  showNow();
  if($("plannerPanel").hidden)return;
  const live = S.live(), viewport = $("scroll"), column = cols[live.day];
  const y = column.offsetHeight * S.visualPosition(live.minute / 30) / S.VISUAL_DAY;
  const header = $("headers").offsetHeight, width = viewport.clientWidth;
  const left = column.offsetLeft < viewport.scrollLeft + axis.offsetWidth || column.offsetLeft + column.offsetWidth > viewport.scrollLeft + width ? column.offsetLeft - axis.offsetWidth : viewport.scrollLeft;
  viewport.scrollTo({ top: Math.max(0, y + header - viewport.clientHeight * .32), left, behavior: smooth ? "smooth" : "auto" });
}
function fillOptions(element, values) { element.replaceChildren(...values.map(([value, label]) => new Option(label, value))); }
fillOptions($("oneOffStart"),Array.from({length:S.DAY},(_,i)=>[i,S.time(i)]));
fillOptions($("oneOffEnd"),Array.from({length:S.DAY+1},(_,i)=>[i,S.time(i)]));
function oneOffConflicts(item,ignore=null){
  return oneOffs.some(other=>other!==ignore&&other.dateKey===item.dateKey&&item.start<other.start+other.length&&other.start<item.start+item.length);
}
function openOneOffCreator(){
  $("oneOffTitle").value="";$("oneOffDate").value=selectedDate;
  $("oneOffStart").value=16;$("oneOffEnd").value=18;
  $("oneOffCategory").value="工作学习";$("oneOffRemind").checked=true;
  $("oneOffError").textContent="";
  if (!$("oneOffDialog").open) $("oneOffDialog").showModal();
}
$("oneOffForm").addEventListener("submit",event=>{
  event.preventDefault();
  try{
    const title=$("oneOffTitle").value.trim(),dateKey=$("oneOffDate").value,start=Number($("oneOffStart").value),end=Number($("oneOffEnd").value);
    if(!title)throw new Error("请填写事项名称。");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(dateKey))throw new Error("请选择有效日期。");
    if(!Number.isInteger(start)||!Number.isInteger(end)||end<=start||end>S.DAY)throw new Error("结束时间须晚于开始时间，且不能超过 24:00。");
    const category=$("oneOffCategory").value;
    const item={id:makeId(),title,dateKey,start,length:end-start,category,color:CATEGORY_COLORS.get(category),remind:$("oneOffRemind").checked};
    if(oneOffConflicts(item))throw new Error("这个时间与其它临时待办重叠。请选择空闲时间。");
    oneOffs.push(item);
    selectedDate=dateKey;persist();render();$("oneOffDialog").close();
  }catch(error){$("oneOffError").textContent=error.message;}
});
$("closeOneOff").onclick=()=>$("oneOffDialog").close();
$("addOneOff").onclick=openOneOffCreator;
function firstFreeSlot(day) {
  const base = day * S.DAY;
  for (let offset = 0; offset < S.DAY; offset++) {
    const local = (16 + offset) % S.DAY;
    const candidate = { start: base + local, length: 1, days: [day] };
    if (!S.overlaps(tasks, candidate)) return candidate;
  }
  return null;
}
function addAt(slot = null) {
  const day = slot === null ? weekdayOf(selectedDate) : Math.floor(S.mod(slot, S.WEEK) / S.DAY);
  let candidate = slot === null ? firstFreeSlot(day) : { start: S.mod(slot, S.WEEK), length: 1, days: [day] };
  if (!candidate || S.overlaps(tasks, candidate)) {
    notifyStatus("所选时间已被占用；周内事项不能重叠。请在空白时间处添加。"); return;
  }
  const task = { id: makeId(), title: "新事项", category:"其他", color:"blue", segments: [{ id: makeId(), ...candidate, remind: true }] };
  tasks.push(task); selectedDate = S.addDays(S.weekStartKey(selectedDate), Math.floor(candidate.start / S.DAY)); const saved=persist(); render();
  if(saved)notifyStatus("已添加一个 30 分钟事项块。可以直接拖动、缩放，双击即可修改名称。");
}
function findComponentSlot(component,day){
  const length=component.duration,base=day*S.DAY,date=S.addDays(S.weekStartKey(selectedDate),day),overnight=component.id==="sleep";
  for(let offset=0;offset<S.DAY;offset++){
    const start=(component.preferred+offset)%S.DAY;if(!overnight&&start+length>S.DAY)continue;
    const candidate={start:base+start,length,days:[day]};
    if(S.overlaps(tasks,candidate))continue;
    if(oneOffs.some(event=>event.dateKey===date&&start<event.start+event.length&&event.start<start+length))continue;
    return base+start;
  }
  return null;
}
function renderComponentLibrary(){
  const host=$("componentList"),groups=new Map();
  for(const component of COMPONENTS){if(!groups.has(component.category))groups.set(component.category,[]);groups.get(component.category).push(component);}
  host.replaceChildren();
  for(const [category,items] of groups){
    const section=make("section","componentCategory");section.dataset.color=items[0].color;section.setAttribute("role","group");section.setAttribute("aria-label",category);section.append(make("strong","categoryLabel",category));
    const list=make("div","componentTiles");
    for(const component of items){
      const tile=make("button","componentTile",component.title);tile.type="button";tile.draggable=true;tile.dataset.color=component.color;tile.title=`拖到左侧排程，默认 ${component.duration*30} 分钟`;
      tile.addEventListener("click",()=>placeComponent(component,findComponentSlot(component,weekdayOf(selectedDate))));
      tile.addEventListener("dragstart",event=>{
        event.dataTransfer.setData("application/x-week-planner-component",component.id);event.dataTransfer.effectAllowed="copy";
        const preview=make("div","componentDragPreview",component.title);preview.dataset.color=component.color;preview.setAttribute("aria-hidden","true");
        document.body.append(preview);
        event.dataTransfer.setDragImage(preview,Math.round(preview.offsetWidth/2),Math.round(preview.offsetHeight/2));
        // Chromium 在 dragstart 结束时拍摄拖影，下一任务移除独立预览节点。
        setTimeout(()=>preview.remove(),0);
        tile.addEventListener("dragend",()=>preview.remove(),{once:true});
      });
      list.append(tile);
    }
    section.append(list);host.append(section);
  }
}
function placeComponent(component,slot){
  if(slot===undefined||slot===null){notifyStatus("这一天没有可放置的空档。请拖到周表中的目标时间。");return;}
  const day=Math.floor(slot/S.DAY),start=slot%S.DAY,length=component.id==="sleep"?component.duration:Math.min(component.duration,S.DAY-start)||1;
  const groupId=component.id,task={id:makeId(),title:component.title,color:component.color,category:component.category,groupId,segments:[{id:makeId(),start:day*S.DAY+start,length,days:[day],remind:true}]};
  if(S.overlaps(tasks,{start:task.segments[0].start,length,days:[day]})){notifyStatus("该时段与每周模板冲突，请选择其它空档。");return;}
  tasks.push(task);selectedDate=S.addDays(S.weekStartKey(selectedDate),day);const saved=persist();render();
  if(saved)notifyStatus(`已添加「${component.title}」，双击事项修改名称，拖动边缘或点击箭头调整时间。`);
}
renderComponentLibrary();
$("jump").onclick = () => jump(true);
$("today").onclick = () => jump(true);
$("prevDate").onclick = () => { selectedDate = S.addDays(selectedDate, -1); render(); };
$("nextDate").onclick = () => { selectedDate = S.addDays(selectedDate, 1); render(); };
function resolve(button) {
  if(button.dataset.oneoff==="true"){
    const oneOff=oneOffs.find(item=>item.id===button.dataset.segment);
    return {task:null,segment:null,oneOff};
  }
  const task = tasks.find(item => item.id === button.dataset.task);
  const segment = task?.segments.find(item => item.id === button.dataset.segment);
  return { task, segment };
}
$("grid").addEventListener("keydown",event=>{
  const block=event.target.closest(".block");
  if(block&&event.target===block&&["Enter","F2"].includes(event.key)){
    event.preventDefault();const {task,oneOff}=resolve(block);
    beginRename(block.querySelector(".blockName"),oneOff??task,Boolean(oneOff));
  }
});
$("grid").addEventListener("dblclick", event => {
  if(event.target.closest(".blockToolbar,.grip,.inlineNameInput")||skipClick)return;
  const block=event.target.closest(".block");
  if(block){
    event.preventDefault();const {task,oneOff}=resolve(block);
    beginRename(block.querySelector(".blockName"),oneOff??task,Boolean(oneOff));
  }else if(event.target.classList.contains("day"))addAt(point(event).slot);
});
$("grid").addEventListener("dragover",event=>{
  if(event.dataTransfer.types.includes("application/x-week-planner-component")){event.preventDefault();event.dataTransfer.dropEffect="copy";}
});
$("grid").addEventListener("drop",event=>{
  const componentId=event.dataTransfer.getData("application/x-week-planner-component");if(!componentId)return;
  event.preventDefault();const component=COMPONENTS.find(item=>item.id===componentId);if(!component)return;
  const target=point(event),weekDate=S.addDays(S.weekStartKey(selectedDate),target.day);
  selectedDate=weekDate;placeComponent(component,target.slot);
});
const clamp = (number, low, high) => Math.max(low, Math.min(high, number));
function point(event) {
  const first = cols[0].getBoundingClientRect(), last = cols[6].getBoundingClientRect();
  const day = clamp(Math.floor((event.clientX - first.left) / ((last.right - first.left) / 7)), 0, 6);
  const visual = clamp((event.clientY - first.top) / (first.height / S.VISUAL_DAY), 0, S.VISUAL_DAY - Number.EPSILON);
  const y = S.slotAtVisual(visual);
  return { day, y, slot: day * S.DAY + clamp(Math.floor(y), 0, S.DAY - 1) };
}
$("grid").addEventListener("pointerdown", event => {
  const button = event.target.closest(".block");
  if (!button || event.target.closest(".inlineNameInput") || event.button !== 0 || !event.isPrimary || drag) return;
  const resolved=resolve(button);if(!resolved.segment&&!resolved.oneOff)return;
  drag = { button, segment:resolved.segment, oneOff:resolved.oneOff, edge: event.target.dataset.edge, origin: point(event), x: event.clientX, y: event.clientY, id: event.pointerId, moved: false, last: event };
  button.setPointerCapture(event.pointerId);
});
function preview() {
  const pointer = point(drag.last);
  if(drag.oneOff){
    const event=drag.oneOff,delta=Math.round(pointer.y-drag.origin.y);
    let start,length=event.length,dateKey=event.dateKey;
    if(drag.edge){
      const day=weekdayOf(event.dateKey),candidate=S.shifted({start:day*S.DAY+event.start,length,days:[day]},drag.edge,delta);
      start=candidate.start%S.DAY;length=candidate.length;
    }else{
      start=clamp(event.start+delta,0,S.DAY-length);dateKey=S.addDays(S.weekStartKey(selectedDate),pointer.day);
    }
    drag.previewOneOff={dateKey,start,length};
    const conflict=oneOffConflicts({...event,...drag.previewOneOff},event);
    document.querySelectorAll(".ghost").forEach(ghost=>ghost.remove());
    const ghost=make("div",`ghost${conflict?" invalid":""}`),range=S.visualRange(start,start+length),gridRect=$("grid").getBoundingClientRect(),rect=cols[weekdayOf(dateKey)].getBoundingClientRect();
    ghost.style.top=`${range.start/S.VISUAL_DAY*100}%`;ghost.style.height=`calc(${(range.end-range.start)/S.VISUAL_DAY*100}% - 2px)`;
    ghost.style.left=`${rect.left-gridRect.left+2}px`;ghost.style.width=`${rect.width-4}px`;$("grid").append(ghost);return;
  }
  const weekdayDelta=pointer.day-drag.origin.day;
  const slotDelta=Math.round(pointer.y-drag.origin.y);
  const delta=drag.edge==="dayStart"||drag.edge==="dayEnd"?weekdayDelta:slotDelta;
  drag.preview = S.shifted(drag.segment, drag.edge, delta, weekdayDelta);
  const conflict = S.overlaps(tasks, drag.preview, drag.segment.id);
  document.querySelectorAll(".ghost").forEach(ghost => ghost.remove());
  const pieces=S.split(drag.preview),groups=[];
  for(const piece of pieces){
    const previous=groups.at(-1);
    if(piece.occurrenceDay===piece.day&&piece.first&&piece.last&&previous&&previous.lastDay===piece.day-1&&previous.a===piece.a&&previous.b===piece.b){previous.lastDay=piece.day;}
    else groups.push({...piece,firstDay:piece.day,lastDay:piece.day});
  }
  const gridRect=$("grid").getBoundingClientRect();
  for(const piece of groups){
    const ghost=make("div",`ghost${conflict?" invalid":""}`),range=S.visualRange(piece.a,piece.b);
    const first=cols[piece.firstDay].getBoundingClientRect(),last=cols[piece.lastDay].getBoundingClientRect();
    ghost.style.top=`${range.start/S.VISUAL_DAY*100}%`;ghost.style.height=`calc(${(range.end-range.start)/S.VISUAL_DAY*100}% - 2px)`;
    ghost.style.left=`${first.left-gridRect.left}px`;ghost.style.width=`${last.right-first.left-4}px`;
    $("grid").append(ghost);
  }
}
let frame = 0;
function autoscroll() {
  if (!drag?.moved) { frame = 0; return; }
  const viewport = $("scroll"), rect = viewport.getBoundingClientRect(), event = drag.last;
  const step = distance => distance <= 0 ? 0 : Math.min(16, distance * .38);
  const dx = step(event.clientX - rect.right + 28) - step(rect.left + axis.offsetWidth + 16 - event.clientX);
  const dy = step(event.clientY - rect.bottom + 29) - step(rect.top + $("headers").offsetHeight + 15 - event.clientY);
  const before = [viewport.scrollLeft, viewport.scrollTop]; viewport.scrollLeft += dx; viewport.scrollTop += dy;
  if (before[0] !== viewport.scrollLeft || before[1] !== viewport.scrollTop) preview();
  frame = requestAnimationFrame(autoscroll);
}
$("grid").addEventListener("pointermove", event => {
  if (!drag || drag.id !== event.pointerId) return;
  drag.last = event;
  if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
  drag.moved = true; drag.button.classList.add("dragging"); preview();
  if (!frame) frame = requestAnimationFrame(autoscroll);
});
function endDrag(event, commit) {
  if (!drag || drag.id !== event.pointerId) return;
  const state = drag; drag = null;
  if (frame) { cancelAnimationFrame(frame); frame = 0; }
  if (state.moved) {
    skipClick = true; setTimeout(() => { skipClick = false; }, 0);
    if (commit && state.preview) {
      if (S.overlaps(tasks, state.preview, state.segment.id)) notifyStatus("该位置会与其他事项重叠，已取消这次移动。");
      else { Object.assign(state.segment, state.preview); persist(); }
    }
    if(commit&&state.oneOff&&state.previewOneOff){
      if(oneOffConflicts({...state.oneOff,...state.previewOneOff},state.oneOff))notifyStatus("该位置会与其他事项重叠，已取消这次调整。");
      else{Object.assign(state.oneOff,state.previewOneOff);selectedDate=state.oneOff.dateKey;persist();}
    }
    render();
  }
}
$("grid").addEventListener("pointerup", event => endDrag(event, true));
$("grid").addEventListener("pointercancel", event => endDrag(event, false));
$("grid").addEventListener("lostpointercapture", event => endDrag(event, false));
function updateHistorySummary() {
  const count = Object.keys(history).length;
  $("historySummary").textContent = count ? `已保存 ${count} 周的计划分配` : "记录每周的计划分配";
}
function showHistory() {
  const list = $("historyList"); list.replaceChildren();
  const weeks = Object.entries(history).sort(([a], [b]) => b.localeCompare(a));
  if (!weeks.length) list.append(make("p", "small", "还没有历史周记录；本周计划会自动保存为快照。"));
  for (const [monday, record] of weeks) {
    const card = make("section", "historyWeek");
    const count = record.tasks.reduce((sum, task) => sum + task.segments.length, 0);
    card.append(make("strong", "", `${formatDate(monday, false)} 起的一周`), make("small", "small", `${record.tasks.length} 个事项 · ${count} 个时间段`));
    const preview = record.tasks.slice(0, 6).map(task => task.title).join("、");
    if (preview) card.append(make("span", "small", preview + (record.tasks.length > 6 ? " 等" : "")));
    list.append(card);
  }
  $("historyDialog").showModal();
}
$("history").onclick = showHistory;
$("closeHistory").onclick = () => $("historyDialog").close();
$("export").onclick = () => {
  const data = documentData(); data.agenda = [];
  S.forEachSegment(tasks, (task, segment) => {
    const days=segment.days??[Math.floor(segment.start/S.DAY)];
    for(const day of days){const start=day*S.DAY+segment.start%S.DAY;data.agenda.push({startSlot:start,task:task.title,from:S.label(start),to:S.label(start+segment.length)});}
  });
  for(const event of oneOffs){const slot=weekdayOf(event.dateKey)*S.DAY+event.start;data.agenda.push({date:event.dateKey,startSlot:slot,task:event.title,from:S.time(event.start),to:S.time(event.start+event.length),oneOff:true});}
  data.agenda.sort((a, b) => a.startSlot - b.startSlot);
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const anchor = make("a"); anchor.href = url; anchor.download = "我的周计划.json"; document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); notifyStatus("已导出计划、提醒设置和历史快照。");
};
$("import").onclick = () => $("file").click();
$("file").addEventListener("change", async () => {
  const file = $("file").files[0]; $("file").value = ""; if (!file) return;
  try {
    if (file.size > 2 * 1024 * 1024) throw new Error("计划文件太大。请使用本工具导出的 JSON。");
    const incoming = JSON.parse(await file.text());
    const incomingTasks = migrateSchedules(S.validate(incoming));
    if (S.hasOverlaps(incomingTasks)) throw new Error("导入文件中的事项存在重叠，请先修复后再导入。");
    if (incomingTasks.length && !confirm("导入会替换当前计划和历史快照。确定吗？")) return;
    tasks = incomingTasks; oneOffs=validateOneOffs(incoming.oneOffs); history = cleanHistory(incoming.history); fired = {};
    completed = incoming.completed && typeof incoming.completed === "object" && !Array.isArray(incoming.completed) ? incoming.completed : {};
    if (persist()) notifyStatus("计划已导入。"); render();
  } catch (error) { notifyStatus(error instanceof SyntaxError ? "无法读取：请选择有效的 JSON 备份。" : error.message); }
});
function isSleepOrWake(title) { return /睡觉|起床/.test(title); }
function epochAt(key, minute) { return Date.parse(`${key}T${S.time(minute / 30)}:00+08:00`); }
async function sendReminder(task, segment, occurrenceDate, startAt, phase) {
  const key = `${segment.id}:${occurrenceDate}:${startAt}:${phase}`;
  if (fired[key]) return;
  fired[key] = Date.now(); persist();
  const payload = { title: phase === "before" ? "半小时后开始" : "现在开始", body: `${task.title} · ${S.time(segment.start % S.DAY)}${phase === "before" ? " 即将开始" : " 开始时间"}` };
  if (window.desktopBridge?.isDesktop) {
    const result = await window.desktopBridge.notify(payload);
    if (!result?.ok) notifyStatus("系统通知不可用，请检查 Windows 通知权限。");
  } else if ("Notification" in window && Notification.permission === "granted") new Notification(payload.title, { body: payload.body });
}
function checkReminders() {
  const now=Date.now(),baseDate=S.dateKey(new Date(now));
  for(const offset of [0,1]){
    const key=S.addDays(baseDate,offset);
    for(const {task,segment,piece} of dailyPieces(key)){
      if(segment.remind===false||isSleepOrWake(task.title)||(!piece.first&&!piece.cutStart))continue;
      const startAt=epochAt(key,piece.a*30),effectiveSegment={...segment,start:piece.day*S.DAY+piece.a};
      if(now>=startAt-30*60000&&now<startAt)sendReminder(task,effectiveSegment,key,startAt,"before");
      if(now>=startAt&&now<startAt+60000)sendReminder(task,effectiveSegment,key,startAt,"start");
    }
  }
}

const appearanceKey=`${storeKey}:appearance`;
function applyAppearance(dark){
  document.documentElement.dataset.theme=dark?"dark":"light";
  $("toggleTheme").textContent=dark?"切换浅色":"切换深色";
  $("toggleTheme").setAttribute("aria-pressed",String(dark));
}
try{applyAppearance(localStorage.getItem(appearanceKey)==="dark");}catch{applyAppearance(false);}
$("toggleTheme").onclick=()=>{
  const dark=document.documentElement.dataset.theme!=="dark";applyAppearance(dark);
  try{localStorage.setItem(appearanceKey,dark?"dark":"light");}catch{ /* 外观保存失败不影响计划保存。 */ }
  render();
};
$("toggleLibrary").onclick=()=>{
  const open=$("componentList").hidden;$("componentList").hidden=!open;
  $("toggleLibrary").setAttribute("aria-expanded",String(open));
};
function applyPlannerLayout(expanded){
  if(!expanded)$("plannerPanel").querySelector(".inlineNameInput")?.blur();
  $("plannerPanel").hidden=!expanded;
  document.body.classList.toggle("plannerCollapsed",!expanded);
  $("togglePlanner").setAttribute("aria-expanded",String(expanded));
  $("toggleLabel").textContent=expanded?"收起周计划":"展开周计划";
  $("togglePlanner").querySelector(".panelChevron").setAttribute("d",expanded?"m14 9-3 3 3 3":"m12 9 3 3-3 3");
}
let layoutFrame=0,plannerSwitching=false,plannerCover=null,plannerAnimation=null,plannerMask=null;
function plannerFrame(){
  return new Promise(resolve=>{
    let frame=0;
    const finish=()=>{clearTimeout(timer);cancelAnimationFrame(frame);resolve();};
    const timer=setTimeout(finish,50);frame=requestAnimationFrame(finish);
  });
}
async function waitForPlannerViewport(size){
  // setBounds 返回时，渲染进程可能还没收到最后一次 resize。
  // 等待尺寸同步后再绘制周表，隐藏窗口也有计时回退。
  for(let attempt=0;attempt<6;attempt++){
    await plannerFrame();
    if(!size?.contentWidth||Math.abs(innerWidth-size.contentWidth)<=2&&Math.abs(innerHeight-size.contentHeight)<=2)return;
  }
}
function finishPlannerSwitch(){
  plannerAnimation?.cancel();plannerAnimation=null;
  plannerMask?.remove();plannerMask=null;
  plannerCover?.remove();plannerCover=null;
  document.body.classList.remove("plannerSwitching");
  document.body.style.removeProperty("--planner-switch-width");
  document.body.style.removeProperty("--planner-switch-height");
  document.body.style.removeProperty("--planner-switch-offset");
  $("workspace").removeAttribute("aria-busy");
  plannerSwitching=false;
}
$("togglePlanner").onclick=async()=>{
  if(plannerSwitching)return;
  const wasExpanded=!$("plannerPanel").hidden,expanded=!wasExpanded;
  document.querySelector(".inlineNameInput")?.blur();
  plannerSwitching=true;cancelAnimationFrame(layoutFrame);layoutFrame=0;
  $("workspace").setAttribute("aria-busy","true");
  $("togglePlanner").disabled=true;
  try{
    const bridge=window.desktopBridge;
    const reducedMotion=matchMedia("(prefers-reduced-motion: reduce)").matches;
    const panel=$("plannerPanel");
    const motion={duration:200,easing:"cubic-bezier(.22,1,.36,1)",fill:"both"};
    const prepareMask=()=>{
      plannerMask=make("div","plannerRevealMask");plannerMask.setAttribute("aria-hidden","true");panel.append(plannerMask);
    };
    // 只移动纯色遮罩，周表和文字始终保持原尺寸，不对复杂周表逐帧裁切。
    if(!expanded&&!reducedMotion){
      prepareMask();
      plannerAnimation=plannerMask.animate([{transform:"scaleX(0)"},{transform:"scaleX(1)"}],motion);
      await plannerAnimation.finished;
    }
    if(bridge?.preparePlannerExpanded){
      const target=await bridge.preparePlannerExpanded(expanded);
      if(!target?.ok)throw new Error("无法准备窗口布局");
      // 只有展开使用旧画面准备遮罩。收起直接提交真实紧凑界面，
      // 否则宽截图会在窄窗口中留下旧标题、旧待办，直到遮罩被移除。
      if(expanded){
        plannerCover=new Image();plannerCover.className="plannerTransitionCover";
        plannerCover.alt="";plannerCover.setAttribute("aria-hidden","true");
        plannerCover.style.width=`${innerWidth}px`;plannerCover.style.height=`${innerHeight}px`;
        plannerCover.src=target.snapshot;await plannerCover.decode();
        document.body.append(plannerCover);
      }
      const shellWidth=Math.min(target.contentWidth,expanded?980:420);
      document.body.style.setProperty("--planner-switch-width",`${shellWidth}px`);
      document.body.style.setProperty("--planner-switch-offset",`${(target.contentWidth-shellWidth)/2}px`);
      document.body.style.setProperty("--planner-switch-height",`${target.contentHeight}px`);
      document.body.classList.add("plannerSwitching");
    }
    applyPlannerLayout(expanded);render();
    if(expanded&&!reducedMotion){
      // 在移除遮罩前先停在首帧，目标尺寸同步后才播放。
      prepareMask();
      plannerAnimation=plannerMask.animate([{transform:"scaleX(1)"},{transform:"scaleX(0)"}],motion);
      plannerAnimation.pause();plannerAnimation.currentTime=0;
    }
    if(expanded){
      const day=weekdayOf(selectedDate),first=dailyPieces(selectedDate)[0];
      const slot=selectedDate===S.dateKey()?S.live().minute/30:(first?.piece.a??14);
      $("scroll").scrollTop=Math.max(0,S.visualPosition(slot)*cols[day].offsetHeight/S.VISUAL_DAY-80);
    }
    // 先提交目标界面的绘制，再启动窗口过渡，避免显示旧尺寸的布局。
    await plannerFrame();await plannerFrame();
    if(!expanded&&bridge?.commitPlannerLayout){
      const frame=await bridge.commitPlannerLayout();
      if(!frame?.ok)throw new Error("紧凑布局绘制失败");
    }
    if(bridge?.setPlannerExpanded){
      const size=await bridge.setPlannerExpanded(expanded);
      if(!size?.ok)throw new Error("窗口尺寸调整失败");
      await waitForPlannerViewport(size);
    }
    if(!expanded&&bridge?.commitPlannerLayout){
      const frame=await bridge.commitPlannerLayout();
      if(!frame?.ok)throw new Error("窗口画面同步失败");
    }
    plannerCover?.remove();plannerCover=null;
    if(expanded&&plannerAnimation){
      plannerAnimation.play();await plannerAnimation.finished;
    }
    finishPlannerSwitch();
  }catch(error){
    applyPlannerLayout(wasExpanded);finishPlannerSwitch();render();
    notifyStatus(`无法切换周计划视图：${error.message}`,{tone:"error"});
  }finally{
    if(plannerSwitching)finishPlannerSwitch();
    $("togglePlanner").disabled=false;
  }
};
const refreshPlannerLayout=()=>{
  if(plannerSwitching||$("plannerPanel").hidden)return;
  const bounds=$("grid").getBoundingClientRect();
  if(lastPlannerSize&&Math.abs(bounds.width-lastPlannerSize.width)<0.5&&Math.abs(bounds.height-lastPlannerSize.height)<0.5)return;
  cancelAnimationFrame(layoutFrame);layoutFrame=requestAnimationFrame(()=>{
    layoutFrame=0;if(!plannerSwitching&&!$("plannerPanel").hidden)renderBlocks();
  });
};
new ResizeObserver(refreshPlannerLayout).observe($("grid"));
document.addEventListener("click",event=>{
  if(!$("moreMenu").contains(event.target)||event.target.closest(".menuContent button"))$("moreMenu").open=false;
});
document.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&$("moreMenu").open){$("moreMenu").open=false;$("moreMenu").querySelector("summary").focus();}
});
applyPlannerLayout(false);
if(window.desktopBridge?.setPlannerExpanded)window.desktopBridge.setPlannerExpanded(false).catch(()=>{});
render();
requestAnimationFrame(() => jump(false));
setInterval(() => { showNow(); checkReminders(); }, 10000);
setInterval(() => {
  const currentWeek = S.weekStartKey(S.dateKey());
  if (currentWeek !== lastSnapshotWeek) {
    lastSnapshotWeek = currentWeek;
    persist();
    renderAgenda();
  }
}, 60000);
checkReminders();
