import { NextResponse } from "next/server";
import { currentSession } from "@/lib/current-session";
import { hasRedisStorage, redisCommand } from "@/lib/redis-command";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { timingSafeEqual, createHash } from "node:crypto";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const key="agri:telemetry:readings:v1";
const day=86400000;
const file=join(process.cwd(),".local-data","agriculture.json");
type R={receivedAt:string;device_id:string;air:{id:number;source:string;status:string;temperature_c:number|null;humidity_pct:number|null};soil:{id:number;source:string;temperature_c:number|null;moisture_pct:number|null;ph:number|null}[]};
let queue=Promise.resolve();
function serial<T>(fn:()=>Promise<T>){const p=queue.then(fn,fn);queue=p.then(()=>{},()=>{});return p;}
async function local(){try{return (JSON.parse(await readFile(file,"utf8")) as R[]).filter(r=>Date.parse(r.receivedAt)>Date.now()-day);}catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return [];throw e;}}
const response=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const valid=(x:unknown,min:number,max:number)=>x===null||(typeof x==="number"&&Number.isFinite(x)&&x>=min&&x<=max);
function parse(x:unknown):R|null{
 if(!obj(x)||x.device_id!=="eg118-agri-001"||!obj(x.air)||!Array.isArray(x.soil)||x.soil.length!==2)return null;
 const a=x.air;if(a.id!==3||a.source!=="rs485"||!["online","offline","initializing"].includes(String(a.status))||!valid(a.temperature_c,-40,85)||!valid(a.humidity_pct,0,100))return null;
 const soil:R["soil"]=[];for(const s of x.soil){if(!obj(s)||(s.id!==1&&s.id!==2)||soil.some(t=>t.id===s.id)||!["simulated","rs485"].includes(String(s.source))||!valid(s.temperature_c,-40,85)||!valid(s.moisture_pct,0,100)||!valid(s.ph,0,14))return null;soil.push({id:s.id,source:String(s.source),temperature_c:s.temperature_c as number|null,moisture_pct:s.moisture_pct as number|null,ph:s.ph as number|null});}
 const ready=a.status==="online"&&!(a.temperature_c===0&&a.humidity_pct===0);
 return {receivedAt:new Date().toISOString(),device_id:x.device_id,air:{id:3,source:"rs485",status:ready?"online":a.status==="offline"?"offline":"initializing",temperature_c:ready?a.temperature_c as number|null:null,humidity_pct:ready?a.humidity_pct as number|null:null},soil};
}
export async function GET(){try{if(!await currentSession())return response({error:"Login diperlukan"},401);let rows:R[];const cutoff=Date.now()-day;if(hasRedisStorage()){await redisCommand(["ZREMRANGEBYSCORE",key,"-inf",cutoff]);const raw=await redisCommand(["ZRANGEBYSCORE",key,cutoff,"+inf"]);rows=(raw as string[]).map(s=>JSON.parse(s));}else{if(process.env.NODE_ENV==="production")return response({error:"Redis diperlukan"},503);rows=await serial(async()=>{const r=await local();await mkdir(join(process.cwd(),".local-data"),{recursive:true});await writeFile(file,JSON.stringify(r));return r;});}const latest=rows.at(-1)??null;const stride=Math.max(1,Math.ceil(rows.length/600));const history=rows.filter((_,i)=>i%stride===0||i===rows.length-1);return response({latest,history});}catch{return response({error:"Data belum tersedia"},503);}}
export async function POST(req:Request){const secret=process.env.TELEMETRY_INGEST_KEY;if(!secret||secret.length<24)return response({error:"Kunci belum diatur"},503);const hash=(s:string)=>createHash("sha256").update(s).digest();if(!timingSafeEqual(hash(req.headers.get("authorization")??""),hash("Bearer "+secret)))return response({error:"Akses ditolak"},401);try{const body=await req.text();if(Buffer.byteLength(body)>4096)return response({error:"Payload terlalu besar"},413);let input:unknown;try{input=JSON.parse(body);}catch{return response({error:"JSON tidak valid"},400);}const r=parse(input);if(!r)return response({error:"Format sensor tidak valid"},400);const now=Date.parse(r.receivedAt);if(hasRedisStorage()){await redisCommand(["EVAL","redis.call('ZADD',KEYS[1],ARGV[1],ARGV[2]); redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',ARGV[3]); redis.call('EXPIRE',KEYS[1],86400); return 1",1,key,now,JSON.stringify(r),now-day]);}else{if(process.env.NODE_ENV==="production")return response({error:"Redis diperlukan"},503);await serial(async()=>{const rows=await local();rows.push(r);await mkdir(join(process.cwd(),".local-data"),{recursive:true});await writeFile(file,JSON.stringify(rows));});}return response({ok:true,receivedAt:r.receivedAt},201);}catch{return response({error:"Gagal menyimpan"},503);}}
