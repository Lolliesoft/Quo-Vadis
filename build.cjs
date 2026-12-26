// Ship a single file that can be opened directly from a phone's Downloads folder.
const fs = require("node:fs");
const path = require("node:path");
const read = file => fs.readFileSync(path.join(__dirname, file), "utf8").replaceAll("\r\n","\n");
const css = read("planner.css").replace(/url\("(fonts\/[^"]+\.woff)"\)/g, (_, file) => {
  const font = fs.readFileSync(path.join(__dirname, file)).toString("base64");
  return 'url("data:font/woff;base64,' + font + '")';
});
const licenses = ["NOTICE.txt", "Apache-2.0.txt", "OFL-1.1.txt"]
  .map(name => read("fonts/" + name)).join("\n");
const html = read("index.html")
  .replace('<link rel="stylesheet" href="planner.css">', () => "<style>\n" + css + "</style>")
  .replace(/<script src="([\w-]+\.js)"><\/script>/g, (_, file) => "<script>\n" + read(file) + "\n</script>")
  .replace("</body>", () => '<script type="text/plain" id="font-notices">\n' + licenses + "\n</script>\n</body>");
fs.writeFileSync(path.join(__dirname, "Planner-2027.html"), html);
