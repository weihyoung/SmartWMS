import { api,post,session } from './api.js';
import { dashboard,analytics } from './dashboard.js';
import { alertsPage,categoriesPage,inventoryPage,logsPage,productPage,productsPage,transactionsPage } from './catalog.js';
import { createOrder,orderList,orderPage } from './orders.js';
import { locationsPage,pickingPage,warehousePage } from './warehouse.js';
import { brand,btn,e,empty,failure,formData,icon,loading,modal,n,skuLink,toast } from './ui.js';

const app=document.getElementById('app');
const routes=[
  ['products','商品管理','box',[['products','SKU 商品列表'],['categories','商品分类']]],
  ['warehouse','仓库管理','warehouse',[['warehouse','仓库布局'],['locations','货位管理']]],
  ['inbound','入库管理','inbound',[['inbound','入库单列表'],['inbound/new','创建入库单']]],
  ['outbound','出库管理','outbound',[['outbound','出库单列表'],['outbound/new','创建出库单']]],
  ['picking','智能拣货','route',[['picking','拣货任务']]],
  ['inventory','库存管理','layers',[['inventory','实时库存'],['transactions','库存流水'],['alerts','库存预警']]],
  ['analytics','数据分析','chart',[['analytics','运营分析']]],
  ['logs','系统管理','log',[['logs','操作日志']]]
];
let user,alertCount=0,systemOpen=new Set();
function current() {
  const [path,search='']=location.hash.slice(1).split('?');
  const [section='dashboard',id]=path.split('/');
  return { path:path||'dashboard',section:section||'dashboard',id,filters:Object.fromEntries(new URLSearchParams(search)) };
}
function pageMeta(route) {
  const key={categories:'products',product:'products',locations:'warehouse',transactions:'inventory',alerts:'inventory'}[route.section]||route.section;
  const group=routes.find(([section])=>section===key);
  const title=route.section==='product'?'商品详情':route.id&&route.id!=='new'&&['inbound','outbound'].includes(key)?
    (key==='inbound'?'入库':'出库')+'单详情':route.id&&key==='picking'?'路径规划':
    group?.[3].find(([path])=>path===route.path)?.[1]||'仓储工作台';
  return { group, key,title };
}
function drawShell() {
  app.innerHTML='<div class="shell"><aside class="sidebar" aria-label="主导航">'+brand()+
    '<nav class="nav"></nav><div class="user"><span class="avatar">'+e(user.real_name.slice(0,1))+
    '</span><div><strong>'+e(user.real_name)+'</strong><small>系统管理员</small></div><button class="icon-button" data-global="account" aria-label="账户菜单">'+icon('exit')+'</button></div></aside>'+
    '<div class="workspace"><header class="header"><button class="icon-button mobile-nav" data-global="nav" aria-label="切换导航">'+icon('menu')+'</button>'+
    '<div class="breadcrumb"></div><div class="header-spacer"></div>'+
    '<button class="search" data-global="search">'+icon('search')+'<span>搜索 SKU 或商品名称</span><kbd>Ctrl K</kbd></button>'+
    '<span class="header-date">'+icon('calendar')+new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'short',day:'numeric'}).format(new Date())+'</span>'+
    '<button class="icon-button" data-global="alerts" aria-label="库存通知">'+icon('bell')+'<span class="dot" hidden></span></button>'+
    '<button class="avatar icon-button" data-global="account" aria-label="账户菜单">'+e(user.real_name.slice(0,1))+'</button></header><main id="main"></main></div></div>';
  app.onclick=event=>{
    const name=event.target.closest('[data-global]')?.dataset.global;
    if(name==='nav')app.querySelector('.shell').classList.toggle('nav-open');
    if(name==='account')account();
    if(name==='search')globalSearch();
    if(name==='alerts')notifications();
  };
}
function navigation(route) {
  const {group,key,title}=pageMeta(route);
  const nav=app.querySelector('.nav');
  nav.innerHTML='<div class="nav-heading">工作空间</div>'+
    '<a class="nav-link '+(key==='dashboard'?'active':'')+'" href="#dashboard">'+icon('dashboard')+'工作台</a>'+
    routes.map(([section,label,picture,links])=>'<details data-group="'+section+'" '+(section===key||systemOpen.has(section)?'open':'')+
      ' class="'+(section===key?'current':'')+'"><summary>'+icon(picture)+e(label)+'<span class="chev">'+icon('chevron')+'</span></summary>'+
      links.map(([path,label])=>'<a class="nav-link nav-child '+((path===route.path||(route.id&&route.id!=='new'&&path===key))?'active':'')+
        '" href="#'+path+'">'+e(label)+'</a>').join('')+'</details>').join('');
  nav.querySelectorAll('details').forEach(node=>node.addEventListener('toggle',()=>{
    if(node.open)systemOpen.add(node.dataset.group);else systemOpen.delete(node.dataset.group);
  }));
  app.querySelector('.breadcrumb').innerHTML=(group?'<span>'+e(group[1])+'</span>'+icon('chevron'):'<span>工作空间</span>'+icon('chevron'))+'<strong>'+e(title)+'</strong>';
  document.title=title+' · SmartWMS';
}
async function alertBadge() {
  try {
    const data=await api('/inventory/alerts?limit=1');
    alertCount=data.total;
    const dot=app.querySelector('.dot');if(dot)dot.hidden=!alertCount;
  } catch {}
}
function account() {
  modal('我的账户','<p>'+e(user.real_name)+' · '+e(user.username)+'</p>'+
    '<div class="form-actions">'+btn('退出登录',{kind:'danger',action:'logout',graphic:'exit'})+'</div>',target=>{
      target.querySelector('[data-action=logout]').onclick=async event=>{
        const button=event.currentTarget;button.disabled=true;
        try {await post('/auth/logout');expire();}
        catch(error){toast(error.message,true);}
        finally{button.disabled=false;}
      };
    });
}
function globalSearch() {
  const dialog=modal('全局 SKU 搜索','<form class="inline"><input type="search" name="q" required maxlength="100" aria-label="SKU 或商品名称" placeholder="SKU 编码或商品名称" autofocus>'+
    btn('搜索',{type:'submit',kind:'primary',graphic:'search'})+'</form><div data-search-result></div>');
  const form=dialog.querySelector('form'),result=dialog.querySelector('[data-search-result]');
  let controller;
  form.onsubmit=async event=>{
    event.preventDefault();
    controller?.abort();controller=new AbortController();
    result.innerHTML=loading();
    try{
      const data=await api('/products?'+new URLSearchParams({q:formData(form).q,limit:12}),{signal:controller.signal});
      result.innerHTML=data.items.length?data.items.map(row=>'<p class="task-row">'+skuLink(row.id,row.sku_code+' · '+row.name)+'<strong>可用 '+n(row.available)+'</strong></p>').join(''):empty('没有匹配的商品');
      result.querySelectorAll('a').forEach(link=>link.onclick=()=>dialog.close());
    }catch(error){if(error.name!=='AbortError')result.innerHTML=failure(error);}
  };
}
function notifications() {
  const target=modal('库存通知',loading());
  api('/inventory/alerts?limit=6').then(data=>{
    target.querySelector('.dialog-body').innerHTML=data.total?data.items.map(row=>
      '<p class="task-row">'+skuLink(row.id,row.sku_code+' · '+row.name)+'<strong>缺口 '+n(row.shortage)+'</strong></p>').join('')+
      '<div class="form-actions">'+btn('查看全部 '+data.total+' 条预警',{href:'#alerts',kind:'primary'})+'</div>':empty('暂无低库存预警');
    target.querySelectorAll('a').forEach(link=>link.onclick=()=>target.close());
  }).catch(error=>{target.querySelector('.dialog-body').innerHTML=failure(error);});
}
function expire() {
  session.token=null;user=null;systemOpen=new Set();
  document.getElementById('dialog').close();
  location.hash='#login';
  loginPage();
}
function loginPage() {
  document.title='登录 · SmartWMS';
  app.onclick=null;
  app.innerHTML='<div class="login"><div class="login-visual">'+brand()+'<h1>仓储作业管理平台</h1><p>管理商品、库存、出入库单据与拣货任务。</p>'+
    '<svg class="login-diagram" viewBox="0 0 410 220" aria-hidden="true"><rect x="1" y="1" width="408" height="218" rx="9" fill="#183462" stroke="#496899"/>'+
    [53,162,271].map((x,i)=>'<g><rect x="'+x+'" y="26" width="86" height="143" rx="5" fill="#244476" stroke="#5678aa"/>'+
      [49,83,117].map(y=>'<rect x="'+(x+10)+'" y="'+y+'" width="66" height="20" rx="3" fill="'+['#3e66a0','#37669c','#4768a5'][i]+'"/>').join('')+'</g>').join('')+
    '<path d="M25 192H258V39H151v102H43v51" fill="none" stroke="#79b0ff" stroke-width="3" stroke-dasharray="6 4"/>'+
    '<circle cx="25" cy="192" r="6" fill="#9bc6ff"/><circle cx="258" cy="39" r="5" fill="#9bc6ff"/><circle cx="151" cy="141" r="5" fill="#9bc6ff"/></svg></div>'+
    '<div class="login-form"><form><h2>登录 SmartWMS</h2><p>使用仓库账号进入工作台。</p>'+
    '<label class="field">用户名<input name="username" maxlength="50" autocomplete="username" required autofocus></label>'+
    '<label class="field">密码<input name="password" type="password" maxlength="72" autocomplete="current-password" required></label>'+
    '<div class="form-error" role="alert"></div>'+btn('登录',{type:'submit',kind:'primary'})+'</form></div></div>';
  const form=app.querySelector('form');
  form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector('[type=submit]'), errorBox=form.querySelector('.form-error');
    button.disabled=true;errorBox.textContent='';
    try {
      const auth=await post('/auth/login',formData(form));session.token=auth.token;user=auth.user;
      const next=location.hash==='#login'||!location.hash?'#dashboard':location.hash;
      drawShell();
      if(location.hash===next)render();else location.hash=next;
    }catch(error){errorBox.textContent=error.message;}
    finally{button.disabled=false;}
  };
}
async function render() {
  if(!user){loginPage();return;}
  const route=current(),{section,id,filters}=route;
  if(section==='login'){location.hash='#dashboard';return;}
  if(!app.querySelector('#main'))drawShell();
  navigation(route);
  app.querySelector('.shell').classList.remove('nav-open');
  const main=app.querySelector('#main'), root=document.createElement('div');
  root.innerHTML=loading();main.replaceChildren(root);window.scrollTo(0,0);
  const reload=()=>{if(root.isConnected)render();};
  alertBadge();
  try{
    switch(section){
      case 'dashboard':await dashboard(root,reload);break;
      case 'products':await productsPage(root,filters);break;
      case 'product':await productPage(root,id,reload);break;
      case 'categories':await categoriesPage(root);break;
      case 'warehouse':await warehousePage(root,filters);break;
      case 'locations':await locationsPage(root);break;
      case 'inbound':
      case 'outbound':
        if(id==='new')await createOrder(root,section);
        else if(id)await orderPage(root,section,id,reload);
        else await orderList(root,section,filters);
        break;
      case 'picking':await pickingPage(root,id?Number(id):null,reload,filters);break;
      case 'inventory':await inventoryPage(root,filters);break;
      case 'transactions':await transactionsPage(root);break;
      case 'alerts':await alertsPage(root);break;
      case 'analytics':await analytics(root);break;
      case 'logs':await logsPage(root);break;
      default:root.innerHTML=empty('页面不存在')+btn('返回工作台',{href:'#dashboard'});
    }
  }catch(error){
    root.innerHTML=failure(error)+btn('重新加载',{action:'reload'});
    root.querySelector('[data-action=reload]').onclick=reload;
  }
}
window.addEventListener('hashchange',render);
window.addEventListener('wms:expired',expire);
window.addEventListener('keydown',event=>{
  if(user&&(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();globalSearch();}
});
if(session.token){try{user=await api('/auth/me');}catch(error){if(session.token)toast(error.message,true);}}
render();
