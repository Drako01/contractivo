import * as vscode from 'vscode';
import { createHash } from 'node:crypto';
import { relative,sep } from 'node:path';
import { validAlias,validTestToken } from '../../core/src/test-identity.ts';
import { workspaceRelative } from '../../application/src/local-request-config.ts';
import { preparePagination,paginationCommand } from '../../application/src/pagination.ts';
import { prepareFixture,fixtureCommand } from '../../application/src/fixture-lifecycle.ts';
import { prepareAuthorizationMatrix,matrixCommand } from '../../application/src/authorization-matrix.ts';
import { readCatalog,pruneCatalog,catalogCommand,catalogFilename } from '../../application/src/catalog.ts';
import { serializeRequestHeaders } from '../../core/src/request-bindings.ts';
import type { ExecutionPlan } from '../../core/src/execution-plan.ts';
import { bodyExpectationLabel,headerExpectationsLabel,pointerExpectationsLabel } from './labels.ts';
import type { Labels } from './labels.ts';
import type { AdvancedAction } from './advanced-panel.ts';

type Context=Readonly<{root:string;folder:vscode.WorkspaceFolder;labels:Labels;secrets:vscode.SecretStorage;current:()=>boolean;
  progress:(title:string,work:(signal:AbortSignal)=>Promise<void>)=>Promise<void>}>;
