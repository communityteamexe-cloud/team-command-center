// Team Command Center · ส่งแจ้งเตือนตามชีท Schedules (ไฟล์ระบบ Admin) · ไม่มีข้อมูลทีมในไฟล์นี้
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
const F={main:'1tnVRdBpljvghiGTUfnCkf_ufjOCiNDv9qNy08NJwivI',sys:'1oA3Abc294S87Aa8YNcR4jtg3IUnnYvnf0pgKfthpyMQ'};
const WEB='https://communityteamexe-cloud.github.io/team-command-center/';
const E=process.env;if(!E.GCP_SA_JSON){console.log('ยังไม่ได้ตั้ง GCP_SA_JSON');process.exit(0)}
const sa=JSON.parse(E.GCP_SA_JSON);
const b64=x=>Buffer.from(x).toString('base64url');
async function token(){const n=Math.floor(Date.now()/1e3),h=b64(JSON.stringify({alg:'RS256',typ:'JWT'})),c=b64(JSON.stringify({iss:sa.client_email,scope:'https://www.googleapis.com/auth/spreadsheets',aud:'https://oauth2.googleapis.com/token',iat:n,exp:n+3600}));
 const sig=crypto.sign('RSA-SHA256',Buffer.from(h+'.'+c),sa.private_key).toString('base64url');
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion='+h+'.'+c+'.'+sig});
 const j=await r.json();if(!j.access_token)throw new Error('Google auth: '+JSON.stringify(j));return j.access_token}
const TK=await token();
async function gs(id,path,opt={}){const r=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+id+path,{...opt,headers:{Authorization:'Bearer '+TK,'Content-Type':'application/json'}});const j=await r.json();if(!r.ok)throw new Error(JSON.stringify(j.error||j));return j}
async function get(id,ranges){const q=ranges.map(r=>'ranges='+encodeURIComponent(r)).join('&');return (await gs(id,'/values:batchGet?'+q+'&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER')).valueRanges.map(v=>v.values||[])}
const put=(id,data)=>gs(id,'/values:batchUpdate',{method:'POST',body:JSON.stringify({valueInputOption:'USER_ENTERED',data})});

// เวลาไทย
const bkk=new Date(Date.now()+7*36e5),today=bkk.toISOString().slice(0,10),nowHM=bkk.toISOString().slice(11,16),dow=bkk.getUTCDay(),dom=bkk.getUTCDate();
const stamp=today+' '+nowHM,qs="'"+stamp;
const [[tasksR,teamR],[usersR,schR,setR]]=await Promise.all([get(F.main,["'Tasks'!A3:L","'Team'!A3:H"]),get(F.sys,["'Users'!A3:F","'Schedules'!A3:K","'Settings'!A3:C"])]);
const opt=async(id,r)=>{try{return (await get(id,[r]))[0]}catch(e){console.log('ข้ามชีท',r,String(e.message).slice(0,80));return[]}};
const [holR,fbR,anR,recR,nqR]=await Promise.all([opt(F.main,"'Holidays'!A3:A"),opt(F.main,"'Feedback'!A3:H"),opt(F.main,"'Announce'!A3:G"),opt(F.sys,"'Recurring'!A3:J"),opt(F.sys,"'Notify_Queue'!A3:H")]);
const S=k=>(setR.find(r=>r[0]===k)||[])[1];
let setNext=setR.length+3;const setKey=(k,v,note)=>{const i=setR.findIndex(r=>r[0]===k);if(i>=0)return{range:`'Settings'!B${i+3}`,values:[[v]]};const r=setNext++;return{range:`'Settings'!A${r}:C${r}`,values:[[k,v,note||'']]}};
const iso=v=>{if(typeof v==='number'){return new Date(Date.UTC(1899,11,30)+v*864e5).toISOString().slice(0,10)}const s=String(v||'');const m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);if(m){let y=+m[3];if(y>2400)y-=543;return y+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0')}return s.slice(0,10)};
const tasks=tasksR.filter(r=>r[3]).map(r=>({date:iso(r[0]),team:r[1],type:r[2],detail:r[3],owner:r[4]||'',pri:r[5]||'',due:iso(r[6]),status:r[7]||'',done:iso(r[8]),id:r[10]||''}));
const team=teamR.filter(r=>r[2]).map(r=>({nick:r[2],team:r[3],role:r[4],status:r[5],email:String(r[6]||'').trim()}));
const active=team.filter(p=>p.status==='Active');
const mgrEmails=usersR.filter(r=>/Admin|Manager/.test(r[2]||'')&&r[0]).map(r=>String(r[0]).trim());
const open=tasks.filter(t=>t.status!=='เสร็จ'),late=open.filter(t=>t.due&&t.due<today);
const daysAgo=n=>{const d=new Date(bkk);d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10)};
function stats(kind){const since=kind==='รายงานเดือน'?daysAgo(31):kind==='สรุปสัปดาห์'?daysAgo(7):kind==='สรุปเช้า'?daysAgo(1):today;
 const done=tasks.filter(t=>t.status==='เสร็จ'&&t.done>=since);
 return{today,kind,openTotal:open.length,overdue:late.length,dueToday:open.filter(t=>t.due===today).length,doneInPeriod:done.length,newInPeriod:tasks.filter(t=>t.date>=since).length,
  perPerson:active.map(p=>({n:p.nick,open:open.filter(t=>t.owner===p.nick).length,late:late.filter(t=>t.owner===p.nick).length,done:done.filter(t=>t.owner===p.nick).length})),
  overdueList:late.slice(0,30).map(t=>[t.id,t.detail,t.owner,t.due]),urgent:open.filter(t=>/ด่วน|สูง/.test(t.pri)).slice(0,20).map(t=>[t.detail,t.owner,t.due])}}
