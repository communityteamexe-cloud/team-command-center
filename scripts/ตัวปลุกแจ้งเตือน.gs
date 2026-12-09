/**
 * Team Command Center · ตัวปลุกระบบแจ้งเตือน (วางใน Apps Script ของไฟล์ "ระบบ Admin")
 * ทำหน้าที่อย่างเดียว: สั่ง GitHub ให้รันระบบแจ้งเตือน (notify.yml) ทุก 10 นาที ตรงเวลา
 * ไม่อ่าน/ไม่แก้ข้อมูลในชีท · กุญแจ GitHub เก็บใน Script Properties ชื่อ GH_TOKEN
 * ติดตั้ง: กด Run ฟังก์ชัน setup ครั้งเดียว (Google จะขออนุญาต)
 */
const REPO = 'communityteamexe-cloud/team-command-center';
const WORKFLOW = 'notify.yml';

function wake() {
  const t = PropertiesService.getScriptProperties().getProperty('GH_TOKEN');
  if (!t) throw new Error('ยังไม่ได้ใส่ GH_TOKEN ใน Project Settings › Script Properties');
  const r = UrlFetchApp.fetch('https://api.github.com/repos/' + REPO + '/actions/workflows/' + WORKFLOW + '/dispatches', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + t, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    payload: JSON.stringify({ ref: 'main' }),
    muteHttpExceptions: true
  });
  if (r.getResponseCode() !== 204) throw new Error('GitHub ตอบ ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
}

function setup() {
  ScriptApp.getProjectTriggers().filter(x => x.getHandlerFunction() === 'wake').forEach(x => ScriptApp.deleteTrigger(x));
  ScriptApp.newTrigger('wake').timeBased().everyMinutes(10).create();
  wake();
  console.log('ตั้งตัวปลุกทุก 10 นาทีแล้ว และสั่งรันทดสอบ 1 ครั้ง');
}
