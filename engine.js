const WALKCAT = {
 theater:{label:"劇場・映画館・演芸場・観覧場・公会堂・集会場等", other:60, seat:30, up:27, down:36},
 dept:{label:"百貨店・展示場等/共同住宅・ホテル等(病院・診療所・児福等を除く)", other:60, seat:null, up:27, down:36},
 office:{label:"学校(幼保連携型認定こども園を除く)・事務所等", other:78, seat:null, up:35, down:47}
};
const ALPHA_M = {funen:{v:0.0035,label:"不燃材料"},junfunen:{v:0.014,label:"準不燃材料(令128条の5第1項2号)"},nannen:{v:0.056,label:"難燃材料(同項1号)"},wood:{v:0.35,label:"木材等"}};
/* 用途プリセット: p=在館者密度[人/m²], ql=積載可燃物発熱量[MJ/m²], cat=歩行速度区分, sleep=就寝用途(階避難開始+5分) */
const USES = {
 office:      {label:"事務室等",              p:0.125, ql:560,  cat:"office"},
 meeting:     {label:"会議室等",              p:0.125, ql:160,  cat:"office"},
 classroom:   {label:"教室",                  p:0.7,   ql:400,  cat:"office"},
 dwelling:    {label:"住宅の居室",            p:0.06,  ql:720,  cat:"dept", sleep:true},
 hotelBed:    {label:"寝室(ホテル等・住宅以外)",p:0.16, ql:240,  cat:"dept", sleep:true},
 shop:        {label:"物販売場",              p:0.5,   ql:480,  cat:"dept"},
 shopBook:    {label:"物販売場(家具・書籍等)", p:0.5,   ql:960,  cat:"dept"},
 shopAisle:   {label:"売場附属通路",          p:0.25,  ql:480,  cat:"dept"},
 dining:      {label:"飲食室",                p:0.7,   ql:480,  cat:"dept"},
 diningSimple:{label:"飲食室(簡易な食堂)",     p:0.7,   ql:240,  cat:"dept"},
 theaterFix:  {label:"劇場等客席(固定席)",     p:null,  ql:400,  cat:"theater", pNote:"座席数÷床面積"},
 theaterFree: {label:"劇場等客席(その他)",     p:1.5,   ql:480,  cat:"theater"},
 stage:       {label:"舞台部分",              p:0,     ql:240,  cat:"theater"},
 exhibit:     {label:"展示室(博物館・美術館等)",p:0.5,  ql:240,  cat:"dept"},
 gym:         {label:"体育館アリーナ等",       p:0,     ql:80,   cat:"office"},
 lobbyShop:   {label:"玄関ホール・ロビー(劇場・物販系)",p:0, ql:160, cat:"dept"},
 lobby:       {label:"玄関ホール・ロビー(その他)",p:0,  ql:80,   cat:"dept"},
 corridor:    {label:"廊下・通路",            p:0,     ql:32,   cat:"office"},
 garage:      {label:"自動車車庫(車室等)",     p:0,     ql:240,  cat:"office"},
 carway:      {label:"車路等",                p:0,     ql:32,   cat:"office"},
 machine:     {label:"機械室(昇降機等建築設備)",p:0,    ql:160,  cat:"office"},
 roof:        {label:"屋上広場・バルコニー",   p:0,     ql:80,   cat:"dept"},
 warehouse:   {label:"倉庫等(物品保管)",       p:0.06,  ql:2000, cat:"office", pNote:"密度は告示表に規定なし(要設定)"}
};
const KIND = {room:"居室",corridor:"廊下・通路等(非居室)",lobby:"付室・バルコニー"};
const AN = {room:0.3, corridor:0.3, lobby:0.2}; // 必要滞留面積(階段室0.25は階段側で使用)
const DOOR = {
 d2:{label:"令112条19項2号(常閉/煙連動+遮煙 防火設備)", short:"遮煙2号", joji:true,  cls:"c2"},
 d1j:{label:"令112条19項1号(常閉/煙連動 防火設備)",     short:"常閉1号", joji:true,  cls:"c1"},
 d1:{label:"令112条19項1号(熱感連動等 防火設備)",       short:"熱感1号", joji:false, cls:"c1", hidden:true}, /* 選択肢から非表示(既存データ互換のため定義は残す) */
 none:{label:"防火設備なし・その他",                    short:"その他",  joji:false, cls:"other"}
};
/* =========================================================
   計算エンジン(純関数群) ENGINE_START
   ========================================================= */
