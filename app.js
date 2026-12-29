{
const $=i=>document.getElementById(i);
const KN=['스킬 위력','스킬 피해','기본 공격력','힘민지','그 외'],GN=['최하','하','중','상','최상'];
const KP=[.045,.07,.105,.18,.6],GP=[.32,.28,.24,.105,.055];
const BASE={b:[[.33,.45,.56,1.11,1.5],[.24,.32,.4,1.11,1.5],[520,690,860,1730,3250],[2550,3400,4250,8500,17000]],
a:[[.11,.15,.18,.37,.5],[.08,.11,.14,.37,.5],[170,230,280,570,1080],[850,1130,1410,2830,5670]]};
const STEP={b:.233,a:.078},GOLD={b:3000,a:1000};
const SL=[['성물','b'],['인장','b'],['목걸이','a'],['귀걸이 1','a'],['귀걸이 2','a'],['반지 1','a'],['반지 2','a'],['팔찌','a']];
const ENV=[['pa','장신구 마력핵 가격',255],['pb','보구 마력핵 가격',718],['bundle','가격의 묶음 수량',10,[1,10,100]],['mod','변성 사용',0,[[0,'안 씀'],[3,'3회까지']]],['pc','마력 제어기 1개 가치',0],['atk','내 기본 공격력',700000],['stat','내 힘·민첩·지능',1800000],['w0','스킬 위력 1%의 가치',1.21],['w1','스킬 피해 1%의 가치',1]];
const sample=()=>({v:1,s:[[5,0,2,20,20],[4,0,7,12,20],[5,0,7,20,20],[3,0,1,20,20],[2,0,20,20,20],[4,0,8,17,20],[1,0,20,20,20],[4,0,3,6,20]],
e:Object.fromEntries(ENV.map(x=>[x[0],x[2]])),budget:1000000,gtype:'a',gmod:'0',c:{slot:4,p:8,l0:8,l1:7,l2:20,price:300000}});
let S;
// 3줄 조합 2,925가지
const T=[],TP=[],IX=new Int16Array(15625),LP=i=>KP[i/5|0]*GP[i%5];
for(let a=0;a<25;a++)for(let b=a;b<25;b++)for(let c=b;c<25;c++){const n=T.length;T.push([a,b,c]);
 TP.push(LP(a)*LP(b)*LP(c)*(a==b&&b==c?1:a==b||b==c?3:6));
 for(const[x,y,z]of[[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]])IX[x*625+y*25+z]=n}
// 변성 R회를 최적으로 쓸 때의 기대값과 사용 횟수
function best(pay,R){let F=pay,U=new Float64Array(T.length);
 for(let r=0;r<R;r++){const G=new Float64Array(T.length),W=new Float64Array(T.length);
  for(let n=0;n<T.length;n++){let v=pay[n],u=0;const t=T[n];
   for(let i=0;i<3;i++){const x=t[i],o=t[(i+1)%3]*25+t[(i+2)%3],k=x/5|0,g=x%5;let s=0,q=0,s2=0,q2=0;
    for(let j=0;j<5;j++){const m=IX[(j*5+g)*625+o],h=IX[(k*5+j)*625+o];s+=KP[j]*F[m];q+=KP[j]*U[m];s2+=GP[j]*F[h];q2+=GP[j]*U[h]}
    if(s>v+1e-9){v=s;u=1+q}if(s2>v+1e-9){v=s2;u=1+q2}}
   G[n]=v;W[n]=u}F=G;U=W}
 let e=0,u=0;for(let n=0;n<T.length;n++){e+=TP[n]*F[n];u+=TP[n]*U[n]}return[e,u]}
const E=()=>S.e,mul=p=>1+.15*(p-1);
function val(t,id,p){const k=id/5|0;if(k>3)return 0;const v=BASE[t][k][id%5]*mul(p),e=E();return k==0?v*e.w0:k==1?v*e.w1:k==2?v/e.atk*100:v/e.stat*50}
const sum=(t,l,p)=>l.reduce((s,i)=>s+val(t,i,p),0);
const cost=(t,u=0)=>GOLD[t]+10*E()['p'+t]/E().bundle+u*E().pc;
function tries(p,xp=0,u=0){const[a,x,b,y]=p<5?[.027,180,.0065,45]:p<8?[.018,140,.0045,35]:[.01,100,.0025,25];
 const q=1-(1-a)*(1-b)**u,N=Math.max(1,Math.ceil((9000+1000*p-xp)/(x+y*u)));return(1-(1-q)**N)/q}
const pays=(t,p,f)=>{const v=Array.from({length:25},(_,i)=>val(t,i,p));return Float64Array.from(T,x=>f(v[x[0]]+v[x[1]]+v[x[2]]))};
const up=(t,l,p)=>sum(t,l,1)*.15+STEP[t];
const nf=new Intl.NumberFormat('ko-KR'),g=n=>!isFinite(n)?'–':n>=1e8?(n/1e8).toFixed(1)+'억':n>=1e4?(n/1e4).toFixed(n<1e5?1:0).replace(/\.0$/,'')+'만':nf.format(Math.round(n));
const pc=n=>n.toFixed(2)+'%',cnt=n=>n<10?n.toFixed(1)+'번':g(n)+'번';

const save=()=>{try{localStorage.setItem('loa-infuse:state',JSON.stringify(S))}catch{}};
function calc(){
 const R=+E().mod;
 const r=S.s.map((s,i)=>{const[n,t]=SL[i],[p,xp,...l]=s,V=sum(t,l,p),[ei,u]=best(pays(t,p,x=>Math.max(0,x-V)),R),c=cost(t,u);
  const N=p<11?tries(p,xp,u):0,ph=p<11?up(t,l,p)/N:0;return{n,t,p,N,c,ei:ei/c,ph:ph/c,k:(ei+ph)/c,i}}).filter(x=>!S.h.bad.includes(x.i)).sort((a,b)=>b.k-a.k);
 if(!r.length){$('mwhy').textContent='마력 주입 정보를 읽지 못했습니다. 아래에 직접 넣어 주세요.';$('mrank').innerHTML='';hub();return save()}
 const M=r[0].k,b=r[0];
  $('mwhy').textContent=b.p<11?`${b.n}부터. ${b.p}위상에서 다음 위상까지 평균 ${Math.round(b.N)}번, 약 ${g(b.N*b.c)} 골드. 피해 1%당 ${g(1/b.k)} 골드로 가장 쌉니다.`:`${b.n}부터. 위상은 끝났고 옵션 개선만 남았습니다. 피해 1%당 ${g(1/b.k)} 골드입니다.`;
 $('mrank').innerHTML=r.map(x=>`<div class="row"><b>${x.n}</b><span class="track"><i style="width:${x.ph/M*100}%"></i><i style="width:${x.ei/M*100}%"></i></span><span>${g(1/x.k)}</span></div>`).join('');
 // 예산
 let left=S.budget,tot=0;const st=S.s.map((s,i)=>({n:SL[i][0],t:SL[i][1],p:s[0],from:s[0],xp:s[1],g:up(SL[i][1],s.slice(2)),c:0,d:0}));
 for(;;){let q=null,qc=0;for(const x of st){if(x.p>10)continue;const c=tries(x.p,x.xp)*cost(x.t);if(c<=left&&(!q||x.g/c>q.g/qc)){q=x;qc=c}}
  if(!q)break;left-=qc;q.c+=qc;q.d+=q.g;tot+=q.g;q.p++;q.xp=0}
 const hit=st.filter(x=>x.c);
 $('road').innerHTML=hit.length?hit.map(x=>`<tr><td>${x.n}</td><td>${x.from} → <b>${x.p}</b></td><td>${g(x.c)}</td><td>+${pc(x.d)}</td></tr>`).join('')+`<tr><td><b>합계</b></td><td></td><td><b>${g(S.budget-left)}</b></td><td><b>+${pc(tot)}</b></td></tr>`:'<tr><td colspan="4">이 예산으로는 평균적으로 한 단계도 올리기 어렵습니다.</td></tr>';
 // 목표
 let us=[];$('goal').innerHTML=[[1,0,'1줄, 등급 무관'],[1,3,'1줄, 상급 이상'],[2,0,'2줄, 등급 무관'],[2,3,'2줄, 상급 이상'],[3,0,'3줄, 등급 무관'],[3,3,'3줄, 상급 이상']].map(([n,m,nm])=>{
  const[p,u]=best(Float64Array.from(T,t=>+(t.filter(i=>i<10&&i%5>=m).length>=n)),+S.gmod);us.push(u);
  return`<tr><td>${nm}</td><td><b>${cnt(1/p)}</b></td><td>${cnt(Math.max(1,Math.log(.1)/Math.log(1-p)))}</td><td>${g(cost(S.gtype,u)/p)}</td></tr>`}).join('');
 $('gnote').textContent=+S.gmod?`주입 1회당 제어기를 평균 ${Math.min(...us).toFixed(1)}~${Math.max(...us).toFixed(1)}개 씁니다. 제어기 가치가 0이면 비용에는 빠져 있습니다.`:'운 나쁜 10%는 이 횟수를 돌려도 목표를 못 본다는 뜻입니다.';
 // 주문서
 const c=S.c,[n,t]=SL[c.slot],s=S.s[c.slot],l=[+c.l0,+c.l1,+c.l2],X=sum(t,l,+c.p),V=sum(t,s.slice(2),s[0]),d=X-V+STEP[t]*(c.p-s[0]);
 if(d<=0){$('verdict').textContent='사지 마세요';$('vwhy').textContent=`지금 ${n}보다 피해가 ${pc(-d)} 낮아집니다.`}
 else{const[P,u]=best(pays(t,+c.p,x=>+(x>=X-1e-9)),R);let N=0;for(let p=s[0];p<c.p;p++)N+=tries(p,p==s[0]?s[1]:0,u);
  const need=Math.max(N,1/P),dc=need*cost(t,u),buy=c.price<dc;
  $('verdict').textContent=buy?'주문서가 쌉니다':'직접 주입이 쌉니다';
  $('vwhy').textContent=`주문서는 피해 +${pc(d)}, 1%당 ${g(c.price/d)} 골드. 직접 돌려 같은 위상과 옵션 이상을 만들려면 평균 최소 ${cnt(need)}, 약 ${g(dc)} 골드입니다.`}
 hub();save()
}
const opts=(a,v)=>a.map(x=>{const[k,n]=Array.isArray(x)?x:[x,x];return`<option value="${k}"${k==v?' selected':''}>${n}</option>`}).join('');
const LO=[[20,'그 외 / 비어 있음'],...[0,1,2,3].flatMap(k=>[4,3,2,1,0].map(q=>[k*5+q,KN[k]+' '+GN[q]]))],PH=Array.from({length:11},(_,i)=>i+1);
function form(){
 $('slots').innerHTML=S.s.map((s,i)=>`<div class="slot"><b>${SL[i][0]}</b><label>위상<select id="s${i}-0">${opts(PH,s[0])}</select></label><label>경험치<input id="s${i}-1" type="number" min="0" max="18999" inputmode="numeric" value="${+s[1]}"></label>${[2,3,4].map(j=>`<label class="l">${j-1}번째 줄<select id="s${i}-${j}">${opts(LO,s[j])}</select></label>`).join('')}</div>`).join('');
 $('env').innerHTML=ENV.map(([k,n,,o])=>`<label>${n}${o?`<select id="e-${k}">${opts(o,E()[k])}</select>`:`<input id="e-${k}" type="number" min="0" step="any" inputmode="decimal" value="${+E()[k]}">`}</label>`).join('');
 const c=S.c;$('scroll').innerHTML=`<label>적용할 슬롯<select id="c-slot">${opts(SL.map((x,i)=>[i,x[0]]),c.slot)}</select></label><label>주문서 위상<select id="c-p">${opts(PH,c.p)}</select></label>${[0,1,2].map(j=>`<label>${j+1}번째 줄<select id="c-l${j}">${opts(LO,c['l'+j])}</select></label>`).join('')}<label>주문서 가격<input id="c-price" type="number" min="0" inputmode="numeric" value="${+c.price}"></label>`;
 $('budget').value=S.budget;$('gtype').value=S.gtype;$('gmod').value=S.gmod;hform()}
let tm;
document.addEventListener('input',e=>{const id=e.target.id,x=Math.max(0,+e.target.value||0);
 if(/^s\d-/.test(id)){S.s[+id[1]][+id[3]]=x;S.h.bad=S.h.bad.filter(i=>i!=+id[1])}
 else if(id.startsWith('e-')){const k=id.slice(2);S.e[k]=['atk','stat'].includes(k)?Math.max(1,x):x}
 else if(id.startsWith('c-'))S.c[id.slice(2)]=x;
 else if(id=='budget')S.budget=x;else if(id=='gtype'||id=='gmod')S[id]=e.target.value;else return;
 clearTimeout(tm);tm=setTimeout(calc,120)});
$('clear').onclick=()=>{S.h.demo=0;S.s=SL.map(()=>[1,0,20,20,20]);S.h.bad=[];form();calc()};
$('sample').onclick=()=>{S.s=sample().s;S.h=demo();form();calc()};
// ---- 종합 추천: 전투력 1%당 골드 ----
const RS=['무기','완갑','투구','견갑','상의','하의','장갑','허리띠'];
// 재련 1단계당 전투력 %. 0→1단계에서 확인된 값(무기·완갑 0.5, 투구 0.157)을 모든 단계와 방어구에 적용한 추정치
const RGAIN={w:.5,a:.157};
// 무기 재련 평균 비용(골드). 키는 현재 단계, 2026-12-29 시세, 불씨 사용
const RCOST={17:638674,18:673986,19:1339309,20:1411368,21:2263559,22:2377355,23:5028033,24:5255238};
// 보석 1개를 한 레벨 올릴 때 전투력 %. 1부(2025-07) 분석값
const GGAIN={6:.76,7:.8,8:.79,9:.78};
const EGAIN=.64; // 각인 1단계당 전투력 %. 2부 표본 분석값(로아 저울)
const demo=()=>({ref:[18,12,17,17,17,17,17,10],eng:[['원한',4,3],['돌격대장',4,3],['예리한 둔기',3,2],['아드레날린',2,2],['저주받은 인형',1,1]],
 gem:[8,8,8,8,7,7,7,7,7,7,7],ov:{},my:[],cp:3000,m:{gem:{},book:{}},est:1,demo:1,bad:[]});
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
// 주입 N번 중 가장 좋은 결과를 저장할 때의 기대 이득
function bestOf(t,l,p,N){const V=sum(t,l,p),v=pays(t,p,x=>Math.max(x,V)),o=[...v.keys()].sort((a,b)=>v[a]-v[b]);
 let F=0,q=0,e=0;for(const i of o){F+=TP[i];const n=Math.min(1,F)**N;e+=v[i]*(n-q);q=n}return e+V*(q<1?0:0)-V}
function cands(){
 const h=S.h,out=[],add=(id,kind,name,gain,c,src,tip)=>{const o=h.ov[id]||{},ed=o.g>0||o.c>0;
  out.push({id,kind,name,g:o.g>0?o.g:gain,c:o.c>0?o.c:c,src:ed?'직접 입력':src,tip})};
 S.s.forEach((s,i)=>{if(h.bad.includes(i))return;const[n,t]=SL[i],[p,xp,...l]=s,N=p<11?Math.round(tries(p,xp)):50,b=bestOf(t,l,p,N);
  const after=(sum(t,l,p)+b)/mul(p)*.15;
  add('m'+i+'-'+s.join('.'),'마력 주입',p<11?`${n} ${p}→${p+1}위상`:`${n} 옵션 다시 뽑기 50번`,b+(p<11?STEP[t]+after:0),N*cost(t),'확률 기반',`평균 ${N}번 주입, 더 좋은 옵션만 저장`)});
 RS.forEach((n,i)=>{const L=h.ref[i];if(L==null||L>24)return;const w=i<2;
  add('r'+i+'-'+L,'재련',`${n} ${L}→${L+1}단계`,w?RGAIN.w:RGAIN.a,i==0?RCOST[L]:0,'추정',i==0&&RCOST[L]?'불씨 사용 평균':'평균 비용을 넣으세요')});
 h.eng.forEach(([n,b])=>{if(!n||b>3)return;const c=h.m.book[n];
  add('e'+n+b,'각인',`${n} 유물 ${b}→${b+1}단계`,EGAIN,c?c*5:0,'추정',c?`각인서 5권, 권당 ${g(c)}`:'각인서 5권 값을 넣으세요')});
 [...new Set(h.gem)].filter(L=>L>0&&L<12).forEach(L=>{const a=h.m.gem[L],b=h.m.gem[L+1],mk=a?a*(L>10?1:2):0,c=mk&&b?Math.min(mk,b):mk||b||0;
  add('g'+L,'보석',`보석 1개 ${L}→${L+1}레벨`,GGAIN[L]||0,c,'추정',c?(c===b?'완제품 구매':'같은 레벨을 사서 합성'):'비용을 넣으세요')});
 add('polish','연마','연마 효과 변환',0,0,'입력 필요','원하는 효과까지 드는 평균 비용');
 add('grid','아크 그리드','젬 교체',0,0,'입력 필요','바꿀 젬의 전투력 증가와 비용');
 h.my.forEach((x,i)=>out.push({id:'my'+i,my:i,kind:x.k,name:x.n,g:x.p/h.cp*100,c:x.c,src:'직접 입력',tip:`전투력 +${nf.format(x.p)}`}));
 return out}
// 연마 효과: [이름, 등장 확률 %, 하위 6단계와 번뜩임 수치]. 유저 가이드 값
const POL={w12:[['무기 공격력 %',5,[.3,.36,.42,.48,.54,.6,.9]],['기본 공격력',8,[600,720,840,960,1080,1200,1800]],['힘·민첩·지능',12,[3900,4680,5460,6240,7020,7800,11700]]],
a12:[['무기 공격력 %',5,[.1,.12,.14,.16,.18,.2,.3]],['기본 공격력',8,[200,240,280,320,360,400,600]],['힘·민첩·지능',12,[1300,1560,1820,2080,2340,2600,3900]]],
w35:[['무기 공격력 %',8,[.4,.48,.56,.64,.72,.8,1.2]],['기본 공격력',12,[600,720,840,960,1080,1200,1800]]],
a35:[['무기 공격력 %',8,[.13,.15,.18,.2,.23,.26,.4]],['기본 공격력',12,[200,240,280,320,360,400,600]]]};
function tables(){const t=$('ot').value,p=+$('op').value,f=x=>x.toFixed(x<.1?3:2),n=x=>nf.format(+x.toFixed(2)),e=E();
 const tr=(name,cells)=>`<tr><td class="name">${name}</td>${cells.map(([v,r])=>`<td><b>+${f(v)}%</b><br><span class="note">${r}</span></td>`).join('')}</tr>`;
 $('ti').innerHTML=[0,1,2,3].map(k=>tr(['스킬 위력','스킬 피해','기본 공격력','힘·민첩·지능'][k],[0,1,2,3,4].map(i=>[val(t,k*5+i,p),n(BASE[t][k][i]*mul(p))+(k<2?'%':'')]))).join('');
 $('tp').innerHTML=POL[$('pt').value].map(([nm,pr,v])=>tr(`${nm}<br><span class="note">확률 ${pr}%</span>`,[0,2,5,6].map(i=>[/무기/.test(nm)?v[i]/2:/기본/.test(nm)?v[i]/e.atk*100:v[i]/e.stat*50,n(v[i])]))).join('')}
$('op').innerHTML=Array.from({length:11},(_,i)=>`<option value="${i+1}"${i==10?' selected':''}>${i+1}위상</option>`).join('');
for(const i of['ot','op','pt'])$(i).onchange=tables;
const LABEL={'확률 기반':'','추정':'추정','직접 입력':'입력','입력 필요':''};
function status(){const h=S.h,box=(n,v,sub='',x)=>`<div${x?' class="x"':''}>${esc(n)}<b>${esc(v)}</b>${sub}</div>`;
 $('who').textContent=h.demo?'예시 캐릭터':store.get('last')||'내 캐릭터';$('cpv').textContent=nf.format(h.cp);
 $('v-ref').innerHTML=RS.map((n,i)=>h.ref[i]==null?box(n,'못 읽음','',1):box(n,'+'+h.ref[i])).join('');
 $('v-inf').innerHTML=S.s.map((s,i)=>h.bad.includes(i)?box(SL[i][0],'못 읽음','',1):box(SL[i][0],s[0]+'위상',s.slice(2).map(x=>`<i>${x>19?'그 외':KN[x/5|0]+' '+GN[x%5]}</i>`).join(''))).join('');
 const e=h.eng.filter(x=>x[0]);$('v-eng').innerHTML=e.length?e.map(x=>box(x[0],'유물 '+x[1]+'단계',`<i>슬롯 ${x[2]}단계</i>`)).join(''):box('각인','못 읽음','',1);
 const c={};h.gem.forEach(L=>c[L]=(c[L]||0)+1);const G=Object.entries(c).sort((a,b)=>b[0]-a[0]);
 $('v-gem').innerHTML=G.length?G.map(([L,n])=>box(L+'레벨',n+'개')).join(''):box('보석','못 읽음','',1)}
function hub(){
 tables();status();const h=S.h,all=cands().filter(x=>h.est||x.src!=='추정');
 const wait=all.filter(x=>!(x.g>0&&x.c>0)),rows=[...all.filter(x=>x.g>0&&x.c>0).sort((a,b)=>a.c/a.g-b.c/b.g),...wait];
 if(!$('all').contains(document.activeElement)||document.activeElement.tagName!=='INPUT')$('all').innerHTML=rows.map(x=>`<tr><td><b>${esc(x.name)}</b><br><span class="note">${esc(x.kind)} · ${esc(x.g>0&&x.c>0?x.src:'입력 필요')} · ${esc(x.tip)}</span></td><td data-l="전투력 %">${x.my>=0?x.g.toFixed(2):`<input id="og-${esc(x.id)}" aria-label="${esc(x.name)} 전투력 증가 %" type="number" min="0" step="any" inputmode="decimal" value="${x.g?+x.g.toFixed(3):''}">`}</td><td data-l="골드">${x.my>=0?g(x.c):`<input id="oc-${esc(x.id)}" aria-label="${esc(x.name)} 비용" type="number" min="0" step="any" inputmode="numeric" value="${x.c?Math.round(x.c):''}">`}</td><td data-l="1%당">${x.g>0&&x.c>0?`<b>${g(x.c/x.g)}</b>`:'–'}${x.my>=0?`<br><button type="button" data-del="${x.my}">삭제</button>`:''}</td></tr>`).join('');
 const e=h.eng.filter(x=>x[0]&&x[2]<7).sort((a,b)=>a[2]-b[2])[0];
 $('free').textContent=e?`각인 슬롯은 각인 비법서와 실링만 듭니다. 단계가 가장 낮은 ${e[0]} 슬롯(${e[2]}→${e[2]+1}단계)부터 올리세요. 원한 기준 한 단계에 피해 +0.75%p입니다.`:'각인 슬롯은 모두 7단계입니다.'}
function hform(){const h=S.h,num=(id,n,v,max)=>`<label>${esc(n)}<input id="${id}" type="number" min="0" max="${max}" inputmode="numeric" value="${v??''}"></label>`;
 $('st-ref').innerHTML=RS.map((n,i)=>num('hr-'+i,n+' 재련',h.ref[i],25)).join('');
 $('st-eng').innerHTML=h.eng.map((x,i)=>`<label>각인 ${i+1}<input id="hn-${i}" maxlength="20" value="${esc(x[0])}"></label>${num('hb-'+i,'각인서 단계 (0~4)',x[1],4)}${num('hs-'+i,'슬롯 단계 (0~7)',x[2],7)}`).join('');
 $('gems').value=h.gem.join(', ');$('cp').value=h.cp;$('est').checked=!!h.est}
document.addEventListener('change',e=>{const id=e.target.id,h=S.h,x=Math.max(0,+e.target.value||0);let m;
 if(m=id.match(/^o([gc])-(.+)$/)){(h.ov[m[2]]??={})[m[1]]=x;setTimeout(calc);return}
 else if(m=id.match(/^h([rnbs])-(\d)$/)){const i=+m[2];if(m[1]=='r')h.ref[i]=Math.min(25,x);else if(m[1]=='n')h.eng[i][0]=e.target.value.trim();else h.eng[i][m[1]=='b'?1:2]=Math.min(m[1]=='b'?4:7,x)}
 else if(id=='gems')h.gem=(e.target.value.match(/\d+/g)||[]).map(Number).filter(n=>n>0&&n<13).slice(0,22);
 else if(id=='cp')h.cp=Math.max(1,x);else if(id=='est')h.est=+e.target.checked;else return;
 calc()});
$('all').addEventListener('focusout',()=>setTimeout(()=>{if(!$('all').contains(document.activeElement))hub()}));
$('myform').onsubmit=e=>{e.preventDefault();const p=+$('my-p').value,c=+$('my-c').value,n=$('my-n').value.trim();
 if(!n||!(p>0)||!(c>0))return;S.h.my.push({k:$('my-k').value,n,p,c});e.target.reset();calc()};
$('all').onclick=e=>{const d=e.target.dataset.del;if(d!=null){S.h.my.splice(+d,1);calc()}};

// ---- 로스트아크 오픈 API ----
const API='https://developer-lostark.game.onstove.com',P='loa-infuse:';
const CHAR_TTL=3*60e3,PRICE_TTL=10*60e3;
const store={get(k){try{return JSON.parse(localStorage.getItem(P+k))}catch{return null}},
 set(k,v){try{localStorage.setItem(P+k,JSON.stringify(v));return true}catch{return false}},
 del(k){try{localStorage.removeItem(P+k)}catch{}}};
let key=store.get('key')||'',failed=null;
const say=(t,bad)=>{$('msg').textContent=t;$('msg').className=bad?'bad':''};

async function call(path,body){
 let r;
 try{r=await fetch(API+path,{method:body?'POST':'GET',credentials:'omit',referrerPolicy:'no-referrer',
  headers:{accept:'application/json',authorization:'bearer '+key,...(body?{'content-type':'application/json'}:{})},
  body:body&&JSON.stringify(body)})}
 catch{throw Error('API에 연결하지 못했습니다. 네트워크나 광고 차단 확장 프로그램을 확인하세요.')}
 if(r.status===401||r.status===403)throw Error('API 키가 거부됐습니다. 키를 삭제하고 다시 등록하세요.');
 if(r.status===429)throw Error('분당 호출 한도를 넘었습니다. 1분 뒤 다시 시도하세요.');
 if(r.status===503)throw Error('로스트아크 API가 점검 중입니다.');
 if(!r.ok)throw Error('API 오류입니다. (HTTP '+r.status+')');
 return r.json()}

async function cached(name,ttl,force,load){
 const c=store.get(name);if(!force&&c&&Date.now()-c.at<ttl)return c;
 const n={at:Date.now(),data:await load()};store.set(name,n);return n}

// 툴팁 JSON을 요소별 순수 텍스트로 바꾼다
function sections(tip){
 let o;try{o=typeof tip==='string'?JSON.parse(tip):tip}catch{return[]}
 const walk=v=>typeof v==='string'?[v]:v&&typeof v==='object'?Object.values(v).flatMap(walk):[];
 return Object.values(o||{}).map(e=>walk(e).join('\n').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&nbsp;/g,' '))}

