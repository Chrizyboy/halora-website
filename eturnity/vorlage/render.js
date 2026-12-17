const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:794,height:1123},deviceScaleFactor:1.5});
await p.goto('file:///home/user/et/seiten.html');await p.waitForTimeout(500);
await p.pdf({path:'/home/user/et/halora-seiten.pdf',format:'A4',printBackground:true,preferCSSPageSize:true});
const s=await p.$$('section.pg');for(let i=0;i<s.length;i++)await s[i].screenshot({path:`/home/user/et/s${i+1}.png`});
await b.close()})();
