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
const S=k=>(setR.find(r=>r[0]===k)||[])[1];
const iso=v=>{if(typeof v==='number'){return new Date(Date.UTC(1899,11,30)+v*864e5).toISOString().slice(0,10)}const s=String(v||'');const m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);if(m){let y=+m[3];if(y>2400)y-=543;return y+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0')}return s.slice(0,10)};
const tasks=tasksR.filter(r=>r[3]).map(r=>({date:iso(r[0]),team:r[1],type:r[2],detail:r[3],owner:r[4]||'',pri:r[5]||'',due:iso(r[6]),status:r[7]||'',done:iso(r[8]),id:r[10]||''}));
const team=teamR.filter(r=>r[2]).map(r=>({nick:r[2],team:r[3],role:r[4],status:r[5],email:String(r[6]||'').trim()}));
const active=team.filter(p=>p.status==='Active');
const mgrEmails=usersR.filter(r=>/Admin|Manager/.test(r[2]||'')&&r[0]).map(r=>String(r[0]).trim());
const open=tasks.filter(t=>t.status!=='เสร็จ'),late=open.filter(t=>t.due&&t.due<today);
const daysAgo=n=>{const d=new Date(bkk);d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10)};
function stats(kind){const since=kind==='รายงานเดือน'?daysAgo(31):kind==='สรุปสัปดาห์'?daysAgo(7):today;
 const done=tasks.filter(t=>t.status==='เสร็จ'&&t.done>=since);
 return{today,kind,openTotal:open.length,overdue:late.length,dueToday:open.filter(t=>t.due===today).length,doneInPeriod:done.length,newInPeriod:tasks.filter(t=>t.date>=since).length,
  perPerson:active.map(p=>({n:p.nick,open:open.filter(t=>t.owner===p.nick).length,late:late.filter(t=>t.owner===p.nick).length,done:done.filter(t=>t.owner===p.nick).length})),
  overdueList:late.slice(0,30).map(t=>[t.id,t.detail,t.owner,t.due]),urgent:open.filter(t=>/ด่วน|สูง/.test(t.pri)).slice(0,20).map(t=>[t.detail,t.owner,t.due])}}
function plain(st){return[`งานค้าง ${st.openTotal} · เลยกำหนด ${st.overdue} · ครบกำหนดวันนี้ ${st.dueToday} · ปิดงานในช่วงนี้ ${st.doneInPeriod}`,
 ...st.perPerson.filter(p=>p.open||p.late).map(p=>`• ${p.n}: ค้าง ${p.open}${p.late?' (เลยกำหนด '+p.late+')':''}`)].join('\n')}
async function ai(st,extra){if(!E.OPENAI_API_KEY)return plain(st);
 try{const r=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+E.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({model:S('cronModel')||'gpt-4o-mini',messages:[
  {role:'system',content:'คุณคือผู้ช่วยหัวหน้าทีม CS/Community เขียนรายงาน "'+st.kind+'" ภาษาไทย กระชับ อ่านบนมือถือง่าย ใช้ bullet ไม่เกิน 12 บรรทัด ใช้เฉพาะตัวเลขที่ให้ ห้ามเดา ชี้จุดเสี่ยงและสิ่งที่ควรทำต่อ 1-3 ข้อ ไม่ต้องทักทาย'+(extra?' คำสั่งเพิ่มเติม: '+extra:'')},
  {role:'user',content:JSON.stringify(st)}]})});const j=await r.json();if(!r.ok)throw new Error(j.error?.message||r.status);return j.choices[0].message.content.trim()}
 catch(e){console.log('AI error',e.message);return plain(st)+'\n\n(⚠️ AI สรุปไม่ได้: '+String(e.message).slice(0,120)+' — ตรวจเครดิต/Key ใน GitHub Secrets)'}}
const mailer=E.GMAIL_USER&&E.GMAIL_APP_PASSWORD?nodemailer.createTransport({service:'gmail',auth:{user:E.GMAIL_USER,pass:E.GMAIL_APP_PASSWORD}}):null;
const escH=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'})[c]);
async function mail(to,subject,body){if(!mailer||!to.length)return 0;
 await mailer.sendMail({from:`Team Command Center <${E.GMAIL_USER}>`,to:E.GMAIL_USER,bcc:to.join(','),subject,text:body+'\n\n'+WEB,
  html:`<div style="font-family:Sarabun,Tahoma,sans-serif;font-size:15px"><div style="border-left:4px solid #F26522;padding-left:12px;white-space:pre-wrap">${escH(body)}</div><p><a href="${WEB}" style="color:#F26522">เปิด Team Command Center →</a></p></div>`});return to.length}
