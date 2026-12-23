const $ = selector => document.querySelector(selector)
const stage = $('.stage'), canvas = $('canvas'), ctx = canvas.getContext('2d')
const chapters = [...document.querySelectorAll('section')]
const links = [...document.querySelectorAll('nav a')]
const [prev,next] = document.querySelectorAll('button')
const reduced = matchMedia('(prefers-reduced-motion:reduce)')
const clamp = n => Math.max(0,Math.min(1,n))
const smooth = n => n*n*(3-2*n)
const stops = [0,1.5,3.4]
function position(s){
  const second = s > 1.5
  const t = clamp(second ? (s-1.75)/1.05 : (s-.22)/1.03)
  return Number(second)+.45*t+.55*smooth(t)
}

// Keep nearby frames decoded, prioritizing the current scroll direction.
const frames = new Map()
let pending=0, target=0, direction=1, dirty=true
function load(i){
  if(i<0 || i>240 || pending>=6 || frames.has(i)) return
  const img = new Image()
  frames.set(i,img)
  pending++
  img.decoding='async'
  img.src='assets/zest/frames/'+String(i).padStart(3,'0')+'.jpg'
  img.decode().then(()=>{img.ready=true;dirty=true}).catch(()=>{img.failed=true})
    .finally(()=>{pending--;prefetch()})
}
function prefetch(){
  load(target)
  for(const i of [0,120,240]) load(i)
  if(reduced.matches) return
  for(let i=1;i<=22 && pending<6;i++){
    load(target+i*direction)
    if(i<=8) load(target-i*direction)
  }
}
function paint(f){
  const n=Math.round(f)
  if(n!==target) direction=Math.sign(n-target)
  target=n
  for(const [i,img] of frames){
    if(i%120 && Math.abs(i-n)>24 && img.ready) frames.delete(i)
  }
  prefetch()
  let nearest
  for(const [i,img] of frames){
    if(img.ready && (nearest===undefined || Math.abs(f-i)<Math.abs(f-nearest))) nearest=i
  }
  if(nearest===undefined) return
  const w=canvas.width,h=canvas.height,r=w/h
  const pan=smooth(clamp((f-140)/60))
  const portrait=r<=1.2
  const fruitScale=Math.min(.80,r*1.42), splashScale=Math.min(.78,r*.87)
  const zoom=fruitScale+(splashScale-fruitScale)*smooth(clamp(f/98))
  const height=Math.round(h*(portrait ? zoom+pan*(.60-zoom) : 1))
  const width=Math.round(height*16/9)
  const x=Math.round((w-width)/2-(portrait ? .17*width*pan : 0))
  const y=portrait?Math.round(h*.55-height*.59+pan*h*.075):0
  // Extend only the background beyond the film on extra wide or tall screens.
  function layer(img){
    const left=Math.max(0,x),right=Math.max(0,w-x-width)
    function strip(s,sh,d,dh){
      if(dh<=0)return
      ctx.drawImage(img,0,s,1280,sh,x,d,width,dh)
      if(left)ctx.drawImage(img,0,s,2,sh,0,d,left,dh)
      if(right)ctx.drawImage(img,1278,s,2,sh,w-right,d,right,dh)
    }
    strip(0,2,0,y)
    strip(0,720,y,height)
    strip(718,2,y+height,h-height-y)
  }
  const a=frames.get(Math.floor(f)),b=frames.get(Math.ceil(f))
  if(a?.ready && b?.ready && a!==b){
    layer(a)
    ctx.globalAlpha=f-Math.floor(f)
    layer(b)
    ctx.globalAlpha=1
  }else layer(frames.get(nearest))
}
let active=-1
function update(p,s){
  const n=Math.round(p)
  if(active!==n){
    active=n
    links.forEach((el,i)=>el.toggleAttribute('aria-current',i===n))
    links[n].setAttribute('aria-current','page')
    $('.counter b').textContent='0'+(n+1)
    const back=n===2
    $('#jump').href=back?'#fruit':'#bottle'
    $('#jump').innerHTML=back?'Replay <span>↺</span>':'Meet Zest <span>↘</span>'
    $('#hint').href=['#juice','#bottle','#fruit'][n]
    $('#hint').innerHTML=['Scroll to squeeze <span>↓</span>','Keep scrolling <span>↓</span>','Back to top <span>↑</span>'][n]
    prev.disabled=n===0
    next.disabled=back
  }
  $('.track i').style.transform='scaleX('+(.06+.94*clamp(s/3.4))+')'
  chapters.forEach((el,i)=>{
    const d=p-i,opacity=1-smooth(clamp((Math.abs(d)-.02)/.28))
    el.hidden=!opacity
    el.style.opacity=opacity
    el.style.transform='translateY('+(-Math.sign(d)*(1-opacity)*28)+'px)'
    el.style.filter=opacity===1?'none':'blur('+(1-opacity)*8+'px)'
  })
}
let current, last=0, lastFrame=-1
function tick(now){
  const goal=scrollY/stage.clientHeight
  const dt=Math.min(60,now-last)
  last=now
  const s=current==null || reduced.matches || Math.abs(goal-current)<.0004 ? goal :
    current+(goal-current)*(1-Math.exp(-dt/95))
  const p=reduced.matches?Math.round(position(s)):position(s)
  if(s!==current) update(p,s)
  current=s
  if(dirty || p!==lastFrame){
    dirty=false
    paint(p*120)
    lastFrame=p
  }
  requestAnimationFrame(tick)
}
function resize(){
  const scale=Math.min(devicePixelRatio,1.5,1920/stage.clientWidth)
  canvas.width=Math.round(stage.clientWidth*scale)
  canvas.height=Math.round(stage.clientHeight*scale)
  dirty=true
}
function go(n){
  scrollTo({top:stops[n]*stage.clientHeight,behavior:reduced.matches?'instant':'smooth'})
}
document.addEventListener('click',e=>{
  const a=e.target.closest('a[href^="#"]')
  if(!a)return
  e.preventDefault()
  go(chapters.findIndex(el=>'#'+el.id===a.hash))
})
prev.onclick=()=>go(active-1)
next.onclick=()=>go(active+1)
window.addEventListener('resize',resize)
reduced.addEventListener('change',()=>{current=null;dirty=true})
resize()
requestAnimationFrame(tick)
