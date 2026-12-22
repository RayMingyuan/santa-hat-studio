// 用整数网格填充，避免多边形边缘出现半透明像素。
function pixelBrush(ctx) {
  const rect = (color,x,y,w,h) => {
    ctx.fillStyle=color;
    ctx.fillRect(x,y,w,h);
  };
  function poly(color, points) {
    const ys=points.map(p=>p[1]);
    for (let y=Math.min(...ys); y<Math.max(...ys); y++) {
      const cuts=[];
      points.forEach(([x1,y1],i)=>{
        const [x2,y2]=points[(i+1)%points.length];
        if ((y1<=y)===(y2<=y)) return;
        cuts.push(Math.round(x1+(x2-x1)*(y+.5-y1)/(y2-y1)));
      });
      cuts.sort((a,b)=>a-b);
      for (let i=0;i<cuts.length;i+=2) rect(color,cuts[i],y,cuts[i+1]-cuts[i],1);
    }
  }
  return {rect,poly};
}

function pixelHat() {
  const canvas=document.createElement('canvas');
  canvas.width=50; canvas.height=30;
  const {rect:r,poly:p}=pixelBrush(canvas.getContext('2d'));
  const ink='#40212a', shade='#ae1833', red='#ed2636', light='#ff563e', white='#fffef3', ice='#c3d4df';
  p(ink,[[5,19],[7,9],[13,3],[20,0],[28,0],[36,4],[43,13],[47,22],[10,24],[12,14]]);
  p(shade,[[6,18],[8,9],[14,4],[20,1],[28,1],[35,5],[42,14],[46,22],[11,22],[14,11]]);
  p(red,[[7,15],[9,9],[15,4],[22,1],[27,1],[35,5],[41,14],[43,20],[17,19],[17,13],[20,7]]);
  p(light,[[21,2],[27,2],[34,6],[38,12],[34,10],[30,6],[24,4],[17,5]]);
  r('#ff9070',26,3,3,1); r('#ff9070',29,4,2,1);
  p(shade,[[35,13],[42,17],[45,21],[33,20],[39,18]]);
  r(ink,9,14,4,4);
  p(ink,[[11,16],[12,12],[20,7],[16,12],[13,19]]);
  p(ink,[[8,22],[11,19],[18,18],[34,18],[46,20],[49,22],[49,28],[47,30],[10,30],[8,28]]);
  p(ice,[[9,22],[12,20],[18,19],[34,19],[45,21],[48,22],[48,28],[46,29],[11,29],[9,27]]);
  p(white,[[11,22],[15,20],[34,19],[45,21],[48,23],[48,26],[43,28],[21,28],[14,27],[11,26]]);
  r(white,17,20,17,1);r('#f1f6fa',15,27,24,1);
  r('#a0b3c8',10,27,4,1);r('#a0b3c8',11,28,7,1);
  r(ice,44,26,3,1);r(ice,43,27,3,1);
  for (const [color,x,y,size] of [[ink,0,14,11],[ice,1,15,9],[white,2,15,8]]) {
    r(color,x+2,y,size-4,size); r(color,x+1,y+1,size-2,size-2); r(color,x,y+2,size,size-4);
  }
  r(ice,3,22,5,1);
  return canvas;
}

function coarseHat() {
  const rows=[
    '.........######.......',
    '.......##rrrrrr##.....',
    '.....##rrrhhrrrrr#....',
    '....#rrr#rrrrrrrrr#...',
    '...#rr##drrrrrrrrrr#..',
    '..###.#ddrrrrrrrrrrr#.',
    '.#www#ddrrrrrrrrrrdd#.',
    '#wwww################.',
    '#swww#wwwwwwwwwwwwwww#',
    '.#ss##sswwwwwwwwwwwws#',
    '..##..###############.'
  ];
  const canvas=document.createElement('canvas');
  canvas.width=22;canvas.height=11;
  const {rect}=pixelBrush(canvas.getContext('2d'));
  const colors={'#':'#201f20',d:'#b80a38',r:'#f10e4a',h:'#ff6147',w:'#fffbfd',s:'#c0cbea'};
  rows.forEach((row,y)=>[...row].forEach((key,x)=>{
    if (colors[key]) rect(colors[key],x,y,1,1);
  }));
  return canvas;
}

