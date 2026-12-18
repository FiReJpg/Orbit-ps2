import fs from "node:fs"
import {createInflateRaw} from "node:zlib"
// Run against LaunchBox Metadata.zip (Metadata.xml is the first ZIP entry).
const path=process.argv[2] || 'Metadata.zip'
const header=Buffer.alloc(30)
const fd=fs.openSync(path,"r")
fs.readSync(fd,header)
fs.closeSync(fd)
const start=30+header.readUInt16LE(26)+header.readUInt16LE(28)
const reader=fs.createReadStream(path,{start}).pipe(createInflateRaw()).setEncoding("utf8")
const games={}, options={}
const entities={'&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>'}
function get(s,k){
 const value=s.split('<'+k+'>')[1]?.split('</'+k+'>')[0]||''
 return value.replace(/&\w+;/g,v=>entities[v]||v)
}
const types={cover:['Box - Front','Box - Front - Reconstructed','Fanart - Box - Front'],logo:['Clear Logo'],bg:['Fanart - Background','Screenshot - Gameplay','Screenshot - Game Title']}
let buffer=''
for await(const chunk of reader){
 const blocks=(buffer+chunk).split(/<\/(?:Game|GameImage|GameAlternateName|Platform|PlatformImage|Company|CompanyImage)>\s*\n  (?=<[A-Z])/)
 buffer=blocks.pop()
 for(const s of blocks){
  if(s.startsWith('<GameImage>')){
   const id=get(s,'DatabaseID')
   if(!games[id])continue
   const type=get(s,'Type'),region=get(s,'Region'),file=get(s,'FileName')
   for(const [k,list] of Object.entries(types)){
     if(!list.includes(type)||!file)continue
     const score=list.indexOf(type)*10+['North America','','World','Europe','Japan'].indexOf(region.replace(/^(?!North America$|Europe$|World$|$).*$/,'Japan'))
     const arr=(options[id][k]??=[])
     arr.push([score,file])
   }
  }else if(s.includes('<Platform>Sony Playstation 2</Platform>')||s.includes('<Platform>Sony PlayStation 2</Platform>')){
    const id=get(s,'DatabaseID')
    if(!id)continue
    games[id]={title:get(s,'Name'),year:(get(s,'ReleaseDate')||get(s,'ReleaseYear')).slice(0,4),genre:get(s,'Genres').split(';')[0],studio:get(s,'Developer'),players:get(s,'MaxPlayers')}
    options[id]={}
  }else if(s.includes('<GameAlternateName>')){
    const game=games[get(s,'DatabaseID')]
    if(game&&get(s,'AlternateName'))(game.alias??=[]).push(get(s,'AlternateName'))
  }
 }
}
for (const [id,game] of Object.entries(games)){
 for(const [k,list] of Object.entries(options[id]))game[k]=list.sort((a,b)=>a[0]-b[0])[0][1]
}
console.log(Object.keys(games).length, Object.values(games).filter(g=>g.bg).length)
if(Object.keys(games).length<2000)throw Error("Check catalog format")
fs.writeFileSync("electron/catalog.json",JSON.stringify(Object.values(games)))
fs.writeFileSync(".work/options.json",JSON.stringify(Object.values(games).map((g,i)=>[g.title, Object.values(options)[i]])))
