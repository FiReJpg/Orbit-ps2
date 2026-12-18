const {WebContentsView,session,ipcMain,shell}=require('electron')
const {transfer}=require('./download.cjs')
const {access}=require('node:fs/promises')
const {constants}=require('node:fs')

const catalogURL='https://romsfun.com/roms/playstation-2/'
const provider=url=>url.hostname==='romsfun.com'||url.hostname.endsWith('.romsfun.com')
function https(raw){
  const url=new URL(raw)
  if(url.protocol!=='https:'||url.username||url.password)throw Error('Use an HTTPS download link.')
  return url
}
function searchURL(title){
  return title?'https://romsfun.com/?s='+encodeURIComponent(title):catalogURL
}
// Follow only unambiguous public links. Edition choices and site checks stay visible.
function chooseLink(current,links,title){
  const key=s=>s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'')
  const url=new URL(current)
  if(!title||!provider(url))return
  const candidates=new Set()
  for(const [href,text] of links){
    try{
      const target=https(href)
      if(!provider(target)||target.href===current)continue
      if(url.searchParams.has('s') && /^\/roms\/playstation-2\/.+/.test(target.pathname)){
        const slug=target.pathname.split('/').filter(Boolean).at(-1).replace(/\.html?$/,'')
        if(key(title)===key(slug)||key(title)===key(text))candidates.add(target.href)
      }else if(url.pathname.startsWith('/roms/playstation-2/')&&target.pathname.startsWith('/download/')){
        candidates.add(target.href)
      }
    }catch{}
  }
  if(candidates.size===1)return [...candidates][0]
}