function plain(st){return[`งานค้าง ${st.openTotal} · เลยกำหนด ${st.overdue} · ครบกำหนดวันนี้ ${st.dueToday} · ปิดงานในช่วงนี้ ${st.doneInPeriod}`,
 ...st.perPerson.filter(p=>p.open||p.late).map(p=>`• ${p.n}: ค้าง ${p.open}${p.late?' (เลยกำหนด '+p.late+')':''}`)].join('\n')}
async function ai(st,extra){if(!E.OPENAI_API_KEY)return null;
 try{const r=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+E.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({model:S('cronModel')||'gpt-4o-mini',messages:[
  {role:'system',content:'คุณคือผู้ช่วยหัวหน้าทีม CS/Community เขียนรายงาน "'+st.kind+'" ภาษาไทย กระชับ อ่านบนมือถือง่าย ใช้ bullet ไม่เกิน 12 บรรทัด ใช้เฉพาะตัวเลขที่ให้ ห้ามเดา ชี้จุดเสี่ยงและสิ่งที่ควรทำต่อ 1-3 ข้อ ไม่ต้องทักทาย'+(extra?' คำสั่งเพิ่มเติม: '+extra:'')},
  {role:'user',content:JSON.stringify(st)}]})});const j=await r.json();if(!r.ok)throw new Error(j.error?.message||r.status);return j.choices[0].message.content.trim()}
 catch(e){console.log('AI error',e.message);return null}}
const mailer=E.GMAIL_USER&&E.GMAIL_APP_PASSWORD?nodemailer.createTransport({service:'gmail',auth:{user:E.GMAIL_USER,pass:E.GMAIL_APP_PASSWORD}}):null;
const escH=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'})[c]);
async function mail(to,subject,text,html){if(!mailer||!to.length)return 0;
 await mailer.sendMail({from:`Team Command Center <${E.GMAIL_USER}>`,to:E.GMAIL_USER,bcc:to.join(','),subject,text:text+'\n\n'+WEB,html});return to.length}