async function discord(msg){const h=S('discordWebhook');if(!h)return;await fetch(h,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({content:msg.slice(0,1900)})})}
const ICON={'สรุปเช้า':'☀️','สรุปเย็น':'🌙','สรุปสัปดาห์':'📊','รายงานเดือน':'📅','เตือนงานเลยกำหนด':'⏰','ข้อความกำหนดเอง':'📣'};
const dayOK=d=>({'ทุกวัน':true,'จันทร์–ศุกร์':dow>=1&&dow<=5,'ทุกอาทิตย์':dow===0,'ทุกจันทร์':dow===1,'ทุกอังคาร':dow===2,'ทุกพุธ':dow===3,'ทุกพฤหัส':dow===4,'ทุกศุกร์':dow===5,'ทุกเสาร์':dow===6,'วันที่ 1 ทุกเดือน':dom===1})[d];
const hm=v=>typeof v==='number'?new Date(Math.round((v%1)*864e5)).toISOString().slice(11,16):String(v||'').trim().slice(0,5).padStart(5,'0');
const mins=s=>+s.slice(0,2)*60+ +s.slice(3,5);
const upd=[];let sent=0;
for(let i=0;i<schR.length;i++){const r=schR[i];if(!r[0])continue;const row=i+3,now=r[8]==='ใช่';
 const at=hm(r[3]),last=typeof r[9]==='number'?new Date(Date.UTC(1899,11,30)+Math.round(r[9]*864e5)).toISOString().slice(0,16).replace('T',' '):String(r[9]||''),lag=mins(nowHM)-mins(at);
 const due=r[6]==='เปิด'&&dayOK(r[2])&&lag>=0&&lag<180&&!(last.slice(0,10)===today&&last.slice(11,16)>=at);
 if(!now&&!due)continue;
 try{const kind=r[1],ch=String(r[4]||''),rc=String(r[5]||''),extra=r[7]||'';const st=stats(kind);
  const title=`${ICON[kind]||'🔔'} ${r[0]} ${today}${now?' (ทดสอบ)':''}`;
  let body;if(kind==='ข้อความกำหนดเอง')body=extra||'(ไม่มีข้อความ)';else if(kind==='เตือนงานเลยกำหนด')body=late.length?late.slice(0,40).map(t=>`• ${t.detail} — ${t.owner||'ไม่ระบุ'} (ครบ ${t.due})`).join('\n'):'ไม่มีงานเลยกำหนด 👍';else body=await ai(st,extra);
  const em=n=>(team.find(p=>p.nick===n)||{}).email;
  if(/อีเมล/.test(ch)){
   if(rc==='เจ้าของงาน'){for(const p of active){if(!p.email)continue;const mine=open.filter(t=>t.owner===p.nick);if(!mine.length&&kind==='เตือนงานเลยกำหนด')continue;
     const ml=late.filter(t=>t.owner===p.nick);const b=(kind==='เตือนงานเลยกำหนด'?'':body+'\n\n')+`งานของ ${p.nick}: ค้าง ${mine.length}${ml.length?' · เลยกำหนด '+ml.length:''}\n`+mine.slice(0,20).map(t=>`• ${t.detail}${t.due?' (ครบ '+t.due+')':''}${t.due&&t.due<today?' ⚠️':''}`).join('\n');
     sent+=await mail([p.email],title,b)}}
   else{const to=rc==='ทั้งทีม'?active.map(p=>p.email):rc==='Manager + Admin'?mgrEmails:rc.replace(/^รายคน:\s*/,'').split(/\s*,\s*/).map(n=>n.includes('@')?n:em(n));sent+=await mail([...new Set(to.filter(Boolean))],title,body)}}
  if(/Discord/.test(ch))await discord(`**${title}**\n${body}`);
  upd.push({range:`'Schedules'!I${row}:J${row}`,values:[['',qs]]});console.log('ส่งแล้ว',r[0])}
 catch(e){console.log('ส่งไม่สำเร็จ',r[0],e.message);upd.push({range:`'Schedules'!K${row}`,values:[['ส่งไม่สำเร็จ '+stamp+': '+String(e.message).slice(0,150)]]})}}
const ci=setR.findIndex(r=>r[0]==='cronLast');
upd.push(ci>=0?{range:`'Settings'!B${ci+3}`,values:[[qs]]}:{range:`'Settings'!A${setR.length+3}:C${setR.length+3}`,values:[['cronLast',qs,'GitHub Actions ทำงานล่าสุด (อัตโนมัติ)']]});
await put(F.sys,upd);console.log('เสร็จ',stamp,'อีเมล',sent)
