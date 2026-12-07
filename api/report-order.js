'use strict';
const db=require('../lib/db');
const {cors}=require('../lib/cors');
const {guard}=require('../lib/submission-guard');
const {validate}=require('../lib/report-intake');
const catalog=require('../lib/report-catalog.json');
module.exports=async function(req,res){
  cors(req,res,'POST, OPTIONS');res.setHeader('Cache-Control','no-store');
  if(req.method==='OPTIONS'){res.status(204).end();return;}
  // Intakes are private. Read them only in the authenticated fulfillment system.
  if(req.method!=='POST'){res.setHeader('Allow','POST, OPTIONS');res.status(405).json({ok:false,error:'Please submit your details using the report form.'});return;}
  if(!guard(req,res,20))return;
  let body=req.body;if(typeof body==='string'){try{body=JSON.parse(body);}catch{body=null;}}
  if(!body||typeof body!=='object'||Array.isArray(body)){res.status(400).json({ok:false,error:'Please check your details and try again.'});return;}
  const report=catalog[body.report_type];if(!report||String(body.variant_id)!==report.variant){res.status(422).json({ok:false,error:'Please reopen your report and try again.',field:'report_type'});return;}
  if(report.available===false){res.status(422).json({ok:false,error:'This report is coming soon and cannot be ordered yet. Please message us on WhatsApp to be told when it launches.',field:'report_type'});return;}
  if(body.consent!==true){res.status(422).json({ok:false,error:'Please confirm your details to continue.',field:'consent'});return;}
  const checked=validate(report.type,body.inputs);if(!checked.ok){res.status(422).json(checked);return;}
  const i=checked.inputs,g=k=>i[k]||null;
  // Idempotency: the form sends a stable client_token per attempt. A repeated
  // submit (double-click, retry) with the same token returns the first order
  // instead of creating a duplicate intake row.
  const token=typeof body.client_token==='string'&&/^[A-Za-z0-9_-]{8,64}$/.test(body.client_token)?body.client_token:null;
  const row={report_type:report.type,report_title:report.title,variant_id:report.variant,buy_mode:body.buy_mode==='gift'?'gift':'self',name:g('name'),email:g('email'),phone:g('phone'),dob:g('dob'),tob:g('tob'),place:g('place'),gender:g('gender'),language:g('language'),focus_questions:g('focus_questions'),birth_time_confidence:g('birth_time_confidence'),consent:true,inputs:i,status:'intake',client_token:token,user_agent:String(req.headers?.['user-agent']||'').slice(0,300)};
  try{const saved=token?await db.insertDedupe('report_orders',row,'client_token'):await db.insert('report_orders',row);if(saved.ok&&saved.row?.id){res.status(200).json({ok:true,id:saved.row.id});return;}}catch{}
  res.status(503).json({ok:false,error:'We could not save your details. Please try again; your form is still here.'});
};
