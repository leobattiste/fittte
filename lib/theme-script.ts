/** Runs before anything is drawn, so a dark page never flashes white. The same key and colors as lib/theme.ts. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("theme")==="dark"?"dark":"light";document.documentElement.dataset.theme=t;if(t==="dark"){var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content","#191919")}}catch(e){}`;
