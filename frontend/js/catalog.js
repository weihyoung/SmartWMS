import { all,api,post } from './api.js';
import { listPage } from './list.js';
import { chart,stockTrend } from './charts.js';
import { logColumns } from './dashboard.js';
import {
  btn,col,confirmAction,details,e,field,formModal,head,icon,input,keys,n,num,panel,run,select,skuLink,table,tag,time,toast,txn,modules
} from './ui.js';

const levels=keys(['NORMAL','LOW','OUT']);
const level = row => Number(row.available)===0 ? 'OUT' : Number(row.available)<row.safety_stock ? 'LOW' : 'NORMAL';
const editBtn=(label,id,action='edit')=>btn(label,{action:action+'-'+id,kind:'link'});
const skuColumn=['SKU 编码',row=>skuLink(row.product_id||row.id,row.sku_code)];
const pic = value => /^https?:\/\//i.test(value||'') ?
  '<img class="photo" loading="lazy" alt="商品图片" src="'+e(value)+'">' : '<span class="photo-empty">'+icon('box')+'</span>';
const textarea=(name,value)=>'<textarea name="'+e(name)+'" maxlength="2000">'+e(value)+'</textarea>';
const inventoryColumns=[skuColumn,col('商品名称','product_name'),col('分类','category_name'),col('库区','zone_name'),
  ['货位',row=>'<a href="#warehouse?location='+e(row.location_id)+'">'+e(row.location_code)+'</a>'],
  num('实际库存','quantity'),num('预占库存','reserved_quantity'),num('可用库存','available'),['状态',row=>tag(level(row))]];
const transactionColumns=[col('流水编号','transaction_no'),skuColumn,col('商品名称','product_name'),
  ['业务类型',row=>e(txn[row.transaction_type])],col('关联单据','reference_order_no'),col('货位','location_code'),
  num('变动前','before_quantity'),['实际变动',row=>'<span class="'+(row.change_quantity<0?'bad':row.change_quantity>0?'good':'')+'">'+(row.change_quantity>0?'+':'')+n(row.change_quantity)+'</span>','number'],
  num('变动后','after_quantity'),['预占变化',row=>n(row.before_reserved)+' → '+n(row.after_reserved),'number'],
  ['时间',row=>e(time(row.created_at))],col('操作人','operator')];
