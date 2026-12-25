const palette=['#295fe6','#51a1f7','#27aa8a','#8d79db','#efab55','#798ea9'];
const common={color:palette,textStyle:{fontFamily:'Inter, Microsoft YaHei, sans-serif',color:'#52647c'},animationDuration:250,
  tooltip:{confine:true,backgroundColor:'#172740',borderWidth:0,textStyle:{color:'white',fontSize:12}}};
export function chart(element,option) {
  if (!element?.isConnected || !window.echarts) return;
  if (!option) {
    element.innerHTML='<div class="chart-empty">暂无可绘制的数据</div>';
    return;
  }
  const instance=window.echarts.init(element);
  instance.setOption({...common,...option});
  const observer=new ResizeObserver(()=>{
    if(element.isConnected)instance.resize();
    else { observer.disconnect();instance.dispose(); }
  });
  observer.observe(element);
}
const axis={axisLine:{lineStyle:{color:'#e0e8f5'}},axisTick:{show:false},axisLabel:{color:'#677a93',fontSize:11}};
export function trendOption(data) {
  if (!data.some(item=>item.inbound||item.outbound))return null;
  return {
    tooltip:{...common.tooltip,trigger:'axis'},legend:{top:2,right:18,icon:'circle',itemWidth:8,itemHeight:8,textStyle:{fontSize:11,color:'#52647c'}},
    grid:{left:12,right:22,top:39,bottom:8,containLabel:true},
    xAxis:{type:'category',...axis,data:data.map(item=>item.day.slice(5).replace('-','/')),boundaryGap:false},
    yAxis:{type:'value',...axis,splitLine:{lineStyle:{color:'#eaf0f7',type:'dashed'}},minInterval:1},
    series:[['入库量','inbound','#2d65ed'],['出库量','outbound','#14a789']].map(([name,key,color])=>({
      name,type:'line',data:data.map(item=>item[key]),smooth:.23,symbol:'circle',symbolSize:6,
      itemStyle:{color,borderColor:'#fff',borderWidth:1},lineStyle:{color,width:2.5},
      areaStyle:key==='inbound'?{color:'#2d65ed',opacity:.07}:undefined
    }))
  };
}
export function donut(data) {
  const valid=data.filter(item=>Number(item.quantity)>0);
  if (!valid.length)return null;
  const sum=valid.reduce((total,item)=>total+Number(item.quantity),0);
  return {
    tooltip:{...common.tooltip,trigger:'item',formatter:'{b}<br/>{c} · {d}%'},
    title:[{text:sum.toLocaleString('zh-CN'),left:'28%',top:'40%',textAlign:'center',textStyle:{fontSize:22,fontWeight:700,color:'#162338'}},
      {text:'库存总量',left:'28%',top:'53%',textAlign:'center',textStyle:{fontSize:10,fontWeight:400,color:'#66788f'}}],
    legend:{orient:'vertical',right:'4%',top:'middle',icon:'circle',itemWidth:8,itemHeight:8,itemGap:12,textStyle:{fontSize:11}},
    series:[{type:'pie',radius:['49%','71%'],center:['28%','49%'],label:{show:false},itemStyle:{borderColor:'#fff',borderWidth:2},
      data:valid.map(({name,quantity})=>({name,value:Number(quantity)}))}]
  };
}
export function horizontal(data) {
  if(!data.some(item=>Number(item.quantity)>0))return null;
  return { tooltip:{...common.tooltip,trigger:'axis'},grid:{left:10,right:23,top:8,bottom:10,containLabel:true},
    xAxis:{type:'value',...axis,splitLine:{lineStyle:{color:'#edf2f8',type:'dashed'}}},
    yAxis:{type:'category',...axis,inverse:true,data:data.map(item=>item.name)},
    series:[{type:'bar',name:'数量',data:data.map(item=>Number(item.quantity)),barMaxWidth:16,
      itemStyle:{color:'#4a7af2',borderRadius:[0,3,3,0]}}] };
}
export function stockTrend(data) {
  if (!data.length) return null;
  return {
    tooltip:{...common.tooltip,trigger:'axis'},
    grid:{left:12,right:20,top:18,bottom:11,containLabel:true},
    xAxis:{type:'category',...axis,data:data.map(row=>row.day.slice(5))},
    yAxis:{type:'value',...axis,minInterval:1,splitLine:{lineStyle:{color:'#edf2f8',type:'dashed'}}},
    series:[{type:'line',name:'期末库存',data:data.map(row=>row.quantity),step:'end',symbolSize:6,
      lineStyle:{width:2},areaStyle:{opacity:.08}}]
  };
}
