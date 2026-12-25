import * as T from 'three'
import {Factory,tags} from './arms-finish.js'
import {shell} from './mesh.js'
import {stud,trigger,hoop} from './arms-parts.js'

const {PI,sin,cos}=Math
const sides=[-1,1],ink=0x171918,black=0x252627,matte=0x303132,gunmetal=0x373a3a,steel=0x56595a,nickel=0x939590
const earth=0x846f50,walnut=0x855139
const p='plastic',m='metal'
const patterns={
  mp5:{title:'MP5A3',slot:10.31,half:2.28,width:1.24,heel:-24.2,curve:2.56,grip:22.5,eye:4.62,length:34.78},
  carbine:{title:'M4A1',slot:11.52,half:3.37,width:1.535,heel:-22.9,curve:2.25,grip:25.36,eye:5.97,length:51.8},
  shotgun:{title:'M590 Mag-Fed',slot:11.86,half:3.68,width:1.586,heel:-19.72,curve:.26,grip:31.2,eye:4.17,length:63.84},
  scout:{title:'M700 Scout',slot:11.38,half:3.29,width:1.46,heel:-12.51,curve:0,grip:25.18,eye:6.08,length:68.57}
}

function ring(k,x,y,r,t,c=gunmetal){
  k.add(new T.TorusGeometry(r,t,8,36),c,[x,y,0],[0,PI*.5,0])
}
function muzzle(k,tip,r,length,hole,fluted=true){
  k.tube(black,tip-length*.5,0,0,r,length,'s',40)
  ring(k,tip,0,r-.082,.087,steel)
  k.tube(ink,tip+.018,0,0,hole,.045,'s',32)
  ring(k,tip+.045,0,hole+.043,.037,gunmetal)
  for(let i=0;i<3;i++)ring(k,tip-length+.133+i*.193,0,r,.066,i===1?steel:matte)
  if(!fluted)return
  const span=length*.54
  for(let i=0;i<7;i++){
    const a=2*PI*i/7
    k.add(new T.CylinderGeometry(.172,.172,span,9),ink,
      [tip-span*.5-.491,(r-.137)*cos(a),(r-.137)*sin(a)],[0,0,-PI/2])
  }
}
function peep(k,cfg,rear,front,r){
  const h=cfg.eye
  k.block(black,rear,h-r-1.09,0,2.35,1.53,2.32,.174)
  for(const s of sides){
    k.plate(gunmetal,.25,[[rear-1.14,h-r-1.64],[rear-1.11,h-r-.39],[rear-.4,h-r+.11],
      [rear+.66,h-r+.098],[rear+1.08,h-r-.73],[rear+1.19,h-r-1.64]],s*1.16,.059)
    stud(k,rear-.27,h-r-.63,s*1.32,.362)
  }
  ring(k,rear,h,r,.173,black);ring(k,rear+.23,h,r,.156,gunmetal)
  ring(k,rear-.13,h,r+.017,.064,steel)
  k.block(black,rear,h-r-.314,0,.56,.856,1.2,.079)
  k.tube(gunmetal,front,0,0,1.416,1.27,'s',24)
  k.plate(gunmetal,1.05,[[front-1.67,.62],[front-.43,h-1.26],[front+.34,h-1.26],
    [front+.78,.62]],0,.101)
  k.block(black,front,h-1.28,0,.72,.45,1.64,.079)
  k.tube(black,front,h-.544,0,.105,1.125,'y',12,.068)
  k.tube(0xb1a891,front,h-.044,0,.089,.095,'y',12,.078)
  if(cfg===patterns.mp5)ring(k,front,h,1.24,.161)
  else hoop(k,front,h,1.236,.166,4.34)
}

