import { all,api,post } from './api.js';
import { listPage } from './list.js';
import { btn,col,confirmAction,details,e,empty,failure,field,formData,formModal,head,icon,input,keys,n,num,panel,run,select,skuLink,source,table,tag,time,toast } from './ui.js';

const states={
  inbound:['DRAFT','PENDING_RECEIPT','PENDING_PUTAWAY','COMPLETED','CANCELLED'],
  outbound:['DRAFT','PENDING_PICKING','PICKING','PENDING_SHIPMENT','COMPLETED','CANCELLED']
};
const titleFor=kind=>kind==='inbound'?'入库':'出库';
const sourceChoices=inbound=>inbound?['PURCHASE','RETURN','OTHER']:['MANUAL','SALES','OTHER'];
export function orderList(root,kind,initial) {
  const inbound=kind==='inbound', title=titleFor(kind);
  return listPage(root,{title:title+'单列表',description:inbound?'处理入库草稿、验收及上架。':'分配库存、跟踪拣货及确认发运。',
    endpoint:'/'+kind+'-orders',initial,actions:btn('创建'+title+'单',{href:'#'+kind+'/new',kind:'primary',graphic:'plus'}),
    fields:[['status','全部单据状态',keys(states[kind])]],
    columns:[['单据编号',row=>'<a href="#'+kind+'/'+e(row.id)+'">'+e(row.order_no)+'</a>'],
      ['来源',row=>e(source[row.source_type])], col(inbound?'供应商':'客户',inbound?'supplier_name':'customer_name'),
      num('SKU 种类','sku_count'),num('总数量','quantity'),['创建时间',row=>e(time(row.created_at))],
      col('操作人','operator'),['当前状态',row=>tag(row.status)],
      ['操作',row=>btn('查看',{href:'#'+kind+'/'+row.id,kind:'link'})]]
  });
}
function autocomplete(target,onPick) {
  const text=target.querySelector('input'), results=target.querySelector('.results');
  let timer,controller,selected;
  function show() {
    const query=text.value.trim();
    controller?.abort();
    clearTimeout(timer);
    if(!query){results.hidden=true;return;}
    timer=setTimeout(async()=>{
      controller=new AbortController();
      const signal=controller.signal;
      results.hidden=false;
      results.innerHTML='<div class="empty">正在查找商品</div>';
      try {
        const products=(await api('/products?'+new URLSearchParams({q:query,status:1,limit:10}),{signal})).items;
        if(signal.aborted || !target.isConnected)return;
        results.innerHTML=products.length?products.map((p,i)=>'<button class="result" type="button" data-index="'+i+'">'+e(p.name)+'<small>'+e(p.sku_code)+' · 可用 '+n(p.available)+'</small></button>').join(''):empty('没有匹配商品');
        results.onclick=event=>{
          const button=event.target.closest('[data-index]');
          if(button){
            selected=products[Number(button.dataset.index)];
            text.value=selected.sku_code+' · '+selected.name;
            results.hidden=true;onPick(selected);
          }
        };
      } catch(error){if(error.name!=='AbortError')results.innerHTML=failure(error);}
    },180);
  }
  text.oninput=()=>{selected=null;onPick(null);show();};
  text.onfocus=()=>{if(!selected)show();};
  text.onkeydown=event=>{
    if(event.key==='Escape'){clearTimeout(timer);controller?.abort();results.hidden=true;}
    if(event.key==='Enter'&&!selected){event.preventDefault();results.querySelector('button')?.click();}
    if(event.key==='ArrowDown'&&!results.hidden){event.preventDefault();results.querySelector('button')?.focus();}
  };
  target.addEventListener('focusout',event=>{
    if(!target.contains(event.relatedTarget)){clearTimeout(timer);controller?.abort();results.hidden=true;}
  });
}
export async function createOrder(root,kind) {
  const inbound=kind==='inbound', title=titleFor(kind);
  const locations=inbound?(await all('/locations')).filter(row=>row.status==='ACTIVE'):[];
  root.innerHTML=head('创建'+title+'单','保存草稿后，可在单据详情中提交。',btn('返回列表',{href:'#'+kind}))+
    '<form class="stack">'+panel('基本信息','<div class="panel-body form-grid">'+
      field('订单来源',select('source_type',keys(sourceChoices(inbound),source)))+
      field(inbound?'供应商':'客户名称',input(inbound?'supplier_name':'customer_name','','maxlength="100" '+(inbound?'':'required')))+
      (inbound?field('预计到货日',input('expected_date','','type="date"')):'')+
      field('备注','<textarea name="remark" maxlength="2000"></textarea>',true)+'</div>')+
    panel('商品明细','<div class="panel-body"><div class="line-editor"></div><div class="form-summary" aria-live="polite"></div></div>',
      btn('添加明细',{action:'add',graphic:'plus'}))+
    '<div class="form-error" role="alert"></div><div class="form-actions">'+btn('取消',{href:'#'+kind})+
      btn('保存草稿',{kind:'primary',type:'submit'})+'</div></form>';
  const form=root.querySelector('form'), editor=root.querySelector('.line-editor'), summary=root.querySelector('.form-summary');
  const lines=new Map();
  let key=crypto.randomUUID();
  function update() {
    const items=[...lines.entries()];
    const distinct=new Set(items.map(([,p])=>p?.id).filter(Boolean));
    summary.textContent=distinct.size+' 种 SKU · '+n(items.reduce((a,[line])=>a+Number(line.querySelector('[data-quantity]').value||0),0))+' 件';
  }
  function add() {
    if(lines.size>=100){toast('最多添加 100 条明细',true);return;}
    const node=document.createElement('div');
    node.className='line-item '+kind;
    node.innerHTML='<div class="autocomplete">'+field('搜索 SKU', '<input type="search" placeholder="输入编码或名称" required maxlength="220" autocomplete="off">')+
      '<div class="results" hidden></div></div>'+field(inbound?'计划数量':'需求数量','<input data-quantity type="number" min="1" max="10000000" value="1" required>')+
      (inbound?field('目标货位',select('target_location_id',[['','选择货位'],...locations.map(row=>[row.id,row.location_code+' · 余 '+n(row.capacity-Number(row.quantity))])],'','required')):'')+
      '<button class="icon-button" type="button" data-remove="1" aria-label="删除明细">'+icon('x')+'</button>';
    editor.append(node);lines.set(node,null);
    autocomplete(node.querySelector('.autocomplete'),product=>{lines.set(node,product);update();});
    node.querySelector('[data-quantity]').oninput=update;
    node.querySelector('[data-remove]').onclick=()=>{
      if(lines.size===1){toast('请保留至少一条明细',true);return;}
      lines.delete(node);node.remove();update();
    };
    update();
  }
  root.querySelector('[data-action=add]').onclick=add;
  add();
  form.onsubmit=event=>{
    event.preventDefault();
    const errorBox=form.querySelector('.form-error');
    errorBox.textContent='';
    if([...lines.values()].some(p=>!p)){errorBox.textContent='请从搜索结果中选择每一行的商品。';return;}
    const body=formData(form);
    body.items=[...lines.entries()].map(([node,product])=>({product_id:product.id,quantity:Number(node.querySelector('[data-quantity]').value),
      ...(inbound?{target_location_id:Number(node.querySelector('select').value)}:{})}));
    delete body.target_location_id;
    const trigger=form.querySelector('[type=submit]');
    trigger.disabled=true;
    post('/'+kind+'-orders',body,key).then(result=>{toast('草稿已创建');location.hash='#'+kind+'/'+result.id;})
      .catch(error=>{errorBox.textContent=error.message;}).finally(()=>trigger.disabled=false);
  };
}
const actionLabels={submit:'提交单据',receive:'执行验收',putaway:'确认上架',cancel:'取消单据',
  'start-picking':'开始拣货','confirm-picking':'确认拣货',ship:'确认发运'};
