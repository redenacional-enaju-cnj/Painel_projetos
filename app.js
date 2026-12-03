/* ENAJU — gestão integrada. Sem bibliotecas externas e sem persistência de credenciais. */
'use strict';
(() => {
  const REPO='redenacional-enaju-cnj/Painel_projetos';
  const DATA_PATH='data/portfolio.json';
  const API=`https://api.github.com/repos/${REPO}/contents/${DATA_PATH}`;
  const STATUS=['A confirmar','Planejamento','Em articulação','Em execução','Em revisão','Em atenção','Bloqueado','Concluído','Suspenso'];
  const $=q=>document.querySelector(q);
  const clone=data=>typeof structuredClone==='function'?structuredClone(data):JSON.parse(JSON.stringify(data));
  const state={data:null,sha:null,token:null,githubUser:null,dirty:false,changes:0,view:(window.location.hash==='#sei'?'seis':window.location.hash==='#responsaveis'?'owners':window.location.hash==='#trello'?'trello':'overview'),search:'',group:'',owner:'',responsibleName:'',status:'',quickQuery:'',baseLocal:null,seiDrafts:{}};
  let toastTimer;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dateBR=d=>{if(!d)return 'Sem prazo';const x=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(d));return x?`${x[3]}/${x[2]}/${x[1]}`:String(d)};
  const fmtTime=d=>{if(!d)return '—';try{return new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(d))}catch{return String(d)}};
  const dedupe=a=>[...new Set(a.filter(Boolean))];
  const maybe=v=>v===null||v===undefined||v===''?'—':String(v);
  const progress=p=>p.progress_validated===true&&Number.isFinite(p.progress_pct)?p.progress_pct:null;
  const normalizedStatus=p=>p.verified_current===true?(p.status_current||'A confirmar'):'A confirmar';
  function cls(s){if(s==='Concluído')return 'verified';if(s==='Bloqueado'||s==='Atrasado')return 'risk';if(s==='Em atenção')return 'warning';if(s==='A confirmar'||s==='Suspenso')return 'neutral';return 'planning'}
  function showToast(msg){const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,4800)}
  function banner(msg,type='info'){let b=$('#banner');b.className=`banner ${type==='error'?'error':''}`;b.textContent=msg;b.hidden=!msg}
  function monthLabel(d){if(!d)return '—';const m=/^(\d{4})-(\d{2})/.exec(d);return m?`${m[2]}/${m[1]}`:d}
  function validateBase(d){if(!d||!Array.isArray(d.projects)||!Array.isArray(d.routines)||!Array.isArray(d.milestones))throw Error('Arquivo incompatível: são necessárias as coleções projects, routines e milestones.');return d}
  async function loadBase(){try{const r=await fetch('data/portfolio.json',{cache:'no-store'});if(!r.ok)throw Error(`HTTP ${r.status}`);state.data=validateBase(await r.json());state.baseLocal=clone(state.data);banner('Base gerencial de '+dateBR(state.data.as_of)+'. Os andamentos SEI refletem informes da coordenação, sem consulta automática. Percentuais dependem de evidência de execução.')}catch(e){banner('Não foi possível carregar o JSON local. Abra o painel em um servidor HTTP ou conecte seu repositório.','error');state.data={projects:[],routines:[],milestones:[],sources:[],audit_history:[],as_of:'2026-11-12',revision:0};}render()}
  function markDirty(){state.dirty=true;state.changes++;updateSyncUI()}
  function updateSyncUI(){const connected=Boolean(state.token&&state.sha);const button=$('#btnSend');button.disabled=!(connected&&state.dirty);button.title=!connected?'Conecte o GitHub para enviar à base':state.dirty?'Enviar modificações pendentes':'Não há alterações pendentes';$('#sendIndicator').textContent=state.dirty?`(${state.changes})`:'';$('#btnConnect').textContent=state.token?'Desconectar GitHub':'Conectar GitHub';$('#connectionTitle').textContent=connected?'GitHub conectado':state.dirty?'Alterações não enviadas':'Base local carregada';$('#connectionSubtitle').textContent=connected?`${state.githubUser||'Conta autenticada'} · ${state.dirty?'há alterações para enviar':'sincronizado'}`:'Envio exige conexão com o repositório';$('#connectionDot').className='connection-dot'+(state.dirty?' dirty':connected?' online':'');$('#dirtyCounter').textContent=state.dirty?`${state.changes} alteração(ões) local(is) não enviada(s)`:'Nenhuma alteração local pendente';const last=state.data?.last_saved_at;$('#lastUpdatedText').textContent=last?`Último envio: ${fmtTime(last)}`:`Base inicial: ${dateBR(state.data?.as_of)}`}
  function view(v){state.view=v;window.history.replaceState(null,'',window.location.pathname+window.location.search+(v==='seis'?'#sei':v==='owners'?'#responsaveis':v==='trello'?'#trello':''));document.querySelectorAll('[data-view]').forEach(b=>{let on=b.dataset.view===v;b.classList.toggle('active',on);on?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current')});render();$('#main').scrollIntoView({block:'start',behavior:'auto'})}
  function openModal(title,content){$('#modalTitle').textContent=title;$('#modalContent').innerHTML=content;$('#modal').hidden=false;document.body.style.overflow='hidden';if(window.matchMedia('(min-width: 721px)').matches)$('#modalContent').querySelector('input:not([type=hidden]),textarea,select,button')?.focus()}
  function closeModal(){$('#modal').hidden=true;document.body.style.overflow='';$('#modalContent').innerHTML=''}
  function appendAudit(type,id,title,before,after,evidence){state.data.audit_history=state.data.audit_history||[];state.data.audit_history.unshift({id:`A${Date.now()}`,type,entity_id:id,title,at:new Date().toISOString(),actor:state.githubUser||'edição local',evidence:evidence||'Atualização informada pelo operador',before,after});markDirty()}
  function headMetric(icon,value,label,color=''){return `<article class="metric"><div class="metric-icon ${color}">${icon}</div><div><div class="metric-value ${value==='—'?'muted':''}">${esc(value)}</div><div class="metric-label">${esc(label)}</div></div></article>`}
  function metrics(){const d=state.data;let ps=d.projects.filter(p=>progress(p)!==null);let total=ps.reduce((s,p)=>s+progress(p),0);let val=ps.length?Math.round(total/ps.length)+'%':'—';return `<section class="metric-grid" aria-label="Indicadores do portfólio">${headMetric('▤',d.projects.length,'Frentes mapeadas')}${headMetric('☷',d.routines.length,'Rotinas e demandas','aqua')}${headMetric('⚑',d.milestones.length,'Marcos de planejamento')}${headMetric('◎',val,ps.length?`Média das ${ps.length} frentes validadas`:'Execução ainda não homologada','navy')}</section>`}
  const groups=()=>dedupe(state.data.projects.map(p=>p.group)).sort((a,b)=>a.localeCompare(b,'pt-BR'));
  function filterBar(){return `<div class="filterbar"><div class="searchbox"><input id="q" type="search" value="${esc(state.search)}" placeholder="Buscar projeto, SEI ou responsável" aria-label="Buscar projetos"></div><select id="groupFilter" aria-label="Filtrar por eixo"><option value="">Todos os eixos</option>${groups().map(x=>`<option value="${esc(x)}" ${state.group===x?'selected':''}>${esc(x)}</option>`).join('')}</select><select id="statusFilter" aria-label="Filtrar por situação"><option value="">Todas as situações</option>${STATUS.map(x=>`<option value="${esc(x)}" ${state.status===x?'selected':''}>${esc(x)}</option>`).join('')}</select><select id="ownerFilter" aria-label="Filtrar por equipe"><option value="">Todas as equipes</option>${dedupe(state.data.projects.map(p=>p.owner_display)).map(x=>`<option value="${esc(x)}" ${state.owner===x?'selected':''}>${esc(x)}</option>`).join('')}</select></div>`}
  function filteredProjects(){return state.data.projects.filter(p=>{let s=[p.name,p.scope,p.group,p.owner_display,p.next_action,...(p.sei||[])].join(' ').toLowerCase();return(!state.search||s.includes(state.search.toLowerCase()))&&(!state.group||state.group===p.group)&&(!state.owner||state.owner===p.owner_display)&&(!state.status||state.status===normalizedStatus(p))})}
  function pctHtml(p){const x=progress(p);return x===null?`<span class="muted-text" title="Sem denominador pactuado e evidência de aceite">— <small>não validado</small></span>`:`<div class="progress-line"><span class="progress-track"><span class="progress-fill" style="width:${Math.max(0,Math.min(100,x))}%"></span></span><strong>${x}%</strong></div>`}
  function projectTable(compact=false){const ps=filteredProjects();return `<div class="table-wrap"><table class="data-table"><thead><tr><th>Projeto / frente</th><th>Responsáveis *</th><th>Situação atual</th><th>Execução</th><th>Próximo passo</th>${compact?'':'<th>Horizonte</th>'}<th></th></tr></thead><tbody>${ps.map(p=>`<tr><td class="project-name"><button type="button" data-action="detail-project" data-id="${esc(p.id)}">${esc(p.name)}</button><span class="project-cell-id">${esc(p.id)} · ${esc(p.group)}</span></td><td class="nowrap">${esc(p.owner_display)}</td><td><span class="badge ${cls(normalizedStatus(p))}">${esc(normalizedStatus(p))}</span></td><td>${pctHtml(p)}</td><td>${esc(p.next_action||'A definir')}</td>${compact?'':`<td><span title="${esc(p.target_note||'Data apenas de planejamento')}">${esc(p.horizon_display||'Não informado')}</span></td>`}<td><button class="text-button" data-action="edit-project" data-id="${esc(p.id)}" aria-label="Editar ${esc(p.name)}">Editar</button></td></tr>`).join('')||`<tr><td colspan="7"><div class="empty-state">Nenhum projeto atende aos filtros.</div></td></tr>`}</tbody></table></div>`}
  function chartSidebar(){let counts={};for(const p of state.data.projects){counts[p.group]=(counts[p.group]||0)+1}let max=Math.max(1,...Object.values(counts));let unverified=state.data.projects.filter(p=>!p.verified_current).length;return `<div class="side-stack"><section class="panel"><div class="panel-header"><h2 class="small-heading">Situação cadastral</h2></div><div class="side-body"><div class="side-stat"><div class="donut"><div class="donut-core"><strong>${unverified}</strong><span>sem confirmação<br>atual</span></div></div><div class="side-legend"><strong>${state.data.projects.length} frentes mapeadas</strong><p>A confirmação do estado de execução depende de atualização documentada.</p><div class="legend-line"><i class="legend-dot"></i> Sem situação verificada: ${unverified}</div></div></div></div></section><section class="panel"><div class="panel-header"><h2 class="small-heading">Carteira por eixo</h2></div><div class="side-body area-bars">${Object.entries(counts).map(([x,n])=>`<div class="area-bar-row"><span>${esc(x)}</span><div class="area-track"><i style="width:${Math.round(n/max*100)}%"></i></div><b>${n}</b></div>`).join('')}</div></section><div class="callout"><strong>Como atualizar</strong><br>Abra um projeto, registre o avanço e clique em <b>Enviar alterações</b>. No ChatGPT, escreva <span class="codeword">atualize</span> para solicitar a conferência do portfólio e dos alertas.</div></div>`}
  function prioritySidebar(){let priority=state.data.routines.filter(r=>r.status_current!=='Concluído').slice(0,5);return `<section class="panel"><div class="panel-header"><h2 class="small-heading">Demandas para conferência</h2><button class="text-button" data-action="navigate" data-target="routines">Ver todas</button></div><div class="side-body">${priority.map((r,i)=>`<div class="priority-row"><span class="priority-num">${i+1}</span><div><strong>${esc(r.action)}</strong><small>${esc(r.owner!=='A confirmar'?r.owner:r.owner_suggested||'Responsável a validar')} · ${esc(r.sei||r.project_id||'Sem vínculo')}</small></div></div>`).join('')}<p class="explain">Itens históricos não são automaticamente urgentes ou atrasados.</p></div></section>`}
  function executiveKpis(){
    const d=state.data, projects=d.projects||[], routines=d.routines||[], backlog=d.backlog_projects||[];
    const known=projects.filter(p=>p.verified_current), active=known.filter(p=>!['Concluído','Suspenso'].includes(p.status_current)).length;
    const confirmed=routines.filter(r=>r.verified_current&&r.due_confirmed&&r.due_date&&r.status_current!=='Concluído');
    const validated=projects.filter(p=>progress(p)!==null);
    return '<section class="executive-metrics" aria-label="Indicadores executivos">'+
      '<div class="exec-kpi"><span class="exec-kpi-label">Carteira ativa</span><strong>'+projects.length+'</strong><small>Projetos e frentes priorizadas</small></div>'+
      '<div class="exec-kpi"><span class="exec-kpi-label">Em acompanhamento</span><strong>'+active+'</strong><small>Com situação atual informada</small></div>'+
      '<div class="exec-kpi"><span class="exec-kpi-label">Demandas e rotinas</span><strong>'+routines.length+'</strong><small>Itens registrados na base</small></div>'+
      '<div class="exec-kpi"><span class="exec-kpi-label">Backlog</span><strong>'+backlog.length+'</strong><small>Iniciativas fora da carteira</small></div>'+
      '<div class="exec-kpi"><span class="exec-kpi-label">Prazo confirmado</span><strong>'+confirmed.length+'</strong><small>Atividades abertas com data pactuada</small></div>'+
      '</section><p class="executive-disclaimer">'+validated.length+' de '+projects.length+' projetos com execução percentual validada. Percentuais não homologados não são estimados.</p>';
  }
  function executiveStatus(){
    const d=state.data, palette=['#1769aa','#07a1c0','#557aa2','#c69b50','#7d8d9e','#16826f'];
    const groups={};
    for(const p of d.projects){let k=normalizedStatus(p);groups[k]=(groups[k]||0)+1}
    const items=Object.entries(groups).sort((a,b)=>b[1]-a[1]);
    const tot=Math.max(1,d.projects.length);let from=0;
    const segments=items.map(([status,count],i)=>{const end=from+(count/tot*100),a=palette[i%palette.length]+' '+from.toFixed(2)+'% '+end.toFixed(2)+'%';from=end;return a});
    const rows=items.map(([status,count],i)=>'<button type="button" class="exec-legend-row" data-action="dash-status" data-filter="'+esc(status)+'"><i style="background:'+palette[i%palette.length]+'"></i><span>'+esc(status)+'</span><b>'+count+'</b></button>').join('');
    return '<section class="panel exec-panel"><div class="panel-header"><div><h2 class="section-title">Situação do portfólio</h2><p class="section-subtitle">Conforme última atualização registrada</p></div></div><div class="exec-status-body"><div class="exec-donut" style="background:conic-gradient('+segments.join(',')+')" role="img" aria-label="Distribuição dos projetos por situação"><div><strong>'+d.projects.length+'</strong><small>projetos</small></div></div><div class="exec-legends">'+rows+'</div></div></section>';
  }
  function executiveAreas(){
    const counts={};for(const p of state.data.projects)counts[p.group]=(counts[p.group]||0)+1;
    const entries=Object.entries(counts).sort((a,b)=>b[1]-a[1]),max=Math.max(1,...entries.map(e=>e[1]));
    return '<section class="panel exec-panel"><div class="panel-header"><div><h2 class="section-title">Projetos por eixo</h2><p class="section-subtitle">Distribuição da carteira gerencial</p></div></div><div class="exec-areas">'+entries.map(([name,n])=>'<button type="button" data-action="dash-group" data-filter="'+esc(name)+'" class="exec-area"><span>'+esc(name)+'</span><div class="exec-track"><i style="width:'+(n/max*100).toFixed(1)+'%"></i></div><strong>'+n+'</strong></button>').join('')+'</div></section>';
  }
  function executiveActions(){
    const list=state.data.routines.filter(r=>r.status_current!=='Concluído').map(r=>({...r,calculatedPriority:derivePriority(r)}));
    const priorityValue={Crítico:0,Prioritário:1,Atenção:2,Verificar:3,'Em dia':4,Concluído:5};
    list.sort((a,b)=>(priorityValue[a.calculatedPriority]??4)-(priorityValue[b.calculatedPriority]??4) || (a.due_date||'9999').localeCompare(b.due_date||'9999'));
    const high=list.filter(r=>['Crítico','Prioritário','Atenção'].includes(r.calculatedPriority)),fallback=list.filter(r=>r.verified_current&&r.status_current!=='Concluído');
    const shown=(high.length?high:fallback).slice(0,4);
    const cards=shown.map(r=>{const p=state.data.projects.find(x=>x.id===r.project_id);
      return '<article class="exec-task"><div class="exec-task-head"><span class="exec-task-status">'+esc(high.length?r.calculatedPriority:'A acompanhar')+'</span><span>'+esc(r.due_date&&r.due_confirmed?dateBR(r.due_date):'Sem prazo confirmado')+'</span></div><p>'+esc(r.action)+'</p><small>'+esc(p?.name||'Demanda transversal')+' · '+esc(r.owner||r.owner_suggested||'Responsável a confirmar')+'</small></article>';
    }).join('');
    return '<section class="panel exec-panel"><div class="panel-header"><div><h2 class="section-title">'+(high.length?'Atenção gerencial':'Acompanhamentos relevantes')+'</h2><p class="section-subtitle">'+(high.length?'Prazos, bloqueios e prioridades registradas':'Não há alertas críticos ou de atenção verificados')+'</p></div><button class="text-button" data-action="navigate" data-target="routines">Ver demandas</button></div><div class="exec-task-list">'+(cards||'<p class="exec-empty">Não há pendências verificadas para exibir.</p>')+'</div></section>';
  }
  function executiveNext(){
    const base=state.data.routines.filter(r=>r.verified_current&&r.due_date&&r.status_current!=='Concluído').sort((a,b)=>a.due_date.localeCompare(b.due_date)).slice(0,5);
    const lines=base.map(r=>{let p=state.data.projects.find(x=>x.id===r.project_id);
      return '<div class="exec-next-row"><span class="exec-date">'+esc(dateBR(r.due_date))+'</span><div><strong>'+esc(r.action)+'</strong><small>'+esc(p?.name||'Demanda')+' · '+esc(r.due_kind||'Data a verificar')+'</small></div></div>';
    }).join('');
    return '<section class="panel exec-panel"><div class="panel-header"><div><h2 class="section-title">Agenda e próximos passos</h2><p class="section-subtitle">Datas confirmadas e propostas, claramente identificadas</p></div><button class="text-button" data-action="navigate" data-target="timeline">Cronograma</button></div><div class="exec-next-list">'+(lines||'<p class="exec-empty">Nenhuma atividade com data registrada.</p>')+'</div></section>';
  }
  function overview(){
    return '<div class="exec-intro"><div><span class="exec-overline">RESUMO EXECUTIVO · ENAJU</span><h2>Panorama da carteira de projetos</h2><p>Projetos, andamento e decisões em uma visão consolidada.</p></div><div class="exec-intro-actions"><button class="btn btn-solid" data-action="navigate" data-target="projects">Ver portfólio completo</button><button class="btn btn-outline" data-action="navigate" data-target="routines">Acompanhar demandas</button><a class="btn btn-outline exec-link" href="https://redenacional-enaju-cnj.github.io/rede-escolas-enaju/index.html" target="_blank" rel="noopener noreferrer" aria-label="Acessar o Portal da Rede ENAJU em nova aba">◎ Portal da Rede ENAJU ↗</a><button class="btn btn-outline" data-action="export" title="Baixar um arquivo JSON com os dados exibidos no painel">↓ Baixar base de dados</button></div></div>'+
      executiveKpis()+
      seiSummaryCard()+'<div class="exec-grid">'+executiveStatus()+executiveAreas()+executiveActions()+executiveNext()+'</div>'+
      '<section class="panel exec-table-panel"><div class="panel-header"><div><h2 class="section-title">Carteira de projetos</h2><p class="section-subtitle">Visão detalhada por responsável e próxima entrega</p></div><button class="text-button" data-action="navigate" data-target="projects">Abrir projetos</button></div>'+filterBar()+projectTable(true)+'</section>';
  }
  function projects(){return `<div class="toolbar"><div><h2 class="section-title">Projetos e iniciativas</h2><p>Carteira gerencial completa, com escopo, situação e próximos marcos.</p></div><div class="toolbar-right"><span class="count-chip">${state.data.projects.length} frentes</span><button class="btn btn-solid" data-action="new-project">+ Novo projeto</button></div></div><section class="panel">${filterBar()}${projectTable(false)}<div class="footnote">A confirmação de prazo, responsável e conclusão depende de documentação. Os horizontes propostos não indicam atraso.</div></section>`}

  function seiUnit(s){return s.current_unit||'—'}
  const seiReportIsLatest=s=>Boolean(s.last_report_received_date&&s.last_report_received_date>(s.last_verified_at||'').slice(0,10));
  // Ordenar pelo registro no painel, não pela data do despacho relatado.
  const seiDateFormatter=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
  const seiKindRank={novo:3,alterado:2,registro:1,confirmado:0};
  function seiDateStamp(value){
    if(typeof value!=='string'||!value)return null;
    const time=Date.parse(value);
    if(!Number.isFinite(time))return null;
    if(/^\d{4}-\d{2}-\d{2}$/.test(value))return {day:value,time:0,hasTime:false};
    const parts=Object.fromEntries(seiDateFormatter.formatToParts(new Date(time)).map(p=>[p.type,p.value]));
    return {day:parts.year+'-'+parts.month+'-'+parts.day,time,hasTime:true};
  }
  function seiActivity(s){
    const candidates=[
      [s.last_update_at,s.last_update_kind||'registro',s.last_update_channel||'painel'],
      ...(s.updates||[]).map(x=>[x.at,x.kind||'registro',x.channel||'painel']),
      [s.last_verified_at,'registro','painel'],
      [s.last_report_received_date,'confirmado','informe']
    ];
    let latest=null;
    for(const [date,kind,channel] of candidates){
      const stamp=seiDateStamp(date);
      if(stamp&&(!latest||stamp.day>latest.day||(stamp.day===latest.day&&stamp.time>latest.time))){
        latest={...stamp,date,kind,channel};
      }
    }
    if(latest)return latest;
    for(const [date,channel] of [[s.tracked_since,'cadastro'],[s.last_movement_date,'movimentacao']]){
      const stamp=seiDateStamp(date);
      if(stamp)return {...stamp,date,kind:null,channel};
    }
    return {day:'',time:0,kind:null,channel:null};
  }
  function orderedSeis(items){
    return items.map(s=>({s,activity:seiActivity(s)})).sort((a,b)=>
      b.activity.day.localeCompare(a.activity.day)
      || (seiKindRank[b.activity.kind]??-1)-(seiKindRank[a.activity.kind]??-1)
      || b.activity.time-a.activity.time);
  }
  function seiBadge(activity,latestDay){
    if(!latestDay||activity.day!==latestDay)return '';
    switch(activity.kind){
      case 'novo':return ' <span class="badge verified">Novo no painel</span>';
      case 'alterado':return ' <span class="badge planning">Andamento atualizado</span>';
      case 'registro':return ' <span class="badge planning">Novo registro</span>';
      case 'confirmado':return ' <span class="badge neutral">Reconfirmado</span>';
      default:return '';
    }
  }
  function seiRegistry(activity){
    const names={informe:'Data do informe',painel:'Registro no painel',cadastro:'Cadastro no painel',movimentacao:'Data da movimentação'};
    if(!activity.date)return '—';
    const time=activity.channel==='painel'&&activity.hasTime?fmtTime(activity.date):dateBR(activity.day);
    return esc(time)+'<small class="sei-historic">'+esc(names[activity.channel]||'Último registro')+'</small>';
  }
  function seiSummaryCard(){
    const a=state.data.sei_tracking||[],units=new Set(a.map(s=>s.current_unit).filter(Boolean)).size;
    return '<section class="sei-dashboard"><div class="sei-dashboard-head"><div class="sei-dashboard-title"><span class="sei-card-icon">§</span><div><span class="exec-overline">ACOMPANHAMENTO PROCESSUAL</span><h3>SEI prioritários <small>'+a.length+'</small></h3><p>Localização, situação e pendência de cada processo.</p></div></div><button class="btn btn-solid" data-action="navigate" data-target="seis">Abrir acompanhamento SEI →</button></div><div class="sei-mini-grid"><div><strong>'+a.length+'</strong><span>processos em acompanhamento</span></div><div><strong>'+units+'</strong><span>unidades envolvidas</span></div><div><strong>'+esc(dateBR(state.data.last_review_date||state.data.as_of))+'</strong><span>atualização da carteira</span></div></div><p class="sei-mini-footer">Posição de acompanhamento informada pela coordenação ENAJU · última atualização: 13/11/2026.</p></section>';
  }
  function seiUpdateCell(s){
    const latest=(s.updates||[])[0];
    const value=state.seiDrafts[s.id]||'';
    const previous=latest?'<div class="sei-update-last"><strong>Última atualização enviada · '+esc(fmtTime(latest.at))+'</strong><p>'+esc(latest.text)+'</p></div>':'';
    return '<td class="sei-update-cell"><div class="sei-update-compose"><label for="update-'+esc(s.id)+'">Novo andamento informado</label><textarea id="update-'+esc(s.id)+'" data-sei-draft="'+esc(s.id)+'" rows="2" maxlength="800" placeholder="Informe o andamento ou a providência observada (sem dados sigilosos)">'+esc(value)+'</textarea><button type="button" class="btn btn-solid btn-sm" data-action="send-sei-update" data-id="'+esc(s.id)+'">Enviar atualização</button>'+previous+'</div></td>';
  }
  function seiUpdateHistory(s){
    const notes=s.updates||[];
    if(!notes.length)return '';
    return '<div class="detail-section"><h3>Atualizações registradas no painel</h3><ol class="sei-updates-history">'+notes.map(u=>'<li><strong>'+esc(fmtTime(u.at))+' · '+esc(u.actor||'Operador')+'</strong><p>'+esc(u.text||'')+'</p></li>').join('')+'</ol><p class="explain">Registros manuais da coordenação; não constituem confirmação de tramitação no sistema SEI.</p></div>';
  }
  async function submitSeiUpdate(id,cell){
    const s=(state.data.sei_tracking||[]).find(x=>x.id===id);
    if(!s)return;
    const note=String(state.seiDrafts[id]||cell?.querySelector('textarea')?.value||'').trim();
    if(!note){showToast('Digite a atualização do processo antes de enviar.');cell?.querySelector('textarea')?.focus();return}
    if(note.length>800){showToast('Limite de 800 caracteres por atualização.');return}
    if(!state.token||!state.sha){showToast('Conecte o GitHub e depois clique novamente em Enviar atualização. O texto digitado será preservado nesta aba.');connect();return}
    if(state.dirty){showToast('Existem alterações locais pendentes. Envie-as pelo botão superior antes de registrar uma nova atualização de SEI.');return}
    if(!confirm('Esta atualização será publicada na base pública do painel ENAJU. Confirma o envio sem informações sigilosas?'))return;
    const before=clone(s);
    const record={id:'SEI-UPD-'+Date.now(),at:new Date().toISOString(),kind:'registro',channel:'painel',actor:state.githubUser||'Conta GitHub autenticada',text:note,source:'Informação manual da coordenação; não verificada automaticamente no SEI'};
    s.updates=[record,...(s.updates||[])];
    s.last_update_at=record.at;
    s.last_update_kind=record.kind;
    s.last_update_channel=record.channel;
    s.last_update_note=record.text;
    delete state.seiDrafts[id];
    appendAudit('sei',s.id,'Atualização de acompanhamento SEI '+s.number,before,clone(s),record.source);
    render();
    await sendChanges();
  }
  function seis(){
    const a=orderedSeis(state.data.sei_tracking||[]),latestDay=a[0]?.activity.day;
    const rows=a.map(({s,activity})=>'<tr><td><button class="text-button sei-process-link" data-action="detail-sei" data-id="'+esc(s.id)+'">'+esc(s.number)+'</button>'+(s.priority==='Prioritário'?' <span class="badge planning">Prioritário</span>':'')+seiBadge(activity,latestDay)+'<small class="sei-historic">'+esc(s.title)+'</small></td><td><span class="'+(s.current_unit_verified&&s.current_unit?'sei-verified':'sei-unverified')+'">'+esc(seiUnit(s))+'</span><small class="sei-historic">Destinatário do encaminhamento anterior: '+esc(s.last_reported_unit||'Não disponível')+'</small></td><td><span class="badge neutral">'+esc(s.status_current||'A verificar')+'</span></td><td class="sei-await">'+esc(s.awaiting||'A confirmar')+'</td><td>'+seiRegistry(activity)+'</td>'+seiUpdateCell(s)+'<td><button class="text-button" data-action="detail-sei" data-id="'+esc(s.id)+'">Detalhes</button></td></tr>').join('');
    return '<div class="toolbar"><div><h2 class="section-title">SEI prioritários</h2><p>Registros mais recentes no topo. No mesmo dia, novos processos e mudanças de andamento aparecem antes das reconfirmações.</p></div><div class="toolbar-right"><span class="count-chip">'+a.length+' processos</span><button class="btn btn-solid" data-action="new-sei">+ Processo</button></div></div><section class="panel"><div class="sei-table-wrap"><table class="data-table sei-table"><thead><tr><th>Processo SEI</th><th>Última unidade informada</th><th>Situação informada</th><th>O que está aguardando</th><th>Último registro</th><th>Registrar atualização</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div><p class="footnote">Posições registradas com base nas atualizações da coordenação ENAJU. O site é público: não inclua informações sigilosas.</p></section>';
  }
  function seiSchedule(s){
    if(!Array.isArray(s.schedule)||!s.schedule.length)return '';
    const rows=s.schedule.map(x=>{
      const deadline=x.start_date?dateBR(x.start_date)+' a '+dateBR(x.due_date):dateBR(x.due_date);
      const action=esc(x.action).replace(/\n\n/g,'<br><br>');
      return '<tr><td><strong>'+esc(String(x.item))+'.</strong> '+action+'</td><td data-mobile-label="Responsável">'+esc(x.owner)+'</td><td data-mobile-label="Prazo">'+esc(deadline)+'</td></tr>';
    }).join('');
    return '<section class="detail-section"><h3>Cronograma de encerramento do exercício financeiro de 2026</h3><table class="data-table sei-schedule-table" aria-label="Atividades e prazos do cronograma financeiro"><thead><tr><th scope="col">Atividade</th><th scope="col">Responsável</th><th scope="col">Prazo</th></tr></thead><tbody>'+rows+'</tbody></table><p class="explain">Os responsáveis são os indicados no cronograma institucional. A aplicação das providências à ENAJU deve ser verificada.</p></section>';
  }
  function seiDetails(id){
    const s=(state.data.sei_tracking||[]).find(x=>x.id===id);if(!s)return;
    const p=state.data.projects.find(p=>p.id===s.project_id);
    const row=(label,value)=>'<div class="detail-field"><label>'+esc(label)+'</label><p>'+esc(value||'Não informado')+'</p></div>';
    openModal('SEI '+s.number,'<div class="detail-grid">'+row('Assunto',s.title)+row('Projeto',p?.name||'Sem vínculo confirmado')+row('Última unidade informada',seiUnit(s))+row('Situação',s.status_current)+row('Responsável',s.responsible)+row('Último destino informado',s.last_reported_unit)+'</div><div class="detail-section"><h3>O que aguarda</h3><p>'+esc(s.awaiting)+'</p></div><div class="detail-section"><h3>Último registro documentado</h3><p>'+esc(s.last_movement)+'</p><small>'+esc(s.last_movement_date?dateBR(s.last_movement_date):'Data da movimentação não informada')+' · '+esc(s.source)+'</small></div>'+(seiReportIsLatest(s)?'<div class="detail-section"><h3>Informe recebido em</h3><p>'+esc(dateBR(s.last_report_received_date))+' · '+esc(s.evidence||'')+'</p>'+(s.update_note?'<p class="explain">'+esc(s.update_note)+'</p>':'')+'</div>':s.last_verified_at?'<div class="detail-section"><h3>Atualizado em</h3><p>'+esc(fmtTime(s.last_verified_at))+' · '+esc(s.evidence||'')+'</p></div>':'<p class="warning-inline">Aguardando nova informação sobre este processo.</p>') +seiSchedule(s)+seiUpdateHistory(s)+'<div class="form-actions"><button class="btn btn-solid" data-action="edit-sei" data-id="'+esc(s.id)+'">Editar acompanhamento</button></div>');
  }
  function editSei(id){
    const original=(state.data.sei_tracking||[]).find(x=>x.id===id);
    const s=original||{id:'SEI-'+Date.now(),number:'',title:'',project_id:null,responsible:'',current_unit:null,current_unit_verified:false,status_current:'A verificar',awaiting:'',last_reported_unit:'',last_movement:'',last_movement_date:null,source:''};
    const options=['',...state.data.projects.map(p=>p.id)];
    const selectProject='<div class="field"><label for="seiProject">Projeto vinculado</label><select id="seiProject" name="project_id">'+options.map(x=>'<option value="'+esc(x)+'" '+(x===s.project_id?'selected':'')+'>'+esc(x?state.data.projects.find(p=>p.id===x)?.name||x:'Sem vínculo')+'</option>').join('')+'</select></div>';
    const form='<form id="seiForm" class="form-grid"><input type="hidden" name="id" value="'+esc(s.id)+'">'+field('Processo SEI','number',s.number,false,'required maxlength="30"')+field('Assunto','title',s.title,false,'required maxlength="180"')+selectProject+field('Responsável pelo acompanhamento','responsible',s.responsible)+field('Unidade atual','current_unit',s.current_unit||'')+selectField('Situação processual','status_current',s.status_current||'A verificar',['A verificar','Em análise','Aguardando assinatura','Aguardando manifestação','Aguardando decisão','Em tramitação','Concluído','Suspenso'])+textField('O que aguarda / próxima providência','awaiting',s.awaiting)+textField('Movimentação observada','last_movement',s.last_movement)+field('Última unidade relatada (histórico)','last_reported_unit',s.last_reported_unit)+dateField('Data da movimentação','last_movement_date',s.last_movement_date)+'<div class="field full"><label class="form-check"><input type="checkbox" name="verify" '+(s.current_unit_verified?'checked':'')+'> Confirmo unidade/situação a partir de informação atual verificável</label></div>'+textField('Fonte e evidência da atualização','evidence','')+'<div class="form-actions full"><button type="button" class="btn btn-outline" data-action="close-modal">Cancelar</button><button type="submit" class="btn btn-solid">Salvar localmente</button></div></form>';
    openModal(original?'Atualizar SEI '+s.number:'Cadastrar SEI',form);
    $('#seiForm').addEventListener('submit',e=>{
      e.preventDefault();
      const f=new FormData(e.target),number=String(f.get('number')||'').trim(),title=String(f.get('title')||'').trim(),ev=String(f.get('evidence')||'').trim(),checked=f.has('verify'),unit=String(f.get('current_unit')||'').trim();
      if(!number||!title){showToast('Informe o processo e o assunto.');return}
      if(checked&&(!unit||!ev)){showToast('Confirmação exige unidade atual e fonte verificável.');return}
      if((state.data.sei_tracking||[]).some(x=>x.number===number&&x.id!==s.id)){showToast('Processo já cadastrado.');return}
      const before=original?clone(original):null;
      const curr={...s,number,title,project_id:String(f.get('project_id')||'')||null,responsible:String(f.get('responsible')||'').trim(),current_unit:checked?unit:null,current_unit_verified:checked,status_current:checked?String(f.get('status_current')):'A verificar',awaiting:String(f.get('awaiting')||'').trim(),last_movement:String(f.get('last_movement')||'').trim(),last_reported_unit:String(f.get('last_reported_unit')||'').trim(),last_movement_date:String(f.get('last_movement_date')||'')||null,last_checked_at:checked?new Date().toISOString():s.last_checked_at,last_verified_at:checked?new Date().toISOString():null,source:ev||s.source,evidence:checked?ev:null};
      const fields=['number','title','project_id','responsible','current_unit','current_unit_verified','status_current','awaiting','last_movement','last_reported_unit','last_movement_date'];
      const changed=Boolean(before&&fields.some(key=>String(before[key]??'')!==String(curr[key]??'')));
      curr.last_update_kind=!before?'novo':changed?'alterado':checked?'confirmado':'registro';
      curr.last_update_at=new Date().toISOString();
      curr.last_update_channel='painel';
      if(original)Object.assign(original,curr);else(state.data.sei_tracking=state.data.sei_tracking||[]).push(curr);
      appendAudit('sei',s.id,'Processo SEI '+number,before,curr,ev||'Atualização sem validação de unidade');
      closeModal();render();showToast('Edição local salva. Clique em Enviar alterações para gravar no GitHub.');
    });
  }
    function routines(){const rs=state.data.routines;return `<div class="toolbar"><div><h2 class="section-title">Demandas e rotinas</h2><p>Despachos, reuniões, SEI e atividades vinculadas aos respectivos projetos.</p></div><div class="toolbar-right"><span class="count-chip">${rs.length} demandas</span><button class="btn btn-solid" data-action="new-routine">+ Nova demanda</button></div></div><section class="panel"><div class="table-wrap"><table class="data-table"><thead><tr><th>ID / demanda</th><th>Projeto</th><th>Responsável</th><th>Prazo</th><th>Prioridade</th><th></th></tr></thead><tbody>${rs.map(r=>{let p=state.data.projects.find(x=>x.id===r.project_id);let pr=derivePriority(r);return `<tr><td style="min-width:260px"><strong>${esc(r.action)}</strong><span class="project-cell-id">${esc(r.id)} · ${esc(r.sei||'Sem SEI')}</span></td><td>${esc(p?.name||'Vínculo a confirmar')}</td><td>${esc(r.owner!=='A confirmar'?r.owner:r.owner_suggested||'A confirmar')}</td><td>${r.due_kind==='Confirmado'?`<span>${dateBR(r.due_date)}</span>`:'<span class="muted-text">Não confirmado</span>'}</td><td><span class="badge ${cls(pr==='Crítico'?'Bloqueado':pr==='Atenção'?'Em atenção':pr==='Prioritário'?'Em execução':'A confirmar')}">${esc(pr)}</span></td><td><button class="text-button" data-action="edit-routine" data-id="${esc(r.id)}">Editar</button></td></tr>`}).join('')}</tbody></table></div></section><p class="explain">Prioridade crítica: apenas quando há prazo confirmado e pendência verificada, ou bloqueio atual confirmado. Ausência de informação significa “Verificar”.</p>`}

  // Atribuições compartilhadas aparecem em cada pessoa, sem duplicar registros.
  // Os nomes de apresentação são normalizados sem alterar a base versionada.
  function ownerTokens(value){
    const aliases={
      'Igor Caires Machado':'Igor',
      'Danielly dos Santos Queiros':'Danielly',
      'Alana Oliveira Viana':'Alana',
      'Fábio Lopes Fernandes Ramos':'Fábio',
      'Jan':'Janilton'
    };
    return dedupe(String(value||'').split(/\s*[;·]\s*/).map(x=>x.trim()).filter(x=>x&&x!=='A confirmar').map(x=>aliases[x]||x));
  }
  function routineAssignees(r){
    const defined=ownerTokens(r.owner);
    if(defined.length)return {names:defined,tentative:false};
    const suggested=ownerTokens(r.owner_suggested);
    return {names:suggested.length?suggested:['A confirmar'],tentative:true};
  }
  function ownersView(){
    const memberships=(state.data.routines||[]).flatMap(r=>{
      const assigned=routineAssignees(r);
      return assigned.names.map(name=>({name,record:r,tentative:assigned.tentative}));
    });
    const people=dedupe(memberships.map(x=>x.name)).sort((a,b)=>{
      if(a==='A confirmar')return 1;
      if(b==='A confirmar')return -1;
      return a.localeCompare(b,'pt-BR');
    });
    if(!people.length)return '<section class="panel"><div class="empty-state">Nenhuma demanda cadastrada para distribuição por responsável.</div></section>';
    const selected=people.includes(state.responsibleName)?state.responsibleName:people[0];
    state.responsibleName=selected;
    const assignments=memberships.filter(x=>x.name===selected).sort((a,b)=>{
      const doneA=a.record.status_current==='Concluído'?1:0,doneB=b.record.status_current==='Concluído'?1:0;
      if(doneA!==doneB)return doneA-doneB;
      return (a.record.due_date||'9999-12-31').localeCompare(b.record.due_date||'9999-12-31')||a.record.id.localeCompare(b.record.id);
    });
    const active=assignments.filter(x=>x.record.status_current!=='Concluído').length;
    const suggested=assignments.filter(x=>x.tentative).length;
    const links=people.map(name=>{
      const ms=memberships.filter(x=>x.name===name);
      const pending=ms.filter(x=>x.record.status_current!=='Concluído').length;
      return '<button type="button" class="owner-entry'+(name===selected?' selected':'')+'" data-action="select-owner" data-owner="'+esc(name)+'" aria-pressed="'+String(name===selected)+'"><span class="owner-name">'+esc(name)+'</span><span class="owner-count">'+pending+' em aberto</span></button>';
    }).join('');
    const cards=assignments.map(({record:r,tentative})=>{
      const p=state.data.projects.find(x=>x.id===r.project_id);
      const due=r.due_date?dateBR(r.due_date)+(r.due_kind&&r.due_kind!=='Confirmado'?' · '+esc(r.due_kind):''):'Sem prazo definido';
      const priority=derivePriority(r);
      const project=p?'<button type="button" class="owner-project-link" data-action="detail-project" data-id="'+esc(p.id)+'">'+esc(p.name)+'</button>':'<span>Sem projeto vinculado</span>';
      const sei=r.sei&&r.sei!=='A identificar'?'<span class="owner-sei">SEI '+esc(r.sei)+'</span>':'';
      return '<article class="owner-demand-card"><div class="owner-card-head"><span class="owner-demand-id">'+esc(r.id)+'</span><span class="badge '+cls(r.status_current)+'">'+esc(r.status_current||'A confirmar')+'</span></div><h3>'+esc(r.action)+'</h3><div class="owner-demand-context">'+project+sei+'</div><div class="owner-demand-meta"><span><b>Prazo:</b> '+due+'</span><span><b>Prioridade:</b> '+esc(priority)+'</span></div>'+(r.last_report?'<p class="owner-last-report">'+esc(r.last_report)+'</p>':'')+(tentative?'<p class="owner-assignment-note">Atribuição sugerida na base; responsável ainda a definir.</p>':'')+'<div class="owner-card-bottom"><button type="button" class="text-button" data-action="edit-routine" data-id="'+esc(r.id)+'">Abrir / editar demanda</button></div></article>';
    }).join('');
    return '<div class="toolbar"><div><h2 class="section-title">Demandas por responsável</h2><p>Selecione uma pessoa para consultar suas demandas e abrir cada card.</p></div><div class="toolbar-right"><span class="count-chip">'+people.length+' responsáveis / equipes</span><span class="count-chip">'+state.data.routines.length+' demandas únicas</span></div></div>'+
      '<div class="owners-layout"><section class="panel owner-panel"><div class="panel-header"><h2 class="small-heading">Responsáveis</h2></div><div class="owner-list">'+links+'</div></section>'+
      '<section class="panel owner-results"><div class="panel-header owner-results-header"><div><h2 class="section-title">'+esc(selected)+'</h2><p class="section-subtitle">'+assignments.length+' demanda(s) vinculada(s) · '+active+' em aberto'+(suggested?' · '+suggested+' atribuição(ões) sugerida(s)':'')+'</p></div><button class="text-button" data-action="navigate" data-target="routines">Todas as demandas</button></div>'+
      '<div class="owner-cards">'+(cards||'<div class="empty-state">Nenhuma demanda vinculada.</div>')+'</div></section></div>'+
      '<p class="explain">Demandas com mais de um responsável aparecem para cada participante, mas são contabilizadas uma única vez na carteira geral. Atribuições sugeridas são identificadas no próprio card.</p>';
  }
  function derivePriority(x){if(x.status_current==='Concluído'&&x.verified_current)return 'Concluído';if(!x.verified_current)return 'Verificar';if(x.status_current==='Bloqueado')return 'Crítico';if(x.priority==='Prioritário')return 'Prioritário';if(x.due_kind!=='Confirmado'||!x.due_date)return 'Em dia';const d=new Date(x.due_date+'T12:00:00'),today=new Date();today.setHours(12,0,0,0);let diff=Math.round((d-today)/864e5);return diff<=2?'Crítico':diff<=7?'Atenção':'Em dia'}
  function timeline(){const months=[];for(let y=2026;y<=2027;y++)for(let m=1;m<=12;m++){const key=`${y}-${String(m).padStart(2,'0')}`;if(key>='2026-08'&&key<='2027-12')months.push(key)}const hs=`<div class="timeline-head"><span class="timeline-title">Marco previsto (planejamento)</span>${months.map(m=>`<span>${monthLabel(m)}</span>`).join('')}</div>`;let rows=state.data.milestones.map(m=>`<div class="timeline-row"><span class="milestone-name" title="${esc(m.name)}">${esc(m.name)}</span>${months.map(n=>`<span class="timecell">${n>=m.start_month&&n<=m.end_month?'<i class="timebar proposed" title="Horizonte proposto, não confirmado"></i>':''}</span>`).join('')}</div>`).join('');return `<div class="toolbar"><div><h2 class="section-title">Cronograma consolidado</h2><p>${state.data.milestones.length} marcos preliminares, separados das datas oficialmente confirmadas.</p></div></div><section class="panel"><div class="timeline-wrapper">${hs}${rows}</div><p class="timeline-legend">▧ Barras hachuradas = horizonte de planejamento. Uma barra não implica compromisso aprovado, realização nem atraso.</p></section>`}
  function history(){const entries=(state.data.audit_history||[]);return `<div class="toolbar"><div><h2 class="section-title">Histórico de atualizações</h2><p>Registro auditável das alterações efetuadas e encaminhadas à base.</p></div><div class="toolbar-right"><span class="count-chip">Revisão ${Number(state.data.revision)||0}</span><button class="btn btn-outline" data-action="export">Exportar base</button></div></div><section class="panel">${entries.length?entries.map(e=>`<div class="history-entry"><strong>${esc(e.title||e.entity_id)}</strong> <span class="pill">${esc(e.type)}</span><p>Registro: ${esc(e.evidence||'—')}</p><time>${fmtTime(e.at)} · ${esc(e.actor)}</time></div>`).join(''):`<div class="empty-state"><h3>Nenhuma edição registrada nesta base</h3><p>O histórico começará quando você salvar alterações de projetos ou demandas.</p></div>`}</section><div style="height:15px"></div><div class="callout">Um envio confirmado cria novo commit no GitHub; a API recusa sobrescritas se outra pessoa tiver alterado a versão remota. O histórico de commits também permanece no repositório.</div>`}

  const quickNorm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  function quickItems(){
    if(!state.data)return [];
    const d=state.data, out=[];
    const names=new Map(d.projects.map(p=>[p.id,p.name]));
    const add=(kind,id,title,detail,extra='')=>{
      const item={kind,id:String(id),title:String(title||''),detail:String(detail||'')};
      item.search=quickNorm([item.id,item.title,item.detail,extra].join(' '));
      item.titleNorm=quickNorm(item.title);
      item.idNorm=quickNorm(item.id);
      out.push(item);
    };
    for(const p of d.projects||[])
      add('Projeto',p.id,p.name,[p.group,p.owner_display,p.status_current].filter(Boolean).join(' · '),[p.owner,p.scope,p.next_action,p.note,p.last_report,(p.sei||[]).join(' ')].join(' '));
    for(const r of d.routines||[])
      add('Demanda',r.id,r.action,[names.get(r.project_id)||r.project_id||'Sem projeto',r.owner==='A confirmar'?r.owner_suggested:r.owner,r.sei||''].filter(Boolean).join(' · '),[r.status_current,r.priority,r.last_report,r.evidence].join(' '));
    for(const s of d.sei_tracking||[])
      add('SEI',s.id,s.number+' — '+s.title,[s.current_unit,s.responsible,s.status_current].filter(Boolean).join(' · '),[s.number,s.last_reported_unit,s.awaiting,s.last_movement,s.evidence].join(' '));
    for(const m of d.milestones||[])
      add('Marco',m.id,m.name,[names.get(m.project_id)||m.project_id||'Sem projeto',m.start_month,m.end_month].filter(Boolean).join(' · '),[m.note,m.date_kind].join(' '));
    const owners=dedupe((d.routines||[]).flatMap(r=>routineAssignees(r).names)).filter(n=>n!=='A confirmar');
    for(const name of owners){
      const total=d.routines.filter(r=>routineAssignees(r).names.includes(name)).length;
      add('Responsável',name,name,total+' demanda(s) vinculada(s)','pessoa equipe servidor');
    }
    return out;
  }
  function quickMatches(query){
    const q=quickNorm(query);
    if(q.length<2)return [];
    const terms=q.split(/\s+/).filter(Boolean);
    return quickItems().filter(x=>terms.every(w=>x.search.includes(w))).map(x=>{
      let score=x.idNorm===q?100:x.titleNorm===q?90:x.idNorm.startsWith(q)?80:x.titleNorm.startsWith(q)?70:x.titleNorm.includes(q)?50:20;
      if(x.kind==='SEI'&&/\d/.test(q))score+=15;
      return {...x,score};
    }).sort((a,b)=>b.score-a.score||a.kind.localeCompare(b.kind,'pt-BR')||a.title.localeCompare(b.title,'pt-BR'));
  }
  function showQuickResults(){
    const box=$('#quickResults'),input=$('#quickSearch'),clear=$('#quickClear');
    if(!box||!input)return;
    const q=state.quickQuery.trim();
    clear.hidden=!q;input.setAttribute('aria-expanded',String(Boolean(q)));
    if(!q){box.hidden=true;box.innerHTML='';return}
    box.hidden=false;
    if(quickNorm(q).length<2){box.innerHTML='<p class="quick-result-empty">Digite pelo menos dois caracteres.</p>';return}
    const found=quickMatches(q),shown=found.slice(0,40);
    const items=shown.map(x=>'<button type="button" class="quick-result-item" data-action="quick-open" data-kind="'+esc(x.kind)+'" data-id="'+esc(x.id)+'"><span class="quick-result-kind">'+esc(x.kind)+'</span><span class="quick-result-text"><strong>'+esc(x.title)+'</strong><small>'+esc(x.detail)+'</small></span><span class="quick-result-arrow" aria-hidden="true">↗</span></button>').join('');
    box.innerHTML='<div class="quick-result-header"><strong>'+found.length+' resultado(s)</strong><span>'+(found.length>40?'Exibindo 40; refine a pesquisa':'Clique para abrir o registro')+'</span></div>'+(items?'<div class="quick-result-list">'+items+'</div>':'<p class="quick-result-empty">Nenhum registro encontrado. Tente outra palavra ou número SEI.</p>');
  }
  function closeQuickResults(){
    state.quickQuery='';
    const input=$('#quickSearch');
    if(input)input.value='';
    showQuickResults();
  }
  function openQuickResult(kind,id){
    closeQuickResults();
    if(kind==='Projeto'){view('projects');projectDetails(id);return}
    if(kind==='Demanda'){view('routines');editRoutine(id);return}
    if(kind==='SEI'){view('seis');seiDetails(id);return}
    if(kind==='Responsável'){state.responsibleName=id;view('owners');return}
    if(kind==='Marco'){
      const m=(state.data.milestones||[]).find(x=>x.id===id);
      if(!m)return;
      const p=state.data.projects.find(x=>x.id===m.project_id);
      view('timeline');
      openModal('Marco: '+m.name,'<div class="detail-grid"><div class="detail-field"><label>Projeto</label><p>'+esc(p?.name||m.project_id||'A definir')+'</p></div><div class="detail-field"><label>Período registrado</label><p>'+esc(m.start_month||'—')+' a '+esc(m.end_month||'—')+'</p></div><div class="detail-field"><label>Natureza</label><p>'+esc(m.date_kind||'Planejamento')+'</p></div></div><p>'+esc(m.note||'Sem observações adicionais.')+'</p>');
    }
  }
  function enhanceMobileTables(root){
    if(!root)return;
    root.querySelectorAll('table.data-table').forEach(table=>{
      const labels=Array.from(table.querySelectorAll('thead th'),h=>h.textContent.trim());
      table.querySelectorAll('tbody tr').forEach(row=>{
        Array.from(row.cells).forEach((cell,i)=>{
          if(cell.colSpan>1)return;
          const label=labels[i];
          if(label)cell.dataset.mobileLabel=label;
          else cell.dataset.mobileAction='true';
        });
      });
    });
  }
  function render(){if(!state.data&&state.view!=='trello')return;document.querySelectorAll('[data-view]').forEach(b=>{let active=b.dataset.view===state.view;b.classList.toggle('active',active);active?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current')});let root=$('#viewRoot');if(state.view==='trello'){window.EnajuTrello.mount(root,state.data?.sei_tracking||[]);if(state.data)updateSyncUI();return}root.innerHTML=({overview,projects,routines,owners:ownersView,seis,timeline,history}[state.view]||overview)();enhanceMobileTables(root);updateSyncUI();bindFilters()}
  function bindFilters(){const q=$('#q'),g=$('#groupFilter'),s=$('#statusFilter'),o=$('#ownerFilter');if(q)q.addEventListener('input',e=>{state.search=e.target.value;refreshTableOnly()});if(g)g.addEventListener('change',e=>{state.group=e.target.value;render()});if(s)s.addEventListener('change',e=>{state.status=e.target.value;render()});if(o)o.addEventListener('change',e=>{state.owner=e.target.value;render()})}
  function refreshTableOnly(){const old=$('.table-wrap');if(old){old.outerHTML=projectTable(state.view==='overview');enhanceMobileTables($('#viewRoot'));}}
  function projectDetails(id){let p=state.data.projects.find(x=>x.id===id);if(!p)return;const tasks=state.data.routines.filter(x=>x.project_id===id),ms=state.data.milestones.filter(x=>x.project_id===id),src=state.data.sources.filter(x=>(p.source_ids||[]).includes(x.id));openModal(p.name,`<div class="detail-grid"><div class="detail-field"><label>Referência</label><p>${esc(p.id)} · ${esc(p.group)}</p></div><div class="detail-field"><label>Responsável sugerido</label><p>${esc(p.owner_display)}</p></div><div class="detail-field"><label>Situação atual</label><p><span class="badge ${cls(normalizedStatus(p))}">${esc(normalizedStatus(p))}</span></p></div><div class="detail-field"><label>Execução</label><p>${progress(p)===null?'Não homologada':progress(p)+'%'}</p></div><div class="detail-field"><label>Horizonte de planejamento</label><p>${esc(p.horizon_display||'—')}</p></div><div class="detail-field"><label>Processos SEI citados</label><p>${esc((p.sei||[]).join(' · ')||'—')}</p></div></div><div class="detail-section"><h3>Escopo</h3><p class="explain">${esc(p.scope||'Não registrado')}</p></div><div class="detail-section"><h3>Último relato documentado</h3><p class="explain">${esc(p.last_report||'—')} · ${esc(dateBR(p.last_source_date))}</p><p class="explain">A data da última consulta não comprova mudança de situação.</p></div><div class="detail-section"><h3>Próxima providência</h3><p>${esc(p.next_action||'A definir')}</p></div><div class="detail-section"><h3>Marcos vinculados (${ms.length})</h3>${ms.length?`<ul>${ms.map(m=>`<li>${esc(m.name)} — ${monthLabel(m.start_month)} a ${monthLabel(m.end_month)} (proposto)</li>`).join('')}</ul>`:'<p class="explain">Nenhum marco cadastrado.</p>'}</div><div class="detail-section"><h3>Demandas vinculadas (${tasks.length})</h3>${tasks.length?`<ul>${tasks.map(r=>`<li>${esc(r.action)}</li>`).join('')}</ul>`:'<p class="explain">Nenhuma demanda vinculada.</p>'}</div><div class="detail-section"><h3>Fontes registradas (${src.length})</h3><ul>${src.map(s=>`<li>${esc(s.title)} (${dateBR(s.date)})</li>`).join('')}</ul></div><div class="warning-inline">Atribuições por área não equivalem a designação formal. Percentuais só são exibidos quando há entregas pactuadas e evidências de aceite.</div><div class="form-actions"><button class="btn btn-outline" data-action="close-modal">Voltar</button><button class="btn btn-solid" data-action="edit-project" data-id="${esc(p.id)}">Editar projeto</button></div>`)}
  const field=(label,name,val,full=false,extra='')=>`<div class="field ${full?'full':''}"><label for="f_${esc(name)}">${esc(label)}</label><input id="f_${esc(name)}" name="${esc(name)}" value="${esc(val??'')}" ${extra}></div>`;
  const textField=(label,name,val,full=true)=>`<div class="field ${full?'full':''}"><label for="f_${esc(name)}">${esc(label)}</label><textarea id="f_${esc(name)}" name="${esc(name)}" rows="3">${esc(val??'')}</textarea></div>`;
  const selectField=(label,name,val,arr)=>`<div class="field"><label for="f_${esc(name)}">${esc(label)}</label><select id="f_${esc(name)}" name="${esc(name)}">${arr.map(x=>`<option ${val===x?'selected':''} value="${esc(x)}">${esc(x)}</option>`).join('')}</select></div>`;
  const dateField=(label,name,val)=>`<div class="field"><label for="f_${esc(name)}">${esc(label)}</label><input type="date" id="f_${esc(name)}" name="${esc(name)}" value="${esc(val??'')}"></div>`;
  function editProject(id){let original=state.data.projects.find(x=>x.id===id);const p=original||{id:nextId('P',state.data.projects),name:'',group:'Governança',owner_display:'Fábio · Dr. Daniel',status_current:'A confirmar',next_action:'',sei:[],scope:'',target_date:null,verified_current:false,progress_pct:null,deliverables_total:null,deliverables_accepted:null};openModal(original?`Editar ${p.name}`:'Cadastrar projeto',`<form id="projectForm" class="form-grid"><input type="hidden" name="id" value="${esc(p.id)}">${field('Nome do projeto','name',p.name,false,'required maxlength="160"')}${selectField('Eixo','group',p.group,dedupe([...groups(),p.group]))}${field('Responsáveis (distribuição por área)','owner_display',p.owner_display)}${selectField('Situação informada','status_current',p.status_current||'A confirmar',STATUS)}${field('Processos SEI (separados por vírgula)','sei',(p.sei||[]).join(', '),true)}${textField('Próxima providência','next_action',p.next_action)}${textField('Escopo e entregas','scope',p.scope)}${dateField('Prazo confirmado de próximo marco','confirmed_due_date',p.confirmed_due_date)}${dateField('Horizonte proposto (se existir)','target_date',p.target_date)}<div class="field full"><label class="form-check"><input type="checkbox" name="verified_current" ${p.verified_current?'checked':''}> Confirmo que a situação e o prazo informado foram verificados em uma fonte atual</label></div><div class="field full"><label for="f_evidence">Fonte / justificativa da atualização</label><textarea name="evidence" id="f_evidence" placeholder="Ex.: SEI nº..., despacho de dd/mm, ata de reunião, decisão da coordenação"></textarea><div class="hint">Obrigatória para confirmar situação e para validar percentuais.</div></div><div class="field"><label for="f_total">Total de entregas pactuadas</label><input id="f_total" type="number" min="1" step="1" name="deliverables_total" value="${esc(p.deliverables_total??'')}"></div><div class="field"><label for="f_accepted">Entregas formalmente aceitas</label><input id="f_accepted" type="number" min="0" step="1" name="deliverables_accepted" value="${esc(p.deliverables_accepted??'')}"></div><div class="field full"><div class="hint">O percentual será calculado: entregas aceitas ÷ entregas pactuadas × 100. Sem total pactuado e fonte, ficará em branco. A evidência também precisa sustentar os aceites.</div></div><div class="form-actions full"><button type="button" class="btn btn-outline" data-action="close-modal">Cancelar</button><button class="btn btn-solid" type="submit">Salvar edição local</button></div></form>`);$('#projectForm').addEventListener('submit',e=>{e.preventDefault();const f=new FormData(e.target);const name=String(f.get('name')||'').trim(),ev=String(f.get('evidence')||'').trim(),checked=f.has('verified_current'),totalRaw=String(f.get('deliverables_total')||''),acceptedRaw=String(f.get('deliverables_accepted')||'');if(!name){showToast('Informe o nome do projeto.');return}if(checked&&!ev){showToast('Para validar a situação atual, informe a evidência.');return}const hasTotals=totalRaw!==''||acceptedRaw!=='';if(hasTotals&&(!totalRaw||!acceptedRaw)){showToast('Informe tanto o total pactuado quanto o número aceito.');return}let total=hasTotals?Number(totalRaw):null,accepted=hasTotals?Number(acceptedRaw):null;if(hasTotals&&(!Number.isInteger(total)||total<=0||!Number.isInteger(accepted)||accepted<0||accepted>total||!ev)){showToast('Total e aceite precisam ser inteiros válidos e acompanhados de evidência.');return}const previous=original?clone(original):null;let current={...p,name,group:String(f.get('group')),owner_display:String(f.get('owner_display')).trim(),status_current:String(f.get('status_current')),next_action:String(f.get('next_action')).trim(),scope:String(f.get('scope')).trim(),sei:String(f.get('sei')).split(',').map(x=>x.trim()).filter(Boolean),confirmed_due_date:String(f.get('confirmed_due_date')||'')||null,verified_current:checked,owner_confirmed:checked&&!!ev,target_date:String(f.get('target_date')||'')||null,deliverables_total:total,deliverables_accepted:accepted,progress_pct:hasTotals?Math.round(accepted/total*100):null,progress_validated:hasTotals,progress_evidence:hasTotals?ev:null,last_checked_at:new Date().toISOString(),last_update_evidence:ev||null};if(!checked&&current.status_current!=='A confirmar')current.status_current='A confirmar';current.horizon_display=current.target_date?`Horizonte proposto: ${monthLabel(current.target_date)}`:'Não informado';current.target_kind='Proposto';current.due_confirmed=checked&&Boolean(current.confirmed_due_date);if(original){Object.assign(original,current)}else{state.data.projects.push(current)}appendAudit('projeto',current.id,`Atualização de ${current.name}`,previous,current,ev);closeModal();render();showToast('Projeto editado localmente. Conecte o GitHub e clique em Enviar alterações.')})}
  function nextId(prefix,list){let n=Math.max(0,...list.map(x=>Number(String(x.id).replace(/\D/g,''))||0));return prefix+String(n+1).padStart(2,'0')}
  function editRoutine(id){let original=state.data.routines.find(x=>x.id===id);let r=original||{id:nextId('R',state.data.routines),action:'',project_id:'',owner:'A confirmar',status_current:'A confirmar',due_kind:'Não confirmado',sei:'',verified_current:false};let options=['',...state.data.projects.map(p=>p.id)];openModal(original?'Editar demanda':'Cadastrar demanda',`<form id="routineForm" class="form-grid"><input type="hidden" name="id" value="${esc(r.id)}">${field('Atividade ou demanda','action',r.action,true,'required maxlength="250"')}<div class="field"><label for="f_project_id">Projeto vinculado</label><select id="f_project_id" name="project_id">${options.map(x=>`<option ${r.project_id===x?'selected':''} value="${esc(x)}">${esc(x?x+' — '+state.data.projects.find(p=>p.id===x)?.name:'Sem vínculo / a definir')}</option>`).join('')}</select></div>${field('Responsável','owner',r.owner)}${field('Processo SEI','sei',r.sei)}${selectField('Situação','status_current',r.status_current||'A confirmar',STATUS)}${dateField('Prazo da atividade','due_date',r.due_date)}${selectField('Natureza do prazo','due_kind',r.due_kind||'Não confirmado',['Não confirmado','Proposto','Confirmado'])}${textField('Último encaminhamento','last_report',r.last_report)}<div class="field full"><label class="form-check"><input type="checkbox" name="verified_current" ${r.verified_current?'checked':''}> Tenho confirmação atual desta informação</label></div>${textField('Fonte da atualização / decisão','evidence','')}<div class="form-actions full"><button type="button" class="btn btn-outline" data-action="close-modal">Cancelar</button><button type="submit" class="btn btn-solid">Salvar edição local</button></div></form>`);$('#routineForm').addEventListener('submit',e=>{e.preventDefault();const f=new FormData(e.target),action=String(f.get('action')||'').trim(),ev=String(f.get('evidence')||'').trim(),verified=f.has('verified_current');if(!action){showToast('Informe a atividade.');return}if(verified&&!ev){showToast('Informe a evidência que confirma a situação.');return}const pid=String(f.get('project_id')||'');let curr={...r,action,project_id:pid,owner:String(f.get('owner')).trim()||'A confirmar',sei:String(f.get('sei')).trim(),status_current:verified?String(f.get('status_current')):'A confirmar',due_date:String(f.get('due_date')||'')||null,due_kind:String(f.get('due_kind')),last_report:String(f.get('last_report')).trim(),verified_current:verified,evidence:ev||null};let p=state.data.projects.find(x=>x.id===pid);curr.owner_suggested=p?.owner_display||null;if(curr.due_kind==='Confirmado'&&(!curr.due_date||!verified)){showToast('Prazo confirmado exige data e evidência atual.');return}let before=original?clone(original):null;if(original)Object.assign(original,curr);else state.data.routines.push(curr);appendAudit('demanda',curr.id,`Atualização: ${action}`,before,curr,ev);closeModal();render();showToast('Demanda registrada localmente. Envie as alterações para gravá-la no GitHub.')})}
  function connect(){if(state.token){if(state.dirty&&!confirm('Há alterações não enviadas. Deseja desconectar mesmo assim?'))return;state.token=null;state.sha=null;state.githubUser=null;render();showToast('Sessão GitHub encerrada. Nenhuma credencial foi salva.');return}openModal('Conectar à base no GitHub',`<div class="attention-note">Conecte-se usando um <strong>token de acesso refinado (fine-grained)</strong> com permissão <strong>Contents: Read and write</strong> exclusivamente para <b>${esc(REPO)}</b>. O token é mantido somente na memória desta aba e não é salvo na base ou no navegador.</div><form id="connectForm"><div class="field"><label for="ghToken">Token de acesso ao repositório</label><input type="password" id="ghToken" name="token" required autocomplete="off" spellcheck="false" placeholder="github_pat_..."><p class="hint">Use apenas um token criado por você. Nunca o coloque em documentos, no chat ou no código-fonte do repositório.</p></div><div class="form-actions"><button type="button" class="btn btn-outline" data-action="close-modal">Cancelar</button><button class="btn btn-solid" type="submit">Conectar e ler a base</button></div></form>`);$('#connectForm').addEventListener('submit',async e=>{e.preventDefault();const token=String(new FormData(e.target).get('token')||'').trim();if(!token)return;const button=e.submitter;button.disabled=true;button.textContent='Conectando...';try{const r=await apiGet(token);if(!r.content)throw Error('O arquivo data/portfolio.json não foi encontrado no repositório.');let remote=validateBase(JSON.parse(decodeBase64(r.content)));const sameBaseline=JSON.stringify(remote)===JSON.stringify(state.baseLocal);if(state.dirty&&!sameBaseline){throw Error('A base remota mudou em relação à cópia usada nesta sessão. Exporte o JSON local antes de recarregar, para evitar perda ou sobrescrita de dados.')}if(!state.dirty){state.data=remote;state.baseLocal=clone(remote);state.changes=0}state.sha=r.sha;state.token=token;try{const u=await fetch('https://api.github.com/user',{headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json'}});if(u.ok)state.githubUser=(await u.json()).login}catch{}closeModal();banner('Conexão autenticada. Alterações locais preservadas quando correspondem à versão remota; o envio ocorre somente ao clicar em “Enviar alterações”.');render();showToast(state.dirty?'GitHub conectado. Suas edições locais estão prontas para envio.':'GitHub conectado com sucesso.') }catch(err){showToast('Não foi possível conectar: '+err.message);button.disabled=false;button.textContent='Conectar e ler a base'}})}
  async function apiGet(token){let r=await fetch(API,{headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},cache:'no-store'});if(!r.ok){if(r.status===404)throw Error('Repositório/arquivo não encontrado ou sem permissão; confira a organização e o arquivo data/portfolio.json.');if(r.status===401||r.status===403)throw Error('Acesso negado. Confira as permissões e validade do token.');throw Error(`GitHub HTTP ${r.status}`)}return r.json()}
  function decodeBase64(s){const bin=atob(s.replace(/\s/g,''));const bytes=Uint8Array.from(bin,ch=>ch.charCodeAt(0));return new TextDecoder().decode(bytes)}
  function encodeBase64(s){const b=new TextEncoder().encode(s);let chunk='',parts=[];for(let i=0;i<b.length;i++){chunk+=String.fromCharCode(b[i]);if(chunk.length>14000){parts.push(chunk);chunk=''}}parts.push(chunk);return btoa(parts.join(''))}
  async function sendChanges(){if(!state.token||!state.sha){showToast('Conecte o GitHub para enviar alterações.');return}if(!state.dirty){showToast('Não há alterações pendentes.');return}const btn=$('#btnSend');btn.disabled=true;btn.firstChild.nodeValue='Enviando... ';try{const payload=clone(state.data);payload.last_saved_at=new Date().toISOString();payload.last_saved_by=state.githubUser||'conta autenticada';payload.revision=(Number(payload.revision)||0)+1;let r=await fetch(API,{method:'PUT',headers:{Authorization:`Bearer ${state.token}`,Accept:'application/vnd.github+json','Content-Type':'application/json','X-GitHub-Api-Version':'2022-11-28'},body:JSON.stringify({message:`ENAJU: atualizar carteira gerencial (revisão ${payload.revision})`,content:encodeBase64(JSON.stringify(payload,null,2)+'\n'),sha:state.sha})});if(!r.ok){let message='';try{message=(await r.json()).message}catch{}if(r.status===409||r.status===422)throw Error('Conflito de versão: outra edição pode ter sido publicada. Exporte seu JSON local antes de recarregar a base remota. '+message);throw Error(`GitHub HTTP ${r.status}: ${message}`)}let result=await r.json();state.data=payload;state.baseLocal=clone(payload);state.sha=result.content?.sha||state.sha;state.dirty=false;state.changes=0;render();showToast('Alterações gravadas no GitHub em um novo commit.') }catch(err){showToast('Envio não concluído: '+err.message)}finally{btn.firstChild.nodeValue='Enviar alterações ';updateSyncUI()}}
  async function reload(){if(state.dirty&&!confirm('Há alterações locais não enviadas. Deseja descartá-las ao recarregar?'))return;try{if(state.token){const remote=await apiGet(state.token);state.data=validateBase(JSON.parse(decodeBase64(remote.content)));state.sha=remote.sha}else{const r=await fetch('data/portfolio.json',{cache:'no-store'});if(!r.ok)throw Error(`HTTP ${r.status}`);state.data=validateBase(await r.json())}state.baseLocal=clone(state.data);state.dirty=false;state.changes=0;render();showToast('Base recarregada.') }catch(e){showToast('Falha ao recarregar: '+e.message)}}
  function exportJSON(){const blob=new Blob([JSON.stringify(state.data,null,2)+'\n'],{type:'application/json;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`ENAJU_Base_${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(url);showToast('Cópia JSON exportada. O arquivo não foi enviado ao GitHub.')}
  async function importJSON(file){if(!file)return;try{if(file.size>5*1024*1024)throw Error('O arquivo supera 5 MB.');let data=validateBase(JSON.parse(await file.text()));if(!confirm(`Importar ${data.projects.length} projetos, ${data.routines.length} demandas e ${data.milestones.length} marcos? A base carregada será substituída localmente; o envio remoto exigirá confirmação e conexão GitHub.`))return;state.data=data;state.dirty=true;state.changes++;render();showToast('Base importada localmente. Use Enviar alterações após revisar os dados.') }catch(e){showToast('Falha na importação: '+e.message)}finally{$('#importInput').value=''}}
  document.addEventListener('click',e=>{const n=e.target.closest('[data-action]');if(!n)return;const action=n.dataset.action,id=n.dataset.id||'';if(action==='close-modal')closeModal();if(action==='detail-project')projectDetails(id);if(action==='detail-sei')seiDetails(id);if(action==='send-sei-update')submitSeiUpdate(id,n.closest('.sei-update-cell'));if(action==='edit-sei')editSei(id);if(action==='new-sei')editSei('');if(action==='edit-project')editProject(id);if(action==='new-project')editProject('');if(action==='select-owner'){state.responsibleName=n.dataset.owner||'';view('owners')}if(action==='quick-open')openQuickResult(n.dataset.kind||'',id);if(action==='edit-routine')editRoutine(id);if(action==='new-routine')editRoutine('');if(action==='navigate')view(n.dataset.target);if(action==='dash-status'){state.search='';state.group='';state.owner='';state.status=n.dataset.filter||'';view('projects')}if(action==='dash-group'){state.search='';state.group=n.dataset.filter||'';state.owner='';state.status='';view('projects')}if(action==='export')exportJSON()});
  document.addEventListener('input',e=>{const input=e.target.closest('textarea[data-sei-draft]');if(input)state.seiDrafts[input.dataset.seiDraft]=input.value});
  $('#mainnav').addEventListener('click',e=>{const button=e.target.closest('[data-view]');if(button)view(button.dataset.view)});
  $('#quickSearch').addEventListener('input',e=>{state.quickQuery=e.target.value;showQuickResults()});
  $('#quickSearch').addEventListener('focus',()=>{if(state.quickQuery)showQuickResults()});
  $('#quickSearch').addEventListener('keydown',e=>{if(e.key==='Enter'){const first=quickMatches(state.quickQuery)[0];if(first){e.preventDefault();openQuickResult(first.kind,first.id)}}else if(e.key==='Escape'){e.preventDefault();closeQuickResults();$('#quickSearch').blur()}});
  $('#quickClear').addEventListener('click',()=>{closeQuickResults();$('#quickSearch').focus()});
  document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('#quickSearch').focus();$('#quickSearch').select()}});
  document.addEventListener('click',e=>{if(!e.target.closest('.quick-find-area')&&state.quickQuery){$('#quickResults').hidden=true;$('#quickSearch').setAttribute('aria-expanded','false')}});

  $('#closeModal').addEventListener('click',closeModal);
  $('#btnConnect').addEventListener('click',connect);
  $('#btnSend').addEventListener('click',sendChanges);
  $('#btnSync').addEventListener('click',reload);
  $('#btnExport').addEventListener('click',exportJSON);
  $('#btnImport').addEventListener('click',()=>$('#importInput').click());
  $('#importInput').addEventListener('change',e=>importJSON(e.target.files[0]));
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#modal').hidden)closeModal()});
  window.addEventListener('beforeunload',e=>{if(state.dirty){e.preventDefault();e.returnValue=''}});
  loadBase();
})();