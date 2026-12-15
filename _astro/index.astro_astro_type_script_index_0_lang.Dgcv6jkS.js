import{a as e,i as t,n,r,t as i}from"./energie.CgbPx0nV.js";var a=document.querySelector(`[data-as]`),o=document.querySelector(`[data-res]`),s=i.lade,c=e=>`CHF `+e.toFixed(2).replace(`.`,`.`);function l(t){let i=t.gebaeude?.[0]||`Einfamilienhaus`,l=i===`Einfamilienhaus`,d={1:1,2:2,"3 bis 5":4,"6 und mehr":8}[t.anzahl?.[0]||`1`]??1,f={"bis 10’000 km":8e3,"10’000 bis 20’000 km":15e3,"über 20’000 km":25e3}[t.km?.[0]||``]??15e3,p={"unter 10 m":[0,0],"10 bis 25 m":s.distanzMittel,"über 25 m":s.distanzWeit}[t.distanz?.[0]||``]??[0,s.distanzMittel[1]],m;m=l&&d<=2?[s.efhErste[0]+(d-1)*s.weitere[0]+p[0],s.efhErste[1]+(d-1)*s.weitere[1]+p[1]]:[s.grundMfh[0]+d*s.proPunkt[0]+p[0],s.grundMfh[1]+d*s.proPunkt[1]+p[1]];let h=t.solar?.[0]===`Ja`||t.solar?.[0]===`In Planung`,g=f*s.kwhPro100/100,_=h?g*(s.solarAnteil*s.solarRp+(1-s.solarAnteil)*s.netzRp):g*s.netzRp,v=f*s.benzinL/100*s.benzinPreis,y=s.kwhPro100/s.leistung,b=new URLSearchParams({leistung:`ladestation`});o.innerHTML=`
      <div class="wpr-card">
        <p class="wpr-k">${i} · ${d===1?`1 Ladestation`:(t.anzahl?.[0]||d)+` Ladestationen`} · ${e(f)} km pro Jahr</p>
        <dl class="wpr-big">
          <div><dt>Richtpreis</dt><dd><b>${r(...m)}</b></dd></div>
          <div><dt>100 km nachladen</dt><dd><b>${e(Math.floor(y))} h ${e(Math.round(y%1*60))} min</b></dd></div>
          <div><dt>Ersparnis pro Jahr und Auto</dt><dd><b>${n(v-_)}</b></dd></div>
        </dl>
        <table class="wpr-t"><caption>Energiekosten pro Jahr und Auto</caption>
          <thead><tr><th></th><th>pro 100 km</th><th>pro Jahr</th></tr></thead>
          <tbody>
            <tr><th scope="row">Benziner</th><td>${c(s.benzinL*s.benzinPreis)}</td><td>${n(v)}</td></tr>
            <tr class="is-on"><th scope="row">Elektroauto ${h?`mit Sonnenstrom`:`mit Netzstrom`}</th><td>${c(_/f*100)}</td><td>${n(_)}</td></tr>
          </tbody>
        </table>
        <p class="wpr-note">${l?`Inklusive Wallbox mit 11 kW, Leitung, Absicherung und Inbetriebnahme.`:`Inklusive Lastmanagement, damit der Hausanschluss nicht überlastet wird, und Abrechnung pro Parkplatz.`}${h?` Mit der Solaranlage steuern wir die Ladung so, dass möglichst viel Sonnenstrom ins Auto fliesst.`:``}</p>
        <div class="wpr-cta"><a class="btn btn-gold" href="/halora-website/offerte/?${b}">Offerte anfragen</a><button type="button" class="wpr-neu" data-neu>Angaben ändern</button></div>
        <details class="wpr-ann"><summary>So rechnen wir</summary><ul>
          <li>Verbrauch ${s.kwhPro100} kWh pro 100 km inklusive Ladeverluste, Ladeleistung ${s.leistung} kW.</li>
          <li>Netzstrom ${Math.round(s.netzRp*100)} Rp./kWh${h?`, Sonnenstrom ${Math.round(s.solarRp*100)} Rp./kWh für ${Math.round(s.solarAnteil*100)} % der Ladungen`:``}.</li>
          <li>Benziner ${s.benzinL} l pro 100 km, Benzin ${e(s.benzinPreis,2)} CHF pro Liter.</li>
          <li>Richtpreise inklusive Montage. Verbindlich ist die Offerte nach der Besichtigung.</li>
        </ul></details>
      </div>`,a.hidden=!0,o.hidden=!1,u.fertigStand(),document.querySelector(`.lsr h1`).innerHTML=`Ihre Ladestation<br />im Überblick.`,o.querySelector(`[data-neu]`).addEventListener(`click`,()=>{o.hidden=!0,a.hidden=!1,u.show(0)}),window.haloraZaehlen?.(`rechner_start`)}var u=t(a,{fertig:l});