function action(k,id,cfg){
  const {slot,half,width}=cfg
  // Hollow, box-shaped magazine seat. The visible lip is divided into
  // four pieces so it never caps the opening during the reload.
  const a=slot-half-.184,b=slot+half+.184,z=width+.271
  const gun=id==='mp5'?black:id==='shotgun'?matte:gunmetal
  k.block(gun,(a-6)*.5,-1.675,0,a+6,3.724,3.71,.24)
  k.block(black,slot,-1.218,0,b-a+.4,1.68,3.636,.112)
  k.block(gun,b+.592,-2.46,0,1.211,3.693,2*z+.28,.075)
  k.block(gun,a-.224,-3.187,0,.384,3.57,2*z+.302,.071)
  for(const s of sides){
    k.block(gun,slot,-2.686,z*s,b-a+.147,4.565,.327,.062)
    k.block(black,slot,-4.852,s*(z+.085),b-a+.815,.47,.481,.107)
    k.block(steel,slot,-5.014,s*(z+.095),b-a+.754,.087,.464,.027)
    k.block(black,slot+.117,-2.482,s*(z+.179),half*1.421,1.911,.054,.093)
    k.block(gun,slot+.117,-2.468,s*(z+.218),half*1.368,1.735,.065,.092)
    stud(k,-4.732,-1.242,s*1.91,.374)
    stud(k,5.958,-2.037,s*1.872,.26)
    stud(k,2.969,-1.202,s*1.878,.174)
    k.tube(ink,-.29,-1.821,s*1.888,.642,.156,'x',20)
    k.tube(gunmetal,-.29,-1.821,s*2,.534,.212,'x',18)
    k.block(gunmetal,-.94,-1.989,s*2.11,2.189,.512,.348,.132,m,.242)
    for(let j=0;j<4;j++)k.block(black,-1.76+j*.21,-2.199+j*.051,s*2.304,.084,.385,.073,.02,m,.242)
    const selector=id==='mp5'?0xd65a42:0xbfb7a7
    k.tube(selector,.46,-1.824,s*1.864,.104,.062,'x',9)
    k.tube(0xb4b4ab,-.284,-.944,s*1.864,.096,.058,'x',9)
    k.block(black,5.741,-3.081,s*1.878,1.13,.66,.413,.215)
    for(let i=0;i<4;i++)k.block(steel,5.464+i*.181,-3.081,s*2.093,.066,.448,.047,.021)
  }
  trigger(k)
  const c=id==='carbine'?earth:id==='scout'?0x784832:id==='mp5'?0x2c2e27:0x2c2f2e
  const mat=id==='scout'?'wood':p
  k.plate(c,2.854,[[-3.81,-3.285],[1.483,-3.34],[1.058,-5.51],[-1.649,-13.482],
    [-2.004,-14.261],[-5.974,-14.516],[-6.423,-13.851],[-5.678,-12.174],[-4.087,-5.582]],0,.326,mat)
  k.block(black,-4.039,-14.21,0,4.52,.76,3.522,.217,'rubber',.053)
  for(const s of sides){
    k.plate(id==='scout'?0x633d28:black,.11,[[-3.04,-5.46],[-.074,-5.391],[-2.59,-13.498],[-5.42,-13.646]],1.747*s,.06,mat)
    for(let j=0;j<15;j++)k.block(c,-1.896-j*.142,-6.131-j*.465,s*1.835,2.254,.136,.11,.05,mat,.102)
    stud(k,-2.218,-5.126,1.83*s,.19)
  }
}

