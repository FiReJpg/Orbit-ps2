const {app,BrowserWindow,dialog,ipcMain,net,protocol,Menu} = require('electron')
const {spawn}=require('node:child_process')
const fs=require('node:fs/promises')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {scan,launchArgs,editBinding}=require('./library.cjs')
const {profileDir,prepareProfile}=require('./profile.cjs')
const {attachShop}=require('./shop.cjs')
const catalog=require('./catalog.json')
const validArt=new Set(catalog.flatMap(g=>[g.cover,g.logo,g.bg]).filter(Boolean))
const win=process.platform==='win32'
let window,settings={},games=[],running=false
const data=app.getPath('userData')
const prefs=path.join(data,'library.json')
const cache=path.join(data,'art')
const exists=async p=>!!p && fs.access(p).then(()=>true,()=>false)
const save=()=>fs.writeFile(prefs,JSON.stringify(settings,null,2))
app.setName('Orbit PS2')
protocol.registerSchemesAsPrivileged([{scheme:'orbit',privileges:{standard:true,secure:true}}])
if(!app.requestSingleInstanceLock())app.quit()
else {
  app.on('second-instance',()=>{if(!running)window?.focus()})
  app.whenReady().then(start)
}
app.on('window-all-closed',()=>app.quit())

async function start() {
  Menu.setApplicationMenu(null)
  await fs.mkdir(cache,{recursive:true})
  if(await exists(prefs)) settings=JSON.parse(await fs.readFile(prefs,'utf8'))
  protocol.handle('orbit',async request=>{
    const name=new URL(request.url).pathname.slice(1)
    if(!validArt.has(name)&&!/^wall-\d+\.(png|jpe?g|webp)$/.test(name))return new Response(null,{status:404})
    const target=path.join(cache,name)
    if(!await exists(target) && validArt.has(name)){
      try {
        const r=await net.fetch('https://images.launchbox-app.com/'+name,{signal:AbortSignal.timeout(45000)})
        if(!r.ok || !r.headers.get('content-type')?.startsWith('image/'))throw Error('No artwork')
        const buffer=Buffer.from(await r.arrayBuffer())
        if(buffer.length>25000000)throw Error('Artwork too large')
        await fs.writeFile(target,buffer)
      }catch{return new Response(null,{status:404})}
    }
    return net.fetch(pathToFileURL(target).href)
  })
  window=new BrowserWindow({width:1400,height:820,minWidth:800,minHeight:480,show:false,
    fullscreen:true,backgroundColor:'#030712',autoHideMenuBar:true,
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false}})
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  window.webContents.on('will-navigate',e=>e.preventDefault())
  attachShop(window,()=>settings.folder)
  window.once('ready-to-show',()=>window.show())
  await window.loadFile(path.join(__dirname,'../dist/index.html'))
}
async function iniPath(){
  if(settings.ini)return settings.ini
  const root=path.dirname(settings.exe||'')
  const portable=!!settings.exe && (await exists(path.join(root,'portable.txt'))||await exists(path.join(root,'portable.ini')))
  const base=portable?root:win?path.join(app.getPath('documents'),'PCSX2'):path.join(process.env.XDG_CONFIG_HOME || path.join(app.getPath('home'),'.config'),'PCSX2')
  return path.join(base,'inis','PCSX2.ini')
}
ipcMain.handle('library',async()=>{
  const ini=await iniPath()
  const text=await fs.readFile(ini,'utf8').catch(()=>'')
  let result={games:[],skipped:[]},problem=''
  if(settings.folder){
    try {result=await scan(settings.folder,ini,settings.exe||'',catalog)}
    catch{problem='Games folder unavailable. Choose another folder in Settings.'}
  }
  games=result.games
  const isolated=await useProfile()
  if(isolated){
    const stats=await fs.readFile(path.join(profileDir(data,settings.exe),'inis','playtime.dat'),'utf8').catch(()=>'')
    const rows=new Map(stats.trim().split(/\r?\n/).map(line=>{const [s,time,last]=line.trim().split(/\s+/);return [s,{time:+time,last:+last}]}))
    for(const g of games){
      const row=rows.get(g.serial)
      if(g.serial&&row){g.seconds=(g.seconds||0)+row.time;g.last=Math.max(g.last||0,row.last)}
    }
    games.sort((a,b)=>(b.last||0)-(a.last||0))
  }
  return {...settings,...result,problem,ini,isolated,ready:await exists(settings.exe),bound:isolated?settings.guide!==false:/^OpenPauseMenu\s*=\s*SDL-0\/Guide\s*$/m.test(text)}
})
async function useProfile(){
  return !!(win && settings.exe && await exists(path.join(path.dirname(settings.exe),'portable.txt')) && await exists(await iniPath()))
}
ipcMain.handle('pick',async(_,kind)=>{
  if(running)throw Error('Close your game first.')
  if(kind==='clear'){
    delete settings.wall
    await save()
    return true
  }
  const types={
    exe:['Select the PCSX2 executable',win?['exe']:['*']],
    ini:['Choose PCSX2.ini',['ini']],
    folder:['Select your games folder',['*']],
    wall:['Select a wallpaper',['png','jpg','jpeg','webp']]
  }
  if(!Object.hasOwn(types,kind)) return false
  const [title,extensions]=types[kind]
  const {canceled,filePaths:[file]}=await dialog.showOpenDialog(window,{title,properties:[kind==='folder'?'openDirectory':'openFile'],filters:[{name:title,extensions}]})
  if(canceled||!file)return false
  if(kind==='wall'){
    const ext=path.extname(file).toLowerCase()
    if(!/^\.(png|jpe?g|webp)$/.test(ext))throw Error('Choose a JPEG, PNG or WebP image.')
    const name='wall-'+Date.now()+ext
    await fs.copyFile(file,path.join(cache,name))
    settings.wall='orbit://art/'+name
  }else {
    if(kind==='ini'&&path.basename(file).toLowerCase()!=='pcsx2.ini')throw Error('Select PCSX2.ini.')
    if(kind==='exe'){
      if(!/pcsx2/i.test(path.basename(file)) || (win && !/\.exe$/i.test(file)))throw Error('Select a PCSX2 executable or AppImage.')
      await fs.access(file,fs.constants.X_OK)
      delete settings.ini
      const folder=path.join(path.dirname(file),'Games')
      if(!settings.folder && await exists(folder))settings.folder=folder
    }
    settings[kind]=file
  }
  await save()
  return true
})
ipcMain.handle('bind',async()=>{
  if(running)throw Error('Exit your game first.')
  if(await useProfile()){
    settings.guide=settings.guide===false
    await save()
    return
  }
  const file=await iniPath()
  const original=await fs.readFile(file,'utf8')
  const changed=editBinding(original)
  if(original===changed)return
  const backup=file+'.orbit-'+Date.now()+'.bak'
  await fs.copyFile(file,backup,fs.constants.COPYFILE_EXCL)
  await fs.writeFile(file,changed)
  return backup
})
ipcMain.handle('launch',async(_,id,full)=>{
  if(running)throw Error('A game is already running.')
  const game=games.find(g=>g.id===id)
  let exe=settings.exe
  if(!game||!exe)throw Error('Choose an emulator and game first.')
  running=true
  try{
    await fs.access(game.file,fs.constants.R_OK)
    await fs.access(exe,fs.constants.X_OK)
    if(await useProfile() && (full!==false||settings.guide!==false)){
      exe=await prepareProfile({data,exe,ini:await iniPath(),serial:game.serial,guide:settings.guide!==false,fullBoot:full!==false})
    }
    await new Promise((resolve,reject)=>{
      const child=spawn(exe,launchArgs(game.file,full!==false),{
        cwd:path.dirname(exe),stdio:'ignore',shell:false,windowsHide:true
      })
      child.once('error',reject)
      child.once('exit',(code,signal)=>code===0?resolve():reject(Error('PCSX2 exited ('+(signal||code)+'). Check the BIOS and game in PCSX2.')))
    })
  }finally{
    running=false
    if(!window.isDestroyed()){window.show();window.focus()}
  }
})
ipcMain.handle('fullscreen',()=>window.setFullScreen(!window.isFullScreen()))
ipcMain.on('quit',()=>{if(!running)app.quit()})
