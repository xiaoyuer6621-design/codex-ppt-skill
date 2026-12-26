using System;
using System.Drawing;
using System.Windows.Forms;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Security.Cryptography;
using System.Reflection;
[assembly: AssemblyTitle("比赛文件智能采集助手")]
[assembly: AssemblyProduct("ContestDesk")]
[assembly: AssemblyVersion("2.3.1.0")]
class Desk : ApplicationContext {
 static string home = Path.GetDirectoryName(Application.ExecutablePath);
 static string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"ContestDesk");
 static string title = "比赛文件智能采集助手";
 static string log = Path.Combine(data,"startup.log");
 static object sync = new object();
 static void Note(string s){try{lock(sync){File.AppendAllText(log,DateTime.Now.ToString("s")+" "+s+Environment.NewLine);}}catch{}}
 static void Error(string s){Note(s); MessageBox.Show(s+"\r\n\r\n诊断文件位于\r\n"+log,title,MessageBoxButtons.OK,MessageBoxIcon.Warning);}
 [STAThread] static int Main(string[] args) {
   string op=args.Length==0?"":args[0];
   if(op=="--seal" || op=="--unseal"){
     try {
       byte[] b=Convert.FromBase64String(Console.In.ReadToEnd().Trim());
       byte[] r=op=="--seal"?ProtectedData.Protect(b,null,DataProtectionScope.CurrentUser):ProtectedData.Unprotect(b,null,DataProtectionScope.CurrentUser);
       Console.Out.Write(Convert.ToBase64String(r));return 0;
     } catch{return 2;}
   }
   try {
     Directory.CreateDirectory(data);
     if(op=="--test")return new Desk(true,false).result;
     bool first;
     using(var guard=new Mutex(true,@"Local\ContestDesk_10",out first)){
       if(!first){using(var signal=EventWaitHandle.OpenExisting(@"Local\ContestDesk_Show")){signal.Set();}return 0;}
       Application.EnableVisualStyles();
       Application.SetCompatibleTextRenderingDefault(false);
       using(var d=new Desk(false,op=="--auto")) Application.Run(d);
       GC.KeepAlive(guard);
     }
     return 0;
   } catch(Exception ex){if(op=="--test") Note(ex.ToString());else Error("程序没有成功启动。请完整解压到本地目录，并确认所有文件都在。\r\n"+ex.Message);return 1;}
 }
 Process worker;
 NotifyIcon tray;
 string url="";
 bool stopping=false,openLater;
 EventWaitHandle show;
 System.Windows.Forms.Timer timer;
 int ticks=0; public int result=1;
 public Desk(bool test, bool auto) {
   if(!test) show=new EventWaitHandle(false,EventResetMode.AutoReset,@"Local\ContestDesk_Show");
   openLater=!auto;
   var app=Path.Combine(home,"app");
   var psi=new ProcessStartInfo(Path.Combine(app,"node.exe"),"--no-warnings server.js"+(test?" --test":"")){
      UseShellExecute=false, CreateNoWindow=true,WorkingDirectory=app,
      RedirectStandardInput=true,RedirectStandardOutput=true, RedirectStandardError=true,
      StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8
   };
   psi.EnvironmentVariables["CONTEST_EXE"]=Application.ExecutablePath;
   psi.EnvironmentVariables["CONTEST_DATA"]=test?Path.Combine(data,"smoke"):data;
   psi.EnvironmentVariables.Remove("NODE_OPTIONS");
   psi.EnvironmentVariables.Remove("NODE_PATH");
   worker=new Process();worker.StartInfo=psi;
   worker.ErrorDataReceived+=(s,e)=>{if(!string.IsNullOrWhiteSpace(e.Data))Note(e.Data);};
   worker.Start(); worker.BeginErrorReadLine();
   if(test){ string msg=worker.StandardOutput.ReadToEnd();worker.WaitForExit();Note(msg);result=(worker.ExitCode==0&&msg.Contains("PASS"))?0:1;return; }
   var m=new ContextMenuStrip();
   m.Items.Add("打开工作台", null,(s,e)=>Open());
   m.Items.Add("本机数据目录",null,(s,e)=>Process.Start("explorer.exe","\""+data+"\""));
   m.Items.Add("退出并停止定时任务",null,(s,e)=>Quit());
   tray=new NotifyIcon(){Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath),Text=title+" · 启动中",Visible=true,ContextMenuStrip=m};
   tray.DoubleClick+=(s,e)=>Open();
   worker.OutputDataReceived+=(s,e)=>{
      string line=e.Data??"";
      if(line.StartsWith("READY http://127.0.0.1:")){url=line.Substring(6);}
      if(line.StartsWith("NOTICE ")){try{tray.ShowBalloonTip(6000,title,line.Substring(7),ToolTipIcon.Info);}catch{}}
   };
   worker.BeginOutputReadLine();
   timer=new System.Windows.Forms.Timer(){Interval=350};
   timer.Tick+=(s,e)=>{
      if(stopping)return;
      if(worker.HasExited || (++ticks>170 && url=="")){
        timer.Stop();Error("本地服务异常退出或未能启动。请查看诊断文件，确认安全软件没有隔离 app 目录中的文件。");Quit();return;
      }
      if(show.WaitOne(0))openLater=true;
      if(url!=""){tray.Text=title+" · 双击打开";if(openLater)Open();}
   };
   timer.Start();
 }
 void Open(){
   if(url==""){openLater=true;return;}
   openLater=false;
   try {
     string edge=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),@"Microsoft\Edge\Application\msedge.exe");
     if(File.Exists(edge))Process.Start(edge,"--app=\""+url+"\" --window-size=1240,850");
     else Process.Start(new ProcessStartInfo(url){UseShellExecute=true});
   } catch(Exception e){Error("打开工作台失败。"+e.Message);}
 }
 void Quit(){
   if(stopping)return;stopping=true;
   timer.Stop();tray.Visible=false;tray.Dispose();show.Dispose();
   try{worker.StandardInput.Close();if(!worker.WaitForExit(8000))worker.Kill();}catch{}
   ExitThread();
 }
}