function magazine(k,id,cfg){
  const {half:h,width:w,heel,curve,slot}=cfg
  const c=id==='carbine'?0x545548:id==='shotgun'?0x353732:0x292b2b
  const center=y=>slot+curve*Math.max(0,(y+5)/(heel+5))**2
  const profile=[[-2.284,.914],[-2.382,.991],[-3.96,.996],[-5.343,1]]
  for(let i=1;i<=8;i++)profile.push([-5.343+(heel+5.343)*i/8,1])
  // A continuous rounded rectangular cross section swept along the curve.
  function skin(rows,dz,sign,col,depth,rad,xOffset=0){
    const n=24,pos=[],uv=[],idx=[]
    const pow=v=>Math.sign(v)*Math.abs(v)**.234
    for(let i=0;i<rows.length;i++){
      const [y,s]=rows[i]
      for(let j=0;j<n;j++){
        const a=2*PI*j/n,b=i*n+j,d=i*n+(j+1)%n
        pos.push(center(y)+xOffset+pow(cos(a))*rad*s,y,dz*sign+pow(sin(a))*depth*s)
        uv.push(j/n,i/rows.length)
        if(i)idx.push(b-n,d-n,b,b,d-n,d)
      }
    }
    const last=(rows.length-1)*n
    for(let j=1;j<n-1;j++)idx.push(0,j+1,j,last,last+j,last+j+1)
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(idx);g.computeVertexNormals()
    k.add(g,col,[0,0,0])
  }
  skin(profile,0,1,c,w,h)
  const length=heel+6.54,span=profile.slice(3).map(([,s],i)=>[-5.778+(length+.56)*i/8,i===0||i===8?.71:s])
  for(const sign of sides){
    for(let i=0;i<4;i++){
      const x=(i-1.5)*h*.513
      skin(span,w,sign,ink,.055,.266,x)
      skin(span,w+.039,sign,c,.085,.18,x)
    }
    for(let j=0;j<2;j++){
      const y=-5.68-.53*j
      k.block(black,center(y),y,sign*w,h*1.796,.211,.127,.054)
    }
  }
  skin([[heel+.27,1],[heel+.121,1.086],[heel-.381,1.091],[heel-.601,1.034]],0,1,black,w,h)
  k.block(ink,center(heel),heel-.604,0,h*1.47,.132,w*1.29,.058)
  // The upper cartridge is briefly visible when the player tilts the box.
  k.tube(id==='shotgun'?0x7a271c:0xb38d4c,slot-.28,-2.44,0,.292,h*1.369,'s',18)
  k.tube(0x896a42,slot+h*.679,-2.44,0,.289,h*.39,'s',18,.086)
}

function topRail(k,from,to,height){
  k.block(black,(from+to)*.5,height-.243,0,to-from,.688,2.083,.145)
  const n=Math.floor((to-from)/.942)
  for(let i=0;i<n;i++){
    const x=from+(i+.5)*(to-from)/n
    k.block(gunmetal,x,height+.194,0,.588,.343,2.27,.056)
    k.block(steel,x,height+.357,0,.467,.035,2.031,.013)
  }
}

