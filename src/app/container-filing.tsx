import {useEffect,useState} from 'react';
import {Archive,FolderOpen,Timer,Trash2} from 'lucide-react';
import type {Container,ContainerFolder} from '../lib/domain';

export const folderLabels:Record<ContainerFolder,string>={
  active:'الحاويات النشطة',archived:'الحاويات المؤرشفة',deleted:'الحاويات المحذوفة',
};
const folders=[
  {key:'active',icon:FolderOpen},
  {key:'archived',icon:Archive},
  {key:'deleted',icon:Trash2},
] as const;

export function ContainerFolderPicker({value,entries,onChange}:{
  value:ContainerFolder;entries:Record<ContainerFolder,Container[]>;onChange:(folder:ContainerFolder)=>void;
}) {
  return <div className="container-folders" role="group" aria-label="عرض الحاويات حسب القسم">
    {folders.map(({key,icon:Icon})=><button key={key} type="button" aria-pressed={value===key}
      className={'folder-choice folder-'+key} onClick={()=>onChange(key)}>
      <Icon size={18}/><span>{folderLabels[key]}</span><b>{entries[key].length}</b>
    </button>)}
  </div>;
}

const deleteDelaySeconds=15;
const arabicNumber=new Intl.NumberFormat('ar-EG');

export function ConfirmContainerDeletion({container,annexCount,disabled,onCancel,onConfirm}:{
  container:Container;annexCount:number;disabled:boolean;onCancel:()=>void;onConfirm:()=>void;
}) {
  const [deadline]=useState(()=>performance.now()+deleteDelaySeconds*1000);
  const [remaining,setRemaining]=useState(deleteDelaySeconds);
  useEffect(()=>{
    const timer=window.setInterval(()=>{
      const seconds=Math.max(0,Math.ceil((deadline-performance.now())/1000));
      setRemaining(seconds);
      if(seconds===0) window.clearInterval(timer);
    },200);
    return ()=>window.clearInterval(timer);
  },[deadline]);

  function confirm() {
    if(!disabled && remaining===0 && performance.now()>=deadline) onConfirm();
  }
  return <>
    <p className="filing-question">نقل {container.parentId?'الملحق':'الحاوية'} <strong>«{container.name}»</strong> <bdi>{container.code}</bdi>
      {annexCount>0?' مع ملحقاتها':''} إلى المحذوفات؟</p>
    <p>يمكن استعادة الملف لاحقًا. تبقى البضاعة المستلمة متاحة للبيع، وتبقى تكاليفها وفواتيرها محسوبة.</p>
    <div className="delete-countdown">
      <Timer size={24} aria-hidden="true"/>
      <div><span>{remaining>0?'الوقت المتبقي لتفعيل التأكيد':'اكتملت مهلة الانتظار'}</span>
        <strong role="timer" aria-label="العد التنازلي لتأكيد الحذف">{arabicNumber.format(remaining)} ثانية</strong>
      </div>
    </div>
    <span className="screen-reader-only" role="status">{remaining===0?'يمكنك الآن تأكيد الحذف.':''}</span>
    <div className="modal-actions">
      <button type="button" className="button" autoFocus onClick={onCancel}>إلغاء</button>
      <button type="button" className="button danger" disabled={disabled||remaining>0} onClick={confirm}>
        <Trash2 size={17}/>تأكيد الحذف
      </button>
    </div>
  </>;
}
