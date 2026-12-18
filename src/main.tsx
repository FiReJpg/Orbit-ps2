import {useState,useEffect,useLayoutEffect,useRef,ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {Search, Settings, Ellipsis, LayoutGrid, Plus, Play, Heart, Clock3, Users, ChevronRight, X, FolderOpen, Monitor, Image, Gamepad2, RefreshCw, Check, Power, Maximize, Disc3, Info, UserRound, ChevronDown, Star, ArrowLeft} from 'lucide-react'
import {useControls} from './controls'
import preview from './preview.json'
import './style.css'
import {Shop,SourceBar,Transfer,shopKeys,ShopStatus,Command} from './Shop'

type Game={id:string,title:string,file?:string,serial?:string,genre?:string,year?:string,players?:string,studio?:string,cover?:string,bg?:string,logo?:string,seconds?:number}
type Library={games:Game[],exe?:string,ready?:boolean,folder?:string,ini?:string,wall?:string,bound?:boolean,isolated?:boolean,problem?:string,skipped?:string[]}
type Panel='Settings'|'Game Library'|'Search'|'Options'|'Profile'|'Game Details'|'PS Button'|'Desktop App'|'Exit Orbit'|'Background'|null
declare global {interface Window {consoleApp?:{
 shop:(command:string,value?:{title?:string,url?:string,index?:number})=>Promise<ShopStatus>,onShop:(cb:(value:ShopStatus)=>void)=>()=>void,
 library:()=>Promise<Library>,pick:(kind:string)=>Promise<boolean>,bind:()=>Promise<string>,launch:(id:string,full:boolean)=>Promise<void>,fullscreen:()=>void,quit:()=>void
}}}
const api=window.consoleApp
const bundled=new Set(preview.flatMap(g=>[g.cover,g.logo,g.bg]))
const image=(name?:string)=>name?(bundled.has(name)?'./art/':'orbit://art/')+name:undefined
function duration(s=0){return s>=3600?Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m':Math.floor(s/60)+' min'}
function Clock(){
 const [date,set]=useState(new Date())
 useEffect(()=>{const t=setInterval(()=>set(new Date()),1000);return ()=>clearInterval(t)},[])
 return <time>{date.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})}</time>
}
function Cover({game:g}:{game:Game}){
 const [failed,set]=useState(false)
 return g.cover&&!failed ? <img className="cover" loading="lazy" src={image(g.cover)+(bundled.has(g.cover)?'.webp':'')} alt="" onError={()=>set(true)}/> : <span className="plain"><Disc3/>{g.title}</span>
}
function Logo({game:g}:{game:Game}){
 const [failed,set]=useState(false)
 return g.logo&&!failed?<img className="logo" src={image(g.logo)} alt={g.title} onError={()=>set(true)}/>:<h1>{g.title}</h1>
}
function Row({icon,label,sub,action,end}:{icon?:ReactNode,label:string,sub?:string,action:()=>void,end?:ReactNode}){
 return <button className="row" onClick={action}>{icon}<span>{label}{sub&&<small>{sub}</small>}</span>{end||<ChevronRight/>}</button>
}
const desktopNotice='Open Orbit PS2 on your gaming PC to connect PCSX2, scan your games and play.'
function App(){
 const [library,setLibrary]=useState<Library>({games:api?[]:preview})
 const [selected,select]=useState('')
 const [panel,show]=useState<Panel>(null)
 const [query,setQuery]=useState('')
 const [favoriteOnly,filter]=useState(false)
 const [shop,setShop]=useState(false)
 const [{source,job},setShopState]=useState<ShopStatus>({job:null,source:null})
 const command:Command=async(name,payload)=>{try{await api?.shop(name,payload)}catch(e){fail(e)}}
 const [stars,setStars]=useState<string[]>(()=>JSON.parse(localStorage.stars||'[]'))
 const [full,setFull]=useState(localStorage.boot!=='fast')
 const [theme,setTheme]=useState(localStorage.theme||'featured')
 const [custom,setCustom]=useState(localStorage.wall||'')
 const [notice,notify]=useState('')
 const [busy,setBusy]=useState(!!api)
 const [playing,setPlaying]=useState(false)
 const [profile,rename]=useState(localStorage.profile||'Player 1')
 const toast=useRef<number>(0)
 const upload=useRef<HTMLInputElement>(null)
 const games=library.games.filter(g=>!favoriteOnly||stars.includes(g.id))
 const game=games.find(g=>g.id===selected)||games[0]
 const pos=games.indexOf(game)
 const favorite=game&&stars.includes(game.id)
 const filtered=library.games.filter(g=>g.title.toLowerCase().includes(query.toLowerCase()))
 const customWall=api?library.wall:custom
 const wall=theme==='custom'&&customWall?customWall:theme==='featured'&&game?.cover===preview[0].cover?'./art/midnight.png':image(game?.bg||game?.cover)
 function message(msg:string){notify(msg);clearTimeout(toast.current);toast.current=window.setTimeout(()=>notify(''),4400)}
 function fail(e:unknown){message(String(e).split('Error: ').pop()||'Unable to finish.')}
 async function refresh(report=false){
   if(!api){if(report)show('Desktop App');return}
   setBusy(true)
   try{const lib=await api.library();setLibrary(lib)
    if(lib.problem)message(lib.problem)
    else if(report)message(lib.games.length+' games found'+(lib.skipped?.length?' · '+lib.skipped.length+' unreadable paths':''))
   }catch(e){fail(e)}finally{setBusy(false)}
 }
 useEffect(()=>{refresh()},[])
 useEffect(()=>{
   if(!api)return
   api.shop('status').then(setShopState).catch(fail)
   return api.onShop(value=>{
     setShopState(value)
     if(value.job?.state==='complete')refresh()
   })
 },[])
 function focusHome(){requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('.tile.selected, .setup')?.focus({preventScroll:true}))}
 useLayoutEffect(()=>{
   if(!panel){if(!shop)focusHome();return}
   const initial=document.querySelector<HTMLElement>('.sheet input:not([hidden]), .sheet .row, .sheet .result')
   initial?.focus()
 },[panel,busy])
 function changeTheme(value:string){localStorage.theme=value;setTheme(value)}
 async function pick(kind:string){
   if(!api){if(kind==='wall')upload.current?.click();else show('Desktop App');return}
   try{if(await api.pick(kind)){
     if(kind==='wall'){changeTheme('custom');show(null)}
     await refresh(kind==='folder')
   }}catch(e){fail(e)}
 }
 async function launch(){
   if(playing||!game)return
   if(!api){show('Desktop App');return}
   if(!library.ready){show('Settings');message('Choose your PCSX2 executable to play.');return}
   show(null);setPlaying(true)
   await new Promise(resolve=>setTimeout(resolve,520))
   try{await api.launch(game.id,full);await refresh()}catch(e){fail(e)}
   finally{setPlaying(false);focusHome()}
 }
 function toggleStar(){
   const arr=favorite?stars.filter(i=>i!==game.id):[...stars,game.id]
   localStorage.stars=JSON.stringify(arr);setStars(arr);show(null)
   message(favorite?'Removed from favorites':'Added to favorites')
 }
 function fullscreen(){
   if(api)api.fullscreen()
   else if(!document.fullscreenElement)document.documentElement.requestFullscreen().catch(fail)
   else document.exitFullscreen()
 }
 function home(fav=false){setShop(false);filter(fav);select('');show(null);focusHome()}
 function search(){if(shop){document.querySelector<HTMLInputElement>('.shop-search input')?.focus();return}setQuery('');show('Search')}
 function back(){
   if(panel==='PS Button'||panel==='Background')show('Settings')
   else if(panel)show(null)
   else if(favoriteOnly) home()
   else if(document.activeElement?.matches('.selected'))show('Profile')
   else focusHome()
 }
 useControls((key)=>{
   if(playing)return
   if(source){
     if(key==='Escape')command('close')
     else if(source.editions){
       const buttons=Array.from(document.querySelectorAll<HTMLButtonElement>('.edition-sheet button'))
       const i=buttons.indexOf(document.activeElement as HTMLButtonElement)
       if(key==='Enter'||key===' ')buttons[i]?.click()
       if(key.startsWith('Arrow'))buttons[i+(['ArrowUp','ArrowLeft'].includes(key)?-1:1)]?.focus()
     }
     return
   }
   if(key==='F11')return fullscreen()
   if(shop&&!panel){shopKeys(key);return}
   if(key==='Escape')return back()
   if(key==='/'&&!panel)return search()
   if(['o','ContextMenu'].includes(key)&&!panel&&game)return show('Options')
   const current=document.activeElement as HTMLElement
   if(key==='Enter'||key===' '){
     if(current.tagName==='INPUT'){
       if(panel==='Search')document.querySelector<HTMLButtonElement>('.result')?.click()
       else current.blur()
     }else if(current.tagName==='BUTTON')current.click()
     else focusHome()
     return
   }
   if(!key.startsWith('Arrow'))return
   const step=key==='ArrowRight'||key==='ArrowDown'?1:-1
   const vertical=key==='ArrowUp'||key==='ArrowDown'
   const list=(selector:string)=>Array.from(document.querySelectorAll<HTMLElement>(selector))
   if(panel){
     const elements=list('.sheet input:not([hidden]),.sheet button:not(.close),.sheet .close')
     const at=elements.indexOf(current)
     const delta=vertical&&current.matches('.result')?(innerWidth<=740?2:4):1
     const next=elements[Math.min(at+step*delta,elements.length-1)]
     if(next)next.focus()
     else if(step<0)elements[0]?.focus()
     return
   }
   const sections=game?['header button','.rail button','.actions button','.details']:['header button','.setup']
   const row=sections.findIndex(s=>current.matches(s))
   if(row===-1)return focusHome()
   if(vertical){
     if(row+step===1)return focusHome()
     const target=list(sections[row+step]||'.none')[0]
     target?.focus({preventScroll:true})
   }else{
     const els=list(sections[row])
     const target=els[els.indexOf(current)+step]
     if(target?.dataset.game)select(target.dataset.game)
     target?.focus({preventScroll:true})
   }
 })
 const isGrid=panel==='Game Library'||panel==='Search'
 return <main className={playing?'playing':shop?'shopping':''}>
   <div className="background" key={wall}>{wall&&<img className={wall==='./art/midnight.png'?'racing':''} src={wall} alt="" onError={e=>e.currentTarget.hidden=true}/>}</div>
   <div className="shade"/>
   <div className="screen" inert={!!panel||playing||!!source}>
    <header>
     <nav><button className={!shop&&!favoriteOnly?'active':''} onClick={()=>home()}>Games</button>
     <button className={!shop&&favoriteOnly?'active':''} onClick={()=>home(true)}>Favorites</button>
     <button className={shop?'active':''} onClick={()=>setShop(true)}>Shop</button></nav>
     <div className="tools">
      <button title="Search" aria-label="Search" onClick={search}><Search/></button>
      <button title="Settings" aria-label="Settings" onClick={()=>show('Settings')}><Settings/></button>
      <button className="avatar" aria-label="Profile" title={profile} onClick={()=>show('Profile')}><img src="./avatar.svg" alt=""/><i/></button>
      <Clock/>
     </div>
    </header>
    {shop?<Shop games={library.games} folder={library.folder} job={job} command={command} pickFolder={()=>pick('folder')} leave={()=>home()}/>:game?<><div className="rail" style={{transform:'translateX(calc(-1 * '+Math.max(0,pos-5)+' * var(--stride)))'}}>
      {games.map(g=><button key={g.id} data-game={g.id} aria-label={g.title} aria-pressed={game===g} className={'tile '+(game===g?'selected':'')} onClick={()=>game===g?launch():select(g.id)}>
        <Cover game={g}/>{stars.includes(g.id)&&<Heart className="star" fill="white"/>}
      </button>)}
      <button className="tile glass" title="Game Library" aria-label="Game Library" onClick={()=>{setQuery('');show('Game Library')}}><LayoutGrid/></button>
      <button className="tile glass add" title="Choose games folder" aria-label="Choose games folder" onClick={()=>pick('folder')}><Plus/></button>
      <div className="caption" style={{left:'calc(var(--large) + var(--gap) + '+pos+' * var(--stride))'}}><b>PS2</b>{game.title}</div>
    </div>
    <section className="hero">
      <div className="intro" key={game.id}>
       <Logo game={game}/>
       <div className="metadata">{[game.genre,game.year,game.players&&<span key="users"><Users/>{Number(game.players)>1?'1–'+game.players+' Players':'1 Player'}</span>].filter(Boolean).map((m,i)=><span key={i}>{m}</span>)}</div>
      </div>
      <div className="actions">
        <button className="play" onClick={launch}><Play fill="currentColor"/>Play Game</button>
        <button className="more" title="Options" aria-label="Options" onClick={()=>show('Options')}><Ellipsis/></button>
      </div>
    </section>
    <footer>
     <button className="details" onClick={()=>show('Game Details')}><ChevronDown/>Game Details</button>
     <div className="hints"><span><i>×</i>Select</span><span><i className="circle"/>Back</span><span><i className="menu">≡</i>Options</span></div>
    </footer></>:!busy&&<section className="empty">
      {favoriteOnly?<Heart/>:<Disc3/>}
      <h1>{favoriteOnly?'No favorites yet':'Your game library'}</h1>
      <p>{favoriteOnly?'Use Options on a game to add it here.':library.folder?'No supported disc images found. Choose a folder with extracted games.':'Connect PCSX2 and choose a folder of PS2 games to get started.'}</p>
      <button className="play setup" onClick={()=>favoriteOnly?home():show('Settings')}>{favoriteOnly?'All Games':'Set Up Library'}</button>
    </section>}
   </div>
   {panel&&<div className="veil" onClick={()=>back()}><section role="dialog" aria-modal="true" aria-label={panel} className={'sheet '+(isGrid?'wide':'')} onClick={e=>e.stopPropagation()}>
    <div className="heading"><h2>{panel}</h2><button className="close" aria-label="Close" onClick={back}><X/></button></div>
    {panel==='Settings'&&<>
     <Row icon={<Monitor/>} label="PCSX2 executable" sub={library.exe||'Choose PCSX2 or an AppImage'} action={()=>pick('exe')}/>
     <Row icon={<FolderOpen/>} label="Games folder" sub={library.folder||'Choose a folder to scan'} action={()=>pick('folder')}/>
     <Row icon={<RefreshCw/>} label={busy?'Scanning…':'Rescan library'} sub={library.games.length+' games'} action={()=>refresh(true)}/>
     <Row icon={<Image/>} label="Background" sub={theme==='custom'?'Custom wallpaper':theme==='featured'?'Featured artwork':'Game artwork'} action={()=>show('Background')}/>
     <Row icon={<Disc3/>} label="Full PS2 boot sequence" action={()=>{localStorage.boot=full?'fast':'full';setFull(!full)}} end={<span className={'switch '+(full?'on':'')}>{full?'On':'Off'}</span>}/>
     <Row icon={<Gamepad2/>} label="PS Button" sub={library.bound?'Pause menu enabled':'Set up the in-game pause menu'} action={()=>show('PS Button')}/>
     <Row icon={<Maximize/>} label="Toggle fullscreen" sub="F11" action={fullscreen}/>
     {api&&<Row icon={<Power/>} label="Exit Orbit" action={()=>show('Exit Orbit')}/>}
    </>}
    {panel==='Background'&&<>
     <Row icon={<Star/>} label="Featured artwork" sub="Custom racing wallpaper for Midnight Club 3 Remix" action={()=>{changeTheme('featured');show(null)}} end={theme==='featured'&&<Check/>}/>
     <Row icon={<Image/>} label="Game artwork" sub="Change the background with each game" action={()=>{changeTheme('game');show(null)}} end={theme==='game'&&<Check/>}/>
     {customWall&&<Row icon={<Image/>} label="Saved wallpaper" action={()=>{changeTheme('custom');show(null)}} end={theme==='custom'&&<Check/>}/>}
     <Row icon={<FolderOpen/>} label="Choose wallpaper" sub="JPEG, PNG or WebP from your computer" action={()=>pick('wall')}/>
    </>}
    {panel==='PS Button'&&<>
     <p>Press the DualSense PS button or Esc to pause. {library.isolated&&library.bound?'If the menu closes immediately, try F10. ':''}Choose Resume to keep playing or Shut Down Game to return home.</p>
     <p>{library.isolated?'Orbit uses a separate PCSX2 profile. The PS button replaces the default Analog shortcut only when launching through Orbit.':'Close PCSX2 before applying. Orbit backs up PCSX2.ini, replaces Player 1’s default Analog shortcut with the PS button pause shortcut and keeps Esc enabled.'}</p>
     <Row icon={<FolderOpen/>} label="PCSX2 settings file" sub={library.ini||'Choose PCSX2.ini'} action={()=>pick('ini')}/>
     <Row icon={<Gamepad2/>} label={library.bound?(library.isolated?'Use original controller bindings':'Pause menu enabled'):'Enable PS button'} action={async()=>{
       if(!api)return show('Desktop App')
       try{await api.bind();await refresh();message('Controller settings updated');show(null)}catch(e){fail(e)}
     }}/>
    </>}
    {isGrid&&<>
     <input aria-label="Search games" value={query} placeholder="Search games" onChange={e=>setQuery(e.target.value)}/>
     <div className="grid">{filtered.map(g=><button className="result" key={g.id} onClick={()=>{filter(false);select(g.id);show(null)}}><div><Cover game={g}/></div>{g.title}</button>)}</div>
     {!filtered.length&&<p>No games found.</p>}
    </>}
    {panel==='Options'&&game&&<>
     <Row icon={<Heart/>} label={favorite?'Remove from favorites':'Add to favorites'} action={toggleStar}/>
     <Row icon={<Info/>} label="Game Details" action={()=>show('Game Details')}/>
     <Row icon={<Image/>} label="Background" action={()=>show('Background')}/>
    </>}
    {panel==='Game Details'&&game&&<>
     <h3>{game.title}</h3><p>{[game.studio,game.year,game.serial].filter(Boolean).join(' · ')}</p>
     <p className="stat"><Clock3/>Time played  {duration(game.seconds)}</p><p className="path">{game.file}</p>
     <Row icon={<Play/>} label="Play Game" action={launch}/>
    </>}
    {panel==='Profile'&&<>
     <label>Local profile<input aria-label="Player name" value={profile} maxLength={25} onChange={e=>{rename(e.target.value);localStorage.profile=e.target.value}}/></label>
     <Row icon={<UserRound/>} label={profile||'Player 1'} sub={library.games.length+' games · '+stars.length+' favorites'} action={()=>home()}/>
     <Row icon={<Settings/>} label="Settings" action={()=>show('Settings')}/>
     {api&&<Row icon={<Power/>} label="Exit Orbit" action={()=>show('Exit Orbit')}/>}
    </>}
    {panel==='Desktop App'&&<><p>{desktopNotice}</p><Row icon={<ArrowLeft/>} label="Back to preview" action={()=>show(null)}/></>}
    {panel==='Exit Orbit'&&<><Row label="Stay here" action={()=>show(null)}/><Row icon={<Power/>} label="Exit to desktop" action={()=>api?.quit()}/></>}
   </section></div>}
   <input hidden type="file" ref={upload} accept="image/png,image/jpeg,image/webp" onChange={e=>{
    const file=e.target.files?.[0];if(!file)return
    const r=new FileReader()
    r.onload=()=>{const value=String(r.result);setCustom(value);changeTheme('custom');show(null);try{localStorage.wall=value}catch{message('Large wallpaper available for this session only.')}}
    r.readAsDataURL(file)
   }}/>
   {notice&&<div role="status" className="toast">{notice}</div>}
   {source&&<SourceBar source={source} command={command}/>}
   {job&&!source&&!panel&&!playing&&<Transfer job={job} command={command}/>}
   <div className="black"/>
 </main>
}
createRoot(document.getElementById('root')!).render(<App/>)