// Stamped receiver, retracting twin rails and the tapered lower fore-end.
function compact(k,cfg){
  shell(k,gunmetal,[[-8.53,.47,2.27,1.98],[-7.98,.43,2.36,2.11],[-7.48,.43,2.17,1.98],
    [12.88,.407,2.12,1.89],[14.21,.408,2.064,1.853],[15.64,.43,1.81,1.717]],.83)
  k.tube(black,22.44,1.727,0,.87,15.2,'s',26,.784)
  k.tube(steel,28.39,1.704,0,.905,.87)
  k.tube(black,26,0,0,.911,15.56,'s',24)
  // Deep-stamped backplate between the two sliding rails.
  shell(k,black,[[-9.273,.384,2.134,1.899],[-9.079,.383,2.342,2.171],
    [-8.12,.391,2.364,2.175]],.623,p)
  k.tube(ink,-9.332,.448,0,1.537,.199,'s',32)
  ring(k,-9.427,.448,1.441,.105,matte)
  k.tube(gunmetal,-9.467,.448,0,.998,.133,'s',24)
  k.tube(black,-9.578,.448,0,.421,.085,'s',6)
  for(let j=0;j<8;j++){
    const a=(j+.5)*PI/4
    k.tube(steel,-9.46,.448+1.23*sin(a),1.23*cos(a),.075,.082,'s',8)
  }
  for(const s of sides){
    k.block(black,-9.231,.014,1.982*s,.566,1.843,.77,.145,p)
    k.tube(steel,-9.599,.54,1.962*s,.207,.149,'s',8)
  }
  shell(k,0x3e4237,[[14.13,-.58,1.67,1.86],[14.62,-.62,1.92,2.063],[15.79,-.61,2.318,2.426],
    [20.76,-.57,2.238,2.354],[24.03,-.453,2.13,2.319],[27.553,-.286,1.849,2.112],
    [28.196,-.265,1.761,2.017],[28.38,-.25,1.58,1.893]],.686,p,28)
  for(const s of sides){
    k.block(ink,2.49,.339,s*1.872,19.18,.927,.133,.287)
    k.block(matte,2.6,.502,s*1.95,18.98,.336,.137,.118)
    k.block(steel,-17.762,-.471,1.912*s,20.486,1.201,.432,.139)
    k.block(black,-17.783,-.475,s*2.125,19.04,.494,.083,.065)
    k.block(black,-8.196,-.341,2.057*s,1.802,2.372,.914,.164,p)
    stud(k,-8,.041,s*2.567,.397)
    stud(k,27.094,.023,2.1*s,.364)
  }
  k.block(ink,-28.751,-2.86,0,2.39,11.34,3.786,.678,'rubber',.085)
  for(let i=0;i<13;i++)k.block(gunmetal,-29.81+i*.058,1.847-i*.775,0,.613,.291,3.395,.085,p)
  k.tube(ink,20.89,1.87,-.778,.313,9.76)
  k.tube(black,24.991,1.821,-1.268,.439,1.782,'x')
  k.tube(matte,24.956,1.789,-2.523,.584,1.464,'x',18,.661,p)
  k.block(gunmetal,-4.119,2.713,0,4.367,.394,2.652,.124)
  k.tube(ink,-4.381,3.168,0,1.584,.823,'y',32,1.438)
  for(let j=0;j<28;j++){
    const a=PI*j/14
    k.tube(gunmetal,-4.381+1.516*cos(a),3.118,1.516*sin(a),.071,.581,'y',6)
  }
  k.tube(matte,-4.384,3.6,0,1.381,.208,'y',32)
  peep(k,cfg,-4.38,29.44,.802)
  ring(k,-4.453,4.62,1.035,.183,matte)
  for(const s of sides){
    k.plate(black,.166,[[-5.224,3.361],[-5.134,4.267],[-4.496,4.897],
      [-3.429,4.221],[-3.232,3.375]],s*1.051,.062)
  }
  muzzle(k,34.78,1.026,2.816,.458,false)
  for(const x of [30.7,31.41])ring(k,x,0,1.016,.132)
}

function shoulder(k,c,tan){
  const rubber=tan?0x2e2f28:ink
  k.tube(gunmetal,-11.583,-.331,0,1.53,12.3,'s',24)
  for(const x of [-7.28,-8.01])ring(k,x,-.33,1.586,.146)
  k.tube(steel,-7.59,-.331,0,1.609,.38,'s',22)
  for(let j=0;j<24;j++){
    const a=2*PI*j/24
    k.tube(black,-7.619,-.331+1.582*sin(a),1.582*cos(a),.063,.357,'s',6)
  }
  shell(k,c,[[-33.04,-.98,2.69,2.11],[-32.41,-.914,2.696,2.287],[-17.93,-.48,2.184,2.338],
    [-14.11,-.422,2.063,2.071],[-13.68,-.393,1.823,1.984]],.7,p)
  for(const s of sides){
    k.plate(c,.491,[[-32.76,.43],[-15.479,.678],[-15.479,-2.718],[-21.57,-3.862],
      [-29.73,-9.187],[-32.61,-10.017]],1.654*s,.109,p)
    k.plate(rubber,.129,[[-30.612,-2.011],[-21.74,-1.668],[-29.682,-7.427],[-30.584,-7.512]],1.982*s,.091,p)
    k.block(c,-25.31,-3.63,2.137*s,10.713,.482,.262,.117,p,.539)
    k.block(rubber,-29.26,-.014,2.367*s,4.35,.647,.192,.117,p)
    stud(k,-30.97,-8.171,1.923*s,.416)
    stud(k,-17.293,-1.404,2.134*s,.239)
  }
  k.block(black,-19.433,-3.323,0,7.332,1.09,2.896,.378,p,.063)
  k.block(rubber,-33.172,-4.398,0,1.848,12.805,4.82,.618,'rubber',.027)
  for(let i=0;i<19;i++)k.block(0x393939,-34.082,1.147-.607*i,0,.311,.234,4.113,.081,'rubber')
}

