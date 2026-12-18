const test=require('node:test')
const assert=require('node:assert/strict')
const {scan,editBinding,launchArgs,makeIndex,key,clean}=require('../electron/library.cjs')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const catalog=require('../electron/catalog.json')
const {profileIni,field}=require('../electron/profile.cjs')
test('Portable profile selects a local matching BIOS and resolves relative save folders',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'orbit-profile-'))
  t.after(()=>fs.rm(root,{recursive:true,force:true}))
  await fs.mkdir(path.join(root,'firmware'))
  const stub=Buffer.alloc(4194304)
  stub.write('0160AC20020207')
  await fs.writeFile(path.join(root,'firmware','usa.bin'),stub)
  const original='[Folders]\nBios = firmware\nMemoryCards = cards\n[Filenames]\nBIOS = europe.bin\n[Hotkeys]\nOpenPauseMenu = Keyboard/Escape'
  const ini=await profileIni(original,root,'SLUS-21355',true,true)
  assert.equal(field(ini,'Filenames','BIOS'),'usa.bin')
  assert.equal(field(ini,'Folders','MemoryCards'),path.join(root,'cards'))
  assert.equal(field(ini,'Hotkeys','OpenPauseMenu'),'SDL-0/Guide')
  assert.match(ini,/OpenPauseMenu = Keyboard\/F10\r\n/)
  assert.match(ini,/OpenPauseMenu = Keyboard\/Escape/)
  const assigned=await profileIni(original+'\nScreenshot = Keyboard/F10',root,'SLUS-21804',true,false)
  assert.doesNotMatch(assigned,/OpenPauseMenu = Keyboard\/F10/)
  const pal=await profileIni(original,root,'SLES-12345',false,true)
  assert.equal(field(pal,'Filenames','BIOS'),'europe.bin')
  assert.equal(field(pal,'Hotkeys','OpenPauseMenu'),'Keyboard/Escape')
})
test('Launcher supplies a single filename after the option delimiter',()=>{
  const file='D:\\A & B\\Test (USA).iso'
  assert.deepEqual(launchArgs(file),['-nogui','-fullscreen','-slowboot','--',file])
  assert.equal(launchArgs(file,false)[2],'-fastboot')
})
test('Native Guide binding preserves Escape, controller settings and other hotkeys',()=>{
  const old='[UI]\r\nPauseOnMenu = false\r\n[Hotkeys]\r\nOpenPauseMenu = Keyboard/Escape\r\nTogglePause = Keyboard/Space\r\n[Pad1]\r\nAnalog = SDL-0/Guide\r\n[Pad2]\r\nAnalog = SDL-1/Guide'
  const value=editBinding(old)
  assert.match(value,/PauseOnMenu = true/)
  assert.match(value,/OpenPauseMenu = SDL-0\/Guide/)
  assert.match(value,/OpenPauseMenu = Keyboard\/Escape/)
  assert.match(value,/TogglePause = Keyboard\/Space/)
  assert.match(value,/Analog = SDL-1\/Guide/)
  assert.doesNotMatch(value,/Analog = SDL-0\/Guide/)
  assert.equal(editBinding(value),value)
  assert.throws(()=>editBinding('[InputSources]\nSDL = false\n[Hotkeys]'))
})
test('All sample titles match the local index, including regional suffixes',()=>{
  const index=makeIndex(catalog)
  for(const game of require('../src/preview.json')){
    const filename=game.title.replaceAll(':',' -')+' (USA) (En,Fr,Es).iso'
    assert.equal(index.get(key(clean(filename)))?.logo,game.logo)
  }
})
test('Scan recurses and skips archives and secondary tracks',async t=>{
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'orbit-'))
  t.after(async()=>fs.rm(folder,{recursive:true,force:true}))
  await fs.mkdir(path.join(folder,'test'))
  for(const p of ['test/Title (USA).iso','arc.zip','file.crdownload','Disc (Track 02).bin','Disc (Track 01).bin','game.chd']){
    await fs.writeFile(path.join(folder,p),'')
  }
  const result=await scan(folder,'','',catalog)
  assert.equal(result.games.length,3)
  assert.equal(new Set(result.games.map(g=>g.id)).size,3)
})