// 등급 글자가 있으면 그대로, 없으면 위상별 수치표에서 가장 가까운 등급
function grade(line,t,k,v,p){
 const m=line.match(/최상|최하|상급|중급|하급|[\[(](상|중|하)[\])]/);
 if(m)return m[0]==='최상'?4:m[0]==='최하'?0:{상:3,중:2,하:1}[m[1]||m[0][0]];
 const d=BASE[t][k].map(b=>Math.abs(b*mul(p)-v)/(b*mul(p))),g=d.indexOf(Math.min(...d));
 return d[g]<.12?g:-1}

function infusion(tip,t){
 const sec=sections(tip).filter(x=>/마력\s*(주입|효과)|위상/.test(x)),all=sec.join('\n');
 const pm=all.match(/(\d+)\s*(?:단계\s*)?위상|위상\s*(?:단계)?\s*[:：]?\s*(?:Lv\.?\s*)?(\d+)/),p=pm?+(pm[1]||pm[2]):0;
 if(p<1||p>11)return null;
 const out=[];
 for(const line of all.split('\n')){
  const m=line.match(/(스킬\s*위력|스킬\s*피해|기본\s*공격력|힘|민첩|지능|최대\s*마나|물리\s*방어력|마법\s*방어력)[^\d+]*\+?\s*([\d,]+(?:\.\d+)?)\s*(%?)/);
  if(!m)continue;const n=m[1].replace(/\s/g,''),v=+m[2].replace(/,/g,'');
  if(n==='기본공격력'&&m[3])continue; // 위상 기본 효과
  const k=n==='스킬위력'?0:n==='스킬피해'?1:n==='기본공격력'?2:/힘|민첩|지능/.test(n)?3:4;
  if(k===4){out.push(20);continue}
  const g=grade(line,t,k,v,p);if(g<0)return null;out.push(k*5+g)}
 return out.length===3?{p,l:out}:null}

