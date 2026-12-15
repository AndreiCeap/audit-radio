// The piano roll: one HTML file next to the WAV. It holds action names and times only, no paths, ids or actors.
import type { Score } from "./score.ts";

export const LANES = { alarm: ["denied / failed", "#f7768e"], brass: ["agents, vaults", "#ff9e64"], bell: ["policies", "#e0af68"], chime: ["shares, other", "#73daca"], pluck: ["secret reads", "#7aa2f7"], bass: ["secret writes", "#bb9af7"], hat: ["logins", "#565f89"] } as const;

export function playerHtml(score: Score): string {
  const data = { lanes: LANES, seconds: score.seconds, musicEnd: score.musicEnd, valid: score.chainValid, notes: score.notes.map((n) => [Number(n.t.toFixed(3)), n.instrument, n.action]) };
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>audit-radio</title>
<style>body{margin:0;background:#1a1b26;color:#c0caf5;font:16px system-ui,sans-serif;display:flex;flex-direction:column;height:100vh}header{display:flex;gap:24px;align-items:center;padding:16px 24px;flex-wrap:wrap}h1{font-size:20px;margin:0}audio{flex:1;min-width:260px}canvas{flex:1;width:100%;min-height:0}#now{font:18px ui-monospace,monospace;min-width:16ch}</style>
<header><h1>audit-radio</h1><audio controls src="audit.wav"></audio><div id="now" aria-live="off">press play</div></header><canvas role="img" aria-label="Piano roll of the audit log, one lane per instrument"></canvas>
<script>const D=${JSON.stringify(data).replace(/</g, "\\u003c")};
const a=document.querySelector("audio"),c=document.querySelector("canvas"),x=c.getContext("2d"),now=document.getElementById("now"),L=Object.entries(D.lanes);
function draw(){const d=devicePixelRatio,w=c.width=c.clientWidth*d,h=c.height=c.clientHeight*d,t=a.currentTime,px=w/10,head=w*.3,lh=h/L.length;
L.forEach(([k,[name,col]],i)=>{const y=lh*(i+.5);x.fillStyle="#24283b";x.fillRect(0,y-d,w,2*d);x.fillStyle=col;x.font=14*d+"px system-ui";x.fillText(name,16*d,y-14*d)});
let last="";for(const[s,k,act]of D.notes){const X=head+(s-t)*px;if(s<=t)last=act;if(X<0||X>w)continue;const i=L.findIndex(l=>l[0]===k),age=t-s,hit=age>=0&&age<.35?1-age/.35:0;x.globalAlpha=age>0&&!hit?.35:1;x.fillStyle=L[i][1][1];x.beginPath();x.arc(X,lh*(i+.5),(7+14*hit)*d,0,7);x.fill()}
x.globalAlpha=1;x.fillStyle="#c0caf5";x.fillRect(head,0,2*d,h);now.textContent=t>=D.musicEnd?(D.valid?"hash chain valid":"HASH CHAIN BROKEN"):last||"press play";requestAnimationFrame(draw)}draw()</script></html>`;
}