function alphaF(ql){ return ql<=170 ? 0.0125 : 2.6e-6*Math.pow(ql,5/3); }
/* 階避難の判定表示(煙の経路なし・除外時歩行距離未入力は判定不能のNG) */
function pfOp(pf){ return pf.ok?"≦":(pf.noPath||pf.altMissing)?"／":"＞"; }
function pfRes(pf){ return pf.ok?"OK":pf.noPath?"NG(判定不能: 煙の経路なし)":pf.altMissing?"NG(判定不能: 除外時の歩行距離が未入力)":"NG"; }
function ceil2(x){ return Math.ceil(x*100-1e-9)/100; }
function floor2(x){ return Math.floor(x*100+1e-9)/100; }
function fmt(x,d=2){ x=+x; return (isFinite(x)? x.toFixed(d) : "∞"); }
function vsFire(af,am,A,Hlow,Hroom,Hlim){
 return 9*Math.pow((af+am)*A,1/3)*(Math.pow(Hlow,5/3)+Math.pow(Math.max(Hlow-Hroom+Hlim,0),5/3));
}
function tsCalc(A,Hroom,Hlim,Vs,Ve){
 return A*(Hroom-Hlim)/Math.max(Vs-Ve,0.01);
}
/* --- 有効排煙量 Ve(告示第二号/第四号) --- */
function calcVe(room,Hlim){
 const sm=room.smoke||{type:"none"};
 const res={ve:0,E:0,Astar:0,notes:[],type:sm.type};
 if(sm.type==="none"){res.notes.push("排煙設備なし → Ve=0");return res;}
 const ops=(sm.openings||[]).map(o=>{
   const hb0=+o.hb||0, ht=+o.ht||0, w=+o.w||0;
   const hb=Math.max(hb0,Hlim);
   const grp=String(o.grp??"").trim()||"(共通)"; // 同時開放・相互30m以内のグループ(解説3.6(5)・図3.6-19〜21)
   if(w<=0||ht<hb0) return null;
   if(ht>hb) return {As:w*(ht-hb), hs:ht-hb, Hc:(ht+hb)/2, ht:ht, cap:+o.cap||0, grp};
   // 機械排煙のEはAs・hsを用いない(E=Σmin{w,3.9(Hc−Hlim)w^2/3})ため、
   // 天井面設置等で上端≒下端の排煙口も上端がHlim以上なら有効開口部として扱う(Hc=上端)
   if(sm.type==="mech" && ht>=Hlim) return {As:0, hs:0, Hc:ht, ht:ht, cap:+o.cap||0, grp};
   return null;
 }).filter(Boolean);
 if(!ops.length){res.notes.push("限界煙層高さ("+fmt(Hlim)+"m)以上の有効開口部なし → Ve=0");return res;}
 const zoned=!!sm.zoned;
 if(!zoned && room.area>1500){res.notes.push("床面積1500m²超で防煙区画なし → 告示の算定対象外のためVe=0(安全側)");return res;}
 if(zoned && (+sm.tarekabeH||0)<Hlim){res.notes.push("防煙垂れ壁下端("+fmt(+sm.tarekabeH||0)+"m)＜限界煙層高さ("+fmt(Hlim)+"m) → 防煙区画不成立、Ve=0(安全側)");return res;}
 const sumAs=ops.reduce((s,o)=>s+o.As,0);
 // 同時開放グループ: 各有効開口部の排煙量は、同時に開放され30m以内にある有効開口部(同じグループ)の排煙量の合計。
 // 区画の排煙量 E = その最小値(グループごとの合計の最小値)
 const groups={}; ops.forEach(o=>{(groups[o.grp]=groups[o.grp]||[]).push(o);});
 const gNames=Object.keys(groups);
 let E=0;
 if(sm.type==="natural"){
   const Aa=+sm.Aa||0;
   const eOf=(o,As2)=>Math.max(19*o.As*Math.sqrt(o.hs), Aa>0? 76*o.As*Math.sqrt(Math.max(o.Hc-Hlim,0))/Math.sqrt(1+Math.pow(As2/Aa,2)) : 0);
   E=Math.min(...gNames.map(g=>{const As2=groups[g].reduce((s,o)=>s+o.As,0);return groups[g].reduce((s,o)=>s+eOf(o,As2),0);}));
   if(Aa<=0) res.notes.push("給気口なし → 給気口の項(76As√(Hc−Hlim)/√(1+(A's/Aa)²))を0とし、19As√hs で算定(解説p.102)");
   res.natWithInlet = Aa>0;
 }else if(sm.type==="mech"){
   const eOf=o=>Math.min(o.cap, 3.9*Math.max(o.Hc-Hlim,0)*Math.pow(Math.max(o.cap,0),2/3));
   E=Math.min(...gNames.map(g=>groups[g].reduce((s,o)=>s+eOf(o),0)));
 }else if(sm.type==="special"){
   E=Math.min(...gNames.map(g=>Math.min(+sm.s||0, 550*groups[g].reduce((s,o)=>s+o.As,0))));
 }
 if(gNames.length>1) res.notes.push("同時開放グループ別に排煙量を合計し最小値を採用("+gNames.join("・")+")");
 // 有効開口部上端の平均高さ: 自然・特殊=開口面積As、機械=排煙機能力wによる加重平均(式3.6-12・3.6-13)
 const wgt=o=>sm.type==="mech"? Math.max(o.cap,0) : o.As;
 const sw=ops.reduce((s,o)=>s+wgt(o),0);
 const Hst= sw>0? ops.reduce((s,o)=>s+wgt(o)*o.ht,0)/sw : ops.reduce((s,o)=>s+o.ht,0)/ops.length;
 const Htop=+room.Htop||+room.Hroom;
 if(Htop-Hlim<=0){res.notes.push("Htop≦Hlimのため算定不可 → Ve=0");return res;}
 let Astar;
 if(zoned){
   const Hw=+sm.tarekabeH||0, Asc=+sm.Asc||room.area;
   const base=0.4*(Hst-Hlim)/(Htop-Hlim);
   Astar = (Hst<Hw)? base : base+0.6*(1-Asc/room.area)*Math.pow((Hst-Hw)/(Hst-Hlim),2);
   res.notes.push("防煙区画(最不利区画)の値により算定(Ve=min(A*E))");
 }else{
   Astar=0.4*(Hst-Hlim)/(Htop-Hlim);
 }
 res.E=E; res.Astar=Astar; res.Hst=Hst;
 res.ve=Math.max(Astar*E,0);
 if(gNames.length===1) res.notes.push("全有効開口部が同時開放(相互距離30m以内)として算定");
 return res;
}
/* --- グラフ補助 --- */
function roomById(model,id){ return model.rooms.find(r=>r.id===id); }
/* 避難時不使用の建具(防火シャッター等)は避難経路として算入しない。
   ただし開口部としては存在するため、煙(Aop・限界煙層高さ・煙の伝播経路)には算入する。 */
