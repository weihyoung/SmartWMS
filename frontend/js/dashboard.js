import { api } from './api.js';
import { btn,col,e,head,icon,modules,n,num,operations,panel,table,tag,time } from './ui.js';
import { chart,donut,horizontal,trendOption } from './charts.js';
const metric = (name,value,note,graphic,color='') => '<article class="panel metric"><div class="metric-top"><span class="metric-icon '+color+'">'+icon(graphic)+'</span>'+e(name)+'</div><div class="metric-value">'+e(value)+'</div><div class="metric-note">'+note+'</div></article>';
export const utilization = capacity => '<div class="capacity-top"><strong>'+n(capacity.utilization)+'%</strong><span>'+n(capacity.occupied)+' / '+n(capacity.capacity)+' 件容量</span></div>'+
  '<div class="bar" role="progressbar" aria-label="仓库容量利用率" aria-valuenow="'+Math.min(100,capacity.utilization)+'"><span style="width:'+Math.min(100,capacity.utilization)+'%"></span></div>'+
  '<div class="capacity-meta"><span><b>'+n(capacity.used_count)+'</b>占用货位</span><span><b>'+n(capacity.empty_count)+'</b>空闲货位</span><span><b>'+n(capacity.full_count)+'</b>满载货位</span></div>';
export const logColumns = [
  ['时间',row=>e(time(row.created_at))],['模块',row=>e(modules[row.module]||row.module)],
  ['操作',row=>e(operations[row.operation_type]||row.operation_type)],col('单据 / 对象','reference_id'),
  col('操作说明','description'),col('操作人','operator')
];
function delta(today, yesterday) {
  const change=today-yesterday;
  return '较昨日 <span class="'+(change>0?'good':change<0?'bad':'')+'">'+(change>0?'+':'')+n(change)+'</span> 件';
}
export async function dashboard(root,reload) {
  const [sum,trend,dist,recent]=await Promise.all([
    api('/dashboard/summary'),api('/dashboard/inbound-outbound-trend'),
    api('/dashboard/inventory-distribution'),api('/dashboard/recent-activities')
  ]);
  const tasks=[
    ['待验收入库单',sum.inbound.PENDING_RECEIPT,'#inbound?status=PENDING_RECEIPT'],['待上架入库单',sum.inbound.PENDING_PUTAWAY,'#inbound?status=PENDING_PUTAWAY'],
    ['待拣货出库单',sum.outbound.PENDING_PICKING,'#outbound?status=PENDING_PICKING'],['待出库确认',sum.outbound.PENDING_SHIPMENT,'#outbound?status=PENDING_SHIPMENT'],
    ['低库存预警',sum.alerts,'#alerts']
  ];
  root.innerHTML=head('仓储工作台','查看库存、出入库和待办任务的最新状态。',
    btn('刷新',{action:'refresh',graphic:'refresh'})+btn('创建入库单',{href:'#inbound/new',kind:'primary',graphic:'plus'}))+
    '<div class="stack"><div class="metrics">'+
    metric('SKU 总数',n(sum.sku_count),'当前启用的商品','box')+
    metric('库存总量',n(sum.quantity),'有效货位实际库存','layers')+
    metric('今日入库量',n(sum.today.inbound),delta(sum.today.inbound,sum.yesterday.inbound),'inbound','green')+
    metric('今日出库量',n(sum.today.outbound),delta(sum.today.outbound,sum.yesterday.outbound),'outbound')+
    metric('仓库利用率',n(sum.capacity.utilization)+'%','实际库存 / 货位总容量','warehouse','violet')+
    metric('待处理订单',n(sum.pending),'待办入库和出库单','clock','orange')+
    '</div><div class="split">'+
    panel('近七日出入库趋势','<div class="chart" data-chart="trend"></div>','<span class="date-pill">'+icon('calendar')+' 近 7 日</span>')+
    panel('库存分类分布','<div class="chart" data-chart="category"></div>')+
    '</div><div class="split">'+
    panel('仓库容量利用率','<div class="panel-body">'+utilization(sum.capacity)+'</div>',btn('仓库布局',{href:'#warehouse',kind:'link',graphic:'arrow'}))+
    panel('待处理事项','<div class="panel-body">'+tasks.map(([label,count,url],i)=>
      '<a class="task-row" href="'+url+'"><span class="task-dot '+(i===4?'warn':'')+'"></span>'+label+'<strong>'+n(count)+'</strong>'+icon('chevron')+'</a>').join('')+'</div>')+
    '</div><div class="split">'+
    panel('最近业务记录',table([...logColumns.slice(0,4),num('商品数量','business_quantity'),
      ['单据状态',row=>row.business_status?tag(row.business_status):'—']],recent),btn('全部日志',{href:'#logs',kind:'link'}))+
    panel('库区库存分布','<div class="chart short" data-chart="zones"></div>')+'</div></div>';
  root.querySelector('[data-action=refresh]').onclick=reload;
  chart(root.querySelector('[data-chart=trend]'),trendOption(trend));
  chart(root.querySelector('[data-chart=category]'),donut(dist.categories));
  chart(root.querySelector('[data-chart=zones]'),horizontal(dist.zones));
}
export async function analytics(root) {
  const [inventory,use,work]=await Promise.all([api('/analytics/inventory'),api('/analytics/warehouse-utilization'),api('/analytics/operations')]);
  root.innerHTML=head('运营分析','库存结构、仓库效率和近 28 日出入库表现。')+
    '<div class="stack"><div class="metrics">'+metric('库存金额',inventory.inventory_value===null?'—':'¥'+n(inventory.inventory_value),
      Number(inventory.unpriced_quantity)>0?n(inventory.unpriced_quantity)+' 件无成本资料':'按已录入成本计价','box')+
    metric('低库存 SKU',n(inventory.alerts),'低于安全库存','layers','orange')+
    metric('货位使用率',n(use.usage_rate)+'%','已占用货位 / 总货位','warehouse','violet')+
    metric('平均拣货距离',use.average_distance===null?'—':n(use.average_distance)+' m',n(use.plans)+' 个已规划任务','route')+
    metric('合计节省距离',use.distance_saved===null?'—':n(use.distance_saved)+' m','与相同起止点的基线相比','route','green')+
    metric('已处理单据',n(work.orders.reduce((sum,item)=>sum+item.count,0)),work.orders.map(item=>modules[item.type]+' '+item.count).join(' / '),'log')+
    '</div><div class="split equal">'+panel('库存分类占比','<div class="chart" data-chart="categories"></div>')+
    panel('各库区库存','<div class="chart" data-chart="zones"></div>')+'</div><div class="split equal">'+
    panel('每日出入库量','<div class="chart" data-chart="daily"></div>')+panel('每周出入库量','<div class="chart" data-chart="weekly"></div>')+
    '</div><div class="split equal">'+panel('库存量前十 SKU','<div class="chart tall" data-chart="top"></div>')+
    panel('业务变化量占比','<div class="chart" data-chart="types"></div>')+'</div></div>';
  const plots={categories:donut(inventory.categories),zones:horizontal(inventory.zones),daily:trendOption(work.daily),
    weekly:trendOption(work.weekly),top:horizontal(inventory.top),types:donut(work.types.map(item=>({...item,name:({INBOUND:'采购与其他入库',RETURN:'退货入库',OUTBOUND:'出库',ADJUSTMENT:'库存调整'})[item.type]})))};
  for(const [name,option] of Object.entries(plots))chart(root.querySelector('[data-chart='+name+']'),option);
}
