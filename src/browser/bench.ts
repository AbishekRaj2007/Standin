/**
 * A fixed amount of CPU work, timed in the page. Used by throttle calibration
 * (PLAN.md 2.9). The zoo serves it at /__zoo/bench; the harness can also load it
 * with setContent so calibration works against any target app.
 */
export const BENCH_SCRIPT = `(function(){var t0=performance.now();var x=0;for(var i=0;i<3e6;i++){x=(x*31+i)%1000003;}
var arr=[];for(var j=0;j<20000;j++){arr.push({k:j%97,v:Math.sqrt(j)});}arr.sort(function(a,b){return a.k-b.k||a.v-b.v});
var ms=performance.now()-t0;window.__benchMs=ms;window.__benchResult=x+arr.length;
var el=document.getElementById('bench');if(el)el.textContent='done in '+ms.toFixed(1)+' ms';})();`;

export const BENCH_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Benchmark</title></head>
<body><p id="bench">running…</p><script>${BENCH_SCRIPT}</script></body></html>`;
