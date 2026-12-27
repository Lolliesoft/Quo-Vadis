// Standalone, no device and no network access. Verify edits disappear on reset.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1480,height:940}});
    page.setDefaultTimeout(7000);
    const errors=[];
    page.on("pageerror",e=>{errors.push(e.message);console.error(e);});
    await page.route(/^https?:/,r=>{errors.push("Unexpected network request");return r.abort();});
    await page.goto(pathToFileURL(resolve(__dirname,"../release/demo.html")).href);
    const frame=page.frameLocator("iframe");
    const find=q=>frame.locator(q).first();
    const text=()=>find("#paper").textContent();
    await find(".writing-shortcuts").waitFor();
    assert.match(await text(),/Mix glaze/);
    assert.equal(await page.evaluate(()=>localStorage.getItem("lastWeek")),null);
    await find('[data-action="edit/2027-11-10/10:00"]').click();
    const entry=find('input[aria-label="Entry"]');
    await entry.fill("Window display");
    await find("form .save").click();
    await find("#overlay").waitFor({state:"hidden"});
    assert.match(await text(),/Window display/);
    await page.click("#tablet");
    await find('.tablet10 [data-t10="dock"]').click();
    assert.match(await find("#t10-pages").innerText(),/Stall 14/);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"demo.png")});
    await page.click("#reset");
    await find("#t10-pages").waitFor({state:"hidden"});
    await find(".tablet10 [data-t10]").waitFor();
    assert.doesNotMatch(await text(),/Window display/);
    assert.match(await text(),/Glaze/);
    await find('#phone-header [data-action=menu]').click();
    await find('[data-action="s10/home"]').click();
    await find('[data-action="s10/create"]').click();
    assert.deepEqual(await frame.locator("#drive10 option").allTextContents(),["OneDrive","Google Drive"]);
    await find("#drive10").selectOption({label:"Google Drive"});
    await find('[data-action="s10/connect"]').click();
    assert.match(await find("#sheet [role=alert]").innerText(),/installed app/);
    assert.equal(await page.evaluate(()=>localStorage.getItem("lastWeek")),null);
    assert.deepEqual(errors,[]);
    console.log("Passed standalone fictional diary, edit, reset, notebook and isolated storage.");
  } finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
