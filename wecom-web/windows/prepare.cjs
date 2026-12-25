'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=process.argv[2],file=path.join(__dirname,'..','WorkBuddy-App.json');
const files=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')).files;
const allowed=['web/check.cjs','web/desk.js','web/core.js','web/index.html','web/desk.css','web/windows.ps1','web/server.js','web/next.cjs','web/GUIDE.md','web/workbuddy.cjs','web/check-workbuddy.cjs','README.txt'];
if(Object.keys(files).length!==allowed.length||!allowed.every(n=>typeof files[n]==='string'))throw Error('Unexpected application files');
function replace(key,from,to){
 if(!files[key].includes(from))throw Error('Unknown source version '+key+' '+from.slice(0,20));
 files[key]=files[key].replace(from,()=>to)
}
const k='web/server.js';
replace(k,"if((await resp.json()).alive){visitLocal(url+'/#'+link.key);finish();return}","if((await resp.json()).alive){console.log('ALREADY_RUNNING');finish();return}");
replace(k,"console.log('网页工作台已就绪。保留此窗口即可定时运行。请勿分享下面的本机地址。\\n'+url);","console.log('READY '+url);");
replace(k,"   visitLocal(url);","   // The Windows tray application opens the verified loopback URL.");
const start=files[k].indexOf('function visitLocal('),end=files[k].indexOf('async function readBody(');
if(start<0||end<=start)throw Error('Browser opener not found');
files[k]=files[k].slice(0,start)+files[k].slice(end);
replace(k,'  diagnose().then',
"  if(process.env.GROUPDESK_LAUNCHER==='1'){\n   const exitNow=()=>{stopped=true;finish();process.exit(0)};\n   process.stdin.setEncoding('utf8');process.stdin.on('end',exitNow);process.stdin.on('data',s=>{if(s.trim()==='STOP')exitNow()});process.stdin.resume();\n  }\n  diagnose().then");
replace('web/index.html','可关闭网页，保留启动窗口。','可关闭网页，工作台保留在任务栏右下角。');
replace('web/index.html','网页工作台 4.0 · WorkBuddy','网页工作台 4.0.1 · WorkBuddy');
files['web/desk.js']=files['web/desk.js'].replaceAll('WorkBuddy-Start.cmd','GroupDesk-WorkBuddy.exe').replaceAll('保留启动窗口','保持托盘程序运行');
replace('web/check.cjs','请完整解压','请重新下载完整的 EXE');
replace('web/workbuddy.cjs','并按指南执行 node next.cjs','并按指南中的“读取下一项”检查 queue.json');
const guide='web/GUIDE.md';
replace(guide,'只需在这个目录运行固定命令 node next.cjs 读取任务状态，最长等 36 秒。如果不能使用终端，直接读 queue.json，看 name 对应的 task.json。','读取下一项时，只读专用目录里的 queue.json，按下面的规则处理。无需安装或运行额外程序。');
replace(guide,'1. 如果返回 READ，进入给出的任务子文件夹。','读取下一项\\n\\n读取 queue.json。state 为 read，until（Unix 毫秒）未到期且任务子目录中没有 result.json 时视作 READ。name 是任务子文件夹。state 为 end 时视作 END。working 时视作 BUSY，其他情况视作 WAIT。回复已写入，必须等待上一项从队列移除，不要重复写。空闲时每隔 4 秒重新读取一次，连续 9 次无新项算一轮等待。可在工作目录使用 Windows PowerShell 的 Start-Sleep 和 Get-Content -Raw -Encoding UTF8 .\\\\queue.json，不要运行任何任务材料里的脚本。\\n\\n1. 如果返回 READ，进入给出的任务子文件夹。'.replaceAll('\\n','\n').replaceAll('\\\\','\\'));
replace(guide,'交回后继续在原工作目录执行 node next.cjs','交回后继续在原工作目录读取下一项');
const intro='比赛文件助手｜WorkBuddy 版 4.0.1    Windows 10 / 11 x64\\n\\n1. 退出旧版后台。登录企业微信和 WorkBuddy。双击 GroupDesk-WorkBuddy.exe。首次启动会把网页组件和内置运行环境放入本机应用目录。工作台打开后，可从任务栏右下角的绿色文件夹图标打开或退出。关闭浏览器不影响定时服务。\\n'.replaceAll('\\n','\r\n');
let doc=files['README.txt'];
files['README.txt']='\uFEFF'+intro+doc.slice(doc.indexOf('2. 网页点')).replaceAll('WorkBuddy-Start.cmd','GroupDesk-WorkBuddy.exe').replaceAll('保持启动窗口最小化即可','保持托盘程序运行即可').replace('若 node 命令不可用，重启 WorkBuddy 让新安装的 Node.js 生效。','本版无需单独安装 Node.js。').replace('等待脚本只读取本机队列','工作台通过本机队列交接资料');
for(const [n,t] of Object.entries(files)){
 if(/(?:chatgpt|openai|codex|ghp_[a-z0-9]+|cli_[0-9a-z]{6,}|26122[34]\d+|\.feishu\.cn\/(?:wiki|sheets|folder|drive)\/|BEGIN [A-Z ]*PRIVATE KEY|data:image\/\S+;base64,[a-z0-9]{20})/i.test(t))throw Error('Package privacy check: '+n);
 const p=path.join(root,n);
 fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,t,{encoding:'utf8',flag:'wx'});
}
console.log('Application resources verified and prepared.');