function editionsFor(current,links){
  const at=new URL(current)
  if(!provider(at)||!/^\/download\/[^/]+\/?$/.test(at.pathname))return []
  const prefix=at.pathname.replace(/\/$/,'')+'/'
  const result=[]
  for(const [href,name,type,size] of links){
    try{
      const target=https(href)
      if(target.origin!==at.origin||!target.pathname.startsWith(prefix)||!/^\d+$/.test(target.pathname.slice(prefix.length)))continue
      if(!name||!type||!size)continue
      result.push({href,name,type,size})
    }catch{}
  }
  return result
}
function attachShop(win,getFolder){
  const partition=session.fromPartition('orbit-shop')
  partition.setPermissionRequestHandler((_,__,done)=>done(false))
  partition.setPermissionCheckHandler(()=>false)
  let view,folder,title='',active=false,cancel,timer,job=null,source=null,editions=[]
  const send=()=>{if(!win.isDestroyed())win.webContents.send('shop-state',{source,job})}
  function closeView(){
    if(view){
      if(!win.isDestroyed()&&win.contentView.children.includes(view))win.contentView.removeChildView(view)
      if(!view.webContents.isDestroyed())view.webContents.close()
      view=null
    }
    source=null
    editions=[]
    if(!win.isDestroyed())win.webContents.focus()
  }
  function update(value){
    job=value
    if(!['connecting','downloading','checking','extracting'].includes(job.state)){
      clearTimeout(timer)
      cancel=null
      active=false
      closeView()
    }
    send()
  }
  function error(message){update({state:'error',name:title,error:message})}
  function resize(){
    if(!view)return
    const [width,height]=win.getContentSize()
    view.setBounds({x:0,y:72,width,height:Math.max(1,height-72)})
  }
  win.on('resize',resize)
  win.on('closed',()=>{clearTimeout(timer);cancel?.();view?.webContents.close()})
  function openPage(url){
    source={host:'romsfun.com',loading:true}
    send()
    view=new WebContentsView({webPreferences:{session:partition,sandbox:true,nodeIntegration:false,contextIsolation:true,webSecurity:true,webviewTag:false}})
    const contents=view.webContents
    win.contentView.addChildView(view)
    resize()
    const navigate=href=>contents.loadURL(href).catch(e=>{
      if(source&&view?.webContents===contents&&e.code!=='ERR_ABORTED')error('Could not load ROMsFun. Check your connection or try a direct link.')
    })
    contents.setWindowOpenHandler(({url})=>{
      try{
        const target=https(url)
        if(provider(target)||/\.(iso|zip|7z|rar|chd|cso)$/i.test(target.pathname))navigate(target.href)
      }catch{}
      return {action:'deny'}
    })
    const allowWeb=(event,href)=>{try{https(event.url||href)}catch{event.preventDefault()}}
    contents.on('will-navigate',allowWeb)
    contents.on('will-redirect',allowWeb)
    contents.on('before-input-event',(e,input)=>{
      if(source&&input.type==='keyDown'&&input.key==='Escape'){
        e.preventDefault();closeView();send()
      }
    })
    contents.on('did-navigate',(_,url)=>{
      if(source&&view?.webContents===contents){
        source={host:new URL(url).host,loading:true}
        view.setVisible(true)
        send()
      }
    })
    let hops=0
    contents.on('dom-ready',async()=>{
      if(!source||contents!==view?.webContents)return
      source.loading=false
      send()
      const page=contents.getURL()
      if(!provider(new URL(page)))return
      const links=await contents.executeJavaScript(
        'Array.from(document.links).slice(0,600).map(a=>{const cells=a.closest("tr")?.cells;return [a.href,a.textContent.trim().slice(0,180),cells?.[1]?.innerText.trim().slice(0,50),cells?.[2]?.innerText.trim().slice(0,25)]})'
      ).catch(()=>[])
      if(!source||contents!==view?.webContents||page!==contents.getURL())return
      if(!Array.isArray(links)||!links.every(Array.isArray))return
      editions=editionsFor(page,links)
      if(editions.length){
        source.editions=editions.map(({name,type,size})=>({name,type,size}))
        view.setVisible(false)
        win.webContents.focus()
        send()
        return
      }
      if(!title||hops>=2)return
      const next=chooseLink(page,links,title)
      if(next){hops++;navigate(next)}
    })
    navigate(url)
  }
  partition.on('will-download',(event,item,from)=>{
    if(active||!folder||!view||from!==view.webContents||(!source&&!timer)){event.preventDefault();return}
    try{
      https(item.getURL())
      clearTimeout(timer);timer=null
      active=true
      source=null
      view.setVisible(false)
      win.webContents.focus()
      cancel=transfer(item,folder,update)
    }catch(e){event.preventDefault();error(e.message)}
  })
  ipcMain.handle('shop',async(e,command,value)=>{
    if(e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)throw Error('Invalid shop window.')
    if(command==='status')return {source,job}
    if(command==='cancel'){
      if(cancel)cancel()
      else if(job?.state==='connecting'){clearTimeout(timer);timer=null;update({state:'cancelled',name:title})}
      return
    }
    if(command==='close'&&source){closeView();send();return}
    if(command==='edition'&&source?.editions){
      const url=editions[value?.index]?.href
      if(!url)return
      source={host:new URL(url).host,loading:true}
      send()
      view.setVisible(true)
      view.webContents.loadURL(url).catch(e=>{if(source&&e.code!=='ERR_ABORTED')error('Cannot load this edition. Try again.')})
      return
    }
    if(command==='page'&&source){
      delete source.editions
      view.setVisible(true)
      send()
      return
    }
    if(command==='back'&&source){
      const h=view.webContents.navigationHistory
      if(h.canGoBack())h.goBack()
      else {closeView();send()}
      return
    }
    if(command==='external')return shell.openExternal(searchURL(title))
    if(command==='catalog'&&source){title='';view.setVisible(true);view.webContents.loadURL(catalogURL).catch(()=>{});return}
    if(active||job?.state==='connecting')throw Error('Finish or cancel the current download first.')
    if(command==='dismiss'){job=null;send();return}
    if(command!=='open'&&command!=='direct')throw Error('Unknown shop action.')
    const destination=getFolder()
    if(!destination)throw Error('Choose your games folder first.')
    await access(destination,constants.W_OK)
    if(active||view) return
    folder=destination
    title=String(value?.title||'').trim().slice(0,180)
    job=null
    if(command==='direct'){
      const url=https(value.url)
      view=new WebContentsView({webPreferences:{session:partition,sandbox:true,nodeIntegration:false,contextIsolation:true}})
      timer=setTimeout(()=>error('The file server did not respond. Try a fresh download link.'),45000)
      update({name:title,state:'connecting'})
      view.webContents.downloadURL(url.href)
    }else openPage(searchURL(title))
  })
}
module.exports={attachShop,chooseLink,searchURL,editionsFor}