// 보석 레벨: Level 필드, 이름, 툴팁 순으로 찾는다. 하나도 없으면 확인용 원본을 남긴다
function gemLevel(o){
 if(!o||typeof o!=='object')return 0;
 const txt=v=>String(typeof v==='string'?v:JSON.stringify(v??'')).replace(/<[^>]*>/g,''),ok=n=>n>0&&n<13?n:0;
 for(const[k,v]of Object.entries(o))if(/level/i.test(k)&&ok(parseInt(txt(v).replace(/^\D+/,''))))return parseInt(txt(v).replace(/^\D+/,''));
 for(const[k,v]of Object.entries(o)){if(!/name|tooltip/i.test(k))continue;
  const m=txt(v).match(/(\d+)\s*레벨[^\d"]{0,12}보석|보석[^\d"]{0,8}(\d+)\s*레벨|보석 레벨\D{0,4}(\d+)/);if(m&&ok(+(m[1]||m[2]||m[3])))return+(m[1]||m[2]||m[3])}
 return 0}
function gems(sk){
 const list=Array.isArray(sk)?sk:Object.values(sk||{}).find(Array.isArray)||[],raw=[];
 for(const x of list)for(const[k,v]of Object.entries(x||{}))if(/gem/i.test(k)&&v)raw.push(...[].concat(v));
 const gem=raw.map(gemLevel).filter(Boolean);
 return{gem,gemRaw:gem.length?null:{skills:list.length,keys:Object.keys(list[0]||{}),gems:raw.length,first:JSON.stringify(raw[0]??null).slice(0,3000)}}}

