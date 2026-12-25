import { api } from './api.js';
import { btn,e,failure,formData,head,input,loading,pager,select,table } from './ui.js';
export async function listPage(root,{title,description,endpoint,columns,fields=[],actions='',initial={},hook}) {
  const state={page:1,limit:20,...initial};
  root.innerHTML=head(title,description,actions)+'<section class="panel"><form class="toolbar">'+
    input('q',state.q??'','type="search" placeholder="搜索关键词" aria-label="搜索关键词" maxlength="100"')+
    fields.map(([name,label,values])=>select(name,[['',label],...values],state[name], 'aria-label="'+e(label)+'"')).join('')+
    btn('查询',{type:'submit',graphic:'search'})+btn('清空',{action:'reset'})+'</form><div data-results></div></section>';
  const form=root.querySelector('form'), results=root.querySelector('[data-results]');
  let request;
  async function refresh() {
    request?.abort();
    request=new AbortController();
    const current=request;
    results.innerHTML=loading();
    try {
      const data=await api(endpoint+'?'+new URLSearchParams(state),{signal:current.signal});
      if(current.signal.aborted || !results.isConnected)return;
      results.innerHTML=table(columns,data.items,'没有符合条件的记录')+pager(data);
    } catch(error) { if(error.name!=='AbortError')results.innerHTML=failure(error); }
  }
  form.onsubmit=event=>{event.preventDefault();Object.assign(state,formData(form),{page:1});refresh();};
  form.querySelector('[data-action="reset"]').onclick=()=>{
    for(const control of form.elements)if(control.name)control.value='';
    form.requestSubmit();
  };
  results.addEventListener('change',event=>{
    if(event.target.name==='limit'){state.limit=event.target.value;state.page=1;refresh();}
  });
  root.addEventListener('click',event=>{
    const page=event.target.closest('[data-page]');
    if(page && !page.disabled){state.page=Number(page.dataset.page);refresh();}
  });
  hook?.(root,refresh);
  await refresh();
}
