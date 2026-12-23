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

// The small sheets keep the whole motion available while HD tiles stream in.
const posters = new Map(), previews = new Map(), details = new Map()
let dirty=true, target=0, direction=1, pending=0
const posterURL = i => 'assets/zest/frames/'+String(i).padStart(3,'0')+'.jpg'
function request(cache,i,url){
  if(cache.has(i)) return
  const img=new Image()
  cache.set(i,img)
  pending++
  img.decoding='async'
  img.src=url
  img.decode().then(()=>{
    img.ready=true
    dirty=true
  }).catch(()=>{img.failed=true}).finally(()=>{
    pending--
    prefetch()
  })
}
function prefetch(){
  for(const i of [0,120,240]) request(posters,i,posterURL(i))
  if(reduced.matches) return
  const first=Math.min(7,Math.floor(target/30))
  for(let k=0;k<8;k++){
    const i=(first+k*direction+8)%8
    if(pending>=5) return
    request(previews,i,'assets/zest/motion/preview-'+i+'.webp')
  }
  if(pending>=3 || navigator.connection?.saveData) return
  const here=Math.min(39,Math.floor(target/6))
  for(const [i,img] of details){
    if(Math.abs(i-here)>3 && img.ready) details.delete(i)
  }
  for(const distance of [0,1,2,-1,3]){
    const i=here+direction*distance
    if(i>=0 && i<40 && pending<3)
      request(details,i,'assets/zest/motion/detail-'+i+'.webp')
  }
}
function tile(img,index,cols,width,height){
  if(img?.ready) return {img,x:index%cols*width,y:Math.floor(index/cols)*height,width,height}
}
function frame(i){
  const still=tile(posters.get(i),0,1,1280,720)
  if(still) return still
  const hd=tile(details.get(Math.floor(i/6)),i%6,2,1280,720)
  if(hd) return hd
  const sheet=previews.get(Math.floor(i/30))
  if(sheet?.failed){
    request(posters,i,posterURL(i))
  }
  return tile(sheet,Math.floor(i%30/2),5,576,324)
}
function sample(f){
  const lo=Math.floor(f),hi=Math.ceil(f)
  const a=frame(lo),b=frame(hi)
  if(a && b && a.width===1280 && b.width===1280) return [a,b,f-lo]
  // Interpolate the adjacent preview samples, never a distant chapter poster.
  const start=Math.floor(f/2)*2
  const left=frame(start),right=frame(Math.min(240,start+2))
  if(left && (start===f || right)) return [left,right,(f-start)/2]
}
function paint(f,[a,b,mix]){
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
  function layer({img,x:sx,y:sy,width:sw,height:sh}){
    const left=Math.max(0,x),right=Math.max(0,w-x-width)
    function strip(s,rows,d,dh){
      if(dh<=0)return
      ctx.drawImage(img,sx,sy+s,sw,rows,x,d,width,dh)
      if(left)ctx.drawImage(img,sx,sy+s,2,rows,0,d,left,dh)
      if(right)ctx.drawImage(img,sx+sw-2,sy+s,2,rows,w-right,d,right,dh)
    }
    strip(0,2,0,y)
    strip(0,sh,y,height)
    strip(sh-2,2,y+height,h-height-y)
  }
  layer(a)
  if(mix>0){
    ctx.globalAlpha=mix
    layer(b)
    ctx.globalAlpha=1
  }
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
  const goal=clamp(scrollY/stage.clientHeight/3.4)*3.4
  const dt=Math.min(32,now-last)
  last=now
  let s=current==null || reduced.matches || Math.abs(goal-current)<.0004 ? goal :
    current+(goal-current)*(1-Math.exp(-dt/95))
  // Bound the advance on wheel bursts, jumps and navigation clicks.
  if(current!=null && !reduced.matches){
    const limit=Math.min(.022,dt*.0012)
    s=current+Math.max(-limit,Math.min(limit,s-current))
  }
  const p=reduced.matches?Math.round(position(s)):position(s)
  const f=p*120
  if(f!==target || dirty){
    if(f!==target) direction=Math.sign(f-target)
    target=f
    prefetch()
  }
  if(dirty || f!==lastFrame){
    const pair=sample(f)
    dirty=false
    if(!pair){
      requestAnimationFrame(tick)
      return
    }
    paint(f,pair)
    lastFrame=f
  }
  if(s!==current) update(p,s)
  current=s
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
