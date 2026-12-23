import { id, roles, permissions } from './db.js';
import { safeUser } from './auth.js';

export function check(condition,message='Action not allowed.',status=403){
  if(!condition) throw Object.assign(new Error(message),{status});
}
const clean=v=>typeof v==='string'?v.trim():'';
const now=()=>new Date().toISOString();
export const district=(u,i)=>u.state===i.state && !!u.district && u.district===i.district;
export const local=(u,i)=>district(u,i) && !!u.areaId && u.areaId===i.areaId;
const worker=(u,i)=>local(u,i) && u.department===i.department && i.assignedOfficerId===u.id;
export function visible(u,i){
  if(u.role==='ADMIN') return true;
  if(i.status==='VOLUNTEER_REVIEW')return (u.role==='COLLECTOR'&&district(u,i))||i.citizenId===u.id||(u.role==='VOLUNTEER'&&local(u,i));
  if(i.status==='AWAITING_CONSENT'||i.consent?.approved===false) return i.citizenId===u.id || (i.submittedBy===u.id && local(u,i));
  switch(u.role){
    case 'CITIZEN':return i.citizenId===u.id;
    case 'VOLUNTEER':case 'MEDIATOR':return local(u,i);
    case 'COLLECTOR':return district(u,i);
    case 'DEPARTMENT_WORKER':return worker(u,i);
    default:return false;
  }
}
export function present(db,u,i){
  const staff=['ADMIN','MEDIATOR','COLLECTOR'].includes(u.role);
  const own=[i.citizenId,i.submittedBy].includes(u.id);
  if(u.role==='VOLUNTEER'&&!own){
    const {id,title,category,priority,status,createdAt,constituency,areaId,district,department}=i;
    return {id,title,category,priority,status,createdAt,constituency,areaId,district,department,history:[],attachments:[],restricted:true,
      activities:i.activities.filter(a=>a.volunteerId===u.id)};
  }
  const out={...i,assignedOfficerName:db.users.find(x=>x.id===i.assignedOfficerId)?.name};
  delete out.submissionId;
  if(staff) out.feedback=db.feedback.filter(f=>f.issueId===i.id);
  if(!staff){
    delete out.external;
    delete out.assignments;
    delete out.funding;
    delete out.reports;
    if(i.status!=='RESOLVED'&&u.role!=='DEPARTMENT_WORKER')delete out.completion;
    out.activities=i.activities.filter(a=>a.volunteerId===u.id);
    out.history=i.history.filter(e=>e.visibility!=='INTERNAL');
    out.updates=i.updates.filter(e=>e.visibility==='PUBLIC');
    if(u.role!=='DEPARTMENT_WORKER') out.history=out.history.filter(e=>e.visibility!=='TEAM');
    if(!own){delete out.citizenName;delete out.citizenId;}
  }
  return out;
}
export function assignArea(db,user,input){
  if(user.role==='ADMIN') return;
  const a=db.areas.find(x=>x.active && x.id===input.areaId);
  check(a,'Select an active location.',400);
  Object.assign(user,{areaId:a.id,state:a.state,district:a.district,constituency:a.constituency});
  if(user.role==='DEPARTMENT_WORKER'){
    check(db.departments.includes(input.department),'Select a department.',400);
    user.department=input.department;
  }
  if(user.active && user.role==='COLLECTOR')
    check(!db.users.some(x=>x.id!==user.id&&x.active&&x.role==='COLLECTOR'&&district(user,x)),'This district already has an active Collector.',409);
}
export function manage(db,u,p){
  check(u.role==='ADMIN');
  if(p.action==='account'){
    const target=db.users.find(x=>x.id===p.userId);
    check(target && target.id!==u.id);
    if(p.operation==='suspend') {target.active=false;target.sessionVersion=(target.sessionVersion??0)+1;delete target.inviteHash;delete target.inviteExpires;target.pendingInvite=false;} 
    else {
      check(['activate','move'].includes(p.operation));
      check(!target.pendingInvite,'Staff must activate their invitation first.',409);
      if(p.operation==='activate'){check(target.passwordHash,'Issue a new invitation for this account.',409);target.active=true;target.pending=false;}
      assignArea(db,target,{areaId:p.areaId||target.areaId,department:p.department||target.department});
    }
    return {user:safeUser(target)};
  }
  if(p.action==='permission'){
    check(roles.includes(p.role)&&permissions[p.role].includes(p.permission));
    const set=new Set(db.disabled[p.role]||[]);
    if(p.enabled===true)set.delete(p.permission);else set.add(p.permission);
    db.disabled[p.role]=[...set];
  } else if(p.action==='area'){
    const fields=['state','district','constituency','region','locality'];
    check(['Urban','Rural'].includes(p.kind)&&fields.every(k=>clean(p[k])),'Complete the location hierarchy.',400);
    const a={id:id('area'),kind:p.kind,active:true};
    fields.forEach(k=>a[k]=clean(p[k]));
    for(const x of db.areas){
      if(x.state.toLowerCase()===a.state.toLowerCase()) a.state=x.state;
      if(x.state===a.state&&x.district.toLowerCase()===a.district.toLowerCase())a.district=x.district;
    }
    check(!db.areas.some(x=>x.kind===a.kind&&fields.every(k=>x[k].toLowerCase()===a[k].toLowerCase())),'Location exists.',409);
    db.areas.push(a);
  } else if(p.action==='toggleArea'){
    const a=db.areas.find(x=>x.id===p.areaId);
    check(a);
    check(!a.active||!db.users.some(x=>x.active&&x.areaId===a.id),'Reassign active accounts first.',409);
    a.active=!a.active;
  } else {
    check(['departments','categories'].includes(p.action));
    const list=db[p.action], value=clean(p.value);
    check(value,'Provide a name.',400);
    if(p.remove){
      check(!db.issues.some(i=>(p.action==='departments'?i.department:i.category)===value)&&!(p.action==='departments'&&db.users.some(x=>x.department===value)),'This entry is in use.',409);
      db[p.action]=list.filter(x=>x!==value);
    }else if(!list.some(x=>x.toLowerCase()===value.toLowerCase())) list.push(value);
  }
  return {ok:true};
}

