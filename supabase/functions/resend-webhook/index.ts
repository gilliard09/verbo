import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const db=createClient(Deno.env.get("SUPABASE_URL")??"",Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"");
const secret=Deno.env.get("RESEND_WEBHOOK_SECRET")??"";
const enc=new TextEncoder();
const obj=(v:unknown):Record<string,any>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,any>:{};
function b64(v:string){const s=atob(v);return Uint8Array.from(s,c=>c.charCodeAt(0));}
async function valid(req:Request,body:string){
 if(!secret)return false;
 const id=req.headers.get("svix-id")??"",ts=req.headers.get("svix-timestamp")??"",sig=req.headers.get("svix-signature")??"";
 if(!id||!ts||!sig||Math.abs(Date.now()/1000-Number(ts))>300)return false;
 const key=await crypto.subtle.importKey("raw",b64(secret.replace(/^whsec_/,"")),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 for(const item of sig.split(" ")){const [v,s]=item.split(",");if(v!=="v1"||!s)continue;try{if(await crypto.subtle.verify("HMAC",key,b64(s),enc.encode(id+"."+ts+"."+body)))return true;}catch{}}
 return false;
}
function tagsOf(value:unknown){const out:Record<string,string>={};if(Array.isArray(value)){for(const t of value){const x=obj(t);if(x.name&&x.value!=null)out[String(x.name)]=String(x.value);}}else if(value&&typeof value==="object"){for(const [k,v] of Object.entries(value as Record<string,unknown>))out[k]=String(v);}return out;}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return new Response("Method not allowed",{status:405});
 const raw=await req.text();if(!(await valid(req,raw)))return Response.json({error:"Invalid webhook signature"},{status:401});
 try{
  const event=JSON.parse(raw),data=obj(event.data),type=String(event.type??""),resendId=String(data.email_id??data.id??"");
  if(!type.startsWith("email.")||!resendId)return Response.json({ok:true,ignored:true});
  let {data:message,error}=await db.from("verbo_email_messages").select("id").eq("resend_id",resendId).maybeSingle();if(error)throw error;
  if(!message?.id){
   const to=data.to,recipient=(Array.isArray(to)?to[0]:to)?.toString().trim().toLowerCase();
   if(!recipient||!recipient.includes("@"))return Response.json({ok:true,unmatched:true});
   const tags=tagsOf(data.tags);
   const subject=String(data.subject??"");
   const normalizedSubject=subject.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
   const inferredCampaign=/bem[- ]?vindo|welcome/.test(normalizedSubject)?"boas-vindas":"sem-classificacao";
   const key=(tags.campaign||inferredCampaign).slice(0,100);
   const validCats=["boas_vindas","onboarding","educacao","ativacao","recuperacao","conversao","upgrade","promocao","embaixadores","transacional","outros"];
   const category=validCats.includes(tags.category)?tags.category:(key==="boas-vindas"?"boas_vindas":"outros");
   const campaignName=key==="boas-vindas"?"Boas-vindas":key==="sem-classificacao"?"E-mails sem classificação":key;
   const {error:upErr}=await db.from("verbo_email_campaigns").upsert({campaign_key:key,name:campaignName,category,description:"Criada automaticamente a partir de evento do Resend"},{onConflict:"campaign_key",ignoreDuplicates:true});if(upErr)throw upErr;
   const {data:campaign,error:lookupErr}=await db.from("verbo_email_campaigns").select("id").eq("campaign_key",key).single();if(lookupErr)throw lookupErr;
   let userId:string|null=null;
   if(tags.user_id&&/^[0-9a-f-]{36}$/i.test(tags.user_id)){const {data:p}=await db.from("profiles").select("id").eq("id",tags.user_id).maybeSingle();userId=p?.id??null;}
   if(!userId){const {data:p}=await db.from("profiles").select("id").ilike("email",recipient).maybeSingle();userId=p?.id??null;}
   const {data:inserted,error:insertErr}=await db.from("verbo_email_messages").upsert({campaign_id:campaign.id,user_id:userId,recipient_email:recipient,resend_id:resendId,subject:subject.slice(0,998)||null,status:"sent",sent_at:data.created_at??event.created_at??new Date().toISOString(),source_function:"resend-webhook",metadata:{tags,discovered_from_webhook:true}},{onConflict:"resend_id"}).select("id").single();if(insertErr)throw insertErr;message=inserted;
  }
  const eventSubject=String(data.subject??"");
  const normalizedEventSubject=eventSubject.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  if(message?.id && /bem[- ]?vindo|welcome/.test(normalizedEventSubject)){
   const {data:welcomeCampaign,error:welcomeLookupError}=await db.from("verbo_email_campaigns").select("id").eq("campaign_key","boas-vindas").single();
   if(welcomeLookupError)throw welcomeLookupError;
   const {error:classifyError}=await db.from("verbo_email_messages").update({campaign_id:welcomeCampaign.id,subject:eventSubject.slice(0,998)}).eq("id",message.id);
   if(classifyError)throw classifyError;
  }
  const clickUrl=data.click?.link??data.click?.url??data.url??data.link??null;
  const {data:recorded,error:recordErr}=await db.rpc("record_verbo_email_event",{p_message_id:message.id,p_provider_event_id:req.headers.get("svix-id")??crypto.randomUUID(),p_event_type:type,p_occurred_at:event.created_at??data.created_at??new Date().toISOString(),p_click_url:clickUrl,p_payload:{type,data}});
  if(recordErr)throw recordErr;
  return Response.json({ok:true,recorded:recorded===true,duplicate:recorded===false});
 }catch(error){console.error("[Resend webhook]",error);return Response.json({error:error instanceof Error?error.message:"Webhook processing failed"},{status:500});}
});