export const e = value => String(value ?? '').replace(/[&<>"']/g,char => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[char]);
export const n = value => Number(value ?? 0).toLocaleString('zh-CN',{maximumFractionDigits:2});
export const time = value => value ? new Intl.DateTimeFormat('zh-CN',{
  timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
}).format(new Date(value.replace(' ','T')+'Z')) : '—';
const icons = {
  logo:'<path d="m3 8 9-5 9 5v10l-9 4-9-4zM3 8l9 5 9-5M12 13v9M7.5 5.5l9 5V14"/>',
  dashboard:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  box:'<path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10M7.5 5l9 4"/>',
  warehouse:'<path d="M3 21V8l9-5 9 5v13M7 21V11h10v10M7 15h10M7 18h10"/>',
  inbound:'<path d="M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5"/>',
  outbound:'<path d="M12 16V4m-4 4 4-4 4 4M4 15v5h16v-5"/>',
  route:'<circle cx="6" cy="6" r="2"/><circle cx="18" cy="18" r="2"/><path d="M8 6h8a4 4 0 0 1 0 8H8a2 2 0 0 0 0 4h8"/>',
  layers:'<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  chart:'<path d="M4 4v16h16M8 16v-4m4 4V8m4 8v-6m4 6V5"/>',
  log:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6m-6 4h4"/>',
  chevron:'<path d="m9 6 6 6-6 6"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  bell:'<path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zM10 20a2 2 0 0 0 4 0"/>',
  calendar:'<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4m8-4v4M4 10h16"/>',
  exit:'<path d="M10 4H5v16h5m4-12 4 4-4 4m-6-4h10"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  refresh:'<path d="M20 8A8 8 0 1 0 20 16M20 3v5h-5"/>',
  clock:'<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  x:'<path d="m6 6 12 12m0-12L6 18"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',
  check:'<path d="m4 12 5 5L20 6"/>'
};
export const icon = name => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[name]||'')+'</svg>';
export const brand = () => '<a class="brand" href="#dashboard"><span class="brand-mark">'+icon('logo')+'</span><span><strong>SmartWMS</strong><small>智能仓储管理</small></span></a>';
const statuses = {
  DRAFT:['草稿',''], PENDING_RECEIPT:['待验收','orange'], PENDING_PUTAWAY:['待上架','blue'],
  PENDING_PICKING:['待拣货','orange'], PICKING:['拣货中','blue'], PENDING_SHIPMENT:['待出库确认','blue'],
  COMPLETED:['已完成','green'], CANCELLED:['已取消',''], PENDING:['待拣货','orange'], IN_PROGRESS:['拣货中','blue'],
  ACTIVE:['正常','green'], DISABLED:['停用',''], NORMAL:['正常','green'], LOW:['低库存','orange'],
  OUT:['缺货','red'], SERIOUS:['严重缺货','red'], 1:['正常','green'], 0:['停用','']
};
export const statusName = key => statuses[key]?.[0] ?? key;
export function tag(key) {
  const [label,color] = statuses[key] || [key,''];
  return '<span class="tag '+color+'">'+e(label)+'</span>';
}
export const source = { PURCHASE:'采购入库',RETURN:'退货入库',OTHER:'其他',MANUAL:'手工出库',SALES:'销售出库' };
export const txn = { INBOUND:'入库增加',RETURN:'退货入库',OUTBOUND:'出库扣减',ADJUSTMENT:'库存调整',
  RESERVE:'库存预占',RELEASE:'释放预占',OPENING:'期初库存' };
export const modules = { inbound:'入库',outbound:'出库',inventory:'库存',products:'商品',picking:'拣货' };
export const operations = { CREATE:'创建',EDIT:'编辑',SUBMIT:'提交',RECEIVE:'验收',PUTAWAY:'上架',SHIP:'发运',
  CANCEL:'取消',RESERVE:'库存预占',DELETE:'删除',ENABLE:'启用',DISABLE:'停用',ADJUST:'库存调整',
  CREATE_CATEGORY:'新建分类',EDIT_CATEGORY:'编辑分类',PLAN_ROUTE:'规划路线',COMPLETE_LOCATION:'完成货位',
  'START-PICKING':'开始拣货','CONFIRM-PICKING':'完成拣货' };
export const skuLink = (id,label) => '<a href="#product/'+e(id)+'">'+e(label)+'</a>';
export const btn = (label,{href,action,graphic,kind='',type='button'}={}) => {
  const title=(graphic?icon(graphic):'')+e(label);
  return href ? '<a class="btn '+e(kind)+'" href="'+e(href)+'">'+title+'</a>' :
    '<button class="btn '+e(kind)+'" type="'+e(type)+'"'+(action?' data-action="'+e(action)+'"':'')+'>'+title+'</button>';
};
export const head = (title,desc='',actions='') => '<div class="page-head"><div><h1>'+e(title)+'</h1>'+
  (desc?'<p>'+e(desc)+'</p>':'')+'</div><div class="actions">'+actions+'</div></div>';
export const panel = (title,body,extra='',className='') => '<section class="panel '+className+'"><div class="panel-head"><h2>'+e(title)+'</h2>'+extra+'</div>'+body+'</section>';
export const loading = (label='正在读取数据') => '<div class="loading"><span class="spinner"></span>'+e(label)+'</div>';
export const empty = (label='暂无数据') => '<div class="empty">'+e(label)+'</div>';
export const failure = error => '<div class="error-box" role="alert">'+e(error.message)+'</div>';
export const options = (items,selected='') => items.map(([value,label])=>
  '<option value="'+e(value)+'"'+(String(value)===String(selected)?' selected':'')+'>'+e(label)+'</option>').join('');
export const keys = (items, labels) => items.map(value=>[value,labels ? labels[value] : statusName(value)]);
export const field = (label, html, full=false) => '<label class="field '+(full?'full':'')+'"><span>'+e(label)+'</span>'+html+'</label>';
export const input = (name,value='',attributes='') => '<input name="'+e(name)+'" value="'+e(value)+'" '+attributes+'>';
export const select = (name,items,value='',attrs='') => '<select name="'+e(name)+'" '+attrs+'>'+options(items,value)+'</select>';
export const details = pairs => '<dl class="detail-grid">'+pairs.map(([name,value])=>'<div><dt>'+e(name)+'</dt><dd>'+e(value ?? '—')+'</dd></div>').join('')+'</dl>';
export function table(columns, items, emptyText) {
  if (!items.length) return empty(emptyText);
  return '<div class="table-wrap"><table><thead><tr>'+columns.map(([title,,cls])=>'<th scope="col" class="'+(cls||'')+'">'+e(title)+'</th>').join('')+
    '</tr></thead><tbody>'+items.map(item=>'<tr>'+columns.map(([,render,cls])=>'<td class="'+(cls||'')+'">'+render(item)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
export const col = (title,key) => [title,item=>e(item[key] ?? '—')];
export const num = (title,key) => [title,item=>item[key]==null?'—':n(item[key]),'number'];
export function pager({page,total,limit}) {
  const max=Math.max(1,Math.ceil(total/limit));
  return '<div class="pagination"><span>共 '+n(total)+' 条 · 第 '+page+' / '+max+' 页</span><div class="inline">'+
    '<button class="btn" data-page="'+(page-1)+'" '+(page<=1?'disabled':'')+'>上一页</button>'+
    '<button class="btn" data-page="'+(page+1)+'" '+(page>=max?'disabled':'')+'>下一页</button>'+
    select('limit',[[10,'10 条 / 页'],[20,'20 条 / 页'],[50,'50 条 / 页'],[100,'100 条 / 页']],limit,'aria-label="每页条数"')+'</div></div>';
}
export const formData = form => Object.fromEntries(new FormData(form));
let toastTimer;
export function toast(message,isError=false) {
  const target=document.getElementById('toast');
  clearTimeout(toastTimer);
  target.innerHTML='<div class="toast '+(isError?'error':'')+'">'+e(message)+'</div>';
  toastTimer=setTimeout(()=>target.replaceChildren(),isError?6500:3100);
}
const dialog = () => document.getElementById('dialog');
export function modal(title,body,setup) {
  const target=dialog();
  target.innerHTML='<div class="dialog-head"><h2>'+e(title)+'</h2><button class="icon-button" type="button" aria-label="关闭">'+icon('x')+'</button></div><div class="dialog-body">'+body+'</div>';
  target.querySelector('button').onclick=()=>target.close();
  if (!target.open) target.showModal();
  setup?.(target);
  return target;
}
export function confirmAction(title,description) {
  return new Promise(resolve=>{
    const target=modal(title,'<p>'+e(description)+'</p><form method="dialog" class="form-actions">'+
      '<button class="btn" value="cancel" autofocus>取消</button><button class="btn primary" value="yes">确认</button></form>');
    target.returnValue='';
    target.addEventListener('close',()=>resolve(target.returnValue==='yes'),{once:true});
  });
}
export function formModal(title, fields, submit, success, after) {
  const target=modal(title,'<form><div class="form-grid">'+fields+'</div><div class="form-error" role="alert"></div>'+
    '<div class="form-actions">'+btn('取消',{action:'close'})+btn('保存',{kind:'primary',type:'submit'})+'</div></form>');
  const form=target.querySelector('form');
  form.querySelector('[data-action="close"]').onclick=()=>target.close();
  form.onsubmit=async event=>{
    event.preventDefault();
    const save=form.querySelector('[type=submit]');
    save.disabled=true;
    form.querySelector('.form-error').textContent='';
    try {
      const result=await submit(formData(form),form);
      target.close();
      toast(typeof success==='function'?success(result):success);
      after?.(result);
    } catch(error) { form.querySelector('.form-error').textContent=error.message; }
    finally { save.disabled=false; }
  };
  return form;
}
export async function run(button, work, message, after) {
  button.disabled=true;
  try {
    const result=await work();
    if(message)toast(message);
    after?.(result);
  } catch(error) { toast(error.message,true); }
  finally { button.disabled=false; }
}