function usableForEvac(e){ return !e.noEvac; }
function qualifiesStairExit(model,e){
 if(e.noEvac) return false;
 return e.to.type==="stair" || (model.isEscape && e.to.type==="ground");
}
function hasEgress(model,r){ // 室自体が直通階段/地上への出口を持つか
 return (r.exits||[]).some(e=>!e.noEvac&&(e.to.type==="ground"||e.to.type==="stair"));
}
function neighbors(model,rid){ /* 煙の伝播経路: 避難時不使用の建具も開口部として算入 */
 const set=new Set();
 model.rooms.forEach(r=>{
   (r.exits||[]).forEach(e=>{
     if(r.id===rid && e.to.type==="room") set.add(e.to.ref);
     if(e.to.type==="room" && e.to.ref===rid) set.add(r.id);
   });
 });
 return [...set];
}
/* startIdの室が、指定した室・直通階段・出口を使わずに直通階段/地上へ達せるか
   av = {rooms:Set(室id), stairs:Set(階段id), exits:Set("室id/出口id")} */
function canEgressAvoidingSet(model,startId,av){
 const aR=av.rooms||new Set(), aS=av.stairs||new Set(), aX=av.exits||new Set();
 const seen=new Set([startId]);
 const stack=[startId];
 while(stack.length){
   const cur=stack.pop();
   const r=roomById(model,cur);
   if(!r) continue;
   for(const e of (r.exits||[])){
     if(aX.has(cur+"/"+e.id)) continue;
     if(e.noEvac) continue; // 避難時不使用の建具は避難経路にならない
     if(e.to.type==="ground") return true;
     if(e.to.type==="stair"){ if(!aS.has(e.to.ref)) return true; continue; }
     if(e.to.type==="room"){
       const nid=e.to.ref;
       if(aR.has(nid)||seen.has(nid)) continue;
       seen.add(nid); stack.push(nid);
     }
   }
   // 逆向き接続(他室からcurへの出口)も通行可能とみなす
   for(const o of model.rooms){
     if(seen.has(o.id)||aR.has(o.id)) continue;
     if((o.exits||[]).some(e=>!e.noEvac&&!aX.has(o.id+"/"+e.id)&&e.to.type==="room"&&e.to.ref===cur)){ seen.add(o.id); stack.push(o.id); }
   }
 }
 return false;
}
function canEgressAvoiding(model,startId,avoidRoomId,avoidExitKey){
 return canEgressAvoidingSet(model,startId,{rooms:new Set(avoidRoomId?[avoidRoomId]:[]),exits:new Set(avoidExitKey?[avoidExitKey]:[])});
}
function captiveRoomsVia(model,Fid){ // Fを通らなければ避難できない室(当該階)
 return model.rooms.filter(r=>r.id!==Fid && !canEgressAvoiding(model,r.id,Fid,null)).map(r=>r.id);
}
/* 当該出口を通らなければ避難できない室。exclKey: 火災室の除外出口(質疑21: 除外出口は使えないものとしてAloadを求める) */
function captiveRoomsViaExit(model,holderId,exitId,exclKey){
 const keys=[holderId+"/"+exitId]; if(exclKey) keys.push(exclKey);
 return model.rooms.filter(r=>!canEgressAvoidingSet(model,r.id,{exits:new Set(keys)})).map(r=>r.id);
}
/* --- 居室出口の有効流動係数(告示第一号ハ・表3.5-2) ---
   ・当該居室が地上への出口を有する → 全出口90(質疑30)
   ・当該居室避難経路等の部分 = 当該居室の出口が面する室(廊下・連絡する居室等)及び直通階段の階段室(an=0.25)
   ・Σ(Aco/an)・ΣpAload は当該居室の避難経路等の部分すべてについて合計(計算例2)
   ・Aload = 当該居室 ＋ 避難経路等の部分 ＋ それらを通らなければ避難できない室(図3.5-10)
   ・Bneck = min(当該出口の幅, 当該出口の通ずる避難経路等の部分の出口(直通階段に通ずるもの)の幅)
   ・Bload = Aload内の室から当該避難経路等の部分に面する出口の幅の合計(当該居室の出口を含む/質疑35・図3.5-11) */
