// 미리보기 화면 맨 앞에 넣는 작은 스크립트.
// 미리보기는 앱과 완전히 떨어진 칸(sandbox)에서 돌기 때문에 주소 이동·저장소·폼 보내기가 그냥은 되지 않는다.
// 그 일들을 앱에 쪽지(postMessage)로 부탁해서, 장바구니 담기나 페이지 이동까지 진짜처럼 되게 한다.
export type ShimData = { key: string; path: string; search: string; hash: string; store: Record<string, Record<string, string>>; files: Record<string, string> };
export const shim = (d: ShimData) => `(${CODE})(${JSON.stringify(d).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029")});`;

const CODE = String.raw`function(D){
var me=document.currentScript;me&&me.remove();
var up=window.parent;
function send(t,x){x=x||{};x.orch=D.key;x.t=t;up.postMessage(x,"*")}
function go(u){u=String(u);if(/^(javascript|data|blob|mailto|tel):/i.test(u))return;if(u.charAt(0)==="#"){location.hash=u;return}send("go",{u:u})}
var real=window.location,loc={assign:go,replace:go,reload:function(){send("reload")},toString:function(){return loc.href},origin:"http://preview.local",host:"preview.local",hostname:"preview.local",protocol:"http:",port:""};
Object.defineProperties(loc,{
href:{get:function(){return "http://preview.local/"+D.path+D.search+real.hash},set:go},
pathname:{get:function(){return "/"+D.path}},
search:{get:function(){return D.search},set:function(v){go(D.path+(String(v).charAt(0)==="?"?v:"?"+v))}},
hash:{get:function(){return real.hash},set:function(v){real.hash=v}}});
var O={};Object.defineProperty(O,"loc",{get:function(){return loc},set:go});O.send=send;O.data=D;window.__orch=O;
function box(name){var m=Object.assign(Object.create(null),D.store[name]||{});function save(){send("store",{n:name,v:Object.assign({},m)})}
var api={getItem:function(k){k=String(k);return k in m?m[k]:null},setItem:function(k,v){m[String(k)]=String(v);save()},removeItem:function(k){delete m[String(k)];save()},clear:function(){for(var k in m)delete m[k];save()},key:function(i){return Object.keys(m)[i]||null}};
return new Proxy(api,{get:function(t,k){return k==="length"?Object.keys(m).length:k in t?t[k]:m[k]},set:function(t,k,v){t.setItem(k,v);return true},deleteProperty:function(t,k){t.removeItem(k);return true},ownKeys:function(){return Object.keys(m)},getOwnPropertyDescriptor:function(t,k){return k in m?{value:m[k],enumerable:true,configurable:true,writable:true}:undefined}})}
["localStorage","sessionStorage"].forEach(function(n){try{Object.defineProperty(window,n,{value:box(n),configurable:true})}catch(e){}});
var jar="";try{Object.defineProperty(document,"cookie",{get:function(){return jar},set:function(v){v=String(v).split(";")[0];var k=v.split("=")[0];jar=jar.split("; ").filter(function(x){return x&&x.split("=")[0]!==k}).concat(v).join("; ")},configurable:true})}catch(e){}
["pushState","replaceState"].forEach(function(n){var f=history[n];history[n]=function(s,t,u){try{f.call(history,s,t,u)}catch(e){try{f.call(history,s,t)}catch(e2){}}}});
history.back=function(){if(!(O.back&&O.back()))send("back")};history.go=function(n){if(n)history.back();else send("reload")};
addEventListener("message",function(e){if(e.source===up&&e.data&&e.data.orch===D.key&&e.data.t==="back")history.back()});
window.open=function(u){if(u)go(u);return null};
var net=window.fetch;window.fetch=function(u,o){var s=String(u&&u.url||u);if(!/^([a-z][\w+.-]*:|\/\/)/i.test(s)){var p=s.replace(/[?#].*$/,"").replace(/^(\.?\/)+/,""),b=p.split("/").pop();
var k=Object.keys(D.files).filter(function(f){return f===p||f.split("/").pop()===b})[0];
if(k)return Promise.resolve(new Response(D.files[k],{status:200,headers:{"content-type":/json$/.test(k)?"application/json":/html?$/.test(k)?"text/html":"text/plain"}}));return Promise.resolve(new Response("",{status:404}))}
return net.call(window,u,o)};
function art(i){var w=Math.max(40,i.clientWidth||+i.getAttribute("width")||600),h=Math.max(40,i.clientHeight||+i.getAttribute("height")||Math.round(w*.75));if(i.clientHeight<24)h=Math.round(w*.75);
var a=(i.getAttribute("alt")||"").slice(0,28).replace(/[&<>]/g,""),s=Math.max(9,Math.min(18,w/14));
return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="100%" height="100%" fill="#e4e7ec"/><g transform="translate('+(w/2-14)+' '+(h/2-(w>90?26:14))+')" fill="none" stroke="#98a2b3" stroke-width="2"><rect x="1" y="3" width="26" height="22" rx="3"/><circle cx="9" cy="11" r="2.5"/><path d="M2 22l8-7 5 4 5-5 7 6"/></g>'+(w>90?'<text x="50%" y="'+(h/2+22)+'" text-anchor="middle" font-family="sans-serif" font-size="'+s+'" fill="#667085">'+a+'</text>':'')+'</svg>')}
addEventListener("error",function(e){var t=e.target;
if(t&&t.tagName==="IMG"){if(!t.__orch){t.__orch=1;t.removeAttribute("srcset");t.src=art(t)}return}
if(t&&(t.tagName==="SCRIPT"||t.tagName==="LINK")){send("miss",{u:String(t.src||t.href||"").slice(0,300)});return}
if(e.message)send("err",{m:String(e.message).slice(0,300)})},true);
addEventListener("unhandledrejection",function(e){send("err",{m:String(e.reason&&e.reason.message||e.reason).slice(0,300)})});
addEventListener("click",function(e){if(e.defaultPrevented||!e.target||!e.target.closest)return;var a=e.target.closest("a[href]");if(!a)return;var u=a.getAttribute("href");
if(/^(#|javascript:)/i.test(u)){if(u==="#")e.preventDefault();return}e.preventDefault();if(u)go(u)});
addEventListener("submit",function(e){if(e.defaultPrevented)return;e.preventDefault();var f=e.target,b=e.submitter,u=b&&b.getAttribute("formaction")||f.getAttribute("action");
if(u&&u!=="#"&&!/^[a-z][\w+.-]*:/i.test(u)){var q="";if((f.getAttribute("method")||"get").toLowerCase()==="get")try{q=new URLSearchParams(new FormData(f)).toString()}catch(x){}send("go",{u:u.split("?")[0]+(q?"?"+q:""),form:1})}else send("form")});
addEventListener("load",function(){if(D.hash)try{real.hash=D.hash}catch(e){}send("ready")});
}`;
