const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage();
const names=['halora-ueber-uns','halora-ablauf','halora-service'];
for(let i=0;i<3;i++){await p.goto('file:///home/user/et/seiten.html');await p.evaluate(i=>{document.querySelectorAll('section.pg').forEach((s,j)=>{if(j!==i)s.remove()})},i);
await p.pdf({path:`/home/user/et/${names[i]}.pdf`,format:'A4',printBackground:true,preferCSSPageSize:true});}
await b.close()})();
