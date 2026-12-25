import { api,post } from './api.js';
import { btn,col,confirmAction,details,e,empty,failure,head,icon,loading,n,num,panel,run,skuLink,table,tag,time } from './ui.js';
import { listPage } from './list.js';

const states={
  empty:['空货位','#e8edf5','#acbbcd'], normal:['正常占用','#c5dbff','#7ca8ed'],
  near:['接近满载','#ffdfad','#e5a252'], full:['已满','#ffc3c8','#e2818c'], disabled:['停用','#cbd3dc','#8d9bae']
};
function occupancy(slot) {
  if(slot.status!=='ACTIVE')return 'disabled';
  if(!Number(slot.quantity))return 'empty';
  const ratio=Number(slot.quantity)/slot.capacity;
  return ratio>=1?'full':ratio>=.8?'near':'normal';
}
function mapHtml(layout,route,finished=new Set(),selected) {
  const {warehouse,zones,locations,nodes,edges}=layout;
  const byId=new Map(nodes.map(node=>[node.id,node]));
  const positions=new Map((route?.stops??[]).map(stop=>[stop.location_id,stop.sequence]));
  const bg=['#eef4ff','#eaf7f3','#f2effc'];
  const view='-1 -1 '+(warehouse.width+2)+' '+(warehouse.height+2);
  const zoneMarkup=zones.map((z,i)=>'<g><rect x="'+z.x+'" y="'+z.y+'" width="'+z.width+'" height="'+z.height+'" rx="1.8" fill="'+bg[i%3]+'" stroke="#dce6f4" stroke-width=".35"/>'+
    '<text x="'+(z.x+2)+'" y="'+(z.y+5)+'" font-size="2.6" font-weight="700" fill="#405779">'+e(z.zone_code+' · '+z.name)+'</text></g>').join('');
  const aisles=edges.filter(edge=>edge.is_walkable&&byId.get(edge.from_node_id)?.is_walkable&&byId.get(edge.to_node_id)?.is_walkable)
    .map(edge=>{const a=byId.get(edge.from_node_id),b=byId.get(edge.to_node_id);
      return '<line x1="'+a.x+'" y1="'+a.y+'" x2="'+b.x+'" y2="'+b.y+'" stroke="#b7c5d8" stroke-width=".36" stroke-dasharray="1.05 .75"/>';
    }).join('');
  const racks=layout.racks.map(rack=>{
    const bins=locations.filter(slot=>slot.rack_id===rack.id);
    if(!bins.length)return '';
    const x=Math.min(...bins.map(slot=>slot.x))-4.1,y=Math.min(...bins.map(slot=>slot.y))-3.3;
    const w=Math.max(...bins.map(slot=>slot.x))-x+4.1,h=Math.max(...bins.map(slot=>slot.y))-y+3.3;
    return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="1" fill="#fbfcff" stroke="#aabbd2" stroke-width=".28"/>'+
      '<text x="'+x+'" y="'+(y+h+2.7)+'" font-size="2.15" fill="#526783">'+e(rack.rack_code)+'</text>';
  }).join('');
  const bins=locations.map(slot=>{
    const [label,fill,border]=states[occupancy(slot)], sequence=positions.get(slot.id);
    const itemLabel=slot.location_code+' · '+label;
    return '<g role="button" tabindex="0" aria-label="'+e(itemLabel)+'" class="slot '+(slot.id===selected?'selected':'')+'" data-slot="'+e(slot.id)+'">'+
      '<title>'+e(itemLabel)+' '+n(slot.quantity)+' / '+n(slot.capacity)+'</title>'+
      '<rect x="'+(slot.x-3.55)+'" y="'+(slot.y-2.6)+'" width="7.1" height="5.2" rx=".63" fill="'+fill+'" stroke="'+border+'" stroke-width=".26"/>'+
      '<text x="'+slot.x+'" y="'+(slot.y+.48)+'" text-anchor="middle" font-size="1.48" font-weight="650" fill="#2c435e">'+e(slot.location_code)+'</text>'+
      (sequence?'<circle cx="'+(slot.x+2.4)+'" cy="'+(slot.y-3.9)+'" r="1.63" fill="'+(finished.has(slot.id)?'#168259':'#1b4ed8')+'" stroke="#fff" stroke-width=".3"/>'+
        '<text x="'+(slot.x+2.4)+'" y="'+(slot.y-3.34)+'" text-anchor="middle" font-size="1.65" font-weight="700" fill="white">'+sequence+'</text>':'')+'</g>';
  }).join('');
  const points=route?.path?.map(point=>point.x+','+point.y).join(' ');
  const path=points?'<polyline data-route-path="true" points="'+e(points)+'" fill="none" stroke="#fff" stroke-width="1.9" stroke-linejoin="round"/>'+
    '<polyline points="'+e(points)+'" fill="none" stroke="#2459e0" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>':'';
  const stations=nodes.filter(node=>node.node_type==='STATION').map(node=>'<circle cx="'+node.x+'" cy="'+node.y+'" r="2.1" fill="#1746ae" stroke="#fff" stroke-width=".4"/>'+
    '<text x="'+(node.x+3.5)+'" y="'+(node.y+.75)+'" font-size="2.35" font-weight="700" fill="#203d6b">拣货起点 / 打包区</text>').join('');
  return '<svg class="map" viewBox="'+view+'" role="group" aria-label="交互式仓库地图"><rect x="0" y="0" width="'+warehouse.width+'" height="'+warehouse.height+
    '" rx="2" fill="#fff" stroke="#cdd8e8" stroke-width=".4"/>'+zoneMarkup+aisles+racks+path+stations+bins+'</svg>';
}
const legend=()=>'<div class="map-legend">'+Object.values(states).map(([label,fill,border])=>'<span><i class="swatch" style="background:'+fill+';border:1px solid '+border+'"></i>'+label+'</span>').join('')+'</div>';
function bindMap(root,onSlot) {
  function click(event) {
    if(event.type==='keydown'&&!['Enter',' '].includes(event.key))return;
    const slot=event.target.closest('[data-slot]');
    if(!slot)return;
    event.preventDefault();
    root.querySelector('.selected')?.classList.remove('selected');
    slot.classList.add('selected');
    onSlot(Number(slot.dataset.slot));
  }
  root.addEventListener('click',click);
  root.addEventListener('keydown',click);
}
async function locationPanel(target,id) {
  const request=String(id);
  target.dataset.loadingLocation=request;
  target.innerHTML=loading('正在打开货位');
  try{
    const [location,items]=await Promise.all([api('/locations/'+id),api('/locations/'+id+'/inventory')]);
    if(target.dataset.loadingLocation!==request)return;
    target.innerHTML=details([['货位编码',location.location_code],['所属库区',location.zone_name],
      ['货架',location.rack_code],['使用量',n(location.quantity)+' / '+n(location.capacity)+' 件'],
      ['容量利用率',n(100*Number(location.quantity)/location.capacity)+'%'],['状态',states[occupancy(location)][0]]])+
      table([['SKU',row=>skuLink(row.product_id,row.sku_code)],col('商品','product_name'),num('实际量','quantity'),num('可用量','available')],items,'该货位暂无库存');
  }catch(error){if(target.dataset.loadingLocation===request)target.innerHTML=failure(error);}
}
export async function warehousePage(root,initial) {
  const warehouse=(await api('/warehouses'))[0];
  if(!warehouse){root.innerHTML=head('仓库布局')+empty('尚未配置仓库');return;}
  const layout=await api('/warehouses/'+warehouse.id+'/layout');
  const selected=Number(initial.location)||null;
  root.innerHTML=head('仓库布局','点击任一货位，查看容量、库存和商品档案。',btn('货位列表',{href:'#locations'}))+
    '<div class="warehouse-grid">'+panel(warehouse.name,'<div class="map-wrap">'+mapHtml(layout,null,new Set(),selected)+'</div>'+legend(),
      '<span class="date-pill">'+e(warehouse.warehouse_code)+' · '+layout.locations.length+' 个货位</span>')+
    panel('货位详情','<div class="map-detail">'+empty('在地图中选择货位')+'</div>')+'</div>';
  const target=root.querySelector('.map-detail');
  bindMap(root.querySelector('.map-wrap'),id=>locationPanel(target,id));
  if(selected)await locationPanel(target,selected);
}
export async function locationsPage(root) {
  const warehouse=(await api('/warehouses'))[0];
  const layout=warehouse?await api('/warehouses/'+warehouse.id+'/layout'):null;
  await listPage(root,{title:'货位管理',description:'查询主仓库的库区、货架位置和货位容量。',endpoint:'/locations',
    fields:[['zone_id','全部库区',(layout?.zones||[]).map(zone=>[zone.id,zone.name])]],
    actions:btn('打开仓库地图',{href:'#warehouse',graphic:'warehouse'}),
    columns:[col('货位编码','location_code'),col('库区','zone_name'),col('货架','rack_code'),
      ['坐标 (米)',row=>n(row.x)+', '+n(row.y)],num('实际库存','quantity'),num('预占数量','reserved_quantity'),num('容量','capacity'),
      ['利用率',row=>n(Number(row.quantity)*100/row.capacity)+'%'],['状态',row=>e(states[occupancy(row)][0])],
      ['操作',row=>btn('地图定位',{href:'#warehouse?location='+row.id,kind:'link'})]]
  });
}
function analysis(task) {
  const route=task.route;
  const groups=new Map();
  for(const item of task.items){
    const group=groups.get(item.location_id)||[];
    group.push(item);groups.set(item.location_id,group);
  }
  const stops=route?.stops??[...groups].map(([location_id,items],index)=>({location_id,location_code:items[0].location_code,sequence:index+1}));
  const finished=new Set(stops.filter(stop=>groups.get(stop.location_id).every(item=>item.status==='COMPLETED')).map(stop=>stop.location_id));
  return {stops,groups,finished};
}
function routeDetails(task,info) {
  const route=task.route, progress=task.total_quantity?100*task.picked/task.total_quantity:0;
  const metrics=route?details([
    ['拣货点',n(route.stops.length)],['商品数量',n(task.total_quantity)],['优化率',n(route.improvement)+'%'],
    ['基线距离',n(route.baselineDistance)+' m'],['规划距离',n(route.optimizedDistance)+' m'],['节省距离',n(route.savings)+' m']
  ]):details([['拣货点',n(info.stops.length)],['商品数量',n(task.total_quantity)]]);
  const order=info.stops.map((stop,index)=>{
    const items=info.groups.get(stop.location_id);
    return '<div class="route-stop"><div class="inline"><span class="route-sequence">'+(index+1)+'</span><strong>'+e(stop.location_code)+'</strong>'+
      (info.finished.has(stop.location_id)?tag('COMPLETED'):task.status==='IN_PROGRESS'?
        btn('标记完成',{action:'complete-'+stop.location_id,kind:'link'}):'')+'</div>'+
      '<p>'+items.map(item=>skuLink(item.product_id,item.sku_code)+' × '+n(item.required_quantity)).join(' · ')+'</p>'+
      (route?'<p>上一段 '+n(route.segments[index].distance)+' m</p>':'')+'</div>';
  }).join('');
  return '<div class="panel-body">'+metrics+(route?'<p class="form-summary">算法 '+e(route.algorithm)+'</p>'+
    '<p class="form-summary">基线 '+e(route.baselineOrder.join(' → '))+'</p>':'')+
    '<p class="form-summary">已拣 '+n(task.picked)+' / '+n(task.total_quantity)+' 件 · '+info.finished.size+' / '+info.stops.length+' 个货位</p>'+
    '<div class="bar" role="progressbar" aria-label="拣货完成率" aria-valuenow="'+progress+'"><span style="width:'+progress+'%"></span></div></div>'+
    '<div class="route-stops">'+(route?'<div class="route-stop"><strong>起点 · 拣货站</strong></div>':'')+order+
    (route?'<div class="route-stop"><strong>终点 · 打包区</strong><p>返回 '+n(route.segments.at(-1).distance)+' m</p></div>':'')+'</div>';
}
export async function pickingPage(root,taskId,reload,initial={}) {
  const page=Number(initial.page)||1, filter=initial.status||'OPEN', params=new URLSearchParams({page,limit:12});
  if(filter!=='ALL')params.set('status',filter);
  const tasks=await api('/picking/tasks?'+params);
  const selected=taskId??tasks.items.find(item=>['PENDING','IN_PROGRESS'].includes(item.status))?.id??tasks.items[0]?.id;
  const task=selected?await api('/picking/'+selected+'/route'):null;
  const layout=task?await api('/warehouses/'+task.warehouse_id+'/layout'):null;
  const queryFor=(number,status=filter)=>'?'+new URLSearchParams({page:number,status});
  const taskList=tasks.items.map(item=>'<a class="task-card '+(item.id===selected?'active':'')+'" href="#picking/'+item.id+e(queryFor(page))+'">'+
    '<strong>'+e(item.order_no)+'</strong>'+tag(item.status)+'<small>'+n(item.sku_count)+' 种 SKU · '+n(item.total_quantity)+' 件</small><small>'+e(time(item.created_at))+'</small></a>').join('');
  const list=panel('拣货任务','<div class="map-legend"><a href="#picking">待处理</a><a href="#picking'+e(queryFor(1,'ALL'))+'">全部</a><a href="#picking'+e(queryFor(1,'PENDING'))+'">待拣货</a><a href="#picking'+e(queryFor(1,'IN_PROGRESS'))+'">拣货中</a></div>'+
    '<div class="task-list">'+(taskList||empty('暂无任务'))+'</div><div class="map-legend">'+
    (page>1?'<a href="#picking'+e(queryFor(page-1))+'">上一页</a>':'')+'<span>'+page+' / '+Math.max(1,Math.ceil(tasks.total/12))+'</span>'+
    (page*12<tasks.total?'<a href="#picking'+e(queryFor(page+1))+'">下一页</a>':'')+'</div>');
  if(!task){root.innerHTML=head('智能拣货')+'<div class="split">'+list+panel('任务详情',empty('选择一项拣货任务'))+'</div>';return;}
  const info=analysis(task), active=['PENDING','IN_PROGRESS'].includes(task.status);
  const controls=(active?btn(task.route?'重新规划':'规划路线',{action:'plan',kind:'primary',graphic:'route'}):'')+
    (task.status==='PENDING'&&task.route?btn('开始拣货',{action:'start'}):'')+
    (task.status==='IN_PROGRESS'&&info.stops.every(stop=>info.finished.has(stop.location_id))?btn('确认拣货完成',{action:'confirm',kind:'primary'}):'');
  root.innerHTML=head('智能拣货','规划通道路线，按货位更新拣货进度。',btn('查看出库单',{href:'#outbound/'+task.outbound_order_id}))+
    '<div class="plan-grid">'+list+panel('仓库路线','<div class="map-wrap">'+mapHtml(layout,task.route,info.finished)+'</div>'+legend()+
      '<div class="map-detail" hidden></div>','<div class="map-toolbar">'+controls+'</div>')+
    panel('路线分析',routeDetails(task,info),tag(task.status),'route-panel')+'</div>';
  const target=root.querySelector('.map-detail');
  bindMap(root.querySelector('.map-wrap'),id=>{target.hidden=false;locationPanel(target,id);});
  root.addEventListener('click',async event=>{
    const trigger=event.target.closest('[data-action]');
    if(!trigger)return;
    const [action,locationId]=trigger.dataset.action.split('-');
    const taskUrl='/picking/'+selected,orderUrl='/outbound-orders/'+task.outbound_order_id;
    if(action==='plan')run(trigger,()=>post(taskUrl+'/plan-route'),'路线已规划',()=>{if(!taskId)location.hash='#picking/'+selected;else reload();});
    if(action==='start'&&await confirmAction('开始拣货','确认已准备按路线执行拣货？')){
      run(trigger,()=>post(orderUrl+'/start-picking'),'拣货已开始',reload);
    }
    if(action==='complete'&&await confirmAction('确认货位拣货','确认已取齐该货位的所有商品？')){
      run(trigger,()=>post(taskUrl+'/complete-location',{location_id:Number(locationId)}),'货位进度已更新',reload);
    }
    if(action==='confirm'&&await confirmAction('确认拣货完成','订单将进入待出库确认状态。')){
      run(trigger,()=>post(orderUrl+'/confirm-picking'),'拣货已完成',()=>{location.hash='#outbound/'+task.outbound_order_id;});
    }
  });
}
