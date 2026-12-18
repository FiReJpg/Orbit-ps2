import {useState,useEffect,useRef,useLayoutEffect} from 'react'
import {ArrowLeft,Search,Download,Check,ExternalLink,FolderOpen,X,Link2,Disc3,ChevronRight,ShoppingBag,AlertCircle} from 'lucide-react'
import catalog from '../electron/catalog.json'
import localArt from './shop-art.json'
import sample from './preview.json'
import './shop.css'

type Title={title:string,genre?:string,year?:string,players?:string,studio?:string,cover?:string,bg?:string,alias?:string[]}
export type Job={state:string,name:string,received?:number,total?:number,speed?:number,error?:string,file?:string}
export type ShopStatus={job:Job|null,source:{host:string,loading:boolean,editions?:{name:string,type:string,size:string}[]}|null}
export type Command=(name:string,payload?:{title?:string,url?:string,index?:number})=>Promise<void>
const featured=['God of War II','Gran Turismo 4','Tekken 5','Shadow of the Colossus','Grand Theft Auto: San Andreas','Final Fantasy X','Need for Speed: Most Wanted','Resident Evil 4','Dragon Ball Z: Budokai Tenkaichi 3','Metal Gear Solid 3: Snake Eater','Ōkami','Kingdom Hearts II','Burnout 3: Takedown','Silent Hill 2',"Devil May Cry 3: Dante's Awakening",'Ratchet & Clank']
const norm=(s:string)=>s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'')
const records=(catalog as Title[]).map(g=>({g,rank:featured.indexOf(g.title),keys:[g.title,...(g.alias||[])].map(norm)}))
  .sort((a,b)=>(a.rank<0?999:a.rank)-(b.rank<0?999:b.rank)||a.g.title.localeCompare(b.g.title))
const local=new Set(localArt)
const examples=new Set(sample.map(g=>g.cover))
function Poster({g}:{g:Title}){
 const [broken,setBroken]=useState(false)
 const src=g.cover&&(local.has(g.cover)?'./shop/'+g.cover+'.webp':examples.has(g.cover)?'./art/'+g.cover+'.webp':window.consoleApp?'orbit://art/'+g.cover:undefined)
 return <div className="poster">{src&&!broken?<img loading="lazy" src={src} alt="" onError={()=>setBroken(true)}/>:<div><Disc3/>{g.title}</div>}</div>
}

export const running=(job?:Job|null)=>!!job&&['connecting','downloading','checking','extracting'].includes(job.state)
function bytes(n=0){
 const unit=n>=1073741824?3:n>=1048576?2:n>=1024?1:0
 return (n/1024**unit).toFixed(unit===3?2:unit?1:0)+' '+['B','KB','MB','GB'][unit]
}
export function Transfer({job,command}:{job:Job,command:Command}){
 const active=running(job)
 const progress=job.total?Math.min(100,100*(job.received||0)/job.total):undefined
 const label:Record<string,string>={connecting:'Connecting',downloading:'Downloading',checking:'Checking file',extracting:'Extracting',archive:'Saved · Extract manually',complete:'Added to library',error:'Download failed',cancelled:'Download cancelled'}
 return <aside className="transfer" aria-label="Download progress">
  <div>{job.state==='error'?<AlertCircle/>:active?<Download/>:<Check/>}
    <strong aria-live="polite">{label[job.state]}</strong>
    {progress!==undefined&&<strong>{Math.floor(progress)}%</strong>}
    <button aria-label={active?'Cancel download':'Dismiss download'} title={active?'Cancel download':'Dismiss'} onClick={()=>command(active?'cancel':'dismiss')}><X/></button>
  </div>
  <span>{job.file?.split(/[\\/]/).pop()||job.name}</span>
  {active&&<><progress max={100} value={progress}/><small>{bytes(job.received)}{job.total?' / '+bytes(job.total):''}{job.speed?' · '+bytes(job.speed)+'/s':''}</small></>}
  {job.error&&<small>{job.error}</small>}
  {job.state==='archive'&&<small>Extract the archive in your games folder, then rescan in Settings.</small>}
 </aside>
}
export function SourceBar({source,command}:{source:NonNullable<ShopStatus['source']>,command:Command}){
 const list=source.editions
 useLayoutEffect(()=>{
  if(list)document.querySelector<HTMLElement>('.edition')?.focus()
 },[list])
 if(list)return <div className="edition-screen">
  <section className="edition-sheet" role="dialog" aria-label="Select edition">
   <div className="heading"><h2>Choose an edition</h2><button className="close" aria-label="Close editions" onClick={()=>command('close')}><X/></button></div>
   <p>ROMsFun · Select a region and format to continue.</p>
   <div className="edition-list">
    {list.map(({name,type,size},index)=><button className="edition" key={index} onClick={()=>command('edition',{index})}>
     <Disc3/><span>{name}<small>{type}</small></span><span>{size}</span><Download/>
    </button>)}
   </div>
   <button className="textbtn" onClick={()=>command('page')}><ExternalLink/>View original page</button>
  </section>
 </div>
 return <div className="sourcebar">
  <button onClick={()=>command('back')} aria-label="Previous page"><ArrowLeft/></button>
  <strong>{source.host}</strong><span>{source.loading?'Connecting…':'Choose a file to save it in your games folder'}</span>
  <button onClick={()=>command('catalog')}>PS2 catalog</button>
  <button onClick={()=>command('external')} title="Open in browser" aria-label="Open in browser"><ExternalLink/></button>
  <button onClick={()=>command('close')}><X/>Close</button>
 </div>
}