function carbine(k,cfg){
  shoulder(k,earth,true)
  shell(k,0x3d403f,[[-6.29,.454,1.824,1.781],[-5.856,.386,2.01,2.02],
    [17,.414,2.018,2.012],[17.626,.5,1.957,1.844]],.646)
  k.tube(black,35.173,0,0,.947,31.4,'s',24)
  k.tube(gunmetal,17.87,0,0,2.43,1.863,'s',36,2.331)
  for(let j=0;j<4;j++)ring(k,17.257+j*.405,0,2.412,.093,steel)
  shell(k,earth,[[18.217,-.139,2.427,2.118],[18.993,-.138,2.586,2.294],
    [34.55,-.11,2.471,2.239],[35.12,-.119,2.332,2.062]],.722,m,32)
  for(const s of sides){
    k.plate(matte,.254,[[-5.18,-.923],[-5.18,1.777],[-3.78,1.998],[-3.52,-.914]],2.03*s,.066)
    k.block(black,-6.394,1.324,s*1.774,1.485,.872,2.256,.181)
    k.block(gunmetal,-6.272,1.673,s*2.378,1.052,.29,2.31,.09)
    for(let j=0;j<6;j++)k.block(black,-7.136,1.412,s*(1.114+j*.332),.173,.517,.127,.037)
    k.tube(steel,-6.314,1.88,s*2.981,.21,.184,'y',9)
    for(let j=0;j<6;j++){
      const x=19.701+j*2.703
      for(const y of [-.816,.68]){
        k.block(0x62523d,x,y,2.212*s,2.144,.612,.245,.238)
        k.block(ink,x,y,2.339*s,1.777,.412,.039,.166)
      }
      stud(k,x,-.053,2.24*s,.101)
    }
    k.block(ink,7.88,.413,2.039*s,9.914,1.313,.151,.159)
    k.block(gunmetal,7.882,.492,2.123*s,9.39,1.08,.094,.133)
    if(s===1)k.tube(steel,7.782,-.472,2.146,.169,10.518)
    else k.block(black,5.58,-1.741,-2.11,1.138,2.511,.446,.189)
  }
  topRail(k,-5.65,35.121,2.646)
  // Folding rear leaf with windage carriage and flanking protective ears.
  k.block(black,-3.497,3.268,0,3.814,.642,3.153,.163)
  k.block(black,-3.069,3.632,0,2.078,1.096,1.841,.132)
  k.tube(black,-3.268,4.56,-1.31,.701,.738,'x',20)
  stud(k,-3.276,4.541,-1.72,.499)
  peep(k,cfg,-3.241,37.15,.671)
  for(const s of sides){
    k.plate(gunmetal,.298,[[-4.328,4.07],[-4.214,5.862],[-3.861,6.118],[-3.07,6.153],
      [-2.572,5.587],[-2.074,4.136]],s*1.241,.089)
    k.tube(steel,-3.211,5.054,s*1.27,.387,.617,'x',16)
    k.tube(black,-3.211,5.054,s*1.681,.311,.161,'x',6)
    for(let j=0;j<5;j++)k.block(ink,-4.36,4.467+j*.236,s*1.26,.169,.067,.331,.016)
  }
  k.tube(ink,-3.216,5.012,0,.153,2.28,'x',16)
  for(let i=0;i<11;i++)k.tube(steel,-3.216,5.012,-1.034+i*.204,.165,.069,'x',10)
  k.block(black,-4.556,4.107,0,.13,.491,2.176,.11)
  for(let i=-3;i<=3;i++)k.block(0xaaaa96,-4.654,4.144,.269*i,.059,i?.181:.341,.044,.011)
  k.plate(black,1.149,[[34.956,.682],[35.801,1.58],[36.68,4.54],[37.746,4.54],[38.247,1.388],[39.556,.478]],0,.148)
  for(const x of [35.7,38.437,44.97,46.417])ring(k,x,0,1.021,.106)
  muzzle(k,cfg.length,1.132,4.74,.472)
}