export function productForm(categories,product,after) {
  let key=crypto.randomUUID();
  formModal(product?'编辑商品':'新增商品',
    field('SKU 编码',input('sku_code',product?.sku_code,'required maxlength="50"'))+
    field('商品名称',input('name',product?.name,'required maxlength="200"'))+
    field('商品分类',select('category_id',[['','请选择分类'],...categories.map(row=>[row.id,row.name])],product?.category_id,'required'))+
    field('商品规格',input('specification',product?.specification,'maxlength="100"'))+
    field('单位',input('unit',product?.unit??'件','required maxlength="20"'))+
    field('安全库存',input('safety_stock',product?.safety_stock??0,'type="number" min="0" max="1000000000" required'))+
    field('成本价（元）',input('cost_price',product?.cost_price,'type="number" min="0" max="9999999999.99" step="0.01"'))+
    field('图片网址',input('image_url',product?.image_url,'type="url" maxlength="500"'))+
    field('商品描述',textarea('description',product?.description),true),
    values=>product ? api('/products/'+product.id,{method:'PUT',body:values}) : post('/products',values,key),
    product?'商品已更新':'商品已创建',after);
}
export async function productsPage(root,initial) {
  const categories=await all('/categories');
  const columns=[['图片',row=>pic(row.image_url)],skuColumn,col('商品名称','name'),col('分类','category_name'),
    col('规格','specification'),col('单位','unit'),num('总库存','quantity'),num('可用库存','available'),
    num('安全库存','safety_stock'),col('主要货位','primary_location'),['状态',row=>tag(row.status)],
    ['操作',row=>'<div class="inline">'+editBtn('编辑',row.id)+editBtn(row.status?'停用':'启用',row.id,'status')+editBtn('删除',row.id,'delete')+'</div>']];
  await listPage(root,{title:'SKU 商品列表',description:'维护商品档案，查询各货位库存及可用量。',endpoint:'/products',columns,
    fields:[['category_id','全部分类',categories.map(row=>[row.id,row.name])],['level','全部库存状态',levels],['status','全部商品状态',[[1,'正常'],[0,'停用']]]],
    actions:btn('新增商品',{action:'add',kind:'primary',graphic:'plus'}),initial,
    hook:(page,refresh)=>page.addEventListener('click',async event=>{
      const trigger=event.target.closest('[data-action]');
      if(!trigger)return;
      const [action,id]=trigger.dataset.action.split('-');
      if(action==='add')productForm(categories,null,refresh);
      if(!['edit','status','delete'].includes(action))return;
      await run(trigger,async()=>{
        const product=await api('/products/'+id);
        if(action==='edit')return productForm(categories,product,refresh);
        if(action==='delete'){
          if(!await confirmAction('删除商品',product.sku_code+' · '+product.name+'\n存在库存或业务关联的商品将停用。'))return;
          const result=await api('/products/'+id,{method:'DELETE'});
          toast(result.deleted?'商品已删除':'关联商品已停用');refresh();return;
        }
        const actionName=product.status?'停用':'启用';
        if(!await confirmAction(actionName+'商品',actionName+' '+product.sku_code+' · '+product.name+'？'))return;
        await api('/products/'+id+'/status',{method:'PATCH',body:{status:product.status?0:1}});
        toast('商品已'+actionName);refresh();
      });
    })
  });
}
export async function productPage(root,id,reload) {
  const [p,categories]=await Promise.all([api('/products/'+id),all('/categories')]);
  const positions=p.positions;
  root.innerHTML=head(p.name,p.sku_code,btn('返回商品列表',{href:'#products'})+btn('编辑商品',{kind:'primary',action:'edit'}))+
    '<div class="stack">'+panel('商品档案','<div class="panel-body">'+pic(p.image_url)+details([
    ['分类',p.category_name],['规格',p.specification],['单位',p.unit],['安全库存',n(p.safety_stock)],
    ['总库存',n(p.quantity)],['可用库存',n(p.available)],['预占库存',n(p.reserved_quantity)],['商品状态',p.status?'正常':'停用'],
    ['成本价',p.cost_price===null?'—':'¥'+n(p.cost_price)],['描述',p.description]
  ])+'</div>',tag(p.status))+
  '<div class="split equal">'+panel('货位库存分布',table(inventoryColumns.slice(3,-1),positions))+
  panel('库存变化趋势','<div class="chart" data-chart="trend"></div>')+'</div>'+
  '<div class="split equal">'+['inbound','outbound'].map(kind=>panel(kind==='inbound'?'最近入库':'最近出库',
    table([col('关联单据','reference_order_no'),num('数量','quantity'),['时间',x=>e(time(x.created_at))]],p.history[kind]))).join('')+'</div></div>';
  root.querySelector('[data-action=edit]').onclick=()=>productForm(categories,p,reload);
  chart(root.querySelector('[data-chart]'),stockTrend(p.trend));
}
export async function categoriesPage(root) {
  await listPage(root,{title:'商品分类',description:'按业务类别组织 SKU。',endpoint:'/categories',
    columns:[col('分类名称','name'),col('描述','description'),num('SKU 数量','product_count'),['操作',row=>editBtn('编辑',row.id)]],
    actions:btn('新增分类',{action:'add',kind:'primary',graphic:'plus'}),
    hook:(page,refresh)=>page.addEventListener('click',async event=>{
      const trigger=event.target.closest('[data-action]');
      if(!trigger)return;
      const [action,id]=trigger.dataset.action.split('-');
      if(!['add','edit'].includes(action))return;
      await run(trigger,async()=>{
        const category=id?(await all('/categories')).find(item=>String(item.id)===id):null;
        formModal(category?'编辑分类':'新增分类',
          field('分类名称',input('name',category?.name,'required maxlength="100"'),true)+
          field('描述',input('description',category?.description,'maxlength="255"'),true),
          body=>api('/categories'+(id?'/'+id:''),{method:id?'PUT':'POST',body}),'分类已保存',refresh);
      });
    })
  });
}
const adjustForm = (products,locations,after) => {
  let key=crypto.randomUUID();
  formModal('库存调整',
    field('SKU',select('product_id',[['','选择商品'],...products.map(row=>[row.id,row.sku_code+' · '+row.name])],'','required'),true)+
    field('货位',select('location_id',[['','选择货位'],...locations.map(row=>[row.id,row.location_code])],'','required'))+
    field('增减数量',input('change_quantity','','type="number" min="-100000000" max="100000000" required placeholder="负数表示减少"'))+
    field('调整原因',input('reason','','required maxlength="350"'),true)+
    '<label class="inline adjust-confirm"><input type="checkbox" required> 确认按盘点结果调整实际库存</label>',
    body=>post('/inventory/adjustments',body,key),'库存已调整，流水已生成',after);
};
export async function inventoryPage(root,initial) {
  const warehouse=(await api('/warehouses'))[0];
  const layout=warehouse?await api('/warehouses/'+warehouse.id+'/layout'):null;
  const aggregate=initial.view==='sku';
  await listPage(root,{title:'实时库存',description:'查看实际库存、预占库存及可分配库存。',
    endpoint:aggregate?'/inventory/summary':'/inventory',initial,
    columns:aggregate?[skuColumn,col('商品','name'),col('分类','category_name'),num('实际库存','quantity'),num('预占库存','reserved_quantity'),num('可用库存','available'),['状态',row=>tag(level(row))]]:inventoryColumns,
    fields:[...(aggregate?[]:[['zone_id','全部库区',(layout?.zones||[]).map(row=>[row.id,row.name])],
      ['location_id','全部货位',(layout?.locations||[]).map(row=>[row.id,row.location_code])]]),['level','全部库存状态',levels]],
    actions:btn(aggregate?'按货位查看':'按 SKU 汇总',{href:aggregate?'#inventory':'#inventory?view=sku'})+
      btn('库存调整',{action:'adjust',kind:'primary'}),
    hook:(page,refresh)=>{const trigger=page.querySelector('[data-action=adjust]');
      trigger.onclick=()=>run(trigger,async()=>{
        const products=await all('/products',{status:1});
        adjustForm(products,(layout?.locations||[]).filter(row=>row.status==='ACTIVE'),refresh);
      });
    }
  });
}
export const transactionsPage = root => listPage(root,{title:'库存流水',description:'追溯每笔实际库存和预占库存的变动。',
  endpoint:'/inventory/transactions',columns:transactionColumns,fields:[['type','全部业务类型',Object.entries(txn)]]});
export const alertsPage = root => listPage(root,{title:'库存预警',description:'查看可用库存低于安全库存的商品。',
  endpoint:'/inventory/alerts',columns:[skuColumn,col('商品名称','name'),num('实际库存','quantity'),num('可用库存','available'),
    num('安全库存','safety_stock'),num('库存缺口','shortage'),['预警等级',row=>tag(Number(row.available)===0?'SERIOUS':'LOW')]]});
export const logsPage = root => listPage(root,{title:'操作日志',description:'查询操作人、业务单据及关键操作时间。',
  endpoint:'/logs',columns:logColumns,fields:[['module','全部业务模块',Object.entries(modules)]]});
