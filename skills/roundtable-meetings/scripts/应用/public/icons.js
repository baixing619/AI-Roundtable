'use strict';
const glyphs={
  plus:'M12 5v14M5 12h14',
  close:'M6 6l12 12M18 6 6 18',
  search:'M20 20l-4.4-4.4M18 10.7a7.3 7.3 0 1 1-14.6 0 7.3 7.3 0 1 1 14.6 0',
  refresh:'M20 4v6h-6M4 20v-6h6M5 9a7.6 7.6 0 0 1 12.4-2.5L20 10M4 14l2.5 3.6A7.6 7.6 0 0 0 19 15',
  send:'M3 4l18 8-18 8 3-8-3-8ZM6 12h8',
  menu:'M4 5h16M4 12h16M4 19h16',
  down:'M6 9l6 6 6-6',
  panel:'M4.5 4h15A1.5 1.5 0 0 1 21 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-13A1.5 1.5 0 0 1 4.5 4ZM9 4v16',
  seats:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  feed:'M4 4h16v13H9l-5 4V4ZM8 9h8M8 13h5',
  sheet:'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6',
  reply:'M10 5 3 11l7 6v-4.5c5.3-.5 8.6 1.7 11 6.5-.4-7.3-3.8-11.1-11-10.2Z',
  list:'M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5',
  arrow:'M5 12h14M13 6l6 6-6 6',
  back:'M19 12H5m6 6-6-6 6-6',
  read:'M2 12l5 5L18 6m-7 9 2.5 2.5L22 8',
  expand:'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4',
  copy:'M8 8h12v13H8zM16 5V3H4v14h1',
  broadcast:'M5 6a9 9 0 0 0 0 12M8 9a4.5 4.5 0 0 0 0 6M19 6a9 9 0 0 1 0 12M16 9a4.5 4.5 0 0 1 0 6M12 11v2',
  people:'M3 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1m-2-13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm3-4a4 4 0 0 1 0 8m1 3c3 0 4 3 4 6'
};
const portraits={
  star:'<path fill="currentColor" stroke="none" d="M16 1q1.5 13.6 14 15Q17.5 17.4 16 31 14.5 17.4 2 16 14.5 14.6 16 1Z"/><ellipse cx="16" cy="16" rx="15.3" ry="5.2" transform="rotate(-38 16 16)"/>',
  ring:'<path d="M16 5 3 12l13 7 13-7zM4 17l12 6.5L28 17M4 22l12 6.5L28 22"/><path fill="currentColor" stroke="none" d="m16 8 7.5 4-7.5 4-7.5-4Z"/>',
  cross:'<circle cx="16" cy="16" r="10.5"/><circle cx="16" cy="16" r="4.5" fill="currentColor" stroke="none"/><path d="M16 2v7m0 14v7M2 16h7m14 0h7"/>',
  spark:'<path d="M11 22c0-4-4-5-4-10a9 9 0 1 1 18 0c0 5-4 6-4 10Zm1 4h8m-6 3h4M16 22v-8m-3-3 3 3 3-3"/><path d="M27 2v6m-3-3h6"/>',
  compass:'<circle cx="16" cy="16" r="12.4"/><path d="m8.8 23.2 4-10.4 10.4-4-4 10.4Z"/><path fill="currentColor" d="m13 13 10-4-4 10z"/>',
  prism:'<path d="M16 2 29 24H3ZM16 2v15M3 24l13-7 13 7"/><path d="M7 26h18" opacity=".45"/><path d="m16 17 13 7-13-22z" fill="currentColor" opacity=".25"/>',
  gem:'<path fill="currentColor" stroke="none" d="M16 1C17.8 11.3 20.6 14.2 31 16 20.6 17.8 17.8 20.7 16 31 14.2 20.7 11.4 17.8 1 16 11.4 14.2 14.2 11.3 16 1Z"/><path d="M5 3v6M2 6h6"/>',
  petal:'<g transform="translate(16 16)">'+[0,60,120,180,240,300].map(a=>'<path transform="rotate('+a+')" d="M0 0c-12-14 9-18 6-5L0 0Z"/>').join('')+'</g>',
  moon:'<path d="M22 22A12 12 0 0 1 11 4a12.5 12.5 0 1 0 17 17c-2 .8-4 1-6 1Z" fill="currentColor"/><path d="M21 4c0 4-2 6-6 6 4 0 6 2 6 6 0-4 2-6 6-6-4 0-6-2-6-6Z"/>',
  visitor:'<circle cx="16" cy="10" r="6"/><path d="M4 28c1-13 23-13 24 0"/>'
};
function icon(kind){
  return '<svg aria-hidden="true" class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+(glyphs[kind]||'')+'"/></svg>';
}
function pic(type){
  const k=Object.hasOwn(portraits,type)?type:'visitor';
  return '<span aria-hidden="true" class="portrait '+k+'"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+portraits[k]+'</svg></span>';
}
for(const el of document.querySelectorAll('[data-icon]'))el.innerHTML=icon(el.dataset.icon);
