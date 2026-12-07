'use strict';
const {sunLongitude}=require('../lib/astro');
const {localDateTimeToUTC}=require('../lib/locations');
const {validDob}=require('../lib/report-intake');
const {cors}=require('../lib/cors');
const SIGNS=['Aries','Taurus','Gemini','Cancer','Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn','Aquarius','Pisces'];
const indexAt=ms=>Math.floor(sunLongitude(ms/86400000+2440587.5)/30);
function calculate(input){
 const dob=String(input.dob||'');
 if(!validDob(dob))return {ok:false,error:'Enter a valid birth date from 1900 onwards.'};
 const midnight=Date.parse(dob+'T00:00:00Z'); let index;
 if(input.time){
   if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(input.time)))return {ok:false,error:'Enter a valid birth time.'};
   const zone=String(input.zone||'');
   try{new Intl.DateTimeFormat('en',{timeZone:zone}).format();}catch{return {ok:false,error:'Select the time zone of your birthplace.'};}
   const [year,month,day]=dob.split('-').map(Number),[hour,minute]=input.time.split(':').map(Number);
   const instant=localDateTimeToUTC({year,month,day,hour,minute},zone);
   if(instant.error)return {ok:false,error:instant.error};
   if(instant.ambiguous)return {ok:false,error:'The clocks changed at this birth time. Please contact our team with the time zone offset on your birth record.'};
   index=indexAt(instant.date.getTime());
 }else{
   const first=indexAt(midnight-14*3600000),last=indexAt(midnight+36*3600000-1);
   if(first!==last)return {ok:true,needsTime:true,message:'Your birth date is near a sign change. Add your birth time and the time zone of your birthplace.'};
   index=first;
 }
 return {ok:true,sign:SIGNS[index],key:SIGNS[index].toLowerCase(),system:'Tropical Sun sign'};
}
const db=require('../lib/db');
const {guard}=require('../lib/submission-guard');
const {validPhone}=require('../lib/report-intake');
module.exports=async function(req,res){
 cors(req,res,'GET, POST, OPTIONS');res.setHeader('Cache-Control','no-store');
 if(req.method==='OPTIONS')return res.status(204).end();
 if(!['GET','POST'].includes(req.method))return res.status(405).json({ok:false,error:'Use GET or POST.'});
 if(req.method==='POST'&&!guard(req,res,30))return;
 let input=req.query||{};
 if(req.method==='POST'){
   input=req.body;
   if(typeof input==='string'){try{input=JSON.parse(input);}catch{input=null;}}
   if(!input||typeof input!=='object'||Array.isArray(input))return res.status(400).json({ok:false,error:'Please check your details.'});
   if(!validPhone(input.phone))return res.status(422).json({ok:false,error:'Enter a valid phone number with country code.'});
   if(input.consent!==true)return res.status(422).json({ok:false,error:'Please agree to be contacted before continuing.'});
 }
 let result;try{result=calculate(input);}catch{return res.status(503).json({ok:false,error:'We could not work out your sign right now. Please try again in a moment.'});}
 if(!result.ok)return res.status(400).json(result);
 if(req.method==='POST'&&!result.needsTime){
   const details={dob:String(input.dob),phone:String(input.phone).replace(/[^+0-9]/g,''),time:String(input.time||'').slice(0,5),zone:String(input.zone||'').slice(0,80),period:String(input.period||'').slice(0,20),consent:true,consent_text:'I agree to be contacted by The Hope Tarot about my horoscope and personalised reports.',consent_at:new Date().toISOString()};
   try{const saved=await db.insert('calc_submissions',{tool:'sunSign',phone:details.phone,dob:details.dob,tob:details.time||null,inputs:details,result,source:'horoscope-sun-sign',user_agent:String(req.headers?.['user-agent']||'').slice(0,300)});if(!saved.ok||!saved.row)throw Error('save');}catch{return res.status(503).json({ok:false,error:'We could not save your request. Your details are still here; please try again.'});}
 }
 return res.status(200).json(result);
};
module.exports.calculate=calculate;