const TD=['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'],TM=['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const thDate=`วัน${TD[dow]}ที่ ${dom} ${TM[bkk.getUTCMonth()]} ${bkk.getUTCFullYear()+543}`;
const lateDays=t=>Math.round((Date.parse(today)-Date.parse(t.due))/864e5);
const DONE_L={'สรุปเช้า':'ปิดงานตั้งแต่เมื่อวาน','สรุปเย็น':'ปิดงานวันนี้','สรุปสัปดาห์':'ปิดงาน 7 วัน','รายงานเดือน':'ปิดงาน 30 วัน'};
function tile(n,l,bg,fg){return`<td style="background:${bg};border-radius:10px;padding:14px 6px;text-align:center;width:25%"><div style="font-size:28px;font-weight:700;color:${fg}">${n}</div><div style="font-size:13px;color:#666">${l}</div></td>`}
function emailHTML({icon,name,kind,st,aiText,people,lateL,text,test}){
 const sec=(h,b)=>`<tr><td style="padding:16px 28px 4px"><div style="font-weight:700;font-size:16px;margin-bottom:8px">${h}</div>${b}</td></tr>`;
 const lines=s=>escH(s).replace(/\n/g,'<br>');
 return`<!DOCTYPE html><html><body style="margin:0;background:#eceff1;font-family:Sarabun,Tahoma,sans-serif;padding:20px 8px"><table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:14px;overflow:hidden">
<tr><td style="background:#111;padding:22px 28px"><div style="color:#F26522;font-size:13px;font-weight:700;letter-spacing:1px">TEAM COMMAND CENTER</div>
<div style="color:#fff;font-size:24px;font-weight:700;margin-top:4px">${icon} ${escH(name)}${test?' <span style="font-size:13px;color:#F26522">(ทดสอบ)</span>':''}</div><div style="color:#aaa;font-size:14px">${thDate} · ทีม CS + Community</div></td></tr>
${st?`<tr><td style="padding:22px 22px 8px"><table width="100%" cellpadding="0" cellspacing="6"><tr>${tile(st.openTotal,'งานค้าง','#FFF4EC','#111')}${tile(st.overdue,'เลยกำหนด','#FDECEC','#D93025')}${tile(st.dueToday,'ครบกำหนดวันนี้','#FFF8E1','#B26A00')}${tile(st.doneInPeriod,DONE_L[kind]||'ปิดงาน','#E8F5E9','#1E8E3E')}</tr></table></td></tr>`:''}
${aiText?`<tr><td style="padding:8px 28px"><div style="border-left:4px solid #F26522;background:#FAFAFA;border-radius:0 10px 10px 0;padding:14px 16px"><div style="font-weight:700;color:#F26522;margin-bottom:6px">🤖 AI สรุปและแนะนำ</div><div style="font-size:15px;color:#333;line-height:1.7">${lines(aiText)}</div></div></td></tr>`:''}
${text?`<tr><td style="padding:16px 28px 4px;font-size:15px;color:#333;line-height:1.8">${lines(text)}</td></tr>`:''}
${people&&people.length?sec('👥 งานรายคน',`<table width="100%" cellpadding="8" cellspacing="0" style="font-size:14px;border-collapse:collapse"><tr style="background:#111;color:#fff"><td>ชื่อ</td><td align="center">ค้าง</td><td align="center">เลยกำหนด</td><td align="center">เสร็จ</td></tr>${people.map((p,i)=>`<tr style="border-bottom:1px solid #eee${i%2?';background:#FAFAFA':''}"><td>${escH(p.n)}</td><td align="center">${p.open}</td><td align="center"${p.late?' style="color:#D93025;font-weight:700"':''}>${p.late}</td><td align="center">${p.done}</td></tr>`).join('')}</table>`):''}
${lateL&&lateL.length?sec('⏰ งานเลยกำหนด',`<div style="font-size:14px;line-height:1.9;color:#333">${lateL.slice(0,25).map(t=>`<span style="background:#FDECEC;color:#D93025;border-radius:6px;padding:1px 8px;font-size:12px">เลย ${lateDays(t)} วัน</span> ${escH(t.detail)} — ${escH(t.owner||'ไม่ระบุ')}`).join('<br>')}${lateL.length>25?`<br><span style="color:#888">และอีก ${lateL.length-25} งาน</span>`:''}</div>`):''}
<tr><td align="center" style="padding:24px 28px"><a href="${WEB}" style="display:inline-block;background:#F26522;color:#111;font-weight:700;text-decoration:none;padding:12px 28px;border-radius:10px">เปิด Team Command Center →</a></td></tr>
<tr><td style="background:#F5F5F5;padding:14px 28px;font-size:12px;color:#888;text-align:center">ส่งอัตโนมัติจาก Team Command Center · ตั้งค่าการแจ้งเตือนได้ที่ Dev Tool › ตั้งเวลาแจ้งเตือน</td></tr>
</table></td></tr></table></body></html>`}
async function discord(msg){const h=S('discordWebhook');if(!h)return;await fetch(h,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({content:msg.slice(0,1900)})})}
const ICON={'สรุปบั๊กสัปดาห์':'🐞','งานใหม่':'📌','ส่งต่อกะ':'📥','ประกาศ':'📣','ขอลา':'🗓️','สรุปเช้า':'☀️','สรุปเย็น':'🌙','สรุปสัปดาห์':'📊','รายงานเดือน':'📅','เตือนงานเลยกำหนด':'⏰','ข้อความกำหนดเอง':'📣'};
const dayOK=d=>({'ทุกวัน':true,'จันทร์–ศุกร์':dow>=1&&dow<=5,'ทุกอาทิตย์':dow===0,'ทุกจันทร์':dow===1,'ทุกอังคาร':dow===2,'ทุกพุธ':dow===3,'ทุกพฤหัส':dow===4,'ทุกศุกร์':dow===5,'ทุกเสาร์':dow===6,'วันที่ 1 ทุกเดือน':dom===1})[d];
const hm=v=>typeof v==='number'?new Date(Math.round((v%1)*864e5)).toISOString().slice(11,16):String(v||'').trim().slice(0,5).padStart(5,'0');
const mins=s=>+s.slice(0,2)*60+ +s.slice(3,5);
function bugText(){const since=daysAgo(7),G={};
 for(const r of fbR){if(!r[2])continue;const d=iso(r[0]);if(d<since)continue;const k=String(r[2]).trim().toLowerCase();const g=G[k]=G[k]||{t:String(r[2]).trim(),type:r[1]||'',n:0,pl:0,st:new Set()};g.n++;g.pl+=+r[4]||0;if(r[5])g.st.add(r[5])}
 const L=Object.values(G).sort((a,b)=>b.pl-a.pl||b.n-a.n);if(!L.length)return 'สัปดาห์นี้ไม่มีรายงาน Bug / Feedback ใหม่ 👍';
 return `สรุป Feedback & Bug 7 วันล่าสุด (${since} ถึง ${today}) รวม ${L.reduce((a,g)=>a+g.n,0)} รายการ\n`+L.slice(0,25).map((g,i)=>`${i+1}. ${g.type==='Bug'?'🐞':'💬'} ${g.t} · แจ้ง ${g.n} ครั้ง · ผู้เล่น ${g.pl} คน · ${[...g.st].join('/')}`).join('\n')+'\n\nดูรายละเอียดและให้ AI จัดกลุ่มเรื่องซ้ำได้ที่เมนู Feedback & Bug Hub'}
