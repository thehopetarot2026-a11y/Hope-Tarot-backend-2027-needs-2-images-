'use strict';
const crypto=require('crypto');
const db=require('../lib/db');
const catalog=Object.values(require('../lib/report-catalog.json'));
const make=require('../lib/make');
const pipeline=require('../lib/report-pipeline');
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function orderRecordId(order,line){const hex=crypto.createHash('sha256').update('hope-report:'+order+':'+line).digest('hex');return hex.slice(0,8)+'-'+hex.slice(8,12)+'-5'+hex.slice(13,16)+'-a'+hex.slice(17,20)+'-'+hex.slice(20,32);}
module.exports=async function(req,res){
  res.setHeader('Cache-Control','no-store');if(req.method!=='POST'){res.status(405).json({ok:false});return;}
  const secret=process.env.SHOPIFY_WEBHOOK_SECRET;if(!secret){res.status(503).json({ok:false});return;}
  let raw;try{const chunks=[];let size=0;for await(const c of req){const b=Buffer.isBuffer(c)?c:Buffer.from(c);size+=b.length;if(size>1048576){res.status(413).json({ok:false});return;}chunks.push(b);}raw=Buffer.concat(chunks);}catch{res.status(400).json({ok:false});return;}
  const sent=String(req.headers['x-shopify-hmac-sha256']||''),expected=crypto.createHmac('sha256',secret).update(raw).digest('base64');
  if(Buffer.byteLength(sent)!==Buffer.byteLength(expected)||!crypto.timingSafeEqual(Buffer.from(sent),Buffer.from(expected))){res.status(401).json({ok:false});return;}
  const topic=req.headers['x-shopify-topic'];if(topic&&topic!=='orders/paid'&&topic!=='orders/create'){res.status(200).json({ok:true,ignored:true});return;}
  let order;try{order=JSON.parse(raw.toString('utf8'));}catch{res.status(400).json({ok:false});return;}
  if(!order||!/^\d+$/.test(String(order.id||''))||!Array.isArray(order.line_items)){res.status(400).json({ok:false});return;}
  if(order.financial_status!=='paid'||order.cancelled_at){res.status(200).json({ok:true,ignored:true});return;}
  try{
    const orderId=String(order.id);
    for(const li of order.line_items){
      const report=catalog.find(p=>p.variant===String(li.variant_id));if(!report)continue;
      if(!/^\d+$/.test(String(li.id||'')))throw Error('line-id');const lineId=String(li.id);
      const props={};for(const p of li.properties||[])if(p&&typeof p.name==='string')props[p.name]=String(p.value||'').slice(0,1000);
      const patch={status:'paid',shopify_order_id:orderId,shopify_line_item_id:lineId};
      const intakeId=uuid.test(props._intake_id||'')?props._intake_id:null;
      let claimed=false;
      if(intakeId){
        const found=await db.selectById('report_orders',intakeId);if(!found.ok)throw Error('intake-read');const row=found.row;
        if(row&&row.report_type===report.type&&String(row.variant_id)===report.variant){
          if(row.shopify_order_id===orderId&&row.shopify_line_item_id===lineId){claimed=true;}
          // Paid on-site via Razorpay and mirrored into Shopify: link, never duplicate.
          else if(row.extra?.razorpay_payment_id&&row.status!=='intake'&&(!row.shopify_order_id||row.shopify_order_id===orderId)){
            if(!row.shopify_order_id){const linked=await db.updateWhere('report_orders','id=eq.'+encodeURIComponent(intakeId)+'&shopify_order_id=is.null',{shopify_order_id:orderId,shopify_line_item_id:lineId});if(!linked.ok)throw Error('intake-link');}
            claimed=true;
          }
          else if(row.status==='intake'&&!row.shopify_order_id){
            const result=await db.claimPaidIntake(intakeId,patch);if(!result.ok)throw Error('intake-write');if(result.row){await make.emit('order.paid',make.orderData(result.row));await pipeline.onPaid(db,result.row);}
            if(result.row)claimed=true;else{const current=await db.selectById('report_orders',intakeId);if(!current.ok)throw Error('intake-reread');claimed=current.row?.shopify_order_id===orderId&&current.row?.shopify_line_item_id===lineId;}
          }
        }
      }
      if(!claimed){
        const val=(...keys)=>{for(const k of keys){const name=Object.keys(props).find(n=>n.toLowerCase()===k.toLowerCase());if(name&&props[name])return props[name];}return null;};
        const email=val('Delivery email','Email')||order.email||order.contact_email||null;
        const row={id:orderRecordId(orderId,lineId),...patch,report_type:report.type,report_title:report.title,variant_id:report.variant,name:val('Full name','Your Name'),phone:val('WhatsApp Number','Delivery WhatsApp'),email,dob:val('Date of Birth'),tob:val('Time of Birth'),place:val('Place of Birth'),language:val('Report Language','Preferred language'),inputs:props,extra:{needs_intake_review:true,quantity:li.quantity||1}};
        const result=await db.insertOnce('report_orders',row);if(!result.ok)throw Error('order-write');await make.emit('order.paid',make.orderData(row));await pipeline.onPaid(db,row);
      }
    }
    res.status(200).json({ok:true});
  }catch(error){console.error('Report payment processing failed; retry required.',String(order.id));res.status(503).json({ok:false,error:'Please retry this notification.'});}
};
module.exports.orderRecordId=orderRecordId;