function roomRouteInfo(model,room){
 const ex=(room.exits||[]).filter(x=>!x.noEvac);
 if(ex.some(x=>x.to.type==="ground"&&x.width>=0.6)) return {hasGround:true};
 const rRooms=new Set(), rStairs=new Set();
 ex.forEach(x=>{ if(x.to.type==="room"&&roomById(model,x.to.ref)) rRooms.add(x.to.ref); if(x.to.type==="stair") rStairs.add(x.to.ref); });
 let cap=0; const capItems=[];
 rRooms.forEach(id=>{const F=roomById(model,id);const an=AN[F.kind]||0.3;cap+=F.area/an;capItems.push(F.name+" "+fmt(F.area)+"/"+an);});
 rStairs.forEach(id=>{const st=(model.stairs||[]).find(s=>s.id===id)||{};cap+=(+st.ast||0)/0.25;capItems.push((st.name||"階段")+" "+fmt(+st.ast||0)+"/0.25");});
 const av={rooms:new Set([...rRooms,room.id]),stairs:rStairs};
 const loadIds=new Set([room.id,...rRooms]);
 model.rooms.forEach(r=>{ if(!loadIds.has(r.id)&&!canEgressAvoidingSet(model,r.id,av)) loadIds.add(r.id); });
 const load=[...loadIds].reduce((s,id)=>s+roomLoad(model,roomById(model,id)),0);
 return {hasGround:false,rRooms,rStairs,cap,capItems,loadIds,load};
}
function neffRoomExit(model,room,e,ri){
 if(e.width<0.6) return {Neff:0,reason:"出口幅60cm未満 → Neff=0"};
 ri=ri||roomRouteInfo(model,room);
 if(ri.hasGround) return {Neff:90,reason:"当該居室が地上への出口を有する → 全出口 Neff=90(表3.5-2・質疑30)"};
 let X=null, st=null;
 if(e.to.type==="room"){ X=roomById(model,e.to.ref); if(!X) return {Neff:90,reason:"接続先未設定(90と仮定)",warn:true}; }
 else if(e.to.type==="stair"){ st=(model.stairs||[]).find(s=>s.id===e.to.ref); if(!st) return {Neff:90,reason:"接続先の階段が未設定(90と仮定)",warn:true}; }
 const cap=ri.cap, load=ri.load;
 const capTxt="Σ(Aco/an)="+fmt(cap,1)+"人["+ri.capItems.join(" ＋ ")+"]";
 if(cap>=load) return {Neff:90,reason:capTxt+" ≧ ΣpAload="+fmt(load,1)+"人 → 90",cap,load};
 let neckW=[], Bload=0;
 if(X){
   const xe=(X.exits||[]).filter(x=>!x.noEvac);
   const toSt=xe.filter(x=>x.to.type==="stair"||x.to.type==="ground");
   neckW=(toSt.length?toSt:xe.filter(x=>x.to.type==="room"&&x.to.ref!==room.id)).map(x=>x.width);
   ri.loadIds.forEach(id=>{ if(id===X.id)return; const r=roomById(model,id);(r.exits||[]).forEach(x=>{if(!x.noEvac&&x.to.type==="room"&&x.to.ref===X.id)Bload+=x.width;}); });
 }else{
   neckW=[+st.width||Infinity, +st.groundW||Infinity];
   ri.loadIds.forEach(id=>{ const r=roomById(model,id);(r.exits||[]).forEach(x=>{if(!x.noEvac&&x.to.type==="stair"&&x.to.ref===st.id)Bload+=x.width;}); });
 }
 const Bneck=Math.min(e.width,...neckW);
 if(Bload<e.width)Bload=e.width;
 const n1=80*Bneck*cap/(e.width*load), n2=80*Bneck/Bload;
 const Neff=Math.max(n1,n2);
 return {Neff,reason:`${capTxt} ＜ ΣpAload=${fmt(load,1)}人 → max(80×${fmt(Bneck)}×${fmt(cap,1)}/(${fmt(e.width)}×${fmt(load,1)}), 80×${fmt(Bneck)}/${fmt(Bload)}) = max(${fmt(n1,1)}, ${fmt(n2,1)})(経路部分: ${X?esc(X.name):esc(st.name||"階段")})`,cap,load,Bneck,Bload};
}
function hasEgressToGround(r){ return (r.exits||[]).some(e=>!e.noEvac&&e.to.type==="ground"); }
/* --- 付属する居室(当該居室を通らなければ避難できない部分/告示第一号「当該居室等」) ---
   mode="ref"   : 既に室カードとして入力済みの室を参照(階の合計には元々含まれるので再加算しない)
   mode="manual": 室カードを作らない小部屋を直接入力(階の合計にも加算する)           */