function shotgun(k,cfg){
  shoulder(k,0x393c39,false)
  shell(k,matte,[[-6.481,.16,1.839,1.927],[-5.203,.297,2.017,2.052],
    [13.49,.31,2.016,2.063],[16.736,.169,1.8,1.883],[18.34,.08,1.394,1.569]],.541)
  k.tube(gunmetal,40.361,.336,0,1.312,46.6,'s',32,1.135)
  k.tube(black,36.881,-1.819,0,.918,39.4,'s',28,.881)
  for(const x of [18.371,19.149,40.32,42.4,54.12,55.63])ring(k,x,-1.819,.935,.093,steel)
  for(const x of [18.519,54.11,55.087]){
    k.tube(black,x,.31,0,1.386,.677,'s',26)
    k.block(black,x,-.681,0,.658,2.006,2.12,.191)
  }
  k.block(black,55.14,-1.978,0,3.681,1.659,2.043,.51)
  for(const s of sides){
    k.block(ink,7.899,.237,s*2.033,9.275,1.996,.171,.326)
    k.block(steel,6.256,.233,s*2.112,5.619,1.544,.113,.138)
    stud(k,13.524,.042,2.071*s,.379)
    stud(k,-2.111,.103,2.068*s,.267)
    k.plate(gunmetal,.146,[[19.735,.153],[52.72,.153],[52.72,1.497],[19.735,1.497]],1.337*s,.091)
    for(let j=0;j<22;j++){
      const x=20.63+j*1.438
      for(let row=0;row<2;row++)
        k.tube(ink,x+row*.53,.601+row*.574,s*1.506,.216,.05,'x',12)
    }
  }
  k.block(black,35.74,1.654,0,34.24,.471,1.793,.162)
  topRail(k,-4.021,15.894,2.217)
  peep(k,cfg,-2.114,60.34,.794)
  k.tube(0xfa603a,60.235,4.045,0,.122,.826,'s',12,.131,'glow')
  k.tube(black,62.836,.303,0,1.236,1.894,'s',32)
  k.tube(0x101111,63.803,.303,0,.959,.049,'s',28)
  ring(k,cfg.length,.303,1.101,.071,steel)
}

function pump(k){
  shell(k,0x423e32,[[24.475,-.634,1.991,2.113],[24.96,-.579,2.273,2.457],
    [25.31,-.591,2.087,2.329],[36.192,-.49,2.009,2.321],[36.859,-.423,2.17,2.392],
    [37.185,-.434,1.971,2.138]],.683,p,24)
  for(let i=0;i<16;i++){
    const x=25.539+i*.692
    shell(k,i%3?0x373831:0x48483e,[[x,-.542,2.046,2.308],[x+.116,-.536,2.13,2.398],
      [x+.389,-.529,2.126,2.398],[x+.46,-.531,2.047,2.33]],.679,p,16)
  }
  for(const s of sides)k.block(black,20.114,-1.87,s*1.05,10.417,.408,.279,.068)
}