export function identityKey(root:string,alias:string):string{
  if(!validAlias(alias)||alias==='anonymous')throw new Error('INVALID_ALIAS');
  return 'contractivo.test.'+createHash('sha256').update(root,'utf8').digest('hex')+'.'+alias;
}
async function fileInput(ctx:Context,label:string):Promise<string|undefined>{
  const picked=await vscode.window.showOpenDialog({defaultUri:ctx.folder.uri,canSelectFiles:true,canSelectFolders:false,canSelectMany:false,filters:{JSON:['json']},openLabel:label});
  if(!ctx.current()||!picked?.length||picked[0].scheme!=='file')return;
  const path=relative(ctx.folder.uri.fsPath,picked[0].fsPath).split(sep).join('/');
  if(!workspaceRelative(path))throw new Error('INVALID_SOURCE');return path;
}
function reviewPlan(labels:Labels,plan:ExecutionPlan):string{
  const r=plan.request;
  return [r.method+' '+r.url,...(r.identity?[labels.identityAlias+': '+r.identity.alias+' · '+r.identity.scheme]:[]),
    ...Object.entries(serializeRequestHeaders(r.bindings??[])??{}).map(([key,value])=>key+': '+value),
    ...(r.jsonBody===undefined?[]:[labels.requestJsonTitle+': '+r.jsonBody]),labels.planHash+': '+plan.sha256,
    labels.manualStatusTitle+': '+(r.statusExpectation??labels.none),labels.manualHeadersTitle+': '+headerExpectationsLabel(labels,r.headerExpectations),
    labels.manualBodyExpected+': '+bodyExpectationLabel(labels,r.bodyExpectation),labels.pointerTitle+': '+pointerExpectationsLabel(labels,r)].join('\n');
}
async function confirm(ctx:Context,message:string,detail:string,action:string):Promise<boolean>{
  return await vscode.window.showWarningMessage(message,{modal:true,detail},action)===action&&ctx.current();
}
async function resultDialog(ctx:Context,code:number,output:string):Promise<void>{
  if(!ctx.current())return;
  if(!output){await vscode.window.showWarningMessage(ctx.labels.advancedFailed);return;}
  const picked=await vscode.window.showWarningMessage(ctx.labels.scenarioExit+': '+code,{modal:true,detail:output},ctx.labels.evidenceCopy);
  if(picked===ctx.labels.evidenceCopy&&ctx.current())await vscode.env.clipboard.writeText(output);
}
async function manageIdentity(ctx:Context):Promise<void>{
  const l=ctx.labels;
  const action=await vscode.window.showQuickPick([{label:l.identityStore,id:'store'},{label:l.identityDelete,id:'delete'}],{placeHolder:l.identityManage});
  if(!action||!ctx.current())return;
  const alias=await vscode.window.showInputBox({title:l.identityAlias,ignoreFocusOut:true,validateInput:value=>validAlias(value)&&value!=='anonymous'?undefined:l.advancedFailed});
  if(!alias||!ctx.current())return;
  const key=identityKey(ctx.root,alias);
  if(action.id==='delete'){
    if(await confirm(ctx,l.identityDelete,alias,l.evidenceConfirm))await ctx.secrets.delete(key);
    return;
  }
  const value=await vscode.window.showInputBox({title:l.identityStore,prompt:l.identityWarning,password:true,ignoreFocusOut:true,validateInput:value=>validTestToken(value)?undefined:l.advancedFailed});
  if(value===undefined||!ctx.current()||!validTestToken(value))return;
  if(await confirm(ctx,l.identityWarning,alias,l.evidenceConfirm))await ctx.secrets.store(key,value);
}
async function manageCatalog(ctx:Context):Promise<void>{
  const l=ctx.labels;
  const name=await vscode.window.showInputBox({title:l.catalogManage,prompt:l.catalogName,value:'default',ignoreFocusOut:true,validateInput:value=>validAlias(value)?undefined:l.advancedFailed});
  if(!name||!ctx.current())return;
  const pick=await vscode.window.showQuickPick([
    {label:l.catalogInit,id:'catalog-init'},{label:l.catalogList,id:'catalog-list'},{label:l.catalogAdd,id:'catalog-add'},
    {label:l.catalogEdit,id:'catalog-edit'},{label:l.catalogDuplicate,id:'catalog-duplicate'},{label:l.catalogDelete,id:'catalog-delete'},
    {label:l.catalogGet,id:'catalog-get'},{label:l.catalogReport,id:'catalog-add-report'},{label:l.catalogBaseline,id:'catalog-baseline'},{label:l.catalogPrune,id:'catalog-prune'}
  ],{placeHolder:l.catalogManage});
  if(!pick||!ctx.current())return;
  const values=new Map<string,string>([['catalog',name]]);
  const command=pick.id;
  if(command!=='catalog-init'){
    const read=await readCatalog(ctx.folder.uri.fsPath,name);
    if(!ctx.current())return;
    const catalog=pruneCatalog(read.catalog,Date.now());
    values.set('expect',read.sha256);
    if(['catalog-edit','catalog-delete','catalog-duplicate','catalog-get'].includes(command)){
      const selected=await vscode.window.showQuickPick(catalog.scenarios.map(s=>({label:s.id,description:s.definition.steps.length+' '+l.scenarioSteps})),{placeHolder:pick.label});
      if(!selected||!ctx.current())return;values.set('id',selected.label);
    }
    if(command==='catalog-add'||command==='catalog-duplicate'){
      const id=await vscode.window.showInputBox({title:pick.label,ignoreFocusOut:true,validateInput:value=>validAlias(value)?undefined:l.advancedFailed});
      if(!id||!ctx.current())return;values.set(command==='catalog-add'?'id':'new-id',id);
    }
    if(command==='catalog-list'){
      const filter=await vscode.window.showInputBox({prompt:l.catalogFilter,ignoreFocusOut:true,validateInput:value=>!value||validAlias(value)?undefined:l.advancedFailed});
      if(filter===undefined||!ctx.current())return;if(filter)values.set('query',filter);
    }
    if(['catalog-add','catalog-edit','catalog-add-report'].includes(command)){
      const path=await fileInput(ctx,pick.label);if(!path)return;values.set('input',path);
    }
    if(command==='catalog-baseline'){
      const selected=await vscode.window.showQuickPick(catalog.reports.map(report=>({label:report.runId,description:report.kind+' · '+report.digest.slice(0,12)})),{placeHolder:l.catalogBaseline});
      if(!selected||!ctx.current())return;values.set('id',selected.label);
    }
  }
  if(command!=='catalog-list'&&command!=='catalog-get'){
    if(!await confirm(ctx,l.catalogWriteWarning,catalogFilename(name)+'\n'+pick.label+'\n'+(values.get('expect')??''),l.evidenceConfirm))return;
    values.set('write','true');
  }
  let stdout='';
  const code=await catalogCommand(command,values,ctx.folder.uri.fsPath,{stdout:value=>{stdout+=value;},stderr:()=>{}},new AbortController().signal,Date.now,ctx.current);
  await resultDialog(ctx,code,stdout);
}
export async function runAdvancedAction(action:AdvancedAction,ctx:Context):Promise<void>{
  if(!ctx.current())return;
  const l=ctx.labels;
  try{
    if(action==='identity-manage'){await manageIdentity(ctx);return;}
    if(action==='catalog-manage'){await manageCatalog(ctx);return;}
    if(action==='pagination-review'){
      const path=await fileInput(ctx,l.paginationReview);if(!path)return;
      const root=ctx.folder.uri.fsPath,plan=await preparePagination(root,path,Date.now());if(!ctx.current())return;
      const detail=l.planHash+': '+plan.sha256+'\n\n'+plan.steps.map(step=>reviewPlan(l,step.plan)+'\n'+JSON.stringify(step.rule)).join('\n\n');
      if(!await confirm(ctx,l.paginationWarning,detail,l.runStart))return;
      await ctx.progress(l.paginationReview,async signal=>{
        const values=new Map([['config',path],['created-at',String(plan.createdAt)],['approve',plan.sha256],['allow-network','true'],['json','true']]);
        let stdout='';const code=await paginationCommand('pagination-run',values,root,{stdout:value=>{stdout+=value;},stderr:()=>{}},signal,Date.now,ctx.current);
        await resultDialog(ctx,code,stdout);
      });return;
    }
    const fixture=action==='fixture-review',path=await fileInput(ctx,fixture?l.fixtureReview:l.matrixReview);
    if(!path)return;
    const root=ctx.folder.uri.fsPath;
    if(fixture){
      const plan=await prepareFixture(root,path,Date.now());
      if(!ctx.current())return;
      const detail=l.planHash+': '+plan.sha256+'\n\n'+plan.steps.map(step=>step.phase+'\n'+reviewPlan(l,step.plan)).join('\n\n');
      if(!await confirm(ctx,l.fixtureWarning,detail,l.evidenceConfirm))return;
      if(!await confirm(ctx,l.cleanupWarning,l.planHash+': '+plan.sha256,l.runStart))return;
      if(plan.replay&&!await confirm(ctx,l.replayWarning,l.planHash+': '+plan.sha256,l.runStart))return;
      if(plan.transition&&!await confirm(ctx,l.transitionWarning,l.planHash+': '+plan.sha256,l.runStart))return;
      await ctx.progress(l.fixtureReview,async signal=>{
        const values=new Map([['config',path],['created-at',String(plan.createdAt)],['approve',plan.sha256],['allow-network','true'],['allow-mutation','true'],['confirm-cleanup','true'],['json','true']]);
        if(plan.replay)values.set('confirm-replay','true');
        if(plan.transition)values.set('confirm-transition','true');
        let stdout='';const code=await fixtureCommand('fixture-run',values,root,{stdout:value=>{stdout+=value;},stderr:()=>{}},signal,Date.now,ctx.current);
        await resultDialog(ctx,code,stdout);
      });
    }else{
      const plan=await prepareAuthorizationMatrix(root,path,Date.now());
      if(!ctx.current())return;
      const detail=l.planHash+': '+plan.sha256+'\n\n'+plan.steps.map(step=>step.kind+' · '+step.item.expect+' · '+step.item.owner+'\n'+reviewPlan(l,step.plan)).join('\n\n');
      if(!await confirm(ctx,l.matrixWarning,detail,l.runStart))return;
      await ctx.progress(l.matrixReview,async signal=>{
        const values=new Map([['config',path],['created-at',String(plan.createdAt)],['approve',plan.sha256],['allow-network','true'],['allow-identities','true'],['json','true']]);
        let stdout='';const code=await matrixCommand('matrix-run',values,root,{stdout:value=>{stdout+=value;},stderr:()=>{}},signal,Date.now,
          async alias=>ctx.current()?await ctx.secrets.get(identityKey(ctx.root,alias)):undefined,ctx.current);
        await resultDialog(ctx,code,stdout);
      });
    }
  }catch{if(ctx.current())await vscode.window.showWarningMessage(l.advancedFailed);}
}
