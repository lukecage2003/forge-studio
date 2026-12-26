var e=Object.defineProperty,t=Object.defineProperties,n=Object.getOwnPropertyDescriptors,r=Object.getOwnPropertySymbols,i=Object.prototype.hasOwnProperty,a=Object.prototype.propertyIsEnumerable,o=(e,t)=>(t=Symbol[e])?t:Symbol.for(`Symbol.`+e),s=Math.pow,c=(t,n,r)=>n in t?e(t,n,{enumerable:!0,configurable:!0,writable:!0,value:r}):t[n]=r,l=(e,t)=>{for(var n in t||={})i.call(t,n)&&c(e,n,t[n]);if(r)for(var n of r(t))a.call(t,n)&&c(e,n,t[n]);return e},u=(e,r)=>t(e,n(r)),d=(e,t)=>{var n={};for(var o in e)i.call(e,o)&&t.indexOf(o)<0&&(n[o]=e[o]);if(e!=null&&r)for(var o of r(e))t.indexOf(o)<0&&a.call(e,o)&&(n[o]=e[o]);return n},f=(e,t,n)=>c(e,typeof t==`symbol`?t:t+``,n),p=(e,t,n)=>new Promise((r,i)=>{var a=e=>{try{s(n.next(e))}catch(e){i(e)}},o=e=>{try{s(n.throw(e))}catch(e){i(e)}},s=e=>e.done?r(e.value):Promise.resolve(e.value).then(a,o);s((n=n.apply(e,t)).next())}),m=function(e,t){this[0]=e,this[1]=t},h=(e,t,n)=>{var r=(e,t,i,a)=>{try{var o=n[e](t),s=(t=o.value)instanceof m,c=o.done;Promise.resolve(s?t[0]:t).then(n=>s?r(e===`return`?e:`next`,t[1]?{done:n.done,value:n.value}:n,i,a):i({value:n,done:c})).catch(e=>r(`throw`,e,i,a))}catch(e){a(e)}},i=e=>a[e]=t=>new Promise((n,i)=>r(e,t,n,i)),a={};return n=n.apply(e,t),a[o(`asyncIterator`)]=()=>a,i(`next`),i(`throw`),i(`return`),a},g=(e,t,n)=>(t=e[o(`asyncIterator`)])?t.call(e):(e=e[o(`iterator`)](),t={},n=(n,r)=>(r=e[n])&&(t[n]=t=>new Promise((n,i,a)=>(t=r.call(e,t),a=t.done,Promise.resolve(t.value).then(e=>n({value:e,done:a}),i)))),n(`next`),n(`return`),t),_={maxFileSize:4294967295,shardSize:2147483648},v=1179993927,y=`general.alignment`,b=`split.no`,x=`split.count`,S=`split.tensors.count`,C={0:1,1:1,2:2,3:2,4:4,5:4,6:4,7:1,10:8,11:8,12:8},w=class extends Error{},T=class{constructor(e){this.bytes=e,f(this,`pos`,0),f(this,`view`),this.view=new DataView(e.buffer,e.byteOffset,e.byteLength)}need(e){if(this.pos+e>this.bytes.byteLength)throw new w}u32(){this.need(4);let e=this.view.getUint32(this.pos,!0);return this.pos+=4,e}u16(){this.need(2);let e=this.view.getUint16(this.pos,!0);return this.pos+=2,e}u64(){this.need(8);let e=Number(this.view.getBigUint64(this.pos,!0));return this.pos+=8,e}skip(e){this.need(e),this.pos+=e}str(){let e=this.u64();this.need(e);let t=new TextDecoder().decode(this.bytes.subarray(this.pos,this.pos+e));return this.pos+=e,t}skipValue(e){if(e===8)this.skip(this.u64());else if(e===9){let e=this.u32(),t=this.u64();if(e===8||e===9)for(let n=0;n<t;n++)this.skipValue(e);else this.skip(t*this.typeSize(e))}else this.skip(this.typeSize(e))}slice(e){return this.bytes.slice(e,this.pos)}typeSize(e){let t=C[e];if(t===void 0)throw Error(`Unknown GGUF type ${e}`);return t}},E=e=>{let t=new T(e);if(t.u32()!==v)throw Error(`Not a GGUF file`);let n=t.u32();if(n<2)throw Error(`Unsupported GGUF version ${n}`);let r=t.u64(),i=t.u64(),a=[],o=32,s=0,c=``,l=``;for(let e=0;e<i;e++){let e=t.pos,n=t.str(),r=t.u32();n===y&&r===4?o=t.u32():n===x&&r===2?s=t.u16():n===`general.architecture`&&r===8?c=t.str():n===`general.type`&&r===8?l=t.str():t.skipValue(r),a.push({key:n,raw:t.slice(e)})}let u=[];for(let e=0;e<r;e++){let e=t.pos,n=t.str(),r=t.u32();t.skip(r*8+4);let i=t.slice(e);u.push({name:n,raw:i,offset:t.u64()})}let d=Math.ceil(t.pos/o)*o;return{version:n,splitCount:s,arch:c,type:l,kvs:a,tensors:u,alignment:o,dataStart:d}},D=e=>p(void 0,null,function*(){let t=8388608;for(;;){t=Math.min(t,e.size);let n=new Uint8Array(yield e.slice(0,t).arrayBuffer());try{return E(n)}catch(n){if(!(n instanceof w)||t===e.size)throw n;t*=4}}}),O=e=>p(void 0,null,function*(){let t=yield D(e);return{arch:t.arch,type:t.type,splitCount:t.splitCount,tensorNames:t.tensors.map(e=>e.name)}}),ee=class{constructor(){f(this,`parts`,[]),f(this,`length`,0)}bytes(e){this.parts.push(e),this.length+=e.byteLength}num(e,t,n){let r=new Uint8Array(t);n(new DataView(r.buffer)),this.bytes(r)}u16(e){this.num(e,2,t=>t.setUint16(0,e,!0))}u32(e){this.num(e,4,t=>t.setUint32(0,e,!0))}i32(e){this.num(e,4,t=>t.setInt32(0,e,!0))}u64(e){this.num(e,8,t=>t.setBigUint64(0,BigInt(e),!0))}str(e){let t=new TextEncoder().encode(e);this.u64(t.byteLength),this.bytes(t)}finish(e){let t=Math.ceil(this.length/e)*e,n=new Uint8Array(t),r=0;for(let e of this.parts)n.set(e,r),r+=e.byteLength;return n}},te=e=>p(void 0,null,function*(){let{maxFileSize:t,shardSize:n}=_;if(e.size<t)return[e];let r=yield D(e);if(r.splitCount>1)throw Error(`A shard of a split GGUF is bigger than 4GB, please split the model into smaller shards`);let{tensors:i,alignment:a,dataStart:o}=r,s=e.size-o,c=[],l=0;i.forEach((e,t)=>{let r=t+1<i.length?i[t+1].offset:s;if(r<e.offset||t===0&&e.offset!==0)throw Error(`GGUF tensors are not stored in order`);(c.length===0||r-l>n)&&(c.push([]),l=e.offset),c[c.length-1].push(e)});let u=r.kvs.find(e=>e.key===y),d=(e.name||`model`).replace(/\.gguf$/i,``),f=e=>String(e).padStart(5,`0`);return c.map((t,n)=>{let l=t[0].offset,p=n+1<c.length?c[n+1][0].offset:s,m=n===0?r.kvs.filter(e=>!e.key.startsWith(`split.`)):u?[u]:[],h=new ee;h.u32(v),h.u32(r.version),h.u64(t.length),h.u64(m.length+3);for(let e of m)h.bytes(e.raw);h.str(b),h.u32(2),h.u16(n),h.str(x),h.u32(2),h.u16(c.length),h.str(S),h.u32(5),h.i32(i.length);for(let e of t)h.bytes(e.raw),h.u64(e.offset-l);let g=h.finish(a),_=e.slice(o+l,o+p);return new File([g,_],`${d}-${f(n+1)}-of-${f(c.length)}.gguf`)})}),ne=1,re={erro_evt:{name:`erro_evt`,structName:`glue_msg_error`,className:`GlueMsgError`,fields:[{type:`str`,name:`message`,isNullable:!1}]},load_req:{name:`load_req`,structName:`glue_msg_load_req`,className:`GlueMsgLoadReq`,fields:[{type:`arr_str`,name:`model_paths`,isNullable:!1},{type:`str`,name:`mmproj_path`,isNullable:!0},{type:`bool`,name:`n_ctx_auto`,isNullable:!1},{type:`bool`,name:`use_mmap`,isNullable:!1},{type:`bool`,name:`use_mlock`,isNullable:!1},{type:`int`,name:`n_gpu_layers`,isNullable:!1},{type:`bool`,name:`token_embd_on_gpu`,isNullable:!0},{type:`bool`,name:`moe_cpu`,isNullable:!0},{type:`bool`,name:`moe_disk`,isNullable:!0},{type:`int`,name:`moe_cache_mib`,isNullable:!0},{type:`int`,name:`rpc_mem_max`,isNullable:!0},{type:`int`,name:`n_ctx`,isNullable:!1},{type:`int`,name:`n_threads`,isNullable:!1},{type:`str`,name:`model_alias`,isNullable:!0},{type:`int`,name:`log_level`,isNullable:!0},{type:`bool`,name:`embeddings`,isNullable:!0},{type:`bool`,name:`offload_kqv`,isNullable:!0},{type:`int`,name:`n_batch`,isNullable:!0},{type:`int`,name:`n_ubatch`,isNullable:!0},{type:`int`,name:`n_parallel`,isNullable:!0},{type:`str`,name:`pooling_type`,isNullable:!0},{type:`str`,name:`rope_scaling_type`,isNullable:!0},{type:`float`,name:`rope_freq_base`,isNullable:!0},{type:`float`,name:`rope_freq_scale`,isNullable:!0},{type:`float`,name:`yarn_ext_factor`,isNullable:!0},{type:`float`,name:`yarn_attn_factor`,isNullable:!0},{type:`float`,name:`yarn_beta_fast`,isNullable:!0},{type:`float`,name:`yarn_beta_slow`,isNullable:!0},{type:`int`,name:`yarn_orig_ctx`,isNullable:!0},{type:`str`,name:`cache_type_k`,isNullable:!0},{type:`str`,name:`cache_type_v`,isNullable:!0},{type:`bool`,name:`kv_unified`,isNullable:!0},{type:`bool`,name:`flash_attn`,isNullable:!0},{type:`bool`,name:`swa_full`,isNullable:!0},{type:`int`,name:`n_ctx_checkpoints`,isNullable:!0},{type:`int`,name:`checkpoint_min_step`,isNullable:!0},{type:`str`,name:`chat_template`,isNullable:!0},{type:`bool`,name:`jinja`,isNullable:!0},{type:`arr_str`,name:`default_template_kwargs_keys`,isNullable:!0},{type:`arr_str`,name:`default_template_kwargs_vals`,isNullable:!0},{type:`bool`,name:`reasoning`,isNullable:!0},{type:`int`,name:`image_min_tokens`,isNullable:!0},{type:`int`,name:`image_max_tokens`,isNullable:!0},{type:`bool`,name:`warmup`,isNullable:!0},{type:`bool`,name:`no_kv_offload`,isNullable:!0},{type:`bool`,name:`mmproj_offload`,isNullable:!0},{type:`bool`,name:`cont_batching`,isNullable:!0},{type:`int`,name:`n_keep`,isNullable:!0},{type:`bool`,name:`ctx_shift`,isNullable:!0},{type:`bool`,name:`cache_idle_slots`,isNullable:!0},{type:`int`,name:`n_cache_reuse`,isNullable:!0},{type:`arr_str`,name:`lora_paths`,isNullable:!0},{type:`arr_float`,name:`lora_scales`,isNullable:!0},{type:`bool`,name:`lora_init_without_apply`,isNullable:!0},{type:`str`,name:`spec_draft_model`,isNullable:!0},{type:`int`,name:`spec_draft_ngl`,isNullable:!0},{type:`int`,name:`spec_draft_n_max`,isNullable:!0},{type:`int`,name:`spec_draft_n_min`,isNullable:!0},{type:`float`,name:`spec_draft_p_min`,isNullable:!0},{type:`int`,name:`spec_draft_threads`,isNullable:!0},{type:`int`,name:`spec_draft_threads_batch`,isNullable:!0},{type:`str`,name:`spec_type`,isNullable:!0},{type:`int`,name:`spec_ngram_simple_size_n`,isNullable:!0},{type:`int`,name:`spec_ngram_simple_size_m`,isNullable:!0},{type:`int`,name:`spec_ngram_simple_min_hits`,isNullable:!0},{type:`int`,name:`spec_ngram_mod_n_min`,isNullable:!0},{type:`int`,name:`spec_ngram_mod_n_max`,isNullable:!0},{type:`int`,name:`spec_ngram_mod_n_match`,isNullable:!0},{type:`arr_str`,name:`kv_overrides_keys`,isNullable:!0},{type:`arr_str`,name:`kv_overrides_vals`,isNullable:!0},{type:`int`,name:`reasoning_budget_tokens`,isNullable:!0},{type:`str`,name:`reasoning_budget_message`,isNullable:!0},{type:`str`,name:`reasoning_format`,isNullable:!0},{type:`bool`,name:`skip_chat_parsing`,isNullable:!0},{type:`bool`,name:`prefill_assistant`,isNullable:!0}]},load_res:{name:`load_res`,structName:`glue_msg_load_res`,className:`GlueMsgLoadRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`int`,name:`n_rpc_workers`,isNullable:!1},{type:`int`,name:`n_ctx`,isNullable:!1},{type:`int`,name:`n_batch`,isNullable:!1},{type:`int`,name:`n_ubatch`,isNullable:!1},{type:`int`,name:`n_vocab`,isNullable:!1},{type:`int`,name:`n_ctx_train`,isNullable:!1},{type:`int`,name:`n_embd`,isNullable:!1},{type:`int`,name:`n_layer`,isNullable:!1},{type:`arr_str`,name:`metadata_key`,isNullable:!1},{type:`arr_str`,name:`metadata_val`,isNullable:!1},{type:`int`,name:`token_bos`,isNullable:!1},{type:`int`,name:`token_eos`,isNullable:!1},{type:`int`,name:`token_eot`,isNullable:!1},{type:`arr_int`,name:`list_tokens_eog`,isNullable:!1},{type:`bool`,name:`add_bos_token`,isNullable:!1},{type:`bool`,name:`add_eos_token`,isNullable:!1},{type:`bool`,name:`has_encoder`,isNullable:!1},{type:`int`,name:`token_decoder_start`,isNullable:!1},{type:`str`,name:`media_marker`,isNullable:!1},{type:`bool`,name:`has_image_input`,isNullable:!1},{type:`bool`,name:`has_audio_input`,isNullable:!1},{type:`bool`,name:`has_video_input`,isNullable:!1},{type:`bool`,name:`has_audio_output`,isNullable:!1},{type:`bool`,name:`has_chat`,isNullable:!1},{type:`bool`,name:`has_audio_stream`,isNullable:!1},{type:`bool`,name:`has_live_asr`,isNullable:!1},{type:`bool`,name:`has_audio_duplex`,isNullable:!1},{type:`int`,name:`audio_input_rate`,isNullable:!1},{type:`int`,name:`audio_output_rate`,isNullable:!1},{type:`int`,name:`audio_output_channels`,isNullable:!1},{type:`arr_str`,name:`audio_voices`,isNullable:!1}]},cmpl_req:{name:`cmpl_req`,structName:`glue_msg_completion_req`,className:`GlueMsgCompletionReq`,fields:[{type:`bool`,name:`is_chat`,isNullable:!1},{type:`bool`,name:`is_asr`,isNullable:!1},{type:`str`,name:`data_json`,isNullable:!1},{type:`arr_raw`,name:`files`,isNullable:!1}]},cmpl_res:{name:`cmpl_res`,structName:`glue_msg_completion_res`,className:`GlueMsgCompletionRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`int`,name:`req_id`,isNullable:!1}]},embd_req:{name:`embd_req`,structName:`glue_msg_embedding_req`,className:`GlueMsgEmbeddingReq`,fields:[{type:`str`,name:`data_json`,isNullable:!1},{type:`arr_raw`,name:`files`,isNullable:!1}]},embd_res:{name:`embd_res`,structName:`glue_msg_embedding_res`,className:`GlueMsgEmbeddingRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`str`,name:`message`,isNullable:!1},{type:`int`,name:`req_id`,isNullable:!1}]},rrnk_req:{name:`rrnk_req`,structName:`glue_msg_rerank_req`,className:`GlueMsgRerankReq`,fields:[{type:`str`,name:`data_json`,isNullable:!1}]},rrnk_res:{name:`rrnk_res`,structName:`glue_msg_rerank_res`,className:`GlueMsgRerankRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`int`,name:`req_id`,isNullable:!1}]},sys1_req:{name:`sys1_req`,structName:`glue_msg_systemone_req`,className:`GlueMsgSystemoneReq`,fields:[{type:`str`,name:`data_json`,isNullable:!1}]},sys1_res:{name:`sys1_res`,structName:`glue_msg_systemone_res`,className:`GlueMsgSystemoneRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`int`,name:`req_id`,isNullable:!1}]},tts__req:{name:`tts__req`,structName:`glue_msg_tts_req`,className:`GlueMsgTtsReq`,fields:[{type:`str`,name:`data_json`,isNullable:!1},{type:`arr_raw`,name:`files`,isNullable:!1}]},tts__res:{name:`tts__res`,structName:`glue_msg_tts_res`,className:`GlueMsgTtsRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`str`,name:`message`,isNullable:!1},{type:`int`,name:`req_id`,isNullable:!1}]},rtst_req:{name:`rtst_req`,structName:`glue_msg_realtime_start_req`,className:`GlueMsgRealtimeStartReq`,fields:[{type:`str`,name:`data_json`,isNullable:!1}]},rtst_res:{name:`rtst_res`,structName:`glue_msg_realtime_start_res`,className:`GlueMsgRealtimeStartRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`str`,name:`message`,isNullable:!1},{type:`int`,name:`req_id`,isNullable:!1}]},rtsd_req:{name:`rtsd_req`,structName:`glue_msg_realtime_send_req`,className:`GlueMsgRealtimeSendReq`,fields:[{type:`int`,name:`req_id`,isNullable:!1},{type:`str`,name:`data_json`,isNullable:!1}]},rtsd_res:{name:`rtsd_res`,structName:`glue_msg_realtime_send_res`,className:`GlueMsgRealtimeSendRes`,fields:[{type:`bool`,name:`success`,isNullable:!1}]},gres_req:{name:`gres_req`,structName:`glue_msg_get_result_req`,className:`GlueMsgGetResultReq`,fields:[{type:`int`,name:`req_id`,isNullable:!1}]},gres_res:{name:`gres_res`,structName:`glue_msg_get_result_res`,className:`GlueMsgGetResultRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`bool`,name:`has_more`,isNullable:!1},{type:`bool`,name:`is_error`,isNullable:!1},{type:`str`,name:`data_json`,isNullable:!1},{type:`raw`,name:`data_raw`,isNullable:!1}]},cncl_req:{name:`cncl_req`,structName:`glue_msg_cancel_req`,className:`GlueMsgCancelReq`,fields:[{type:`int`,name:`req_id`,isNullable:!1}]},cncl_res:{name:`cncl_res`,structName:`glue_msg_cancel_res`,className:`GlueMsgCancelRes`,fields:[{type:`bool`,name:`success`,isNullable:!1}]},slsv_req:{name:`slsv_req`,structName:`glue_msg_slot_save_req`,className:`GlueMsgSlotSaveReq`,fields:[{type:`int`,name:`id_slot`,isNullable:!1}]},slsv_res:{name:`slsv_res`,structName:`glue_msg_slot_save_res`,className:`GlueMsgSlotSaveRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`str`,name:`message`,isNullable:!1},{type:`int`,name:`n_tokens`,isNullable:!1},{type:`raw`,name:`data`,isNullable:!1}]},slrs_req:{name:`slrs_req`,structName:`glue_msg_slot_restore_req`,className:`GlueMsgSlotRestoreReq`,fields:[{type:`int`,name:`id_slot`,isNullable:!1},{type:`raw`,name:`data`,isNullable:!1}]},slrs_res:{name:`slrs_res`,structName:`glue_msg_slot_restore_res`,className:`GlueMsgSlotRestoreRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`str`,name:`message`,isNullable:!1},{type:`int`,name:`n_tokens`,isNullable:!1}]},tokn_req:{name:`tokn_req`,structName:`glue_msg_tokenize_req`,className:`GlueMsgTokenizeReq`,fields:[{type:`str`,name:`data_json`,isNullable:!1}]},tokn_res:{name:`tokn_res`,structName:`glue_msg_tokenize_res`,className:`GlueMsgTokenizeRes`,fields:[{type:`str`,name:`data_json`,isNullable:!1}]},dtkn_req:{name:`dtkn_req`,structName:`glue_msg_detokenize_req`,className:`GlueMsgDetokenizeReq`,fields:[{type:`str`,name:`data_json`,isNullable:!1}]},dtkn_res:{name:`dtkn_res`,structName:`glue_msg_detokenize_res`,className:`GlueMsgDetokenizeRes`,fields:[{type:`str`,name:`data_json`,isNullable:!1}]},tbop_req:{name:`tbop_req`,structName:`glue_msg_test_backend_ops_req`,className:`GlueMsgTestBackendOpsReq`,fields:[{type:`arr_str`,name:`args`,isNullable:!1}]},tbop_res:{name:`tbop_res`,structName:`glue_msg_test_backend_ops_res`,className:`GlueMsgTestBackendOpsRes`,fields:[{type:`int`,name:`retcode`,isNullable:!1},{type:`bool`,name:`success`,isNullable:!1}]}},k=new Uint8Array([71,76,85,69]),A=0,ie={str:4,int:2,float:3,bool:1,raw:5,arr_str:9,arr_int:7,arr_float:8,arr_bool:6,arr_raw:10,null:A};function ae(e){let t=0,n=new DataView(e.buffer),r=()=>{let e=n.getUint32(t,!0);return t+=4,e},i=()=>{let e=n.getInt32(t,!0);return t+=4,e},a=()=>{let e=n.getFloat32(t,!0);return t+=4,e},o=()=>r()!==0,s=n=>{let i=n??r(),a=new TextDecoder().decode(e.slice(t,t+i));return t+=i,a},c=()=>{let n=r(),i=e.slice(t,t+n);return t+=n,i},l=e=>{let t=r(),n=Array(t);for(let r=0;r<t;r++)n[r]=e();return n},u=()=>null,d=e=>{switch(e.type){case`str`:return s();case`int`:return i();case`float`:return a();case`bool`:return o();case`raw`:return c();case`arr_str`:return l(s);case`arr_int`:return l(i);case`arr_float`:return l(a);case`arr_bool`:return l(o);case`arr_raw`:return l(c);case`null`:return u()}},f=e[0]===k[0]&&e[1]===k[1]&&e[2]===k[2]&&e[3]===k[3];if(t+=4,!f)throw Error(`Invalid magic number`);if(r()!==ne)throw Error(`Invalid version number`);let p=s(8),m=re[p];if(!m)throw Error(`Unknown message name: ${p}`);let h={_name:p};for(let e of m.fields){let t=r();if(t===A){if(!e.isNullable)throw Error(`${p}: Expect field ${e.name} to be non-nullable`);h[e.name]=null}else{if(t!==ie[e.type])throw Error(`${p}: Expect field ${e.name} to have type ${e.type}`);h[e.name]=d(e)}}return h}function oe(e){let t=re[e._name];if(!t)throw Error(`Unknown message name: ${e._name}`);let n=[],r=e=>{let t=new ArrayBuffer(4);new DataView(t).setUint32(0,e,!0),n.push(new Uint8Array(t))},i=e=>{let t=new ArrayBuffer(4);new DataView(t).setInt32(0,e,!0),n.push(new Uint8Array(t))},a=e=>{let t=new ArrayBuffer(4);new DataView(t).setFloat32(0,e,!0),n.push(new Uint8Array(t))},o=e=>{r(+!!e)},s=e=>{let t=new TextEncoder().encode(e);r(t.byteLength),n.push(t)},c=e=>{r(e.byteLength),n.push(e)},l=(e,t)=>{r(e.length);for(let n of e)t(n)};n.push(k),r(ne);{let t=new TextEncoder().encode(e._name);n.push(t)}for(let n of t.fields){let t=e[n.name];if(!n.isNullable&&t==null)throw Error(`${e._name}: Expect field ${n.name} to be non-nullable`);if(t==null)r(A);else switch(r(ie[n.type]),n.type){case`str`:s(t);break;case`int`:i(t);break;case`float`:a(t);break;case`bool`:o(t);break;case`raw`:c(t);break;case`arr_str`:l(t,s);break;case`arr_int`:l(t,i);break;case`arr_float`:l(t,a);break;case`arr_bool`:l(t,o);break;case`arr_raw`:l(t,c)}}let u=n.reduce((e,t)=>e+t.byteLength,0),d=new Uint8Array(u),f=0;for(let e of n)d.set(e,f),f+=e.byteLength;return d}new TextDecoder;var se=/-(\d{5})-of-(\d{5})\.gguf(?:\?.*)?$/,ce=e=>{let t=e.match(se);return t?{baseURL:e.replace(se,``),current:parseInt(t[1]),total:parseInt(t[2])}:{baseURL:e,current:1,total:1}},le=e=>{e.every(e=>!!e.name)&&e.length>1&&e.sort((e,t)=>{let n=ce(e.name),r=ce(t.name);return n.current-r.current})},ue=e=>new Promise(t=>setTimeout(t,e)),de=e=>typeof document>`u`?new URL(e,self.location.href).href:new URL(e,document.baseURI).href,j=(e,t)=>Array(Math.max(t-String(e).length+1,0)).join(`0`)+e,M=e=>e.reduce((e,t)=>e+t,0),N=e=>!!e?.startsWith,fe=`mmproj.gguf`,pe=`draft.gguf`,me=e=>p(void 0,null,function*(){let t;try{t=yield O(e)}catch{return{role:`model`}}if(t.arch===`clip`)return{role:`mmproj`};if(t.type===`adapter`)return{role:`lora`};if(t.arch===`dflash`)return{role:`draft`,spec_type:`draft-dflash`};if(t.arch===`eagle3`)return{role:`draft`,spec_type:`draft-eagle3`};if(t.splitCount<=1){let e=new Set,n=new Set;for(let r of t.tensorNames){let t=r.match(/^blk\.(\d+)\.(nextn\.)?/);t&&(e.add(t[1]),t[2]&&n.add(t[1]))}if(n.size>0&&[...e].every(e=>n.has(e)))return{role:`draft`,spec_type:`draft-mtp`}}return{role:`model`}}),he=(e,t,...n)=>p(void 0,[e,t,...n],function*(e,t,n=[]){let r=[],i=null,a=null,o=[...n],s=(e,t)=>{if(a)throw Error(`More than one speculative draft model is given`);a={blob:e,spec_type:t}};if(t){let e=yield me(t);s(t,e.role===`draft`?e.spec_type:`draft-simple`)}for(let t of e){let e=yield me(t);if(e.role===`mmproj`){if(i)throw Error(`More than one mmproj file is given`);i=t}else e.role===`lora`?o.push(t):e.role===`draft`?s(t,e.spec_type):r.push(t)}if(r.length===0)throw Error(`No model file is given`);r.length===1&&r.splice(0,1,...yield te(r[0])),le(r);let c=r.map((e,t)=>({blob:e,name:`model-${j(t+1,5)}-of-${j(r.length,5)}.gguf`})),l=i?{blob:i,name:fe}:null,u=a,d=u?{blob:u.blob,name:pe,spec_type:u.spec_type}:null,f=o.map((e,t)=>({blob:e,name:`lora-${t+1}.gguf`}));return{llm:c,mmproj:l,draft:d,loras:f,all:[...c,...l?[l]:[],...d?[{blob:d.blob,name:d.name}]:[],...f]}}),ge=()=>(e=>p(void 0,null,function*(){try{return typeof MessageChannel<`u`&&new MessageChannel().port1.postMessage(new SharedArrayBuffer(1)),WebAssembly.validate(e)}catch{return!1}}))(new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,5,4,1,3,1,1,10,11,1,9,0,65,0,254,16,2,0,26,11])),_e=()=>p(void 0,null,function*(){return WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,10,8,1,6,0,6,64,25,11,11]))}),ve=()=>p(void 0,null,function*(){return WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]))}),P=()=>!!WebAssembly.Suspending,ye=()=>!!navigator.gpu,be=()=>WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,15,1,13,0,65,0,253,15,65,0,253,15,253,128,2,11])),xe=()=>p(void 0,null,function*(){if(!(yield _e()))throw Error(`WebAssembly runtime does not support exception handling`);if(!(yield ve()))throw Error(`WebAssembly runtime does not support SIMD`)}),F=()=>!!navigator.userAgent.match(/Firefox\/([0-9\.]+)(?:\s|$)/),Se=/^.*\.gguf(?:\?.*)?$/,Ce=e=>Se.test(e),we=()=>!!navigator.userAgent.match(/Version\/([0-9\._]+).*Mobile.*Safari.*/),Te=e=>{let t=URL.createObjectURL(N(e)?new Blob([e],{type:`text/javascript`}):e);return new Worker(t,{type:`module`})},Ee=e=>(...t)=>{let n=[],r,i;return n.push(new Promise((e,t)=>{r=e,i=t})),e(...t,(e,t,a)=>{a?i(a):(r([e,t]),n.push(new Promise((e,t)=>{r=e,i=t})))}),function(){return h(this,null,function*(){let e;for(let t=0,r=!1;!r;t++)[e,r]=yield new m(n[t]),delete n[t],e!==void 0&&(yield e)})}()},I=e=>P()||e,De=()=>!P()||!be(),Oe=16,L={autoMinSize:2684354560,mainMemMax:3584,singleThreadMemMax:4096},R=`b13358-08c00f2`,ke=`// Start the main llama.cpp
let wllamaMalloc;
let wllamaStart;
let wllamaAction;
let wllamaExit;
let wllamaDebug;
let wllamaRpcServe;

let Module = null;
let lastStack = '';
let isAborted = false;
let hasMultithread = false;

//////////////////////////////////////////////////////////////
// UTILS
//////////////////////////////////////////////////////////////

// send message back to main thread
const msg = (data, transfer) => postMessage(data, transfer);

// Convert CPP log into JS log
const cppLogToJSLog = (line) => {
  const matched = line.match(/@@(DEBUG|INFO|WARN|ERROR)@@(.*)/);
  return !!matched
    ? {
        level: (matched[1] === 'INFO' ? 'debug' : matched[1]).toLowerCase(),
        text: matched[2],
      }
    : { level: 'log', text: line };
};

const getHeapU8 = () => {
  const buffer = Module.wasmMemory.buffer;
  return new Uint8Array(buffer);
};

// Get module config that forwards stdout/err to main thread
const getWModuleConfig = (_argMainScriptBlob, wasmModule) => {
  var pathConfig = RUN_OPTIONS.pathConfig;
  var pthreadPoolSize = RUN_OPTIONS.nbThread;
  var argMainScriptBlob = _argMainScriptBlob;

  hasMultithread = pthreadPoolSize > 1;

  msg({
    verb: 'console.debug',
    args: [
      \`Multithread enabled: \${hasMultithread}, pthreadPoolSize: \${pthreadPoolSize}\`,
    ],
  });

  if (!pathConfig['wllama.wasm']) {
    throw new Error('"wllama.wasm" is missing in pathConfig');
  }
  return {
    noInitialRun: true,
    // wasm is compiled by main thread; onSuccess needs the module to share it with pthreads
    instantiateWasm: function (imports, onSuccess) {
      WebAssembly.instantiate(wasmModule, imports)
        .then((instance) => onSuccess(instance, wasmModule))
        .catch(handleError);
      return {};
    },
    print: function (text) {
      if (arguments.length > 1)
        text = Array.prototype.slice.call(arguments).join(' ');
      msg({ verb: 'console.log', args: [text] });
    },
    printErr: function (text) {
      if (arguments.length > 1)
        text = Array.prototype.slice.call(arguments).join(' ');
      if (text.startsWith('@@STACK@@')) {
        lastStack = text.slice('@@STACK@@'.length);
        return;
      }
      const logLine = cppLogToJSLog(text);
      msg({ verb: 'console.' + logLine.level, args: [logLine.text] });
    },
    locateFile: function (filename, basePath) {
      const p = pathConfig[filename];
      const truncate = (str) =>
        str.length > 128 ? \`\${str.substr(0, 128)}...\` : str;
      if (filename.match(/wllama\\.worker\\.js/)) {
        msg({
          verb: 'console.error',
          args: [
            '"wllama.worker.js" is removed from v2.2.1. Hint: make sure to clear browser\\'s cache.',
          ],
        });
      } else {
        msg({
          verb: 'console.debug',
          args: [\`Loading "\${filename}" from "\${truncate(p)}"\`],
        });
        return p;
      }
    },
    mainScriptUrlOrBlob: hasMultithread
      ? argMainScriptBlob
      : 'throw new Error("Multithreading is not enabled")',
    pthreadPoolSize: hasMultithread ? pthreadPoolSize : 0,
    wasmMemory: hasMultithread ? getWasmMemory() : null,
    onAbort: function (reason) {
      isAborted = true;
      rpcFailAll();
      // the reason can be an Error (for example a failed wasm instantiate)
      const message = reason?.message ?? String(reason);
      msg({ verb: 'signal.abort', args: ['abort', message, lastStack, null] });
    },
    onExit: function (code) {
      isAborted = true;
      const callstack = new Error().stack.toString();
      msg({
        verb: 'signal.abort',
        args: ['abort', 'exit(' + code + ')', callstack, null],
      });
    },
  };
};

// Get the memory to be used by wasm. (Only used in multi-thread mode)
// Because we have a weird OOM issue on iOS, we need to try some values
// See: https://github.com/emscripten-core/emscripten/issues/19144
//      https://github.com/godotengine/godot/issues/70621
const getWasmMemory = () => {
  let minBytes = 128 * 1024 * 1024;
  let maxBytes = 4096 * 1024 * 1024;
  let stepBytes = 128 * 1024 * 1024;
  while (maxBytes > minBytes) {
    try {
      const wasmMemory = new WebAssembly.Memory({
        initial: minBytes / 65536,
        maximum: maxBytes / 65536,
        shared: true,
      });
      return wasmMemory;
    } catch (e) {
      maxBytes -= stepBytes;
      continue; // retry
    }
  }
  throw new Error('Cannot allocate WebAssembly.Memory');
};

//////////////////////////////////////////////////////////////
// MODEL FILES
//////////////////////////////////////////////////////////////

// name -> { size, blob }. The worker has the blob only without async read, see _wllama_js_file_read_sync
const fsFiles = {};

// Called from EM_JS stub in cpp/wllama-patch.cpp, returns -1 if there is no such file
const _wllama_js_file_size = (path) =>
  fsFiles[_stripModelsPrefix(path)]?.size ?? -1;

//////////////////////////////////////////////////////////////
// ASYNC FILE READ
//////////////////////////////////////////////////////////////

let isAwaitReading = false;
let pendingReadPromise = null;
let pendingReadResolve = null;
let pendingReadReject = null;

const _stripModelsPrefix = (path) => path.replace(/^\\/?models\\//, '');

// reads are split in chunks of READ_CHUNK at most (postMessage cannot send an ArrayBuffer bigger than 2GB).
// Each chunk is a new ArrayBuffer, garbage once copied to the heap: small chunks keep that garbage small while loading.
// llama.cpp uploads the weights to the GPU and to rpc workers in reads of 1MB, one round trip to the main thread each,
// so sequential reads get a read-ahead that grows (8 times the read, then 4 times more each time) up to READ_CHUNK; other reads (small tensors, the loader jumps between them) get only what they ask for
const READ_CHUNK = 32 * 1024 * 1024;
let readAhead = null; // { name, offset, bytes }: the rest of the last chunk
let seqName = null; // the next sequential read is name at seqNext
let seqNext = -1;
let seqWindow = 0;

// Files of the OPFS cache are read with a sync access handle, straight into the heap: no Blob, no round trip to the main thread
// (12-25x faster on Android). It is opened when needed and closed after each wasm call, so the cache can change the file in between
const opfsFiles = {}; // name -> { path (in OPFS), size, access, failed }

// returns the number of bytes read, or -1 to read the Blob instead
const opfsRead = async (name, offset, req_size, out_ptr) => {
  const f = opfsFiles[name];
  if (!f || f.failed) return -1;
  try {
    if (!f.access) {
      let dir = await navigator.storage.getDirectory();
      for (const d of f.path.slice(0, -1))
        dir = await dir.getDirectoryHandle(d);
      const handle = await dir.getFileHandle(f.path[f.path.length - 1]);
      f.access = await handle.createSyncAccessHandle({ mode: 'read-only' });
      if (f.access.getSize() !== f.size) {
        throw new Error('the file in the cache changed');
      }
      if (!f.used) {
        f.used = true;
        msg({
          verb: 'console.debug',
          args: [\`Reading \${name} with an OPFS sync access handle\`],
        });
      }
    }
    return f.access.read(getHeapU8().subarray(out_ptr, out_ptr + req_size), {
      at: offset,
    });
  } catch (err) {
    // for example: another tab has the file open, or the browser does not have sync access handles
    f.failed = true;
    msg({
      verb: 'console.warn',
      args: [
        \`Cannot read \${name} with an OPFS sync access handle, reading the Blob instead: \${err}\`,
      ],
    });
    return -1;
  }
};

const opfsCloseAll = () => {
  for (const f of Object.values(opfsFiles)) {
    if (f.access) {
      try {
        f.access.close();
      } catch {}
      f.access = null;
    }
  }
};

// Called from EM_ASYNC_JS stub in cpp/wllama-patch.cpp (path is already a JS string)
const _wllama_js_file_read = async (path, offset, req_size, out_ptr) => {
  const name = _stripModelsPrefix(path);
  const n = await opfsRead(name, offset, req_size, out_ptr);
  if (n >= 0) return n;
  let total = 0;
  while (total < req_size) {
    const pos = offset + total;
    const left = req_size - total;
    const ra = readAhead;
    if (
      ra &&
      ra.name === name &&
      pos >= ra.offset &&
      pos < ra.offset + ra.bytes.length
    ) {
      const start = pos - ra.offset;
      const n = Math.min(left, ra.bytes.length - start);
      getHeapU8().set(ra.bytes.subarray(start, start + n), out_ptr + total);
      total += n;
      seqName = name;
      seqNext = pos + n;
      continue;
    }
    const sequential = name === seqName && pos === seqNext;
    seqWindow = sequential ? Math.max(seqWindow * 4, left * 8) : 0;
    const size = Math.min(READ_CHUNK, Math.max(left, seqWindow));
    const bytes = await readFileBytes(name, pos, size);
    const n = Math.min(left, bytes.length);
    getHeapU8().set(bytes.subarray(0, n), out_ptr + total);
    total += n;
    readAhead = bytes.length > n ? { name, offset: pos, bytes } : null;
    seqName = name;
    seqNext = pos + n;
    if (n < left && bytes.length < size) break; // end of file
  }
  return total;
};

const readFileBytes = async (name, offset, req_size) => {
  pendingReadPromise = new Promise((res, rej) => {
    pendingReadResolve = res;
    pendingReadReject = rej;
  });
  isAwaitReading = true;

  postMessage({ verb: 'fs.read_req', args: [name, offset, req_size] });

  let data;
  try {
    data = await pendingReadPromise;
  } finally {
    isAwaitReading = false;
    pendingReadPromise = null; // do not keep the read buffer alive
    pendingReadResolve = null;
    pendingReadReject = null;
  }
  return new Uint8Array(data);
};

// Called from EM_JS stub in cpp/wllama-patch.cpp. Without async read (no JSPI, not compat), the wasm cannot wait for the main thread,
// so the worker reads the Blob itself. Returns the number of bytes read, or -1 on error
const _wllama_js_file_read_sync = (path, offset, req_size, out_ptr) => {
  const name = _stripModelsPrefix(path);
  try {
    const reader = new FileReaderSync();
    const blob = fsFiles[name].blob;
    let total = 0;
    while (total < req_size) {
      const pos = offset + total;
      const size = Math.min(READ_CHUNK, req_size - total);
      const bytes = new Uint8Array(
        reader.readAsArrayBuffer(blob.slice(pos, pos + size))
      );
      getHeapU8().set(bytes, out_ptr + total);
      total += bytes.length;
      if (bytes.length < size) break; // end of file
    }
    return total;
  } catch (err) {
    msg({ verb: 'console.error', args: [\`Cannot read \${name}: \${err}\`] });
    return -1;
  }
};

//////////////////////////////////////////////////////////////
// MAIN CODE
//////////////////////////////////////////////////////////////

const callWrapper = (name, ret, args, isAsync) => {
  const fn = Module.cwrap(
    name,
    ret,
    args,
    isAsync ? { async: true } : undefined
  );
  return async (action, req) => {
    // console.log(\`Calling \${name} with action:\`, action, 'and req:', req);
    let result;
    try {
      if (args.length === 2) {
        result = isAsync ? await fn(action, req) : fn(action, req);
      } else {
        result = fn();
      }
    } catch (ex) {
      console.error(ex);
      throw ex;
    }
    return result;
  };
};

// re-entering the wasm while a call is suspended (JSPI / asyncify) corrupts its state, so only one call runs at a time and the rest wait in the queue
let wasmCallBusy = false;
const wasmCallQueue = [];

const runWasmCall = async (callbackId, fn) => {
  if (isAborted) {
    // the wasm is dead, fail fast instead of calling into it
    msg({ callbackId, err: 'wllama has crashed, please reload the module' });
    return;
  }
  if (wasmCallBusy) {
    wasmCallQueue.push({ callbackId, fn });
    return;
  }
  wasmCallBusy = true;
  try {
    await fn();
  } finally {
    opfsCloseAll();
    wasmCallBusy = false;
    if (isAborted) {
      // do not touch the wasm again after it aborted; the main thread already rejected the queued tasks
      wasmCallQueue.length = 0;
    } else {
      const next = wasmCallQueue.shift();
      if (next) runWasmCall(next.callbackId, next.fn);
    }
  }
};

const runAction = async (data) => {
  const { args, callbackId } = data;
  const argAction = args[0];
  const argEncodedMsg = args[1];
  try {
    // >>> 0: a wasm32 pointer above 2GB arrives as a negative number
    const inputPtr = (await wllamaMalloc(argEncodedMsg.byteLength, 0)) >>> 0;
    // copy data to wasm heap
    const inputBuffer = new Uint8Array(
      getHeapU8().buffer,
      Number(inputPtr),
      argEncodedMsg.byteLength
    );
    inputBuffer.set(argEncodedMsg, 0);
    const outputPtr = (await wllamaAction(argAction, inputPtr)) >>> 0;
    if (!Number(outputPtr)) {
      msg({
        callbackId,
        err: \`Action "\${argAction}" failed, see the native log\`,
      });
      return;
    }
    // length of output buffer is written at the first 4 bytes of input buffer
    const outputLen = new Uint32Array(
      getHeapU8().buffer,
      Number(inputPtr),
      1
    )[0];
    // copy the output buffer to JS heap
    const outputBuffer = new Uint8Array(outputLen);
    const outputSrcView = new Uint8Array(
      getHeapU8().buffer,
      Number(outputPtr),
      outputLen
    );
    outputBuffer.set(outputSrcView, 0); // copy it
    msg({ callbackId, result: outputBuffer }, [outputBuffer.buffer]);
  } catch (err) {
    handleError(err);
  }
};

function handleError(err) {
  // If WASM already aborted, onAbort already sent signal.abort; skip to avoid
  // re-reporting the resulting WebAssembly.RuntimeError as a JS exception.
  if (isAborted) return;

  const message = err ? err.message || String(err) : 'Unknown error';
  const stack = err ? err.stack || String(err) : '';
  msg({
    verb: 'signal.abort',
    args: ['exception', message, stack, err],
  });
}

onmessage = async (e) => {
  if (!e.data) return;
  const { verb, args, callbackId } = e.data;

  // fs.read_res arrives while wasm is JSPI-suspended; resolve the pending promise.
  if (verb === 'fs.read_res') {
    if (pendingReadResolve) {
      pendingReadResolve(args[0]);
    }
    return;
  }

  // Guard: while awaiting a file read, reject any other incoming task.
  if (isAwaitReading) {
    if (callbackId) {
      msg({
        callbackId,
        err: 'Worker is suspended waiting for file data (JSPI)',
      });
    }
    return;
  }

  if (!callbackId) {
    msg({ verb: 'console.error', args: ['callbackId is required', e.data] });
    return;
  }

  if (verb === 'module.init') {
    const argMainScriptBlob = args[0];
    const argUseAsyncFile = args[1];
    const argWasmModule = args[2];
    const argRpc = args[3]; // { env, channels } of the rpc workers
    try {
      Module = getWModuleConfig(argMainScriptBlob, argWasmModule);
      if (argRpc) {
        rpcSetChannels(argRpc.channels);
        // ggml-rpc does its I/O in a thread per server: send the channels to the pthread workers, and add one thread per server (the exception to the pool size rule, see README-dev.md)
        const BaseWorker = self.Worker;
        self.Worker = class extends BaseWorker {
          constructor(...a) {
            super(...a);
            this.postMessage({ cmd: 'wllamaRpc', channels: argRpc.channels });
          }
        };
        if (Module.pthreadPoolSize) {
          Module.pthreadPoolSize += argRpc.channels.length;
        }
      }
      Module.preRun = () => {
        if (argUseAsyncFile) {
          Module.ENV['USE_ASYNC_FILE'] = '1';
        }
        Object.assign(Module.ENV, argRpc?.env ?? {});
      };
      Module.onRuntimeInitialized = () => {
        // async call once module is ready
        // init cwrap
        const pointer = 'number';
        // TODO: note sure why emscripten cannot bind if there is only 1 argument
        wllamaMalloc = callWrapper('wllama_malloc', pointer, [
          'number',
          pointer,
        ]);
        wllamaStart = callWrapper('wllama_start', 'string', [], true);
        wllamaAction = callWrapper(
          'wllama_action',
          pointer,
          ['string', pointer],
          true
        );
        wllamaExit = callWrapper('wllama_exit', 'string', []);
        wllamaDebug = callWrapper('wllama_debug', 'string', []);
        wllamaRpcServe = Module.cwrap(
          'wllama_rpc_serve',
          null,
          ['number', 'number'],
          { async: true }
        );
        msg({ callbackId, result: null });
      };
      wModuleInit();
    } catch (err) {
      handleError(err);
    }
    return;
  }

  if (verb === 'fs.add') {
    const [argFilename, argSize, argBlob, argOpfsPath] = args;
    fsFiles[argFilename] = { size: argSize, blob: argBlob };
    if (argOpfsPath) {
      opfsFiles[argFilename] = {
        path: argOpfsPath,
        size: argSize,
        access: null,
        failed: false,
      };
    }
    msg({ callbackId, result: null });
    return;
  }

  // rpc worker: serve the CPU backend to the main wasm, this call never returns
  if (verb === 'rpc.serve') {
    const [port, nThreads] = args;
    msg({ callbackId, result: null });
    wllamaRpcServe(port, nThreads).catch((err) => {
      rpcFailAll();
      handleError(err);
    });
    return;
  }

  if (verb === 'wllama.start') {
    await runWasmCall(callbackId, async () => {
      try {
        const result = await wllamaStart();
        msg({ callbackId, result });
      } catch (err) {
        handleError(err);
      }
    });
    return;
  }

  if (verb === 'wllama.action') {
    await runWasmCall(callbackId, () => runAction(e.data));
    return;
  }

  if (verb === 'wllama.exit') {
    await runWasmCall(callbackId, async () => {
      try {
        const result = await wllamaExit();
        msg({ callbackId, result });
      } catch (err) {
        handleError(err);
      }
    });
    return;
  }

  if (verb === 'wllama.debug') {
    await runWasmCall(callbackId, async () => {
      try {
        const result = await wllamaDebug();
        msg({ callbackId, result });
      } catch (err) {
        handleError(err);
      }
    });
    return;
  }
};
`,Ae=`let accessHandle;
let fileHandler;
let writePos = 0;
let abortController = new AbortController();

// keep the first \`offset\` bytes, the next writes go after them
async function openFile(filename, offset = 0) {
  const opfsRoot = await navigator.storage.getDirectory();
  const cacheDir = await opfsRoot.getDirectoryHandle('cache', { create: true });
  fileHandler = await cacheDir.getFileHandle(filename, { create: true });
  accessHandle = await fileHandler.createSyncAccessHandle();
  accessHandle.truncate(offset);
  writePos = offset;
}

async function writeFile(buf) {
  await writeFileAt(buf, writePos);
  writePos += buf.byteLength;
}

async function writeFileAt(buf, pos) {
  let n;
  try {
    n = accessHandle.write(buf, { at: pos });
  } catch (e) {
    // iOS Safari can close the handle in the middle of a download, open a new one and try once more
    if (e?.name !== 'InvalidStateError') throw e;
    accessHandle = await fileHandler.createSyncAccessHandle();
    n = accessHandle.write(buf, { at: pos });
  }
  // Chrome stops a file at 2000MB in an incognito window, the write returns a wrong count instead of throwing
  if (n !== buf.byteLength) {
    throw new DOMException(
      \`Cannot write past \${pos} bytes, the storage is full\`,
      'QuotaExceededError'
    );
  }
}

async function closeFile() {
  accessHandle.flush();
  accessHandle.close();
}

async function writeTextFile(filename, str) {
  await openFile(filename);
  await writeFile(new TextEncoder().encode(str));
  await closeFile();
}

const throttled = (func, delay) => {
  let lastRun = 0;
  return (...args) => {
    const now = Date.now();
    if (now - lastRun > delay) {
      lastRun = now;
      func.apply(null, args);
    }
  };
};

const assertNonNull = (val) => {
  if (val === null || val === undefined) {
    throw new Error('OPFS Worker: Assertion failed');
  }
};

// respond to main thread
const resOK = () => postMessage({ ok: true });
const resProgress = (loaded, total) =>
  postMessage({ progress: { loaded, total } });
const resErr = (err) => postMessage({ err });

onmessage = async (e) => {
  try {
    if (!e.data) return;

    /**
     * @param {Object} e.data
     *
     * Fine-control FS actions:
     * - { action: 'open', filename: 'string', offset: number }
     * - { action: 'write', buf: ArrayBuffer }
     * - { action: 'close' }
     *
     * Simple write API:
     * - { action: 'write-simple', filename: 'string', buf: ArrayBuffer }
     *
     * Download API:
     * - { action: 'download', url: 'string', filename: 'string', options: Object, metadataFileName: 'string' }
     * - { action: 'download-abort' }
     */
    const {
      action,
      filename,
      buf,
      url,
      options,
      metadataFileName,
      metadataAdditional,
    } = e.data;

    if (action === 'open') {
      assertNonNull(filename);
      await openFile(filename, e.data.offset ?? 0);
      return resOK();
    } else if (action === 'write') {
      assertNonNull(buf);
      await writeFile(buf);
      return resOK();
    } else if (action === 'write-at') {
      assertNonNull(buf);
      await writeFileAt(buf, e.data.pos);
      return resOK();
    } else if (action === 'close') {
      await closeFile();
      return resOK();
    } else if (action === 'write-simple') {
      assertNonNull(filename);
      assertNonNull(buf);
      await openFile(filename);
      await writeFile(buf);
      await closeFile();
      return resOK();
    } else if (action === 'download') {
      assertNonNull(url);
      assertNonNull(filename);
      assertNonNull(metadataFileName);
      assertNonNull(options);
      assertNonNull(options.aborted);
      abortController = new AbortController();
      if (options.aborted) abortController.abort();
      const response = await fetch(url, {
        ...options,
        signal: abortController.signal,
      });
      const contentLength = response.headers.get('content-length');
      const etag = (response.headers.get('etag') || '').replace(
        /[^A-Za-z0-9]/g,
        ''
      );
      const total = parseInt(contentLength, 10);
      const reader = response.body.getReader();
      await openFile(filename);
      let loaded = 0;
      const throttledProgress = throttled(resProgress, 100);
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        loaded += value.byteLength;
        await writeFile(value);
        throttledProgress(loaded, total);
      }
      resProgress(total, total); // 100% done
      await closeFile();
      // make sure this is in-sync with CacheEntryMetadata
      await writeTextFile(
        metadataFileName,
        JSON.stringify({
          originalURL: url,
          originalSize: total,
          etag,
          ...metadataAdditional,
        })
      );
      return resOK();
    } else if (action === 'download-abort') {
      if (abortController) {
        abortController.abort();
      }
      return;
    }

    throw new Error('OPFS Worker: Invalid action', e.data);
  } catch (err) {
    return resErr(err);
  }
};
`,je=`// Firefox resolves WebGPU promises (onSubmittedWorkDone, mapAsync) only on a 100 ms timer: https://bugzilla.mozilla.org/show_bug.cgi?id=1870699
// A read back of a WebGPU canvas makes Firefox poll the device at once, and the poll also resolves our pending promises.
// So after each wait starts, we draw a 1x1 WebGPU canvas into a 2D canvas. See "Patches" in README-dev.md
(() => {
  if (
    typeof GPUAdapter === 'undefined' ||
    !/Firefox\\//.test(navigator.userAgent)
  ) {
    return;
  }

  let device = null;
  let gpuCanvas = null;
  let gpuCtx = null;
  let ctx2d = null;

  const requestDevice = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (...args) {
    device = await requestDevice.apply(this, args);
    return device;
  };

  const poll = () => {
    if (!device) {
      return;
    }
    try {
      if (!gpuCanvas) {
        gpuCanvas = new OffscreenCanvas(1, 1);
        gpuCtx = gpuCanvas.getContext('webgpu');
        gpuCtx.configure({
          device,
          format: navigator.gpu.getPreferredCanvasFormat(),
          alphaMode: 'opaque',
        });
        ctx2d = new OffscreenCanvas(1, 1).getContext('2d');
      }
      // without new work on the canvas, Firefox gives the last frame and does not poll
      const encoder = device.createCommandEncoder();
      encoder
        .beginRenderPass({
          colorAttachments: [
            {
              view: gpuCtx.getCurrentTexture().createView(),
              loadOp: 'clear',
              storeOp: 'store',
            },
          ],
        })
        .end();
      device.queue.submit([encoder.finish()]);
      ctx2d.drawImage(gpuCanvas, 0, 0);
    } catch (e) {
      // stop polling, the waits use the 100 ms timer again
      console.warn('wllama: WebGPU poll patch disabled:', e);
      device = null;
    }
  };

  const onSubmittedWorkDone = GPUQueue.prototype.onSubmittedWorkDone;
  GPUQueue.prototype.onSubmittedWorkDone = function (...args) {
    const promise = onSubmittedWorkDone.apply(this, args);
    poll();
    return promise;
  };

  const mapAsync = GPUBuffer.prototype.mapAsync;
  GPUBuffer.prototype.mapAsync = function (...args) {
    const promise = mapAsync.apply(this, args);
    poll();
    return promise;
  };
})();
`,Me=`// transport for ggml-rpc between wasm instances, see cpp/wllama-rpc-transport.cpp
// this code runs in the main worker and in the pthread workers: on the client, ggml-rpc does its I/O in its own thread

// a channel links the client wasm to one server wasm, see cpp/wllama-rpc-transport.cpp
// int32 header: connection id, closed connection id, head and tail of the client->server and server->client rings,
// accepted connection id, and a flag set when the server is gone
const RPC_CONN = 0;
const RPC_CLOSED = 1;
const RPC_RING_IDX = [2, 3, 4, 5];
const RPC_ACCEPTED = 6;
const RPC_FAILED = 7;
const RPC_HEADER_BYTES = 64;
const RPC_WAIT_MS = 100;
const rpcChannels = {}; // port -> channel

// main worker: Module.wasmMemory; pthread worker: the emscripten global wasmMemory
const rpcHeapU8 = () =>
  new Uint8Array(
    (typeof wasmMemory !== 'undefined' ? wasmMemory : Module.wasmMemory).buffer
  );

const rpcSetChannels = (channels) => {
  for (const { port, sab, role } of channels) {
    const cap = (sab.byteLength - RPC_HEADER_BYTES) / 2; // power of 2
    const c2s = {
      head: 2,
      tail: 3,
      data: new Uint8Array(sab, RPC_HEADER_BYTES, cap),
    };
    const s2c = {
      head: 4,
      tail: 5,
      data: new Uint8Array(sab, RPC_HEADER_BYTES + cap, cap),
    };
    rpcChannels[port] = {
      hdr: new Int32Array(sab, 0, RPC_HEADER_BYTES / 4),
      cap,
      tx: role === 'client' ? c2s : s2c,
      rx: role === 'client' ? s2c : c2s,
      served: 0,
    };
  }
};

const rpcIsOpen = (ch, conn) =>
  Atomics.load(ch.hdr, RPC_CONN) === conn &&
  Atomics.load(ch.hdr, RPC_CLOSED) !== conn &&
  Atomics.load(ch.hdr, RPC_FAILED) === 0;

const rpcWakeAll = (hdr) => {
  for (const i of [RPC_CONN, ...RPC_RING_IDX, RPC_ACCEPTED]) {
    Atomics.notify(hdr, i);
  }
};

const _wllama_rpc_has = (port) => (rpcChannels[port] ? 1 : 0);

// server: wait for the next connection from the client
// the previous connection is done here, so the rings are reset here and not by the client:
// otherwise the server could still read the new connection's data for the previous one
const _wllama_rpc_accept = (port) => {
  const ch = rpcChannels[port];
  if (!ch) return 0;
  while (true) {
    const conn = Atomics.load(ch.hdr, RPC_CONN);
    if (conn > ch.served) {
      ch.served = conn;
      for (const i of RPC_RING_IDX) Atomics.store(ch.hdr, i, 0);
      Atomics.store(ch.hdr, RPC_ACCEPTED, conn);
      Atomics.notify(ch.hdr, RPC_ACCEPTED);
      return conn;
    }
    Atomics.wait(ch.hdr, RPC_CONN, conn, RPC_WAIT_MS);
  }
};

// client: start a new connection, and wait for the server to accept it (it resets the rings)
const _wllama_rpc_connect = (port) => {
  const ch = rpcChannels[port];
  if (!ch) return 0;
  const conn = Atomics.add(ch.hdr, RPC_CONN, 1) + 1;
  // the server can be waiting for data of the previous connection
  rpcWakeAll(ch.hdr);
  while (true) {
    if (Atomics.load(ch.hdr, RPC_FAILED) !== 0) return 0;
    const accepted = Atomics.load(ch.hdr, RPC_ACCEPTED);
    // a newer connection was accepted: this one is already closed
    if (accepted >= conn) return accepted === conn ? conn : 0;
    Atomics.wait(ch.hdr, RPC_ACCEPTED, accepted, RPC_WAIT_MS);
  }
};

// head and tail count bytes and wrap at 2^31, (head - tail) | 0 is still the used size
const _wllama_rpc_send = (port, conn, ptr, size) => {
  const ch = rpcChannels[port];
  const { hdr, cap, tx } = ch;
  let done = 0;
  while (done < size) {
    if (!rpcIsOpen(ch, conn)) return 0;
    const head = Atomics.load(hdr, tx.head);
    const tail = Atomics.load(hdr, tx.tail);
    const free = cap - ((head - tail) | 0);
    if (free === 0) {
      Atomics.wait(hdr, tx.tail, tail, RPC_WAIT_MS);
      continue;
    }
    const pos = head & (cap - 1);
    const n = Math.min(free, size - done, cap - pos);
    tx.data.set(rpcHeapU8().subarray(ptr + done, ptr + done + n), pos);
    Atomics.store(hdr, tx.head, (head + n) | 0);
    Atomics.notify(hdr, tx.head);
    done += n;
  }
  return 1;
};

const _wllama_rpc_recv = (port, conn, ptr, size) => {
  const ch = rpcChannels[port];
  const { hdr, cap, rx } = ch;
  let done = 0;
  while (done < size) {
    const head = Atomics.load(hdr, rx.head);
    const tail = Atomics.load(hdr, rx.tail);
    const used = (head - tail) | 0;
    if (used === 0) {
      if (!rpcIsOpen(ch, conn)) return 0;
      Atomics.wait(hdr, rx.head, head, RPC_WAIT_MS);
      continue;
    }
    const pos = tail & (cap - 1);
    const n = Math.min(used, size - done, cap - pos);
    rpcHeapU8().set(rx.data.subarray(pos, pos + n), ptr + done);
    Atomics.store(hdr, rx.tail, (tail + n) | 0);
    Atomics.notify(hdr, rx.tail);
    done += n;
  }
  return 1;
};

const _wllama_rpc_close = (port, conn) => {
  const ch = rpcChannels[port];
  if (!ch) return;
  Atomics.store(ch.hdr, RPC_CLOSED, conn);
  rpcWakeAll(ch.hdr);
};

// server: the wasm failed, so the client fails its pending and next calls instead of waiting forever
const rpcFailAll = () => {
  for (const ch of Object.values(rpcChannels)) {
    Atomics.store(ch.hdr, RPC_FAILED, 1);
    rpcWakeAll(ch.hdr);
  }
};

// pthread workers get the channels as their first message, see the Worker wrapper in llama-cpp.js
self.addEventListener('message', (e) => {
  if (e.data?.cmd === 'wllamaRpc') {
    rpcSetChannels(e.data.channels);
    e.stopImmediatePropagation();
  }
});
`,Ne=new WeakMap,Pe=e=>Ne.get(e),Fe=class{isSupported(){return typeof navigator<`u`&&`storage`in navigator&&!!navigator.storage?.getDirectory}read(e){return p(this,null,function*(){try{let t=yield(yield(yield z()).getFileHandle(e)).getFile();return Ne.set(t,[Ie,e]),t}catch{return null}})}write(e,t,n,r=0){return p(this,null,function*(){let n=yield Le(e,r),i=t.getReader();try{for(;;){let{done:e,value:t}=yield i.read();if(e)break;yield n.write(t)}}finally{yield n.close()}})}canWriteAt(){return!0}openWriter(e,t){return p(this,null,function*(){let n=yield Le(e,t),r=Promise.resolve(),i=e=>r=r.then(e,e);return{write:(e,t)=>i(()=>n.writeAt(e,t)),close:()=>i(()=>n.close())}})}getSize(e){return p(this,null,function*(){try{return(yield(yield(yield z()).getFileHandle(e)).getFile()).size}catch{return-1}})}list(){return p(this,null,function*(){let e=yield z(),t=[];try{for(var n=g(e.entries()),r,i,a;r=!(i=yield n.next()).done;r=!1){let[e,n]=i.value;if(n.kind===`file`){let r=yield n.getFile();t.push({key:e,size:r.size})}}}catch(e){a=[e]}finally{try{r&&(i=n.return)&&(yield i.call(n))}finally{if(a)throw a[0]}}return t})}delete(e){return p(this,null,function*(){try{yield(yield z()).removeEntry(e)}catch(e){if(e?.name!==`NotFoundError`)throw e}})}},Ie=`cache`;function z(){return p(this,null,function*(){return(yield navigator.storage.getDirectory()).getDirectoryHandle(Ie,{create:!0})})}function Le(e,t){return p(this,null,function*(){let n=Te(Ae),r,i;n.onmessage=e=>{e.data.ok?r(null):e.data.err&&i(e.data.err)},n.onerror=e=>i?.(e.message??e);let a=e=>new Promise((t,a)=>{r=t,i=a,n.postMessage(e,we()?void 0:{transfer:`buf`in e&&e.buf?[e.buf.buffer]:[]})});return yield a({action:`open`,filename:e,offset:t}),{write:e=>a({action:`write`,buf:e}),writeAt:(e,t)=>a({action:`write-at`,buf:t,pos:e}),close:()=>p(this,null,function*(){yield a({action:`close`}),n.terminate()})}})}var Re=`fs.read_req`,ze=`wllama_js`,Be=`
if (!WebAssembly.Suspending) {
  // JSPI not available - stubs that keep the import/export tables valid.
  // Suspending wraps imports: identity is fine since async imports won't be called.
  WebAssembly.Suspending = function (fn) {
    // console.log(fn.toString());
    return fn;
  };
  // promising wraps exports: must return a Promise so ccall's ret.then() works.
  WebAssembly.promising = function (fn) {
    return function (...args) {
      try {
        return Promise.resolve(fn(...args));
      } catch (e) {
        return Promise.reject(e);
      }
    };
  };
}
`,B=class{constructor(e,t,n,r){f(this,`resources`),f(this,`logger`),f(this,`suppressNativeLog`),f(this,`taskQueue`,[]),f(this,`taskId`,1),f(this,`resultQueue`,[]),f(this,`busy`,!1),f(this,`exited`,!1),f(this,`failure`),f(this,`exitCtrl`,new AbortController),f(this,`worker`),f(this,`multiThread`),f(this,`nbThread`),f(this,`useAsyncFile`),f(this,`fileBlobs`,new Map),this.resources=e,this.nbThread=t,this.multiThread=t>0,this.logger=r,this.suppressNativeLog=n,this.useAsyncFile=I(e.compat)}compileWasm(){return p(this,null,function*(){let e=this.resources.wasmPath,t=()=>fetch(e,{credentials:`same-origin`,signal:this.exitCtrl.signal});if(typeof WebAssembly.compileStreaming==`function`)try{return yield WebAssembly.compileStreaming(t())}catch(e){this.throwIfExited(),this.logger.warn(`wasm streaming compile failed: ${e}; falling back to ArrayBuffer instantiation`)}let n=yield t();if(!n.ok)throw Error(`Failed to fetch wasm from ${e}`);return yield WebAssembly.compile(yield n.arrayBuffer())})}getModuleCode(e){return p(this,null,function*(){let t;if(!this.resources.jsPath)return this.getEmbeddedModuleCode(e);if(this.resources.jsPath.code)t=this.resources.jsPath.code;else if(N(this.resources.jsPath)){let e=yield fetch(this.resources.jsPath,{signal:this.exitCtrl.signal});if(!e.ok)throw Error(`Failed to fetch worker code from ${this.resources.jsPath}`);t=yield e.text()}else throw Error(`No JS code provided for worker`);return t.includes(`var Module`)?t:(this.logger.warn(`The worker JS has no emscripten code, using the JS embedded in the wasm file. The "worker" option of setCompat() is no longer needed.`),this.getEmbeddedModuleCode(e))})}getEmbeddedModuleCode(e){let t=WebAssembly.Module.customSections(e,ze);if(t.length===0)throw Error(`The wasm file "${this.resources.wasmPath}" does not contain the JS code ("${ze}" section). Make sure the wasm file comes from the same version of wllama.`);return new TextDecoder().decode(t[0])}throwIfExited(){if(this.exited)throw new Z(`The model was unloaded`,`model_not_loaded`)}moduleInit(e,t){return p(this,null,function*(){let n,r;try{n=yield this.compileWasm(),r=Be+(yield this.getModuleCode(n))}catch(e){throw this.throwIfExited(),e}this.throwIfExited(),this.resources.noWebGPU&&(r=`try{Object.defineProperty(WorkerNavigator.prototype,"gpu",{get:()=>({requestAdapter:async()=>null})});}catch(e){}`+r);let i=r.replace(`var Module`,`var ___Module`),a={pathConfig:{"wllama.wasm":this.resources.wasmPath},nbThread:this.nbThread,compat:this.resources.compat},o=[`const RUN_OPTIONS = ${JSON.stringify(a)};`,je,`function wModuleInit() { ${i}; return Module; }`,Me,ke].join(`;

`);this.worker=Te(o),this.worker.onmessage=this.onRecvMsg.bind(this),this.worker.onerror=e=>{let t=typeof e.message==`string`&&e.message?e.message:`Wllama worker failed`;this.abort(t,``),this.logger.error(e)};let s=yield this.pushTask({verb:`module.init`,args:[new Blob([Me,`;
`,r],{type:`text/javascript`}),this.useAsyncFile,n,t],callbackId:this.taskId++});for(let t of e)yield this.fileAdd(t.name,t.blob.size,this.useAsyncFile?void 0:t.blob,this.useAsyncFile?Pe(t.blob):void 0),this.useAsyncFile&&this.fileBlobs.set(t.name,t.blob);return s})}wllamaStart(){return p(this,null,function*(){let e=yield this.pushTask({verb:`wllama.start`,args:[],callbackId:this.taskId++});return this.parseResult(e)})}wllamaAction(e,t){return p(this,null,function*(){let n=oe(t),r=ae(yield this.pushTask({verb:`wllama.action`,args:[e,n],callbackId:this.taskId++}));if(r._name===`erro_evt`)throw new Z(r.message,`inference_error`);return r})}wllamaExit(){return p(this,null,function*(){this.worker&&this.worker.terminate(),this.exited=!0,this.exitCtrl.abort(),this.rejectAll(new Z(`The model was unloaded`,`model_not_loaded`))})}rpcServe(e,t){return p(this,null,function*(){yield this.pushTask({verb:`rpc.serve`,args:[e,t],callbackId:this.taskId++})})}wllamaDebug(){return p(this,null,function*(){let e=yield this.pushTask({verb:`wllama.debug`,args:[],callbackId:this.taskId++});return JSON.parse(e)})}fileAdd(e,t,n,r){return p(this,null,function*(){yield this.pushTask({verb:`fs.add`,args:[e,t,n,r],callbackId:this.taskId++})})}fileReadResponse(e,t,n){return p(this,null,function*(){try{let r=this.fileBlobs.get(e);if(!r)throw Error(`blob not found for name="${e}"`);let i=yield r.slice(t,t+n).arrayBuffer();this.worker.postMessage({verb:`fs.read_res`,args:[i]},{transfer:[i]})}catch(e){this.logger.error(`fileReadResponse failed, terminating worker:`,e),this.abort(`File read failed: ${e}`,e.stack||``)}})}parseResult(e){let t=JSON.parse(e);if(t&&t.error)throw new at(`Unknown error, please see console.log`,``);return t}pushTask(e,t){return new Promise((n,r)=>{this.exited?r(new Z(`The model was unloaded`,`model_not_loaded`)):this.failure?r(this.failure):(this.taskQueue.push({resolve:n,reject:r,param:e,buffers:t}),this.runTaskLoop())})}runTaskLoop(){return p(this,null,function*(){if(!this.busy){for(this.busy=!0;;){let e=this.taskQueue.shift();if(!e)break;this.resultQueue.push(e),this.worker.postMessage(e.param,we()?void 0:{transfer:e.buffers??[]})}this.busy=!1}})}onRecvMsg(e){if(!e.data)return;let{verb:t,args:n}=e.data;if(t&&t.startsWith(`console.`)){if(this.suppressNativeLog)return;t.endsWith(`debug`)&&this.logger.debug(...n),t.endsWith(`log`)&&this.logger.log(...n),t.endsWith(`warn`)&&this.logger.warn(...n),t.endsWith(`error`)&&this.logger.error(...n);return}if(t===`signal.abort`){let[e,t,r,i]=n,a=(typeof t==`string`?t:typeof t?.message==`string`?t.message:`Wllama runtime aborted`).replace(`Build with -sASSERTIONS for more info.`,``),o=typeof r==`string`?r:``;e===`abort`&&(a=`(ABORT) ${a}`,o=o.replace(/\|/g,`
`)),this.abort(a,o,e!==`exception`);try{i&&this.logger.error(i),this.logger.error(`Stack trace (${e}):
`+o)}catch{}return}if(t===Re){let[e,t,r]=n;this.fileReadResponse(e,t,r).catch(()=>{});return}let{callbackId:r,result:i,err:a}=e.data;if(r){let e=this.resultQueue.findIndex(e=>e.param.callbackId===r);if(e!==-1){let t=this.resultQueue.splice(e,1)[0];a?t.reject(a):t.resolve(i)}else this.logger.error(`Cannot find waiting task with callbackId = ${r}`)}}abort(e,t,n=!0){var r;let i=new at(e.length==0?`(unknown error)`:e,t);n&&((r=this.worker)==null||r.terminate(),this.worker=void 0,this.failure??=i),this.rejectAll(i)}rejectAll(e){for(this.busy=!1;this.resultQueue.length>0;){let t=this.resultQueue.pop();if(!t)break;t.reject(e)}for(;this.taskQueue.length>0;){let t=this.taskQueue.pop();if(!t)break;t.reject(e)}}},V=`https://huggingface.co`,Ve=[`Q4_K_M`,`Q8_0`];function He(e,t){return p(this,null,function*(){let n=`${V}/api/models/${e}/tree/main?recursive=true`,r={Accept:`application/json`};t&&(r.Authorization=`Bearer ${t}`);let i=yield fetch(n,{headers:r});if(!i.ok){let e=i.statusText;try{e=(yield i.json()).error??e}catch{}throw Error(`HF API error (${i.status}): ${e}`)}return i.json()})}function H(e,t){let n=t.match(/^(.+)-(\d{5})-of-(\d{5})\.gguf$/i);if(!n)return t;let r=`${n[1]}-00001-of-${n[3]}.gguf`;return e.some(e=>e.path===r)?r:t}function Ue(e,t,n){let r=e.filter(e=>{if(e.type!==`file`||!e.path.toLowerCase().endsWith(`.gguf`))return!1;let t=e.path.toLowerCase().includes(`mmproj`);return n?t:!t});if(r.length===0)return null;if(t){let e=t.toUpperCase(),n=r.find(t=>t.path.toUpperCase().includes(e));return n?H(r,n.path):null}for(let e of Ve){let t=r.find(t=>t.path.toUpperCase().includes(e));if(t)return H(r,t.path)}return H(r,r[0].path)}function We(e){return p(this,null,function*(){let{repo:t,file:n,quant:r,mmprojFile:i,mmprojQuant:a,hfToken:o}=e,s=!n||a!==void 0&&!i?yield He(t,o):[],c=n??Ue(s,r,!1);if(!c)throw Error(`No GGUF file found in repo "${t}"`);let l={url:`${V}/${t}/resolve/main/${c}`};if(i||a!==void 0){let e=i??Ue(s,a,!0);e&&(l.mmprojUrl=`${V}/${t}/resolve/main/${e}`)}if(o){let e=new URLSearchParams({token:o});l.url+=`?${e}`,l.mmprojUrl&&(l.mmprojUrl+=`?${e}`)}return l})}function Ge(e,t,n){return p(this,null,function*(){if(n?.throwIfAborted(),!e.includes(`/resolve/`))return;let r=e.replace(`/resolve/`,`/raw/`);try{let e=(yield fetch(r,{headers:t,signal:n??null}).then(e=>e.text())).match(/^oid sha256:([0-9a-f]{64})$/m);return e?e[1]:void 0}catch{n?.throwIfAborted();return}})}function U(e){return{algorithm:`SHA-256`,value:e}}var Ke=class{constructor(){f(this,`notAllowed`,!1)}isSupported(){return!this.notAllowed&&typeof navigator<`u`&&typeof navigator.crossOriginStorage?.getFileHandle==`function`}read(e){return p(this,null,function*(){try{return(yield navigator.crossOriginStorage.getFileHandle(U(e))).getFile()}catch(e){return this.checkNotAllowed(e),null}})}write(e,t){return p(this,null,function*(){let n=yield(yield navigator.crossOriginStorage.getFileHandle(U(e),{create:!0,origins:`*`}).catch(e=>{throw this.checkNotAllowed(e),e})).createWritable(),r=t.getReader();try{for(;;){let{done:e,value:t}=yield r.read();if(e)break;yield n.write(t)}}finally{yield n.close()}})}getSize(e){return p(this,null,function*(){try{return(yield(yield navigator.crossOriginStorage.getFileHandle(U(e))).getFile()).size}catch(e){return this.checkNotAllowed(e),-1}})}checkNotAllowed(e){e?.name===`NotAllowedError`&&(this.notAllowed=!0)}list(){return p(this,null,function*(){throw Error(`not implemented`)})}delete(e){return p(this,null,function*(){throw Error(`not implemented`)})}},qe=class{constructor(){f(this,`cos`,new Ke),f(this,`priv`,new Fe)}isSupported(){return this.priv.isSupported()}read(e,t){return p(this,null,function*(){if(t?.sha256&&this.cos.isSupported()){let e=yield this.cos.read(t.sha256);if(e)return e}return this.priv.read(e)})}write(e,t,n,r=0){return p(this,null,function*(){if(n?.sha256&&this.cos.isSupported()){if(r>0)throw Error(`COS backend cannot write at an offset`);try{yield this.cos.write(n.sha256,t);return}catch(e){if(this.cos.isSupported())throw e}}yield this.priv.write(e,t,void 0,r)})}canWriteAt(e){return!(e?.sha256&&this.cos.isSupported())}openWriter(e,t,n){if(!this.canWriteAt(n))throw Error(`COS backend cannot write at an offset`);return this.priv.openWriter(e,t)}getSize(e,t){return p(this,null,function*(){if(t?.sha256&&this.cos.isSupported()){let e=yield this.cos.getSize(t.sha256);if(e!==-1)return e}return this.priv.getSize(e)})}list(){return p(this,null,function*(){return this.priv.list()})}delete(e){return p(this,null,function*(){return this.priv.delete(e)})}},W=`__metadata__`,G=`__partial__`,Je=5,Ye=4,K={partsMinSize:67108864,partSize:33554432,savePrefixEvery:268435456},Xe=`polyfill_for_older_version`;function q(e){if(e&&e.sha256)return{sha256:e.sha256}}var Ze=class{constructor(e=[new qe]){f(this,`sb`);for(let t of e)if(t.isSupported()){this.sb=t;return}throw Error(`No supported storage backend found`)}getNameFromURL(e){return p(this,null,function*(){return Y(e,``)})}write(e,t,n){return p(this,null,function*(){yield this.sb.write(e,t),yield this.writeMetadata(e,n)})}download(e){return p(this,arguments,function*(e,t={}){var n,r,i,a,o,c,u;(n=t.signal)==null||n.throwIfAborted();let d=yield Y(e,``),f=yield Ge(e,t.headers??{},t.signal),p=f?{sha256:f}:void 0,m=0,h=``,g=yield this.sb.getSize(d,p),_=(r=this.sb).canWriteAt?.call(r,p)??!1;if(g!==-1){let n=yield this.readMetadata(d);if(n?.originalURL===e&&n.originalSize===g){let e=l(l({},n),t.metadataAdditional??{});JSON.stringify(e)!==JSON.stringify(n)&&(yield this.writeMetadata(d,e));return}let r=n?null:yield this.readMetadata(`${G}${d}`),o=Math.min(r?.contiguous??g,g);if(_&&r?.originalURL===e&&tt(r.etag)&&o<r.originalSize)m=o,h=r.etag;else{let n=yield fetch(e,l(l({method:`HEAD`},t.headers?{headers:t.headers}:{}),t.signal?{signal:t.signal}:{})),o=parseInt(n.headers.get(`content-length`)??`0`,10),s=et(n.headers.get(`etag`)),c=r?.contiguous===void 0||r.contiguous===o;if(o>0&&o===g&&c){(i=t.signal)==null||i.throwIfAborted(),yield this.writeMetadata(d,l({originalURL:e,originalSize:o,etag:s,sha256:f},t.metadataAdditional??{}));return}(a=t.signal)==null||a.throwIfAborted(),yield this.sb.delete(d),yield this.sb.delete(`${W}${d}`)}}let v=t.retries??Je,y=t.progressCallback,b=0,x=0,S=0,C=m,w=m>0,T=m,E=_,D=$e(t.headers);for(;;){let n=!1;try{let r=yield fetch(e,l({headers:l(l({},D),m>0||E?{Range:`bytes=${m}-`}:{})},t.signal?{signal:t.signal}:{}));if(r.status===416&&m>0){m=0,w=!1;continue}if(!r.ok||!r.body)throw new Qe(`Failed to fetch ${e}: HTTP ${r.status}`);let i=r.headers.get(`etag`)??``,a=J(r);if(m>0){if((r.status!==206||i!==h||a?.start!==m)&&(m=0,w=!1,r.status===206)){yield r.body.cancel();continue}}else if(r.status===206&&!a){if(yield r.body.cancel(),!E)throw Error(`A partial response that cannot be checked: ${e}`);E=!1;continue}else if(r.status===206&&a&&a.start!==0)throw yield r.body.cancel(),Error(`Wrong range from the server: ${e}`);h=i,b=r.status===206?a?.total??0:parseInt(r.headers.get(`content-length`)??`0`,10),w=_&&tt(h)&&b>0,w&&m===0&&(yield this.sb.delete(d),yield this.writeMetadata(`${G}${d}`,{originalURL:e,originalSize:b,etag:h})),x=m;let s=t.connections??Ye;if(w&&r.status===206&&s>1&&b-m>=K.partsMinSize&&this.sb.openWriter){let n=0;if(yield this.downloadParts({url:e,fileKey:d,hint:p,response:r,offset:m,total:b,etag:h,connections:s,options:t,onBytes:e=>{x+=e;let t=Date.now();y&&t-n>100&&(n=t,y({loaded:x,total:b}))},onPrefix:e=>T=e}),y?.({loaded:x,total:b}),x<b)throw Error(`Incomplete download: ${x} of ${b} bytes`);break}let c=0,u=new TransformStream({transform(e,t){if(x+=e.byteLength,y){let e=Date.now();e-c>100&&(c=e,y({loaded:x,total:b}))}t.enqueue(e)},flush(){y?.({loaded:x,total:b||x})}});if((o=t.signal)==null||o.throwIfAborted(),n=!0,yield this.sb.write(d,r.body.pipeThrough(u),p,m),b>0&&x<b)throw Error(`Incomplete download: ${x} of ${b} bytes`);break}catch(e){if(e instanceof Qe||t.signal?.aborted||e?.name===`QuotaExceededError`||e?.name===`NoModificationAllowedError`)throw e;let r=w?yield this.sb.getSize(d,p):0,i=Math.min(r,n?x:T);if(T=i,i>C?(S=0,C=i):S++,v===0||S>v)throw e;m=Math.max(i,0),S>0&&(yield ue(1e3*s(2,S-1)),(c=t.signal)==null||c.throwIfAborted())}}let O=l({originalURL:e,originalSize:b||x,etag:et(h)},t.metadataAdditional??{});f&&(O.sha256=f),(u=t.signal)==null||u.throwIfAborted(),yield this.writeMetadata(d,O),yield this.sb.delete(`${W}${G}${d}`)})}downloadParts(e){return p(this,null,function*(){var t,n;let{url:r,fileKey:i,offset:a,total:o,etag:s}=e,c=K.partSize,d=Math.ceil((o-a)/c),f=e=>[a+e*c,Math.min(o,a+(e+1)*c)],m=Promise.resolve(),h=e=>m=m.then(()=>this.writeMetadata(`${G}${i}`,{originalURL:r,originalSize:o,etag:s,contiguous:e}));yield h(a),e.onPrefix(a);let g=yield this.sb.openWriter(i,a,e.hint),_=new AbortController,v=()=>_.abort();(t=e.options.signal)==null||t.addEventListener(`abort`,v);let y=Array(d).fill(!1),b=0,x=a,S=t=>p(this,null,function*(){for(y[t]=!0;b<d&&y[b];)b++;let n=Math.min(o,a+b*c);e.onPrefix(n),n-x>=K.savePrefixEvery&&(x=n,yield h(n))}),C=(t,n,r)=>p(this,null,function*(){let i=t.getReader(),a=()=>i.cancel().catch(()=>{});_.signal.addEventListener(`abort`,a);let o=n;try{for(;o<r;){let{done:t,value:n}=yield i.read();if(t&&_.signal.aborted)throw new DOMException(`Aborted`,`AbortError`);if(t)throw Error(`Incomplete part: ${o} of ${r} bytes`);let a=Math.min(n.byteLength,r-o);yield g.write(o,n.subarray(0,a)),o+=a,e.onBytes(a)}}finally{_.signal.removeEventListener(`abort`,a),i.cancel().catch(()=>{})}}),w=1,T=()=>p(this,null,function*(){for(var t;w<d;){let n=w++,[i,a]=f(n),c=yield fetch(r,{headers:u(l({},$e(e.options.headers)),{Range:`bytes=${i}-${a-1}`}),signal:_.signal});if(c.status!==206||!c.body||(c.headers.get(`etag`)??``)!==s||J(c)?.start!==i||J(c)?.total!==o)throw(t=c.body)==null||t.cancel().catch(()=>{}),Error(`The file changed on the server or the range is not supported: ${r}`);yield C(c.body,i,a),yield S(n)}}),E=[p(this,null,function*(){yield C(e.response.body,...f(0)),yield S(0),yield T()}),...Array.from({length:e.connections-1},T)].map(e=>e.catch(e=>{throw _.abort(),e})),D=yield Promise.allSettled(E);(n=e.options.signal)==null||n.removeEventListener(`abort`,v),yield g.close();let O=D.flatMap(e=>e.status===`rejected`?[e.reason]:[]);if(O.length>0)throw e.options.signal?.aborted?e.options.signal.reason:O.find(e=>e?.name!==`AbortError`)??O[0]})}open(e){return p(this,null,function*(){let t=q(yield this.getMetadata(e)),n=yield this.sb.read(e,t);if(n)return n;let r=yield Y(e,``),i=q(yield this.getMetadata(r));return this.sb.read(r,i)})}getSize(e){return p(this,null,function*(){let t=q(yield this.getMetadata(e));return this.sb.getSize(e,t)})}getMetadata(e){return p(this,null,function*(){let t=yield this.readMetadata(e);if(t)return t;let n=yield this.sb.getSize(e);return n>0?{etag:Xe,originalSize:n,originalURL:``}:null})}readMetadata(e){return p(this,null,function*(){let t=yield this.sb.read(`${W}${e}`);if(!t)return null;try{return yield new Response(t).json()}catch{return null}})}list(){return p(this,null,function*(){let e=yield this.sb.list(),t={};for(let{key:n}of e)if(n.startsWith(W)){let e=yield this.sb.read(n);if(e){let r=yield new Response(e).json().catch(()=>null);t[n.slice(W.length)]=r}}let n=[];for(let{key:r,size:i}of e)r.startsWith(W)||n.push({name:r,size:i,metadata:t[r]||{originalSize:i,originalURL:``,etag:``}});for(let[e,r]of Object.entries(t)){let t=q(r);if(!t||n.some(t=>t.name===e))continue;let i=yield this.sb.getSize(e,t);i!==-1&&n.push({name:e,size:i,metadata:r})}return n})}clear(){return p(this,null,function*(){yield this.deleteMany(()=>!0)})}delete(e){return p(this,null,function*(){let t=yield this.getNameFromURL(e);yield this.deleteMany(n=>n.name===e||n.name===t)})}deleteMany(e){return p(this,null,function*(){let t=yield this.list();for(let n of t)e(n)&&(yield this.sb.delete(n.name),yield this.sb.delete(`${W}${n.name}`),yield this.sb.delete(`${W}${G}${n.name}`))})}writeMetadata(e,t){return p(this,null,function*(){let n=new Blob([JSON.stringify(t)],{type:`text/plain`});yield this.sb.write(`${W}${e}`,n.stream())})}},Qe=class extends Error{};function $e(e){return Object.fromEntries(Object.entries(e??{}).filter(([e])=>e.toLowerCase()!==`range`))}function et(e){return(e||``).replace(/[^A-Za-z0-9]/g,``)}function tt(e){return!!e&&!e.startsWith(`W/`)}function J(e){let t=/^bytes (\d+)-\d+\/(\d+|\*)$/.exec(e.headers.get(`content-range`)??``);return t?{start:parseInt(t[1],10),total:t[2]===`*`?0:parseInt(t[2],10)}:null}function Y(e,t){return p(this,null,function*(){let n=yield crypto.subtle.digest(`SHA-1`,new TextEncoder().encode(e));return`${t}${Array.from(new Uint8Array(n)).map(e=>e.toString(16).padStart(2,`0`)).join(``)}_${e.split(`/`).pop()}`})}var nt=3,X=class{constructor(e,t,n,r,i={}){f(this,`modelManager`),f(this,`url`),f(this,`mmprojUrl`),f(this,`draftUrl`),f(this,`loraUrls`),f(this,`size`),f(this,`files`),this.modelManager=e,this.url=t,this.mmprojUrl=n,this.draftUrl=i.draftUrl,this.loraUrls=i.loraUrls??[],r?(this.files=this.getAllFiles(r),this.size=M(this.files.map(e=>e.metadata.originalSize))):(this.files=[],this.size=0)}open(){return p(this,null,function*(){if(this.size===-1)throw new Z(`Model is deleted from the cache; Call ModelManager.downloadModel to re-download the model`,`load_error`);let e=[];for(let t of this.files){let n=yield this.modelManager.cacheManager.open(t.name);if(!n)throw Error(`Failed to open file ${t.name}; Hint: the model may be invalid, please refresh it`);e.push(n)}return e})}validate(){let e=this.getAllUrls().length;if(this.size===-1)return`deleted`;if(this.size<16||this.files.length!==e)return`invalid`;for(let e of this.files)if(!e.metadata||e.metadata.originalSize!==e.size)return`invalid`;return`valid`}refresh(){return p(this,arguments,function*(e={}){let t=this.getAllUrls(),n=t.map((e,t)=>({url:e,index:t}));this.modelManager.logger.debug(`Downloading model files:`,t);let r=this.modelManager.params.parallelDownloads??nt,i=yield this.getTotalDownloadSize(t,e),a=[],o=()=>p(this,null,function*(){for(;n.length>0;){let t=n.shift();if(!t)break;yield this.modelManager.cacheManager.download(t.url,u(l({},e),{metadataAdditional:{originalURL:t.url,mmprojURL:this.mmprojUrl,draftURL:this.draftUrl,loraURLs:this.loraUrls.length?this.loraUrls:void 0},progressCallback:({loaded:n})=>{var r;a[t.index]=n,(r=e.progressCallback)==null||r.call(e,{loaded:M(a),total:i})}}))}}),s=[];for(let e=0;e<r;e++)s.push(o()),a.push(0);if(yield Promise.all(s),this.files=this.getAllFiles(yield this.modelManager.cacheManager.list()),this.files.length!==t.length)throw Error(`Model file not found after download: ${this.url}`);this.size=this.files.reduce((e,t)=>e+t.metadata.originalSize,0)})}remove(){return p(this,null,function*(){this.files=this.getAllFiles(yield this.modelManager.cacheManager.list()),yield this.modelManager.cacheManager.deleteMany(e=>!!this.files.find(t=>t.name===e.name)),this.size=-1})}getAllUrls(){let e=[...rt.parseModelUrl(this.url)];return this.mmprojUrl&&e.push(this.mmprojUrl),this.draftUrl&&e.push(this.draftUrl),e.push(...this.loraUrls),[...new Set(e)]}getAllFiles(e){let t=[];for(let n of this.getAllUrls()){let r=e.find(e=>e.metadata.originalURL===n);r&&t.push(r)}return t}getTotalDownloadSize(e){return p(this,arguments,function*(e,t={}){var n;return(n=t.signal)==null||n.throwIfAborted(),M((yield Promise.all(e.map(e=>fetch(e,l(l({method:`HEAD`},t.headers?{headers:t.headers}:{}),t.signal?{signal:t.signal}:{}))))).map(e=>Number(e.headers.get(`content-length`)||`0`)))})}},rt=class e{constructor(e={}){f(this,`cacheManager`),f(this,`params`),f(this,`logger`),this.cacheManager=e.cacheManager||new Ze,this.params=e,this.logger=e.logger||console}static parseModelUrl(e){if(Array.isArray(e))return e;let t=/-(\d{5})-of-(\d{5})\.gguf(?:\?.*)?$/,n=e.match(/\.gguf(\?.*)?$/)?.[1]??``,r=e.match(t);if(!r)return[e];let i=e.replace(t,``),a=r[2];return Array.from({length:Number(a)},(e,t)=>(t+1).toString().padStart(5,`0`)).map(e=>`${i}-${e}-of-${a}.gguf${n}`)}getModels(){return p(this,arguments,function*(t={}){let n=yield this.cacheManager.list(),r=[];for(let t of n){if(!t.metadata.originalURL)continue;let i=e.parseModelUrl(t.metadata.originalURL),a=t.metadata.mmprojURL,o=i.length===1||i[0]===t.metadata.originalURL,s=t.metadata.originalURL===t.metadata.draftURL||!!t.metadata.loraURLs?.includes(t.metadata.originalURL);o&&!s&&r.push(new X(this,t.metadata.originalURL,a,n,{draftUrl:t.metadata.draftURL,loraUrls:t.metadata.loraURLs}))}return t.includeInvalid||(r=r.filter(e=>e.validate()===`valid`)),r})}downloadModel(e){return p(this,arguments,function*(e,t={}){let n=N(e)?{url:e}:e;if(!Ce(n.url))throw new Z(`Invalid model URL: ${n.url}; URL must ends with ".gguf"`,`download_error`);let r=new X(this,n.url,n.mmprojUrl,void 0,{draftUrl:n.draftUrl,loraUrls:n.loraUrls});return r.validate()!==`valid`&&(yield r.refresh(t)),r})}getModelOrDownload(e){return p(this,arguments,function*(e,t={}){var n;let r=yield this.getModels(),i=(e,t)=>e.length===t.length&&e.every((e,n)=>e===t[n]),a=r.find(t=>t.url===e.url&&t.mmprojUrl===e.mmprojUrl&&t.draftUrl===e.draftUrl&&i(t.loraUrls,e.loraUrls??[]));return a?((n=t.progressCallback)==null||n.call(t,{loaded:a.size,total:a.size}),a):this.downloadModel(e,t)})}clear(){return p(this,null,function*(){yield this.cacheManager.clear()})}},it={wasm:`https://cdn.jsdelivr.net/npm/@wllama/wllama-compat@4.1.0/wasm/wllama.wasm`};u(l({},console),{debug:()=>{}});var Z=class extends Error{constructor(e,t=`unknown_error`){super(e),f(this,`type`),this.type=t}},Q=class extends Error{constructor(){super(`Operation aborted`),f(this,`name`,`AbortError`)}},at=class extends Error{constructor(e,t){super(e),f(this,`name`,`RuntimeError`),f(this,`stack`),this.stack=t}},ot=e=>{let t=new Int16Array(e.length);for(let n=0;n<e.length;n++)t[n]=Math.max(-1,Math.min(1,e[n]))*32767;let n=new Uint8Array(t.buffer),r=``;for(let e=0;e<n.length;e+=32768)r+=String.fromCharCode(...n.subarray(e,e+32768));return btoa(r)},st=8,ct=20,lt=class{constructor(e,t){this.proxy=e,this.reqId=t,f(this,`closed`,!1),f(this,`pending`,[]),f(this,`wakeUp`,()=>{}),f(this,`sent`,!1)}send(e){return p(this,null,function*(){if(!(yield this.proxy.wllamaAction(`realtime_send`,{_name:`rtsd_req`,req_id:this.reqId,data_json:JSON.stringify(e)})).success)throw new Z(`Realtime session is closed`,`inference_error`);this.sent=!0,this.wakeUp()})}appendAudio(e){return p(this,null,function*(){yield this.send({type:`input_audio_buffer.append`,audio:ot(e)})})}events(){return h(this,null,function*(){let e=0;for(;this.pending.length>0||!this.closed;){if(this.pending.length>0){yield this.pending.shift();continue}let t=yield new m(this.proxy.wllamaAction(`get_result`,{_name:`gres_req`,req_id:this.reqId}));t.has_more||(this.closed=!0),this.sent&&(this.sent=!1,e=0),t.data_json?(e=0,this.pending.push(...JSON.parse(t.data_json))):++e>st&&(yield new m(new Promise(e=>{let t=setTimeout(e,ct);this.wakeUp=()=>{clearTimeout(t),e()}})))}})}close(){return p(this,null,function*(){this.closed||(this.closed=!0,this.pending=[],this.wakeUp(),yield this.proxy.wllamaAction(`cancel`,{_name:`cncl_req`,req_id:this.reqId}))})}},$=class e{constructor(e,t={}){if(f(this,`cacheManager`),f(this,`modelManager`),f(this,`compat`,null),f(this,`proxy`,null),f(this,`rpcWorkers`,[]),f(this,`exitCount`,0),f(this,`config`),f(this,`pathConfig`),f(this,`useMultiThread`,!1),f(this,`nbThreads`,1),f(this,`useEmbeddings`,!1),f(this,`useRerank`,!1),f(this,`loadedContextInfo`,null),f(this,`seed`),f(this,`bosToken`,-1),f(this,`eosToken`,-1),f(this,`eotToken`,-1),f(this,`eogTokens`,new Set),f(this,`addBosToken`,!1),f(this,`addEosToken`,!1),f(this,`mediaMarker`),f(this,`chatTemplate`),f(this,`metadata`),f(this,`hasEncoder`,!1),f(this,`decoderStartToken`,-1),f(this,`chatTemplateKwargs`,{}),xe(),!e)throw new Z(`AssetsPathConfig is required`);this.pathConfig=e,this.config=t,this.cacheManager=t.cacheManager??new Ze,this.modelManager=t.modelManager??new rt({cacheManager:this.cacheManager,logger:t.logger??console,parallelDownloads:t.parallelDownloads,allowOffline:t.allowOffline}),this.setCompat(`default`)}logger(){return this.config.logger??console}checkModelLoaded(){if(!this.isModelLoaded())throw new Z(`loadModel() is not yet called`,`model_not_loaded`)}static getLibllamaVersion(){return R}setCompat(e,t){this.compat=e==="default"?it:e}isModelLoaded(){return!!this.proxy&&!!this.metadata}getBOS(){return this.bosToken}getEOS(){return this.eosToken}getEOT(){return this.eotToken}isTokenEOG(e){return e===this.eosToken||e===this.eotToken||this.eogTokens.has(e)}getDecoderStartToken(){return this.decoderStartToken}getModelMetadata(){return this.checkModelLoaded(),this.metadata}isMultithread(){return this.checkModelLoaded(),this.useMultiThread}getNumThreads(){return this.checkModelLoaded(),this.useMultiThread?this.nbThreads:1}isEncoderDecoderArchitecture(){return this.checkModelLoaded(),this.hasEncoder}mustAddBosToken(){return this.checkModelLoaded(),this.addBosToken}mustAddEosToken(){return this.checkModelLoaded(),this.addEosToken}getChatTemplate(){return this.checkModelLoaded(),this.chatTemplate??null}isSupportWebGPU(){return ye()}loadModelFromUrl(e){return p(this,arguments,function*(e,t={}){let n=N(e)?{url:e}:e,r=t.useCache??!0?yield this.modelManager.getModelOrDownload(n,t):yield this.modelManager.downloadModel(n,t);return yield this.loadModel(r,t)})}loadModelFromHF(e){return p(this,arguments,function*(e,t={}){let n=yield We(e);return yield this.loadModelFromUrl(n,t)})}loadModel(t){return p(this,arguments,function*(t,n={}){let r;if(t instanceof X){let e=t;r=yield e.open();let i=e.draftUrl?e.files.findIndex(t=>t.metadata.originalURL===e.draftUrl):-1;if(i>=0){let[e]=r.splice(i,1);n=u(l({},n),{spec_draft_model:n.spec_draft_model??e})}}else r=[...t];if(r.some(e=>e.size===0))throw new Z(`Input model (or splits) must be non-empty Blob or File`,`load_error`);if(!this.pathConfig.default)throw new Z(`"default" is missing from pathConfig`,`load_error`);if(this.proxy)throw new Z(`Module is already initialized`,`load_error`);let i=yield ge(),a=Math.floor((navigator.hardwareConcurrency||1)/2),o=n.n_threads??a;this.nbThreads=o,this.useMultiThread=i&&o>1;let s=(n.lora_adapters??[]).map(e=>l({},e)),c=s.flatMap(e=>e.blob?[e.blob]:[]),d;try{d=yield he(r,n.spec_draft_model instanceof Blob?n.spec_draft_model:void 0,c)}catch(e){throw new Z(e.message,`load_error`)}let f=0,m=[...s.map(e=>{let t=e.blob?`/models/${d.loras[f++].name}`:e.path;if(!t)throw new Z(`A LoRA adapter needs a path or a blob`,`load_error`);return{path:t,scale:e.scale??1}}),...d.loras.slice(c.length).map(e=>({path:`/models/${e.name}`,scale:1}))],h=this.getWorkerResources();n.n_gpu_layers===0?h.noWebGPU=!0:F()&&ye()&&(h.compat||P())&&this.logger().warn(`WebGPU on Firefox is slower than on other browsers, due to a Firefox bug (https://bugzilla.mozilla.org/show_bug.cgi?id=1870699). wllama works around most of it, see https://github.com/ngxson/wllama/issues/296`);let g=this.pickRpcWorkers(n,h),_=n.rpc_workers===void 0?this.autoRpcMemMax(d.llm,h):void 0;this.proxy=new B(h,this.useMultiThread?o:0,this.config.suppressNativeLog??!1,this.logger());let v=n.log_level??2;this.config.suppressNativeLog&&(v=9999);let y=this.proxy,b=[],x=()=>p(this,null,function*(){if(this.proxy===y)yield this.exit();else{yield y.wllamaExit();for(let e of b)yield e.wllamaExit()}}),S;try{let t=yield this.startRpcWorkers(g,h,b);yield y.moduleInit(d.all,t),this.logger().debug(`Calling wllamaStart...`);let r=yield y.wllamaStart();if(!r.success)throw new Z(`Error while calling start function, result = ${r}`);if(yield this.checkWasmVersion(r.version),this.logger().debug(`Loading model...`),S=yield y.wllamaAction(`load`,{_name:`load_req`,log_level:v,use_mmap:!1,use_mlock:!1,n_gpu_layers:n.n_gpu_layers??99999,token_embd_on_gpu:n.token_embd_on_gpu??!0,moe_cpu:n.moe_cpu,moe_disk:n.moe_disk,moe_cache_mib:n.moe_cache_mib,rpc_mem_max:_,n_ctx:n.n_ctx??1024,n_threads:this.useMultiThread?o:1,n_ctx_auto:!1,mmproj_path:d.mmproj?`/models/${fe}`:void 0,model_paths:d.llm.map(e=>`models/${e.name}`),embeddings:n.embeddings,offload_kqv:n.offload_kqv,n_batch:n.n_batch,n_ubatch:n.n_ubatch,n_ctx_checkpoints:n.n_ctx_checkpoints,checkpoint_min_step:n.checkpoint_min_step,pooling_type:n.pooling_type,rope_scaling_type:n.rope_scaling_type,rope_freq_base:n.rope_freq_base,rope_freq_scale:n.rope_freq_scale,yarn_ext_factor:n.yarn_ext_factor,yarn_attn_factor:n.yarn_attn_factor,yarn_beta_fast:n.yarn_beta_fast,yarn_beta_slow:n.yarn_beta_slow,yarn_orig_ctx:n.yarn_orig_ctx,cache_type_k:n.cache_type_k,cache_type_v:n.cache_type_v,n_parallel:n.n_parallel??4,kv_unified:n.kv_unified??!0,flash_attn:n.flash_attn,swa_full:n.swa_full,chat_template:n.chat_template,jinja:n.jinja,reasoning:n.reasoning,image_min_tokens:n.image_min_tokens,image_max_tokens:n.image_max_tokens,warmup:n.warmup,no_kv_offload:n.no_kv_offload,mmproj_offload:n.mmproj_offload,cont_batching:n.cont_batching,n_keep:n.n_keep,ctx_shift:n.ctx_shift,cache_idle_slots:n.cache_idle_slots,n_cache_reuse:n.n_cache_reuse,lora_paths:m.length?m.map(e=>e.path):void 0,lora_scales:m.length?m.map(e=>e.scale??1):void 0,lora_init_without_apply:n.lora_init_without_apply,spec_draft_model:d.draft?`/models/${pe}`:n.spec_draft_model,spec_draft_ngl:n.spec_draft_ngl,spec_draft_n_max:n.spec_draft_n_max,spec_draft_n_min:n.spec_draft_n_min,spec_draft_p_min:n.spec_draft_p_min,spec_draft_threads:n.spec_draft_threads,spec_draft_threads_batch:n.spec_draft_threads_batch,spec_type:n.spec_type??d.draft?.spec_type,spec_ngram_simple_size_n:n.spec_ngram_simple_size_n,spec_ngram_simple_size_m:n.spec_ngram_simple_size_m,spec_ngram_simple_min_hits:n.spec_ngram_simple_min_hits,spec_ngram_mod_n_min:n.spec_ngram_mod_n_min,spec_ngram_mod_n_max:n.spec_ngram_mod_n_max,spec_ngram_mod_n_match:n.spec_ngram_mod_n_match,kv_overrides_keys:n.kv_overrides?Object.keys(n.kv_overrides):void 0,kv_overrides_vals:n.kv_overrides?Object.values(n.kv_overrides):void 0,reasoning_budget_tokens:n.reasoning_budget_tokens,reasoning_budget_message:n.reasoning_budget_message,reasoning_format:n.reasoning_format,skip_chat_parsing:n.skip_chat_parsing,prefill_assistant:n.prefill_assistant}),!S.success&&!S.n_rpc_workers)throw new Z(`Failed to load model`,`load_error`);if(!S.success&&!this.useMultiThread)throw new Z(e.RPC_NEEDS_MULTI_THREAD,`load_error`)}catch(e){throw yield x(),e}if(!S.success){this.logger().debug(`The model does not fit in one wasm instance, using ${S.n_rpc_workers} rpc workers`);let e=this.exitCount;if(yield x(),this.exitCount!==e+1)throw new Z(`exit() was called while the model was loading`,`load_error`);return yield this.loadModel(r,u(l({},n),{rpc_workers:S.n_rpc_workers}))}let C=u(l({},S),{metadata:{}});for(let e=0;e<S.metadata_key.length;e++)C.metadata[S.metadata_key[e]]=S.metadata_val[e];this.seed=n.seed,this.bosToken=C.token_bos,this.eosToken=C.token_eos,this.eotToken=C.token_eot,this.useEmbeddings=!!n.embeddings,this.useRerank=n.pooling_type==`rank`,this.metadata={hparams:{nVocab:C.n_vocab,nCtxTrain:C.n_ctx_train,nEmbd:C.n_embd,nLayer:C.n_layer},meta:C.metadata},this.hasEncoder=!!C.has_encoder,this.decoderStartToken=C.token_decoder_start,this.addBosToken=C.add_bos_token,this.addEosToken=C.add_eos_token,this.chatTemplate=C.metadata[`tokenizer.chat_template`],this.loadedContextInfo=C,this.eogTokens=new Set(C.list_tokens_eog),this.mediaMarker=C.media_marker,this.chatTemplateKwargs=n.default_template_kwargs??{},this.logger().debug({loadedCtxInfo:C})})}getLoadedContextInfo(){if(this.checkModelLoaded(),!this.loadedContextInfo)throw new Z(`Loaded context info is not available`);return l({},this.loadedContextInfo)}createEmbedding(e){return p(this,null,function*(){if(this.checkModelLoaded(),!this.useEmbeddings)throw new Z(`Embeddings is not enabled. Please set it via LoadModelParams.embeddings`);if(e.embd_normalize!==void 0&&(!Number.isInteger(e.embd_normalize)||e.embd_normalize<-1))throw new Z(`embd_normalize must be an integer >= -1`,`inference_error`);let{input:t,files:n}=this.prepareEmbeddingInput(e.input),r=yield this.proxy.wllamaAction(`embedding`,{_name:`embd_req`,data_json:JSON.stringify(u(l({},e),{input:t})),files:n.map(e=>new Uint8Array(e))});if(!r.success)throw new Z(r.message||`Model failed to start inference`,`inference_error`);return yield this.getResponse(e,!1,r.req_id)})}createRerank(e){return p(this,null,function*(){if(this.checkModelLoaded(),!this.useEmbeddings||!this.useRerank)throw new Z(`Rerank is not enabled. Please set it via LoadModelParams: embeddings = true and pooling_type = rank`);let t=e.top_n??e.documents.length,n=0,r=[];for(let t=0;t<e.documents.length;t++){let i=yield this.proxy.wllamaAction(`rerank`,{_name:`rrnk_req`,data_json:JSON.stringify({query:e.query,document:e.documents[t]})});if(!i.success)throw new Z(`Model failed to start reranking`,`inference_error`);let{score:a,tokens_evaluated:o}=yield this.getSingleResult(i.req_id,`reranking`);n+=o,r.push({index:t,score:a})}return r.sort((e,t)=>t.score-e.score),{model:this.getModelMetadata().meta[`general.name`]??``,object:`list`,usage:{prompt_tokens:n,total_tokens:n},results:r.slice(0,t).map(({index:e,score:t})=>({index:e,relevance_score:t}))}})}createSystemOne(e){return p(this,null,function*(){this.checkModelLoaded();let t=yield this.proxy.wllamaAction(`systemone`,{_name:`sys1_req`,data_json:JSON.stringify(e)});if(!t.success)throw new Z(`Model failed to start systemone`,`inference_error`);return yield this.getSingleResult(t.req_id,`systemone`)})}createSpeech(e){return p(this,null,function*(){this.checkModelLoaded();let t=this.getSpeechChunks(e,this.proxy);if(e.stream)return t;try{for(var n=g(t),r,i,a;r=!(i=yield n.next()).done;r=!1){let e=i.value;if(e.final)return{audio:e.audio,sample_rate:e.sample_rate}}}catch(e){a=[e]}finally{try{r&&(i=n.return)&&(yield i.call(n))}finally{if(a)throw a[0]}}throw new Z(`No speech result received`,`inference_error`)})}createTranscription(e){return p(this,null,function*(){if(this.checkModelLoaded(),!this.supportInputModality(`audio`))throw new Z(`Audio input is not supported by the loaded model`,`inference_error`);if(e.stream&&e.onData)yield this.createCompletionImpl(e);else if(e.stream)return yield this.createCompletionGenerator(e);else return yield this.createCompletionImpl(u(l({},e),{stream:!1}))})}createRealtimeSession(){return p(this,arguments,function*(e={}){this.checkModelLoaded();let t=this.seed===void 0?{}:{seed:this.seed},n=yield this.proxy.wllamaAction(`realtime_start`,{_name:`rtst_req`,data_json:JSON.stringify(l(l({},t),e))});if(!n.success)throw new Z(n.message||`Model failed to start realtime session`,`inference_error`);return new lt(this.proxy,n.req_id)})}createChatCompletion(e){return p(this,null,function*(){if(Object.keys(this.chatTemplateKwargs).length>0&&(e=u(l({},e),{chat_template_kwargs:l(l({},this.chatTemplateKwargs),e.chat_template_kwargs??{})})),e.stream&&e.onData)yield this.createCompletionImpl(e);else if(e.stream)return yield this.createCompletionGenerator(e);else return yield this.createCompletionImpl(u(l({},e),{stream:!1}))})}createCompletion(e){return p(this,null,function*(){if(e.stream&&e.onData)yield this.createCompletionImpl(e);else if(e.stream)return yield this.createCompletionGenerator(e);else return yield this.createCompletionImpl(u(l({},e),{stream:!1}))})}createCompletionImpl(e){return p(this,null,function*(){this.checkModelLoaded();let t=!!e.stream,n=!!e.messages,r=!!e.file,i={};this.seed!==void 0&&(i.seed=this.seed);let a=[];if(r){let t=e,{file:n}=t,r=d(t,[`file`]);a=[n];let i={};for(let e of[`stream`,`max_tokens`,`temperature`])r[e]!==void 0&&(i[e]=String(r[e]));e=l(l({},r),i)}if(n){let t=this.prepareMultimodalInput(e);e=t.params,a=t.files}let o=yield this.proxy.wllamaAction(`completion`,{_name:`cmpl_req`,is_chat:n,is_asr:r,data_json:JSON.stringify(l(l({},e),i)),files:a.map(e=>new Uint8Array(e))});if(!o.success)throw new Z(`Model failed to start inference`,`inference_error`);return yield this.getResponse(e,t,o.req_id)})}createCompletionGenerator(e){return new Promise(t=>{t(Ee(t=>{this.createCompletionImpl(u(l({},e),{onData:e=>t(e)})).then(()=>t(void 0,!0)).catch(e=>t(void 0,!1,e))})())})}supportInputModality(e){if(this.checkModelLoaded(),e===`image`)return!!this.loadedContextInfo.has_image_input;if(e===`audio`)return!!this.loadedContextInfo.has_audio_input;if(e===`video`)return!!this.loadedContextInfo.has_video_input;throw new Z(`Unsupported modality: `+e,`unknown_error`)}saveSlotState(e=0){return p(this,null,function*(){this.checkModelLoaded();let t=yield this.proxy.wllamaAction(`slot_save`,{_name:`slsv_req`,id_slot:e});if(!t.success)throw new Z(t.message||`Failed to save slot state`,`inference_error`);return t.data})}restoreSlotState(e,t=0){return p(this,null,function*(){this.checkModelLoaded();let n=yield this.proxy.wllamaAction(`slot_restore`,{_name:`slrs_req`,id_slot:t,data:e});if(!n.success)throw new Z(n.message||`Failed to restore slot state`,`inference_error`);return n.n_tokens})}tokenize(e){return p(this,arguments,function*(e,t={}){this.checkModelLoaded();let n=yield this.proxy.wllamaAction(`tokenize`,{_name:`tokn_req`,data_json:JSON.stringify({content:e,add_special:t.addSpecial??!1,parse_special:t.parseSpecial??!0,with_pieces:t.withPieces??!1})});return JSON.parse(n.data_json).tokens})}detokenize(e){return p(this,null,function*(){this.checkModelLoaded();let t=yield this.proxy.wllamaAction(`detokenize`,{_name:`dtkn_req`,data_json:JSON.stringify({tokens:e})});return JSON.parse(t.data_json).content})}exit(){return p(this,null,function*(){this.exitCount++;let e=this.proxy,t=this.rpcWorkers;this.proxy=null,this.rpcWorkers=[],yield e?.wllamaExit();for(let e of t)yield e.wllamaExit()})}pickRpcWorkers(t,n){if(t.rpc_workers!==void 0){let r=t.rpc_workers;if(!Number.isInteger(r)||r<0||r>Oe)throw new Z(`rpc_workers must be an integer from 0 to ${Oe}`,`load_error`);if(t.rpc_workers>0&&!this.useMultiThread)throw new Z(`rpc_workers needs multi-thread, see the Cross-Origin headers in README`,`load_error`);if(t.rpc_workers>0&&!I(n.compat))throw new Z(e.RPC_NEEDS_ASYNC_READ,`load_error`);return t.rpc_workers}return 0}autoRpcMemMax(t,n){let r=t.reduce((e,t)=>e+t.blob.size,0);if(!(r<L.autoMinSize)){if(I(n.compat))return this.useMultiThread?L.mainMemMax:L.singleThreadMemMax;if(r>=_.maxFileSize)throw new Z(e.RPC_NEEDS_ASYNC_READ,`load_error`)}}startRpcWorkers(e,t,n){return p(this,null,function*(){if(e<=0)return;let r=this.useMultiThread?this.nbThreads:0,i=[];for(let a=0;a<e;a++){let e=5001+a,o=new SharedArrayBuffer(33554496),s=new B(u(l({},t),{noWebGPU:!0}),r,this.config.suppressNativeLog??!1,this.logger());this.rpcWorkers.push(s),n.push(s),yield s.moduleInit([],{env:{},channels:[{port:e,sab:o,role:`server`}]}),yield s.rpcServe(e,Math.max(r,1)),i.push({port:e,sab:o,role:`client`})}return{env:{WLLAMA_RPC_SERVERS:i.map(e=>`127.0.0.1:${e.port}`).join(`,`)},channels:i}})}testBackendOps(){return p(this,arguments,function*(e=[]){if(!this.pathConfig.default)throw new Z(`"default" is missing from pathConfig`,`load_error`);if(!(yield ge()))throw new Z(`Multi-threading is required to run backend ops tests, but it is not supported in the current environment.`);let t=new B(this.getWorkerResources(),0,this.config.suppressNativeLog??!1,this.logger());try{yield t.moduleInit([]);let n=yield t.wllamaStart();if(!n.success)throw new Z(`Error while calling start function, result = ${n}`);let r=yield t.wllamaAction(`test_backend_ops`,{_name:`tbop_req`,args:[`test-backend-ops`,...e]});return{retcode:r.retcode,success:r.success}}finally{yield t.wllamaExit()}})}_getDebugInfo(){return p(this,null,function*(){return this.checkModelLoaded(),yield this.proxy.wllamaDebug()})}jsonDecode(e){try{return JSON.parse(e)}catch{throw this.logger().error(`Failed to parse JSON:`,e),new Z(`Failed to parse model output`,`inference_error`)}}replaceMedia(e,t){return e.map(e=>{if(e.type===`text`)return e;if(!this.mediaMarker)throw new Z(`Media marker is undefined`,`inference_error`);return t.push(e.data),{type:`text`,text:this.mediaMarker}})}prepareMultimodalInput(e){let t=e.messages,n=[],r=[];for(let e of t)Array.isArray(e.content)?n.push(u(l({},e),{content:this.replaceMedia(e.content,r)})):n.push(e);return{params:u(l({},e),{messages:n}),files:r}}prepareEmbeddingInput(e){let t=[],n=e=>typeof e==`object`&&!!e&&`type`in e&&(e.type===`text`||e.type===`image`),r=e=>Array.isArray(e)&&e.length>0&&e.every(n),i=e=>{if(e.some(e=>e.type===`text`&&typeof e.text!=`string`))throw new Z(`Text input must contain a string in "text"`,`inference_error`);let n=this.replaceMedia(e,t).map(e=>e.text).join(``);if(n.length===0)throw new Z(`Input content cannot be empty`,`inference_error`);return n},a=e;if(r(e)?a=i(e):Array.isArray(e)&&e.length>0&&e.every(r)&&(a=e.map(i)),t.length>0&&!this.supportInputModality(`image`))throw new Z(`Image input is not supported by the loaded model`,`inference_error`);return{input:a,files:t}}cancelRequest(e){return p(this,null,function*(){try{yield this.proxy.wllamaAction(`cancel`,{_name:`cncl_req`,req_id:e})}catch(t){this.logger().warn(`Failed to cancel request`,e,t)}})}getSpeechChunks(e,t){return h(this,null,function*(){let n=e,{speaker_ref:r,abortSignal:i}=n,a=d(n,[`speaker_ref`,`abortSignal`]);if(i?.aborted)throw new Q;if(this.proxy!==t)throw new Z(`The model of this speech stream is not loaded anymore`,`inference_error`);let o=this.seed===void 0?{}:{seed:this.seed},s=yield new m(t.wllamaAction(`tts`,{_name:`tts__req`,data_json:JSON.stringify(l(l({},o),a)),files:r?[new Uint8Array(r)]:[]}));if(!s.success)throw new Z(s.message||`Model failed to start speech generation`,`inference_error`);let c=s.req_id,u=()=>p(this,null,function*(){this.proxy===t&&(yield this.cancelRequest(c))}),f=()=>void u();i?.addEventListener(`abort`,f,{once:!0});let h=!1;try{for(;;){if(i?.aborted)throw new Q;let e=yield new m(t.wllamaAction(`get_result`,{_name:`gres_req`,req_id:c}));if(i?.aborted)throw new Q;if(h=!e.has_more,e.data_json){let t=this.jsonDecode(e.data_json);if(e.is_error)throw new Z(t.message||`Unknown speech error`,`inference_error`);yield{audio:e.data_raw.slice().buffer,sample_rate:t.sample_rate,final:t.final}}if(h)return}}finally{i?.removeEventListener(`abort`,f),h||(yield new m(u()))}})}getSingleResult(e,t){return p(this,null,function*(){let n=!1;try{for(;;){let r=yield this.proxy.wllamaAction(`get_result`,{_name:`gres_req`,req_id:e}),i=r.data_json;if(i&&i.length>0){if(r.is_error)throw new Z(this.jsonDecode(i).message||`Unknown ${t} error`,`inference_error`);return n=!0,this.jsonDecode(i)}if(!r.has_more){n=!0;break}}throw new Z(`No ${t} result received`,`inference_error`)}finally{n||(yield this.cancelRequest(e))}})}getResponse(e,t,n){return p(this,null,function*(){var r;let i=null,a=!1;try{for(;;){if(e.abortSignal?.aborted)throw new Q;let o=yield this.proxy.wllamaAction(`get_result`,{_name:`gres_req`,req_id:n}),s=o.data_json;if(!s||s.length===0){if(o.has_more)continue;a=!0;break}if(s==`null`)continue;let c=this.jsonDecode(s);if(i=c,o.is_error)throw this.logger().error(`Model returned an error:`,c),new Z(c.message||`Unknown inference error`,`inference_error`);if(t){Array.isArray(c)||(c=[c]);for(let t of c)(r=e.onData)==null||r.call(e,t),i=t}if(!o.has_more){a=!0;break}}}finally{a||(yield this.cancelRequest(n))}return i})}checkWasmVersion(e){return p(this,null,function*(){let t=e=>e?.split(`-`).pop();if(t(e)===t(R))return;let n=`wasm file version (${e??`unknown`}) does not match the expected version (${R})`;if(this.config.skipVersionCheck)this.logger().warn(n);else throw yield this.exit(),new Z(`${n}. Use the wasm file from the same release, or set skipVersionCheck to ignore this error`,`version_mismatch`)})}getWorkerResources(){let e={wasmPath:de(this.pathConfig.default),compat:!1};return(F()?!be():De())&&(this.compat?(this.compat.wasm===it.wasm&&(this.logger().warn(`Compatibility mode is activated, using resources from CDN. To use local resources, please refer to @wllama/wllama-compat package.`),this.logger().warn(`IMPORTANT: Performance will be significantly degraded in compatibility mode.`)),e.wasmPath=de(this.compat.wasm),e.jsPath=this.compat.worker,e.compat=!0):this.logger().warn(`Not using compat mode, the browser does not support JSPI or wasm relaxed SIMD: WebGPU and models over 4GB are disabled`)),F()&&!P()&&this.logger().warn(`This version of Firefox does not support JSPI, WebGPU and models over 4GB are disabled. Consider updating it, or enabling "javascript.options.wasm_js_promise_integration" in "about:config".`),e}};f($,`RPC_NEEDS_ASYNC_READ`,`The model does not fit in one wasm instance (4GB): rpc workers need a browser with JSPI, or the compat build (see setCompat)`),f($,`RPC_NEEDS_MULTI_THREAD`,`The model does not fit in one wasm instance (4GB): the single-thread build does not support more than that. Bigger models need multi-thread (see the Cross-Origin headers in README, and n_threads > 1)`);var ut=$;export{ut as Wllama};