const upd=[];let sent=0;
for(let i=0;i<schR.length;i++){const r=schR[i];if(!r[0])continue;const row=i+3,now=r[8]==='ใช่';
 const at=hm(r[3]),last=typeof r[9]==='number'?new Date(Date.UTC(1899,11,30)+Math.round(r[9]*864e5)).toISOString().slice(0,16).replace('T',' '):String(r[9]||''),lag=mins(nowHM)-mins(at);
 const due=r[6]==='เปิด'&&dayOK(r[2])&&lag>=0&&lag<180&&!(last.slice(0,10)===today&&last.slice(11,16)>=at);
 if(!now&&!due)continue;
 try{const kind=r[1],ch=String(r[4]||''),rc=String(r[5]||''),extra=r[7]||'';const st=stats(kind);
  const icon=ICON[kind]||'🔔',title=`${icon} ${r[0]} ${today}${now?' (ทดสอบ)':''}`,isRep=!['ข้อความกำหนดเอง','เตือนงานเลยกำหนด','สรุปบั๊กสัปดาห์'].includes(kind);
  const aiText=isRep?await ai(st,extra):null;
  const body=kind==='สรุปบั๊กสัปดาห์'?bugText():kind==='ข้อความกำหนดเอง'?(extra||'(ไม่มีข้อความ)'):kind==='เตือนงานเลยกำหนด'?(late.length?late.slice(0,40).map(t=>`• ${t.detail} — ${t.owner||'ไม่ระบุ'} (ครบ ${t.due})`).join('\n'):'ไม่มีงานเลยกำหนด 👍'):[aiText,plain(st)].filter(Boolean).join('\n\n');
  const base={icon,name:r[0],kind,test:now};
  const H=o=>emailHTML({...base,...o});
  const em=n=>/@/.test(n)?n:(team.find(p=>p.nick===n)||{}).email;
  if(/อีเมล/.test(ch)){
   if(rc==='เจ้าของงาน'){for(const p of active){if(!p.email)continue;const mine=open.filter(t=>t.owner===p.nick),ml=late.filter(t=>t.owner===p.nick);if(!mine.length&&kind==='เตือนงานเลยกำหนด')continue;
     const me=st.perPerson.find(x=>x.n===p.nick);const txt=`งานของ ${p.nick}: ค้าง ${mine.length}${ml.length?' · เลยกำหนด '+ml.length:''}\n`+mine.slice(0,20).map(t=>`• ${t.detail}${t.due?' (ครบ '+t.due+')':''}`).join('\n');
     sent+=await mail([p.email],title,(kind==='เตือนงานเลยกำหนด'?'':body+'\n\n')+txt,H(kind==='เตือนงานเลยกำหนด'?{lateL:ml,text:mine.length?'':'ไม่มีงานค้าง 👍'}:{st,aiText,people:me?[me]:[],lateL:ml,text:kind==='ข้อความกำหนดเอง'?body:''}))}}
   else{const to=rc==='ทั้งทีม'?active.map(p=>p.email):rc==='Manager + Admin'?mgrEmails:rc.replace(/^รายคน:\s*/,'').split(/\s*,\s*/).map(n=>n.includes('@')?n:em(n));
    const html=kind==='ข้อความกำหนดเอง'||kind==='สรุปบั๊กสัปดาห์'?H({text:body}):kind==='เตือนงานเลยกำหนด'?H({lateL:late,text:late.length?'':'ไม่มีงานเลยกำหนด 👍'}):H({st,aiText,people:st.perPerson.filter(p=>p.open||p.late||p.done),lateL:late});
    sent+=await mail([...new Set(to.filter(Boolean))],title,body,html)}}
  if(/Discord/.test(ch))await discord(`**${title}**\n${body}`);
  upd.push({range:`'Schedules'!I${row}:J${row}`,values:[['',qs]]});console.log('ส่งแล้ว',r[0])}
 catch(e){console.log('ส่งไม่สำเร็จ',r[0],e.message);upd.push({range:`'Schedules'!K${row}`,values:[['ส่งไม่สำเร็จ '+stamp+': '+String(e.message).slice(0,150)]]})}}