function annexParts(model,room){
 const a=room.annex;
 if(!a||!a.has) return [];
 return (a.items||[]).map(it=>{
  if(it.mode==="ref"){
   const r=roomById(model,it.ref);
   if(!r||r.id===room.id) return null;
   return {name:r.name,area:+r.area||0,p:+r.p||0,fromRoom:true,ref:r.id};
  }
  return {name:it.name||"(名称未設定)",area:+it.area||0,p:+it.p||0,fromRoom:false};
 }).filter(Boolean);
}
function manualParts(model,room){ return annexParts(model,room).filter(x=>!x.fromRoom); }
/* 室の在館者数 pAarea(手入力の付属居室を含む。参照式は当該室自体が別途計上されるため含めない) */
function roomLoad(model,r){
 if(!r) return 0;
 return (+r.p||0)*r.area + manualParts(model,r).reduce((s,x)=>s+x.p*x.area,0);
}
/* --- 居室避難(告示第一号・第二号) --- */
function calcRoomEvac(model,room){
 const warns=[];
 const parts=annexParts(model,room);
 const sumA=room.area+parts.reduce((s,x)=>s+x.area,0); // ΣAarea = 当該居室等の各部分の床面積
 const tstart=Math.sqrt(sumA)/30;
 const v=+room.walkV||60;
 const ttravel=(+room.lRoomExit||0)/v;
 const af=alphaF(+room.ql||0), am=(ALPHA_M[room.interior]||ALPHA_M.funen).v;
 const treach=tstart+ttravel;
 const thr=0.14/Math.sqrt(af+am);
 const allExits=(room.exits||[]).slice();
 const exits=allExits.filter(usableForEvac); // 避難時不使用の建具は出口通過時間の算定から除外
 const skipped=allExits.length-exits.length;
 if(skipped) warns.push("避難時不使用の建具"+skipped+"箇所を出口から除外しました(煙の算定には算入)");
 if(!exits.length) warns.push("出口が未入力です");
 const maxW=exits.length?Math.max(...exits.map(e=>e.width)):0;
 let widestDone=false, denom=0;
 const rinfo=roomRouteInfo(model,room);
 const exDet=exits.map(e=>{
   const isW=(!widestDone && e.width===maxW); if(isW)widestDone=true;
   let Beff=e.width, note="";
   if(isW){
     if(treach<=thr){Beff=e.width;note="treach≦0.14/√(αf+αm) → Beff=B";}
     else{Beff=Math.max(e.width-7.2*Math.sqrt(af+am)*treach+1,0);note="treach＞0.14/√(αf+αm) → Beff=max(B−7.2√(αf+αm)·treach+1, 0)";}
   }
   const nf=neffRoomExit(model,room,e,rinfo);
   if(nf.warn)warns.push(nf.reason);
   denom+=nf.Neff*Beff;
   return {e,isW,Beff,note,...nf};
 });
 const P=(+room.p||0)*room.area+parts.reduce((s,x)=>s+x.p*x.area,0); // ΣpAarea(当該居室等)
 const tqueue=denom>0? P/denom : (P>0?Infinity:0);
 if(denom<=0&&P>0)warns.push("有効な出口がありません(ΣNeff·Beff=0)");
 const tesc=tstart+ttravel+tqueue;
 // 煙降下(第二号) Hlim=1.8固定
 const Hroom=+room.Hroom, Hlow=+room.Hlow||Hroom;
 const Vs=vsFire(af,am,room.area,Hlow,Hroom,1.8);
 const veR=calcVe(room,1.8);
 const ts=tsCalc(room.area,Hroom,1.8,Vs,veR.ve);
 if(Hroom<=1.8)warns.push("平均天井高さが1.8m以下です(検証不成立)");
 // 丸め規約(BCJ計算書方式): 避難時間は成分ごとに小数第2位切上げの和、煙降下時間は切捨て
 const tescR=ceil2(tstart)+ceil2(ttravel)+ceil2(tqueue);
 const tsR=floor2(ts);
 const ok = tescR<=tsR;
 return {room,parts,sumA,tstart,ttravel,tqueue,tesc,tescR,tsR,af,am,treach,thr,exDet,P,denom,Vs,veR,ts,ok,warns};
}
/* --- 限界煙層高さ Hlim(告示第四号) ---
   nextRoomId: 経路上の次室(火災室・中間室は次室への開口部の防火設備で判定/BCJ計算例準拠)
   nextRoomId=null: 当該室が直通階段(避難階は地上)に面する開口部を有する場合 1.8 */
