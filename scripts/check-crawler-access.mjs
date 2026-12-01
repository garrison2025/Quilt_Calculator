import assert from 'node:assert/strict';
import fs from 'node:fs';
const bots=['Googlebot','bingbot','OAI-SearchBot','Claude-SearchBot','PerplexityBot','ChatGPT-User','Claude-User','Perplexity-User'];
const paths=['/','/calculators/','/quilt-backing-calculator/','/quilt-binding-calculator/','/quilt-border-calculator/','/fabric-yardage-calculator/','quilt-fabric-calculator/','/fabric-yards-to-inches/','/quilt-batting-calculator/','/quilt-sashing-calculator/','/about/','/privacy/'].map(p=>p.startsWith('/')?p:'/'+p);
const origin='https://quiltcutplanner.com';
// ASCII route subset of REP: merge equally specific groups, longest matching
// rule wins, Allow wins ties. Specific product tokens override wildcard.
function allowed(text,bot,path){
  const groups=[];let group;
  for(const raw of text.replace(/^\uFEFF/,'').split(/\r?\n/)){
    const m=raw.split('#',1)[0].trim().match(/^([\w-]+)\s*:\s*(.*)$/);
    if(!m)continue;
    const key=m[1].toLowerCase(),value=m[2].trim();
    if(key==='user-agent'){
      if(!group||group.rules.length){group={agents:[],rules:[]};groups.push(group);}
      if(value)group.agents.push(value.toLowerCase());
    }else if(group&&(key==='allow'||key==='disallow'))group.rules.push({allow:key==='allow',pattern:value});
  }
  const product=bot.toLowerCase();
  const exact=groups.filter(g=>g.agents.includes(product));
  const selected=exact.length?exact:groups.filter(g=>g.agents.includes('*'));
  let winner=null;
  for(const rule of selected.flatMap(g=>g.rules)){
    if(!rule.pattern.startsWith('/'))continue;
    const end=rule.pattern.endsWith('$');
    const body=end?rule.pattern.slice(0,-1):rule.pattern;
    const escaped=body.split('*').map(x=>x.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&')).join('.*');
    if(!new RegExp('^'+escaped+(end?'$':'')).test(path))continue;
    const size=body.replace(/\*/g,'').length;
    if(!winner||size>winner.size||(size===winner.size&&rule.allow))winner={...rule,size};
  }
  return winner?.allow??true;
}
function restrictive(value){
  return /(?:^|[\s,:;])(?:noindex|nosnippet|none)(?=$|[\s,;])|(?:^|[\s,;])max-snippet\s*:\s*0(?=$|[\s,;])/i.test(value||'');
}
function blockedMeta(html){
  return (html.match(/<meta\b[^>]*>/gi)||[]).filter(t=>/\bname=["'](?:robots|googlebot|bingbot|oai-searchbot|claude-searchbot|perplexitybot)["']/i.test(t))
    .some(t=>restrictive(t.match(/\bcontent=["']([^"']*)["']/i)?.[1]));
}
function auditPolicy(text){
  for(const bot of bots)for(const path of [...paths,'/robots.txt','/sitemap.xml','/llms.txt','/images/hub.webp']){
    assert.ok(allowed(text,bot,path),'robots.txt blocks '+bot+' at '+path);
  }
  console.log('PASS robots policy: '+bots.length+' search/fetcher tokens, all approved URLs and representative resources.');
}
async function get(path,agent){
  const response=await fetch(origin+path,{redirect:'follow',cache:'no-store',signal:AbortSignal.timeout(15000),headers:{'Cache-Control':'no-cache',...(agent?{'User-Agent':agent}:{})}});
  return {response,body:await response.text()};
}
function selfTest(){
  assert.equal(allowed('User-agent: *\nDisallow: /','Googlebot','/'),false);
  assert.equal(allowed('User-agent: *\nDisallow: /\nUser-agent: OAI-SearchBot\nAllow: /','OAI-SearchBot','/'),true);
  assert.equal(allowed('User-agent: *\nAllow: /\nUser-agent: OAI-SearchBot\nDisallow: /','OAI-SearchBot','/'),false);
  assert.equal(allowed('User-agent: *\nDisallow: /foo*\nAllow: /foo/bar$','bingbot','/foo/bar'),true);
  assert.equal(allowed('User-agent: *\nDisallow: /foo*\nAllow: /foo/bar$','bingbot','/foo/bar/'),false);
  assert.equal(allowed('User-agent: X\nDisallow: /foo\nUser-agent: X\nAllow: /foo','X','/foo'),true);
  assert.equal(allowed('User-agent: *\nDisallow:\nUser-agent: X\nAllow: /','X','/'),true);
  for(const v of ['noindex, follow','nosnippet','googlebot: noindex','max-snippet: 0','none'])assert.ok(restrictive(v));
  assert.ok(!restrictive('index,follow,max-image-preview:large'));
  assert.ok(blockedMeta('<meta name="robots" content="nosnippet">'));
  auditPolicy(fs.readFileSync('public/robots.txt','utf8'));
  console.log('PASS crawler-policy regression tests.');
}
async function live(){
  const robots=await get('/robots.txt');
  assert.equal(robots.response.status,200,'Production robots.txt unavailable');
  auditPolicy(robots.body);
  const llms=await get('/llms.txt');
  assert.equal(llms.response.status,200,'Public llms.txt unavailable');
  for(const path of paths)assert.ok(llms.body.includes(origin+path),'llms.txt missing '+path);
  assert.ok(!/\/(?:lab|qa)\//.test(llms.body),'llms.txt exposes excluded research routes');
  for(const path of paths){
    const {response,body}=await get(path);
    assert.equal(response.status,200,'Public document unavailable: '+path);
    assert.ok(!restrictive(response.headers.get('x-robots-tag'))&&!blockedMeta(body),'Snippet/indexing restriction: '+path);
    assert.ok(body.includes('<h1')&&body.includes('application/ld+json'),'Missing static heading/schema: '+path);
    if(!['/about/','/privacy/'].includes(path))assert.ok(body.includes('data-answer-first=')&&body.includes('data-geo-citations='),'Missing static answer or sources: '+path);
    assert.ok(body.includes('property="og:url" content="'+origin+path+'"'),'Social URL missing/noncanonical: '+path);
  }
  console.log('PASS live snippet eligibility, static answers, sources, canonical social URLs and llms.txt.');
  // Synthetic headers are not authenticated bots. Report problems separately
  // without weakening the WAF or claiming verified crawler access.
  const observations=await Promise.all(bots.map(async bot=>{
    const results=[];
    for(const path of ['/','/quilt-backing-calculator/','/fabric-yards-to-inches/']){
      try{
        const {response,body}=await get(path,bot);
        results.push({path,status:response.status,ok:response.status===200&&body.includes('data-answer-first=')&&!restrictive(response.headers.get('x-robots-tag'))&&!blockedMeta(body)});
      }catch(e){results.push({path,ok:false,error:String(e)});}
    }
    return {bot,results};
  }));
  for(const item of observations)console.log('UA probe '+item.bot+': '+JSON.stringify(item.results));
  const failures=observations.flatMap(x=>x.results.filter(y=>!y.ok).map(y=>x.bot+' '+y.path));
  if(failures.length)console.warn('Synthetic UA probes need verified-bot investigation: '+failures.join(', '));
  else console.log('PASS synthetic UA probes (not authenticated crawler evidence).');
}
if(process.argv.includes('--self-test'))selfTest();
else if(process.argv.includes('--production'))await live();
else throw Error('Use --self-test or --production');
