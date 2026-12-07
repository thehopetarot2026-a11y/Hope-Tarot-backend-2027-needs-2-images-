'use strict';
const assert=require('node:assert/strict'),A=require('../lib/astro'),C=require('../lib/calculators'),N=require('../lib/numerology'),L=require('../lib/locations');
const birth={name:'Test Example',dob:'1990-01-01',tob:'12:00',place:'New Delhi'};
for(const tool of ['kundli','lagnaNavamsa','lalKitab']) assert.equal(C.run(tool,{...birth,tob:''}).field,'tob',tool+' must not invent the Ascendant');
assert.equal(L.geocode('Delhi Township, USA'),null);
assert.equal(L.geocode('Delhi, USA'),null);
assert.equal(L.geocode('Delhi, India').zone,'Asia/Kolkata');
assert.equal(L.geocode('Example|28.6|77.2|Invalid/Zone'),null);
assert.equal(L.geocode('Example|||Asia/Kolkata'),null);
assert.equal(C.run('kundli',{...birth,dob:'2023-02-29'}).ok,false);
assert.equal(C.run('kundli',{...birth,tob:'24:30'}).ok,false);
assert.equal(C.run('kundli',{...birth,dob:'2024-03-10',tob:'02:30',place:'New York'}).field,'tob');
const moon=C.run('moonSign',{...birth,tob:''});assert.equal(moon.ok,true);assert.equal(moon.result.meta.approx,true);
const ss=C.run('sadeSati',birth);assert.equal(ss.result.meta.approx,false);assert.equal(ss.result.meta.approximateDates,true);
const ancient=new Date('1900-01-01T00:00:00Z'),through=new Date('2026-09-07T00:00:00Z');
const periods=A.vimshottari(20,ancient,through),cur=A.currentDasha(periods,through);assert.ok(cur.start<=through&&through<cur.end);assert.equal(A.currentDasha(periods,new Date('1800-01-01')),null);
// Independent US Naval Observatory equinox/solstice times, UTC, 2026.
// https://aa.usno.navy.mil/api/seasons?year=2026 ; tolerance 0.02 degrees.
for(const [iso,target]of [['2026-03-20T14:46:00Z',0],['2026-06-21T08:24:00Z',90],['2026-09-23T00:05:00Z',180],['2026-12-21T20:50:00Z',270]]){const jd=Date.parse(iso)/86400000+2440587.5,lon=A.sunLongitude(jd);assert.ok(Math.abs(((lon-target+540)%360)-180)<.02,iso);}
const signs=C.run('kundli',birth).result.metrics.filter(x=>x.label.startsWith('Sun sign'));assert.equal(signs.length,2);assert.equal(signs[0].value,'Capricorn');assert.equal(signs[1].value,'Sagittarius');
assert.equal(N.validate('nameNumerology',{name:'1234',dob:birth.dob}).field,'name');assert.equal(N.validate('nameNumerology',{name:'स्नेहा',dob:birth.dob}).field,'name');assert.equal(N.validate('nameNumerology',{name:'José',dob:birth.dob}),null);
assert.equal(N.validate('vehicle',{dob:birth.dob,vehicle:'0000'}).field,'vehicle');assert.equal(N.validate('personalYear',{dob:birth.dob,year:'NaN'}).field,'year');
assert.equal(N.TOOLS.love({name:'Kim',partner:'Raj'}).visual.data.pct,0);
const names={name:'Love'.repeat(200),partner:'Love'.repeat(170)};const score=N.TOOLS.love(names).visual.data.pct;assert.ok(score>=0&&score<=99);
assert.equal(score,N.TOOLS.love({name:names.partner,partner:names.name}).visual.data.pct);
assert.equal(N.TOOLS.flames({name:'Asha',partner:'Asha'}).headline,'All letters match');
assert.equal(require('fs').readFileSync(require('path').resolve(process.env.HOPE_THEME_PATH || require('path').join(__dirname,'../../theme'),'assets/numerology.js'),'utf8'),require('fs').readFileSync(require('path').join(__dirname,'../lib/numerology.js'),'utf8'),'Browser and API share numerology rules');
console.log('Calculator regressions passed: input validation, time zones, missing times, old-date timelines, Sun seasons and bounded name games.');

const sharedInputs = require('../lib/calculator-inputs');
assert.equal(sharedInputs.validateCalculatorInputs('love',{name:'Kim',partner:'Raj',phone:'+12025550147'}).ok,true);
assert.equal(sharedInputs.validateCalculatorInputs('flames',{name:'Kim',phone:'+12025550147'}).field,'partner');
assert.equal(N.TOOLS.numerology({name:'Asha',dob:'1990-01-01',gender:'Other'}).metrics.find(x=>x.label==='Kua estimate').value,'Not calculated');
