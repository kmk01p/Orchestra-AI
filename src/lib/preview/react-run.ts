// 미리보기 칸 안에서 리액트 앱을 돌리는 작은 스크립트 (react-core.gen.ts 다음에 들어간다).
// 설치·빌드 없이 돌도록: 파일 연결(require), 페이지 이동(react-router·Next.js), 빠진 부품 대신하기를 맡는다.
export type RunData = {
  kind: "main" | "component" | "next" | "kit"; entry: string; route: string; wrap: boolean;
  next: { route: string; file: string; layouts: string[] }[];
  /** 파일마다: 적힌 이름 → 가리키는 것 (m: 파일, v: 앱에 든 묶음, x: 없는 것, c: CSS, k: CSS 모듈, d: 자료, i: 그림) */
  links: Record<string, Record<string, string>>; data: Record<string, string>; problems: string[];
};
export const runtime = (r: RunData) => `(${CODE})(${JSON.stringify(r).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029")});`;

const CODE = String.raw`function(R){
var me=document.currentScript;me&&me.remove();
var O=window.__orch,V=window.__orchV,M=window.__orchM=window.__orchM||{},C={},React=V.react.default,h=React.createElement,told={};
window.process=window.process||{env:{NODE_ENV:"development"},browser:true};window.global=window;
function tell(m){if(!told[m]){told[m]=1;O.send("err",{m:m})}}
R.problems.forEach(tell);
["useState","useEffect","useRef","useMemo","useCallback","useContext","useReducer","useId","useLayoutEffect","createContext","forwardRef","memo","Fragment","Suspense","lazy"].forEach(function(k){if(!(k in window))window[k]=React[k]});

// 앱 안에서 옮긴 주소를 기억해 '뒤로'가 되게 한다
var H=[R.route],stepBack=null,going=false;
function moved(p,back){stepBack=back;if(going)going=false;else if(H[H.length-1]!==p)H.push(p);else return;var q=p.indexOf("?");O.data.path=(q<0?p:p.slice(0,q)).replace(/#.*$/,"").replace(/^\//,"");O.data.search=q<0?"":p.slice(q).replace(/#.*$/,"");O.send("route",{p:p,n:H.length-1})}
O.back=function(){if(H.length<2||!stepBack)return false;H.pop();going=true;stepBack();return true};

// react-router: 주소창 대신 기억 속 주소로 돈다
var rr=V["react-router-dom"];
if(rr&&!rr.__orch){var rx=Object.assign({},rr,{__orch:1});
var Watch=function(){var l=rr.useLocation(),n=rr.useNavigate();React.useEffect(function(){moved(l.pathname+l.search+l.hash,function(){n(-1)});scrollTo(0,0)},[l]);return null};
rx.BrowserRouter=rx.HashRouter=rx.MemoryRouter=rx.unstable_HistoryRouter=function(p){return h(rr.MemoryRouter,{initialEntries:[R.route]},h(Watch),p.children)};
rx.createBrowserRouter=rx.createHashRouter=rx.createMemoryRouter=function(list){var r=rr.createMemoryRouter(list,{initialEntries:[R.route]});r.subscribe(function(s){moved(s.location.pathname+s.location.search+s.location.hash,function(){r.navigate(-1)})});return r};
rx.default=rx;V["react-router-dom"]=V["react-router"]=rx;window.ReactRouterDOM=rx}
if(V.recharts)window.Recharts=V.recharts;

// 없는 부품 대신하기: 화면이 통째로 멈추지 않게 비슷한 모양으로 채운다
var BASE={button:"inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium bg-gray-900 text-white hover:bg-gray-800 disabled:opacity-50",outline:"inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium border border-gray-300 bg-white text-gray-900 hover:bg-gray-50",ghost:"inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium hover:bg-gray-100",input:"flex w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm",textarea:"flex w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm",Card:"rounded-xl border border-gray-200 bg-white text-gray-900 shadow-sm",CardHeader:"flex flex-col gap-1.5 p-6",CardTitle:"font-semibold leading-none",CardDescription:"text-sm text-gray-500",CardContent:"p-6 pt-0",CardFooter:"flex items-center p-6 pt-0",Badge:"inline-flex items-center rounded-full border border-gray-200 px-2.5 py-0.5 text-xs font-semibold",Label:"text-sm font-medium",Separator:"h-px w-full bg-gray-200"};
var KEEP=/^(className|style|id|name|type|value|defaultValue|checked|defaultChecked|placeholder|disabled|required|min|max|step|rows|href|src|alt|title|role|htmlFor|on[A-Z]\w*|aria-.*|data-.*)$/;
function cn(){var s=V.clsx.default.apply(null,arguments),t=V["tailwind-merge"];return t?t.twMerge(s):s}
var comps={};
function comp(name){return comps[name]||(comps[name]=function(p){
if(/(Dialog|Sheet|Modal|Drawer|Popover|Tooltip|Menu|Select|HoverCard)\w*Content$|^(Toaster|ToastContainer|Analytics)$/.test(name))return null;
if(p.asChild&&React.isValidElement(p.children))return React.cloneElement(p.children,{className:cn(BASE[p.variant]||BASE.button,p.className,p.children.props.className)});
var tag=/Button$|Trigger$|Close$/.test(name)?"button":/^(Input|TextField|SearchInput)$/.test(name)?"input":/^Text[aA]rea$/.test(name)?"textarea":name==="Label"?"label":name==="Badge"?"span":/^(Image|Img|AvatarImage)$/.test(name)?"img":/Link$/.test(name)?"a":"div",q={};
for(var k in p)if(KEEP.test(k)&&typeof p[k]!=="object"||k==="style")q[k]=p[k];
if(tag==="a"&&!q.href&&typeof p.to==="string")q.href=p.to;
var base=tag==="button"&&name==="Button"?BASE[p.variant]||BASE.button:BASE[name]||BASE[tag];q.className=cn(base,p.className);
return tag==="input"||tag==="img"?h(tag,q):h(tag,q,typeof p.children==="function"?null:p.children)})}
function Icon(p){var s=p.size||p.width||"1em";return h("svg",{width:s,height:s,viewBox:"0 0 24 24",fill:"none",stroke:p.color||"currentColor",strokeWidth:p.strokeWidth||2,className:p.className,style:p.style,onClick:p.onClick},h("circle",{cx:12,cy:12,r:8}))}
var any=new Proxy(function(){},{get:function(t,k){if(k===Symbol.iterator)return function(){return [][Symbol.iterator]()};if(k===Symbol.toPrimitive||k==="toString")return function(){return ""};if(typeof k==="symbol"||k==="then"||k==="$$typeof"||k==="toJSON")return undefined;if(k==="length")return 0;if(/^(map|filter|slice|concat|sort|flatMap)$/.test(k))return function(){return []};if(k==="reduce")return function(f,i){return i};return any},apply:function(){return any}});
function stub(spec,only){var icon=/icon|lucide|phosphor|feather/i.test(spec),base=spec.replace(/\.\w+$/,"").split("/").pop().replace(/(^|-)(\w)/g,function(_,a,b){return b.toUpperCase()});
function pick(k){if(icon)return Icon;if(k==="cn"||k==="cx")return cn;return /^[A-Z]/.test(k)?comp(k):any}
return new Proxy(only||{},{get:function(t,k){if(k in t)return t[k];if(k==="__esModule")return true;if(typeof k==="symbol"||k==="then")return undefined;return pick(k==="default"?base:k)},has:function(){return true}})}

// Next.js 흉내: 주소 폴더, Link, Image, useRouter
var here=R.route,subs=[],Nx={};
function parts(u){var m=String(u).match(/^([^?#]*)(\?[^#]*)?/);return{p:("/"+m[1].replace(/^\/|\/$/g,"")),q:m[2]||""}}
function find(p){var seg=p.split("/").filter(Boolean),best=null;R.next.forEach(function(x){var a=x.route.split("/").filter(Boolean),v={},n=0,i=0;for(;i<a.length;i++){var m=a[i].match(/^\[+(\.\.\.)?([^\]]+)\]+$/);if(m&&m[1]){v[m[2]]=seg.slice(i).map(decodeURIComponent);i=a.length;n+=1;best=!best||best.n<n?{x:x,v:v,n:n}:best;return}if(seg[i]===undefined)return;if(m){v[m[2]]=decodeURIComponent(seg[i]);n+=2}else if(a[i]===seg[i])n+=3;else return}
if(i===seg.length&&(!best||best.n<n))best={x:x,v:v,n:n}});return best}
function nav(u,swap){if(u&&typeof u==="object")u=(u.pathname||"/").replace(/\[(\w+)\]/g,function(_,k){return u.query&&u.query[k]})+(u.query?"?"+new URLSearchParams(u.query):"");u=String(u);if(/^([a-z][\w+.-]*:|\/\/)/i.test(u))return O.send("go",{u:u});if(u.charAt(0)==="#"){location.hash=u;return}var t=parts(u);if(!find(t.p)){O.send("nopage",{u:t.p});return}var old=here;here=t.p+t.q;if(swap)H[H.length-1]=here;show();if(!swap)moved(here,function(){here=H[H.length-1];show();moved(here,stepBack)});scrollTo(0,0)}
function show(){subs.slice().forEach(function(f){f()})}
function use(){var s=React.useState(0);React.useEffect(function(){var f=function(){s[1](function(n){return n+1})};subs.push(f);return function(){subs.splice(subs.indexOf(f),1)}},[]);return parts(here)}
function both(o){return Object.assign(Promise.resolve(o),o)}
if(R.kind==="next"||R.links&&JSON.stringify(R.links).indexOf('"next/')>=0){
var router=function(){var t=use(),f=find(t.p);return{push:function(u){nav(u)},replace:function(u){nav(u,true)},back:function(){history.back()},forward:function(){},refresh:function(){},prefetch:function(){return Promise.resolve()},reload:function(){O.send("reload")},pathname:f?f.x.route:t.p,asPath:here,route:t.p,query:Object.assign(Object.fromEntries(new URLSearchParams(t.q)),f&&f.v),isReady:true,events:{on:function(){},off:function(){}}}};
var Link=React.forwardRef(function(p,ref){var q=Object.assign({},p),u=p.href;["href","as","replace","scroll","shallow","passHref","prefetch","legacyBehavior","locale"].forEach(function(k){delete q[k]});var hit=function(e){if(p.onClick)p.onClick(e);if(!e.defaultPrevented){e.preventDefault();nav(u,p.replace)}};
if(p.legacyBehavior&&React.isValidElement(p.children))return React.cloneElement(p.children,{href:String(u),onClick:hit});return h("a",Object.assign(q,{ref:ref,href:typeof u==="string"?u:u&&u.pathname||"#",onClick:hit}))});
var Img=function(p){var q={},s=p.src;for(var k in p)if(!/^(src|fill|priority|quality|placeholder|blurDataURL|loader|unoptimized|sizes|layout|objectFit)$/.test(k))q[k]=p[k];q.src=s&&s.src||s&&s.default||s||"data:,";if(p.fill||p.layout==="fill")q.style=Object.assign({position:"absolute",inset:0,width:"100%",height:"100%",objectFit:p.objectFit},p.style);return h("img",q)};
var none=function(){return null},font=function(){return{className:"",variable:"",style:{}}};
Nx={"next/link":{default:Link},"next/image":{default:Img},"next/legacy/image":{default:Img},"next/head":{default:none},"next/script":{default:none},"next/router":{useRouter:router,withRouter:function(X){return function(p){return h(X,Object.assign({router:router()},p))}},default:{push:nav}},
"next/navigation":{useRouter:router,usePathname:function(){return use().p},useSearchParams:function(){return new URLSearchParams(use().q)},useParams:function(){var f=find(use().p);return f?f.v:{}},useSelectedLayoutSegment:function(){return use().p.split("/")[1]||null},redirect:function(u){setTimeout(function(){nav(u,true)});throw new Promise(function(){})},notFound:function(){throw new Error("404")}},
"next/dynamic":{default:function(f){var L=React.lazy(function(){return Promise.resolve(f()).then(function(m){return m&&m.default?m:{default:m}})});return function(p){return h(React.Suspense,{fallback:null},h(L,p))}}},
"next/font/google":new Proxy({__esModule:true},{get:function(t,k){return k==="__esModule"?true:font}}),"next/font/local":{default:font}}}
if(R.next.length)O.go=nav;

// 서버에서 도는 async 화면과 <html>/<body>를 미리보기에서도 그린다
var waits=new WeakMap();
function later(T){if(!waits.has(T))waits.set(T,function(p){var s=React.useState(null),k;try{k=JSON.stringify(p,function(a,b){return a==="children"?undefined:b})}catch(e){k=""}React.useEffect(function(){var on=true;Promise.resolve(T(p)).then(function(v){on&&s[1]({v:v})},function(e){on&&s[1]({e:e})});return function(){on=false}},[k,p.children]);if(s[0]&&s[0].e)throw s[0].e;return s[0]?s[0].v:null});return waits.get(T)}
function kind(t){return t==="html"?React.Fragment:t==="body"?"div":t==="head"?function(){return null}:typeof t==="function"&&t.constructor&&t.constructor.name==="AsyncFunction"?later(t):t}
function trim(t,p){return t==="html"?{children:p&&p.children}:p}
var J=V["react/jsx-runtime"],jx={__esModule:true,Fragment:J.Fragment,jsx:function(t,p,k){return J.jsx(kind(t),trim(t,p),k)},jsxs:function(t,p,k){return J.jsxs(kind(t),trim(t,p),k)}};jx.jsxDEV=jx.jsx;

function load(path){if(C[path])return C[path].exports;var m=C[path]={exports:{}},links=R.links[path]||{};
if(!M[path])return m.exports=stub(path);
M[path](m,m.exports,function(s){return need(links[s]||"x:"+s)});return m.exports}
function need(t){var k=t.slice(0,2),n=t.slice(2);
if(k==="m:")return load(n);
if(k==="v:"){if(n==="react/jsx-runtime"||n==="react/jsx-dev-runtime")return jx;return n==="lucide-react"?stub(n,V[n]):V[n]}
if(k==="n:")return !Nx[n]?stub(n):n==="next/font/google"?Nx[n]:Object.assign({__esModule:true},Nx[n]);
if(k==="c:")return {};
if(k==="k:")return {__esModule:true,default:new Proxy({},{get:function(t,c){return typeof c==="string"?c:undefined}})};
if(k==="d:")return {__esModule:true,default:JSON.parse(R.data[n])};
if(k==="i:")return {__esModule:true,default:R.data[n]||n,src:R.data[n]||n,ReactComponent:Icon};
if(n==="axios"){var ax=function(c){return fetch(c.url,c).then(function(r){if(!r.ok)throw new Error("HTTP "+r.status);return r.json()}).then(function(d){return{data:d,status:200}})};["get","post","put","patch","delete"].forEach(function(v){ax[v]=function(u){return ax({url:u,method:v})}});ax.create=function(){return ax};ax.interceptors={request:{use:function(){}},response:{use:function(){}}};return{__esModule:true,default:ax}}
if(n==="uuid"||n==="nanoid"){var id=function(){return Math.random().toString(36).slice(2,12)};return{__esModule:true,v4:id,nanoid:id,default:id}}
if(!/icon|lucide|phosphor|feather|\/ui\/|\/utils$|^@vercel\/|^server-only$/i.test(n))tell(O.words.miss.replace("{0}",n));
return stub(n)}
window.require=window.require||function(s){return V[s]||stub(s)};

if(R.kind==="kit")return;
function start(){
if(R.kind==="main"){load(R.entry);return}
var root=document.getElementById("root")||document.body.appendChild(document.createElement("div")),el;
if(R.kind==="next"){
var Page=function(){var t=use(),f=find(t.p);if(!f)return h("p",{style:{padding:24}},"404");var app=f.x.layouts.length&&/_app\.\w+$/.test(f.x.layouts[0]),m=load(f.x.file),P=m.default,q=Object.fromEntries(new URLSearchParams(t.q));
if(app)return jx.jsx(load(f.x.layouts[0]).default,{Component:P,pageProps:{}});
var out=jx.jsx(P,/(^|\/)app\//.test(f.x.file)?{params:both(f.v),searchParams:both(q)}:{},here);
for(var i=f.x.layouts.length-1;i>=0;i--)out=jx.jsx(load(f.x.layouts[i]).default,{children:out,params:both(f.v)});return out};
el=h(Page)}
else{var m=load(R.entry),X=m.default||m;if(typeof X!=="function"&&!(X&&X.$$typeof)){X=null;for(var k in m)if(/^[A-Z]/.test(k)&&(typeof m[k]==="function"||m[k]&&m[k].$$typeof))X=m[k]}
if(!X)return tell(O.words.none);el=jx.jsx(X,{});if(R.wrap)el=h(V["react-router-dom"].BrowserRouter,null,el)}
V["react-dom/client"].createRoot(root).render(el)}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start);else start();
}`;