function hlimOf(model,room,nextRoomId){
 const facing=(room.exits||[]).some(e=>e.to.type==="stair"||(model.isEscape&&e.to.type==="ground"));
 if(nextRoomId==null && facing) return {v:1.8,how:"直通階段(避難階は地上)に面する開口部を有する室 → 1.8m"};
 // 次室への開口部(双方向)で判定
 let conns=[];
 if(nextRoomId!=null){
   (room.exits||[]).forEach(e=>{if(e.to.type==="room"&&e.to.ref===nextRoomId)conns.push(e);});
   const nx=roomById(model,nextRoomId);
   (nx?.exits||[]).forEach(e=>{if(e.to.type==="room"&&e.to.ref===room.id)conns.push(e);});
 }else{
   conns=(room.exits||[]).slice();
 }
 if(!conns.length) return {v:Math.max(+room.Hroom-0.01,0.01),how:"開口部情報なし(天井高さ相当・要確認)",warn:true};
 // 開口部ごとに限界煙層高さを求め、最大のものを採用(解説3.10(2)3)・質疑40・41)
 //  常閉/煙感連動の防火設備: 床面から開口部中心までの高さ((下端+上端)/2。扉は下端0→上端の1/2)
 //  その他の構造: 床面から開口部上端までの高さ
 let best=null;
 conns.forEach(e=>{
  const top=+e.topH||2.0, bot=Math.min(+e.botH||0,top), joji=(DOOR[e.door]||DOOR.none).joji;
  const v=joji? (top+bot)/2 : top;
  if(!best||v>best.v) best={v,joji,top,bot};
 });
 const mixed=new Set(conns.map(e=>!!(DOOR[e.door]||DOOR.none).joji)).size>1;
 const how=best.joji
  ? "常閉/煙連動の防火設備 → 開口部中心高さ"+(best.bot>0?"(("+fmt(best.bot)+"+"+fmt(best.top)+")/2)":"(上端"+fmt(best.top)+"mの1/2)")
  : "その他の構造 → 開口部上端("+fmt(best.top)+"m)";
 return {v:best.v,how:how+(conns.length>1?"(開口部"+conns.length+"箇所の最大"+(mixed?"・仕様混在":"")+")":"")};
}
/* 1号・2号防火設備は「準耐火構造の壁又は不燃材料で覆われた壁」に取り付けるものとして扱う(表3.10-2の0.2Aop・2Aopの適用条件)。
   壁の条件を満たさない場合は建具を「防火設備なし・その他」とする(煙等発生量はその他の場合・Hlimは開口上端で安全側) */
