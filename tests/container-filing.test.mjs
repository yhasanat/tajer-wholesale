import test from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {demoState} from '../src/lib/demo.ts';
import {perform,containerDirectory,containerFolder,inventory,customerBalance,report,saleCost,itemGroupKey,today} from '../src/lib/domain.ts';
import {makeBackup,parseBackup} from '../src/lib/backup.ts';
import {createLocalStore} from '../src/lib/local-store.ts';

const run=(state,type,payload)=>perform(state,{type,payload});
const file=(state,type,id)=>run(state,'container.'+type,{id});
const ids=containers=>containers.map(container=>container.id);

test('filing a received container preserves sales, debt, valuations and sellable stock',()=>{
  let initial=demoState();
  const id='demo-stock',item=initial.items.find(item=>item.containerId===id);
  initial=run(initial,'stock.record',{itemId:item.id,kind:'missing',quantity:2,date:today(),reason:'جرد المستودع'});
  const archived=file(initial,'archive',id);
  const deleted=file(archived,'delete',id);
  for(const state of [archived,deleted]) {
    assert.deepEqual(inventory(state),inventory(initial));
    assert.deepEqual(report(state),report(initial));
    assert.deepEqual(state.sales,initial.sales);
    assert.deepEqual(state.stockMovements,initial.stockMovements);
    for(const customer of state.customers) assert.equal(customerBalance(state,customer.id),customerBalance(initial,customer.id));
    assert.deepEqual(parseBackup(JSON.stringify(makeBackup(state))).state,state);
  }
  const sold=run(deleted,'sale.create',{date:today(),customerId:'demo-c0',method:'credit',paid:0,
    lines:[{key:itemGroupKey(item),quantity:3,price:35}]});
  const sale=sold.sales.at(-1);
  assert.equal(sale.lines[0].allocations[0].itemId,item.id);
  const restored=file(sold,'restore',id);
  assert.equal(containerFolder(restored.containers.find(c=>c.id===id)),'archived');
  const active=file(restored,'unarchive',id);
  assert.equal(containerFolder(active.containers.find(c=>c.id===id)),'active');
  assert.deepEqual(inventory(active),inventory(sold));
  assert.equal(saleCost(active,sale),saleCost(sold,sale));
});

test('folders group linked annexes, retain their individual filing and exclude inactive incoming documents',()=>{
  let state=demoState();
  const root='demo-next';
  state=run(state,'container.annex',{parentId:root,annexKind:'addition',name:'ملحق أول'});
  const first=state.containers.at(-1).id;
  state=run(state,'container.annex',{parentId:root,annexKind:'addition',name:'ملحق ثان'});
  const second=state.containers.at(-1).id;
  state=file(state,'delete',first);
  assert.deepEqual(ids(containerDirectory(state.containers).incoming),[root,second]);
  state=file(state,'archive',root);
  let dir=containerDirectory(state.containers);
  assert.deepEqual(ids(dir.folders.archived),[root]);
  assert.deepEqual(ids(dir.folders.deleted),[first]);
  assert.deepEqual(dir.incoming,[]);
  state=file(state,'delete',root);
  dir=containerDirectory(state.containers);
  assert.deepEqual(ids(dir.folders.deleted),[root]);
  assert.throws(()=>file(state,'restore',first));
  assert.throws(()=>run(state,'container.receive',{id:second}),/الحاويات النشطة/);
  assert.throws(()=>run(state,'items.add',{containerId:root,items:[]}),/الحاويات النشطة/);
  state=file(file(state,'restore',root),'unarchive',root);
  assert.deepEqual(ids(containerDirectory(state.containers).folders.deleted),[first]);
  state=file(state,'restore',first);
  assert.deepEqual(ids(containerDirectory(state.containers).incoming),[root,first,second]);
});

test('deletion keeps shared expenses, cost history and the original document numbers',()=>{
  let state=demoState();
  const id='demo-next';
  state=run(state,'container.sharing',{id,enabled:true,date:today(),reason:'شحن مشترك',
    scopes:state.costs.map(cost=>({costId:cost.id,scope:'family'}))});
  const deleted=file(state,'delete',id);
  assert.deepEqual(deleted.costs,state.costs);
  assert.deepEqual(deleted.valuationChanges,state.valuationChanges);
  const next=run(deleted,'container.save',{name:'حاوية جديدة',currency:'ILS'});
  assert.equal(next.containers.at(-1).code,'CN-003');
  assert.deepEqual(file(next,'restore',id).containers.find(c=>c.id===id),state.containers.find(c=>c.id===id));
});

test('deleted files survive reopening IndexedDB and legacy backups open as active',async()=>{
  const legacy={...makeBackup(demoState()),version:4};
  const original=parseBackup(legacy).state;
  assert.equal(containerDirectory(original.containers).folders.active.length,2);
  const factory=new IDBFactory(),name='file-lifecycle',store=createLocalStore({factory,name});
  const imported=await store.restore(original,0);
  const removed=await store.mutate(imported.state.revision,'remove',{type:'container.delete',payload:{id:'demo-stock'}});
  await store.close();
  const reopened=createLocalStore({factory,name});
  try {
    const loaded=await reopened.load();
    assert.deepEqual(loaded,removed.state);
    const result=await reopened.mutate(loaded.revision,'undo',{type:'container.restore',payload:{id:'demo-stock'}});
    assert.deepEqual(result.state.containers,original.containers);
    const invalid=makeBackup(loaded);
    invalid.state.containers[0].archivedAt='خطأ';
    assert.throws(()=>parseBackup(invalid),/تاريخ أرشفة/);
  } finally {await reopened.close();}
});
