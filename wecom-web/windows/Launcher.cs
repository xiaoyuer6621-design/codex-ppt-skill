using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
[assembly: AssemblyTitle("比赛文件助手 · WorkBuddy")]
[assembly: AssemblyProduct("GroupDesk WorkBuddy")]
[assembly: AssemblyDescription("本机网页工作台和定时服务")]
[assembly: AssemblyVersion("4.0.1.0")]
[assembly: AssemblyFileVersion("4.0.1.0")]
internal sealed class GroupDesk : ApplicationContext {
 const string Title="比赛文件助手 · WorkBuddy";
 static readonly string Local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
 static readonly string Base=Path.Combine(Local,"GroupDeskWB");
 static bool verify;
 static string name;
 static string Log {get{return Path.Combine(Base,verify?"verify.log":"launcher.log");}}
 static void Note(string message){
  try {File.AppendAllText(Log,DateTime.Now.ToString("s")+" "+message+Environment.NewLine,Encoding.UTF8);}catch{}
 }
 static void Warn(string message){
  Note(message);
  if(!verify)MessageBox.Show(message,Title,MessageBoxButtons.OK,MessageBoxIcon.Warning);
 }
 static void EnsureDir(string folder){
  Directory.CreateDirectory(folder);
  if((File.GetAttributes(folder)&FileAttributes.ReparsePoint)!=0)throw new IOException("程序目录不能使用符号链接。");
 }
 static string Digest(Stream src){
  using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(src)).Replace("-","").ToLowerInvariant();
 }
 static string Prepare(){
  Assembly asm=Assembly.GetExecutingAssembly();
  var manifest=new Dictionary<string,string>(StringComparer.Ordinal);
  string tag;
  using(var src=asm.GetManifestResourceStream("GroupDesk.Manifest")){
   tag=Digest(src).Substring(0,16);src.Position=0;
   using(var r=new StreamReader(src,Encoding.UTF8)){
    string line;
    while((line=r.ReadLine())!=null){
     if(line.Length==0)continue;
     if(!Regex.IsMatch(line,@"\A[0-9a-f]{64} (web/)?[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+\z"))throw new InvalidDataException("程序清单格式有误。");
     manifest.Add(line.Substring(65),line.Substring(0,64));
    }
   }
  }
  var root=Path.Combine(Base,"WorkBuddy-"+tag);
  EnsureDir(root);EnsureDir(Path.Combine(root,"web"));
  using(Stream stream=asm.GetManifestResourceStream("GroupDesk.Payload"))
  using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)){
   foreach(var entry in zip.Entries){
    var n=entry.FullName.Replace('\\','/');
    if(n=="web/")continue;
    string expected;
    if(!manifest.TryGetValue(n,out expected))throw new InvalidDataException("组件名称未通过检查。");
    var dest=Path.Combine(root,n.Replace('/','\\'));
    if(!File.Exists(dest)){
     string tmp=dest+"."+Guid.NewGuid().ToString("N")+".tmp";
     try{
      using(var data=entry.Open())using(var file=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){data.CopyTo(file);}
      using(var body=File.OpenRead(tmp))if(Digest(body)!=expected)throw new InvalidDataException("组件解包校验失败，请重新下载。");
      File.Move(tmp,dest);
     }finally{if(File.Exists(tmp))File.Delete(tmp);}
    }
    if((File.GetAttributes(dest)&FileAttributes.ReparsePoint)!=0)throw new IOException("程序文件路径无效。");
    using(var file=File.OpenRead(dest))if(Digest(file)!=expected)throw new InvalidDataException("已安装的程序文件已变更，启动已停止。请检查 "+dest);
    manifest.Remove(n);
   }
  }
  if(manifest.Count!=0)throw new InvalidDataException("安装包不完整，请重新下载。");
  return Path.Combine(root,"web");
 }
 [STAThread] static int Main(string[] args){
  verify=args.Length==1&&args[0]=="--verify";
  name=@"Local\GroupDeskWorkBuddy401"+(verify?"Verify":"");
  try{
   EnsureDir(Base);
   bool first;
   using(var mutex=new Mutex(true,name,out first)){
    if(!first){
     for(int i=0;i<20;i++){
      try{using(var open=EventWaitHandle.OpenExisting(name+"Open"))open.Set();return 0;}
      catch(WaitHandleCannotBeOpenedException){Thread.Sleep(150);}
     }
     Warn("工作台正在启动。请稍等，或双击任务栏右下角的绿色文件夹图标。");return 2;
    }
    using(var signal=new EventWaitHandle(false,EventResetMode.AutoReset,name+"Open")){
     Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
     string web;
     using(var box=new Form()){
      if(!verify){
       box.Text=Title;box.StartPosition=FormStartPosition.CenterScreen;box.ClientSize=new Size(370,92);box.FormBorderStyle=FormBorderStyle.FixedDialog;
       box.ControlBox=false;box.BackColor=Color.White;
       var label=new Label();label.Text="正在准备网页工作台，请稍候…";label.Font=new Font("Microsoft YaHei UI",11);label.ForeColor=Color.FromArgb(17,102,87);label.SetBounds(25,18,330,32);
       var bar=new ProgressBar();bar.Style=ProgressBarStyle.Marquee;bar.SetBounds(25,55,320,8);
       box.Controls.Add(label);box.Controls.Add(bar);box.Show();box.Refresh();Application.DoEvents();
      }
      web=Prepare();
     }
     using(var context=new GroupDesk(web,signal)){Application.Run(context);}
    }
    GC.KeepAlive(mutex);
   }
   return 0;
  }catch(Exception ex){Warn("工作台启动失败。\r\n"+ex.Message);return 1;}
 }
 Process worker;
 NotifyIcon tray;
 System.Windows.Forms.Timer timer;
 EventWaitHandle signal;
 volatile string url;
 volatile bool conflict;
 bool ending=false,opened=false;
 int ticks;
 GroupDesk(string web,EventWaitHandle show){
  signal=show;
  var psi=new ProcessStartInfo(Path.Combine(web,"node.exe"),"server.js");
  psi.WorkingDirectory=web;psi.UseShellExecute=false;psi.CreateNoWindow=true;
  psi.RedirectStandardInput=true;psi.RedirectStandardOutput=true;psi.RedirectStandardError=true;
  psi.StandardOutputEncoding=Encoding.UTF8;psi.StandardErrorEncoding=Encoding.UTF8;
  psi.EnvironmentVariables.Remove("NODE_OPTIONS");psi.EnvironmentVariables.Remove("NODE_PATH");
  psi.EnvironmentVariables["GROUPDESK_LAUNCHER"]="1";
  if(verify)psi.EnvironmentVariables["LOCALAPPDATA"]=Path.Combine(Base,"Verification");
  worker=new Process();worker.StartInfo=psi;
  worker.OutputDataReceived+=(s,e)=>{
   var line=e.Data??"";
   if(Regex.IsMatch(line,@"\AREADY http://127\.0\.0\.1:[0-9]{1,5}/#[a-f0-9]{64}\z"))url=line.Substring(6);
   if(line=="ALREADY_RUNNING")conflict=true;
  };
  worker.ErrorDataReceived+=(s,e)=>{if(!String.IsNullOrEmpty(e.Data))Note("本机服务返回诊断信息。");};
  worker.Start();worker.BeginOutputReadLine();worker.BeginErrorReadLine();
  if(!verify){
   var menu=new ContextMenuStrip();
   menu.Items.Add("打开工作台",null,(s,e)=>Open());
   menu.Items.Add("查看使用说明",null,(s,e)=>{try{Process.Start(new ProcessStartInfo(Path.Combine(Path.GetDirectoryName(web),"README.txt")){UseShellExecute=true});}catch{Warn("请在网页点击“查看使用步骤”。");}});
   menu.Items.Add(new ToolStripSeparator());
   menu.Items.Add("退出并停止定时服务",null,(s,e)=>Quit());
   tray=new NotifyIcon();tray.Text=Title;tray.Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath)??SystemIcons.Application;
   tray.ContextMenuStrip=menu;tray.DoubleClick+=(s,e)=>Open();tray.Visible=true;
  }
  timer=new System.Windows.Forms.Timer();timer.Interval=300;timer.Tick+=Tick;timer.Start();
 }
 void Open(){
  if(String.IsNullOrEmpty(url))return;
  Note(verify?"VERIFY_OPEN":"打开网页工作台。");
  if(verify)return;
  try{Process.Start(new ProcessStartInfo(url){UseShellExecute=true});}
  catch{Warn("系统无法打开默认浏览器，请设置默认浏览器后双击托盘图标。");}
 }
 void Tick(object sender,EventArgs e){
  if(ending)return;
  if(worker.HasExited){
   worker.WaitForExit();
   if(conflict)Warn("旧版工作台正在运行。请先在旧版“连接与定时”中关闭本机服务，然后再双击 EXE。");
   else if(worker.ExitCode!=0||String.IsNullOrEmpty(url))Warn("本机网页服务启动失败。请确认当前 Windows 用户可以写入本地应用目录，关闭旧版后重试。错误码 "+worker.ExitCode);
   Quit();return;
  }
  if(!opened&&url!=null){opened=true;Open();}
  if(signal.WaitOne(0)&&opened)Open();
  if(!opened&&++ticks>210){Warn("等待本机工作台超过一分钟，请先关闭旧版服务后重试。");Quit();}
 }
 void Quit(){
  if(ending)return;ending=true;timer.Stop();
  if(tray!=null){tray.Visible=false;tray.Dispose();}
  try{if(!worker.HasExited){worker.StandardInput.WriteLine("STOP");worker.StandardInput.Flush();if(!worker.WaitForExit(5000))worker.Kill();}}catch{}
  timer.Dispose();worker.Dispose();ExitThread();
 }
}