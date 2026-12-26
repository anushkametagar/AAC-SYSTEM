(function(){
  var CATS = {
    needs:{name:'Basic needs',tiles:[
      {l:'Water',i:'💧',s:'I want water'},{l:'Food',i:'🍽️',s:'I am hungry'},{l:'Toilet',i:'🚻',s:'I need the toilet'},
      {l:'Sleep',i:'😴',s:'I am tired'},{l:'Medicine',i:'💊',s:'I need my medicine'},{l:'Hot',i:'🥵',s:'I am too hot'},
      {l:'Cold',i:'🥶',s:'I am cold'},{l:'Phone',i:'📱',s:'I want my phone'}]},
    feel:{name:'Feelings',tiles:[
      {l:'Happy',i:'😊',s:'I am happy'},{l:'Sad',i:'😢',s:'I feel sad'},{l:'Pain',i:'🤕',s:'I am in pain'},
      {l:'Scared',i:'😨',s:'I feel scared'},{l:'Angry',i:'😠',s:'I am upset'},{l:'Fine',i:'👍',s:'I am fine'}]},
    social:{name:'Social',tiles:[
      {l:'Hello',i:'👋',s:'Hello'},{l:'Good morning',i:'🌅',s:'Good morning'},{l:'Thank you',i:'🙏',s:'Thank you'},
      {l:'Please',i:'🤲',s:'Please'},{l:'Sorry',i:'😔',s:'I am sorry'},{l:'Goodbye',i:'🚪',s:'Goodbye'},
      {l:'Repeat',i:'🔁',s:'Please say that again'},{l:'Slowly',i:'🐢',s:'Please speak slowly'}]},
    quick:{name:'Quick answers',tiles:[
      {l:'Yes',i:'✅',s:'Yes',fast:1},{l:'No',i:'❌',s:'No',fast:1},{l:'Maybe',i:'🤔',s:'Maybe'},
      {l:'Wait',i:'✋',s:'Please wait',fast:1},{l:'I do not know',i:'🤷',s:'I do not know'},{l:'Stop',i:'🛑',s:'Stop',fast:1}]},
    emerg:{name:'Emergency',tiles:[
      {l:'Help',i:'🆘',s:'I need help',fast:1},{l:'Call doctor',i:'🩺',s:'Please call a doctor',fast:1},
      {l:'Call family',i:'📞',s:'Please call my family',fast:1},{l:"Can't breathe",i:'😮‍💨',s:'I cannot breathe',fast:1},
      {l:'Fall',i:'⚠️',s:'I have fallen',fast:1}]}
  };
  var ALL = {};
  Object.keys(CATS).forEach(function(k){CATS[k].tiles.forEach(function(t){ALL[t.s]=t;});});

  var KEYS = [{l:'Help',s:'I need help',cls:'help'},{l:'Yes',s:'Yes'},{l:'No',s:'No'},{l:'Toilet',s:'I need the toilet'}];

  var KEYWORDS = [
    {re:/thirst|water|drink/i,k:'water',r:['I want water','Thank you']},
    {re:/hungry|eat|food|lunch|dinner|breakfast/i,k:'food',r:['I am hungry','I do not know']},
    {re:/pain|hurt|ache/i,k:'pain',r:['I am in pain','I need my medicine','I need help']},
    {re:/toilet|bathroom|restroom/i,k:'toilet',r:['I need the toilet','Yes']},
    {re:/how are you|feeling|feel/i,k:'feeling',r:['I am fine','I am happy','I feel sad']},
    {re:/cold|chilly/i,k:'cold',r:['I am cold','No']},
    {re:/hot|warm/i,k:'hot',r:['I am too hot','No']},
    {re:/tired|sleep|rest/i,k:'sleep',r:['I am tired','Yes']},
    {re:/medicine|tablet|pill/i,k:'medicine',r:['I need my medicine','Yes']},
    {re:/hello|hi\b|good morning/i,k:'greeting',r:['Hello','Good morning']},
    {re:/do you|are you|would you|can you|shall/i,k:'question',r:['Yes','No','Maybe']},
    {re:/understand|repeat|again/i,k:'repeat',r:['Please say that again','Yes']}
  ];

  function $(id){return document.getElementById(id);}
  function qsa(s){return Array.prototype.slice.call(document.querySelectorAll(s));}
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  function load(k,d){try{var v=localStorage.getItem(k);return v?JSON.parse(v):d;}catch(e){return d;}}
  function save(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}

  var state = {cat:'needs',msg:[],mode:'touch',cur:null,timer:null};
  var settings = load('aac-settings',{scan:1200,rate:1});
  var history = load('aac-history',null);

  /* ---------- example history (deterministic) ---------- */
  function seedHistory(){
    var routines = [
      ['Good morning','I want water','I am hungry','Thank you'],
      ['Hello','I am fine','Thank you'],
      ['I am tired','I want my phone','Please wait'],
      ['I am in pain','I need my medicine','Thank you'],
      ['I need the toilet','Thank you'],
      ['I am too hot','I want water','Please']
    ];
    var seed=7, out=[];
    function rnd(){seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff;}
    for(var n=0;n<14;n++){
      var r = routines[Math.floor(rnd()*routines.length)];
      r.forEach(function(p){ if(rnd()>0.1) out.push(p); });
      if(rnd()<0.4) out.push(rnd()<0.5?'Yes':'No');
    }
    return out;
  }
  if(!Array.isArray(history)||history.length<5) history = seedHistory();

  /* ---------- ML: counts for frequency and next-phrase ---------- */
  function train(seq){
    var freq={},big={},bigT={};
    for(var i=0;i<seq.length;i++){
      freq[seq[i]]=(freq[seq[i]]||0)+1;
      if(i>0){var p=seq[i-1];big[p]=big[p]||{};big[p][seq[i]]=(big[p][seq[i]]||0)+1;bigT[p]=(bigT[p]||0)+1;}
    }
    return {freq:freq,big:big,bigT:bigT,n:seq.length};
  }
  function predict(m,prev,k,useSeq){
    var out=[];
    Object.keys(ALL).forEach(function(p){
      var f=(m.freq[p]||0)/Math.max(1,m.n);
      var b=(useSeq&&prev&&m.big[prev])?((m.big[prev][p]||0)/m.bigT[prev]):0;
      out.push({p:p,s:useSeq?(0.7*b+0.3*f):f,b:b});
    });
    out.sort(function(a,c){return c.s-a.s;});
    return out.slice(0,k);
  }
  function evaluate(seq){
    var cut=Math.floor(seq.length*0.8), m=train(seq.slice(0,cut)), hitS=0,hitB=0,t=0;
    for(var i=Math.max(1,cut);i<seq.length;i++){
      t++;
      if(predict(m,seq[i-1],3,true).some(function(x){return x.p===seq[i];})) hitS++;
      if(predict(m,seq[i-1],3,false).some(function(x){return x.p===seq[i];})) hitB++;
    }
    return {seq:t?Math.round(100*hitS/t):0,base:t?Math.round(100*hitB/t):0,test:t,trainN:cut};
  }

  /* ---------- speech ---------- */
  var synth = window.speechSynthesis;
  function speak(text){
    if(!text) return;
    $('speaking').textContent = 'Speaking: ' + text;
    if(!synth){ $('speaking').textContent = 'Speech output is not available in this browser. Showing: ' + text; return; }
    try{
      synth.cancel();
      var u=new SpeechSynthesisUtterance(text);
      u.rate=settings.rate; u.onend=function(){$('speaking').textContent='';};
      synth.speak(u);
    }catch(e){}
  }

  /* ---------- rendering ---------- */
  function msgText(){return state.msg.join('. ');}
  function renderMsg(){
    var el=$('msg'), t=msgText();
    el.textContent = t || 'Select symbols to build a message';
    el.className = 'msg' + (t?'':' empty');
  }
  function renderTabs(){
    $('tabs').innerHTML = Object.keys(CATS).map(function(k){
      return '<button class="tab" data-scan data-cat="'+k+'" aria-pressed="'+(k===state.cat)+'">'+esc(CATS[k].name)+'</button>';
    }).join('');
  }
  function tileHtml(t){
    return '<button class="tile'+(t.fast?' fast':'')+'" data-scan data-say="'+esc(t.s)+'"><span class="ic" aria-hidden="true">'+t.i+'</span><span class="tx">'+esc(t.l)+'</span></button>';
  }
  function renderGrid(){ $('grid').innerHTML = CATS[state.cat].tiles.map(tileHtml).join(''); }
  function renderKeys(){
    $('keys').innerHTML = KEYS.map(function(k,i){
      return '<button class="key '+(k.cls||'')+'" data-say="'+esc(k.s)+'" data-fastkey="1"><kbd>'+(i+1)+'</kbd>'+esc(k.l)+'</button>';
    }).join('');
  }
  var model = train(history);
  function chipHtml(p,pct){
    return '<button class="chip" data-scan data-say="'+esc(p)+'"><span>'+esc(p)+'</span>'+(pct!=null?'<span class="pct">'+pct+'%</span>':'')+'</button>';
  }
  function renderSugg(){
    var prev = history[history.length-1];
    var top = predict(model,prev,4,true);
    var tot = top.reduce(function(a,x){return a+x.s;},0)||1;
    $('sugg').innerHTML = top.map(function(x){return chipHtml(x.p,Math.round(100*x.s/tot));}).join('');
  }
  function renderML(){
    model = train(history);
    var ev = evaluate(history);
    $('pipe').innerHTML = '<span>collect <b>'+history.length+'</b></span><span>→ preprocess <b>'+Object.keys(model.big).length+'</b> contexts</span><span>→ train</span><span>→ predict</span><span>→ output</span>';
    $('accM').textContent = ev.seq+'%'; $('accB').textContent = ev.base+'%';
    $('mlnote').textContent = 'Trained on the first '+ev.trainN+' selections and tested on the last '+ev.test+'. Every selection you make is added to the history and the model retrains. The starting history is example data.';
    renderSugg(); renderHist();
  }
  function renderHist(){
    var t=$('histcsv'); if(!t) return;
    t.value='order,phrase\n'+history.map(function(p,i){return (i+1)+',"'+p.replace(/"/g,'""')+'"';}).join('\n');
  }
  function renderChat(){
    var items = load('aac-chat',[]);
    $('chat').innerHTML = items.length ? items.map(function(c){
      return '<div class="bub '+c.who+'"><small>'+(c.who==='me'?'You':'Partner')+' · '+c.t+'</small>'+esc(c.text)+'</div>';
    }).join('') : '<p class="note">Nothing yet. Press Hear partner or type a sentence.</p>';
    $('chat').scrollTop = $('chat').scrollHeight;
  }
  function addChat(who,text){
    var items=load('aac-chat',[]); var d=new Date();
    items.push({who:who,text:text,t:('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2)});
    save('aac-chat',items.slice(-30)); renderChat();
  }

  /* ---------- actions ---------- */
  function record(p){ history.push(p); if(history.length>400) history=history.slice(-400); save('aac-history',history); renderML(); }
  function choose(phrase,forceSpeak){
    var t=ALL[phrase]; record(phrase);
    if(forceSpeak||(t&&t.fast)){ speak(phrase); addChat('me',phrase); }
    else { state.msg.push(phrase); renderMsg(); }
  }
  function speakMsg(){
    var t=msgText(); if(!t) return;
    speak(t); addChat('me',t); state.msg=[]; renderMsg();
  }

  /* ---------- cursor: scanning and joystick share it ---------- */
  function visibleScan(){return qsa('[data-scan]').filter(function(e){return e.offsetParent!==null;});}
  function setCur(el){
    if(state.cur) state.cur.classList.remove('cursor');
    state.cur=el; if(el){el.classList.add('cursor'); try{el.scrollIntoView({block:'nearest'});}catch(e){}}
  }
  function move(dir){
    var els=visibleScan(); if(!els.length) return;
    if(!state.cur||els.indexOf(state.cur)<0){setCur(els[0]);return;}
    var r=state.cur.getBoundingClientRect(), cx=r.left+r.width/2, cy=r.top+r.height/2, best=null, bs=1e9;
    els.forEach(function(e){
      if(e===state.cur) return;
      var q=e.getBoundingClientRect(), dx=q.left+q.width/2-cx, dy=q.top+q.height/2-cy, pr, sc;
      if(dir==='left'){pr=-dx;sc=Math.abs(dy);} else if(dir==='right'){pr=dx;sc=Math.abs(dy);}
      else if(dir==='up'){pr=-dy;sc=Math.abs(dx);} else {pr=dy;sc=Math.abs(dx);}
      if(pr>4){var s=pr+2.5*sc; if(s<bs){bs=s;best=e;}}
    });
    if(best) setCur(best);
  }
  function activate(){ if(state.cur && state.cur.offsetParent!==null) state.cur.click(); }
  function scanTick(){
    var els=visibleScan(); if(!els.length) return;
    var i=els.indexOf(state.cur); setCur(els[(i+1)%els.length]);
  }
  function startScan(){ stopScan(); state.timer=setInterval(scanTick,settings.scan); scanTick(); }
  function stopScan(){ if(state.timer){clearInterval(state.timer);state.timer=null;} }

  /* ---------- modes ---------- */
  function setMode(m){
    state.mode=m;
    ['touch','scan','listen'].forEach(function(k){$('m-'+k).setAttribute('aria-pressed',String(k===m));});
    $('boardPanel').hidden = (m==='listen');
    $('listenPanel').hidden = (m!=='listen');
    stopScan(); setCur(null);
    if(m==='scan') startScan();
    if(m==='listen') renderReplies([]);
  }

  /* ---------- conversation ---------- */
  function renderReplies(list){
    $('replies').innerHTML = list.length ? list.map(function(p){return chipHtml(p);}).join('')
      : '<p class="note">Replies appear after your partner speaks.</p>';
  }
  function handlePartner(text){
    text=text.trim(); if(!text) return;
    addChat('them',text);
    var found=[], replies=[];
    KEYWORDS.forEach(function(k){ if(k.re.test(text)){found.push(k.k);k.r.forEach(function(r){if(replies.indexOf(r)<0)replies.push(r);});} });
    $('kw').innerHTML = found.map(function(k){return '<span>'+esc(k)+'</span>';}).join('');
    if(!replies.length){
      replies = predict(model,history[history.length-1],3,true).map(function(x){return x.p;});
    }
    renderReplies(replies.slice(0,5));
    if(state.mode==='scan') scanTick();
  }
  var rec=null;
  function hear(){
    var SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SR){ $('micnote').textContent='Speech recognition is not supported in this browser. Type what your partner says.'; return; }
    try{
      if(rec){rec.stop();rec=null;$('mic').textContent='Hear partner';return;}
      rec=new SR(); rec.lang='en-US'; rec.interimResults=false;
      rec.onresult=function(e){var t=e.results[0][0].transcript;$('partner').value='';handlePartner(t);};
      rec.onerror=function(e){ $('micnote').textContent='Microphone unavailable here ('+(e.error||'blocked')+'). Type what your partner says instead.'; };
      rec.onend=function(){rec=null;$('mic').textContent='Hear partner';};
      rec.start(); $('mic').textContent='Listening…'; $('micnote').textContent='Listening. Ask a question such as: are you thirsty?';
    }catch(err){ rec=null; $('micnote').textContent='Microphone unavailable here. Type what your partner says instead.'; }
  }

  /* ---------- events ---------- */
  document.addEventListener('click',function(e){
    var b=e.target.closest('button'); if(!b) return;
    if(b.dataset.cat){state.cat=b.dataset.cat;renderTabs();renderGrid();if(state.cur&&!document.body.contains(state.cur))setCur(null);return;}
    if(b.dataset.say){choose(b.dataset.say,!!b.dataset.fastkey);return;}
  });
  $('speak').onclick=speakMsg;
  $('back').onclick=function(){state.msg.pop();renderMsg();};
  $('clear').onclick=function(){state.msg=[];renderMsg();if(synth)try{synth.cancel();}catch(e){} $('speaking').textContent='';};
  $('m-touch').onclick=function(){setMode('touch');};
  $('m-scan').onclick=function(){setMode('scan');};
  $('m-listen').onclick=function(){setMode('listen');};
  $('mic').onclick=hear;
  $('send').onclick=function(){var v=$('partner').value;$('partner').value='';handlePartner(v);};
  $('partner').addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();$('send').click();}});
  qsa('.dpad button').forEach(function(b){b.onclick=function(){var d=b.dataset.d; if(d==='ok') activate(); else move(d);};});
  $('sw').onclick=function(){activate();};
  $('clearhist').onclick=function(){history=[];save('aac-history',history);renderML();};
  $('copyhist').onclick=function(){
    var t=$('histcsv'); t.select();
    function ok(){$('copynote').textContent='Copied.';}
    function fail(){$('copynote').textContent='Select the text and copy it.';}
    try{ if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t.value).then(ok,fail);} else fail(); }catch(e){fail();}
  };
  $('reset').onclick=function(){history=seedHistory();save('aac-history',history);renderML();};
  $('scan').oninput=function(){settings.scan=+this.value;$('scanv').textContent=(settings.scan/1000).toFixed(1)+' s';save('aac-settings',settings);if(state.mode==='scan')startScan();};
  $('rate').oninput=function(){settings.rate=+this.value;$('ratev').textContent=settings.rate.toFixed(1)+'x';save('aac-settings',settings);};

  document.addEventListener('keydown',function(e){
    var tag=(e.target&&e.target.tagName)||''; if(tag==='INPUT') return;
    var k=e.key;
    if(k>='1'&&k<='4'){choose(KEYS[+k-1].s,true);return;}
    if(k==='ArrowLeft'){move('left');e.preventDefault();}
    else if(k==='ArrowRight'){move('right');e.preventDefault();}
    else if(k==='ArrowUp'){move('up');e.preventDefault();}
    else if(k==='ArrowDown'){move('down');e.preventDefault();}
    else if(k===' '&&state.mode==='scan'){activate();e.preventDefault();}
    else if(k==='Enter'&&state.cur&&tag!=='BUTTON'){activate();e.preventDefault();}
  });

  /* ---------- init ---------- */
  $('scan').value=settings.scan; $('rate').value=settings.rate;
  $('scanv').textContent=(settings.scan/1000).toFixed(1)+' s'; $('ratev').textContent=(+settings.rate).toFixed(1)+'x';
  renderMsg(); renderTabs(); renderGrid(); renderKeys(); renderML(); renderChat(); renderReplies([]);
})();