function files(items=[]){
  check(Array.isArray(items)&&items.length<=10,'Choose up to ten files.',400);
  let total=0;
  return items.map(f=>{
    const type=clean(f?.type).toLowerCase();
    check(/^(?:(?:image|video|audio)\/[a-z0-9.+-]+|application\/pdf)$/.test(type)&&typeof f.data==='string'&&
      f.data.startsWith('data:'+type+';base64,'),'Unsupported attachment.',400);
    const raw=f.data.slice(f.data.indexOf(',')+1);
    const size=Buffer.from(raw,'base64').length;
    check(size>0&&size<=10485760&&/^[a-z0-9+/]+=*$/i.test(raw),'Invalid file or size over 10 MB.',400);
    total+=size;
    check(total<=30*1024*1024,'Choose up to 30 MB in total.',400);
    return {type,size,name:clean(f.name),data:f.data};
  });
}
export const activities=['Cleanliness drive','Public awareness','Citizen reporting support','Community coordination'];
export function workflow(db,userId,issueId,p){
  const u=db.users.find(x=>x.id===userId&&x.active);
  check(u,'Sign in again.',401);
  const role=u.role, action=p.action, note=clean(p.note);
  function allow(permission,...allowed){
    check(allowed.includes(role)&&permissions[role].includes(permission)&&!db.disabled[role]?.includes(permission));
  }
  const time=now();
  let i=db.issues.find(x=>x.id===issueId);
  let recipients=new Set(), visibility='PUBLIC';
  function notify(test){db.users.filter(x=>x.active&&test(x)).forEach(x=>recipients.add(x.id));}
  const mediators=()=>notify(x=>x.role==='MEDIATOR'&&local(x,i));
  const collectors=()=>notify(x=>x.role==='COLLECTOR'&&district(x,i));
  const owners=()=>{recipients.add(i.citizenId);recipients.add(i.submittedBy);};
  const detail=()=>check(note,'Provide a message or reason.',400);
  const requireStatus=(...choices)=>check(choices.includes(i.status),'This action is unavailable at the current stage.',409);
  const previous=i?.status||null;
  let message=note;
  if(!issueId){
    allow('report','CITIZEN','VOLUNTEER');
    const submissionId=clean(p.submissionId);
    if(submissionId){
      check(submissionId.length<=80,'Invalid submission identifier.',400);
      const prior=db.issues.find(x=>x.submittedBy===u.id&&x.submissionId===submissionId);
      if(prior){check(visible(u,prior));return {issue:present(db,u,prior)};}
    }
    check(clean(p.title).length<=120&&clean(p.location).length<=200,'Title or location is too long.',400);
    const attachments=files(p.attachments);
    check(clean(p.description).length>=10||attachments.some(f=>f.type.startsWith('audio/')),'Enter at least 10 characters or attach a voice note.',400);
    check(clean(p.location)&&db.categories.includes(p.category),'Select a category and provide a location.',400);
    let owner=u;
    if(clean(p.citizen)){
      allow('assist','VOLUNTEER');
      owner=db.users.find(x=>x.username.toLowerCase()===clean(p.citizen).replace(/^@/,'').toLowerCase()&&x.active&&x.role==='CITIZEN'&&local(u,x));
      check(owner,'Choose a citizen in your assigned area.',400);
    }
    const original={title:clean(p.title)||p.category+' concern',category:p.category,description:clean(p.description),location:clean(p.location)};
    i={...original,original,submissionId,id:id('issue'),createdAt:time,areaId:u.areaId,state:u.state,district:u.district,constituency:u.constituency,
      citizenId:owner.id,citizenName:owner.name,submittedBy:u.id,submitterName:u.name,attachments,priority:'NORMAL',
      status:owner===u?'SUBMITTED':'AWAITING_CONSENT',activities:[],assignments:[],updates:[],history:[]};
    db.issues.push(i);
    if(role==='CITIZEN'&&p.route==='volunteer'&&!db.disabled.VOLUNTEER?.includes('forward')){
      notify(x=>x.role==='VOLUNTEER'&&local(x,i));
      if(recipients.size)i.status='VOLUNTEER_REVIEW';
    }
    if(i.status==='VOLUNTEER_REVIEW')message='Sent to local Volunteers';
    else if(owner===u){mediators();message='Submitted to Mediator';}
    else{owners();message='Citizen confirmation requested';}
  }else{
    check(i&&visible(u,i));
    if(i.status==='AWAITING_CONSENT') check(action==='consent');
    if(i.status==='VOLUNTEER_REVIEW')check(action==='forward');
    check(i.consent?.approved!==false);
    if(i.funding&&i.funding.status!=='SANCTION_RECORDED'&&['assign','external','progress','delay','complete'].includes(action)){
      check(role==='MEDIATOR');
      check(false,'Record the funding sanction before work begins.',409);
    }
    switch(action){
      case 'forward':
        requireStatus('VOLUNTEER_REVIEW');
        if(role==='CITIZEN')check(i.citizenId===u.id);
        else {allow('forward','VOLUNTEER');detail();}
        mediators();
        check(recipients.size,'No active Mediator in this area. Contact Admin.',409);
        i.status='FORWARDED';
        i.forwardedBy=u.id;
        message=role==='CITIZEN'?'Sent directly to Mediator':note;
        break;
      case 'consent':
        check(role==='CITIZEN'&&u.id===i.citizenId);requireStatus('AWAITING_CONSENT');
        i.status=p.approve===true?'SUBMITTED':'REJECTED';
        i.consent={by:u.id,at:time,approved:p.approve===true};
        message=i.consent.approved?'Assistance confirmed':'Assistance declined';
        if(i.consent.approved)mediators();
        break;
      case 'review':
        allow('review','MEDIATOR');requireStatus('SUBMITTED','FORWARDED','REOPENED','UNDER_REVIEW','NEEDS_INFORMATION','VERIFIED');
        check(['UNDER_REVIEW','ACCEPTED','REJECTED','NEEDS_INFORMATION'].includes(p.status));
        check(db.categories.includes(p.category)&&db.departments.includes(p.department)&&['NORMAL','HIGH','URGENT'].includes(p.priority),'Select a category, department and priority.',400);
        if(['REJECTED','NEEDS_INFORMATION'].includes(p.status))detail();
        Object.assign(i,{status:p.status,category:p.category,department:p.department,priority:p.priority});
        message=[p.category,p.department,p.priority,note].filter(Boolean).join(' / ');
        break;
      case 'requestFunding':{
        allow('review','MEDIATOR');requireStatus('ESCALATED','ACCEPTED');detail();
        check(i.escalated&&!i.assignedOfficerId&&!i.external&&(!i.funding||i.funding.status==='RETURNED'),'Funding review is unavailable.',409);
        check(/^[1-9][0-9]{0,11}$/.test(String(p.amount)),'Enter a positive amount in whole rupees.',400);
        collectors();check(recipients.size,'No active district Collector.',409);
        i.funding={status:'PENDING',amount:Number(p.amount),reason:note,requestedBy:u.id,requestedAt:time};
        message='Estimate INR '+i.funding.amount+' / '+note;
        visibility='INTERNAL';break;
      }
      case 'financeReview':{
        allow('finance','COLLECTOR');requireStatus('ESCALATED','ACCEPTED');detail();
        const f=i.funding;
        check(i.escalated&&f&&['PENDING','REFERRED'].includes(f.status),'No open funding review.',409);
        const decision=p.decision;
        check(decision==='RETURNED'||(f.status==='PENDING'?decision==='REFERRED':decision==='SANCTION_RECORDED'),'Invalid review step.',409);
        if(decision==='SANCTION_RECORDED'){
          const authority=clean(p.authority),reference=clean(p.reference),order=clean(p.order);
          check(authority&&reference,'Enter the sanctioning authority and sanction reference.',400);
          Object.assign(f,{authority,reference,order});
        }
        Object.assign(f,{status:decision,reviewedBy:u.id,reviewedAt:time,reviewNote:note});
        message=[decision,'INR '+f.amount,f.authority,f.reference,f.order,note].filter(Boolean).join(' / ');
        mediators();visibility='INTERNAL';break;
      }
      case 'assign':case 'external':
        allow('assign','MEDIATOR');
        requireStatus('ACCEPTED','ESCALATED','VERIFIED');
        check(!i.assignedOfficerId&&!i.external,'An assignment already exists.',409);
        detail();
        if(action==='assign'){
          const w=db.users.find(x=>x.id===p.workerId&&x.role==='DEPARTMENT_WORKER'&&x.active&&local(x,i)&&x.department===i.department);
          check(w,'Choose a worker in the same department and area.',400);
          i.assignedOfficerId=w.id;recipients.add(w.id);i.workStatus='PENDING';
        }else{
          check(clean(p.name)&&clean(p.contact),'Enter the authorized provider and contact details.',400);
          i.external={name:clean(p.name),contact:clean(p.contact),date:time,description:note};
          i.workStatus='ACCEPTED';
        }
        i.assignments.push({department:i.department,workerId:i.assignedOfficerId,external:i.external,at:time,instructions:note,by:u.id});
        i.status='ASSIGNED';visibility='TEAM';
        break;
      case 'recall':
        allow('assign','MEDIATOR');detail();
        requireStatus('ASSIGNED','IN_PROGRESS','ESCALATED','INSPECTION','ON_HOLD');
        check(i.assignedOfficerId||i.external);
        Object.assign(i.assignments.at(-1)||{},{recalledAt:time,recallReason:note});
        i.assignedOfficerId=null;i.external=null;i.status='ACCEPTED';i.workStatus='';
        visibility='TEAM';break;
      case 'accept':case 'decline':
        allow('work','DEPARTMENT_WORKER');check(worker(u,i)&&i.workStatus==='PENDING');detail();
        if(action==='decline'){
          if(!i.assignments.length)i.assignments.push({workerId:u.id,department:i.department});
          i.workStatus='REJECTED';i.status='ACCEPTED';
          Object.assign(i.assignments.at(-1)||{},{reason:note,rejectedAt:time});
          i.assignedOfficerId=null;
        }else i.workStatus='ACCEPTED';
        visibility='TEAM';mediators();if(i.escalated)collectors();break;
      case 'progress':case 'complete':case 'delay':
        if(role==='DEPARTMENT_WORKER'){allow('work','DEPARTMENT_WORKER');check(worker(u,i));}
        else {allow('review','MEDIATOR');check(!i.assignedOfficerId);}
        requireStatus('ASSIGNED','ACCEPTED','IN_PROGRESS','ESCALATED','INSPECTION','ON_HOLD');
        check(!i.assignedOfficerId||['ACCEPTED','IN_PROGRESS'].includes(i.workStatus));
        detail();
        i.delayed=action==='delay';
        if(action==='complete'){
          const evidence=files(p.evidence);
          check(evidence.length&&evidence.every(f=>f.type.startsWith('image/')||f.type==='application/pdf'),'Provide a completion photo or PDF.',400);
          i.completion={report:note,evidence,by:u.id,at:time};
          i.status='AWAITING_APPROVAL';i.workStatus='SUBMITTED';
        }else {i.status='IN_PROGRESS';i.workStatus='IN_PROGRESS';}
        mediators();if(i.escalated)collectors();break;
      case 'verify':case 'return':
        allow('review','MEDIATOR');requireStatus('AWAITING_APPROVAL');check(i.completion?.evidence.length);detail();
        i.completion.decision={by:u.id,at:time,note,approved:action==='verify'};
        (i.reports??=[]).push(i.completion);
        if(action==='verify'){
          i.status='RESOLVED';i.workStatus='COMPLETED';i.resolution=note;i.delayed=false;i.escalated=false;
        }else{i.status='IN_PROGRESS';i.workStatus='IN_PROGRESS';delete i.completion;}
        if(i.assignedOfficerId)recipients.add(i.assignedOfficerId);
        break;
      case 'escalate':
        allow('review','MEDIATOR');check(!i.escalated&&!['RESOLVED','REJECTED','FORWARDED','SUBMITTED','REOPENED','UNDER_REVIEW','NEEDS_INFORMATION'].includes(i.status),'Accept the complaint before escalating.',409);detail();
        check(db.users.some(x=>x.role==='COLLECTOR'&&district(x,i)&&x.active),'No active district Collector. Contact Admin.',409);
        i.escalated=true;if(i.status==='ACCEPTED')i.status='ESCALATED';
        collectors();break;
      case 'instruction':case 'requestReport':
        allow('coordinate','COLLECTOR');detail();mediators();visibility='TEAM';
        if(i.assignedOfficerId)recipients.add(i.assignedOfficerId);
        break;
      case 'message':
        allow('communicate','CITIZEN','VOLUNTEER','MEDIATOR','DEPARTMENT_WORKER');detail();
        check(role!=='VOLUNTEER'||u.id===i.submittedBy);
        mediators();
        if(role==='DEPARTMENT_WORKER'||p.team===true&&role==='MEDIATOR'){
          visibility='TEAM';collectors();if(i.assignedOfficerId)recipients.add(i.assignedOfficerId);
        }
        break;
      case 'feedback':case 'reopen':
        allow('feedback','CITIZEN');check(i.citizenId===u.id);requireStatus('RESOLVED');
        if(action==='reopen'){
          detail();i.status='REOPENED';i.assignedOfficerId=null;i.external=null;i.workStatus='';delete i.resolution;delete i.completion;delete i.funding;
        }else{
          const rating=Number(p.rating);check(Number.isInteger(rating)&&rating>=1&&rating<=5,'Choose a rating.',400);
          db.feedback.push({id:id('feedback'),issueId:i.id,userId:u.id,rating,comment:note,createdAt:time});
          message='Feedback received';visibility='INTERNAL';
        }
        mediators();break;
      case 'activity':case 'recommend':case 'authorize':case 'deny':case 'finish':case 'confirm':{
        allow('assist','VOLUNTEER','MEDIATOR','COLLECTOR');
        const a=i.activities.find(x=>x.id===p.activityId);
        visibility='INTERNAL';
        if(action==='activity'){
          check(role==='VOLUNTEER'&&activities.includes(p.kind)&&!['RESOLVED','REJECTED'].includes(i.status));
          i.activities.push({id:id('activity'),volunteerId:u.id,name:u.name,kind:p.kind,status:'REQUESTED',at:time});
          message=p.kind;mediators();
        }else{
          check(a);detail();

          const valid=role==='MEDIATOR'&&((a.status==='REQUESTED'&&['recommend','deny'].includes(action))||(a.status==='FINISHED'&&action==='confirm'))||
            role==='COLLECTOR'&&a.status==='RECOMMENDED'&&['authorize','deny'].includes(action)||
            role==='VOLUNTEER'&&a.volunteerId===u.id&&a.status==='AUTHORIZED'&&action==='finish';
          check(valid);
          if(action==='authorize')check(clean(p.authority),'Record the competent authority and approval reference.',400);
          a.status={recommend:'RECOMMENDED',authorize:'AUTHORIZED',deny:'DENIED',finish:'FINISHED',confirm:'VERIFIED'}[action];
          a[action]={by:u.id,note,at:time};
          if(action==='authorize')a.authority=clean(p.authority);
          if(action==='recommend')collectors();
          mediators();recipients.add(a.volunteerId);
        }
        break;
      }
      default:check(false,'Unknown complaint action.',400);
    }
  }
  const label=(action||'submit').replace(/([A-Z])/g,' $1').toLowerCase();
  if(i.status==='REJECTED')i.escalated=false;
  const event={from:previous,to:i.status,action:label,actorId:u.id,changedBy:u.name,createdAt:time,comment:message,visibility};
  i.history.push(event);
  if(visibility==='PUBLIC'){
    owners();
    i.updates.push({id:id('update'),text:message||i.status.replaceAll('_',' '),visibility,authorName:u.name,createdAt:time});
  }else if(previous!==i.status){
    owners();
    i.history.push({...event,visibility:'PUBLIC',comment:'Status updated',action:'status'});
  }
  if(i.forwardedBy&&previous!==i.status)recipients.add(i.forwardedBy);
  for(const userId of recipients){
    if(userId===u.id)continue;
    const target=db.users.find(x=>x.active&&x.id===userId);
    if(target&&visible(target,i))db.notifications.push({id:id('notification'),issueId:i.id,userId,title:i.title,message:label+' / '+i.status.replaceAll('_',' '),createdAt:time,read:false});
  }
  return {issue:visible(u,i)?present(db,u,i):null};
}