async function loadChar(force){
 const name=$('char').value.trim();if(!name)return say('캐릭터 이름을 입력하세요.',true);
 const c=await cached('char3:'+name,CHAR_TTL,force,async()=>{
  const u='/armories/characters/'+encodeURIComponent(name);
  const opt=p=>call(u+p).catch(e=>{if(/HTTP/.test(e.message))return null;throw e});
  const[eq,pr,en,sk]=await Promise.all([call(u+'/equipment'),call(u+'/profiles'),opt('/engravings'),opt('/combat-skills')]);
  if(!eq&&!pr)throw Error('캐릭터를 찾지 못했습니다. 이름을 확인하세요.');
  return{eq:(eq||[]).map(e=>{const T=KO[String(e.Type).toLowerCase()]||e.Type;return{Type:T,lv:e.EnhanceLevel,Tooltip:/성물|인장|목걸이|귀걸이|반지|팔찌/.test(T)?e.Tooltip:''}}),
   stats:((pr||{}).Stats||[]).filter(x=>/공격력|attack/i.test(x.Type)),cp:(pr||{}).CombatPower,
   en:((en||{}).Effects||[]).map(x=>[String(x.Name||'').replace(/\s*Lv\..*$/,''),x.Level,x.EnhanceLevel]),
   ...gems(sk)}});
 const d=c.data,h=S.h,prev=store.get('last'),same0=prev===name&&!h.demo;
 try{for(const k of Object.keys(localStorage))if(k.startsWith(P+'char')&&k!==P+'char3:'+name)localStorage.removeItem(k)}catch{}
 const seen={},miss=[];failed=[];h.bad=[];
 SL.forEach(([label,t],i)=>{const type=label.split(' ')[0],n=seen[type]=(seen[type]||0)+1;
  const e=d.eq.filter(x=>x.Type.includes(type))[n-1],r=e&&infusion(e.Tooltip,t);
  if(!r){miss.push(label);if(e)failed.push(e);if(!same0)S.s[i]=[1,0,20,20,20];h.bad.push(i);return}
  const same=same0&&S.s[i][0]===r.p;S.s[i]=[r.p,same?S.s[i][1]:0,...r.l]});
 const ok=(v,m)=>Number.isInteger(v)&&v>=0&&v<=m;
 RS.forEach((n,i)=>{const e=d.eq.find(x=>x.Type===n||(n==='견갑'&&/어깨/.test(x.Type)));
  if(e&&ok(e.lv,25))h.ref[i]=e.lv;else{miss.push(n+' 재련');if(!same0)h.ref[i]=null}});
 const en=d.en.filter(x=>x[0]&&ok(x[1],4)&&ok(x[2],7)).slice(0,5);
 if(en.length)h.eng=[...en,...Array.from({length:5-en.length},()=>['',0,0])];else{miss.push('각인');if(!same0)h.eng=h.eng.map(()=>['',0,0])}
 if(d.gem.length)h.gem=d.gem;else{miss.push('보석');failed.push({Type:'보석',sample:d.gemRaw});if(!same0)h.gem=[]}
 const cp=+String(d.cp||'').replace(/,/g,'');if(cp>0)h.cp=cp;else miss.push('전투력');
 h.demo=0;store.set('last',name);
 const a=d.stats.map(x=>[].concat(x.Tooltip||[]).join(' ').replace(/<[^>]*>/g,'')).join(' ').match(/기본 공격력은\s*([\d,]+)/);
 if(a)S.e.atk=Math.max(1,+a[1].replace(/,/g,''));
 $('raw').hidden=!failed.length;
 return{at:c.at,miss,atk:!!a}}

