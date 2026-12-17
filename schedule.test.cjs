const assert=require('node:assert/strict');
const s=require('./schedule.js');
const sleep={id:'a',title:'睡觉',color:'blue',segments:[{id:'b',...s.fromForm(6,47,2,true)}]};
assert.deepEqual(s.split(sleep.segments[0]),[
  {day:6,a:47,b:48,first:true,last:false,occurrenceDay:6},{day:0,a:0,b:2,first:false,last:true,occurrenceDay:6}
]);
assert.equal(s.current([sleep],1.9).active.length,1);
assert.equal(s.current([sleep],2).active.length,0);
assert.equal(s.current([sleep],2).next[0].task.title,'睡觉');
assert.deepEqual(s.shifted({start:335,length:3},undefined,1),{start:0,length:3});
assert.deepEqual(s.shifted({start:0,length:3},'start',-2),{start:334,length:5});
assert.deepEqual(s.shifted({start:0,length:3},'end',-9),{start:0,length:1});
assert.equal(s.live(new Date('2026-12-20T16:00:00Z')).slot,0);
assert.throws(()=>s.fromForm(0,5,4,false));
assert.deepEqual(s.validate({version:1,timezone:'Asia/Shanghai',tasks:[sleep]}),[{...sleep,remind:false}]);
assert.throws(()=>s.validate({version:1,timezone:'Asia/Shanghai',tasks:[sleep,sleep]}));
assert.deepEqual(s.layout([{a:1,b:5},{a:2,b:3},{a:5,b:7}]).map(p=>p.lanes),[2,2,1]);
assert.equal(s.hasOverlaps([{segments:[{id:'one',start:0,length:2},{id:'two',start:1,length:2}]}]),true);
assert.equal(s.overlaps([{segments:[{id:'one',start:0,length:2}]}],{start:2,length:2}),false);
assert.equal(s.weekStartKey('2026-12-16'),'2026-12-14');
assert.equal(s.addDays('2026-12-31',1),'2027-01-01');
assert.equal(s.visualPosition(0),0);
assert.equal(s.visualPosition(14),1);
assert.equal(s.visualPosition(16),3);
assert.equal(s.visualPosition(48),35);
assert.equal(s.slotAtVisual(1),14);
assert.equal(s.slotAtVisual(3),16);
assert.equal(s.visualPosition(s.slotAtVisual(0.5)),0.5);
assert.deepEqual(s.visualRange(0,14),{start:0,end:1,compressed:true});
assert.deepEqual(s.visualRange(8,9),{start:0,end:1,compressed:true});
assert.deepEqual(s.visualRange(8,16),{start:0.5714285714285714,end:3,compressed:false});
assert.deepEqual(s.visualRange(14,16),{start:1,end:3,compressed:false});
assert.deepEqual(s.shifted({start:0,length:48},'dayEnd',1),{start:0,length:96});
assert.deepEqual(s.shifted({start:0,length:96},'dayStart',-1),{start:288,length:144});
assert.equal(typeof s.forEachSegment,'function');
const recurring={id:'repeat',start:9,length:2,days:[0,1]};
assert.deepEqual(s.split(recurring).map(({day,a,b,occurrenceDay})=>({day,a,b,occurrenceDay})),[
  {day:0,a:9,b:11,occurrenceDay:0},{day:1,a:9,b:11,occurrenceDay:1}
]);
assert.deepEqual(s.shifted(recurring,'dayEnd',1),{...recurring,start:9,days:[0,1,2]});
assert.deepEqual(s.shifted({...recurring,days:[1,2]},'dayStart',-1),{...recurring,start:9,days:[0,1,2]});
assert.deepEqual(s.shifted(recurring,undefined,2,1),{...recurring,start:59,days:[1,2]});
assert.equal(s.current([{title:'重复',segments:[recurring]}],58).active[0].occurrenceStart,57);
assert.equal(s.overlaps([], {start:0,length:50,days:[0,1]}),true);
assert.equal(s.hasOverlaps([{segments:[{id:'repeat',start:0,length:50,days:[0,1]}]}]),true);
assert.deepEqual(s.validate({version:2,timezone:'Asia/Shanghai',tasks:[{id:'task',title:'重复',color:'blue',segments:[{...recurring,id:'seg'}]}]})[0].segments[0],{id:'seg',start:9,length:2,days:[0,1]});
const reminderData=s.validate({version:2,timezone:'Asia/Shanghai',tasks:[{id:'task2',title:'提醒',color:'green',segments:[{id:'seg2',start:12,length:1,days:[0],remind:false}]}]});
assert.equal(reminderData[0].segments[0].remind,false);
const grouped=s.validate({version:2,timezone:'Asia/Shanghai',tasks:[{id:'group-task',title:'工作',color:'blue',category:'工作学习',groupId:'work',segments:[{id:'group-segment',start:16,length:4,days:[0]}]}]});
assert.equal(grouped[0].category,'工作学习');assert.equal(grouped[0].groupId,'work');
assert.deepEqual(s.shifted({start:42,length:4,days:[0]},'end',8),{start:42,length:6,days:[0]});
assert.deepEqual(s.shifted({start:42,length:4,days:[0]},'end',20),{start:42,length:6,days:[0]});
assert.deepEqual(s.shifted({start:42,length:4,days:[0]},undefined,8,0),{start:47,length:1,days:[0]});
assert.deepEqual(s.split(s.shifted({start:42,length:4,days:[0]},undefined,8,0)).map(({day,a,b})=>({day,a,b})),[{day:0,a:47,b:48}]);
// 半小时快捷调整：最短时长、日界、重复星期和跨午夜。
const quick={id:'quick',start:16,length:2,days:[0,2],remind:false};
assert.deepEqual(s.adjustBoundary(quick,'start',-1),{...quick,start:15,length:3});
assert.deepEqual(s.adjustBoundary(quick,'start',1),{...quick,start:17,length:1});
assert.deepEqual(s.adjustBoundary(quick,'end',-1),{...quick,length:1});
assert.deepEqual(s.adjustBoundary(quick,'end',1),{...quick,length:3});
assert.equal(s.adjustBoundary({...quick,length:1},'start',1),null);
assert.equal(s.adjustBoundary({...quick,length:1},'end',-1),null);
assert.equal(s.adjustBoundary({start:0,length:2,days:[0]},'start',-1),null);
assert.equal(s.adjustBoundary({start:47,length:1,days:[0]},'end',1),null);
assert.deepEqual(s.adjustBoundary({start:47,length:3,days:[0]},'start',-1),{start:46,length:4,days:[0]});
assert.deepEqual(s.adjustBoundary({start:47,length:3,days:[0]},'end',1),{start:47,length:4,days:[0]});
assert.deepEqual(s.adjustBoundary({start:335,length:3,days:[6]},'end',-1),{start:335,length:2,days:[6]});
assert.equal(s.adjustBoundary(quick,'move',1),null);
assert.equal(s.adjustBoundary(quick,'start',2),null);
// 临时待办只覆盖对应日期；每周模板保留，剩余区间按实际时刻显示。
const normal=[{id:'normal-task',title:'睡觉',color:'purple',segments:[{id:'normal-seg',start:48+21,length:11,days:[1,2],remind:true}]}];
const interview={id:'interview',title:'面试',color:'blue',dateKey:'2026-12-15',start:25,length:2,remind:true};
const original=JSON.stringify(normal),eventOriginal=JSON.stringify(interview);
const intervals=(rows)=>rows.map(({task,piece})=>[task.title,piece.a,piece.b]);
assert.deepEqual(intervals(s.agendaForDate(normal,[interview],'2026-12-15')),[['睡觉',21,25],['面试',25,27],['睡觉',27,32]]);
assert.deepEqual(intervals(s.agendaForDate(normal,[interview],'2026-12-16')),[['睡觉',21,32]]);
assert.deepEqual(intervals(s.agendaForDate(normal,[interview],'2026-12-22')),[['睡觉',21,32]]);
assert.deepEqual(intervals(s.agendaForDate(normal,[],'2026-12-15')),[['睡觉',21,32]]);
assert.equal(JSON.stringify(normal),original);assert.equal(JSON.stringify(interview),eventOriginal);
const regular=(start,length)=>s.agendaForDate(normal,[{...interview,start,length}],'2026-12-15').filter(row=>!row.oneOff).map(row=>[row.piece.a,row.piece.b]);
assert.deepEqual(regular(20,3),[[23,32]]); // 覆盖开头
assert.deepEqual(regular(30,4),[[21,30]]); // 覆盖结尾
assert.deepEqual(regular(20,13),[]); // 完全覆盖
assert.deepEqual(regular(21,11),[]); // 完全相同
assert.deepEqual(regular(19,2),[[21,32]]); // 相邻不覆盖
assert.deepEqual(regular(32,2),[[21,32]]);
const multiple=[{...interview,start:28,length:1},{...interview,id:'second',start:23,length:2},{...interview,id:'third',start:25,length:1}];
assert.deepEqual(s.agendaForDate(normal,multiple,'2026-12-15').filter(row=>!row.oneOff).map(row=>[row.piece.a,row.piece.b]),[[21,23],[26,28],[29,32]]);
assert.deepEqual(s.agendaForDate(normal,multiple,'2026-12-15').filter(row=>!row.oneOff).map(row=>[row.piece.first,row.piece.last,row.piece.cutStart,row.piece.cutEnd]),[[true,false,false,true],[false,false,true,true],[false,true,true,false]]);
const sundayNight=[{id:'night',title:'工作',segments:[{id:'night-seg',start:335,length:5,days:[6]}]}];
const mondayEvent={...interview,dateKey:'2026-12-21',start:1,length:2};
assert.deepEqual(intervals(s.agendaForDate(sundayNight,[mondayEvent],'2026-12-21')),[['工作',0,1],['面试',1,3],['工作',3,4]]);
assert.deepEqual(intervals(s.agendaForDate(sundayNight,[mondayEvent],'2026-12-20')),[['工作',47,48]]);
assert.deepEqual(intervals(s.agendaForDate(sundayNight,[mondayEvent],'2026-12-28')),[['工作',0,4]]);
const midnightEvent={...interview,dateKey:'2026-12-20',start:47,length:1};
assert.equal(s.agendaForDate(sundayNight,[midnightEvent],'2026-12-21')[0].piece.cutStart,true);
assert.equal(s.agendaForDate(sundayNight,[],'2026-12-21')[0].piece.cutStart,false);
// 每个保留的半小时既属于原日程，也不属于任何临时事项，且不重复。
for(let a=0;a<48;a++)for(let b=a+1;b<=48;b++){
  const rows=s.subtractPieces({a:21,b:32,first:true,last:true},[{start:a,length:b-a}]);
  const slots=rows.flatMap(row=>Array.from({length:row.b-row.a},(_,i)=>row.a+i));
  assert.deepEqual(slots,Array.from({length:11},(_,i)=>21+i).filter(slot=>slot<a||slot>=b));
}
console.log('逻辑测试通过');