function scout(k,cfg){
  // Inletted walnut, raised comb and a soft grooved recoil pad.
  shell(k,walnut,[[-37.284,-4.121,5.713,2.213],[-36.826,-4.076,5.956,2.479],
    [-34.484,-3.979,5.83,2.479],[-26.107,-3.768,5.267,2.465],[-22.89,-3.601,4.977,2.402],
    [-18.413,-4.323,2.658,2.237],[-13.233,-3.79,2.252,2.043],[-8.85,-3.472,2.093,1.999],
    [-5.4,-2.88,1.848,1.943],[-3.2,-2.451,1.686,1.874]],.724,'wood',32)
  shell(k,0x70432b,[[-35.14,1.056,1.13,2.094],[-34.66,1.392,1.847,2.267],
    [-24.31,1.168,1.773,2.298],[-21.143,.261,1.826,2.068],[-20.118,-.68,1.54,1.812]],.757,'wood')
  shell(k,black,[[-39.223,-4.054,5.631,2.197],[-38.586,-4.037,6.031,2.313],
    [-37.088,-4.037,6.1,2.417]],.715,'rubber')
  k.tube(black,4.965,.073,0,1.921,23.149,'s',34)
  k.tube(gunmetal,42.153,.159,0,1.379,52.103,'s',32,.933)
  shell(k,walnut,[[16.14,-.624,1.641,1.381],[16.61,-.644,1.951,2.086],
    [18.281,-.739,2.357,2.479],[25.219,-.561,2.121,2.306],[30.338,-.47,1.912,2.266],
    [34.417,-.39,1.692,1.989],[35.106,-.4,1.564,1.836]],.693,'wood',32)
  for(const s of sides){
    k.block(0x6c4228,11.39,-1.089,2.022*s,9.973,1.836,.276,.179,'wood')
    for(let j=0;j<13;j++)k.block(0x533422,20.46+.821*j,-.794,2.314*s,.093,1.497,.086,.036,'wood',-.353)
    stud(k,1.393,-.157,1.85*s,.332)
  }
  k.tube(gunmetal,67.242,.158,0,1.14,2.47,'s',26)
  k.tube(ink,68.508,.158,0,.833,.115,'s',30)
  ring(k,cfg.length,.157,.961,.093,steel)
  const h=cfg.eye
  // Ring bases and paired half clamps with visible bolt heads.
  for(const x of [-1.584,11.651]){
    k.block(ink,x,2.126,0,4.021,.64,3.186,.155)
    k.block(gunmetal,x,3.347,0,2.067,2.194,2.426,.137)
    k.tube(black,x,h,0,1.954,1.781,'s',34)
    for(const s of sides){
      k.block(gunmetal,x,h+.16,s*1.837,1.848,.634,1.399,.127)
      stud(k,x,h+.16,s*2.482,.236)
      stud(k,x,2.262,s*1.615,.346)
      k.tube(steel,x,h+.518,s*2.12,.242,.218,'y',6)
    }
  }
  // Glass housing, sunshade, magnification collar and knurled adjustment drums.
  const sections=[[-13.4,2.5],[-12.524,2.49],[-12.446,2.364],[-8.24,2.385],[-6.58,2.07],[-5.71,1.691],
    [1.89,1.674],[2.117,1.92],[7.221,1.92],[7.416,1.67],[13.58,1.67],[17.017,2.727],[18.892,2.954],[23.3,2.954],[23.569,2.639]]
  shell(k,0x2c2f2e,sections.map(([x,r])=>[x,h,r,r]),1,m,40)
  for(const [x,r] of [[-13.194,2.502],[-12.526,2.481],[-8.871,2.421],[17.593,2.841],[18.958,2.984],[21.96,2.978],[23.26,2.936]]){
    ring(k,x,h,r,.097,black)
  }
  k.tube(0x162533,-13.429,h,0,2.24,.075,'s',44)
  k.tube(0x1b2f30,23.573,h,0,2.49,.071,'s',42)
  k.tube(ink,4.62,h+2.41,0,1.63,1.612,'y',32)
  k.tube(gunmetal,4.62,h+3.351,0,1.551,.373,'y',32)
  k.tube(black,4.62,h,-2.438,1.421,1.602,'x',32)
  k.tube(black,4.62,h,2.386,1.461,1.53,'x',32)
  for(let j=0;j<36;j++){
    const a=PI*j/18
    k.tube(steel,4.62+1.61*sin(a),h+2.795,1.61*cos(a),.059,.677,'y',7)
    k.tube(black,4.62+1.462*sin(a),h+1.462*cos(a),-2.778,.079,.733,'x',6)
    k.tube(matte,-9.93,h+2.355*sin(a),2.355*cos(a),.105,1.807,'s',7)
    if(j%3===0)k.tube(0x978e73,-8.533,h+2.373*sin(a),2.373*cos(a),.028,j%6?.221:.536,'s',5)
  }
  for(const [x,r] of [[-13.463,2.394],[-13.514,2.211],[-13.537,2.054]]){
    ring(k,x,h,r,.096,black)
  }
  for(let j=0;j<10;j++){
    const a=PI*j*.2
    k.tube(j===0?nickel:gunmetal,-13.578,h+2.297*sin(a),2.297*cos(a),.057,.092,'s',7)
  }
}