// 보석·유물 각인서 시세. 실패해도 나머지 추천은 그대로 쓴다
async function loadExtra(force){
 const h=S.h,names=h.eng.filter(x=>x[0]&&x[1]<4).map(x=>x[0]).sort();
 const c=await cached('extra:'+names.join(),PRICE_TTL,force,async()=>{
  const o=(await call('/markets/options')).Categories||[],code=re=>(o.find(x=>re.test(x.CodeName||''))||o.flatMap(x=>x.Subs||[]).find(x=>re.test(x.CodeName||''))||{}).Code;
  const q=async(C,n,p=1)=>((await call('/markets/items',{Sort:'GRADE',CategoryCode:C,ItemName:n,PageNo:p,SortCondition:'DESC'}))||{}).Items||[];
  const per=x=>(x.CurrentMinPrice||x.RecentPrice||0)/(x.BundleCount||1),out={gem:{},book:{}};
  const G=code(/보석/),B=code(/각인/);
  if(G)for(const n of['광휘','성휘'])for(const p of[1,2]){const r=await q(G,n,p);
   for(const x of r){const L=+(x.Name.match(/(\d+)\s*레벨/)||[])[1],v=per(x);if(L&&v>0)out.gem[L]=Math.min(out.gem[L]||Infinity,v)}if(r.length<10)break}
  if(B)for(const n of names){const r=(await q(B,n)).filter(x=>x.Name.includes(n)),x=r.find(x=>/유물/.test(x.Grade+x.Name))||r[0];if(x&&per(x)>0)out.book[n]=per(x)}
  return out});
 h.m=c.data;return Object.keys(c.data.gem).length+Object.keys(c.data.book).length}