function hatSurface(scale) {
  const canvas=document.createElement('canvas');
  canvas.width=500*scale; canvas.height=300*scale;
  const c=canvas.getContext('2d');
  c.scale(scale,scale);
  c.lineJoin=c.lineCap='round';
  function paint(d,color,edge,width=5) {
    const path=new Path2D(d);
    if(color){ c.fillStyle=color; c.fill(path); }
    if(edge){ c.strokeStyle=edge; c.lineWidth=width; c.stroke(path); }
  }
  return {canvas,c,paint};
}

function softHat(scale) {
  const {canvas,c,paint:fill}=hatSurface(scale);
  function gradient(x,y,u,v,...colors) {
    const g=c.createLinearGradient(x,y,u,v);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  fill('M44 175 Q58 57 165 22 C303 -28 365 37 457 224 L97 237 Q127 137 169 87 Q98 118 70 183 Z',
    gradient(82,142,395,54,'#940c25','#e51632','#ff3a3b','#d50d21','#a70e29'));
  fill('M111 204 Q130 129 181 78 Q141 112 82 139 Q136 66 222 59 Q154 129 181 207Z',
    gradient(120,105,204,136,'#8e0c25','#b00019','#ed1e3000'));
  fill('M118 61 Q238 -26 329 57 Q225 10 118 61','#ff8b7660');
  fill('M446 206 Q374 145 324 145 Q370 168 396 203Z','#89091e88');
  const white=gradient(280,182,280,292,'#ced6df','#fffefa','#fffef9','#edf1f5','#a9b7cc');
  c.shadowColor='#53102466';c.shadowBlur=24;c.shadowOffsetY=9;
  fill('M90 224 C98 166 453 171 478 216 Q504 294 453 289 Q277 269 127 291 Q68 304 90 224',white);
  c.shadowColor='transparent';
  function puff(x,y,r,g) {
    c.fillStyle=g;c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();
  }
  const ball=c.createRadialGradient(39,168,7,55,193,56);
  ball.addColorStop(0,'white');ball.addColorStop(.62,'#f7f8fb');ball.addColorStop(1,'#abbacf');
  puff(55,193,48,ball);
  for(let i=0;i<150;i++){
    const t=i*Math.PI*2/150;
    puff(55+45*Math.cos(t),193+45*Math.sin(t),5+3*Math.sin(i*7),ball);
    const x=111+348*i/150, rise=19*((x-285)/174)**2;
    puff(x,189+rise,6+3*Math.cos(i*4),white);
    puff(x,271+rise,7+3*Math.sin(i*5),white);
  }
  return canvas;
}

// 装饰帽共用帽檐中心和尺寸，换款时不改变定位。
function festiveHat(style,scale) {
  const {canvas,c,paint}=hatSurface(scale);
  function blend(colors,vertical=false) {
    const g=vertical ? c.createLinearGradient(0,188,0,290) : c.createLinearGradient(108,0,455,0);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  function ball(x,y,r,light,shade) {
    const g=c.createRadialGradient(x-r*.32,y-r*.4,1,x,y,r);
    g.addColorStop(0,'#fffce5'); g.addColorStop(.42,light); g.addColorStop(1,shade);
    c.fillStyle=g; c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.fill();
  }
  function star(x,y,r) {
    c.save(); c.translate(x,y); c.scale(r,r);
    paint('M0 -1 L.31 -.32 L1 -.28 L.48 .19 L.62 .93 L0 .56 L-.62 .93 L-.48 .19 L-1 -.28 L-.31 -.32Z','#ffe080');
    c.restore();
  }
  const fur=blend(['#c5d3ea','#fffef9','#fffdf5','#c9d5e8'],true);
  const gold=blend(['#c57518','#ffe275','#fff4b1','#e39718'],true);
  const brim='M87 225 C85 175 463 168 481 215 Q497 292 462 290 Q285 269 113 294 Q76 299 87 225Z';
  if(style==='snow') {
    ball(218,50,48,'#fffcf3','#adcfed');
    paint('M99 227 Q110 62 211 52 Q406 16 466 224Z',blend(['#114399','#388bf1','#176adc','#123781']),'#173c80');
    paint('M133 139 Q275 97 427 125 L454 192 Q294 160 110 206Z','#184593');
    for(const [x,y] of [[167,165],[234,152],[302,147],[371,150],[428,160]]) {
      c.save(); c.translate(x,y);
      for(let i=0;i<6;i++) {
        paint('M0 0V-24 M-7 -17L0 -11L7 -17',null,'#f3ffff',5);
        c.rotate(Math.PI/3);
      }
      c.restore();
    }
    paint(brim,fur,'#7b9cc7',3);
    for(let x=105;x<472;x+=18) {
      const y=202+((x-286)/40)**2;
      paint('M'+x+' '+y+'l-3 56',null,'#8eaed155',7);
    }
  } else if(style==='deer') {
    for(const mirrored of [false,true]) {
      c.save();
      if(mirrored){c.translate(563,0);c.scale(-1,1);}
      const branch='M203 143 Q137 106 133 21 M159 100 Q91 100 89 56 M147 72 Q178 62 178 31';
      paint(branch,null,'#623321',38);paint(branch,null,'#c28448',26);
      paint('M153 199 Q71 207 53 123 Q120 107 166 176Z','#ae642e','#67311d',6);
      paint('M136 182 Q96 185 75 143 Q111 142 136 182','#ffc3a1');
      c.restore();
    }
    paint('M106 224 Q131 86 266 89 Q407 81 458 221Z',blend(['#a41020','#ff4534','#c51430']),'#831024');
    ball(265,81,38,'#fff9ee','#c4d0e8');
    paint(brim,fur,'#bf886d',3);
    paint('M187 247 Q140 244 136 202 Q165 217 184 204 Q194 214 187 247 M192 240 Q192 203 236 194 Q219 218 236 232 Q212 251 192 240','#158052');
    ball(187,239,19,'#ff5740','#a61324');
    ball(212,250,15,'#ff5740','#a61324');
  } else {
    const elf=style==='elf', bow=style==='bow';
    const shades=elf ? ['#005532','#23bd71','#0b8955','#004835'] :
      bow ? ['#bc2863','#ff96be','#ff71a6','#ce296b'] : ['#101325','#42405a','#252538','#080b17'];
    const body='M48 167 Q57 39 179 15 Q367 -27 457 221 L103 223 Q131 126 175 87 Q101 105 73 178Z';
    paint(body,blend(shades),shades[0],6);
    paint('M111 202 Q135 117 175 87 Q145 88 99 119 Q149 54 224 54 Q153 122 174 199Z','#20062544');
    paint('M148 39 Q265 -12 351 78 Q244 19 148 39','#ffffff4d');
    if(elf) {
      paint('M97 215L113 153L160 190L205 130L257 181L305 122L353 179L392 128L461 208Z','#cf193a','#ffca5a',6);
      paint(brim,blend(['#8d1227','#f33641','#ae0c27'],true),'#780e26');
      paint('M88 228 Q286 184 483 223 L484 253 Q294 220 86 262Z','#312132');
      paint('M254 207H332V257H254Z',null,'#ffda60',13);
      ball(59,180,52,'#ffcd37','#b95a09');
      paint('M24 198Q54 214 94 198 M59 206V228',null,'#733a16',8);
    } else if(bow) {
      paint(brim,fur,'#dc86a1',3);
      ball(56,176,51,'#fffbfb','#e3a1bb');
      c.translate(369,196);c.rotate(.22);
      for(let i=0;i<2;i++){
        c.scale(-1,1);
        paint('M0 0 L68 -9 L81 66 L49 50 L28 75Z','#ba1453','#890c40');
        paint('M0 0 Q92 -89 92 -22 Q115 68 0 12Z','#ef2867','#a31146');
        paint('M10 4 Q78 -26 75 14Z','#9c1240');
        paint('M28 -13 Q83 -61 81 -29Z','#ffadc6');
      }
      ball(0,4,25,'#ffe488','#d08120');
    } else {
      for(const [x,y,r] of [[253,68,26],[334,125,38],[201,145,18],[383,170,13],[120,68,14],[300,44,10]]) star(x,y,r);
      paint(brim,gold,'#98601f',4);
      paint('M88 225 Q276 177 480 214 M87 271 Q286 233 482 265',null,'#ae6718',5);
      ball(56,176,51,'#ffdb63','#c58524');
    }
  }
  return canvas;
}

// 只采样帽子图层。每格取中心颜色，去掉矢量边缘的半透明过渡。
function pixelVersion(style,coarse,hat) {
  const canvas=document.createElement('canvas');
  const step=coarse?2:1;
  canvas.width=(style?50:72)/step; canvas.height=(style?30:72)/step;
  const c=canvas.getContext('2d');
  c.imageSmoothingEnabled=false;
  c.drawImage(hat,0,0,canvas.width,canvas.height);
  const pixels=c.getImageData(0,0,canvas.width,canvas.height);
  for(let i=0;i<pixels.data.length;i+=4) {
    for(let j=i;j<i+3;j++) pixels.data[j]=Math.round(pixels.data[j]/24)*24;
    pixels.data[i+3]=pixels.data[i+3]>127?255:0;
  }
  c.putImageData(pixels,0,0);
  // 细线缩到一格以下会断开，直接在目标网格绘制纹样。
  function stamp(x,y,rows,color) {
    c.fillStyle=color;
    rows.forEach((row,j)=>[...row].forEach((cell,i)=>{
      if(cell==='#') c.fillRect(x+i,y+j,1,1);
    }));
  }
  const sparkle=['.#.','###','.#.'];
  if(style==='snow'){
    if(coarse) {
      c.fillStyle='#184593'; c.fillRect(7,7,14,3);
      for(const x of [8,13,18]) stamp(x,7,sparkle,'#fff');
    } else {
      c.fillStyle='#184593'; c.fillRect(15,13,27,5);
      for(const x of [15,22,29,36]) stamp(x,13,['#.#.#','.###.','#####','.###.','#.#.#'],'#fff');
    }
  }
  if(style==='night'){
    if(coarse){
      stamp(11,2,sparkle,'#fff29b');
      stamp(16,5,sparkle,'#fff29b');
    } else {
      for(const [x,y] of [[25,7],[33,12],[20,14]]) {
        stamp(x-2,y-2,['..#..','..#..','#####','..#..','..#..'],'#ffe785');
      }
    }
  }
  if(style==='deer'){
    const branch=coarse ? ['..#..','#.#.#','#####','...##'] :
      ['...##....','...##..##','...##..##','##.######','##.#####.','######...','.######..','.....###.','......###'];
    for(const mirror of [false,true]){
      const x=mirror?(coarse?18:38):(coarse?4:9);
      const mask=mirror?branch.map(row=>[...row].reverse().join('')):branch;
      c.clearRect(x-1,0,branch[0].length+2,coarse?4:8);
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) stamp(x+dx,1+dy,mask,'#623321');
      stamp(x,1,mask,'#e3a75c');
    }
  }
  return canvas;
}

// 头像的两条边在帽子局部坐标里呈倒 V 形。单独画短帽尖，让毛球垂在帽檐前面。
function cornerHat(style,pixel,coarse,scale) {
  const {canvas,c,paint:shape}=hatSurface(scale);
  c.translate(250,230);
  function gradient(y,extent,colors) {
    const g=c.createLinearGradient(0,y,0,y+extent);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  const [dark,base,light]=({
    elf:['#02523d','#00975b','#3ace78'],night:['#11102b','#302c50','#6a5988'],
    snow:['#113780','#176bd9','#55a6ff'],bow:['#b52862','#f867a1','#ffb5cc']
  })[style] || ['#970e28','#ec2037','#ff594b'];
  const ink=pixel?'#35202b':dark;
  const gold=gradient(-54,56,['#bd6814','#ffea8b','#ffbd34','#bd691c']);
  const fur=gradient(-77,85,['#b8cae0','#fffefa','#fffefa','#c4d4e3']);
  shape('M-206 -21 Q-138 -127 -48 -205 Q-4 -244 49 -202 Q148 -136 208 -25Z',
    gradient(-215,185,[light,base,base,dark]),ink);
  shape('M-89 -143 Q-31 -223 7 -195 Q-33 -181 -89 -143',light);
  shape('M34 -92 Q75 -126 143 -87 Q96 -106 81 -78Z',dark);
  const band='M-221 -41 Q-220 -75 -177 -70 Q0 -88 180 -70 Q223 -71 223 -34 L222 -9 Q222 20 187 16 Q0 -7 -186 16 Q-224 21 -221 -12Z';
  shape(band,style==='night'?gold:style==='elf'?'#eb1936':fur,pixel?ink:'#00000030',pixel?8:3);
  if(style==='elf') {
    shape('M-216 -24 Q0 -49 216 -24',null,'#391932',30);
    shape('M-32 -55H32V-14H-32Z',null,'#ffde53',11);
  }
  if(style==='deer') {
    for(const sign of [-1,1]) {
      c.save();c.scale(sign,1);
      const horn='M26 -65Q41 -105 24 -148M36 -98Q58 -99 62 -121M32 -119L16 -125';
      shape(horn,null,'#522b20',20);shape(horn,null,'#f4b05d',11);
      shape('M41 -79Q96 -110 97 -66Q79 -42 41 -79','#bd6d38','#6c391d');
      c.restore();
    }
    shape('M-42 -29Q-21 -47 0 -26Q21 -47 42 -29',null,'#3f2326',8);
  } else if(style==='snow') {
    for(let x=-135;x<=136;x+=18) shape('M'+x+' -60v48',null,'#9fb7d977',6);
    for(const x of [-61,0,61]) {
      c.save();c.translate(x,x?-108:-143);
      for(let i=0;i<6;i++){
        shape('M0 0V-26M-8 -19L0 -12L8 -19',null,'#fff',6);
        c.rotate(Math.PI/3);
      }
      c.restore();
    }
  } else {
    if(style==='night'){
      for(const [x,y] of [[0,-149],[57,-107],[-25,-104]]) {
        c.save();c.translate(x,y);
        shape('M0 -22L6 -6L22 -5L9 5L14 21L0 12L-14 21L-9 5L-22 -5L-6 -6Z','#ffe286');
        c.restore();
      }
    }
    if(style==='bow'){
      shape('M49 -40 Q-27 -110 -18 -35 Q-17 25 49 -25 Q119 23 115 -34 Q116 -105 49 -40Z','#e11759','#8b1542',7);
      shape('M37 -51H65V-19H37Z',gold);
    }
    shape('M-142 -14 Q-132 -120 -3 -186 Q-80 -112 -86 -12Z',dark,ink);
    shape('M-144 -21 Q-132 -132 -3 -186 Q-98 -113 -109 -14Z',base);
    shape('M-139 -65 Q-110 -143 -24 -173 Q-96 -128 -139 -65',light);
  }
  const [x,y,r]=style==='deer'?[0,-18,25]:style==='snow'?[0,-43,32]:[-108,-1,45];
  const ball=c.createRadialGradient(x-11,y-14,3,x,y,r);
  ball.addColorStop(0,'#fffdf1');
  ball.addColorStop(.6,style==='deer'?'#fd3e31':style==='elf'?'#ffd53f':'#fffdf9');
  ball.addColorStop(1,style==='deer'?'#a30d25':style==='elf'?'#a6530a':'#abbbce');
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=ball;c.fill();
  c.strokeStyle=pixel?ink:'#60233355';c.lineWidth=pixel?8:3;c.stroke();
  if(style==='elf') shape('M-146 7Q-120 22 -94 7M-120 17V37',null,'#713413',7);
  if (!pixel) return canvas;
  // 先斜戴再采样，保持像素与头像的横纵网格平行。
  const tilted=document.createElement('canvas');
  tilted.width=tilted.height=360;
  const g=tilted.getContext('2d');
  g.translate(180,180);
  g.rotate(-Math.PI/4);
  g.drawImage(canvas,-125,-115,250,150);
  const result = pixelVersion('', coarse, tilted);
  releaseCanvas(tilted);
  releaseCanvas(canvas);
  return result;
}

function releaseCanvas(canvas) {
  if (canvas) canvas.width = canvas.height = 0;
}

function discardHat(key) {
  releaseCanvas(hatCache.get(key));
  hatCache.delete(key);
}

// 图标用小画布直接生成，预览和导出只缓存最近使用的四个版本。
const hatCache = new Map();
const ICON_SCALE = 0.36;
function getHat(style, pixel, coarse, corner, scale) {
  const icon = scale === ICON_SCALE;
  if (pixel) scale = 1;
  const key = [style, pixel, !!coarse, !!corner, scale].join('/');
  let hat = !icon && hatCache.get(key);
  if (hat) hatCache.delete(key);
  else if (corner) hat = cornerHat(style, pixel, coarse, scale);
  else if (style === 'classic') hat = pixel ? (coarse ? coarseHat() : pixelHat()) : softHat(scale);
  else {
    hat = festiveHat(style, scale);
    if (pixel) {
      const vector = hat;
      hat = pixelVersion(style, coarse, vector);
      releaseCanvas(vector);
    }
  }
  if (!icon) {
    hatCache.set(key, hat);
    if (hatCache.size > 4) discardHat(hatCache.keys().next().value);
  }
  return hat;
}

function hatLayout(canvas, fit, settings) {
  const style=settings.style;
  const pixel=style==='pixel'||(style!=='classic' && fit.pixel);
  const coarse=pixel && fit.step && fit.width/fit.step<=22;
  const decorated=!['auto','classic','pixel'].includes(style);
  const dir=settings.side==='auto' ? fit.facing||1 : settings.side==='left' ? 1 : -1;
  const width=fit.width*settings.size/100;
  const angle=settings.angle*Math.PI/180;
  const narrow=coarse && !decorated;
  const left=narrow ? -13.5*width/17 : -28.5*width/41;
  const span=narrow ? 22*width/17 : 50*width/41;
  const offset=settings.offsets[canvas.round?'round':'original'];
  const common={dir,angle,pixel,coarse,offset,style:decorated?style:'classic'};
  let x=fit.x-(canvas.sx||0), y=fit.y-(canvas.sy||0);
  let height=width*.73;
  if (fit.corner) {
    // 用三角形的顶点与帽檐两端定位，默认 ±45° 时帽檐正好跨过相邻两边。
    const unit=width/410;
    const half=200*unit;
    const sin=Math.sin(angle), cos=Math.cos(angle);
    x=fit.corner==='left' ? half*Math.max(cos,-sin) : canvas.width-half*Math.max(cos,sin);
    y=half*Math.max(cos,Math.abs(sin));
    if (canvas.round) {
      // 圆形头像沿对角线向内移，让帽尖和帽檐都落在可见区域。
      const radius=canvas.width/2;
      const offset=(radius-width*.42)/Math.SQRT2;
      x=radius+(fit.corner==='left' ? -offset : offset);
      y=radius-offset;
    }
    if(pixel) return {...common,x,y,left:-360*unit,top:-360*unit,span:720*unit,height:720*unit};
    return {...common,x,y,left:-250*unit,top:-230*unit,span:500*unit,height:300*unit};
  }
  // 头顶空间有限时只压低帽尖，保持帽檐宽度及原图尺寸。
  height=Math.min(height,Math.max(width*.24,y-width*.04));
  return {...common,x,y,left,top:-height,span,height};
}

function constrainHat(view, fit, settings) {
  const {x,y,angle,height,offset}=hatLayout(view,fit,settings);
  // 用帽檐内部的点约束拖动与缩放，旋转后锚点仍在帽子内。
  const depth=fit.corner ? fit.width*settings.size/100*.075 : height*.14;
  const px=x+offset.dx+Math.sin(angle)*depth;
  const py=y+offset.dy-Math.cos(angle)*depth;
  const margin=Math.min(view.width,view.height)*.035;
  if (view.round) {
    const r=view.width/2;
    const distance=Math.hypot(px-r,py-r);
    if(distance<=r-margin) return;
    const correction=(r-margin)/distance-1;
    offset.dx+=(px-r)*correction;
    offset.dy+=(py-r)*correction;
  } else {
    offset.dx+=clamp(px,margin,view.width-margin)-px;
    offset.dy+=clamp(py,margin,view.height-margin)-py;
  }
}

function drawHat(ctx, fit, settings, view=ctx.canvas, scale=3) {
  const {x,y,dir,angle,pixel,coarse,style,left,top,span,height,offset}=hatLayout(view,fit,settings);
  const hat=getHat(style,pixel,coarse,fit.corner,scale);
  ctx.save();
  ctx.translate(Math.round(x+offset.dx),Math.round(y+offset.dy));
  ctx.rotate(angle);
  ctx.scale(dir,1);
  if(fit.corner && pixel) ctx.rotate(Math.PI/4);
  ctx.imageSmoothingEnabled=!pixel;
  ctx.drawImage(hat,left,top,span,height);
  ctx.restore();
  if (scale === ICON_SCALE) releaseCanvas(hat);
}

// 原创示例，像素坐标按 96 × 96 绘制。
function example() {
  const small=document.createElement('canvas');
  small.width=small.height=96;
  const {rect:r,poly:p}=pixelBrush(small.getContext('2d'));
  const ink='#352632', orange='#f4a144', gold='#ffbd62', shadow='#ce612b';
  const cream='#fff3cf', white='#fffbea', green='#12705c';
  r('#9ed9ed',0,0,96,96);r('#b2e4f2',0,55,96,41);
  for (const [x,y,s] of [[1,45,9],[91,43,9],[11,55,8],[85,59,7]]) {
    for(let i=0;i<4;i++) {
      const b=y+i*s;
      p('#73b8c1',[[x,b],[x-s-i*2,b+15],[x+s+i*2,b+15]]);
      p('#ecfbfa',[[x,b-1],[x-s-i*2+1,b+11],[x-1,b+9],[x+s+i*2-1,b+11]]);
    }
  }
  p(white,[[0,78],[19,74],[78,79],[96,73],[96,96],[0,96]]);
  for(const [x,y] of [[9,10],[84,30],[16,37],[68,10],[90,57],[32,19],[6,61],[90,7]]){
    r(white,x-3,y,7,1);r(white,x,y-3,1,7);r(white,x-1,y-1,3,3);
  }
  for(let i=1;i<53;i++) r(white,(i*41)%95,(i*23)%76,i%2+1,i%2+1);
  p(ink,[[23,95],[29,79],[64,76],[75,96],[23,96]]);
  p(orange,[[26,96],[31,81],[62,78],[72,96]]);
  p(cream,[[41,96],[48,84],[60,84],[65,96]]);
  // 围巾
  p(ink,[[27,73],[72,73],[71,84],[63,89],[42,89],[38,96],[14,96],[19,87],[26,83]]);
  p(green,[[29,74],[70,74],[68,83],[61,87],[39,87],[36,96],[17,96],[23,88],[29,86]]);
  r('#22947a',31,81,31,4);r('#74cca0',41,83,17,2);
  for(const x of [29,35,62]) r('#fadd89',x,80,3,5);
  p('#32a383',[[21,93],[31,86],[38,87],[35,93]]);
  // 耳朵、脸颊
  p(ink,[[17,52],[15,27],[19,23],[39,36],[59,36],[77,23],[81,26],[79,55],[85,65],[81,74],[70,81],[55,84],[37,83],[22,79],[14,71],[13,63]]);
  p(shadow,[[19,52],[17,28],[20,26],[40,39],[58,39],[76,26],[79,28],[77,55],[83,65],[79,72],[69,79],[55,82],[38,81],[23,77],[16,70],[15,63]]);
  p(orange,[[20,53],[19,28],[40,41],[59,41],[77,28],[76,56],[82,65],[76,73],[60,78],[33,78],[18,67]]);
  p('#8b432f',[[21,32],[33,43],[22,51]]);p('#8b432f',[[75,32],[65,43],[74,51]]);
  p('#ff9167',[[23,37],[30,43],[23,46]]);p('#ff9167',[[73,37],[68,43],[73,46]]);
  p(gold,[[27,58],[33,41],[68,41],[76,61],[68,72],[31,69]]);
  p(cream,[[16,63],[25,61],[41,66],[49,60],[59,60],[67,65],[78,61],[82,65],[78,73],[66,79],[55,81],[38,80],[23,76],[18,71]]);
  p(white,[[26,68],[42,69],[48,62],[61,62],[67,68],[77,66],[73,73],[62,78],[42,78],[33,75]]);
  for(const x of [37,66]){
    r(cream,x-3,48,6,3);r(cream,x-2,47,4,1);
    r(ink,x-3,55,7,7);r(ink,x-2,54,5,9);r(white,x-2,55,3,3);r('#83513b',x+1,60,2,2);
  }
  r('#ff9071',25,64,10,3);r('#ff9071',71,63,7,3);
  for (const x of [26,30,72,75])r('#ed6957',x,64,1,2);
  r(ink,49,61,11,4);r(ink,51,65,7,2);r('#75504a',51,62,4,1);
  p(ink,[[44,68],[50,69],[54,65],[59,69],[64,68],[61,73],[59,77],[51,77],[47,72]]);
  r('#f06370',51,72,8,4);r('#ff9b97',52,72,6,2);
  const image=document.createElement('canvas');
  image.width=image.height=960;
  const ctx=image.getContext('2d');
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(small,0,0,960,960);
  return image;
}

