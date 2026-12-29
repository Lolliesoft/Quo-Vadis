// Produce an isolated, disposable build tree. Only reviewed source extensions
// are copied. In particular, never copy local credentials or database backups.
const fs=require("node:fs");
const path=require("node:path");
const base=path.resolve(__dirname,"..");
const productionId="com.chunkycorduroystudios.planmyweek";
const previewId=productionId+".preview";
const original="com.lolliesoft.quovadis";
const read=file=>fs.readFileSync(file,"utf8");
function stage(){
  const output=path.join(base,"artifacts");
  fs.mkdirSync(output,{recursive:true});
  const root=fs.mkdtempSync(path.join(output,"commercial-"));
  function copy(name){
    const from=path.join(base,name), to=path.join(root,name);
    const info=fs.lstatSync(from);
    if(info.isSymbolicLink())throw Error("Unexpected source link");
    if(info.isDirectory()){
      for(const child of fs.readdirSync(from)){
        if(["bin","obj",".vs","Properties"].includes(child))continue;
        copy(path.join(name,child));
      }
      return;
    }
    if(!/\.(csproj|cs|xml|html|js|css|svg|png|jpg|webp|ico|txt|ttf|otf|woff2?|props|targets|plist|storyboard)$/i.test(name))return;
    fs.mkdirSync(path.dirname(to),{recursive:true});
    if(!/\.(csproj|cs|xml|html|js|css)$/i.test(name))return fs.copyFileSync(from,to);
    let data=read(from).replaceAll(original,previewId);
    const file=path.basename(name);
    if(file==="QuoVadis.csproj")
      data=data.replace("<ApplicationTitle>PlanMyWeek</ApplicationTitle>","<ApplicationTitle>PlanMyWeek Preview</ApplicationTitle>")
        .replace("android-arm64;android-x64","android-arm64;android-arm");
    if(file==="PlanMyWeek.Windows.csproj")
      data=data.replace("<AssemblyName>PlanMyWeek</AssemblyName>","<AssemblyName>PlanMyWeekPreview</AssemblyName>");
    if(file==="Program.cs" && name.includes("PlanMyWeek.Windows"))
      data=data.replaceAll('"PlanMyWeek"','"PlanMyWeekPreview"');
    if(file==="index.html"&&name.includes("wwwroot")){
      const bridge='<script src="bridge.js"></script>';
      if(!data.includes(bridge))throw Error("Packaged bridge not found");
      data=data.replace(bridge,bridge+'\n  <script src="access12.js"></script>\n  <script src="commercial12.js"></script>');
    }
    if(file==="diary-ui.js")
      data=data.replace('"personalInfo", "info", "Personal edition", "Permanently unlocked · Privacy & credits"',
        '"plan12", "info", "Manage subscription", "Commercial preview · Simulated checkout"')
        .replace("Personal edition and important limitations","Preview terms and limitations");
    if(file==="everyday6.js")
      data=data.replaceAll("personal edition","commercial preview")
        .replace("Personal edition","Commercial preview")
        .replace("This copy is permanently unlocked for personal use. It has no trial or subscription.",
          "This preview simulates subscriptions. You will never be charged.");
    fs.writeFileSync(to,data);
  }
  for(const folder of ["src/Diary.Core","src/QuoVadis","src/PlanMyWeek.Windows","fonts","mockups/iteration6",
    "tools/holidays-MIT.txt"])copy(folder);
  for(const name of fs.readdirSync(base).filter(name=>/\.(css|js)$/.test(name)))copy(name);
  for(const [source,destination] of [["access.js","access12.js"],["commercial.js","commercial12.js"]])
    fs.copyFileSync(path.join(base,"store-preview",source),path.join(root,destination));
  function requireText(name,expected){
    const source=read(path.join(root,name));
    if(expected.some(text=>!source.includes(text)))throw Error("Missing preview isolation in "+name);
  }
  requireText("src/PlanMyWeek.Windows/Program.cs",['LocalApplicationData), "PlanMyWeekPreview"','StartupKey, "PlanMyWeekPreview"']);
  requireText("src/PlanMyWeek.Windows/PlanMyWeek.Windows.csproj",["<AssemblyName>PlanMyWeekPreview</AssemblyName>"]);
  requireText("src/QuoVadis/QuoVadis.csproj",["<ApplicationId>"+previewId+"</ApplicationId>","*12.js"]);
  requireText("src/QuoVadis/Platforms/Android/AndroidManifest.xml",[previewId+".clips"]);
  requireText("src/QuoVadis/Resources/Raw/wwwroot/index.html",["commercial12.js","access12.js"]);
  requireText("diary-ui.js",["Manage subscription"]);
  return root;
}
if(require.main===module)console.log(stage());
module.exports={stage,previewId,productionId};
