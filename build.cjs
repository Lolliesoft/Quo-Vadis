// Ship a single file that can be opened directly from a phone's Downloads folder.
const fs = require("node:fs");
const path = require("node:path");
const read = file => fs.readFileSync(path.join(__dirname, file), "utf8").replaceAll("\r\n","\n");
const css = ["planner.css","diary-ui.css","paper-extra.css","writing.css","search.css","help.css","android-tools.css","five.css","planning6.css","mobile6.css","refill6.css","notebook6.css","everyday6.css","plan7.css","library7.css","plan8.css","journal8.css","android8.css","paper8.css","organise9.css","schedule9.css","paper9.css","diary9.css","tablet10.css","sync10.css","desktop10.css","iteration12.css","desktop12.css","keepsake12.css","week12.css","collection13.css","tools13.css","appointments14.css","organise14.css","week14.css","weather16.css","plan13.css","schedule15.css","recovery15.css","diary15.css","writing16.css","handwriting16.css","focus16.css"].map(read).join("\n").replace(/url\("(fonts\/[^"]+\.woff2?)"\)/g, (_, file) => {
  const font = fs.readFileSync(path.join(__dirname, file)).toString("base64");
  return 'url("data:font/' + path.extname(file).slice(1) + ';base64,' + font + '")';
});
const licenses = ["NOTICE.txt", "Apache-2.0.txt", "OFL-1.1.txt", "PatrickHand-OFL.txt", "Kalam-OFL.txt", "ArchitectsDaughter-OFL.txt", "DancingScript-OFL.txt","barlow-condensed-OFL.txt","montserrat-OFL.txt","lato-OFL.txt"]
  .map(name => read("fonts/" + name)).join("\n");
const html = read("index.html")
  .replace(/\s*<link rel="stylesheet" href="(?:diary-ui|paper-extra|writing|search|android-tools|help|five|planning6|mobile6|refill6|notebook6|everyday6|plan7|library7|plan8|journal8|android8|paper8|regions8|organise9|schedule9|paper9|diary9|tablet10|sync10|desktop10|iteration12|desktop12|keepsake12|week12|collection13|tools13|plan13|week14|organise14|appointments14|schedule15|recovery15|diary15|weather16|handwriting16|writing16|focus16)\.css">/g,"")
  .replace('<link rel="stylesheet" href="planner.css">', () => "<style>\n" + css + "</style>")
  .replace(/<script src="([\w-]+\.js)"><\/script>/g, (_, file) => "<script>\n" + read(file) + "\n</script>")
  .replace("</body>", () => '<script type="text/plain" id="font-notices">\n' + licenses + "\n</script>\n</body>");
fs.writeFileSync(path.join(__dirname, "Planner-2027.html"), html);
