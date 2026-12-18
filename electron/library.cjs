const fs = require('node:fs/promises')
const path = require('node:path')
const crypto = require('node:crypto')

function key(title) {
  return title.normalize('NFKD').toLowerCase().replace(/^nickelodeon\s+/,'')
    .replace(/\bthe\b/g,'').replace(/&/g,'and').replace(/[^a-z0-9]/g,'')
}
function clean(filename) {
  return path.parse(filename).name.replace(/[\[(][^\])]*[\])]/g,'')
    .replace(/\b(?:SL|SC)[A-Z]{2}[-_ ]?\d{3}\.?\d{2}\b/ig,'')
    .replace(/[_.]+/g,' ').replace(/\s+/g,' ').trim().replace(/^-\s*|\s*-$/g,'')
}
function makeIndex(catalog) {
  const map = new Map()
  for (const g of catalog) for(const alias of g.alias || []) map.set(key(alias),g)
  for (const g of catalog) map.set(key(g.title),g)
  return map
}
async function serialFromIso(file) {
  // Read the ISO9660 root directory to locate SYSTEM.CNF without loading the disc.
  let handle
  try {
    handle = await fs.open(file,'r')
    async function read(at,size) {
      const b = Buffer.alloc(size)
      await handle.read(b,0,size,at)
      return b
    }
    const pvd = await read(16*2048,2048)
    if (pvd.toString('ascii',1,6)!=='CD001') return
    const root = await read(pvd.readUInt32LE(158)*2048, Math.min(262144,pvd.readUInt32LE(166)))
    for(let i=0;i+33<root.length;) {
      const len = root[i]
      if(!len){i+=2048-i%2048;continue}
      if(/^SYSTEM\.CNF/i.test(root.toString('ascii',i+33,i+33+root[i+32]))) {
        const cfg=await read(root.readUInt32LE(i+2)*2048,2048)
        const m=cfg.toString('ascii').match(/([A-Z]{4})[_-](\d{3})\.(\d{2})/i)
        if(m)return (m[1]+'-'+m[2]+m[3]).toUpperCase()
      }
      i+=len
    }
  } finally {await handle?.close()}
}
async function scan(folder, config, executable, catalog) {
  const files=[], skipped=[]
  async function walk(dir) {
    const contents=await fs.readdir(dir,{withFileTypes:true})
    for (const e of contents) {
      if(e.isSymbolicLink()) continue
      const file=path.join(dir,e.name)
      if(e.isDirectory()) await walk(file).catch(()=>skipped.push(file))
      const track=e.name.match(/\(track (\d+)\)/i)
      if(e.isFile() && /\.(iso|bin|chd|cso|gz|mdf|zso)$/i.test(e.name) && !(Number(track?.[1])>1)) files.push(file)
    }
  }
  await walk(folder)
  const index=makeIndex(catalog)
  const stats={}, titles={}
  const data=await fs.readFile(path.join(path.dirname(config),'playtime.dat'),'utf8').catch(()=> '')
  for (const row of data.trim().split(/\r?\n/)) {
    const [s,d,t]=row.trim().split(/\s+/)
    if(s) stats[s]={seconds:Number(d)||0,last:Number(t)||0}
  }
  const yaml=await fs.readFile(path.join(path.dirname(executable),'resources','GameIndex.yaml'),'utf8').catch(()=> '')
  for (const m of yaml.matchAll(/^([\w-]+):\r?\n  name: "(.+?)"/gm)) titles[m[1]]=m[2]
  const games=[]
  for(const file of files) {
    try {
      const serial=(/\.iso$/i.test(file) && await serialFromIso(file)) || ''
      const name=clean(file)
      const title=titles[serial] || name || path.basename(file)
      const g=index.get(key(title)) || index.get(key(name))
      const id=crypto.createHash('sha256').update(file).digest('hex').slice(0,24)
      const game={...g,id,serial,file,title:g?.title||title,...stats[serial]}
      delete game.alias
      games.push(game)
    } catch {skipped.push(file)}
  }
  games.sort((a,b)=>(b.last||0)-(a.last||0)||a.title.localeCompare(b.title))
  return {games,skipped}
}
function launchArgs(file,fullBoot=true) {
  return ['-nogui','-fullscreen',fullBoot?'-slowboot':'-fastboot','--',file]
}
function editBinding(text) {
  const nl=text.includes('\r\n')?'\r\n':'\n'
  const lines=text.split(/\r?\n/)
  let section='',hotkeys=-1,hasGuide=false,hasEscape=false
  for(let i=0;i<lines.length;i++){
    const s=lines[i].trim()
    if(s.startsWith('['))section=s
    if(section==='[UI]' && /^PauseOnMenu\s*=/.test(s))lines[i]='PauseOnMenu = true'
    if(section==='[InputSources]' && /^SDL\s*=\s*false$/i.test(s)) throw Error('Enable SDL in PCSX2 controller settings first.')
    if(s==='[Hotkeys]')hotkeys=i
    if(section==='[Hotkeys]' && /^OpenPauseMenu\s*=/.test(s)){
      if(/=\s*SDL-0\/Guide$/.test(s))hasGuide=true
      if(/=\s*Keyboard\/Escape$/.test(s))hasEscape=true
    }
    if(section==='[Pad1]' && /^Analog\s*=\s*SDL-0\/Guide$/.test(s)) lines[i]='Analog = '
  }
  if(hotkeys<0)throw Error('No Hotkeys section found. Open PCSX2 and complete setup first.')
  const add=[]
  if(!hasGuide)add.push('OpenPauseMenu = SDL-0/Guide')
  if(!hasEscape)add.push('OpenPauseMenu = Keyboard/Escape')
  lines.splice(hotkeys+1,0,...add)
  return lines.join(nl)
}
module.exports={key,clean,makeIndex,scan,editBinding,launchArgs,serialFromIso}