function objective(main,cfg){
  const glass=new T.MeshPhysicalMaterial({color:0x0d2931,metalness:.47,roughness:.103,
    clearcoat:1,clearcoatRoughness:.052,envMapIntensity:.74})
  const lens=new T.Mesh(new T.SphereGeometry(1,36,24),glass)
  lens.scale.set(.178,2.032,2.032);lens.position.set(-13.449,cfg.eye,0)
  main.add(lens)
  const front=lens.clone()
  front.position.x=23.578;front.scale.set(.18,2.5,2.5)
  main.add(front)
}

function movingParts(k,id){
  if(id==='shotgun')pump(k)
  if(id==='scout'){
    // The sliding stem stays inside the receiver through the whole throw.
    k.tube(0x737575,-1.74,.167,0,1.171,10.558,'s',28)
    for(let i=0;i<6;i++){
      const a=PI*i/3
      k.tube(gunmetal,-1.967,.167+1.131*cos(a),1.131*sin(a),.091,7.803,'s',9)
    }
    k.tube(steel,-7.759,.167,0,1.34,3.46,'s',28)
    k.tube(ink,-9.503,.167,0,1.184,.433,'s',24)
    k.tube(gunmetal,-7.012,.136,2.514,.567,5.118,'x',17)
    k.block(steel,-7.012,-.587,4.936,.874,2.675,.882,.211,m)
    k.add(new T.SphereGeometry(1.166,22,15),black,[-7.012,-2.29,4.971])
  }else{
    k.block(gunmetal,8.14,.332,1.984,8.345,1.22,.472,.159)
    k.block(ink,5.842,.236,2.253,3.381,.818,.204,.122)
    if(id==='mp5')k.tube(black,19.01,1.887,-1.012,.33,1.129,'x',12)
  }
}

export function fieldGuns(mats){
  const guns={}
  for(const [id,cfg] of Object.entries(patterns)){
    const k=new Factory(mats)
    action(k,id,cfg)
    ;({mp5:compact,carbine,shotgun,scout})[id](k,cfg)
    const main=k.bake()
    if(id==='scout')objective(main,cfg)
    magazine(k,id,cfg)
    const mag=k.bake()
    movingParts(k,id)
    const bolt=k.bake()
    main.name=cfg.title;bolt.name=id+' action';mag.name=id+' magazine'
    main.add(mag,bolt)
    const labels=[
      [cfg.title.toUpperCase(),cfg.slot,-2.391,-cfg.width-.551,cfg.half*1.174,.436,'left','#a4a595'],
      ['0482  •  17',cfg.slot,-2.993,-cfg.width-.55,cfg.half*.961,.235,'left','#97988a']
    ]
    if(id==='scout')labels.push(['4 × 32   •   100 m',4.631,cfg.eye,-3.256,2.508,.423])
    if(id==='carbine')labels.push(['SAFE  •  SEMI  •  AUTO',.032,-2.862,-1.863,3.158,.301])
    tags(main,labels)
    const {slot,curve,heel}=cfg
    const holdY=id==='scout'?-8.694:id==='shotgun'?-12.439:-14.534
    const holdX=slot+curve*Math.max(0,(holdY+5)/(heel+5))**2
    guns[id]={...cfg,main,mag,bolt,holdY,holdX}
  }
  return guns
}