const WALL_NOTE="準耐火構造の壁又は不燃材料で覆われた壁に取り付け";
function wallNoteHTML(){
 return `<div style="margin-top:3px;font-size:11px;color:var(--mut,#556)" title="表3.10-2: 0.2Aop・2Aopは準耐火構造の壁又は不燃材料で覆われた壁の開口部に限ります。壁がこの条件を満たさない場合は「防火設備なし・その他」を選択してください">※${WALL_NOTE}</div>`;
}
function smokeCls(e){ return (DOOR[e.door]||DOOR.none).cls; }
function opArea(e){ return (+e.rawW||+e.width)*Math.max((+e.topH||2.0)-(+e.botH||0),0); }
function connBetween(model,aId,bId){
 // 同一の建具が両室に入力されている場合の二重計上を避けるため、Aopは方向別合計の大きい方を採用
 const a=roomById(model,aId), b=roomById(model,bId);
 const ab=(a?.exits||[]).filter(e=>e.to.type==="room"&&e.to.ref===bId);
 const ba=(b?.exits||[]).filter(e=>e.to.type==="room"&&e.to.ref===aId);
 const sum=list=>list.reduce((s,e)=>s+opArea(e),0);
 const list=ab.concat(ba);
 const pick=sum(ab)>=sum(ba)?ab:ba; // Aopの算定に用いた側の開口部リスト(開口部ごとのVs算定用)
 return {list, pick, Aop:sum(pick)};
}
/* --- 階避難(告示第三号・第四号) --- */
function calcFloor(model){
 const rooms=model.rooms;
 // 室カードを作らない付属居室(手入力)は階の床面積・在館者にも算入する
 const annexManual=[];
 rooms.forEach(r=>manualParts(model,r).forEach(x=>annexManual.push({...x,owner:r})));
 const annexA=annexManual.reduce((s,x)=>s+x.area,0);
 const annexPA=annexManual.reduce((s,x)=>s+x.p*x.area,0);
 // 階避難開始時間のΣAarea(floor): 火災の発生のおそれの少ない室で、廊下・便所等の避難者が存在し得る部分以外のものは除外可(質疑24)
 const areaExcl=rooms.filter(r=>r.fireExempt&&r.excludeFloorArea);
 const sumA=rooms.reduce((s,r)=>s+((r.fireExempt&&r.excludeFloorArea)?0:r.area),0)+annexA;
 const sumAall=rooms.reduce((s,r)=>s+r.area,0)+annexA;
 const sleeping=rooms.some(r=>USES[r.useKey]?.sleep);
 const tstart=Math.sqrt(sumA)/30+(sleeping?5:3);
 const sumPA=rooms.reduce((s,r)=>s+(+r.p||0)*r.area,0)+annexPA;
 // 直通階段への出口一覧
 const stExits=[];
 rooms.forEach(r=>(r.exits||[]).forEach(e=>{ if(qualifiesStairExit(model,e)) stExits.push({room:r,e}); }));
 const perFire=rooms.filter(r=>!r.fireExempt).map(fire=>{
   const warns=[];
   // 火災室の直通階段への出口のうち幅最大の1を除外
   const fireSt=stExits.filter(x=>x.room.id===fire.id);
   let excluded=null;
   if(fireSt.length){
     excluded=fireSt.reduce((a,b)=>(b.e.width>a.e.width?b:a));
   }
   const avail=stExits.filter(x=>x!==excluded);
   if(!avail.length){warns.push("使用可能な直通階段への出口がありません");}
   // 歩行時間
   let ttravel=0, tRoomGov=null, govL=0, govV=60, altMissing=false;
   rooms.forEach(r=>{
     let l=+r.lStair||0;
     // 火災室の最大幅出口を除外した場合は、除外後に使用できる出口までの歩行距離(解説書3.8)。空欄は流用しない
     if(r.id===fire.id && excluded){ if(r.lStairAlt!=null && String(r.lStairAlt).trim()!=="") l=+r.lStairAlt; else altMissing=true; }
     const t=l/(+r.walkV||60);
     if(t>ttravel){ttravel=t;tRoomGov=r;govL=l;govV=(+r.walkV||60);}
   });
   // 出口通過時間
   let denom=0;
   const stDet=avail.map(x=>{
     const nf=neffStair(model,x,avail,excluded);
     denom+=nf.Neff*x.e.width;
     return {...x,...nf};
   });
   const tqueue=denom>0? sumPA/denom : (sumPA>0?Infinity:0);
   const tesc=tstart+ttravel+tqueue;
   const tescR=ceil2(tstart)+ceil2(ttravel)+ceil2(tqueue);
   // 煙降下経路
   const paths=findPaths(model,fire);
   const pathDet=paths.map(p=>pathSmoke(model,fire,p));
   let tsmoke=Infinity, govPath=null;
   pathDet.forEach(pd=>{if(pd.sumR<tsmoke){tsmoke=pd.sumR;govPath=pd;}});
   if(!pathDet.length){warns.push("火災室から直通階段への出口を有する他の室への煙の経路がありません(階煙降下時間を算定できないため判定不能・NG扱い。室の接続・出口を確認。単室構成等は個別に判断)");}
   if(altMissing){warns.push("直通階段への出口を有する火災室ですが「最大幅出口除外時」の歩行距離が未入力です(判定不能・NG扱い。除外後に使用できる出口までの距離を入力。同じ値なら同じ値を入力)");}
   // 煙の経路がない・除外時の歩行距離が未入力 → OKにしない
   const ok = pathDet.length>0 && !altMissing && (tescR<=tsmoke);
   return {fire,excluded,avail,stDet,tstart,ttravel,tRoomGov,govL,govV,tqueue,tesc,tescR,sumPA,denom,pathDet,tsmoke,govPath,ok,warns,sleeping,sumA,altMissing,noPath:!pathDet.length};
 });
 return {perFire,sumA,sumAall,areaExcl,sumPA,sleeping,tstart,annexManual,annexA,annexPA, ok:perFire.every(p=>p.ok)};
}
function neffStair(model,x,avail,excluded){
 const e=x.e;
 if(e.width<0.6) return {Neff:0,reason:"幅60cm未満 → 0"};
 if(e.to.type==="ground") return {Neff:90,reason:"地上へ直通 → 90"};
 const st=(model.stairs||[]).find(s=>s.id===e.to.ref)||{};
 const Ast=+st.ast||0;
 const capIds=captiveRoomsViaExit(model,x.room.id,e.id,excluded?excluded.room.id+"/"+excluded.e.id:null);
 let load=capIds.reduce((s,id)=>s+roomLoad(model,roomById(model,id)),0);
 if(st.aloadOverride!=null&&st.aloadOverride!=="") load=+st.aloadOverride;
 if(Ast>=0.25*load) return {Neff:90,reason:"ΣAst="+fmt(Ast,1)+" ≧ 0.25ΣpAload="+fmt(0.25*load,1)+" → 90",Ast,load};
 const Bneck=Math.min(e.width, +st.width||e.width, +st.groundW||e.width);
 const Neff=(load>0)? 320*Bneck*Ast/(e.width*load) : 90;
 return {Neff,reason:"階段室に滞留: Neff=320·Bneck·ΣAst/(Bst·ΣpAload)",Ast,load,Bneck};
}
function findPaths(model,fire){
 // 火災室から「直通階段への出口を有する室(火災室以外)」への単純経路
 const dests=new Set(model.rooms.filter(r=>r.id!==fire.id && (r.exits||[]).some(e=>qualifiesStairExit(model,e))).map(r=>r.id));
 const paths=[]; const LIMIT=200;
 // 火災室のみの経路は検討しない(告示第四号: 対象は当該階の各居室(当該火災室を除く)。
 //  解説書5.6計算例でも地上に面する火災室について火災室単独の経路は算定していない)
 (function dfs(cur,visited,path){
   if(paths.length>=LIMIT)return;
   if(dests.has(cur)&&path.length>1){paths.push(path.slice());/* 続けて先も探索(より短い合計があり得るがtsは加算のみ→打切り) */return;}
   for(const nb of neighbors(model,cur)){
     if(visited.has(nb))continue;
     visited.add(nb);path.push(nb);
     dfs(nb,visited,path);
     path.pop();visited.delete(nb);
   }
 })(fire.id,new Set([fire.id]),[fire.id]);
 return paths;
}
function pathSmoke(model,fire,pathIds){
 const af=alphaF(+fire.ql||0), am=(ALPHA_M[fire.interior]||ALPHA_M.funen).v;
 const rows=[]; let sum=0;
 // 火災室(限界煙層高さは経路の次室への開口部で判定 — BCJ計算例準拠)
 const nextId=pathIds[1];
 const hl=hlimOf(model,fire,nextId);
 const Hroom=+fire.Hroom, Hlow=+fire.Hlow||Hroom;
 const Vs0=vsFire(af,am,fire.area,Hlow,Hroom,hl.v);
 const veF=calcVe(fire,hl.v);
 // Ve(floor),f: 自然排煙関係規定の排煙設備で、かつ床面1.8m以下に連動開放/常時開放の給気口がある場合のみ(表3.10-2注)
 const veFnat=(fire.smoke&&fire.smoke.type==="natural"&&veF.natWithInlet)? veF.ve : 0;
 const ts0=tsCalc(fire.area,Hroom,hl.v,Vs0,veF.ve);
 rows.push({room:fire,fireRoom:true,Hlim:hl,Vs:Vs0,ve:veF,ts:ts0,cls:null});
 sum+=ts0;
 let prevVs=null;
 for(let i=1;i<pathIds.length;i++){
   const cur=roomById(model,pathIds[i]);
   const prev=roomById(model,pathIds[i-1]);
   const cb=connBetween(model,prev.id,cur.id);
   const conns=cb.list;
   const Aop=cb.Aop;
   // 区画の等級: 一つでもother→other / それ以外は開口部ごとに0.2Aop(2号)・2Aop(1号)を算定し合計(解説3.10(3)3)計算例)
   let cls="c2";
   for(const e of conns){
     const c=smokeCls(e);
     if(c==="other"){cls="other";break;}
     if(c==="c1")cls="c1";
   }
   if(!conns.length)cls="other";
   const isMix=cls!=="other" && new Set(cb.pick.map(e=>smokeCls(e))).size>1;
   const isLast=(i===pathIds.length-1);
   const hlc= (cur.exits||[]).some(e=>e.to.type==="stair"||(model.isEscape&&e.to.type==="ground"))
     ? {v:1.8,how:"直通階段(避難階は地上)に面する開口部を有する室 → 1.8m"}
     : hlimOf(model,cur,(i+1<pathIds.length)?pathIds[i+1]:null);
   let Vs, vsHow;
   if(isMix){
     const a2=cb.pick.filter(e=>smokeCls(e)==="c2").reduce((s,e)=>s+opArea(e),0);
     const a1=cb.pick.filter(e=>smokeCls(e)==="c1").reduce((s,e)=>s+opArea(e),0);
     Vs=0.2*a2+2*a1; vsHow="準耐火壁+防火設備(1号・2号混在) → Vs=2×"+fmt(a1)+"＋0.2×"+fmt(a2)+"(開口部ごとに算定し合計)";
   }
   else if(cls==="c2"){Vs=0.2*Aop;vsHow="準耐火壁+遮煙防火設備(19項2号) → Vs=0.2Aop";}
   else if(cls==="c1"){Vs=2*Aop;vsHow="準耐火壁+防火設備(19項1号) → Vs=2Aop";}
   else {Vs=Math.max(Vs0-veFnat,0);vsHow="その他の構造 → Vs=max(Vs0−Ve(火災室・自然排煙かつ給気口ありの場合のみ),0)";}
   // 火災室と直接接していない室: 経路上の各壁で算定した煙等発生量のうち最小のもの(式3.10-6・質疑38)
   if(prevVs!=null && prevVs<Vs){ vsHow+=" → 直前の室の値 "+fmt(prevVs)+" 以下に制限(Vs=min(…), 式3.10-6)"; Vs=prevVs; }
   prevVs=Vs;
   const veC=calcVe(cur,hlc.v);
   const ts=tsCalc(cur.area,+cur.Hroom,hlc.v,Vs,veC.ve);
   rows.push({room:cur,fireRoom:false,Hlim:hlc,Vs,vsHow,Aop,cls,ve:veC,ts});
   sum+=ts;
 }
 const sumR=rows.reduce((s,r)=>s+floor2(r.ts),0); // 各室切捨ての和(安全側・計算書方式)
 return {pathIds,rows,sum,sumR};
}

function doorSpecFrom(m,e){ // 出口→建具仕様の解決(旧形式インライン値も後方互換)
 if(e.doorType){const d=(m.doors||[]).find(x=>x.id===e.doorType);
  if(d) return {width:+d.width||0,rawW:d.rawW,topH:+d.topH||2.0,botH:+d.botH||0,door:d.cls||"none",noEvac:!!d.noEvac};}
 return {width:+e.width||0,rawW:e.rawW,topH:+e.topH||2.0,botH:+e.botH||0,door:e.door||"none",noEvac:!!e.noEvac};
}
function resolveModel(src){ // 計算直前に建具仕様を出口へ展開(エンジンは従来形式のまま)
 const m=JSON.parse(JSON.stringify(src));
 m.rooms.forEach(r=>{r.exits=(r.exits||[]).map(e=>Object.assign({},e,doorSpecFrom(m,e)));});
 return m;
}
function esc(s){return String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;");}
