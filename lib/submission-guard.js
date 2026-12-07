'use strict';
const crypto=require('crypto');
const buckets=new Map();
function guard(req,res,limit=30){
  res.setHeader('Cache-Control','no-store');
  const origins=(process.env.ALLOWED_ORIGINS||'https://thehopetarot.org,https://www.thehopetarot.org,https://ns2gsk-ky.myshopify.com').split(',').map(x=>x.trim());
  const origin=req.headers?.origin;if(origin&&!origins.includes('*')&&!origins.includes(origin)){res.status(403).json({ok:false,error:'Please submit your request from The Hope Tarot website.'});return false;}
  if(Number(req.headers?.['content-length']||0)>65536){res.status(413).json({ok:false,error:'Please shorten your message and try again.'});return false;}
  const ip=String(req.headers?.['x-forwarded-for']||req.socket?.remoteAddress||'').split(',')[0].trim();if(!ip)return true;
  const key=crypto.createHash('sha256').update(ip).digest('hex'),now=Date.now();
  if(buckets.size>=2000)for(const[k,v]of buckets)if(v.until<=now)buckets.delete(k);
  if(buckets.size>=2000&&!buckets.has(key)){res.setHeader('Retry-After','60');res.status(429).json({ok:false,error:'Please wait a moment and try again.'});return false;}
  let b=buckets.get(key);if(!b||b.until<=now){b={count:0,until:now+15*60000};buckets.set(key,b);}if(++b.count>limit){res.setHeader('Retry-After',String(Math.ceil((b.until-now)/1000)));res.status(429).json({ok:false,error:'Please wait a few minutes before trying again.'});return false;}return true;
}
module.exports={guard};
