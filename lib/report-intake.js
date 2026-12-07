(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.HopeReportIntake=factory();}(typeof self!=='undefined'?self:this,function(){
  'use strict';
  var types=['yearly-2027','baby-name','career','dhanyog','fortune-plus','fortune','jupiter-transit','kaal-sarp-manglik','lal-kitab','love','name-correction','couple','premium-kundli','rahu-ketu','sade-sati','saturn-transit','soul-purpose','varshphal'];
  function fail(field,error){return {ok:false,field:field,error:error};}
  function clean(raw){var out={};Object.keys(raw||{}).slice(0,50).forEach(function(k){var v=raw[k];if(!/^[a-z][a-z0-9_]{0,39}$/i.test(k)||v==null||typeof v==='object')return;out[k]=String(v).replace(/[<>\u0000-\u001f\u007f]/g,'').trim().slice(0,/question|message/.test(k)?1000:300);});return out;}
  function dob(value){var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value||'');if(!m)return false;var d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3])),now=new Date();return +m[1]>=1900&&d.getUTCFullYear()===+m[1]&&d.getUTCMonth()===+m[2]-1&&d.getUTCDate()===+m[3]&&value<=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');}
  function phone(value){return /^[+0-9 ()-]+$/.test(value||'')&&/^[1-9]\d{7,14}$/.test(String(value||'').replace(/\D/g,''));}
  function email(value){return String(value||'').length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value||'');}
  function validate(type,raw){
    if(types.indexOf(type)<0)return fail('report_type','Please choose a report from our report collection.');
    var i=clean(raw);if(i.website)return fail('website','Please check your details and try again.');
    if(!email(i.email))return fail('email','Please enter a valid delivery email.');
    if(!phone(i.phone))return fail('phone','Please enter your WhatsApp number with the country code.');
    var people=type==='couple'?['a_','b_']:[''];
    for(var p of people){
      var who=p==='a_'?'your':p==='b_'?"your partner’s":'your';
      if(type!=='baby-name'&&(!i[p+'name']||!/[\p{L}]/u.test(i[p+'name'])))return fail(p+'name','Please enter '+who+' full name.');
      if(!dob(i[p+'dob']))return fail(p+'dob','Please enter '+who+' valid date of birth.');
      if(type!=='name-correction'&&(!i[p+'place']||i[p+'place'].length<2))return fail(p+'place','Please enter '+who+' city and country of birth.');
      var t=i[p+'tob'];if(t&&t!=='Not known'&&!/^([01]\d|2[0-3]):[0-5]\d(?::00)?$/.test(t))return fail(p+'tob','Please check '+who+' birth time.');
      if(t==='Not known')i[p+'tob']='';
    }
    if(type==='varshphal'&&(!/^\d{4}$/.test(i.target_year||'')||+i.target_year<1900||+i.target_year>2100))return fail('target_year','Please enter a year between 1900 and 2100.');
    if(i.language&&['English','Hindi'].indexOf(i.language)<0)return fail('language','Please select English or Hindi.');
    if(type==='baby-name'&&!['boy','girl','neutral'].includes(i.gender_pref))return fail('gender_pref','Please choose the name preference.');
    return {ok:true,inputs:i};
  }
  return {validate:validate,clean:clean,validDob:dob,validPhone:phone,validEmail:email};
}));
