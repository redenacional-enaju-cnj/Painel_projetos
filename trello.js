/* ENAJU — leitura local da exportação de um quadro do Trello. */
'use strict';
(() => {
  const LIMIT=30*1024*1024, PAGE_SIZE=30;
  const TRELLO_HOME='https://trello.com/';
  const dateFormat=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
  const integer=new Intl.NumberFormat('pt-BR');
  const state={board:null,query:'',list:'',flag:'',page:1,message:'',error:false,busy:false};
  let loadId=0, refresh=null;
  const plain=(value,max=500)=>typeof value==='string'?value.trim().slice(0,max):'';
  const norm=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const time=value=>typeof value==='string'&&value?Date.parse(value):NaN;
  const dueText=value=>Number.isFinite(value)?dateFormat.format(value):'Sem prazo';

  function trelloLink(value,kind) {
    const re=kind==='board'?/^\/b\/[A-Za-z0-9]+(?:\/[A-Za-z0-9_-]+)?\/?$/:/^\/c\/[A-Za-z0-9]+(?:\/[^/]+)?\/?$/;
    try {
      const url=new URL(value);
      return url.origin==='https://trello.com'&&!url.username&&!url.password&&re.test(url.pathname)
        ? url.origin+url.pathname : '';
    } catch { return ''; }
  }

  function parseBoard(raw) {
    if(!raw||typeof raw!=='object'||!Array.isArray(raw.cards)||!Array.isArray(raw.lists)||
        !plain(raw.name)||!raw.lists.every(list=>list&&typeof list.id==='string'&&typeof list.name==='string')||
        !raw.cards.every(card=>card&&typeof card.name==='string'&&typeof card.idList==='string')) {
      throw new Error('O arquivo não é uma exportação JSON de um quadro do Trello.');
    }
    const lists=raw.lists.filter(l=>!l.closed).sort((a,b)=>(a.pos??0)-(b.pos??0));
    const listMap=new Map(lists.map(l=>[l.id,plain(l.name)||'Sem título']));
    const members=new Map((Array.isArray(raw.members)?raw.members:[]).filter(m=>m&&typeof m.id==='string')
      .map(m=>[m.id,plain(m.fullName,120)||plain(m.username,120)]));
    const labels=new Map((Array.isArray(raw.labels)?raw.labels:[]).filter(l=>l&&typeof l.id==='string').map(l=>[l.id,plain(l.name,80)]));
    const cards=raw.cards.filter(c=>!c.closed&&listMap.has(c.idList)).map(c=>{
      const list=listMap.get(c.idList);
      const names=Array.isArray(c.idMembers)?c.idMembers.filter(id=>typeof id==='string').map(id=>members.get(id)||'Membro não identificado'):[];
      const tags=[...(Array.isArray(c.labels)?c.labels.filter(Boolean).map(l=>plain(l.name,80)):[]),
        ...(Array.isArray(c.idLabels)?c.idLabels.map(id=>labels.get(id)):[])].filter(Boolean);
      const name=plain(c.name)||'Cartão sem título';
      return {name,list,listId:c.idList,due:time(c.due),names:[...new Set(names)],
        tags:[...new Set(tags)],urgent:tags.some(t=>norm(t)==='urgente'),complete:c.dueComplete===true||/^(concluid[oa]s?|feito|done|finalizado)$/.test(norm(list)),
        sei:[...new Set(name.match(/\b\d{1,6}\s*\/\s*\d{4}\b/g)||[])],
        url:trelloLink(c.shortUrl,'card')||trelloLink(c.url,'card'),pos:Number(c.pos)||0};
    });
    return {name:plain(raw.name),url:trelloLink(raw.shortUrl,'board')||trelloLink(raw.url,'board'),
      activity:time(raw.dateLastActivity),lists:[...listMap],cards,excluded:raw.cards.length-cards.length};
  }

  const isLate=(c,now)=>!c.complete&&Number.isFinite(c.due)&&c.due<now;
  function stats(board,now) {
    const open=board.cards.filter(c=>!c.complete);
    return {total:board.cards.length,open:open.length,urgent:open.filter(c=>c.urgent).length,
      late:open.filter(c=>isLate(c,now)).length,
      withoutBoth:open.filter(c=>!Number.isFinite(c.due)&&!c.names.length).length};
  }
  function matchCard(card,now) {
    const query=norm(state.query.trim());
    return (!state.list||card.listId===state.list)&&(!query||norm([card.name,card.list,...card.names,...card.tags].join(' ')).includes(query))&&
      (state.flag==='urgent'?card.urgent&&!card.complete:state.flag==='late'?isLate(card,now):
        state.flag==='unassigned'?!card.complete&&!card.names.length:state.flag==='nodue'?!card.complete&&!Number.isFinite(card.due):
        state.flag==='complete'?card.complete:state.flag==='open'?!card.complete:true);
  }
  const cardLink=(href,label,classes='')=>'<a'+(classes?' class="'+classes+'"':'')+' href="'+escape(href)+'" target="_blank" rel="noopener noreferrer">'+escape(label)+'</a>';
  const metric=(label,count)=>'<div class="trello-metric"><strong>'+integer.format(count)+'</strong><span>'+label+'</span></div>';
  const statusText=c=>c.complete?'Concluído':'Em acompanhamento';
  function readPayload(payload) {
    if(payload.length>LIMIT) throw new Error('O JSON excede o limite de 30 MB para leitura local.');
    let raw;
    try { raw=JSON.parse(payload.replace(/^\uFEFF/,'')); }
    catch { throw new Error('Não foi possível ler o JSON. Use a opção “Exportar como JSON” do Trello.'); }
    state.board=parseBoard(raw);
    Object.assign(state,{query:'',list:'',flag:'',page:1,message:'Quadro carregado no navegador.',error:false});
  }
  function cardRow(c,now,seiIndex) {
    const linked=[...new Map(c.sei.map(n=>seiIndex.get(n.replace(/\s/g,''))).filter(Boolean).map(item=>[item.id,item])).values()];
    const dueClass=isLate(c,now)?' class="trello-late"':'';
    const actions=linked.map(item=>'<button type="button" class="text-button" data-action="detail-sei" data-id="'+escape(item.id)+'" aria-label="Ver detalhes do SEI '+escape(item.number)+'">'+escape(item.number)+'</button>');
    const markers=[...(c.urgent?['<span class="badge trello-urgent">Urgente</span>']:[]),...(c.complete?['<span class="badge neutral">'+statusText(c)+'</span>']:[])];
    return '<tr><td><strong>'+(c.url?cardLink(c.url,c.name):escape(c.name))+'</strong>'+ (markers.length?'<div class="trello-markers">'+markers.join(' ')+'</div>':'')+
      '</td><td>'+escape(c.list)+'</td><td>'+escape(c.names.join(', ')||'Não atribuído')+'</td><td'+dueClass+'>'+escape(dueText(c.due))+
      (isLate(c,now)?'<small>Data passada sem baixa</small>':'')+'</td><td>'+(actions.length?actions.join(' '):'—')+'</td></tr>';
  }

  function mount(root,seiItems=[]) {
    const seiIndex=new Map(seiItems.map(s=>[String(s.number??'').replace(/\s/g,''),s]));
    root.innerHTML='<section class="trello-view" aria-labelledby="trello-heading"><div class="toolbar"><div>'+
      '<h2 class="section-title" id="trello-heading">Trello</h2><p>Acompanhe os cartões do quadro da ENAJU em uma vista de leitura.</p></div>'+
      '<div class="toolbar-right" data-trello-actions><input type="file" data-trello-file accept=".json,application/json" hidden>'+
      '<button type="button" class="btn btn-solid" data-trello-pick>Importar JSON do Trello</button>'+
      '<button type="button" class="btn btn-outline" data-trello-toggle aria-controls="trello-paste" aria-expanded="false">Colar JSON</button>'+
      '<button type="button" class="btn btn-outline" data-trello-clear hidden>Limpar importação</button>'+
      '<span data-trello-link></span></div></div>'+
      '<p class="trello-message" role="status" aria-live="polite" data-trello-message hidden></p>'+
      '<section class="panel trello-intro" id="trello-paste" data-trello-paste hidden><div class="field full">'+
      '<label for="trello-paste-value">JSON exportado do Trello</label><textarea id="trello-paste-value" rows="5" autocomplete="off" spellcheck="false"></textarea></div>'+
      '<div class="form-actions"><button type="button" class="btn btn-solid" data-trello-read>Carregar dados nesta aba</button></div></section>'+
      '<section class="panel trello-intro" data-trello-intro><h3>Como trazer o quadro para o painel</h3>'+
      '<p>No quadro privado da ENAJU, abra <strong>Menu → Imprimir, exportar e compartilhar → Exportar como JSON</strong>. Depois, selecione o arquivo ou cole o conteúdo nesta aba.</p>'+
      '<p>O conteúdo fica na memória desta página e desaparece ao recarregar. Nada é enviado ao GitHub ou ao Trello. A leitura não é automática e o Trello continua exigindo acesso ao abrir seus links.</p></section>'+
      '<section data-trello-loaded hidden><div class="trello-board-meta" data-trello-meta></div><div class="trello-metrics" data-trello-metrics></div>'+
      '<section class="panel trello-cards" aria-label="Cartões importados"><div class="filterbar trello-filters">'+
      '<label>Busca<input data-trello-query type="search" placeholder="Cartão, SEI ou membro"></label>'+
      '<label>Lista<select data-trello-list></select></label>'+
      '<label>Situação<select data-trello-flag><option value="">Todas</option><option value="open">Em acompanhamento</option><option value="urgent">Urgentes</option>'+
      '<option value="late">Data passada sem baixa</option><option value="unassigned">Sem membro atribuído</option><option value="nodue">Sem data de entrega</option><option value="complete">Concluídos</option></select></label></div>'+
      '<div data-trello-results></div></section><p class="footnote trello-footnote">As datas são exibidas no horário de Brasília. Data passada sem baixa no Trello não comprova atraso da entrega. O vínculo com SEI é feito pelo número no título do cartão e só aparece se o processo consta no painel.</p></section></section>';

    const q=s=>root.querySelector('[data-trello-'+s+']');
    const file=q('file'),pick=q('pick'),clear=q('clear'),search=q('query'),listFilter=q('list'),flag=q('flag');
    const paste=q('paste'),toggle=q('toggle'),value=paste.querySelector('textarea');
    function showPaste(open) {
      paste.hidden=!open;
      toggle.setAttribute('aria-expanded',String(open));
      if(open) value.focus(); else value.value='';
    }
    function paintRows() {
      const board=state.board;
      if(!board) return;
      const now=Date.now();
      const sortKey=c=>isLate(c,now)?0:c.urgent&&!c.complete?1:!c.complete?2:3;
      const filtered=board.cards.filter(c=>matchCard(c,now)).sort((a,b)=>sortKey(a)-sortKey(b)||
        (Number.isFinite(a.due)?a.due:Infinity)-(Number.isFinite(b.due)?b.due:Infinity)||a.pos-b.pos);
      const pages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));
      state.page=Math.min(pages,state.page);
      const first=(state.page-1)*PAGE_SIZE;
      const table=filtered.length?'<div class="trello-table-wrap" tabindex="0" role="region" aria-label="Tabela de cartões"><table class="data-table trello-table">'+
        '<thead><tr><th scope="col">Cartão</th><th scope="col">Lista</th><th scope="col">Membro atribuído</th><th scope="col">Data de entrega</th><th scope="col">SEI no painel</th></tr></thead>'+
        '<tbody>'+filtered.slice(first,first+PAGE_SIZE).map(c=>cardRow(c,now,seiIndex)).join('')+'</tbody></table></div>':'<p class="trello-empty">Nenhum cartão para esses filtros.</p>';
      const range=filtered.length?' · '+integer.format(first+1)+'–'+integer.format(Math.min(first+PAGE_SIZE,filtered.length)):'';
      q('results').innerHTML='<p class="trello-count" role="status">'+integer.format(filtered.length)+' de '+integer.format(board.cards.length)+' cartões'+range+'</p>'+table+
        (pages>1?'<div class="trello-pages" aria-label="Paginação dos cartões"><button type="button" class="btn btn-outline" data-trello-page="prev"'+(state.page===1?' disabled':'')+'>Anterior</button>'+
          '<span>Página '+state.page+' de '+pages+'</span><button type="button" class="btn btn-outline" data-trello-page="next"'+(state.page===pages?' disabled':'')+'>Próxima</button></div>':'');
    }
    function paint() {
      if(!root.contains(file)) return;
      const board=state.board;
      pick.textContent=state.busy?'Lendo arquivo…':board?'Importar nova versão':'Importar JSON do Trello';
      pick.disabled=state.busy;
      clear.hidden=!board;
      q('intro').hidden=!!board;
      q('loaded').hidden=!board;
      q('message').hidden=!state.message;
      q('message').textContent=state.message;
      q('message').classList.toggle('is-error',state.error);
      q('link').innerHTML=cardLink(board?.url||TRELLO_HOME,board?.url?'Abrir quadro no Trello':'Abrir o Trello','btn btn-outline');
      if(!board) { q('meta').replaceChildren();q('metrics').replaceChildren();q('results').replaceChildren();listFilter.replaceChildren();search.value='';flag.value='';return; }
      const now=Date.now(),counts=stats(board,now);
      q('meta').innerHTML='<strong>'+escape(board.name)+'</strong> <span>· Importação local'+
        (Number.isFinite(board.activity)?' · Última atividade no arquivo '+escape(dueText(board.activity)):'')+
        ' · '+integer.format(board.excluded)+' fora das listas ativas</span>';
      q('metrics').innerHTML=metric('Cartões nas listas ativas',counts.total)+metric('Em acompanhamento',counts.open)+
        metric('Urgentes em acompanhamento',counts.urgent)+metric('Data passada sem baixa',counts.late)+metric('Sem membro e sem data',counts.withoutBoth);
      search.value=state.query;
      listFilter.innerHTML='<option value="">Todas as listas</option>'+board.lists.map(([id,name])=>'<option value="'+escape(id)+'">'+escape(name)+'</option>').join('');
      listFilter.value=state.list;
      flag.value=state.flag;
      paintRows();
    }
    refresh=paint;
    pick.addEventListener('click',()=>file.click());
    toggle.addEventListener('click',()=>showPaste(paste.hidden));
    q('read').addEventListener('click',()=>{
      ++loadId;
      state.busy=false;
      try { readPayload(value.value);showPaste(false);toggle.focus(); }
      catch(error){Object.assign(state,{message:error.message,error:true});}
      paint();
    });
    file.addEventListener('change',async()=>{
      const chosen=file.files?.[0];
      file.value='';
      if(!chosen) return;
      const current=++loadId;
      state.busy=true;state.message='';state.error=false;refresh?.();
      try {
        if(chosen.size>LIMIT) throw new Error('O arquivo excede o limite de 30 MB para leitura local.');
        const payload=await chosen.text();
        if(current!==loadId) return;
        readPayload(payload);
        showPaste(false);
      } catch(error) {
        if(current!==loadId) return;
        Object.assign(state,{message:error.message,error:true});
      } finally {
        if(current===loadId) { state.busy=false;refresh?.(); }
      }
    });
    clear.addEventListener('click',()=>{
      ++loadId;
      Object.assign(state,{board:null,query:'',list:'',flag:'',page:1,message:'Importação removida desta página.',error:false,busy:false});
      showPaste(false);
      paint();
      pick.focus();
    });
    search.addEventListener('input',()=>{state.query=search.value;state.page=1;paintRows();});
    listFilter.addEventListener('change',()=>{state.list=listFilter.value;state.page=1;paintRows();});
    flag.addEventListener('change',()=>{state.flag=flag.value;state.page=1;paintRows();});
    q('results').addEventListener('click',e=>{
      const b=e.target.closest('[data-trello-page]');
      if(!b||b.disabled) return;
      const dir=b.dataset.trelloPage==='next'?'next':'prev';
      state.page+=dir==='next'?1:-1;
      paintRows();
      const next=q('results').querySelector('[data-trello-page="'+dir+'"]:not([disabled])')||
        q('results').querySelector('[data-trello-page]:not([disabled])');
      next?.focus();
    });
    paint();
  }

  window.EnajuTrello={mount};
})();

