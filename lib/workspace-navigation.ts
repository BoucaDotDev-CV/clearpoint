export const titles={
 audit:'Page audit',
 browser:'Browser audit',
 review:'Manual review',
 contrast:'Contrast checker',
 history:'Audit history',
 guide:'How it works',
} as const;
export type View=keyof typeof titles;

export function readView(search:string):View{
 const name=new URLSearchParams(search).get('view');
 return name&&Object.hasOwn(titles,name)?name as View:'audit';
}

export function viewHref(view:View){
 return view==='audit'?'/':'/?view='+view;
}