type Props={games:Title[],folder?:string,job:Job|null,command:Command,pickFolder:()=>void,leave:()=>void}
export function Shop({games,folder,job,command,pickFolder,leave}:Props){
 const [query,setQuery]=useState('')
 const [limit,setLimit]=useState(24)
 const [chosen,choose]=useState<Title>()
 const [direct,toggle]=useState(false)
 const [url,setUrl]=useState('')
 const search=useRef<HTMLInputElement>(null)
 const previous=useRef<HTMLButtonElement|null>(null)
 const desktop=!!window.consoleApp
 const installed=new Set(games.map(g=>norm(g.title)))
 const q=norm(query)
 const results=q?records.filter(({keys})=>keys.some(k=>k.includes(q))).sort((a,b)=>
    Number(b.keys[0].startsWith(q))-Number(a.keys[0].startsWith(q))):records
 const active=running(job)
 const lookup=(title='')=>{
   if(!desktop){
     window.open(title?'https://romsfun.com/?s='+encodeURIComponent(title):'https://romsfun.com/roms/playstation-2/','_blank','noopener,noreferrer')
   }else if(!folder)pickFolder()
   else command('open',{title})
 }
 useLayoutEffect(()=>{search.current?.focus()},[])
 useLayoutEffect(()=>{
   if(chosen)document.querySelector<HTMLElement>(direct?'.direct-field':'.buy')?.focus()
   else if(previous.current){previous.current.focus({preventScroll:true});previous.current=null}
 },[chosen,direct])
 useEffect(()=>{if(active){toggle(false);setUrl('')}},[active])
 return <section className="store" aria-label="Shop">
  <div className="shop-main" inert={!!chosen}>
   <div className="shopline">
    <h1>{query?'Search results':'Explore PS2'}</h1>
    <label className="shop-search"><Search/><input ref={search} type="search" aria-label="Search Shop" placeholder="Search PS2 games" value={query} onChange={e=>{setQuery(e.target.value);setLimit(24);document.querySelector('.shelves')?.scrollTo(0,0)}}/></label>
    <button className="provider" disabled={active} onClick={()=>lookup(query.trim())}><ShoppingBag/>ROMsFun<ChevronRight/></button>
   </div>
   <div className="shelves">
    <div className="shopgrid">
     {results.slice(0,limit).map(({g},i)=><button key={g.title+i} className="product" onClick={e=>{previous.current=e.currentTarget;choose(g)}}>
      <Poster g={g}/>
      {installed.has(norm(g.title))&&<span className="owned"><Check/>In library</span>}
      <strong>{g.title}</strong><small>{[g.genre,g.year].filter(Boolean).join(' · ')||'PS2'}</small>
     </button>)}
    </div>
    {!results.length&&<div className="no-results"><p>No matching titles in Orbit’s index.</p><button className="provider" disabled={active} onClick={()=>lookup(query)}>Search ROMsFun<ChevronRight/></button></div>}
    {results.length>limit&&<button className="provider loadmore" onClick={()=>setLimit(n=>n+24)}>Show more games</button>}
   </div>
   <div className="shopfoot"><button onClick={leave} className="shopback"><ArrowLeft/>Back</button><span>{results.length.toLocaleString()} titles</span>
   {desktop&&<button onClick={pickFolder} title={folder}><FolderOpen/>{folder||'Choose games folder'}</button>}</div>
  </div>
  {chosen&&<div className="store-overlay" onClick={()=>{toggle(false);choose(undefined);setUrl('')}}>
   <article className="product-info" role="dialog" aria-label={chosen.title} onClick={e=>e.stopPropagation()}>
    <button className="shopback closeproduct" aria-label="Back to Shop" onClick={()=>{toggle(false);choose(undefined);setUrl('')}}><X/></button>
    <Poster g={chosen}/>
    <div className="product-copy">
     <small>PLAYSTATION 2</small>
     <h2>{chosen.title}</h2>
     <p>{[chosen.studio,chosen.genre,chosen.year].filter(Boolean).join(' · ')}</p>
     {installed.has(norm(chosen.title))&&<span className="library-tag"><Check/>In your library</span>}
     {direct?<><input type="url" className="direct-field" value={url} placeholder="https://…" aria-label="Direct download URL" onChange={e=>setUrl(e.target.value)}/>
      <button disabled={active||!url.trim()} className="buy" onClick={()=>command('direct',{title:chosen.title,url:url.trim()})}><Download/>Download</button>
      <button className="textbtn" onClick={()=>toggle(false)}>Use ROMsFun</button></>:<>
      <button className="buy" disabled={active} onClick={()=>lookup(chosen.title)}>{desktop&&!folder?<><FolderOpen/>Choose folder</>:<><Download/>{active?'Transfer in progress':'Download'}</>}</button>
      {desktop&&folder&&!active&&<button className="textbtn" onClick={()=>toggle(true)}><Link2/>Use direct link</button>}
     </>}
     <p className="shopnote">{!desktop?'Downloads open on ROMsFun in this preview. Use the desktop app to save games directly to your library.':direct?'Paste an HTTPS file link you have permission to download.':'Select your edition on ROMsFun. Availability varies by title. Download only games you have permission to use.'}</p>
     {folder&&<span className="destination"><FolderOpen/>{folder}</span>}
    </div>
   </article>
  </div>}
 </section>
}