// ===== v1.7 งานประจำ: สร้างงานทุกเช้า (หลัง 07:00) ข้ามวันหยุด =====
const updMain=[];
const hol=new Set(holR.map(r=>iso(r[0])));
if(nowHM>='07:00'&&!hol.has(today)&&recR.length){
 const free=[];tasksR.forEach((r,i)=>{if(!(r||[])[3]&&!(r||[])[4])free.push(i+3)});let tail=tasksR.length+3;const nextRow=()=>free.length?free.shift():tail++;
 const dayName=String(TD[dow]);
 for(let i=0;i<recR.length;i++){const r=recR[i];if(!r[0]||r[7]==='หยุด'||iso(r[8])===today)continue;
  const rd=String(r[5]||''),dv=String(r[6]||'').replace(/^วัน/,'').trim();
  const ok=rd==='ทุกวัน'||(rd==='จ–ศ'&&dow>=1&&dow<=5)||(rd==='ทุกสัปดาห์'&&dv&&(dayName.startsWith(dv)||dv.startsWith(dayName)))||(rd==='ทุกเดือน'&&+dv===dom);
  if(!ok)continue;const row=nextRow(),id='R'+today.slice(2).replace(/-/g,'')+'-'+crypto.randomBytes(2).toString('hex').toUpperCase();
  updMain.push({range:`'Tasks'!A${row}:I${row}`,values:[[today,r[1]||'',r[2]||'',r[0],r[3]||'',r[4]||'ปกติ',today,'ยังไม่เริ่ม','']]},{range:`'Tasks'!K${row}:L${row}`,values:[[id,'🔁 งานประจำ'+(r[9]?'\n'+r[9]:'')]]});
  upd.push({range:`'Recurring'!I${i+3}`,values:[["'"+today]]});console.log('สร้างงานประจำ',r[0])}}

