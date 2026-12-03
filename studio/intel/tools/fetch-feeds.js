// node fetch-feeds.js --selftest | node fetch-feeds.js <provider> "<query>"
// Free public sources only. STATUS: parsers tested offline with fixtures (--selftest). LIVE fetching is NOT verified: the studio container
// blocks these hosts (HTTP 403 from the egress proxy), so it must run where the hosts are reachable (owner-approved scheduler / allowlist).
// Output = candidate records for data/*.json with access:'search-snippet'|'read-page'; a human/agent still verifies rights and facts.
const P={
 wikimedia:{url:q=>`https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=20&prop=imageinfo&iiprop=url|extmetadata|size&format=json`,
  parse:j=>Object.values((j.query||{}).pages||{}).map(p=>{const i=(p.imageinfo||[])[0]||{},m=i.extmetadata||{};return{kind:'photo',title:p.title,page_url:i.descriptionurl,file_url:i.url,license:(m.LicenseShortName||{}).value||'unknown',commercial_ok:/CC0|Public domain|CC BY(-SA)? /i.test((m.LicenseShortName||{}).value||'')?'yes':'unknown',attribution:(m.Artist||{}).value?'required':'check',resolution:i.width?i.width+'x'+i.height:null,watermark:'unknown',access:'search-snippet'}})},
 openverse:{url:q=>`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=20&license_type=commercial`,
  parse:j=>(j.results||[]).map(r=>({kind:'photo',title:r.title,page_url:r.foreign_landing_url,file_url:r.url,license:`${r.license} ${r.license_version||''}`.trim(),commercial_ok:'yes',attribution:r.attribution||'required',resolution:r.width?r.width+'x'+r.height:null,watermark:'unknown',access:'search-snippet'}))},
 youtube:{url:(q,k)=>`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=20&q=${encodeURIComponent(q)}&key=${k}`,needsKey:'YOUTUBE_API_KEY (owner creates a free key in Google Cloud; never commit it)',
  parse:j=>(j.items||[]).map(i=>({title:i.snippet.title,url:'https://www.youtube.com/watch?v='+i.id.videoId,platform:'YouTube',channel:i.snippet.channelTitle,published:i.snippet.publishedAt,views:null,access:'title-only'}))},
 gnews:{url:q=>`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en`,xml:true,
  parse:x=>[...x.matchAll(/<item>[\s\S]*?<title>(.*?)<\/title>[\s\S]*?<link>(.*?)<\/link>[\s\S]*?<pubDate>(.*?)<\/pubDate>/g)].map(m=>({headline:m[1].replace(/<!\[CDATA\[|\]\]>/g,''),source_url:m[2],published_date:new Date(m[3]).toISOString().slice(0,10),class:'unverified',needs_verification:true,access:'title-only'}))}
};
module.exports=P;
if(require.main===module){const a=process.argv.slice(2);
 if(a[0]==='--selftest'){let ok=0;const t=(n,r,w)=>{console.log(r===w?'ok  ':'FAIL',n,r,w);r===w&&ok++};
  t('wikimedia',P.wikimedia.parse({query:{pages:{1:{title:'File:A.jpg',imageinfo:[{url:'u',descriptionurl:'d',width:2000,height:1000,extmetadata:{LicenseShortName:{value:'CC BY-SA 4.0'},Artist:{value:'x'}}}]}}}})[0].commercial_ok,'yes');
  t('wikimedia-unknown',P.wikimedia.parse({query:{pages:{1:{title:'File:B.jpg',imageinfo:[{url:'u',descriptionurl:'d',extmetadata:{}}]}}}})[0].commercial_ok,'unknown');
  t('openverse',P.openverse.parse({results:[{title:'t',foreign_landing_url:'p',url:'u',license:'by',license_version:'4.0',width:10,height:5}]})[0].license,'by 4.0');
  t('youtube',P.youtube.parse({items:[{id:{videoId:'abc'},snippet:{title:'T',channelTitle:'C',publishedAt:'2026-01-01'}}]})[0].access,'title-only');
  t('gnews',P.gnews.parse('<item><title><![CDATA[Hello]]></title><link>http://x</link><pubDate>Mon, 01 Dec 2026 10:00:00 GMT</pubDate></item>')[0].published_date,'2026-12-01');
  console.log(ok+'/5 parsers ok (offline fixtures only; live fetch untested)');process.exit(ok===5?0:1);}
 const p=P[a[0]];if(!p){console.error('providers:',Object.keys(P).join(', '));process.exit(2)}
 const key=p.needsKey?process.env.YOUTUBE_API_KEY:null;if(p.needsKey&&!key){console.error('needs',p.needsKey);process.exit(2)}
 fetch(p.url(a[1]||'starlink',key),{headers:{'user-agent':'studio-research/1.0'}}).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return p.xml?r.text():r.json()}).then(d=>console.log(JSON.stringify(p.parse(d),null,1))).catch(e=>{console.error('FETCH FAILED:',e.message);process.exit(3)});}