const KO={'holy relic':'성물',sigil:'인장',belt:'허리띠'};

async function loadPrice(force){
 const c=await cached('price',PRICE_TTL,force,async()=>{
  const find=async code=>{const r=await call('/markets/items',{Sort:'CURRENT_MIN_PRICE',CategoryCode:code,ItemName:'마력핵',PageNo:1,SortCondition:'ASC'});
   const g=n=>((r||{}).Items||[]).find(x=>x.Name===n);const a=g('장신구 마력핵'),b=g('보구 마력핵');
   return a&&b?[a,b].map(x=>({price:x.CurrentMinPrice||x.RecentPrice,n:x.BundleCount||1})):null};
  const old=store.get('cat');if(old){const r=await find(old);if(r)return r}
  const o=await call('/markets/options'),cats=(o.Categories||[]).map(x=>[x.Code,x.CodeName||''])
   .sort((x,y)=>/재료|강화|성장/.test(y[1])-/재료|강화|성장/.test(x[1])).slice(0,15);
  for(const[code]of cats){const r=await find(code);if(r){store.set('cat',code);return r}}
  throw Error('거래소에서 마력핵을 찾지 못했습니다. 가격은 직접 넣어 주세요.')});
 const[a,b]=c.data;
 if(a.n===b.n&&[1,10,100].includes(a.n))Object.assign(S.e,{pa:a.price,pb:b.price,bundle:a.n});
 else Object.assign(S.e,{pa:a.price/a.n,pb:b.price/b.n,bundle:1});
 return c}