// ===== v1.7 คิวอีเมลทันที (Notify_Queue) =====
const em2=n=>/@/.test(n)?n:(team.find(p=>p.nick===n)||{}).email;
for(let i=0;i<nqR.length;i++){const r=nqR[i];if(!r||r[5]!=='รอส่ง')continue;const row=i+3,kind=String(r[1]||''),dest=String(r[2]||'');
 const to=[...new Set((dest==='ทั้งทีม'?active.map(p=>p.email):dest==='Manager + Admin'?mgrEmails:dest.split(/\s*,\s*/).map(em2)).filter(Boolean))];
 try{if(!to.length)throw new Error('ไม่พบอีเมลผู้รับ ('+dest+')');
  sent+=await mail(to,String(r[3]||kind),String(r[4]||''),emailHTML({icon:ICON[kind]||'🔔',name:String(r[3]||kind).replace(/^\S+\s/,''),kind,text:String(r[4]||'')}));
  upd.push({range:`'Notify_Queue'!F${row}:G${row}`,values:[['ส่งแล้ว',qs]]})}
 catch(e){upd.push({range:`'Notify_Queue'!F${row}:H${row}`,values:[['ไม่สำเร็จ',qs,String(e.message).slice(0,150)]]})}}

// ===== v1.7 เตือนประกาศที่ยังไม่รับทราบ (เช้าวันทำการถัดไป หลัง 09:00 วันละครั้ง) =====
if(S('notifyAnnounce')!=='ปิด'&&nowHM>='09:00'&&dow>=1&&dow<=5&&iso(S('annRemindLast'))!==today){
 const from=daysAgo(dow===1?3:1);
 for(const r of anR){const d=iso(r[0]);if(!r[1]||d<from||d>=today)continue;const read=String(r[5]||'').split(',').map(x=>x.trim());
  const to=active.filter(p=>p.email&&!read.includes(p.nick)&&p.nick!==r[4]).map(p=>p.email);if(!to.length)continue;
  sent+=await mail(to,'⏰ เตือน: ยังไม่ได้รับทราบประกาศ "'+r[1]+'"',String(r[2]||'')+'\n\nกดรับทราบที่เมนู ประกาศทีม',emailHTML({icon:'📣',name:'ยังไม่ได้รับทราบประกาศ',kind:'ประกาศ',text:'หัวข้อ: '+r[1]+'\n\n'+(r[2]||'')+'\n\nกดรับทราบที่เมนู ประกาศทีม'}))}
 upd.push(setKey('annRemindLast',qs,'เตือนประกาศล่าสุด (อัตโนมัติ)'))}

upd.push(setKey('cronLast',qs,'GitHub Actions ทำงานล่าสุด (อัตโนมัติ)'));
if(updMain.length)await put(F.main,updMain);
await put(F.sys,upd);console.log('เสร็จ',stamp,'อีเมล',sent)