export function shopKeys(key:string){
 const el=document.activeElement as HTMLElement
 const grid=Array.from(document.querySelectorAll<HTMLElement>('.product'))
 const detail=document.querySelector('.product-info')
 const scope=detail?'.product-info':'.shopline'
 const list=Array.from(document.querySelectorAll<HTMLElement>(scope+' :is(input,button:enabled), .transfer button'))
 const search=document.querySelector<HTMLElement>('.shop-search input')
 if(key==='Escape')return document.querySelector<HTMLButtonElement>(detail?'.closeproduct':'.shopback')?.click()
 if(key==='/'&&!detail)return search?.focus()
 if(key==='Enter'||key===' '){
   if(el===search)return grid[0]?.click()
   if(el.matches('.direct-field'))return document.querySelector<HTMLButtonElement>('.buy')?.click()
   return el.click()
 }
 if(!key.startsWith('Arrow'))return
 const step=key==='ArrowRight'||key==='ArrowDown'?1:-1
 const vertical=key==='ArrowUp'||key==='ArrowDown'
 const at=grid.indexOf(el)
 const more=document.querySelector<HTMLElement>('.loadmore')
 const nav=Array.from(document.querySelectorAll<HTMLElement>('header button'))
 if(detail){list[Math.max(0,list.indexOf(el)+step)]?.focus();return}
 if(nav.includes(el)){
   if(key==='ArrowDown')return search?.focus()
   if(!vertical)nav[nav.indexOf(el)+step]?.focus()
   return
 }
 if(at!==-1){
   const cols=getComputedStyle(document.querySelector('.shopgrid')!).gridTemplateColumns.split(' ').length
   const next=at+step*(vertical?cols:1)
   const target=next<0?search:grid[next]||more||document.querySelector<HTMLElement>('.transfer button')
   target?.focus()
   if(target?.matches('.product'))target.scrollIntoView({block:'nearest'})
   return
 }
 if(el===more&&step<0)return grid.at(-1)?.focus()
 if(key==='ArrowUp')return document.querySelector<HTMLElement>('nav .active')?.focus()
 if(key==='ArrowDown')return grid[0]?.focus()
 list[list.indexOf(el)+step]?.focus()
}