const allowed={
  inbound:{DRAFT:['submit','cancel'],PENDING_RECEIPT:['receive','cancel'],PENDING_PUTAWAY:['putaway','cancel']},
  outbound:{DRAFT:['submit','cancel'],PENDING_PICKING:['cancel'],PICKING:[],PENDING_SHIPMENT:['ship']}
};
export async function orderPage(root,kind,id,reload) {
  const inbound=kind==='inbound',title=titleFor(kind), url='/'+kind+'-orders/'+id;
  const order=await api(url);
  const buttons=(allowed[kind][order.status]||[]).map(action=>btn(actionLabels[action],{action,kind:action==='cancel'?'danger':'primary'})).join('');
  const items=[
    ['SKU 编码',row=>skuLink(row.product_id,row.sku_code)],col('商品名称','product_name'),col('单位','unit'),
    ...(inbound?[num('计划入库','planned_quantity'),num('实际验收','received_quantity'),col('目标货位','location_code')]:[num('出库数量','required_quantity')])
  ];
  root.innerHTML=head(title+'单详情',order.order_no,btn('返回列表',{href:'#'+kind})+
    (order.task?btn('查看拣货任务',{href:'#picking/'+order.task.id,graphic:'route'}):'')+buttons)+
    '<div class="stack">'+panel('单据信息','<div class="panel-body">'+details([
      ['单据编号',order.order_no],['来源',source[order.source_type]],[inbound?'供应商':'客户',order.supplier_name??order.customer_name],
      ['操作人',order.operator],['创建时间',time(order.created_at)],['完成时间',time(order.completed_at)],
      ...(inbound?[['预计到货日',order.expected_date]]:[]),['备注',order.remark]
    ])+'</div>',tag(order.status))+panel('商品明细',table(items,order.items))+'</div>';
  root.addEventListener('click',async event=>{
    const trigger=event.target.closest('[data-action]');
    if(!trigger)return;
    const action=trigger.dataset.action;
    if(action==='receive'){
      return formModal('填写实际验收数量',order.items.map(item=>field(item.sku_code+' · '+item.location_code,
        input('item_'+item.id,item.planned_quantity,'type="number" min="0" max="'+item.planned_quantity+'" required'),true)).join(''),
        values=>post(url+'/receive',{items:order.items.map(item=>({id:item.id,received_quantity:Number(values['item_'+item.id])}))}),
        '验收完成，等待上架',reload);
    }
    const message={submit:inbound?'提交后，仓储人员可登记实际验收数量。':'提交后会预占实际货位库存并生成任务。',
      cancel:'确定取消此单据？已预占的库存将同步释放。',putaway:'系统将按验收数量增加货位库存并生成流水。',ship:'系统将扣减实际库存、释放同笔预占并完成订单。'};
    if(!await confirmAction(actionLabels[action],message[action]))return;
    run(trigger,()=>post(url+'/'+action),actionLabels[action]+'成功',reload);
  });
}
