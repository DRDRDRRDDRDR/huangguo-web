// 主站域名。2026-11-11 实测 huangguoai.com 已不可达（DNS 被污染到 Facebook 网段），
// 官方入口页 huangguoai.ai 公布的新地址中 huangguoai.io 接口结构完全一致，改为主用。
const SITE='https://huangguoai.io';
const SITE_FALLBACKS=['https://huangguoai.io','https://huangguoai.com'];
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36';
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,OPTIONS','Access-Control-Allow-Headers':'X-HG-Ts,X-HG-Sig,Content-Type','Access-Control-Max-Age':'86400'};
const IMG_KEY='f5d965df75336270';
const IMG_IV='97b60394abc2fbe1';
const EMPTY_PNG=new Uint8Array([137,80,78,71,13,10,26,10]);
const CATEGORIES=[{type_id:'recommend',type_name:'精选推荐'},{type_id:'ai-duanju',type_name:'AI成人短剧'},{type_id:'ai-manju',type_name:'AI成人漫剧'},{type_id:'ai-huanlian',type_name:'AI换脸'},{type_id:'ai-mogai',type_name:'AI魔改'},{type_id:'ranks',type_name:'排行榜'},{type_id:'chigua',type_name:'黄果吃瓜'},{type_id:'topics',type_name:'话题精选'}];
const SORTS=[{n:'最新更新',v:'latest'},{n:'当前热播',v:'hot'},{n:'独家原创',v:'original'},{n:'随机推荐',v:'random'}];
const RANKS=['hot','recommend','potential'];
const CHIGUA=['all','remen','yuanchuang'];
function json(d,s){return new Response(JSON.stringify(d),{status:s||200,headers:Object.assign({},CORS,{'content-type':'application/json;charset=utf-8','cache-control':'no-store'})});}
function abs(u){if(!u)return '';if(u.indexOf('//')===0)return 'https:'+u;if(u.charAt(0)==='/')return SITE+u;return u;}
function stripSrOnly(s){return String(s||'').replace(/<span[^>]*class="[^"]*sr-only[^"]*"[^>]*>[\s\S]*?<\/span>/gi,'');}
function stripTags(s){return String(s||'').replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<style[\s\S]*?<\/style>/gi,'').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'");}
function cleanTitle(s){
  let t=stripTags(stripSrOnly(s));
  t=t.replace(/全集在线观看/g,'');
  t=t.replace(/[-–—|]\s*黄果短剧(吃瓜社区|社区)?\s*$/,'');
  t=t.replace(/黄果吃瓜侠\s*[·•]\s*\d{4}-\d{2}-\d{2}\s*[·•]\s*[^\s]*/g,'');
  t=t.replace(/吃瓜社区/g,'');
  t=t.replace(/\s+/g,' ').trim();
  return t;
}
function epTitle(n){return '第'+String(n).replace(/[^0-9]/g,'')+'集';}
function isRealImage(u){if(!u)return false;if(/cover-placeholder|logo-huangguo|\.svg|mc\.yandex|google-analytics|pixel|tracker|\/icons\//i.test(u))return false;return /\.(jpg|jpeg|png|webp)(\?|$)/i.test(u);}
function magic(b){if(!b||b.length<3)return '';if(b[0]===255&&b[1]===216)return 'image/jpeg';if(b[0]===137&&b[1]===80&&b[2]===78)return 'image/png';if(b[0]===82&&b[1]===73)return 'image/webp';if(b[0]===71&&b[1]===73)return 'image/gif';return '';}
async function request(u,type){
  try{
    const r=await fetch(u,{headers:{'User-Agent':UA,'Referer':SITE+'/','Accept':type==='json'?'application/json, text/plain, */*':'text/html,application/xhtml+xml,*/*;q=0.8'}});
    if(!r.ok)return type==='json'?null:'';
    if(type==='json'){try{return await r.json();}catch(e){return null;}}
    return await r.text();
  }catch(e){return type==='json'?null:'';}
}
const getHtml=function(u){return request(u,'html');};
const getJson=function(u){return request(u,'json');};
async function aesDecrypt(bytes){
  if(!bytes||!bytes.length||bytes.length%16)return null;
  try{
    const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(IMG_KEY),'AES-CBC',false,['decrypt']);
    const p=new Uint8Array(await crypto.subtle.decrypt({name:'AES-CBC',iv:new TextEncoder().encode(IMG_IV)},k,bytes));
    const n=p[p.length-1];
    if(n>0&&n<=16&&p.slice(-n).every(function(x){return x===n;}))return p.slice(0,-n);
    return p;
  }catch(e){return null;}
}
function imageProxy(u){return isRealImage(u)?'/media?url='+encodeURIComponent(abs(u)):'';}
function buildRemarks(it){
  if(!it)return '';
  const parts=[];
  if(it.is_finished){const n=Number(it.total_episodes||it.episode_count||0);parts.push(n?'全'+n+'集':'已完结');}
  else if(it.episode_count){parts.push('更新至'+it.episode_count+'集');}
  if(it.score)parts.push(it.score+'分');
  if(Array.isArray(it.tags)&&it.tags.length)parts.push(it.tags.slice(0,3).join('·'));
  return parts.join(' · ');
}
function fromApiItem(it){
  return {vod_id:String(it.id||it.video_id||''),vod_name:cleanTitle(it.title||''),vod_pic:imageProxy(it.cover||''),vod_remarks:buildRemarks(it),vod_score:it.score||0,vod_hot:it.hot||0,vod_tags:it.tags||[],vod_desc:it.description||'',vod_episode_count:it.episode_count||0,vod_finished:!!it.is_finished,vod_original:!!it.is_original,vod_created:it.created_at||''};
}
function fromRankItem(it){const o=fromApiItem(it);o.vod_id=String(it.video_id||it.id||'');if(it.rank)o.vod_remarks=('#'+it.rank+' '+(it.metric_label||'')+(it.metric_value||'')+' · '+o.vod_remarks).replace(/ · $/,'');return o;}
function splitBlocks(html,cls){
  const starts=[];
  const re=new RegExp('<div[^>]*class="[^"]*\\\\b'+cls+'\\\\b[^"]*"[^>]*>','g');
  let m;
  while((m=re.exec(html)))starts.push(m.index);
  const out=[];
  for(let i=0;i<starts.length;i++)out.push(html.slice(starts[i],i+1<starts.length?starts[i+1]:Math.min(html.length,starts[i]+8000)));
  return out;
}
function parseCards(html){
  const blocks=splitBlocks(html,'hg-drama-card');
  const out=[],seen={};
  for(let i=0;i<blocks.length;i++){
    const b=blocks[i];
    const lm=b.match(/href="([^"]*\/video\/(\d+)\/)"/)||b.match(/href="([^"]*\/detail\/(\d+)\/)"/);
    if(!lm)continue;
    const id=lm[2];
    if(seen[id])continue;
    const tm=b.match(/class="[^"]*hg-drama-card__title[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
    let name=tm?cleanTitle(tm[1]):'';
    if(!name){const am=b.match(/<img[^>]+alt="([^"]+)"/i);if(am)name=cleanTitle(am[1]);}
    if(!name||/^\d+$/.test(name))continue;
    const pics=[];
    const ri=/(?:data-src|data-original|src)="([^"]+)"/gi;
    let x;
    while((x=ri.exec(b)))if(isRealImage(x[1]))pics.push(x[1]);
    const em=b.match(/hg-drama-card__episode[^>]*>([\s\S]*?)<\/span>/i);
    const sm=b.match(/hg-drama-card__score[^>]*>([\s\S]*?)<\/span>/i);
    const dm=b.match(/hg-drama-card__desc[^>]*>([\s\S]*?)<\/p>/i);
    seen[id]=1;
    out.push({vod_id:id,vod_name:name,vod_pic:imageProxy(pics[0]||''),vod_remarks:[em&&cleanTitle(em[1]),sm&&cleanTitle(sm[1])].filter(Boolean).join(' · '),vod_tags:[],vod_desc:dm?cleanTitle(dm[1]):''});
  }
  return out;
}
function parseRankCards(html){
  const blocks=splitBlocks(html,'hg-rank-item');
  const out=[],seen={};
  const src=blocks.length?blocks:[html];
  for(let i=0;i<src.length;i++){
    const b=src[i];
    const lm=b.match(/href="([^"]*\/detail\/(\d+)\/)"/);
    if(!lm)continue;
    const id=lm[2];
    if(seen[id])continue;
    const tm=b.match(/hg-rank-item__title[^>]*>([\s\S]*?)<\/a>/i)||b.match(/<a[^>]*>([\s\S]*?)<\/a>/i);
    const name=cleanTitle(tm?tm[1]:'');
    if(!name||name.length>80)continue;
    const pics=[];
    const ri=/(?:data-src|data-original|src)="([^"]+)"/gi;
    let x;
    while((x=ri.exec(b)))if(isRealImage(x[1]))pics.push(x[1]);
    const tg=b.match(/hg-rank-item__tags[^>]*>([\s\S]*?)<\/[a-z]+>/i);
    seen[id]=1;
    out.push({vod_id:id,vod_name:name,vod_pic:imageProxy(pics[0]||''),vod_remarks:tg?cleanTitle(tg[1]):'排行榜',vod_tags:[],vod_desc:''});
  }
  return out;
}
function parseChigua(html){
  const starts=[];
  const re=/<a[^>]*class="[^"]*hg-post-card[^"]*"[^>]*>/g;
  let m;
  while((m=re.exec(html)))starts.push(m.index);
  const out=[],seen={};
  for(let i=0;i<starts.length;i++){
    const b=html.slice(starts[i],i+1<starts.length?starts[i+1]:Math.min(html.length,starts[i]+6000));
    const hm=b.match(/href="\/archives\/(\d+)\//);
    if(!hm)continue;
    const pid=hm[1];
    if(seen[pid])continue;
    const tm=b.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
    const name=cleanTitle(tm?tm[1]:'');
    if(!name||name.length>120)continue;
    const im=b.match(/<img[^>]+data-src="([^"]+)"/i)||b.match(/<img[^>]+src="([^"]+)"/i);
    const mm=b.match(/hg-post-card__meta[^>]*>([\s\S]*?)<\/p>/i);
    seen[pid]=1;
    out.push({vod_id:'archives_'+pid,vod_name:name,vod_pic:imageProxy(im?im[1]:''),vod_remarks:mm?cleanTitle(mm[1]):'吃瓜',vod_tags:[],vod_desc:''});
  }
  return out;
}
function parseEpisodes(id,html){
  const list=[{ep:'1',url:SITE+'/video/'+id+'/',title:epTitle(1)}];
  const seen={'1':1};
  const re=new RegExp('href="([^"]*\\/video\\/'+id+'\\/ep-(\\d+)\\/)"','gi');
  let m;
  while((m=re.exec(html))){
    const n=m[2];
    if(!seen[n]){seen[n]=1;list.push({ep:n,url:abs(m[1]),title:epTitle(n)});}
  }
  return list.sort(function(a,b){return Number(a.ep)-Number(b.ep);});
}
function coverOf(html){
  const m=html.match(/id=["']videoInitialData["'][^>]*>([\s\S]*?)<\/script>/i);
  if(m){try{const d=JSON.parse(m[1]);if(isRealImage(d.coverSrc))return d.coverSrc;}catch(e){}}
  const og=html.match(/<meta[^>]+(?:property|name)=["']og:image["'][^>]+content=["']([^"']+)["']/i);
  return og&&isRealImage(og[1])?og[1]:'';
}
async function category(tid,sort,page,size){
  const api=await getJson(SITE+'/api/videos/category/'+encodeURIComponent(tid)+'?page='+page+'&size='+size+'&sort='+encodeURIComponent(sort));
  if(api&&api.data&&Array.isArray(api.data.items)&&api.data.items.length){
    const p=api.data.pagination||{};
    return {list:api.data.items.map(fromApiItem),page:p.page||page,pagecount:p.pages||1,total:p.total||api.data.items.length,limit:p.size||size,source:'api'};
  }
  const html=await getHtml(SITE+'/'+tid+('/'+(page>1?page+'/':'')));
  const cards=parseCards(html);
  const pm=html.match(/data-panel-total="(\d+)"/);
  const total=pm?Number(pm[1]):0;
  return {list:cards,page:page,pagecount:total?Math.max(1,Math.ceil(total/size)):1,total:total||cards.length,limit:size,source:'html'};
}
async function ranks(type,page,size){
  const api=await getJson(SITE+'/api/ranks/'+encodeURIComponent(type)+'?page='+page+'&size='+size);
  if(api&&api.data&&Array.isArray(api.data.items)&&api.data.items.length){
    const p=api.data.pagination||{};
    return {list:api.data.items.map(fromRankItem),page:p.page||page,pagecount:p.pages||1,total:p.total||api.data.items.length,limit:p.size||size,source:'api'};
  }
  const html=await getHtml(SITE+'/ranks/'+(type||'hot')+('/'+(page>1?page+'/':'')));
  const cards=parseRankCards(html);
  return {list:cards.slice(0,size),page:page,pagecount:1,total:cards.length,limit:size,source:'html'};
}
async function topics(slug,page,size){
  if(!slug){
    const api=await getJson(SITE+'/api/topics');
    const items=(api&&api.data&&api.data.items)||[];
    return {list:items.map(function(t){return {vod_id:'topic_'+t.slug,vod_name:cleanTitle(t.title),vod_pic:imageProxy(t.cover||''),vod_remarks:t.video_count+'部',vod_tags:[],vod_desc:t.intro||''};}),page:1,pagecount:1,total:items.length,limit:size,source:'api'};
  }
  const html=await getHtml(SITE+'/topics/'+encodeURIComponent(slug)+'/'+(page>1?'?page='+page:''));
  const cards=parseCards(html);
  const pm=html.match(/data-pages="(\d+)"/);
  return {list:cards.slice(0,size),page:page,pagecount:pm?Number(pm[1]):1,total:cards.length,limit:size,source:'html'};
}
async function chigua(cate,page,size){
  const base=cate&&cate!=='all'?'/chigua/'+encodeURIComponent(cate):'/chigua';
  const html=await getHtml(SITE+base+'/'+(page>1?'page/'+page+'/':''));
  const out=parseChigua(html);
  const pm=html.match(/data-pages="(\d+)"/);
  return {list:out.slice(0,size),page:page,pagecount:pm?Number(pm[1]):1,total:out.length,limit:size,source:'html'};
}
async function detail(id){
  if(/^archives_/.test(id)){
    const pid=id.replace('archives_','');
    const html=await getHtml(SITE+'/archives/'+pid+'/');
    const h1=(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)||[])[1];
    const tt=(html.match(/<title>([\s\S]*?)<\/title>/i)||[])[1];
    let name=cleanTitle(h1||tt);
    if(!name)name='吃瓜'+pid;
    let v='';
    const vm=html.match(/<video[^>]+src="(https?:\/\/[^"]+)"/i)||html.match(/<iframe[^>]+src="(https?:\/\/[^"]+)"/i)||html.match(/(https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4)[^\s"'<>]*)/i);
    if(vm)v=vm[1];
    return {list:[{vod_id:id,vod_name:name,vod_pic:imageProxy(coverOf(html)),vod_remarks:'吃瓜',vod_desc:'',vod_tags:[],episodes:v?[{ep:'1',url:v,title:epTitle(1)}]:[]}]};
  }
  const api=await getJson(SITE+'/api/videos/'+encodeURIComponent(id));
  const html=await getHtml(SITE+'/video/'+id+'/');
  const fallbackEps=parseEpisodes(id,html);
  if(api&&api.data&&api.data.id){
    const d=api.data;
    const eps=(d.episodes||[]).map(function(e){
      const n=String(e.ep_num);
      return {ep:n,url:n==='1'?SITE+'/video/'+id+'/':SITE+'/video/'+id+'/ep-'+n+'/',title:epTitle(n),duration:e.duration||0};
    });
    return {list:[{vod_id:String(d.id),vod_name:cleanTitle(d.title||id),vod_pic:imageProxy(d.cover||''),vod_remarks:buildRemarks(d),vod_desc:d.description||'',vod_score:d.score||0,vod_tags:d.tags||[],vod_year:(d.created_at||'').slice(0,4),vod_episode_count:d.episode_count||eps.length,vod_finished:!!d.is_finished,vod_original:!!d.is_original,vod_created:d.created_at||'',vod_author:(d.author&&d.author.name)||'',vod_hot:(d.counts&&d.counts.hot)||d.hot||0,vod_play_count:(d.counts&&d.counts.play)||0,vod_like:(d.counts&&d.counts.like)||0,vod_collect:(d.counts&&d.counts.collect)||0,episodes:eps.length?eps:fallbackEps,source:'api'}]};
  }
  return {list:[{vod_id:id,vod_name:cleanTitle((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)||[])[1])||id,vod_pic:imageProxy(coverOf(html)),vod_remarks:'',vod_desc:'',vod_tags:[],episodes:fallbackEps,source:'html'}]};
}
async function search(keyword,page,size){
  const api=await getJson(SITE+'/api/search?q='+encodeURIComponent(keyword)+'&page='+page+'&size='+size);
  if(api&&api.data&&Array.isArray(api.data.items)&&api.data.items.length){
    const p=api.data.pagination||{};
    return {list:api.data.items.map(fromApiItem),page:p.page||page,pagecount:p.pages||1,total:p.total||api.data.items.length,limit:p.size||size,source:'api'};
  }
  const html=await getHtml(SITE+'/search/video/'+encodeURIComponent(keyword)+'/');
  const cards=parseCards(html);
  return {list:cards,page:page,pagecount:1,total:cards.length,limit:size,source:'html'};
}
async function media(url){
  const fb=function(){return new Response(EMPTY_PNG,{headers:Object.assign({},CORS,{'content-type':'image/png'})});};
  if(!/^https?:\/\//i.test(url||''))return fb();
  let r=null;
  try{r=await fetch(url,{headers:{'User-Agent':UA,'Referer':SITE+'/'}});}catch(e){return fb();}
  if(!r||!r.ok)return fb();
  const b=new Uint8Array(await r.arrayBuffer());
  const direct=magic(b);
  if(direct)return new Response(b,{headers:Object.assign({},CORS,{'content-type':direct,'cache-control':'public,max-age=86400'})});
  const p=await aesDecrypt(b);
  const t=p?magic(p):'';
  if(p&&t)return new Response(p,{headers:Object.assign({},CORS,{'content-type':t,'cache-control':'public,max-age=86400'})});
  return fb();
}
async function proxyRaw(url,origin){
  if(!/^https?:\/\//i.test(url||''))return new Response(null,{status:400,headers:CORS});
  let r=null;
  try{r=await fetch(url,{headers:{'User-Agent':UA,'Referer':SITE+'/'}});}catch(e){return new Response(null,{status:502,headers:CORS});}
  const ct=r.headers.get('content-type')||'';
  const buf=new Uint8Array(await r.arrayBuffer());
  if(new TextDecoder().decode(buf.slice(0,7))==='#EXTM3U'){
    let base=null;
    try{base=new URL(url);}catch(e){base=null;}
    const absu=function(href){let t=href;try{t=new URL(href,base).href;}catch(e){}return t;};
    const isPl=function(href){return (String(href).split('?')[0]||'').toLowerCase().slice(-5)==='.m3u8';};
    const text=new TextDecoder().decode(buf).split('\n').map(function(line){
      const t=line.trim();
      if(!t)return line;
      if(t.charAt(0)==='#'){
        // 密钥改走 Worker：CDN 对带页面 Origin 的 crypt.key 一律 403，而浏览器跨域取 key 必带 Origin。
        if(/^#EXT-X-KEY/i.test(t))return line.replace(/URI="([^"]+)"/gi,function(w,p1){return 'URI="'+origin+'/key?url='+encodeURIComponent(absu(p1))+'"';});
        return line;
      }
      const a=absu(t);
      // 子播放列表(master -> variant)继续走 /raw，才能在下一层把 key 改写掉；
      // 分片保持上游绝对地址，让浏览器直连（Worker 出口带宽与免费额度都撑不住 3.5MB x 42）。
      return isPl(a)?origin+'/raw?url='+encodeURIComponent(a):a;
    }).join('\n');
    return new Response(text,{headers:Object.assign({},CORS,{'content-type':'application/vnd.apple.mpegurl','cache-control':'no-store'})});
  }
  // 上游非 2xx 必须如实回传：把失败洗成 200 空体，hls.js 会把空字节当密钥/分片解析，
  // 报 fragParsingError 而不是可诊断的加载失败。
  const nobody=(r.status<200||r.status===204||r.status===205||r.status===304);
  return new Response(nobody?null:buf,{status:r.status,headers:Object.assign({},CORS,{'content-type':ct||'application/octet-stream','cache-control':r.ok?'public,max-age=3600':'no-store'})});
}
const KEY_HOSTS=['tp10','tp1','tp2','tp3'];
const KEY_RANK_TTL=600000; // 10 分钟：探测结果短期缓存，过期重探
const keyRank={}; // { '<后缀>': { order:['tp10',...], at:ms } }
async function probeKeyHost(href){
  try{
    const r=await fetch(href,{headers:{'User-Agent':UA,'Referer':SITE+'/'}});
    if(!r.ok)return false;
    const b=new Uint8Array(await r.arrayBuffer());
    return b.length>0;
  }catch(e){return false;}
}
// 该后缀下「实测可用」的 tpN 候选 URL（按探测命中顺序）；缓存缺失或过期时并发探测一次。
async function keyCandidates(suf,rel,cur){
  const base=KEY_HOSTS.filter(function(p){return p!==cur;});
  const mk=function(p){return 'https://'+p+'.'+suf+rel;};
  let rank=keyRank[suf];
  if(!rank||Date.now()-rank.at>KEY_RANK_TTL){
    let hits=[];
    try{
      const rs=await Promise.all(base.map(function(p){return probeKeyHost(mk(p));}));
      for(let i=0;i<base.length;i++)if(rs[i])hits.push(base[i]);
    }catch(e){hits=[];}
    rank={order:hits,at:Date.now()};
    keyRank[suf]=rank;
  }
  const out=rank.order.map(mk);
  // 兜底：探测未命中的 host 仍按原顺序追加，避免一次误判就把可用镜像排除
  for(const p of base){const h=mk(p);if(out.indexOf(h)===-1)out.push(h);}
  return out;
}
async function proxyKey(request,url){
  if(!/^https?:\/\//i.test(url||''))return new Response(null,{status:400,headers:CORS});
  let u=null;
  try{u=new URL(url);}catch(e){return new Response(null,{status:400,headers:CORS});}
  // 只代理密钥文件，避免变成任意 URL 开放代理
  const last=(u.pathname.split('/').pop()||'').toLowerCase();
  if(!last.endsWith('.key'))return new Response(null,{status:400,headers:CORS});
  // key 只有 16 B 且同一 URL 会被反复取（每集一次、重试多次）：按请求 URL 存 caches.default，命中直接返回。
  let cache=null;
  try{
    cache=caches.default;
    const hit=await cache.match(request);
    if(hit)return hit;
  }catch(e){cache=null;}
  // 各 tpN 镜像的同名 crypt.key 字节一致（实测同一视频 16 字节完全相同）。
  // Worker 出口对 tp1..8 曾一律 403、tp9/11/12 是 530，只有 tp10 能过 —— 但镜像可用性会变，
  // 所以不再写死顺序：每个后缀做一次运行时探测（小 GET，并发），可用顺序缓存 KEY_RANK_TTL，
  // 之后按缓存顺序取；缓存为空或探测全失败时按原顺序兜底。
  const labels=u.host.split('.');
  const cands=[];
  if(labels.length>2&&/^tp[0-9]+$/.test(labels[0])){
    const suf=labels.slice(1).join('.');
    for(const href of await keyCandidates(suf,u.pathname+u.search,labels[0]))cands.push(href);
    cands.push(u.href);
  } else {
    cands.push(u.href);
  }
  for(const href of cands){
    try{
      const r=await fetch(href,{headers:{'User-Agent':UA,'Referer':SITE+'/'}});
      if(!r.ok)continue;
      const b=new Uint8Array(await r.arrayBuffer());
      if(!b.length)continue;
      const resp=new Response(b,{headers:Object.assign({},CORS,{'content-type':'application/octet-stream','cache-control':'public, max-age=3600','x-hg-key-src':new URL(href).host,'x-hg-key-at':String(Date.now())})});
      if(cache){try{await cache.put(request,new Response(resp.clone().body,resp));}catch(e){}}
      return resp;
    }catch(e){}
  }
  return new Response(null,{status:502,headers:CORS});
}
async function hlsLib(){
  const cdns=['https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js','https://unpkg.com/hls.js@1.5.17/dist/hls.min.js'];
  for(let i=0;i<cdns.length;i++){try{const r=await fetch(cdns[i]);if(r.ok){const b=await r.arrayBuffer();return new Response(b,{headers:Object.assign({},CORS,{'content-type':'application/javascript;charset=utf-8','cache-control':'public,max-age=604800'})});}}catch(e){}}
  return new Response('/* hls.js unavailable */',{status:502,headers:Object.assign({},CORS,{'content-type':'application/javascript'})});
}
function m3u8Info(text){
  let sec=0;
  const re=/#EXTINF:([\d.]+)/g;
  let m;
  while((m=re.exec(text)))sec+=parseFloat(m[1]);
  return {duration:Math.round(sec*10)/10,segments:(text.match(/#EXTINF/g)||[]).length,key:(text.match(/EXT-X-KEY:METHOD=([A-Z0-9-]+)/i)||[])[1]||'',master:/EXT-X-STREAM-INF/i.test(text)};
}
// 播放解析：官方 /api/videos/{id}/play 优先，页面 videoInitialData 兜底；并探测真实流时长以识别源站占位流

// ===== dx150-edge-v1 加密协议（站点 2026-11-09 起启用）=====
// 业务接口迁到 /api/{playback|public|dynamic|user}/request，内层才是真实 HTTP 请求。
// 握手：ECDH P-256 -> HKDF-SHA256 派生双密钥 -> AES-GCM 双向加密。
// 复刻自站点 edge-api-crypto.js + edge-cache-runtime.js 的 payload 结构。
const DX_PROTOCOL='dx150-edge-v1';
const DX_EP={user:'/api/user/request',playback:'/api/playback/request',public:'/api/public/request',dynamic:'/api/dynamic/request'};
function dxB64u(b){let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,i+8192));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function dxUb64u(v){const s=atob(v.replace(/-/g,'+').replace(/_/g,'/'));const b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);return b;}
function dxUb64(v){const s=atob(v);const b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);return b;}
function dxB64(b){let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,i+8192));return btoa(s);}
function dxNonce(seq){const b=new Uint8Array(12);new DataView(b.buffer).setUint32(8,seq,false);return b;}
const dxSessions={};
async function dxOpen(scope,base){
  const enc=new TextEncoder(),ecdh={name:'ECDH',namedCurve:'P-256'};
  const pair=await crypto.subtle.generateKey(ecdh,false,['deriveBits']);
  const pub=await crypto.subtle.exportKey('raw',pair.publicKey);
  const hr=await fetch(base+DX_EP[scope],{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({v:1,type:'hello',client_pub:dxB64u(new Uint8Array(pub))})});
  if(!hr.ok)throw new Error('dx hello '+hr.status);
  const hello=await hr.json();
  if(!hello||hello.v!==1||hello.type!=='hello')throw new Error('dx bad hello');
  const sp=await crypto.subtle.importKey('raw',dxUb64u(hello.server_pub),ecdh,false,[]);
  const shared=await crypto.subtle.deriveBits({name:'ECDH',public:sp},pair.privateKey,256);
  const hkdf=await crypto.subtle.importKey('raw',shared,'HKDF',false,['deriveKey']);
  const salt=dxUb64u(hello.salt);
  const info=[DX_PROTOCOL,scope,hello.site,hello.kid,hello.sid].join('\n');
  const mk=(d,o)=>crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt,info:enc.encode(info+'\n'+d)},hkdf,{name:'AES-GCM',length:256},false,[o]);
  const k=await Promise.all([mk('req','encrypt'),mk('res','decrypt')]);
  const lt=Math.floor(Date.now()/1000);
  const s={info,kid:hello.kid,sid:hello.sid,off:hello.server_time-lt,exp:lt+hello.expires_at-hello.server_time,seq:0,rk:k[0],sk:k[1]};
  dxSessions[scope+'@'+base]=s;return s;
}
async function dxCall(scope,base,packet){
  const enc=new TextEncoder();
  let s=dxSessions[scope+'@'+base];
  if(!s||s.exp<=Math.floor(Date.now()/1000)+5)s=await dxOpen(scope,base);
  const seq=++s.seq,ts=Math.floor(Date.now()/1000)+s.off,iv=dxNonce(seq);
  const p=d=>({name:'AES-GCM',iv,additionalData:enc.encode([s.info,d,seq,ts].join('\n'))});
  const c=await crypto.subtle.encrypt(p('req'),s.rk,enc.encode(JSON.stringify({request:packet})));
  const rr=await fetch(base+DX_EP[scope],{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({v:1,type:'call',kid:s.kid,sid:s.sid,seq,ts,ciphertext:dxB64u(new Uint8Array(c))})});
  if(!rr.ok){delete dxSessions[scope+'@'+base];throw new Error('dx call '+rr.status);}
  const j=await rr.json();
  const plain=await crypto.subtle.decrypt(p('res'),s.sk,dxUb64u(j.ciphertext));
  const inner=JSON.parse(new TextDecoder().decode(plain));
  return {status:inner.status,body:new TextDecoder().decode(dxUb64(inner.body))};
}
function dxPacket(method,path,obj){
  const bytes=new TextEncoder().encode(obj===undefined?'':JSON.stringify(obj));
  return {method,path,body:dxB64(bytes),content_type:obj===undefined?'':'application/json',visitor_id:''};
}
// 取播放地址：优先走加密 playback 端点，失败再回退旧接口。
// 源站 WAF 会按出口 IP 封禁 /api/playback/*（Cloudflare Worker 出口对 huangguoai.io 返回 403 封禁页），
// 主域失败时依次换源站公布的备用入口：huangguoai.com + escape-config 的 fallback_main_origin 与通配后缀。
const DX_ESCAPE_CF=['https://d2f1636icqru0f.cloudfront.net','https://d2prlw64zv3q3a.cloudfront.net'];
let dxEscapeCache={at:0,main:'',suffixes:[]};
let dxLastBase='';
function dxRandLabel(){const L='abcdefghijklmnopqrstuvwxyz',C='abcdefghijklmnopqrstuvwxyz0123456789';let s=L[Math.floor(Math.random()*26)];for(let i=0;i<5;i++)s+=C[Math.floor(Math.random()*36)];return s;}
async function dxEscapeConfig(){
  const now=Date.now();
  if(dxEscapeCache.at&&now-dxEscapeCache.at<600000)return dxEscapeCache;
  try{
    const slot=Math.floor(now/300000);
    for(const o of DX_ESCAPE_CF){
      try{
        const r=await fetch(o+'/escape-config/'+slot+'.json');
        if(!r.ok)continue;
        const j=await r.json();
        const g=(j&&j.fallback_wildcard_suffixes)||{};
        const list=[];
        for(const k of Object.keys(g))for(const e of (g[k]||[]))if(e&&e.suffix&&list.indexOf(e.suffix)<0)list.push(e.suffix);
        const main=(j&&j.fallback_main_origin)||'';
        if(list.length||main){dxEscapeCache={at:now,main:main,suffixes:list};return dxEscapeCache;}
      }catch(e){}
    }
  }catch(e){}
  return dxEscapeCache;
}
async function playViaDx(id,ep){
  const cfg=await dxEscapeConfig();
  const bases=[];
  const push=(b)=>{b=String(b||'').replace(/\/+$/,'');if(b&&bases.indexOf(b)<0)bases.push(b);};
  push(dxLastBase);push(SITE);push('https://huangguoai.com');push(cfg.main);
  for(const s of cfg.suffixes)push('https://'+dxRandLabel()+'.'+s);
  for(const base of bases){
    try{
      const r=await dxCall('playback',base,dxPacket('POST','/api/videos/'+id+'/episodes/'+ep+'/playback',{}));
      if(r.status!==200)continue;
      const d=JSON.parse(r.body).data||{};
      const st=d.streams||{};
      const url=st.main||st.preview||'';
      if(url){dxLastBase=base;return {url:url,hevc:st.hevc||'',cdn:d.cdn||{},duration:0,base:base};}
    }catch(e){}
  }
  return null;
}

async function play(page,ep){
  const id=(String(page||'').match(/\/video\/(\d+)/)||String(page||'').match(/^(\d+)$/)||[])[1]||'';
  const epNum=String(ep||'1');
  let stream='',declared=0,title='',source='page';
  if(id){
    const api=await getJson(SITE+'/api/videos/'+id+'/play?ep='+encodeURIComponent(epNum));
    if(api&&api.data&&api.data.video_url){
      stream=String(api.data.video_url||'');
      declared=Number(api.data.duration)||0;
      title=api.data.title||'';
      source='api';
    }
  }
  if(!stream){
    const html=await getHtml(page);
    const m=html.match(/id=["']videoInitialData["'][^>]*>([\s\S]*?)<\/script>/i);
    if(m){
      try{
        const d=JSON.parse(m[1]);
        stream=(d.epPlaySrcs&&d.epPlaySrcs[epNum])||d.videoSrc||'';
        if(!declared)declared=Number(d.duration)||0;
      }catch(e){}
    }
    if(!stream){const mm=html.match(/https?:\/\/[^"'<>\s]+?\.(?:m3u8|mp4)(?:\?[^"'<>\s]*)?/i);if(mm)stream=mm[0];}
  }
  stream=String(stream).replace(/\\u0026/g,'&').replace(/\\\//g,'/');
  let probe=null,incomplete=false;
  if(stream&&/\.m3u8/i.test(stream)){
    try{
      const r=await fetch(stream,{headers:{'User-Agent':UA,'Referer':SITE+'/'}});
      if(r.ok){
        probe=m3u8Info(await r.text());
        if(declared&&probe.duration&&probe.duration<declared*0.8)incomplete=true;
      }
    }catch(e){}
  }
  return {id:id,ep:epNum,stream:stream,declared:declared,title:title,source:source,probe:probe,incomplete:incomplete};
}

// ===== 反爬防护 =====
// 三层：浏览器指纹校验 -> 时间窗口签名 -> Cache API 缓存。
// 目标是把脚本化爬虫挡在回源之前，正常浏览器零感知。
const HG_SIG_SECRET='hg-dx150-2026-11-w7Qm4pLz';
// 浏览器真实请求一定带这些头；纯脚本客户端通常缺 Referer/Sec-Fetch 或 UA 明显是库
const HG_ALLOW_ORIGINS=['https://drdrdrrddrdr.github.io'];
const HG_FREELOAD_UA=/HGhub|HPP-dev|Dart\//i;
function isAllowedOrigin(req){const o=req.headers.get('Origin')||'';if(o)return HG_ALLOW_ORIGINS.indexOf(o)!==-1;const r=req.headers.get('Referer')||'';return HG_ALLOW_ORIGINS.some(function(x){return r.indexOf(x)===0;});}
function isFreeloaderUA(req){const ua=req.headers.get('User-Agent')||'';return HG_FREELOAD_UA.test(ua);}
function looksLikeBrowser(req){
  const h=req.headers;
  const ua=(h.get('User-Agent')||'').toLowerCase();
  if(!ua)return false;
  // 明确的脚本/工具特征
  if(/curl\/|wget\/|python-requests|python-urllib|aiohttp|httpx|scrapy|go-http-client|java\/|okhttp|axios\/|node-fetch|undici|libwww|httpclient|postmanruntime|insomnia|apache-httpclient/.test(ua))return false;
  // 无头浏览器
  if(/headlesschrome|phantomjs|selenium|puppeteer|playwright/.test(ua))return false;
  const secFetch=(h.get('Sec-Fetch-Site')||'')+(h.get('Sec-Fetch-Mode')||'');
  const ref=h.get('Referer')||'';
  const org=h.get('Origin')||'';
  // 浏览器跨域请求会带 Origin 或 Referer，且现代浏览器带 Sec-Fetch-*
  const hasSiteHint=!!(ref||org||secFetch);
  return hasSiteHint;
}
// 时间窗口 HMAC：前端用同一算法生成，窗口 5 分钟，前后各容忍 1 个窗口
async function hmacHex(msg){
  const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(HG_SIG_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const sig=new Uint8Array(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(msg)));
  return Array.from(sig).map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function verifySig(req,url){
  const ts=Number(req.headers.get('X-HG-Ts')||'0');
  const sig=req.headers.get('X-HG-Sig')||'';
  if(!ts||!sig)return {ok:false,reason:'missing'};
  const now=Math.floor(Date.now()/1000);
  const win=Math.floor(ts/300);
  const cur=Math.floor(now/300);
  if(Math.abs(cur-win)>1)return {ok:false,reason:'expired'};
  const path=url.pathname+url.search;
  const expect=await hmacHex(win+'\n'+path);
  // 常量时间比较
  if(sig.length!==expect.length)return {ok:false,reason:'bad'};
  let diff=0;
  for(let i=0;i<sig.length;i++)diff|=sig.charCodeAt(i)^expect.charCodeAt(i);
  return {ok:diff===0,reason:diff===0?'':'bad'};
}
// 缓存策略：列表/详情/分类这类读接口缓存，播放地址因签名时效不缓存
function cacheTTL(p){
  if(p==='/'||p==='/categories')return 3600;
  if(p.indexOf('/category/')===0)return 300;
  if(p.indexOf('/ranks/')===0)return 600;
  if(p.indexOf('/topics')===0)return 900;
  if(p.indexOf('/chigua')===0)return 900;
  if(p.indexOf('/detail/')===0)return 600;
  if(p.indexOf('/search/')===0)return 180;
  return 0;
}
function jsonBlocked(reason){
  return new Response(JSON.stringify({error:'forbidden',reason:reason}),{status:403,headers:Object.assign({},CORS,{'content-type':'application/json;charset=utf-8','cache-control':'no-store'})});
}


// ===== 无感人机验证（proof token）=====
// 思路：前端采集真实交互信号并本地打分，提交给 /api/challenge 换取 proof。
// proof 是 HMAC 签名的短票据，绑定「时间窗口 + 客户端指纹」，业务请求必须带上。
// 爬虫即使拿到签名密钥，也必须先证明有真实交互才拿得到 proof。
const HG_PROOF_SECRET='hg-proof-2026-11-k9Vn3rTx';
const PROOF_TTL=1800; // proof 有效期 30 分钟

// 客户端指纹：IP + UA 的粗哈希，不存原始值，只用于绑定 proof
async function clientFingerprint(req){
  // 只取 UA 的稳定部分做指纹。不绑 IP：移动网络与代理会让出口 IP 漂移，
  // 绑 IP 会造成正常用户 proof 失效，属于误杀。
  const ua=(req.headers.get('User-Agent')||'').slice(0,180);
  const lang=(req.headers.get('Accept-Language')||'').slice(0,40);
  const raw=ua+'|'+lang;
  const buf=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw)));
  return Array.from(buf.slice(0,8)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function signProof(fp,win){
  return hmacWith(HG_PROOF_SECRET, fp+'\n'+win);
}
async function hmacWith(secret,msg){
  const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const sig=new Uint8Array(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(msg)));
  return Array.from(sig).map(b=>b.toString(16).padStart(2,'0')).join('');
}
// 交互信号打分：真实浏览器会自然产生这些，脚本要么没有要么刻意伪造
function scoreSignals(s){
  if(!s||typeof s!=='object')return {score:0,why:'no-signals'};
  let score=0;const why=[];
  // 1) 页面存活时长：真人在页面上停留才会发请求
  const dwell=Number(s.dwell)||0;
  if(dwell>=800&&dwell<=600000){score+=25;why.push('dwell');}
  // 2) 指针移动采样：真鼠标/手指会产生连续轨迹
  const moves=Number(s.moves)||0;
  if(moves>=6&&moves<=5000){score+=25;why.push('moves');}
  // 3) 轨迹抖动：真人轨迹有非零的坐标方差，脚本常是匀速直线或零
  const jitter=Number(s.jitter)||0;
  if(jitter>0.5&&jitter<200){score+=20;why.push('jitter');}
  // 4) 事件时间差多样性：真人事件间隔不均匀
  const spread=Number(s.spread)||0;
  if(spread>3){score+=15;why.push('spread');}
  // 5) 硬件并发与设备内存：真实设备会暴露，无头环境常缺失或异常
  const cores=Number(s.cores)||0;
  if(cores>=2&&cores<=64){score+=8;why.push('cores');}
  // 6) 时区与语言：浏览器有，纯 HTTP 客户端没有
  if(typeof s.tz==='string'&&s.tz.length>=3&&s.tz.length<=64){score+=7;why.push('tz');}
  return {score,why:why.join(',')};
}
async function issueProof(req){
  let body=null;
  try{ body=await req.json(); }catch(e){ return json({error:'bad-body'},400); }
  const r=scoreSignals(body&&body.signals);
  if(r.score<70)return json({ok:false,score:r.score,why:r.why},403);
  const fp=await clientFingerprint(req);
  const win=Math.floor(Date.now()/1000/PROOF_TTL);
  const sig=await signProof(fp,win);
  return json({ok:true,score:r.score,proof:win+'.'+sig,ttl:PROOF_TTL});
}
async function verifyProof(req){
  const p=req.headers.get('X-HG-Proof')||'';
  const dot=p.indexOf('.');
  if(dot<=0)return {ok:false,reason:'missing'};
  const win=Number(p.slice(0,dot));
  const sig=p.slice(dot+1);
  if(!win||!sig)return {ok:false,reason:'malformed'};
  const cur=Math.floor(Date.now()/1000/PROOF_TTL);
  // 允许当前窗口与上一个窗口，避免签发与使用跨窗口时被误判过期
  if(win>cur||cur-win>1)return {ok:false,reason:'expired'};
  const fp=await clientFingerprint(req);
  const expect=await signProof(fp,win);
  if(sig.length!==expect.length)return {ok:false,reason:'bad'};
  let diff=0;
  for(let i=0;i<sig.length;i++)diff|=sig.charCodeAt(i)^expect.charCodeAt(i);
  return diff===0?{ok:true}:{ok:false,reason:'bad'};
}

async function handle(request){
  if(request.method==='OPTIONS')return new Response(null,{headers:CORS});
  const url=new URL(request.url);
  const origin=url.origin;
  try{
    // 静态资源与媒体代理不设防：图片/视频由 <img>/<video> 直接发起，不带自定义头
    if(url.pathname==='/hls.js')return hlsLib();
    if(url.pathname==='/media')return media(url.searchParams.get('url'));
    if(url.pathname==='/raw')return proxyRaw(url.searchParams.get('url'),origin);
    if(url.pathname==='/key')return proxyKey(request,url.searchParams.get('url'));
    if(url.pathname.indexOf('/api')!==0){
      // 根路径保留探活横幅；其它未知路径（含已下线的 /dbg）一律 404，不再伪装成 API 根
      if(url.pathname==='/')return new Response('Huangguo Parser API',{headers:Object.assign({},CORS,{'content-type':'text/plain;charset=utf-8'})});
      return new Response('Not Found',{status:404,headers:Object.assign({},CORS,{'content-type':'text/plain;charset=utf-8'})});
    }

    // 挑战端点：签发无感 proof，不校验 proof 自身
    if(url.pathname==='/api/challenge'){
      if(!looksLikeBrowser(request))return jsonBlocked('ua');
      return issueProof(request);
    }

    // 免签名白名单：健康检查与分类枚举用于探活，不含业务数据
    const isPublic = url.pathname === '/api/' || url.pathname === '/api/categories';
    if(!isPublic){
      // 第 1 层：浏览器指纹
      if(!looksLikeBrowser(request))return jsonBlocked('ua');
      // 第 1.5 层：严格 Origin/Referer 白名单 + 薅量 UA 封禁
      if(isFreeloaderUA(request))return jsonBlocked('ua');
      if(!isAllowedOrigin(request))return jsonBlocked('origin');
      // 第 2 层：时间窗口签名
      const sv = await verifySig(request,url);
      if(!sv.ok)return jsonBlocked('sig:'+sv.reason);
      // 第 3 层：无感 proof。未携带 proof 时按「宽容放行」处理，
      // 避免老缓存页面的用户在部署瞬间被整体拒之门外；
      // 一旦带了 proof 就必须有效，伪造或过期一律拒绝。
      const hasProof = !!request.headers.get('X-HG-Proof');
      if(hasProof){
        const pv = await verifyProof(request);
        if(!pv.ok)return jsonBlocked('proof:'+pv.reason);
      }
    }

    const p=url.pathname.slice(4);

    // 第 3 层：Cache API，命中直接返回，不打源站
    const ttl = cacheTTL(p);
    let cache = null;
    if(ttl > 0){
      try{
        cache = caches.default;
        const hit = await cache.match(request);
        if(hit) return hit;
      }catch(e){ cache = null; }
    }
    const respond = async (resp) => {
      if(ttl > 0 && cache && resp.status === 200){
        try{
          const copy = new Response(resp.clone().body, resp);
          copy.headers.set('Cache-Control','public, max-age='+ttl);
          await cache.put(request, copy);
        }catch(e){}
      }
      return resp;
    };

    const page=Math.max(1,Number(url.searchParams.get('page')||1)||1);
    const size=Math.min(60,Math.max(1,Number(url.searchParams.get('size')||24)||24));
    const sort=url.searchParams.get('sort')||'latest';
    if(p==='/')return json({status:'ok',categories:CATEGORIES,sorts:SORTS});
    if(p==='/categories')return json({categories:CATEGORIES,sorts:SORTS,ranks:RANKS,chigua:CHIGUA});
    if(p==='/all'){
      const out={categories:CATEGORIES,sorts:SORTS,ranks:RANKS,chigua:CHIGUA,sections:{}};
      const sec=async function(k,fn){try{out.sections[k]=await fn();}catch(e){out.sections[k]={error:String(e)};}};
      await sec('recommend',function(){return category('ai-duanju','latest',1,12);});
      await sec('ranksHot',function(){return ranks('hot',1,10);});
      await sec('topics',function(){return topics('',1,9);});
      await sec('chigua',function(){return chigua('all',1,8);});
      return respond(json(out));
    }
    if(p.indexOf('/category/')===0)return json(await category(p.split('/')[2]||'ai-duanju',sort,page,size));
    if(p.indexOf('/ranks/')===0)return json(await ranks(p.split('/')[2]||'hot',page,size));
    if(p.indexOf('/topics')===0)return json(await topics(url.searchParams.get('slug')||'',page,size));
    if(p.indexOf('/chigua')===0)return json(await chigua(url.searchParams.get('cate')||'all',page,size));
    if(p.indexOf('/search/')===0)return json(await search(decodeURIComponent(p.split('/')[2]||''),page,size));
    if(p.indexOf('/detail/')===0)return json(await detail(p.split('/')[2]||''));
    if(p==='/play'){
      const rawParam=decodeURIComponent(url.searchParams.get('url')||'');
      const epParam=url.searchParams.get('ep')||'1';
      const idMatch=(String(rawParam).match(/\/video\/(\d+)/)||String(rawParam).match(/^(\d+)$/)||[])[1]||'';
      // 优先：新站加密 playback 端点，能拿到真正带签名的 streams.main
      if(idMatch){
        try{
          const dx=await playViaDx(idMatch,epParam);
          if(dx&&dx.url){
            let probe=null;
            try{
              const pr=await fetch(dx.url,{headers:{'User-Agent':UA,'Referer':SITE+'/',[dx.cdn&&dx.cdn.authKey||'x-cdn-auth']:dx.cdn&&dx.cdn.authValue||''}});
              if(pr.ok){
                const t=await pr.text();
                let sec=0;const re=/#EXTINF:([\d.]+)/g;let m;while((m=re.exec(t)))sec+=parseFloat(m[1]);
                probe={duration:Math.round(sec*10)/10,segments:(t.match(/#EXTINF/g)||[]).length};
              }
            }catch(e){}
            return respond(json({url:dx.url,proxy:origin+'/raw?url='+encodeURIComponent(dx.url),preferDirect:true,id:idMatch,ep:epParam,hevc:dx.hevc||'',source:'dx150',declaredDuration:probe?probe.duration:0,workerProbe:probe?{actualDuration:probe.duration,segments:probe.segments}:null}));
          }
        }catch(e){}
      }
      // 回退：旧解析路径
      const info=await play(rawParam,epParam);
      return respond(json({url:info.stream,proxy:info.stream?origin+'/raw?url='+encodeURIComponent(info.stream):'',preferDirect:true,id:info.id,ep:info.ep,title:info.title,source:info.source,declaredDuration:info.declared,workerProbe:info.probe?{actualDuration:info.probe.duration,segments:info.probe.segments,keyMethod:info.probe.key}:null}));
    }
    if(p==='/recommend')return json(await category('ai-duanju','latest',1,20));
    return respond(json(await category(p.replace(/^\//,'').replace(/\/$/,'')||'ai-duanju',sort,page,size)));
  }catch(e){return json({error:String((e&&e.message)||e)},502);}
}
addEventListener('fetch',function(e){e.respondWith(handle(e.request));});
