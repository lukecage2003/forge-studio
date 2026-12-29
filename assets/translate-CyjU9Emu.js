import{Br as e,Hr as t,Jr as n,Yr as r,ri as i}from"./storyboard-BmOkiWLr.js";var a={en:{repo:`Xenova/opus-mt-fr-en`,rev:`6b166a182780e118c997879d0ad5be4b53671644`},fr:{repo:`Xenova/opus-mt-en-fr`,rev:`28726206f80896b90035bd99cccd5cc1e151f916`}},o=`
${i(`pipeline`)}
let tr = null, loaded = '';
self.onmessage = async (ev) => {
  const { id, texts, model } = ev.data;
  try {
    if (loaded !== model.repo) {
      await engine(false);
      if (tr) await tr.dispose();
      tr = null; loaded = '';
      const progress_callback = (p) => { if (p.status === 'progress') self.postMessage({ id, type: 'load', p: (p.progress || 0) / 100 }); };
      tr = await pipeline('translation', model.repo, { dtype: 'q8', revision: model.rev, device: 'wasm', progress_callback });
      loaded = model.repo;
    }
    const out = [];
    for (let i = 0; i < texts.length; i++) {
      const r = await tr(texts[i], { num_beams: 4, max_new_tokens: 160 });
      out.push(r[0].translation_text);
      self.postMessage({ id, type: 'step', p: (i + 1) / texts.length });
    }
    self.postMessage({ id, type: 'done', out });
  } catch (e) { self.postMessage({ id, type: 'error', message: String(e && e.message || e) }); }
};`;function s(e,t){let n=e.replace(/\s+/g,` `).trim();t===`en`&&(n=n.replace(/\b(comes?|came) (?:up )?on (her|him|them)\b/gi,(e,t,n)=>`${/^came/i.test(t)?`reached`:/s$/i.test(t)?`reaches`:`reach`} ${n}`));let r=n.split(` `);for(let e=1;e<=6;e++)for(let t=0;t+e*3<=r.length;t++){let n=t=>r.slice(t,t+e).join(` `).toLowerCase();if(n(t)===n(t+e)&&n(t)===n(t+2*e))return r.slice(0,t+e).join(` `)}return n}var c=null,l=0;t(`translate`,()=>{c?.terminate(),c=null});async function u(t,i,u=()=>{}){return t.length?e(`translate`,()=>new Promise((e,d)=>{let f=c??=new Worker(URL.createObjectURL(new Blob([o],{type:`text/javascript`})),{type:`module`}),p=++l,m=e=>{h.done(),f.removeEventListener(`message`,g),d(Error(`Traducteur : ${e}`))},h=r(f,e=>{f.terminate(),c===f&&(c=null),m(e.message)},n),g=t=>{let n=t.data;n.id===p&&(h.alive(),n.type===`load`&&u(`Chargement du traducteur (une seule fois)`,n.p),n.type===`step`&&u(`Traduction de tes phrases`,n.p),n.type===`error`&&m(n.message),n.type===`done`&&(h.done(),f.removeEventListener(`message`,g),e(n.out.map(e=>s(e,i)))))};f.addEventListener(`message`,g),f.postMessage({id:p,texts:t,model:a[i]})})):[]}export{u as translate};