const hm=t=>new Date(t).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'});
async function run(withChar,force){
 if(!key)return;const bs=[$('load'),$('price')];bs.forEach(b=>b.disabled=true);say('불러오는 중…');
 const out=[];let bad=false;
 try{if(withChar){const r=await loadChar(force);if(!r)return;
   out.push(`캐릭터를 불러왔습니다. (${hm(r.at)} 기준)`);
   if(r.miss.length){bad=true;out.push('못 읽어서 추천에서 뺀 항목: '+r.miss.join(', ')+'. 아래에서 직접 넣을 수 있습니다.')}
   if(!r.atk){bad=true;out.push('기본 공격력은 읽지 못했습니다.')}}}
 catch(e){bad=true;out.push(e.message)}
 try{const c=await loadPrice(force);out.push(`시세 ${hm(c.at)} 기준.`)}catch(e){bad=true;if(!out.includes(e.message))out.push(e.message)}
 try{if(!await loadExtra(force))out.push('보석과 각인서 시세는 찾지 못했습니다.')}catch(e){bad=true;if(!out.includes(e.message))out.push(e.message)}
 finally{bs.forEach(b=>b.disabled=false)}
 say(out.join(' '),bad);form();calc()}

function view(){$('keyform').hidden=!!key;$('charform').hidden=!key}
$('keyform').onsubmit=e=>{e.preventDefault();const v=$('key').value.trim().replace(/^bearer\s+/i,'').replace(/\s/g,'');
 if(!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(v))return say('키 형식이 아닙니다. 점(.)으로 나뉜 긴 문자열 전체를 붙여넣으세요.',true);
 key=v;$('key').value='';say(store.set('key',v)?'키를 저장했습니다. 캐릭터 이름을 넣고 불러오세요.':'브라우저가 저장을 막아 이 탭에서만 키를 씁니다.');view();$('char').focus()};
$('charform').onsubmit=e=>{e.preventDefault();run(true,true)};
$('price').onclick=()=>run(false,true);
$('forget').onclick=()=>{key='';store.del('key');view();say('키를 삭제했습니다.')};
$('raw').onclick=async()=>{try{await navigator.clipboard.writeText(JSON.stringify(failed,null,1));say('복사했습니다. API 키는 들어 있지 않습니다.')}catch{say('복사하지 못했습니다.',true)}};

const saved=store.get('state');S=saved&&saved.v===1?saved:sample();S.h={...demo(),...S.h};
// 예전 기본값(1)으로 저장된 스킬 위력 가치를 한 번만 2부 분석값으로 올린다
if(!S.coef){if(S.e.w0===1)S.e.w0=1.21;S.coef=2}
$('char').value=store.get('last')||'';view();form();calc();
if(key&&$('char').value)run(true,false);
}
